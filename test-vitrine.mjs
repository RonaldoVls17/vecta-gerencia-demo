// Teste: abre a vitrine no jsdom, sem rede, e confere cada seção.
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
const AQUI = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const arqLimpeza = path.join(AQUI, "limpeza.local.mjs");
const PROIBIDOS = fs.existsSync(arqLimpeza) ? (await import("./limpeza.local.mjs")).PROIBIDOS : [];
const { JSDOM, VirtualConsole } = require("jsdom");

const html = fs.readFileSync(path.join(AQUI, "docs/index.html"), "utf8").replace(/<link[^>]*fonts\.g[^>]*>/g, "");
const erros = [], rede = [];
const vc = new VirtualConsole();
vc.on("jsdomError", (e) => erros.push("jsdomError: " + (e.detail?.stack || e.message)));
vc.on("error", (...a) => erros.push("console.error: " + a.join(" ")));
let falhas = 0;
const ok = (c, m) => { console.log((c ? "  ✔ " : "  ✘ ") + m); if (!c) falhas++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// título do anúncio pelo MLB (lido do aria-label do hexágono)
const D_titulo = (mlb) => (dom.window.document.querySelector(`.hex[data-mlb="${mlb}"]`)?.getAttribute("aria-label") || "").replace(/, [^,]+$/, "");
const dom = new JSDOM(html, {
  runScripts: "dangerously", pretendToBeVisual: true, virtualConsole: vc, url: "https://vectaconsultoria.com.br/demo/gerencia/",
  beforeParse(w) {
    w.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
    w.fetch = async (u) => { rede.push(String(u)); throw new Error("rede bloqueada no teste"); };
    w.Request = Request; w.Response = Response; w.Headers = Headers;
    w.Element.prototype.scrollIntoView = function () {};
  },
});
const w = dom.window, d = w.document, txt = (id) => (d.getElementById(id)?.textContent || "").replace(/\s+/g, " ").trim();
await sleep(2500);
const corpo = d.body.textContent;
ok(/anúncios pedem ação e colocam R\$ [\d.]+ em jogo/.test(txt("hero-t")), "título da saúde: " + txt("hero-t"));
ok(d.querySelectorAll("#health .st").length === 4 && d.querySelectorAll("#kpis .kpi").length === 4, "nota, estados e 4 indicadores");
ok(d.querySelectorAll(".hex").length === 35, "colmeia com os 35 anúncios");
ok(/Custo no ERP/.test(txt("ent")) && /O que fazer/.test(txt("ent")), "tela de entidade aberta no pior anúncio");
const n1 = d.querySelectorAll(".prob").length;
ok(n1 >= 3 && d.querySelectorAll(".prob .cause b").length === n1, `${n1} problemas, todos com causa provável`);
ok(d.querySelectorAll("#feed .ord").length >= 3 && /hoje até agora/.test(txt("lv")), "vendas ao vivo com pedidos e gráfico");
// interações
for (const v of ["marca", "tipo", "ads"]) { d.querySelector(`#seg-grupo [data-v="${v}"]`).click(); await sleep(50); ok(d.querySelectorAll(".hex").length === 35 && d.querySelectorAll(".group h4").length >= 2, `agrupar por ${v}`); }
for (const v of ["margem", "tendencia"]) { d.querySelector(`#seg-cor [data-v="${v}"]`).click(); await sleep(50); ok(/margem|vendas/.test(txt("legend")), `colorir por ${v}`); }
const alvo = [...d.querySelectorAll(".hex")].find((g) => !g.classList.contains("sel"));
alvo.dispatchEvent(new w.MouseEvent("click", { bubbles: true })); await sleep(400);
ok(d.querySelector(".hex.sel")?.dataset.mlb === alvo.dataset.mlb && txt("ent").length > 200, "clicar num hexágono troca o anúncio");
d.querySelector('#seg-sev [data-v="medio"]').click(); await sleep(300);
ok([...d.querySelectorAll(".prob")].every((p) => p.classList.contains("medio")), "filtro de severidade");
d.querySelector(".prob .go").click(); await sleep(400);
ok(d.querySelector(".hex.sel")?.dataset.mlb === d.querySelector(".prob .go").dataset.mlb, "'Abrir o anúncio no mapa' seleciona o anúncio");
// ficha lateral do anúncio
const ficha = d.getElementById("ficha"), aberta = () => ficha.classList.contains("visivel") && !ficha.hidden;
d.querySelector(".hex").dispatchEvent(new w.MouseEvent("click", { bubbles: true })); await sleep(500);
const corpoF = txt("fx-corpo");
ok(aberta() && ["Vendas hoje", "Margem de hoje", "Preço agora", "Se vender agora", "Estoque no ERP", "Ritmo", "No período", "Margem do período"].every((t) => corpoF.includes(t)), "ficha: os 8 indicadores da gaveta do Gerência");
ok(["O que fazer", "Vendas de hoje", "Hoje × período", "Para onde vai cada venda", "Alerta de venda", "Números do período", "Vendas e visitas por dia"].every((t) => corpoF.includes(t)), "ficha: o que fazer, vendas de hoje, hoje × período, composição, alerta, estoque e números do período");
ok(d.querySelectorAll("#fx-corpo .fx-mapa path").length === 27 && /Região que mais compra/.test(corpoF), "ficha: mapa do Brasil com os 27 estados e a região que mais compra");
ok(d.querySelectorAll("#fx-corpo .fx-cal polygon").length >= 85, "ficha: calendário de vendas em hexágonos (90 dias)");
ok(/Linha do tempo/.test(corpoF) && d.querySelectorAll("#fx-tl .fx-2g svg").length === 2 && d.querySelectorAll("#fx-tl tbody tr").length >= 1, "ficha: linha do tempo com os dois gráficos e 'O que mudou'");
d.querySelector('#fx-seg [data-dias="30"]').click(); await sleep(300);
ok(d.querySelector('#fx-seg [data-dias="30"]').getAttribute("aria-pressed") === "true" && /→/.test(txt("fx-tl")), "trocar a linha do tempo para 30 dias");
d.querySelector('[data-alerta="on"]').click(); await sleep(300);
ok(/Vigiando/.test(txt("fx-corpo")), "ligar o alerta de venda");
d.dispatchEvent(new w.KeyboardEvent("keydown", { key: "Escape", bubbles: true })); await sleep(350);
ok(!aberta(), "Esc fecha a ficha");
d.querySelector(".prob .go").click(); await sleep(500);
ok(aberta() && txt("fx-titulo") === D_titulo(d.querySelector(".prob .go").dataset.mlb), "'Ver o anúncio' abre a ficha do anúncio do problema");
d.getElementById("fx-fechar").click(); await sleep(350);
ok(!aberta(), "botão ✕ fecha a ficha");
const ord = d.querySelector("#feed .ord[data-mlb]");
ord.click(); await sleep(500);
ok(aberta() && txt("fx-titulo").length > 3, "clicar num pedido ao vivo abre a ficha");
d.getElementById("fx-fundo").click(); await sleep(350);
ok(!aberta(), "clicar fora fecha a ficha");
const antes = d.querySelectorAll("#feed .ord")[0]?.textContent;
await sleep(4000);
ok(/última venda há/.test(txt("lv")), "contador de última venda ativo");
const visivel = d.querySelector("main").textContent + d.querySelector("header").textContent;
const ruim = visivel.match(/.{0,50}\b(null|undefined|NaN|Infinity)\b.{0,50}/);
ok(!ruim, "sem null/undefined/NaN na página" + (ruim ? ": " + ruim[0] : ""));
ok(!PROIBIDOS.some((p) => p.test(d.documentElement.outerHTML)), "nenhum dado real (limpeza.local.mjs)");
ok(rede.length === 0, "nenhuma chamada de rede" + (rede.length ? ": " + rede.join(", ") : ""));
ok(erros.length === 0, "sem erros de JS" + (erros.length ? ":\n" + erros.join("\n").slice(0, 1500) : ""));
console.log(falhas ? `\n${falhas} falha(s)` : "\nTudo certo");
process.exit(falhas ? 1 : 0);
