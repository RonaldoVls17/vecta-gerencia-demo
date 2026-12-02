// Cliente do Trello por empresa: chave de app da VECTA (segredo TRELLO_APP_KEY) + token que a empresa autorizou.
import { cifrar, decifrar } from "./cripto.js";
import { erro } from "./util.js";

const base = (env) => (env.TRELLO_API_BASE || "https://api.trello.com/1").replace(/\/$/, "");

export function urlAutorizacao(env, origem) {
  if (!env.TRELLO_APP_KEY) erro(503, "A conexão com o Trello ainda não foi configurada pela VECTA (TRELLO_APP_KEY).");
  const q = new URLSearchParams({
    expiration: "never", name: "VECTA Pulse", scope: "read", response_type: "token", key: env.TRELLO_APP_KEY,
    callback_method: "fragment", return_url: `${origem}/app#/configuracoes/trello-retorno`,
  });
  return `https://trello.com/1/authorize?${q}`;
}

export async function credenciais(env, empresaId) {
  const r = await env.DB.prepare("SELECT segredo FROM integracoes WHERE empresa_id = ? AND tipo = 'trello'").bind(empresaId).first();
  if (!r) return null;
  const s = await decifrar(env, r.segredo);
  return { key: s.key || env.TRELLO_APP_KEY, token: s.token };
}

export async function trelloGet(env, cred, caminho) {
  const sep = caminho.includes("?") ? "&" : "?";
  const url = `${base(env)}${caminho}${sep}key=${encodeURIComponent(cred.key)}&token=${encodeURIComponent(cred.token)}`;
  const r = await fetch(url, { headers: { Accept: "application/json" } });
  if (r.status === 401) throw Object.assign(new Error("O Trello recusou o acesso: reconecte a conta."), { status: 401 });
  if (!r.ok) throw new Error(`Trello ${r.status}: ${(await r.text()).slice(0, 160)}`);
  return r.json();
}

// Guarda o token (criptografado) depois de conferir que ele funciona.
export async function conectar(env, empresaId, token, chave = null) {
  const t = String(token || "").trim();
  if (!/^[A-Za-z0-9]{32,128}$/.test(t)) erro(400, "Token do Trello inválido.");
  const cred = { key: chave || env.TRELLO_APP_KEY, token: t };
  if (!cred.key) erro(503, "Chave do app do Trello não configurada (TRELLO_APP_KEY).");
  let eu;
  try { eu = await trelloGet(env, cred, "/members/me?fields=id,fullName,username"); }
  catch (e) { erro(400, "Não consegui acessar o Trello com esse token: " + e.message); }
  await env.DB.prepare(
    `INSERT INTO integracoes (empresa_id, tipo, segredo, conta, atualizado_em) VALUES (?, 'trello', ?, ?, ?)
     ON CONFLICT(empresa_id, tipo) DO UPDATE SET segredo = excluded.segredo, conta = excluded.conta, atualizado_em = excluded.atualizado_em`
  ).bind(empresaId, await cifrar(env, { token: t, key: chave || null }), `${eu.fullName} (@${eu.username})`, new Date().toISOString()).run();
  return { conta: `${eu.fullName} (@${eu.username})` };
}

export const quadros = (env, cred) =>
  trelloGet(env, cred, "/members/me/boards?filter=open&fields=id,name,shortLink,dateLastActivity").then((l) =>
    (Array.isArray(l) ? l : []).sort((a, b) => String(b.dateLastActivity).localeCompare(String(a.dateLastActivity))).map((q) => ({ id: q.id, nome: q.name, short: q.shortLink })));

export async function listas(env, cred, quadroId) {
  const l = await trelloGet(env, cred, `/boards/${quadroId}/lists?fields=id,name,pos,closed&filter=all`);
  const out = {}; for (const x of Array.isArray(l) ? l : []) out[x.id] = { name: x.name, pos: Number(x.pos) || 0, closed: Boolean(x.closed) };
  return out;
}
export async function membros(env, cred, quadroId) {
  const l = await trelloGet(env, cred, `/boards/${quadroId}/members?fields=id,fullName,username`);
  return (Array.isArray(l) ? l : []).map((m) => ({ id: m.id, nome: m.fullName || m.username }));
}
export async function cardsAbertos(env, cred, quadroId) {
  const l = await trelloGet(env, cred, `/boards/${quadroId}/cards/open?fields=id,name,shortLink,idList,idMembers,dateLastActivity,due`);
  return Array.isArray(l) ? l : [];
}

// Ações do quadro entre "desde" e "ate", paginando para trás (até 50 páginas de 1000).
export async function acoes(env, cred, quadroId, desde, ate = new Date()) {
  const todas = [];
  let antes = ate.toISOString();
  for (let p = 0; p < 50; p++) {
    const lote = await trelloGet(env, cred,
      `/boards/${quadroId}/actions?filter=commentCard,updateCard,createCard,moveCardToBoard,moveCardFromBoard&limit=1000` +
      `&before=${encodeURIComponent(antes)}&since=${encodeURIComponent(desde.toISOString())}` +
      `&memberCreator=true&memberCreator_fields=id,fullName&fields=id,type,date,idMemberCreator,data`);
    if (!Array.isArray(lote) || !lote.length) break;
    todas.push(...lote.filter((a) => a.date >= desde.toISOString()));
    if (lote.length < 1000 || lote[lote.length - 1].date < desde.toISOString()) break;
    antes = lote[lote.length - 1].id;
  }
  return todas;
}

// Só o que as métricas usam (bem menor que a ação original).
export function compactar(a) {
  const d = a.data || {};
  const c = { id: a.id, t: a.type, at: a.date, m: a.idMemberCreator || a.memberCreator?.id || null, mn: a.memberCreator?.fullName || null,
    cid: d.card?.id || null, cn: d.card?.name || null, cs: d.card?.shortLink || null };
  if (d.listBefore || d.listAfter) { c.lb = d.listBefore?.id || null; c.la = d.listAfter?.id || null; }
  if (a.type === "createCard" && d.list) c.la = d.list.id;
  if (Object.prototype.hasOwnProperty.call(d.old || {}, "due")) { c.due = d.card?.due || null; c.dc = 1; }
  if (a.type === "moveCardToBoard" && d.list) c.la = d.list.id;
  if (a.type === "moveCardFromBoard") c.sai = 1;
  return c;
}
