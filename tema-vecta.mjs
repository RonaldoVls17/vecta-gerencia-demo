// Tema VECTA para a demo: escuro, inspirado em painéis de observabilidade (estilo Dynatrace),
// com as cores do site da VECTA (slate #0F172A, azul #0284C7, vermelho #E11D48).
// Não mexe no sistema real: só transforma o HTML gerado pelo build.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const AQUI = path.dirname(fileURLToPath(import.meta.url));

// Paleta
const C = {
  bg: "#0B1120", card: "#0F172A", card2: "#131D33", trilho: "#1E293B", borda: "#1F2A40",
  sb: "#070C18", sbHover: "#111A2E", sbLinha: "#152036",
  texto: "#E2E8F0", muted: "#94A3B8", soft: "#64748B",
  azul: "#0284C7", azulVivo: "#38BDF8", vermelho: "#F43F5E", verde: "#10B981", laranja: "#F59E0B", azulClaro: "#60A5FA",
};

// Cores fixas do frontend original (CSS e JavaScript, inclusive gráficos) -> tema escuro.
// Só hex -> hex (ou rgba onde a cor aparece apenas no CSS).
const MAPA = {
  "#F4F5F8": C.bg,
  "#F8F9FB": C.card2, "#F7F8FA": C.card2, "#FAFAFB": C.card2, "#F0FAF5": C.card2, "#f7f7f9": C.card2,
  "#F1F2F4": C.trilho, "#EEEFF2": C.trilho, "#ECEDF0": C.trilho, "#e6e6ea": C.trilho, "#e3e5ea": C.borda,
  "#E2E4E9": C.borda,
  "#1A1D20": C.texto, "#68707D": C.muted, "#9AA1AC": C.soft,
  "#14161A": C.azul, "#FFE000": C.azulVivo, "#D9BE00": "#0EA5E9",
  "#E53935": C.vermelho, "#00A86B": C.verde, "#F5A623": C.laranja, "#3B82F6": C.azulClaro, "#B7791F": "#FBBF24",
  "#23262C": C.sbLinha, "#20232A": C.sbLinha, "#2A2D33": C.sbLinha, "#1F2227": C.sbHover, "#2E3138": "#22304A",
  "#8B919B": "#7C8BA5", "#C9CDD3": "#CBD5E1", "#6B7280": C.soft,
  "#D3D6DC": "#2A3956", "#C5C9D0": "#334155",
  "#FDEBEA": "rgba(244,63,94,.14)", "#E4F7EF": "rgba(16,185,129,.14)", "#FEF3E0": "rgba(245,158,11,.13)", "#EAF1FF": "rgba(96,165,250,.14)",
  "#FDE3E1": "rgba(244,63,94,.16)", "#B3261E": "#FDA4AF", "#E6F4EA": "rgba(16,185,129,.16)", "#1B6E3A": "#6EE7B7",
  "#8A5A0B": "#FCD34D", "#F5D9A8": "rgba(245,158,11,.35)",
  "#FFFBE0": "rgba(2,132,199,.16)", "#FFF6BF": "rgba(56,189,248,.16)", "#7A6500": "#7DD3FC",
  "rgba(255,224,0,0.28)": "rgba(56,189,248,0.20)",
};

const CSS = `
:root { color-scheme:dark;
  --bg:${C.bg}; --card:${C.card}; --card2:${C.card2}; --border:${C.borda}; --text:${C.texto}; --muted:${C.muted}; --soft:${C.soft};
  --accent:${C.azulVivo}; --dark:${C.azul}; --green:${C.verde}; --red:${C.vermelho}; --orange:${C.laranja}; --blue:${C.azulClaro};
  --mono:'IBM Plex Mono',ui-monospace,SFMono-Regular,Menlo,monospace; --head:'Archivo',Inter,system-ui,sans-serif;
  --sb-w:244px; }
body { font-family:Inter,system-ui,-apple-system,sans-serif; background:var(--bg); color:var(--text); -webkit-font-smoothing:antialiased; }
a { color:${C.azulVivo}; }
::selection { background:rgba(56,189,248,.3); }
::-webkit-scrollbar-track { background:transparent; }

/* menu lateral */
.sidebar { background:${C.sb}; border-right:1px solid ${C.sbLinha}; }
.sb-brand { padding:15px 16px; border-bottom:1px solid ${C.sbLinha}; }
.sb-logo { background:none !important; width:34px; height:34px; border-radius:0; }
.sb-logo svg { width:34px; height:34px; display:block; }
.sb-brand b { font-family:var(--head); font-size:14px; font-weight:700; letter-spacing:.2px; }
.sb-brand b em { font-style:normal; color:${C.azulVivo}; font-weight:600; }
.sb-brand span { font-family:var(--mono); font-size:10px; color:${C.soft}; letter-spacing:.3px; }
.nav-cat { font-family:var(--mono); font-weight:500; font-size:10px; letter-spacing:1px; color:${C.soft}; border-top-color:${C.sbLinha}; }
.nav-cat .nav-cat-n { font-family:var(--mono); background:${C.sbHover}; color:${C.soft}; }
.nav-item { border-radius:6px; font-weight:500; color:#B6C2D4; padding:9px 12px; }
.nav-item:hover { background:${C.sbHover}; }
.nav-item.active { background:rgba(2,132,199,.16); color:#fff; box-shadow:inset 3px 0 0 ${C.azulVivo}; }
.nav-item.active svg { color:${C.azulVivo}; }
.nav-item.active .nav-chev, .nav-item.active .nav-soon { color:#fff; }
.nav-sub { border-left-color:${C.sbLinha}; }
.sb-foot { font-family:var(--mono); font-size:10px; border-top-color:${C.sbLinha}; display:flex; align-items:center; gap:8px; }
.sb-foot::before { content:""; width:7px; height:7px; border-radius:50%; background:${C.verde}; box-shadow:0 0 0 3px rgba(16,185,129,.18); }

/* barra superior */
.topbar { background:rgba(11,17,32,.88); backdrop-filter:blur(10px); -webkit-backdrop-filter:blur(10px); border-bottom:1px solid ${C.borda}; min-height:57px; }
.tb-title h1 { font-family:var(--head); font-size:17px; font-weight:700; letter-spacing:0; }
.tb-title span { font-family:var(--mono); font-size:10.5px; color:${C.soft}; }
.icon-only, .bell { border-color:${C.borda}; color:${C.muted}; background:${C.card}; }
.icon-only:hover, .bell:hover { background:${C.card2}; color:#fff; }
.bell-n { box-shadow:0 0 0 2px ${C.bg}; }
.period-tabs, .seg { background:${C.card}; border:1px solid ${C.borda}; border-radius:7px; padding:2px; }
.period-tab, .seg button { border-radius:5px; font-weight:500; color:${C.muted}; }
.period-tab:hover, .seg button:hover { color:#fff; }
.period-tab.active, .seg button.active { background:${C.azul}; color:#fff; }
.range input, .meta-pill, .meta-btn { background:${C.card}; border-color:${C.borda}; color:var(--text); }
.meta-pill small { font-family:var(--mono); font-weight:500; color:${C.soft}; }
.meta-pill b { font-family:var(--mono); font-weight:600; }
.meta-track, .mp-bar, .q-bar, .score-bar, .comp, .nota i { background:${C.trilho}; }
.mock-banner { background:linear-gradient(90deg,rgba(2,132,199,.18),rgba(2,132,199,.06)); color:#BAE6FD; border-bottom:1px solid rgba(56,189,248,.22); font-weight:500; letter-spacing:.1px; }
.mock-banner a { color:#fff !important; }

/* painéis no estilo "tile" */
.view { padding:18px 20px 40px; }
.panel, .kpi-strip, .band { background:${C.card}; border:1px solid ${C.borda}; border-radius:8px; }
.panel { box-shadow:0 1px 0 rgba(255,255,255,.02) inset; }
.panel-head { padding-bottom:10px; margin:-2px 0 12px; border-bottom:1px solid ${C.trilho}; }
.panel-head h2, .dr-sec h4, .dr-sub, .mud h5 { font-family:var(--mono); font-size:10.5px; font-weight:500; letter-spacing:1px; color:${C.muted}; display:flex; align-items:center; gap:8px; }
.panel-head h2::before { content:""; width:6px; height:6px; border-radius:1px; background:${C.azulVivo}; flex:none; }
.hint { color:${C.soft}; }
.band { border-left:3px solid ${C.azulVivo}; }
.band .tag, .kpi-l, .band-nums span, .kv div span, .dr-k span, .pj-cel span { font-family:var(--mono); font-weight:500; letter-spacing:.8px; color:${C.soft}; font-size:10px; }

/* indicadores: tiles separados */
.kpi-strip { background:${C.borda}; gap:1px; overflow:hidden; }
.kpi, .kpi-strip.four .kpi { background:${C.card}; border:0 !important; }
.kpi-v, .band .big, .mp-big, .score-big, .mn-pv, .dr-k b, .kv div b, .band-nums b, .pend .val b, .pj-cel b, .pj-res b {
  font-family:var(--mono); font-weight:600; letter-spacing:-.6px; }
.kpi-v { font-size:22px; color:#F8FAFC; }
.chip-var { font-family:var(--mono); font-weight:500; border-radius:4px; }
.chip-var.flat { background:${C.trilho}; }

/* chips, filtros e formulários */
.chip { background:${C.card}; border-color:${C.borda}; color:${C.texto}; border-radius:6px; font-weight:500; }
.chip:hover { background:${C.card2}; }
.chip.active { background:${C.azul}; border-color:${C.azul}; color:#fff; }
.chip .n { font-family:var(--mono); background:${C.trilho}; color:${C.muted}; }
.chip.active .n { background:rgba(255,255,255,.18); color:#fff; }
input, select, textarea { background:${C.card2} !important; color:var(--text) !important; border-color:${C.borda} !important; }
input:focus, select:focus, textarea:focus { outline:2px solid rgba(56,189,248,.45); outline-offset:0; }
input:disabled { color:${C.soft} !important; }
.btn { background:${C.azul}; color:#fff; border-radius:6px; font-weight:600; }
.btn:hover { filter:brightness(1.1); }
.btn.ghost { background:transparent; color:${C.texto}; border:1px solid ${C.borda}; }
.btn.ghost:hover { background:${C.card2}; }
.btn.accent { background:${C.azulVivo}; color:#04111F; }

/* tabelas */
.table-wrap { border-color:${C.borda}; border-radius:6px; }
table.tbl th { background:#0D1528; color:${C.soft}; font-family:var(--mono); font-weight:500; letter-spacing:.8px; font-size:10px; border-bottom-color:${C.borda}; }
table.tbl th:hover:not(.nosort) { color:#fff; }
table.tbl td { border-bottom-color:${C.sbLinha}; }
table.tbl td.num { font-family:var(--mono); font-size:12px; }
table.tbl tbody tr:hover td, .pend:hover, .mud-row:hover { background:${C.card2}; }
table.tbl tbody tr.sel td { background:rgba(2,132,199,.16); }
.t-sub { color:${C.soft}; }
.pend, .mud-row, .chk, .rc, .acts .row { border-bottom-color:${C.sbLinha}; }
tr.grp td { background:#0D1528; font-family:var(--mono); font-weight:500; }
.bdg { border-radius:4px; font-weight:600; background:${C.trilho}; color:${C.muted}; }
.bdg.dark { background:${C.azul}; color:#fff; }

/* gaveta, modais e avisos */
.drawer { background:#0C1426; border-left:1px solid ${C.borda}; box-shadow:-16px 0 40px rgba(0,0,0,.45); }
.dr-head { border-bottom-color:${C.borda}; }
.dr-head h3 { font-family:var(--head); font-size:16px; }
.dr-k, .todo li, .mud-sum, .mn-cfg, .pj-cel { background:${C.card}; border-color:${C.borda}; }
.dr-backdrop, .modal-backdrop, .sb-backdrop { background:rgba(2,6,15,.6); }
.modal-box { background:${C.card}; border:1px solid ${C.borda}; }
.soon .big { background:${C.card}; border-color:${C.borda}; }
#toast div { background:#1E293B; border:1px solid #334155; }
.rc.tot { border-top-color:${C.azulVivo}; }
.mp-bar .m { background:#fff; }
.mn-preco { background:${C.card}; border-color:${C.borda}; }
.mn-img { background:${C.card2}; border-color:${C.borda}; }

/* estilos inline vindos do JavaScript */
[style*="background:#fff"], [style*="background: #fff"], [style*="background:#FFF"] { background:${C.card} !important; }

@media (max-width:899px) { .topbar { backdrop-filter:none; background:${C.bg}; } }
`;

const JS_GRAFICOS = `
(function () {
  if (!window.Chart) return;
  var d = Chart.defaults;
  d.color = "${C.muted}";
  d.borderColor = "${C.trilho}";
  d.font.family = "Inter, system-ui, sans-serif";
  if (d.plugins && d.plugins.tooltip) {
    var t = d.plugins.tooltip;
    t.backgroundColor = "#0B1222"; t.borderColor = "#334155"; t.borderWidth = 1;
    t.titleColor = "#F8FAFC"; t.bodyColor = "${C.texto}"; t.padding = 10; t.cornerRadius = 6;
  }
  if (d.plugins && d.plugins.legend && d.plugins.legend.labels) d.plugins.legend.labels.color = "${C.muted}";
})();
`;

const FONTES = '<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>' +
  '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Archivo:wght@500;600;700&family=IBM+Plex+Mono:wght@400;500;600&family=Inter:wght@400;500;600;700;800&display=swap">';

const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Textos que citam cores do visual original
const TEXTOS = [
  ["A linha preta marca o ritmo esperado", "A linha branca marca o ritmo esperado"],
  ["a linha amarela é a projeção", "a linha azul-clara é a projeção"],
];

// 1) Troca as cores fixas. Rodar ANTES de embutir Chart.js e a camada de demo (só o código do sistema).
export function trocarCores(html) {
  // "background:#fff" vira card escuro; "color:#fff" (texto claro) continua branco
  html = html.replace(/background(-color)?\s*:\s*#fff(fff)?\b/gi, (m, c) => `background${c || ""}:${C.card}`);
  for (const [de, para] of Object.entries(MAPA)) {
    const re = de.startsWith("#") ? new RegExp(escRe(de) + "(?![0-9A-Fa-f])", "gi") : new RegExp(escRe(de), "g");
    html = html.replace(re, para);
  }
  for (const [de, para] of TEXTOS) html = html.split(de).join(para);
  return html;
}

// 2) Acrescenta fontes, CSS do tema e logo. Rodar depois das trocas de marca.
export function aplicarTema(html) {
  const logo = fs.readFileSync(path.join(AQUI, "assets", "vecta-logo-claro.svg"), "utf8");
  html = html.replace(/<div class="sb-logo">[^<]*<\/div>/, () => `<div class="sb-logo">${logo}</div>`);
  html = html.replace(/<b>VECTA Gerência<\/b>/, "<b>VECTA <em>Gerência</em></b>");
  html = html.replace(/<\/head>/i, () => `${FONTES}\n<style id="tema-vecta">${CSS}</style>\n</head>`);
  return html;
}

// 3) Padrões dos gráficos (eixos, grade, tooltip). Vai logo depois do Chart.js.
export const scriptGraficos = JS_GRAFICOS;
