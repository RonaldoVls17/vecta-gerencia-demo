// Rotas /api/*. Toda rota (menos cadastro, login, demo e TV) exige sessão e só enxerga a empresa da sessão.
import * as A from "./auth.js";
import * as T from "./trello.js";
import * as S from "./sync.js";
import * as M from "./ml.js";
import { calcular, extrairEntregas, aoVivo } from "./metricas.js";
import { mesclarConfig, TIPOS_COLUNA, ENTREGAS } from "./config.js";
import { dadosDemo, garantirDemo, PESSOAS_DEMO } from "./demo.js";
import { json, corpo, erro, periodo, limpar, tokenAleatorio, PRODUTO, DIA, fuso, diaChave, inicioDoDia } from "./util.js";

const CONTEXTO_DIAS = 60; // histórico extra antes do período (autoria, tempo nas colunas)

async function dados(env, empresa, desde, ate, agora) {
  if (empresa.demo) {
    const d = dadosDemo(agora);
    const pessoas = PESSOAS_DEMO.map((p) => ({ id: p.m, trello_id: p.m, nome: p.nome, funcao: p.funcao, meta_dia: p.meta, ativo: 1 }));
    return { acoes: d.acoes.filter((a) => a.at >= desde.toISOString() && a.at <= ate.toISOString()), cards: d.cards, pessoas, vendas: d.vendas };
  }
  const [acoes, cards, pessoas, vendas] = await Promise.all([
    S.lerAcoes(env, empresa.id, desde, ate), S.lerCards(env, empresa.id), S.lerPessoas(env, empresa.id),
    M.vendasDaEmpresa(env, empresa.id, new Date(desde.getTime())),
  ]);
  return { acoes, cards, pessoas, vendas };
}

async function metricas(env, empresa, per, agora) {
  const desde = new Date(Math.min(per.inicio, per.anterior.inicio) - CONTEXTO_DIAS * DIA);
  const d = await dados(env, empresa, desde, per.fim, agora);
  return { d, res: calcular({ ...d, cfg: empresa.config, per, agora }) };
}

async function estado(env, empresa) {
  if (empresa.demo) return { trello: { conectado: true, conta: "Conta de demonstração" }, ml: { conectado: true, conta: "LOJA.DEMONSTRACAO" }, sync: { ultimo_ok: new Date().toISOString() } };
  const { results } = await env.DB.prepare("SELECT tipo, conta, atualizado_em FROM integracoes WHERE empresa_id = ?").bind(empresa.id).all();
  const por = Object.fromEntries((results || []).map((r) => [r.tipo, r]));
  const sync = await env.DB.prepare("SELECT ultimo_sync, ultimo_ok, erro, ml_ultimo FROM sync WHERE empresa_id = ?").bind(empresa.id).first();
  const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM acoes WHERE empresa_id = ?").bind(empresa.id).first();
  return { trello: { conectado: Boolean(por.trello), conta: por.trello?.conta || null }, ml: { conectado: Boolean(por.ml), conta: por.ml?.conta || null },
    sync: { ...(sync || {}), acoes: n?.n || 0 }, disponivel: { trello_app: Boolean(env.TRELLO_APP_KEY), ml_app: Boolean(env.ML_CLIENT_ID && env.ML_CLIENT_SECRET) } };
}

const comCookie = (dadosResp, cookie, status = 200) => json(dadosResp, status, { "Set-Cookie": cookie });

export async function rotear(request, env, ctx) {
  const url = new URL(request.url);
  const p = url.pathname.replace(/\/+$/, "");
  const met = request.method;
  const agora = new Date();

  // ---------- públicas ----------
  if (p === "/api/conta" && met === "POST") { const r = await A.criarConta(env, request, await corpo(request)); return comCookie({ ok: true }, r.cookie, 201); }
  if (p === "/api/entrar" && met === "POST") { const r = await A.entrar(env, request, await corpo(request)); return comCookie({ ok: true }, r.cookie); }
  if (p === "/api/sair" && met === "POST") { await A.sair(env, request); return comCookie({ ok: true }, A.cookieSair()); }
  if (p === "/api/demo" && met === "POST") { await garantirDemo(env); const r = await A.entrarDemo(env, request); return comCookie({ ok: true }, r.cookie); }
  if (p === "/api/ml/retorno" && met === "GET") {
    try { await M.retorno(env, url); return Response.redirect(`${url.origin}/app#/configuracoes?ml=ok`, 302); }
    catch (e) { return Response.redirect(`${url.origin}/app#/configuracoes?ml=erro&msg=${encodeURIComponent(e.message)}`, 302); }
  }
  if (p === "/api/tv" && met === "GET") {
    const k = url.searchParams.get("k") || "";
    const e = k.length >= 12 ? await env.DB.prepare("SELECT id, nome, demo, config FROM empresas WHERE tv_token = ?").bind(k).first() : null;
    if (!e) erro(404, "Link do painel inválido ou trocado. Peça o link novo ao administrador.");
    const empresa = { id: e.id, nome: e.nome, demo: Boolean(e.demo), config: { ...mesclarConfig({}, {}), ...JSON.parse(e.config || "{}") } };
    const hoje = periodo("hoje", null, null, empresa.config, agora);
    const sem = periodo("semana", null, null, empresa.config, agora);
    const { res } = await metricas(env, empresa, sem, agora);
    const { res: dia } = await metricas(env, empresa, hoje, agora);
    return json({ empresa: empresa.nome, agora: agora.toISOString(), hoje: dia, semana: { time: res.time, pessoas: res.pessoas.map((x) => ({ trello_id: x.trello_id, ponderada: x.ponderada, pct_meta: x.pct_meta })) } });
  }

  // ---------- com sessão ----------
  const s = await A.sessao(env, request);
  if (!s) erro(401, "Entre na sua conta.");
  const { empresa, usuario } = s;

  if (p === "/api/eu" && met === "GET") {
    return json({ produto: PRODUTO, usuario, empresa: { nome: empresa.nome, demo: empresa.demo, plano: empresa.plano, quadro: empresa.config.quadro, configurado: Boolean(empresa.config.quadro && empresa.config.regras?.criado) }, estado: await estado(env, empresa) });
  }

  if (p === "/api/painel" && met === "GET") {
    const per = periodo(url.searchParams.get("periodo"), url.searchParams.get("de"), url.searchParams.get("ate"), empresa.config, agora);
    const { res } = await metricas(env, empresa, per, agora);
    return json({ ...res, periodo: { ...res.periodo, rotulo: per.rotulo, nome: per.nome }, colunas: empresa.config.colunas, pesos: empresa.config.pesos, entregas: ENTREGAS });
  }

  if (p.startsWith("/api/pessoa/") && met === "GET") {
    const tid = decodeURIComponent(p.slice("/api/pessoa/".length));
    const per = periodo(url.searchParams.get("periodo"), url.searchParams.get("de"), url.searchParams.get("ate"), empresa.config, agora);
    const { d, res } = await metricas(env, empresa, per, agora);
    const linha = res.pessoas.find((x) => x.trello_id === tid);
    if (!linha) erro(404, "Pessoa sem registros no período.");
    const { entregas } = extrairEntregas(d.acoes, empresa.config);
    const minhas = entregas.filter((e) => e.m === tid && e.at >= per.inicio.toISOString() && e.at <= per.fim.toISOString()).reverse().slice(0, 200)
      .map((e) => ({ tipo: e.tipo, at: e.at, card: e.card, short: e.short, cid: e.cid, autor: e.autor || null }));
    const off = fuso(empresa.config);
    const horas = Array(24).fill(0);
    for (const a of d.acoes) if (a.m === tid && a.at >= per.inicio.toISOString() && a.at <= per.fim.toISOString()) horas[new Date(new Date(a.at).getTime() + off * 60000).getUTCHours()]++;
    const vendas = d.vendas.filter((v) => v.criador_id === tid && v.publicado_em >= per.inicio.toISOString() && v.publicado_em <= per.fim.toISOString())
      .map((v) => ({ card: v.card_nome, publicado_em: v.publicado_em, item_id: v.item_id, primeira_venda: v.primeira_venda, item_criado: v.item_criado }));
    const time = { criacao_mediana_h: mediana(res.pessoas.map((x) => x.criacao_mediana_h).filter((x) => x != null)),
      aprovacao_primeira: res.fluxo.revisoes.total ? 100 - res.fluxo.revisoes.taxa_devolucao : null, venda_taxa: res.time.vendas.taxa };
    return json({ pessoa: linha, dias: res.periodo, serieDias: res.serie.map((x) => x.dia), entregas: minhas, horas, vendas, pesos: empresa.config.pesos, entregasTipos: ENTREGAS,
      problemas: res.problemas.filter((x) => x.entidade.id === tid), time, periodo: { rotulo: per.rotulo, nome: per.nome } });
  }

  if (p === "/api/aovivo" && met === "GET") {
    const desde = new Date(inicioDoDia(new Date(agora.getTime() - DIA), fuso(empresa.config)).getTime() - 20 * DIA);
    const d = await dados(env, empresa, desde, agora, agora);
    return json(aoVivo({ acoes: d.acoes, pessoas: d.pessoas, cfg: empresa.config, agora }));
  }

  // Rastro de um card: cada passagem pelas colunas, com o tempo em cada uma contra o prazo, e quem fez o quê.
  if (p.startsWith("/api/card/") && met === "GET") {
    const cid = decodeURIComponent(p.slice("/api/card/".length)).slice(0, 40);
    const cfg = empresa.config;
    let acoesCard, card, pessoas;
    if (empresa.demo) {
      const d = dadosDemo(agora);
      acoesCard = d.acoes.filter((a) => a.cid === cid); card = d.cards.find((c) => c.id === cid) || null;
      pessoas = PESSOAS_DEMO.map((x) => ({ trello_id: x.m, nome: x.nome }));
    } else {
      const { results } = await env.DB.prepare("SELECT dados FROM acoes WHERE empresa_id = ? AND cid = ? ORDER BY at").bind(empresa.id, cid).all();
      acoesCard = (results || []).map((r) => JSON.parse(r.dados));
      card = await env.DB.prepare("SELECT id, nome, short, lista, ultima_atividade FROM cards WHERE empresa_id = ? AND id = ?").bind(empresa.id, cid).first();
      pessoas = await S.lerPessoas(env, empresa.id);
    }
    if (!acoesCard.length && !card) erro(404, "Card não encontrado no histórico guardado.");
    return json(rastroDoCard(acoesCard, card, cfg, pessoas, agora));
  }

  if (p === "/api/vendas" && met === "GET") {
    const per = periodo(url.searchParams.get("periodo"), url.searchParams.get("de"), url.searchParams.get("ate"), empresa.config, agora);
    const { d, res } = await metricas(env, empresa, per, agora);
    const nomes = new Map(res.pessoas.map((x) => [x.trello_id, x.nome]));
    const janela = (empresa.config.venda_dias || 7) * DIA;
    const linhas = d.vendas.filter((v) => v.publicado_em >= per.inicio.toISOString() && v.publicado_em <= per.fim.toISOString())
      .map((v) => {
        const h = v.primeira_venda && v.item_criado ? (new Date(v.primeira_venda) - new Date(v.item_criado)) / 3600000 : null;
        const prazoAte = v.item_criado ? new Date(new Date(v.item_criado).getTime() + janela) : null;
        return { card: v.card_nome, cid: v.card_id, pessoa: nomes.get(v.criador_id) || "—", trello_id: v.criador_id, publicado_em: v.publicado_em, item_id: v.item_id, item_titulo: v.item_titulo,
          horas_ate_venda: h == null ? null : Math.round(h), status: !v.item_id ? "sem_anuncio" : h != null && h * 3600000 <= janela ? "vendeu" : prazoAte && prazoAte > agora ? "aguardando" : "nao_vendeu" };
      }).sort((a, b) => b.publicado_em.localeCompare(a.publicado_em));
    return json({ periodo: { ...res.periodo, rotulo: per.rotulo }, venda_dias: empresa.config.venda_dias || 7, ml: empresa.config.ml, time: res.time.vendas,
      pessoas: res.pessoas.filter((x) => x.venda).map((x) => ({ trello_id: x.trello_id, nome: x.nome, ...x.venda })), linhas });
  }

  if (p === "/api/config" && met === "GET") {
    const pessoas = empresa.demo ? PESSOAS_DEMO.map((x) => ({ id: x.m, trello_id: x.m, nome: x.nome, funcao: x.funcao, meta_dia: x.meta, ativo: 1 })) : await S.lerPessoas(env, empresa.id);
    const usuarios = usuario.papel === "admin" ? await A.listarUsuarios(env, empresa.id) : [];
    return json({ config: empresa.config, tipos: TIPOS_COLUNA, entregas: ENTREGAS, estado: await estado(env, empresa), pessoas, usuarios,
      tv: empresa.tv_token, papel: usuario.papel, empresa: { nome: empresa.nome } });
  }

  // A própria senha: qualquer usuário de verdade (inclusive leitura, que recebe senha provisória).
  if (p === "/api/senha" && met === "POST") {
    if (usuario.papel === "demo") erro(403, "Na demonstração não dá para trocar a senha.");
    const b = await corpo(request); await A.trocarSenha(env, usuario.id, b.atual, b.nova); return json({ ok: true });
  }

  // ---------- só administrador ----------
  A.exigirAdmin(s);
  const salvarCfg = async (cfg) => { await S.salvarConfig(env, empresa.id, cfg); return cfg; };

  if (p === "/api/config" && met === "POST") {
    const b = await corpo(request);
    if (b.empresa_nome) {
      const n = limpar(b.empresa_nome, 80); if (n.length < 2) erro(400, "Nome curto demais.");
      await env.DB.prepare("UPDATE empresas SET nome = ? WHERE id = ?").bind(n, empresa.id).run();
    }
    return json({ config: await salvarCfg(mesclarConfig(empresa.config, b)) });
  }
  if (p === "/api/trello/autorizar" && met === "GET") return json({ url: T.urlAutorizacao(env, url.origin) });
  if (p === "/api/trello/token" && met === "POST") { const b = await corpo(request); return json(await T.conectar(env, empresa.id, b.token, b.chave || null)); }
  if (p === "/api/trello/quadros" && met === "GET") {
    const cred = await T.credenciais(env, empresa.id); if (!cred) erro(400, "Conecte o Trello primeiro.");
    return json({ quadros: await T.quadros(env, cred) });
  }
  if (p === "/api/trello/quadro" && met === "POST") {
    const b = await corpo(request);
    const r = await S.escolherQuadro(env, empresa, limpar(b.id, 40));
    ctx.waitUntil(S.sincronizar(env, empresa.id).catch((e) => console.error("carga inicial", e.message)));
    return json(r);
  }
  if (p === "/api/trello/desconectar" && met === "POST") {
    await env.DB.batch(["acoes", "cards", "sync"].map((t) => env.DB.prepare(`DELETE FROM ${t} WHERE empresa_id = ?`).bind(empresa.id))
      .concat(env.DB.prepare("DELETE FROM integracoes WHERE empresa_id = ? AND tipo = 'trello'").bind(empresa.id)));
    const cfg = { ...empresa.config, quadro: null, colunas: {}, regras: { criado: null, publicado: null, revisao: null, revalidacao: true } };
    return json({ config: await salvarCfg(cfg) });
  }
  if (p === "/api/sincronizar" && met === "POST") {
    const r = await S.sincronizar(env, empresa.id, agora);
    const ml = await M.sincronizarML(env, empresa.id, agora, { forcar: true }).catch((e) => ({ erro: e.message }));
    return json({ ...r, ml, estado: await estado(env, empresa) });
  }
  if (p === "/api/pessoas" && met === "POST") {
    const b = await corpo(request);
    const lista = Array.isArray(b.pessoas) ? b.pessoas.slice(0, 500) : [];
    const stmts = lista.map((x) => env.DB.prepare("UPDATE pessoas SET nome = ?, funcao = ?, meta_dia = ?, ativo = ? WHERE id = ? AND empresa_id = ?")
      .bind(limpar(x.nome, 80) || "Sem nome", limpar(x.funcao, 40), x.meta_dia === "" || x.meta_dia == null ? null : Math.max(0, Math.min(1000, Number(x.meta_dia) || 0)), x.ativo ? 1 : 0, limpar(x.id, 40), empresa.id));
    for (let i = 0; i < stmts.length; i += 50) await env.DB.batch(stmts.slice(i, i + 50));
    return json({ ok: true, pessoas: await S.lerPessoas(env, empresa.id) });
  }
  if (p === "/api/pessoas/importar" && met === "POST") {
    const cred = await T.credenciais(env, empresa.id); if (!cred || !empresa.config.quadro) erro(400, "Escolha o quadro primeiro.");
    return json({ novas: await S.importarPessoas(env, empresa.id, cred, empresa.config.quadro.id), pessoas: await S.lerPessoas(env, empresa.id) });
  }
  if (p === "/api/ml/conectar" && met === "GET") return json({ url: await M.urlConectar(env, empresa.id, url.origin) });
  if (p === "/api/ml/desconectar" && met === "POST") {
    await M.desconectar(env, empresa.id);
    return json({ config: await salvarCfg({ ...empresa.config, ml: { ativo: false, seller_id: null, apelido: null } }) });
  }
  if (p === "/api/usuarios" && met === "POST") return json(await A.convidarUsuario(env, empresa.id, await corpo(request)), 201);
  if (p.startsWith("/api/usuarios/") && met === "DELETE") { await A.removerUsuario(env, empresa.id, p.split("/").pop(), usuario.id); return json({ ok: true }); }
  if (p === "/api/tv/novo-link" && met === "POST") {
    const t = tokenAleatorio(18);
    await env.DB.prepare("UPDATE empresas SET tv_token = ? WHERE id = ?").bind(t, empresa.id).run();
    return json({ tv: t });
  }

  erro(404, "Rota não encontrada.");
}

const mediana = (xs) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

function rastroDoCard(acoes, card, cfg, pessoas, agora) {
  const col = (id) => cfg.colunas?.[id] || null;
  const nomes = new Map(pessoas.map((x) => [x.trello_id, x.nome]));
  const nome = (a) => nomes.get(a.m) || a.mn || "Alguém";
  const ordem = [...acoes].sort((a, b) => a.at.localeCompare(b.at));
  const eventos = ordem.map((a) => ({
    at: a.at, pessoa: nome(a), tipo: a.t === "commentCard" ? "comentario" : a.dc ? "prazo" : a.t === "createCard" ? "criou" : a.la && a.la !== a.lb ? "moveu" : "editou",
    de: a.lb ? col(a.lb)?.nome || "coluna fora do quadro" : null, para: a.la ? col(a.la)?.nome || "coluna fora do quadro" : null, prazo: a.due || null,
  })).filter((e) => e.tipo !== "editou");
  const movs = ordem.filter((a) => a.la && a.la !== a.lb);
  const estadias = movs.map((a, i) => {
    const prox = movs[i + 1]; const c = col(a.la);
    const ate = prox ? prox.at : card && card.lista === a.la ? null : a.at;
    const h = ((ate ? new Date(ate) : agora) - new Date(a.at)) / 3600000;
    return { coluna: c?.nome || "fora do quadro", tipo: c?.tipo || "ignorar", de: a.at, ate, h: Math.round(h * 10) / 10, sla_h: c?.sla_h || null,
      acima: Boolean(c?.sla_h && h > c.sla_h), pessoa: nome(a), aberta: !ate };
  }).filter((e) => e.aberta || e.h > 0 || e.tipo === "publicado" || e.tipo === "concluido");
  const { entregas } = extrairEntregas(ordem, cfg);
  const ent = entregas.map((e) => ({ tipo: e.tipo, at: e.at, pessoa: nomes.get(e.m) || e.mn, autor: e.autor || null }));
  const criado = ent.find((e) => e.tipo === "criado"), publicado = ent.find((e) => e.tipo.startsWith("publicado"));
  const inicio = ordem[0]?.at || null;
  return {
    card: { id: card?.id || ordem[0]?.cid, nome: card?.nome || ordem[ordem.length - 1]?.cn || "Card", short: card?.short || ordem[0]?.cs || null,
      coluna: card ? col(card.lista)?.nome || null : null, aberto: Boolean(card) },
    resumo: { inicio, criador: criado?.pessoa || null, criado_em: criado?.at || null, publicador: publicado?.pessoa || null, publicado_em: publicado?.at || null,
      lead_h: inicio && publicado ? Math.round(((new Date(publicado.at) - new Date(inicio)) / 3600000) * 10) / 10 : null,
      devolucoes: ent.filter((e) => e.tipo === "devolvido").length, acoes: ordem.length },
    estadias, eventos: eventos.reverse().slice(0, 120), entregas: ent,
  };
}
