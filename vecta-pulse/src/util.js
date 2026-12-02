// Utilidades comuns: nome do produto, respostas HTTP, ids e datas no fuso da empresa.

// Nome do produto: troque aqui e em public/js/produto.js.
export const PRODUTO = { nome: "VECTA Pulse", versao: "1.0.0" };

export const DIA = 86400000;

export function json(dados, status = 200, extra = {}) {
  return new Response(JSON.stringify(dados), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...extra },
  });
}
export class ErroHttp extends Error {
  constructor(status, mensagem) { super(mensagem); this.status = status; }
}
export const erro = (status, mensagem) => { throw new ErroHttp(status, mensagem); };

export async function corpo(request) {
  const tipo = request.headers.get("Content-Type") || "";
  if (!tipo.includes("application/json")) erro(415, "Envie JSON.");
  try { return await request.json(); } catch { erro(400, "JSON inválido."); }
}

export function novoId(prefixo = "") {
  const b = crypto.getRandomValues(new Uint8Array(12));
  return prefixo + [...b].map((x) => x.toString(36).padStart(2, "0")).join("").slice(0, 18);
}
export function tokenAleatorio(bytes = 32) {
  const b = crypto.getRandomValues(new Uint8Array(bytes));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export const limpar = (v, max = 200) => String(v ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, max);
export const emailValido = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e) && e.length <= 160;

// ---------- datas ----------
// O Brasil não tem horário de verão desde 2019: o fuso é um deslocamento fixo (padrão -03:00).
export function fuso(cfg) { return Number.isFinite(cfg?.fuso_min) ? cfg.fuso_min : -180; }
const loc = (d, off) => new Date(new Date(d).getTime() + off * 60000); // "relógio" local em UTC
export function diaChave(d, off = -180) { return loc(d, off).toISOString().slice(0, 10); }
export function horaLocal(d, off = -180) { return loc(d, off).getUTCHours(); }
export function diaSemana(d, off = -180) { return loc(d, off).getUTCDay(); } // 0 = domingo
export function inicioDoDia(d, off = -180) {
  const l = loc(d, off); l.setUTCHours(0, 0, 0, 0); return new Date(l.getTime() - off * 60000);
}
export function deChave(chave, off = -180) { // "AAAA-MM-DD" -> início do dia local
  const [a, m, d] = chave.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, d) - off * 60000);
}
export const diaUtil = (chave) => { const w = new Date(chave + "T12:00:00Z").getUTCDay(); return w !== 0 && w !== 6; };

// Período pedido pela tela -> { inicio, fim, anterior: { inicio, fim }, rotulo }
export function periodo(nome, de, ate, cfg, agora = new Date()) {
  const off = fuso(cfg);
  const hoje = inicioDoDia(agora, off);
  let inicio, fim = agora, rotulo;
  const chave = (s) => (/^\d{4}-\d{2}-\d{2}$/.test(String(s || "")) ? deChave(s, off) : null);
  switch (nome) {
    case "hoje": inicio = hoje; rotulo = "Hoje"; break;
    case "ontem": inicio = new Date(hoje - DIA); fim = new Date(hoje - 1); rotulo = "Ontem"; break;
    case "semana": {
      const w = diaSemana(agora, off), volta = (w + 6) % 7; // semana começa na segunda
      inicio = new Date(hoje - volta * DIA); rotulo = "Esta semana"; break;
    }
    case "7d": inicio = new Date(hoje - 6 * DIA); rotulo = "Últimos 7 dias"; break;
    case "30d": inicio = new Date(hoje - 29 * DIA); rotulo = "Últimos 30 dias"; break;
    case "mes_passado": {
      const l = loc(agora, off); const a = l.getUTCFullYear(), m = l.getUTCMonth();
      inicio = new Date(Date.UTC(a, m - 1, 1) - off * 60000); fim = new Date(Date.UTC(a, m, 1) - off * 60000 - 1); rotulo = "Mês passado"; break;
    }
    case "personalizado": {
      inicio = chave(de); const f = chave(ate);
      if (!inicio || !f || f < inicio) erro(400, "Período inválido.");
      fim = new Date(Math.min(agora.getTime(), f.getTime() + DIA - 1));
      if ((fim - inicio) / DIA > 186) erro(400, "Escolha no máximo 6 meses.");
      rotulo = "Personalizado"; break;
    }
    default: {
      const l = loc(agora, off);
      inicio = new Date(Date.UTC(l.getUTCFullYear(), l.getUTCMonth(), 1) - off * 60000); rotulo = "Este mês";
    }
  }
  const dur = fim - inicio;
  return { nome: nome || "mes", inicio, fim, rotulo, anterior: { inicio: new Date(inicio - dur - 1), fim: new Date(inicio - 1) } };
}

export function diasDoPeriodo(inicio, fim, off = -180) {
  const out = [];
  for (let t = inicioDoDia(inicio, off).getTime(); t <= fim.getTime(); t += DIA) out.push(diaChave(new Date(t), off));
  return [...new Set(out)];
}
