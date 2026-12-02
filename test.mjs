// Teste: abre a demo estática no JSDOM, sem rede, e percorre todas as telas.
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
const AQUI = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const arqLimpeza = path.join(AQUI, "limpeza.local.mjs");
const PROIBIDOS = fs.existsSync(arqLimpeza) ? (await import("./limpeza.local.mjs")).PROIBIDOS : [];
const { JSDOM, VirtualConsole } = require("jsdom");
const XLSX = require("xlsx");

const html = fs.readFileSync(path.join(AQUI, "docs/sistema/index.html"), "utf8")
  .replace(/<script src="https:\/\/cdnjs[^>]*><\/script>/g, "");
const erros = [], rede = [];
const vc = new VirtualConsole();
vc.on("jsdomError", (e) => erros.push("jsdomError: " + (e.detail?.stack || e.message)));
vc.on("error", (...a) => { const t = a.join(" "); if (!/acquire context/.test(t)) erros.push("console.error: " + t); });
let falhas = 0;
const ok = (c, m) => { console.log((c ? "  ✔ " : "  ✘ ") + m); if (!c) falhas++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const dom = new JSDOM(html, {
  runScripts: "dangerously", pretendToBeVisual: true, virtualConsole: vc, url: "https://vectaconsultoria.com.br/demo/gerencia/sistema/#/painel",
  beforeParse(w) {
    w.XLSX = XLSX;
    w.HTMLCanvasElement.prototype.getContext = () => null;
    w.confirm = () => true; w.prompt = (m, d) => d ?? null;
    // qualquer fetch que escape da camada de demo é rede real: registra e falha
    w.fetch = async (u) => { rede.push(String(u)); throw new Error("rede bloqueada no teste"); };
    w.Request = Request; w.Response = Response; w.Headers = Headers;
  },
});
const w = dom.window, d = w.document;
await sleep(1500);
w.Chart = class { constructor() { this.data = { datasets: [] }; this.options = {}; } destroy() {} update() {} resize() {} };
ok(/MODO DEMONSTRAÇÃO/.test(d.body.textContent) && /VECTA Gerência/.test(d.body.textContent), "faixa de demonstração e marca VECTA");
ok(!PROIBIDOS.some((p) => p.test(d.documentElement.outerHTML)), "nenhum dado real (limpeza.local.mjs)");

const telas = ["painel", "performance", "vendas", "hoje", "anuncios", "precos", "marcas", "grupos", "unitarios", "rentabilidade", "projecao",
  "devolucoes", "historico", "alertavenda", "impostos", "pivotados", "estoque", "precificacao", "publicidade", "qualidade", "mineracao", "config", "integracoes"];
for (const t of telas) {
  const antes = erros.length;
  w.location.hash = "#/" + t; await sleep(1300);
  const v = d.getElementById("view").textContent.replace(/\s+/g, " ");
  const ruim = v.match(/.{0,40}\b(null|undefined|NaN|Infinity)\b.{0,40}/);
  const indisp = /indisponível|Disponível na versão completa/i.test(v);
  ok(v.length > 200 && !ruim && erros.length === antes, `${t.padEnd(14)} ${v.length} chars${ruim ? " → " + ruim[0] : ""}${indisp ? " (tem aviso de indisponível)" : ""}${erros.length > antes ? " ERRO: " + erros.slice(antes).join(" | ").slice(0, 300) : ""}`);
}
// detalhe do anúncio
w.location.hash = "#/performance"; await sleep(1200);
const tr = d.querySelector("tr[data-mlb]");
tr && tr.click(); await sleep(1200);
ok(d.getElementById("drawer").classList.contains("open") || /Linha do tempo/.test(d.getElementById("drawer").textContent), "detalhe do anúncio abre");
const link = d.querySelector('#dr-title a[href*="mercadolivre"]');
if (link) { link.click(); await sleep(50); ok(/link para o Mercado Livre fica desligado/.test(d.getElementById("demo-toast")?.textContent || ""), "link do ML desligado com aviso"); }
ok(rede.length === 0, "nenhuma chamada de rede real" + (rede.length ? ": " + rede.join(", ") : ""));
ok(erros.length === 0, "sem erros de JS" + (erros.length ? ":\n" + erros.join("\n").slice(0, 1500) : ""));
console.log(falhas ? `\n${falhas} falha(s)` : "\nTudo certo");
process.exit(falhas ? 1 : 0);
