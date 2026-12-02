// Apoio aos testes: D1 em cima do SQLite do Node, arquivos estáticos e Trello/Mercado Livre falsos
// (o histórico falso vem do mesmo gerador da demonstração, convertido para o formato da API do Trello).
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { dadosDemo, PESSOAS_DEMO, configDemo } from "../src/demo.js";

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

// ---------- D1 ----------
export function criarD1() {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON;");
  for (const f of fs.readdirSync(path.join(RAIZ, "migrations")).sort()) db.exec(fs.readFileSync(path.join(RAIZ, "migrations", f), "utf8"));
  const norm = (v) => (v === undefined ? null : typeof v === "boolean" ? Number(v) : v);
  const stmt = (sql, params = []) => ({
    sql, params,
    bind: (...p) => stmt(sql, p.map(norm)),
    first: async (col) => { const r = db.prepare(sql).get(...params); return r ? (col ? r[col] : { ...r }) : null; },
    all: async () => ({ results: db.prepare(sql).all(...params).map((r) => ({ ...r })) }),
    run: async () => { const r = db.prepare(sql).run(...params); return { meta: { changes: Number(r.changes) } }; },
  });
  return {
    _db: db,
    prepare: (sql) => stmt(sql),
    batch: async (lista) => {
      db.exec("BEGIN");
      try { const out = lista.map((s) => { const r = db.prepare(s.sql).run(...s.params); return { meta: { changes: Number(r.changes) } }; }); db.exec("COMMIT"); return out; }
      catch (e) { db.exec("ROLLBACK"); throw e; }
    },
  };
}

// ---------- arquivos estáticos (como o [assets] do Workers, com html_handling) ----------
export const ASSETS = {
  async fetch(req) {
    let p = decodeURIComponent(new URL(req.url).pathname);
    if (p === "/") p = "/index.html";
    let arq = path.join(RAIZ, "public", p);
    if (!fs.existsSync(arq) || fs.statSync(arq).isDirectory()) arq += ".html";
    if (!arq.startsWith(path.join(RAIZ, "public")) || !fs.existsSync(arq)) return new Response("Não encontrado", { status: 404 });
    const tipo = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml" }[path.extname(arq)] || "application/octet-stream";
    return new Response(fs.readFileSync(arq), { headers: { "Content-Type": tipo } });
  },
};

// ---------- Trello falso ----------
export const TOKEN_TRELLO = "a".repeat(64);
const MAPA_LISTAS = Object.fromEntries(Object.keys(configDemo().colunas).map((id, i) => [id, `L${i + 1}`.padEnd(24, "0")]));
export function trelloFalso(agora = new Date()) {
  const d = dadosDemo(agora);
  const cfg = configDemo();
  const nomeDe = Object.fromEntries(PESSOAS_DEMO.map((p) => [p.m, p.nome]));
  const memb = (m) => `M${m}`.padEnd(24, "0");
  const brutas = d.acoes.map((a, i) => {
    const data = { card: { id: a.cid, name: a.cn, shortLink: a.cs } };
    if (a.t === "createCard") data.list = { id: MAPA_LISTAS[a.la] };
    if (a.lb || (a.la && a.t === "updateCard")) { data.listBefore = { id: MAPA_LISTAS[a.lb] }; data.listAfter = { id: MAPA_LISTAS[a.la] }; data.old = { idList: MAPA_LISTAS[a.lb] }; }
    if (a.dc) { data.card.due = a.due; data.old = { due: null }; }
    return { id: `A${String(i).padStart(7, "0")}`, type: a.t, date: a.at, idMemberCreator: memb(a.m), memberCreator: { id: memb(a.m), fullName: nomeDe[a.m] || "Gestão" }, data };
  }).reverse(); // mais nova primeiro, como no Trello
  const listas = Object.entries(cfg.colunas).map(([id, c]) => ({ id: MAPA_LISTAS[id], name: c.nome, pos: c.pos, closed: false }));
  const cards = d.cards.map((c) => ({ id: c.id, name: c.nome, shortLink: c.short, idList: MAPA_LISTAS[c.lista], idMembers: [], dateLastActivity: c.ultima_atividade, due: null }));
  const quadro = { id: "B".padEnd(24, "1"), name: "Anúncios (teste)", shortLink: "tst123", dateLastActivity: agora.toISOString() };
  return {
    quadro, listas, membrosIds: PESSOAS_DEMO.map((p) => memb(p.m)), memb, d,
    responder(url) {
      const u = new URL(url), p = u.pathname.replace(/^\/1/, "");
      if (u.searchParams.get("token") !== TOKEN_TRELLO) return new Response("invalid token", { status: 401 });
      const J = (x) => new Response(JSON.stringify(x), { headers: { "Content-Type": "application/json" } });
      if (p === "/members/me") return J({ id: "Meu".padEnd(24, "0"), fullName: "Dona da Loja", username: "donadaloja" });
      if (p === "/members/me/boards") return J([quadro, { id: "C".padEnd(24, "2"), name: "Outro quadro", shortLink: "zzz", dateLastActivity: "2020-01-01T00:00:00Z" }]);
      if (p === `/boards/${quadro.id}`) return J(quadro);
      if (p === `/boards/${quadro.id}/lists`) return J(listas);
      if (p === `/boards/${quadro.id}/members`) return J([...PESSOAS_DEMO.map((x) => ({ id: memb(x.m), fullName: x.nome, username: x.m })), { id: memb("dm_gestao"), fullName: "Gestão", username: "gestao" }]);
      if (p === `/boards/${quadro.id}/cards/open`) return J(cards);
      if (p === `/boards/${quadro.id}/actions`) {
        const since = u.searchParams.get("since"), before = u.searchParams.get("before"), limite = Number(u.searchParams.get("limit") || 50);
        const antesDe = /^\d{4}-/.test(before) ? before : (brutas.find((a) => a.id === before)?.date || "9999");
        return J(brutas.filter((a) => a.date >= since && a.date < antesDe).slice(0, limite));
      }
      return new Response("not found", { status: 404 });
    },
  };
}

// ---------- Mercado Livre falso (anúncios e pedidos tirados das vendas da demonstração) ----------
export function mlFalso(dadosDemoGerados) {
  const vendas = dadosDemoGerados.vendas;
  const itens = vendas.map((v) => ({ id: v.item_id, title: v.card_nome, date_created: v.item_criado })).sort((a, b) => b.date_created.localeCompare(a.date_created));
  const pedidos = vendas.filter((v) => v.primeira_venda).map((v, i) => ({ id: 900000 + i, status: "paid", date_created: v.primeira_venda, order_items: [{ item: { id: v.item_id } }] }))
    .sort((a, b) => a.date_created.localeCompare(b.date_created));
  const J = (x, s = 200) => new Response(JSON.stringify(x), { status: s, headers: { "Content-Type": "application/json" } });
  const auth = (req) => (req?.headers?.Authorization || req?.headers?.authorization || "") === "Bearer acesso-ok";
  return {
    itens, pedidos,
    responder(url, init = {}) {
      const u = new URL(url), p = u.pathname;
      if (p === "/oauth/token") {
        const b = new URLSearchParams(init.body);
        if (b.get("grant_type") === "authorization_code" && b.get("code") !== "codigo-bom") return J({ message: "invalid code" }, 400);
        return J({ access_token: "acesso-ok", refresh_token: "renova", expires_in: 21600, user_id: 123456 });
      }
      if (!auth(init)) return J({ message: "unauthorized" }, 401);
      if (p === "/users/me") return J({ id: 123456, nickname: "LOJA.TESTE" });
      if (p === "/users/123456/items/search") { const off = Number(u.searchParams.get("offset") || 0); return J({ results: itens.slice(off, off + 50).map((i) => i.id) }); }
      if (p === "/items") { const ids = u.searchParams.get("ids").split(","); return J(ids.map((id) => { const i = itens.find((x) => x.id === id); return i ? { code: 200, body: i } : { code: 404, body: {} }; })); }
      if (p === "/orders/search") {
        const de = u.searchParams.get("order.date_created.from"), off = Number(u.searchParams.get("offset") || 0);
        const desde = new Date(de.replace(/\.000-03:00$/, "-03:00")).toISOString();
        const lista = pedidos.filter((o) => o.date_created >= desde);
        return J({ results: lista.slice(off, off + 50) });
      }
      return J({ message: "not found" }, 404);
    },
  };
}

// ---------- ambiente do Worker ----------
export function ambiente(extra = {}) {
  return { DB: criarD1(), ASSETS, CHAVE_CRIPTO: "x".repeat(40), TRELLO_APP_KEY: "chave-app-vecta", TRELLO_API_BASE: "https://trello.falso/1", ML_API_BASE: "https://ml.falso", ...extra };
}
export function instalarFetchFalso(trello, ml) {
  const original = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const s = String(url);
    if (s.startsWith("https://trello.falso/")) return trello.responder(s, init);
    if (s.startsWith("https://ml.falso/")) return ml.responder(s, init);
    throw new Error("rede bloqueada no teste: " + s);
  };
  return () => (globalThis.fetch = original);
}
