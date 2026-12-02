// Mercado Livre por empresa: OAuth, renovação do token e "venda pós-publicação"
// (o card publicado é ligado ao anúncio novo do ML pelo título e pela data; depois procura a 1ª venda).
import { cifrar, decifrar, assinarEstado, lerEstado } from "./cripto.js";
import { extrairEntregas } from "./metricas.js";
import { erro, DIA } from "./util.js";

const api = (env) => (env.ML_API_BASE || "https://api.mercadolibre.com").replace(/\/$/, "");
const AUTH = "https://auth.mercadolivre.com.br/authorization";
const INTERVALO = 10 * 60000;
const ACOMPANHAR_PUBLICADOS = 9 * DIA;
const ANUNCIO_NOVO_MAX = 15 * DIA;     // criado até 15 dias antes de publicar (republicação de card antigo fica de fora)
const MAX_TENTATIVAS = 15;
const PEDIDOS_CARGA = 45 * DIA;
const PEDIDOS_PAGINAS = 15;

// ---------- títulos ----------
const STOP = new Set(["de", "da", "do", "das", "dos", "para", "com", "e", "a", "o", "em", "p", "c", "kit", "jogo", "par"]);
export function palavras(t) {
  return new Set(String(t || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ").split(" ").filter((x) => x.length >= 2 && !STOP.has(x)));
}
export function semelhanca(a, b) {
  const A = palavras(a), B = palavras(b);
  if (!A.size || !B.size) return 0;
  let inter = 0; for (const t of A) if (B.has(t)) inter++;
  if (inter / Math.min(A.size, B.size) < 0.75) return 0;
  return (inter / Math.min(A.size, B.size)) * 0.6 + (inter / (A.size + B.size - inter)) * 0.4; // tolera o ML cortar o título
}
const dataML = (d) => `${new Date(new Date(d).getTime() - 3 * 3600000).toISOString().slice(0, 19)}.000-03:00`;

// ---------- OAuth ----------
export async function urlConectar(env, empresaId, origem) {
  if (!env.ML_CLIENT_ID || !env.ML_CLIENT_SECRET) erro(503, "A conexão com o Mercado Livre ainda não foi configurada pela VECTA.");
  const q = new URLSearchParams({ response_type: "code", client_id: env.ML_CLIENT_ID, redirect_uri: `${origem}/api/ml/retorno` });
  return `${AUTH}?${q}&state=${await assinarEstado(env, { e: empresaId })}`;
}

async function pedirToken(env, params) {
  const r = await fetch(`${api(env)}/oauth/token`, {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: new URLSearchParams({ client_id: env.ML_CLIENT_ID, client_secret: env.ML_CLIENT_SECRET, ...params }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw new Error("Mercado Livre recusou: " + (j.message || j.error || r.status));
  return { access: j.access_token, refresh: j.refresh_token, exp: Date.now() + (j.expires_in || 21600) * 1000, user_id: j.user_id };
}

async function guardar(env, empresaId, tok, conta) {
  await env.DB.prepare(
    `INSERT INTO integracoes (empresa_id, tipo, segredo, conta, atualizado_em) VALUES (?, 'ml', ?, ?, ?)
     ON CONFLICT(empresa_id, tipo) DO UPDATE SET segredo = excluded.segredo, conta = COALESCE(excluded.conta, integracoes.conta), atualizado_em = excluded.atualizado_em`
  ).bind(empresaId, await cifrar(env, tok), conta, new Date().toISOString()).run();
}

export async function retorno(env, url) {
  const code = url.searchParams.get("code"), estado = url.searchParams.get("state");
  if (!code || !estado) erro(400, "Retorno do Mercado Livre incompleto.");
  const { e: empresaId } = await lerEstado(env, estado);
  const tok = await pedirToken(env, { grant_type: "authorization_code", code, redirect_uri: `${url.origin}/api/ml/retorno` });
  const eu = await mlGet(env, tok.access, "/users/me");
  await guardar(env, empresaId, tok, `${eu.nickname} (${eu.id})`);
  const r = await env.DB.prepare("SELECT config FROM empresas WHERE id = ?").bind(empresaId).first();
  const cfg = JSON.parse(r?.config || "{}");
  cfg.ml = { ...(cfg.ml || {}), ativo: true, seller_id: String(eu.id), apelido: eu.nickname };
  await env.DB.prepare("UPDATE empresas SET config = ? WHERE id = ?").bind(JSON.stringify(cfg), empresaId).run();
  return empresaId;
}

export async function token(env, empresaId) {
  const r = await env.DB.prepare("SELECT segredo FROM integracoes WHERE empresa_id = ? AND tipo = 'ml'").bind(empresaId).first();
  if (!r) return null;
  let tok = await decifrar(env, r.segredo);
  if (tok.exp - Date.now() < 5 * 60000) {
    tok = await pedirToken(env, { grant_type: "refresh_token", refresh_token: tok.refresh });
    await guardar(env, empresaId, tok, null);
  }
  return tok.access;
}

export async function mlGet(env, acesso, caminho) {
  const r = await fetch(`${api(env)}${caminho}`, { headers: { Authorization: `Bearer ${acesso}`, Accept: "application/json" } });
  if (!r.ok) throw new Error(`Mercado Livre ${r.status}: ${(await r.text()).slice(0, 160)}`);
  return r.json();
}

export async function desconectar(env, empresaId) {
  await env.DB.batch([
    env.DB.prepare("DELETE FROM integracoes WHERE empresa_id = ? AND tipo = 'ml'").bind(empresaId),
    env.DB.prepare("DELETE FROM ml_anuncios WHERE empresa_id = ?").bind(empresaId),
    env.DB.prepare("DELETE FROM ml_itens WHERE empresa_id = ?").bind(empresaId),
    env.DB.prepare("DELETE FROM ml_vendas WHERE empresa_id = ?").bind(empresaId),
  ]);
}

// ---------- sincronização ----------
export async function sincronizarML(env, empresaId, agora = new Date(), { forcar = false } = {}) {
  const e = await env.DB.prepare("SELECT config FROM empresas WHERE id = ?").bind(empresaId).first();
  const cfg = JSON.parse(e?.config || "{}");
  if (!cfg.ml?.ativo || !cfg.ml.seller_id || !cfg.regras?.publicado) return { pulado: "desligado" };
  const st = await env.DB.prepare("SELECT ml_ultimo, ml_pedidos_ate FROM sync WHERE empresa_id = ?").bind(empresaId).first();
  if (!forcar && st?.ml_ultimo && agora - new Date(st.ml_ultimo) < INTERVALO) return { pulado: "recente" };
  const acesso = await token(env, empresaId);
  if (!acesso) return { pulado: "sem token" };
  const vendedor = cfg.ml.seller_id;

  // 1) Publicações recentes de anúncios novos (com criador conhecido).
  const { results: brutas } = await env.DB.prepare("SELECT dados FROM acoes WHERE empresa_id = ? AND at >= ? ORDER BY at")
    .bind(empresaId, new Date(agora.getTime() - ACOMPANHAR_PUBLICADOS - ANUNCIO_NOVO_MAX - DIA).toISOString()).all();
  const acoes = (brutas || []).map((r) => JSON.parse(r.dados));
  const { entregas, criador } = extrairEntregas(acoes, cfg);
  const limite = new Date(agora.getTime() - ACOMPANHAR_PUBLICADOS).toISOString();
  const novos = [];
  for (const p of entregas) {
    if (!p.tipo.startsWith("publicado") || p.at < limite) continue;
    const c = criador.get(p.cid);
    if (!c || new Date(p.at) - new Date(c.at) > ANUNCIO_NOVO_MAX) continue;
    novos.push(env.DB.prepare(`INSERT OR IGNORE INTO ml_anuncios (empresa_id, card_id, card_nome, criador_id, criado_em, publicado_em) VALUES (?, ?, ?, ?, ?, ?)`)
      .bind(empresaId, p.cid, p.card, c.m, c.at, p.at));
  }
  for (let i = 0; i < novos.length; i += 50) await env.DB.batch(novos.slice(i, i + 50));

  // 2) Liga cada card ao anúncio do ML (título parecido, criado perto da entrega/publicação).
  const { results: soltos } = await env.DB.prepare(
    "SELECT * FROM ml_anuncios WHERE empresa_id = ? AND item_id IS NULL AND tentativas < ? AND publicado_em >= ? ORDER BY publicado_em"
  ).bind(empresaId, MAX_TENTATIVAS, limite).all();
  let ligados = 0;
  if (soltos?.length) {
    const precisaDesde = new Date(Math.min(...soltos.map((s) => new Date(s.criado_em || s.publicado_em).getTime())) - 5 * DIA).toISOString();
    await carregarItens(env, empresaId, acesso, vendedor, precisaDesde, agora);
    const { results: itens } = await env.DB.prepare("SELECT item_id, titulo, criado FROM ml_itens WHERE empresa_id = ? AND criado >= ?").bind(empresaId, precisaDesde).all();
    const { results: usados } = await env.DB.prepare("SELECT item_id FROM ml_anuncios WHERE empresa_id = ? AND item_id IS NOT NULL").bind(empresaId).all();
    const ocupado = new Set((usados || []).map((u) => u.item_id));
    const upd = [];
    for (const s of soltos) {
      const pub = new Date(s.publicado_em).getTime(), cri = new Date(s.criado_em || s.publicado_em).getTime();
      let melhor = null;
      for (const it of itens || []) {
        if (ocupado.has(it.item_id)) continue;
        const t = new Date(it.criado).getTime();
        if (t < cri - 5 * DIA || t > pub + 2 * DIA) continue;
        const sc = semelhanca(s.card_nome, it.titulo); if (sc < 0.55) continue;
        const ideal = t >= cri - 3600000 && t <= pub + DIA ? 1 : 0;
        const rank = [Math.round(sc * 20), ideal, -Math.abs(pub - t)];
        if (!melhor || rank[0] > melhor.rank[0] || (rank[0] === melhor.rank[0] && (rank[1] > melhor.rank[1] || (rank[1] === melhor.rank[1] && rank[2] > melhor.rank[2])))) melhor = { ...it, sc, rank };
      }
      if (melhor) { ocupado.add(melhor.item_id); ligados++; }
      upd.push(env.DB.prepare("UPDATE ml_anuncios SET item_id = ?, item_titulo = ?, item_criado = ?, score = ?, tentativas = tentativas + 1 WHERE empresa_id = ? AND card_id = ?")
        .bind(melhor?.item_id || null, melhor?.titulo || null, melhor?.criado || null, melhor ? Math.round(melhor.sc * 100) / 100 : null, empresaId, s.card_id));
    }
    for (let i = 0; i < upd.length; i += 50) await env.DB.batch(upd.slice(i, i + 50));
  }

  // 3) Pedidos novos (por anúncio) e 4) 1ª venda dentro da janela.
  const ate = await carregarPedidos(env, empresaId, acesso, vendedor, st?.ml_pedidos_ate, agora);
  const janela = (cfg.venda_dias || 7) * DIA;
  const { results: abertos } = await env.DB.prepare(
    "SELECT card_id, item_id, item_criado FROM ml_anuncios WHERE empresa_id = ? AND item_id IS NOT NULL AND primeira_venda IS NULL AND item_criado >= ?"
  ).bind(empresaId, new Date(agora.getTime() - janela - DIA).toISOString()).all();
  let vendas = 0;
  for (const a of abertos || []) {
    const v = await env.DB.prepare("SELECT pedido_id, at FROM ml_vendas WHERE empresa_id = ? AND item_id = ? AND at >= ? AND at <= ? ORDER BY at LIMIT 1")
      .bind(empresaId, a.item_id, a.item_criado, new Date(new Date(a.item_criado).getTime() + janela).toISOString()).first();
    if (!v) continue;
    vendas++;
    await env.DB.prepare("UPDATE ml_anuncios SET primeira_venda = ?, pedido_id = ? WHERE empresa_id = ? AND card_id = ?").bind(v.at, v.pedido_id, empresaId, a.card_id).run();
  }
  await env.DB.prepare("INSERT INTO sync (empresa_id, ml_ultimo, ml_pedidos_ate) VALUES (?, ?, ?) ON CONFLICT(empresa_id) DO UPDATE SET ml_ultimo = excluded.ml_ultimo, ml_pedidos_ate = excluded.ml_pedidos_ate")
    .bind(empresaId, agora.toISOString(), ate).run();
  return { publicados: novos.length, ligados, vendas };
}

async function carregarItens(env, empresaId, acesso, vendedor, precisaDesde, agora) {
  for (let pag = 0; pag < 6; pag++) {
    const res = await mlGet(env, acesso, `/users/${vendedor}/items/search?orders=start_time_desc&limit=50&offset=${pag * 50}`);
    const ids = Array.isArray(res.results) ? res.results : [];
    if (!ids.length) break;
    const { results: ja } = await env.DB.prepare(`SELECT item_id, criado FROM ml_itens WHERE empresa_id = ? AND item_id IN (${ids.map(() => "?").join(",")})`)
      .bind(empresaId, ...ids).all();
    const conhecidos = new Map((ja || []).map((r) => [r.item_id, r.criado]));
    const novos = ids.filter((id) => !conhecidos.has(id));
    const ins = [];
    for (let i = 0; i < novos.length; i += 20) {
      const lote = novos.slice(i, i + 20);
      const dados = await mlGet(env, acesso, `/items?ids=${lote.join(",")}&attributes=id,title,date_created,start_time`);
      (Array.isArray(dados) ? dados : []).forEach((d, k) => {
        if (d.code !== 200) return;
        const b = d.body || {}, criado = b.date_created || b.start_time || agora.toISOString();
        conhecidos.set(b.id || lote[k], criado);
        ins.push(env.DB.prepare("INSERT OR IGNORE INTO ml_itens (empresa_id, item_id, titulo, criado) VALUES (?, ?, ?, ?)").bind(empresaId, b.id || lote[k], b.title || "", criado));
      });
    }
    if (ins.length) await env.DB.batch(ins);
    const datas = ids.map((id) => conhecidos.get(id)).filter(Boolean).sort();
    if ((datas.length && datas[0] < precisaDesde) || ids.length < 50) break;
  }
}

async function carregarPedidos(env, empresaId, acesso, vendedor, desdeSalvo, agora) {
  const desde = desdeSalvo || new Date(agora.getTime() - PEDIDOS_CARGA).toISOString();
  let ultimo = new Date(desde).getTime(), completo = false;
  for (let pag = 0; pag < PEDIDOS_PAGINAS; pag++) {
    const res = await mlGet(env, acesso, `/orders/search?seller=${vendedor}&order.date_created.from=${encodeURIComponent(dataML(desde))}` +
      `&order.date_created.to=${encodeURIComponent(dataML(agora))}&sort=date_asc&limit=50&offset=${pag * 50}`);
    const lista = Array.isArray(res.results) ? res.results : [];
    const ins = [];
    for (const o of lista) {
      const t = new Date(o.date_created).getTime(); if (!Number.isFinite(t)) continue;
      if (t > ultimo) ultimo = t;
      if (o.status === "cancelled" || o.status === "invalid") continue;
      for (const oi of o.order_items || []) if (oi.item?.id) ins.push(env.DB.prepare("INSERT OR IGNORE INTO ml_vendas (empresa_id, pedido_id, item_id, at) VALUES (?, ?, ?, ?)")
        .bind(empresaId, String(o.id), oi.item.id, new Date(t).toISOString()));
    }
    for (let i = 0; i < ins.length; i += 50) await env.DB.batch(ins.slice(i, i + 50));
    if (lista.length < 50) { completo = true; break; }
  }
  // Terminou: volta 15 min na próxima (pedido pode demorar a aparecer). Senão continua de onde parou.
  return new Date(Math.max(new Date(desde).getTime(), completo ? agora.getTime() - 15 * 60000 : ultimo - 1000)).toISOString();
}

export async function vendasDaEmpresa(env, empresaId, desde) {
  const { results } = await env.DB.prepare("SELECT * FROM ml_anuncios WHERE empresa_id = ? AND publicado_em >= ? ORDER BY publicado_em DESC")
    .bind(empresaId, desde.toISOString()).all();
  return results || [];
}
