// Sincronização do Trello por empresa: histórico de ações (incremental) + retrato dos cards abertos.
import * as T from "./trello.js";
import { colunasDoQuadro } from "./config.js";
import { erro, novoId, DIA } from "./util.js";
import { sincronizarML } from "./ml.js";

const CARGA_INICIAL_DIAS = 90;
const GUARDAR_DIAS = 400;
const SOBREPOSICAO = 15 * 60000; // relê 15 min para trás: ações podem chegar fora de ordem

export async function lerConfig(env, empresaId) {
  const r = await env.DB.prepare("SELECT config FROM empresas WHERE id = ?").bind(empresaId).first();
  return JSON.parse(r?.config || "{}");
}
export async function salvarConfig(env, empresaId, cfg) {
  await env.DB.prepare("UPDATE empresas SET config = ? WHERE id = ?").bind(JSON.stringify(cfg), empresaId).run();
}

// Escolher (ou trocar) o quadro: monta as colunas, sugere as regras e importa as pessoas.
export async function escolherQuadro(env, empresa, quadroId) {
  const cred = await T.credenciais(env, empresa.id);
  if (!cred) erro(400, "Conecte o Trello primeiro.");
  const q = await T.trelloGet(env, cred, `/boards/${encodeURIComponent(quadroId)}?fields=id,name,shortLink`).catch(() => erro(404, "Quadro não encontrado nesta conta do Trello."));
  const listas = await T.listas(env, cred, q.id);
  const cfg = { ...empresa.config };
  const trocou = cfg.quadro?.id && cfg.quadro.id !== q.id;
  const { colunas, regras } = colunasDoQuadro(listas, trocou ? {} : cfg.colunas);
  cfg.quadro = { id: q.id, nome: q.name, short: q.shortLink };
  cfg.colunas = colunas;
  if (trocou || !cfg.regras?.criado) cfg.regras = { ...cfg.regras, ...regras };
  await salvarConfig(env, empresa.id, cfg);
  if (trocou) {
    await env.DB.batch(["acoes", "cards", "sync", "ml_anuncios"].map((t) => env.DB.prepare(`DELETE FROM ${t} WHERE empresa_id = ?`).bind(empresa.id)));
  }
  const n = await importarPessoas(env, empresa.id, cred, q.id);
  return { quadro: cfg.quadro, colunas: cfg.colunas, regras: cfg.regras, pessoas_novas: n };
}

export async function importarPessoas(env, empresaId, cred, quadroId) {
  const ms = await T.membros(env, cred, quadroId);
  const stmts = ms.map((m) => env.DB.prepare("INSERT OR IGNORE INTO pessoas (id, empresa_id, trello_id, nome) VALUES (?, ?, ?, ?)")
    .bind(novoId("pes_"), empresaId, m.id, m.nome));
  let novas = 0;
  for (let i = 0; i < stmts.length; i += 50) {
    const rs = await env.DB.batch(stmts.slice(i, i + 50));
    novas += rs.reduce((s, r) => s + (r.meta?.changes || 0), 0);
  }
  return novas;
}

export async function sincronizar(env, empresaId, agora = new Date()) {
  const cfg = await lerConfig(env, empresaId);
  if (!cfg.quadro?.id) return { pulado: "sem quadro" };
  const cred = await T.credenciais(env, empresaId);
  if (!cred) return { pulado: "sem Trello" };
  const est = (await env.DB.prepare("SELECT * FROM sync WHERE empresa_id = ?").bind(empresaId).first()) || {};
  const desde = est.cursor ? new Date(new Date(est.cursor).getTime() - SOBREPOSICAO) : new Date(agora.getTime() - CARGA_INICIAL_DIAS * DIA);
  await env.DB.prepare("INSERT INTO sync (empresa_id, ultimo_sync) VALUES (?, ?) ON CONFLICT(empresa_id) DO UPDATE SET ultimo_sync = excluded.ultimo_sync")
    .bind(empresaId, agora.toISOString()).run();
  try {
    const brutas = await T.acoes(env, cred, cfg.quadro.id, desde, agora);
    const comp = brutas.map(T.compactar);
    const stmts = comp.map((c) => env.DB.prepare("INSERT INTO acoes (empresa_id, id, at, cid, dados) VALUES (?, ?, ?, ?, ?) ON CONFLICT DO NOTHING")
      .bind(empresaId, c.id, c.at, c.cid, JSON.stringify(c)));
    for (let i = 0; i < stmts.length; i += 100) await env.DB.batch(stmts.slice(i, i + 100));
    const cursor = comp.reduce((m, c) => (c.at > m ? c.at : m), est.cursor || desde.toISOString());

    // Retrato dos cards abertos (WIP, idade, SLA): substitui o anterior.
    const cards = await T.cardsAbertos(env, cred, cfg.quadro.id);
    const ins = cards.map((c) => env.DB.prepare("INSERT INTO cards (empresa_id, id, nome, short, lista, membros, ultima_atividade, prazo) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
      .bind(empresaId, c.id, c.name, c.shortLink, c.idList, JSON.stringify(c.idMembers || []), c.dateLastActivity, c.due || null));
    await env.DB.prepare("DELETE FROM cards WHERE empresa_id = ?").bind(empresaId).run();
    for (let i = 0; i < ins.length; i += 100) await env.DB.batch(ins.slice(i, i + 100));

    // Colunas novas no quadro entram na configuração (como "em produção", para o admin conferir).
    const listas = await T.listas(env, cred, cfg.quadro.id);
    let mudou = false;
    for (const [id, l] of Object.entries(listas)) {
      if (!l.closed && !cfg.colunas[id]) { cfg.colunas[id] = { nome: l.name, pos: l.pos, tipo: "producao", sla_h: null }; mudou = true; }
      else if (cfg.colunas[id] && (cfg.colunas[id].nome !== l.name || cfg.colunas[id].pos !== l.pos)) { cfg.colunas[id] = { ...cfg.colunas[id], nome: l.name, pos: l.pos }; mudou = true; }
    }
    if (mudou) await salvarConfig(env, empresaId, cfg);

    await env.DB.batch([
      env.DB.prepare("UPDATE sync SET cursor = ?, ultimo_ok = ?, erro = NULL WHERE empresa_id = ?").bind(cursor, agora.toISOString(), empresaId),
      env.DB.prepare("DELETE FROM acoes WHERE empresa_id = ? AND at < ?").bind(empresaId, new Date(agora.getTime() - GUARDAR_DIAS * DIA).toISOString()),
    ]);
    return { acoes: comp.length, cards: cards.length };
  } catch (e) {
    await env.DB.prepare("UPDATE sync SET erro = ? WHERE empresa_id = ?").bind(String(e.message).slice(0, 300), empresaId).run();
    throw e;
  }
}

// Cron: empresas há mais tempo sem sincronizar primeiro (até 25 por execução).
export async function sincronizarTodas(env, agora = new Date()) {
  const { results } = await env.DB.prepare(
    `SELECT e.id FROM empresas e JOIN integracoes i ON i.empresa_id = e.id AND i.tipo = 'trello'
       LEFT JOIN sync s ON s.empresa_id = e.id WHERE e.demo = 0 ORDER BY COALESCE(s.ultimo_sync, '') LIMIT 25`
  ).all();
  const out = [];
  for (const { id } of results || []) {
    try { out.push({ id, ...(await sincronizar(env, id, agora)) }); } catch (e) { out.push({ id, erro: e.message }); }
    try { await sincronizarML(env, id, agora); } catch (e) { out.push({ id, ml: e.message }); }
  }
  return out;
}

export async function lerAcoes(env, empresaId, desde, ate) {
  const { results } = await env.DB.prepare("SELECT dados FROM acoes WHERE empresa_id = ? AND at >= ? AND at <= ? ORDER BY at")
    .bind(empresaId, desde.toISOString(), ate.toISOString()).all();
  return (results || []).map((r) => JSON.parse(r.dados));
}
export async function lerCards(env, empresaId) {
  const { results } = await env.DB.prepare("SELECT * FROM cards WHERE empresa_id = ?").bind(empresaId).all();
  return (results || []).map((c) => ({ ...c, membros: JSON.parse(c.membros || "[]") }));
}
export async function lerPessoas(env, empresaId) {
  const { results } = await env.DB.prepare("SELECT * FROM pessoas WHERE empresa_id = ? ORDER BY nome").bind(empresaId).all();
  return results || [];
}
