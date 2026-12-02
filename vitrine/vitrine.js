// Vitrine do VECTA Gerência: uma página única, no estilo de painel de observabilidade.
// Os dados vêm do mesmo mock do sistema (src/mock.js), executado aqui no navegador.
import { handleMock } from "@gerencia/mock";
import mapaBR from "@svg-maps/brazil"; // contorno dos estados (CC BY 4.0, Victor Cazanave)

// ---------------------------------------------------------------- utilidades
const $ = (id) => document.getElementById(id);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const nf0 = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });
const brl = (v) => "R$ " + nf0.format(Math.round(v || 0));
const brl2 = (v) => (v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const pct = (v, d = 1) => (v == null || !isFinite(v) ? "—" : v.toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d }) + "%");
const sinal = (v, d = 1) => (v == null || !isFinite(v) ? "—" : (v > 0 ? "+" : "") + pct(v, d));
const classeVar = (v) => (v == null || Math.abs(v) < 0.5 ? "flat" : v > 0 ? "up" : "down");
const ddmm = (s) => (s ? s.slice(8, 10) + "/" + s.slice(5, 7) : "—");
const diasDesde = (s, hoje) => Math.max(0, Math.round((Date.parse(hoje + "T12:00:00Z") - Date.parse(s + "T12:00:00Z")) / 864e5));
const reduzMov = matchMedia("(prefers-reduced-motion: reduce)").matches;
const COR = { ok: "#10B981", atencao: "#F59E0B", problema: "#E11D48", parado: "#CBD5E1" };
const NOME_ESTADO = { ok: "Saudável", atencao: "Atenção", problema: "Problema", parado: "Sem venda" };
const ORDEM_ESTADO = { problema: 0, atencao: 1, ok: 2, parado: 3 };

async function api(caminho) {
  const url = new URL(caminho, "https://demo.local");
  const r = await handleMock(url, new Request(url));
  return r ? r.json() : null;
}
const cache = new Map();
const uma = (k, f) => { if (!cache.has(k)) cache.set(k, f()); return cache.get(k); };
const timeline = (mlb) => uma("tl" + mlb, () => api(`/api/anuncio/timeline?mlb=${mlb}&dias=90`));
const detalhe = (mlb) => uma("dt" + mlb, () => api(`/api/anuncio/detalhe?mlb=${mlb}`));
const serie = (mlb) => uma("se" + mlb, () => api(`/api/performance/serie?mlb=${mlb}&periodo=30`));

// mini gráfico de linha/área em SVG (largura relativa, viewBox fixo)
function spark(vals, { cor = "#0284C7", w = 200, h = 38, area = true, base = null } = {}) {
  const v = vals.map((x) => (x == null || !isFinite(x) ? 0 : x));
  if (!v.length) return "";
  const min = Math.min(...v, base ?? Infinity), max = Math.max(...v), rng = max - min || 1;
  const pts = v.map((y, i) => [(i / Math.max(1, v.length - 1)) * w, h - 2 - ((y - min) / rng) * (h - 6)]);
  const d = pts.map((p, i) => (i ? "L" : "M") + p[0].toFixed(1) + " " + p[1].toFixed(1)).join("");
  const a = area ? `<path d="${d}L${w} ${h}L0 ${h}Z" fill="${cor}" opacity=".10"/>` : "";
  return `<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true">${a}<path d="${d}" fill="none" stroke="${cor}" stroke-width="1.6" vector-effect="non-scaling-stroke"/></svg>`;
}

// ---------------------------------------------------------------- estado
const S = { grupo: "nenhum", cor: "saude", sev: "todos", sel: null };
let D; // dados carregados

// ---------------------------------------------------------------- regras de saúde
function avaliar(it) {
  const p = [];
  const est = D.estoque.get(it.sku) || D.estoque.get(it.mlb);
  const vari = it.unidades_anterior > 0 ? ((it.unidades - it.unidades_anterior) / it.unidades_anterior) * 100 : null;
  const conv = it.visitas ? (it.unidades / it.visitas) * 100 : 0;
  const ativo = /^activ/i.test(it.status);
  if (ativo && it.unidades > 0 && it.margem_pct < 0)
    p.push({ tipo: "margem", sev: "alto", nome: "Vendendo com prejuízo", impacto: -it.margem_rs, rotImp: "de prejuízo em 30 dias" });
  if (vari != null && it.unidades_anterior >= 5 && vari <= -20)
    p.push({ tipo: "queda", sev: vari <= -40 ? "alto" : "medio", nome: vari <= -99 ? "Parou de vender" : `Vendas caíram ${pct(Math.abs(vari), 0)}`, impacto: Math.max(0, it.faturamento_anterior - it.faturamento), rotImp: "a menos que os 30 dias anteriores", vari });
  if (est && ativo && (est.nivel === "zerado" || est.nivel === "critico"))
    p.push({ tipo: "estoque", sev: "alto", nome: est.nivel === "zerado" ? "Sem estoque e com procura" : `Estoque acaba em ${nf0.format(Math.ceil(est.cobertura_dias))} dias`, impacto: (est.faturamento_30d / 30) * 7, rotImp: "por semana em risco", est });
  else if (est && ativo && est.nivel === "baixo")
    p.push({ tipo: "estoque", sev: "medio", nome: `Estoque acaba em ${nf0.format(Math.ceil(est.cobertura_dias))} dias`, impacto: (est.faturamento_30d / 30) * 7, rotImp: "por semana em risco", est });
  const rv = D.rever.get(it.mlb);
  if (rv && (rv.resultado_rs ?? 0) < 0)
    p.push({ tipo: "ads", sev: "medio", nome: "ADS gastando sem retorno", impacto: -rv.resultado_rs, rotImp: "de resultado no ADS em 30 dias", rv });
  if (!ativo && it.estoque > 0)
    p.push({ tipo: "pausado", sev: "medio", nome: "Pausado com estoque", impacto: it.faturamento_anterior, rotImp: "faturava nos 30 dias anteriores" });
  if (ativo && it.visitas >= D.q75 && conv < D.convMedia / 2)
    p.push({ tipo: "conversao", sev: "medio", nome: "Muita visita, pouca venda", impacto: Math.max(0, (D.convMedia / 100) * it.visitas - it.unidades) * it.preco, rotImp: "se convertesse como a loja", conv });
  if (ativo && it.unidades > 0 && it.margem_pct >= 0 && it.margem_pct < 5)
    p.push({ tipo: "margembaixa", sev: "baixo", nome: "Margem abaixo do mínimo (5%)", impacto: 0 });
  let estado = "ok";
  if (p.some((x) => x.sev === "alto")) estado = "problema";
  else if (p.some((x) => x.sev === "medio" || x.sev === "baixo")) estado = "atencao";
  else if (it.unidades === 0) estado = "parado";
  return { ...it, vari, conv, est, rv, rec: D.recomendados.get(it.mlb), probs: p, estado };
}

// causa provável a partir da linha do tempo e da projeção
function causa(a, pb, tl) {
  const evs = (tl?.eventos || []).slice().sort((x, y) => (x.data < y.data ? 1 : -1));
  const ult = (campos) => evs.find((e) => campos.includes(e.campo) && diasDesde(e.data, D.hoje) <= 45);
  if (pb.tipo === "queda") {
    const pj = D.projecao.get(a.mlb);
    if (pj) return { txt: `<b>Preço subiu ${pct(pj.alta_pct, 0)} em ${ddmm(pj.dia_reajuste)}</b> (${brl2(pj.preco_antes)} → ${brl2(pj.preco_depois)}) e o ritmo caiu de ${nf0.format(pj.ritmo_antes)} para ${nf0.format(pj.ritmo_depois)} vendas por dia.`, desde: pj.dia_reajuste };
    const vVis = a.visitas_anterior ? ((a.visitas - a.visitas_anterior) / a.visitas_anterior) * 100 : null;
    const convA = a.visitas_anterior ? (a.unidades_anterior / a.visitas_anterior) * 100 : null;
    const e = (tl?.eventos || []).slice().sort((x, y) => (x.data < y.data ? 1 : -1)).find((x) => x.campo === "preco_publicado" && x.var_pct >= 5 && diasDesde(x.data, D.hoje) <= 45);
    if (e) return { txt: `<b>Preço publicado subiu ${pct(e.var_pct, 1)} em ${ddmm(e.data)}</b> (${brl2(e.de)} → ${brl2(e.para)}), logo antes da queda.`, desde: e.data };
    if (vVis != null && vVis <= -15) return { txt: `<b>As visitas caíram ${pct(Math.abs(vVis), 0)}</b> (${nf0.format(a.visitas_anterior)} → ${nf0.format(a.visitas)}): o anúncio perdeu exposição na busca ou no ADS.`, desde: null };
    if (convA != null && convA > 0) return { txt: `<b>As visitas se mantiveram e a conversão caiu de ${pct(convA, 2)} para ${pct(a.conv, 2)}</b>: preço ou concorrente mais barato na mesma busca.`, desde: null };
    return { txt: "Sem mudança de preço, custo ou visitas: <b>vale olhar a concorrência</b>.", desde: null };
  }
  if (pb.tipo === "margem") {
    const e = ult(["custo"]);
    if (e && e.var_pct > 0) return { txt: `<b>Custo no ERP subiu ${pct(e.var_pct, 1)} em ${ddmm(e.data)}</b> e o preço não acompanhou.`, desde: e.data };
    return { txt: `<b>Custo, frete e taxas passam do preço</b>: cada venda deixa ${brl2(a.margem_atual_rs)} hoje.`, desde: null };
  }
  if (pb.tipo === "estoque") {
    const g = pb.est.gargalo ? ` O gargalo é o componente ${esc(pb.est.gargalo.sku)}, que monta só ${pb.est.gargalo.monta} kits.` : "";
    return { txt: `<b>${nf0.format(pb.est.saldo)} un. no ERP</b> para um ritmo de ${pb.est.ritmo_dia.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} vendas por dia.${g}`, desde: D.hoje };
  }
  if (pb.tipo === "ads") return { txt: `<b>${nf0.format(pb.rv.cliques || 0)} cliques e ${brl2(pb.rv.custo)} gastos</b> com ${nf0.format(pb.rv.vendas_ads || 0)} venda(s) atribuída(s) ao ADS.`, desde: null };
  if (pb.tipo === "conversao") return { txt: `<b>Converte ${pct(pb.conv, 2)}</b> contra ${pct(D.convMedia, 2)} da loja: a visita chega, mas não fecha.`, desde: null };
  if (pb.tipo === "pausado") return { txt: `<b>${nf0.format(a.estoque)} un. paradas</b> no estoque enquanto o anúncio está pausado.`, desde: null };
  return { txt: "", desde: null };
}

function acoes(a, det) {
  const out = [];
  for (const pb of a.probs) {
    if (pb.tipo === "margem" || pb.tipo === "margembaixa") {
      const pr = det?.precificacao;
      out.push(pr && pr.preco_sugerido > a.preco
        ? `Subir o preço para ${brl2(pr.preco_sugerido)} (margem mínima). Abaixo de ${brl2(pr.preco_equilibrio)} cada venda dá prejuízo.`
        : "Rever custo, frete e preço: a margem está abaixo do mínimo de 5%.");
    }
    if (pb.tipo === "queda") out.push("Rever o último reajuste de preço ou a posição frente aos concorrentes.");
    if (pb.tipo === "estoque") out.push(`Repor ${nf0.format(pb.est.repor_unidades)} un. para cobrir 30 dias de vendas.`);
    if (pb.tipo === "ads") out.push("Tirar do ADS ou mover para uma campanha com ACOS que a margem aguente.");
    if (pb.tipo === "conversao") out.push("Revisar fotos, título e preço: o anúncio atrai, mas não converte.");
    if (pb.tipo === "pausado") out.push("Reativar o anúncio: há estoque parado.");
  }
  if (!out.length && a.rec) out.push(`Saudável e com margem: candidato a entrar no ADS (ACOS máximo de ${pct(a.rec.acos_max, 1)}).`);
  if (!out.length) out.push("Nada a fazer agora. O anúncio segue no monitoramento.");
  return [...new Set(out)];
}

// ---------------------------------------------------------------- 1. saúde
function renderSaude() {
  const it = D.itens;
  const peso = { ok: 1, atencao: 0.6, problema: 0.15, parado: 0 };
  const fatTot = it.reduce((s, a) => s + Math.max(a.faturamento, a.faturamento_anterior), 0) || 1;
  const nota = Math.round((100 * it.reduce((s, a) => s + Math.max(a.faturamento, a.faturamento_anterior) * peso[a.estado], 0)) / fatTot);
  const conta = { ok: 0, atencao: 0, problema: 0, parado: 0 };
  it.forEach((a) => conta[a.estado]++);
  const impacto = D.problemas.reduce((s, p) => s + p.impacto, 0);
  const rotulo = nota >= 80 ? "Saudável" : nota >= 55 ? "Pede atenção" : "Crítica";
  const corNota = nota >= 80 ? COR.ok : nota >= 55 ? COR.atencao : COR.problema;
  $("hero-t").textContent = `${D.problemas.length} anúncios pedem ação e colocam ${brl(impacto)} em jogo`;
  const C = 2 * Math.PI * 80;
  $("health").innerHTML = `
    <div class="ring" role="img" aria-label="Nota de saúde ${nota} de 100">
      <svg viewBox="0 0 190 190"><circle cx="95" cy="95" r="80" fill="none" stroke="#E2E8F0" stroke-width="14"/>
      <circle id="ring-arc" cx="95" cy="95" r="80" fill="none" stroke="${corNota}" stroke-width="14" stroke-linecap="round" stroke-dasharray="${C}" stroke-dashoffset="${C}" style="transition:stroke-dashoffset 1.2s ease-out"/></svg>
      <div class="c"><b>${nota}</b><span>de 100</span><span>${rotulo}</span></div>
    </div>
    <div>
      <h3>Loja ${rotulo.toLowerCase()}: ${conta.problema} anúncio${conta.problema === 1 ? "" : "s"} em estado crítico</h3>
      <p>A nota pesa cada anúncio pelo faturamento: um problema num anúncio que vende muito derruba mais do que num que vende pouco.</p>
      <div class="states">${["problema", "atencao", "ok", "parado"].map((k) => `<div class="st"><b>${conta[k]}</b><span><i class="sw" style="background:${COR[k]}"></i>${NOME_ESTADO[k]}</span></div>`).join("")}</div>
    </div>`;
  requestAnimationFrame(() => setTimeout(() => { const a = $("ring-arc"); if (a) a.style.strokeDashoffset = C * (1 - nota / 100); }, 60));

  // indicadores com mini gráfico
  const soma = (k) => it.reduce((s, a) => s + (a[k] || 0), 0);
  const fat = soma("faturamento"), fatA = soma("faturamento_anterior");
  const un = soma("unidades"), unA = soma("unidades_anterior"), vis = soma("visitas"), visA = soma("visitas_anterior");
  const r = D.resumo;
  const marg = (r.atual.margem_liquida_rs / r.atual.faturamento) * 100, margA = (r.anterior.margem_liquida_rs / r.anterior.faturamento) * 100;
  const conv = (un / vis) * 100, convA = (unA / visA) * 100;
  const ev = D.evolucao.atual;
  const pub = D.pub.resumo;
  const kp = [
    { l: "Faturamento · 30 dias", v: brl(fat), d: ((fat - fatA) / fatA) * 100, s: ev.map((x) => x.faturamento), c: "#0284C7" },
    { l: "Margem líquida", v: pct(marg), d: marg - margA, pp: true, s: ev.map((x) => x.lucro), c: "#10B981" },
    { l: "Conversão", v: pct(conv, 2), d: conv - convA, pp: true, s: ev.map((x) => x.unidades), c: "#7C3AED" },
    { l: "ROAS do Mercado Ads", v: pub.roas.toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + "x", extra: `ACOS ${pct(pub.acos)} · ${brl(pub.investimento)} investidos`, s: null },
  ];
  $("kpis").innerHTML = kp.map((k) => `<div class="kpi"><span class="lbl">${k.l}</span><span class="num">${k.v}</span>` +
    (k.extra ? `<span class="var flat">${k.extra}</span>` : `<span class="var ${classeVar(k.d)}">${k.pp ? (k.d > 0 ? "+" : "") + k.d.toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + " p.p." : sinal(k.d)} vs 30 dias anteriores</span>`) +
    (k.s ? spark(k.s, { cor: k.c }) : barrasCampanhas()) + `</div>`).join("");
}
function barrasCampanhas() {
  const cs = D.pub.campanhas, max = Math.max(...cs.map((c) => c.roas));
  return `<svg viewBox="0 0 200 38" preserveAspectRatio="none" aria-hidden="true">${cs.map((c, i) => {
    const w = (c.roas / max) * 196, y = i * (38 / cs.length) + 2;
    return `<rect x="0" y="${y}" width="${w}" height="${38 / cs.length - 5}" rx="2" fill="${c.situacao === "acima" ? "#F59E0B" : "#10B981"}" opacity=".85"/>`;
  }).join("")}</svg>`;
}

// ---------------------------------------------------------------- 2. colmeia
function corDe(a) {
  if (S.cor === "saude") return COR[a.estado];
  const esc3 = (v, lo, hi) => { // vermelho -> cinza -> verde
    const t = Math.max(-1, Math.min(1, v < 0 ? v / Math.abs(lo) : v / hi));
    const m = (c1, c2, f) => c1.map((x, i) => Math.round(x + (c2[i] - x) * f));
    const cz = [203, 213, 225], vm = [225, 29, 72], vd = [16, 185, 129];
    const c = t < 0 ? m(cz, vm, -t) : m(cz, vd, t);
    return `rgb(${c.join(",")})`;
  };
  if (S.cor === "margem") return a.unidades ? esc3(a.margem_pct, -15, 25) : COR.parado;
  return a.vari == null ? COR.parado : esc3(a.vari, -60, 60);
}
function grupos() {
  const it = D.itens.slice().sort((x, y) => ORDEM_ESTADO[x.estado] - ORDEM_ESTADO[y.estado] || y.faturamento - x.faturamento);
  if (S.grupo === "nenhum") return [{ nome: "Todos os anúncios", itens: it }];
  const chave = {
    marca: (a) => a.marca || "Sem marca",
    tipo: (a) => a.tipo_anuncio + (a.full ? " · Full" : ""),
    ads: (a) => (a.rv && a.rv.ads_status === "active" ? "No ADS" : a.rec ? "Merecem ADS" : "Fora do ADS"),
  }[S.grupo];
  const m = new Map();
  it.forEach((a) => { const k = chave(a); if (!m.has(k)) m.set(k, []); m.get(k).push(a); });
  return [...m.entries()].map(([nome, itens]) => ({ nome, itens, fat: itens.reduce((s, a) => s + a.faturamento, 0) })).sort((a, b) => b.fat - a.fat);
}
function hexSvg(itens, r, colsFixas) {
  const n = itens.length, cols = colsFixas || Math.max(1, Math.min(n, Math.ceil(Math.sqrt(n * 1.3))));
  const rows = Math.ceil(n / cols), w = Math.sqrt(3) * r;
  const W = w * (cols + (rows > 1 ? 0.5 : 0)) + 4, H = r * 1.5 * (rows - 1) + 2 * r + 4;
  const poly = Array.from({ length: 6 }, (_, k) => { const ang = (Math.PI / 180) * (60 * k - 30); return [(r * 0.93 * Math.cos(ang)).toFixed(2), (r * 0.93 * Math.sin(ang)).toFixed(2)].join(","); }).join(" ");
  const hs = itens.map((a, i) => {
    const row = Math.floor(i / cols), col = i % cols;
    const x = 2 + w / 2 + col * w + (row % 2 ? w / 2 : 0), y = 2 + r + row * r * 1.5;
    return `<g class="hex${S.sel === a.mlb ? " sel" : ""}" data-mlb="${a.mlb}" tabindex="0" role="button" aria-label="${esc(a.titulo)}, ${NOME_ESTADO[a.estado]}" transform="translate(${x.toFixed(1)} ${y.toFixed(1)})"><polygon class="hx" points="${poly}" fill="${corDe(a)}"/></g>`;
  });
  return `<svg width="${W.toFixed(0)}" height="${H.toFixed(0)}" viewBox="0 0 ${W.toFixed(1)} ${H.toFixed(1)}">${hs.join("")}</svg>`;
}
function renderMapa() {
  const largura = $("groups").clientWidth || 520;
  let r = innerWidth < 560 ? 15 : 21, cols = 0;
  if (S.grupo === "nenhum") { // uma colmeia só, ocupando a largura do quadro
    cols = Math.min(D.itens.length, Math.max(5, Math.ceil(Math.sqrt(D.itens.length * 1.6))));
    r = Math.min(42, (largura - 8) / ((cols + 0.5) * Math.sqrt(3)));
  }
  $("groups").innerHTML = grupos().map((g) => `<div class="group">${S.grupo === "nenhum" ? "" : `<h4>${esc(g.nome)} <i>${g.itens.length}</i></h4>`}${hexSvg(g.itens, r, cols)}</div>`).join("");
  const conta = {}; D.itens.forEach((a) => (conta[a.estado] = (conta[a.estado] || 0) + 1));
  $("legend").innerHTML = S.cor === "saude"
    ? ["problema", "atencao", "ok", "parado"].map((k) => `<span><i class="sw" style="background:${COR[k]}"></i>${NOME_ESTADO[k]} <b class="mono">${conta[k] || 0}</b></span>`).join("")
    : `<span>${S.cor === "margem" ? "−15%" : "−60%"}</span><i class="grad" style="background:linear-gradient(90deg,#E11D48,#CBD5E1,#10B981)"></i><span>${S.cor === "margem" ? "+25% margem líquida" : "+60% vendas vs 30 dias anteriores"}</span><span><i class="sw" style="background:${COR.parado}"></i>sem venda</span>`;
  $("mapa-t").textContent = `${D.itens.length} anúncios: ${conta.problema || 0} críticos, ${conta.atencao || 0} em atenção`;
}
function ligarMapa() {
  const tip = $("tip");
  const mostrar = (g) => {
    const a = D.porMlb.get(g.dataset.mlb); if (!a) return;
    const b = g.getBoundingClientRect();
    tip.innerHTML = `<b>${esc(a.titulo)}</b><div><span>estado</span><em>${NOME_ESTADO[a.estado]}</em></div><div><span>faturamento 30d</span><em>${brl(a.faturamento)}</em></div><div><span>margem</span><em>${a.unidades ? pct(a.margem_pct) : "—"}</em></div><div><span>vendas vs anterior</span><em>${sinal(a.vari, 0)}</em></div>` +
      (a.probs[0] ? `<div><span>principal</span><em>${esc(a.probs[0].nome)}</em></div>` : "");
    tip.classList.add("on");
    const tw = tip.offsetWidth, th = tip.offsetHeight;
    let x = b.left + b.width / 2 - tw / 2, y = b.top - th - 10;
    if (y < 70) y = b.bottom + 10;
    tip.style.left = Math.max(8, Math.min(innerWidth - tw - 8, x)) + "px"; tip.style.top = y + "px";
  };
  const gs = $("groups");
  gs.addEventListener("mouseover", (e) => { const g = e.target.closest(".hex"); if (g) mostrar(g); });
  gs.addEventListener("mouseout", (e) => { if (e.target.closest(".hex")) tip.classList.remove("on"); });
  gs.addEventListener("focusin", (e) => { const g = e.target.closest(".hex"); if (g) mostrar(g); });
  gs.addEventListener("focusout", () => tip.classList.remove("on"));
  gs.addEventListener("click", (e) => { const g = e.target.closest(".hex"); if (g) { tip.classList.remove("on"); selecionar(g.dataset.mlb); abrirFicha(g.dataset.mlb, g); } });
  gs.addEventListener("keydown", (e) => { const g = e.target.closest(".hex"); if (g && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); selecionar(g.dataset.mlb); abrirFicha(g.dataset.mlb, g); } });
  addEventListener("scroll", () => tip.classList.remove("on"), { passive: true });
  for (const [id, k] of [["seg-grupo", "grupo"], ["seg-cor", "cor"]]) {
    $(id).addEventListener("click", (e) => {
      const b = e.target.closest("button"); if (!b) return;
      S[k] = b.dataset.v;
      $(id).querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
      renderMapa();
    });
  }
  let t; addEventListener("resize", () => { clearTimeout(t); t = setTimeout(renderMapa, 150); });
}

// ---------------------------------------------------------------- tela de entidade
function topologia(a, det, tl) {
  const custoEv = (tl?.eventos || []).find((e) => e.campo === "custo" && diasDesde(e.data, D.hoje) <= 30 && e.var_pct > 0);
  const pr = det?.preco || {};
  const est = det?.estoque || {};
  const nivelCor = { zerado: COR.problema, critico: COR.problema, baixo: COR.atencao };
  const adsAtivo = a.rv && a.rv.ads_status === "active";
  const nos = [
    { t: "Custo no ERP", v: brl2(pr.custo_hoje ?? a.custo), s: custoEv ? `subiu ${pct(custoEv.var_pct, 1)} em ${ddmm(custoEv.data)}` : "sem mudança em 30 dias", c: custoEv ? COR.atencao : COR.ok },
    { t: "Preço no ML", v: brl2(pr.atual ?? a.preco), s: `margem ${pct(pr.margem_atual_pct ?? a.margem_atual_pct)}`, c: (pr.margem_atual_pct ?? 0) < 0 ? COR.problema : (pr.margem_atual_pct ?? 0) < 5 ? COR.atencao : COR.ok },
    { t: "Frete", v: brl2(pr.frete ?? a.frete), s: a.full ? "Full" : "Mercado Envios", c: "#94A3B8" },
    { t: "Comissão + impostos", v: pct((pr.taxa_pct ?? a.taxa_pct) + (pr.encargos_pct ?? a.encargos_pct), 0), s: `ML ${pct(pr.taxa_pct ?? a.taxa_pct, 0)} · fixos ${pct(pr.encargos_pct ?? a.encargos_pct, 0)}`, c: "#94A3B8" },
    { t: "Estoque no ERP", v: `${nf0.format(est.saldo ?? a.estoque)} un.`, s: est.cobertura_dias != null ? `cobre ${nf0.format(est.cobertura_dias)} dias` : "—", c: nivelCor[est.nivel] || COR.ok },
    { t: "Mercado Ads", v: adsAtivo ? "Ativo" : a.rec ? "Merece ADS" : "Fora", s: adsAtivo ? (a.rv.resultado_rs < 0 ? `${brl(a.rv.custo)} sem retorno` : "dando retorno") : a.rec ? `ACOS máx. ${pct(a.rec.acos_max, 0)}` : "margem não comporta", c: adsAtivo ? (a.rv.resultado_rs < 0 ? COR.atencao : COR.ok) : a.rec ? "#0284C7" : "#94A3B8" },
  ];
  const W = 560, H = 300, cx = W / 2, cy = H / 2, nw = 150, nh = 52;
  const pos = [[18, 18], [W - nw - 18, 18], [18, cy - nh / 2], [W - nw - 18, cy - nh / 2], [18, H - nh - 18], [W - nw - 18, H - nh - 18]];
  const linhas = nos.map((n, i) => { const [x, y] = pos[i]; const ax = x < cx ? x + nw : x, ay = y + nh / 2;
    return `<path d="M${cx} ${cy} C ${(cx + ax) / 2} ${cy}, ${(cx + ax) / 2} ${ay}, ${ax} ${ay}" fill="none" stroke="${n.c}" stroke-width="1.6" opacity=".7"/><circle cx="${ax}" cy="${ay}" r="3" fill="${n.c}"/>`; }).join("");
  const caixas = nos.map((n, i) => { const [x, y] = pos[i];
    return `<g transform="translate(${x} ${y})"><rect width="${nw}" height="${nh}" rx="10" fill="#FFFFFF" stroke="${n.c}" stroke-opacity=".7"/><rect width="3" height="${nh - 16}" x="0" y="8" rx="1.5" fill="${n.c}"/>
      <text x="12" y="17" font-size="10" fill="#94A3B8">${esc(n.t)}</text><text x="12" y="33" font-size="13" font-weight="600" fill="#0F172A">${esc(n.v)}</text><text x="12" y="46" font-size="9.5" fill="#64748B">${esc(n.s)}</text></g>`; }).join("");
  const centro = `<g transform="translate(${cx} ${cy})"><circle r="44" fill="#FFFFFF" stroke="${COR[a.estado]}" stroke-width="2.5"/><circle r="52" fill="none" stroke="${COR[a.estado]}" stroke-opacity=".25"/>
    <text text-anchor="middle" y="-4" font-size="10" fill="#64748B">anúncio</text><text text-anchor="middle" y="13" font-size="12.5" font-weight="600" fill="#0F172A">${esc(a.sku)}</text></g>`;
  const lista = `<ul class="topo-lista">${nos.map((n) => `<li><i class="sw" style="background:${n.c}"></i><span>${esc(n.t)}</span><b>${esc(n.v)}</b><small>${esc(n.s)}</small></li>`).join("")}</ul>`;
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Dependências do anúncio">${linhas}${caixas}${centro}</svg>${lista}`;
}
async function selecionar(mlb, rolar = false) {
  S.sel = mlb;
  document.querySelectorAll(".hex").forEach((g) => g.classList.toggle("sel", g.dataset.mlb === mlb));
  const a = D.porMlb.get(mlb); if (!a) return;
  const [det, tl, se] = await Promise.all([detalhe(mlb), timeline(mlb), serie(mlb)]);
  if (S.sel !== mlb) return;
  const evs = (tl?.eventos || []).slice().sort((x, y) => (x.data < y.data ? 1 : -1)).slice(0, 5);
  const fmtEv = (e) => e.tipo === "brl" ? `${brl2(e.de)} → ${brl2(e.para)}` : `${pct(e.de)} → ${pct(e.para)}`;
  const s = se?.serie || [];
  const badges = `<span class="badge">${esc(a.tipo_anuncio)}</span>${a.full ? '<span class="badge blue">Full</span>' : ""}${/^activ/i.test(a.status) ? '<span class="badge green">Ativo</span>' : '<span class="badge orange">Pausado</span>'}` +
    a.probs.filter((p) => p.sev !== "baixo").map((p) => `<span class="badge ${p.sev === "alto" ? "red" : "orange"}">${esc(p.nome)}</span>`).join("");
  $("ent").innerHTML = `
    <div class="ent-h"><i class="sw" style="background:${COR[a.estado]}"></i><div><h3>${esc(a.titulo)}</h3>
      <div class="ent-meta">${esc(a.mlb)} · SKU ${esc(a.sku)} · ${esc(a.marca)} · publicado há ${nf0.format(a.dias_ativo || 0)} dias</div><div style="margin-top:8px">${badges}</div></div></div>
    <div class="topo">${topologia(a, det, tl)}</div>
    <div class="mt">
      <div><span class="lbl">vendas 30d</span><span class="num">${nf0.format(a.unidades)} un.</span><span class="var ${classeVar(a.vari)}">${sinal(a.vari, 0)}</span>${spark(s.map((x) => x.unidades), { cor: "#0284C7", h: 26 })}</div>
      <div><span class="lbl">visitas 30d</span><span class="num">${nf0.format(a.visitas)}</span><span class="var flat">conv. ${pct(a.conv, 2)}</span>${spark(s.map((x) => x.visitas), { cor: "#7C3AED", h: 26 })}</div>
      <div><span class="lbl">faturamento</span><span class="num">${brl(a.faturamento)}</span><span class="var ${classeVar(((a.faturamento - a.faturamento_anterior) / (a.faturamento_anterior || 1)) * 100)}">${sinal(((a.faturamento - a.faturamento_anterior) / (a.faturamento_anterior || 1)) * 100, 0)}</span></div>
      <div><span class="lbl">margem</span><span class="num ${a.margem_pct < 0 ? "down" : ""}">${a.unidades ? pct(a.margem_pct) : "—"}</span><span class="var flat">${brl(a.margem_rs)} no período</span></div>
    </div>
    <div class="todo"><b>O que fazer</b><ul>${acoes(a, det).map((t) => `<li>${esc(t)}</li>`).join("")}</ul></div>
    <div class="evs"><span class="lbl">eventos dos últimos 90 dias</span>${evs.length ? evs.map((e) => `<div class="ev"><span class="d">${ddmm(e.data)}</span><i></i><div>${esc(e.rotulo)}: <b>${fmtEv(e)}</b> <span class="${classeVar(e.var_pct)} var">${sinal(e.var_pct)}</span> <small>· ${esc(e.fonte)}</small></div></div>`).join("") : '<div class="empty">Nenhuma mudança de custo, frete ou preço registrada.</div>'}</div>`;
  if (rolar) $("mapa").scrollIntoView({ behavior: reduzMov ? "auto" : "smooth" });
}

// ---------------------------------------------------------------- 3. problemas
function lane(tl, desde) {
  const s = (tl?.serie || []).slice(-60);
  if (!s.length) return "";
  const W = 300, H = 58, max = Math.max(1, ...s.map((x) => x.unidades || 0)), bw = W / s.length;
  const idx = (d) => s.findIndex((x) => x.data >= d);
  const bars = s.map((x, i) => { const h = ((x.unidades || 0) / max) * (H - 18); return `<rect x="${(i * bw + 0.5).toFixed(1)}" y="${(H - 12 - h).toFixed(1)}" width="${Math.max(1, bw - 1).toFixed(1)}" height="${h.toFixed(1)}" fill="#0284C7" opacity=".45"/>`; }).join("");
  let zona = "";
  if (desde) { const i = idx(desde); if (i >= 0) zona = `<rect x="${(i * bw).toFixed(1)}" y="0" width="${(W - i * bw).toFixed(1)}" height="${H - 12}" fill="#E11D48" opacity=".07"/><line x1="${(i * bw).toFixed(1)}" x2="${(i * bw).toFixed(1)}" y1="0" y2="${H - 12}" stroke="#E11D48" stroke-dasharray="3 3"/>`; }
  const marcas = (tl?.eventos || []).map((e) => { const i = idx(e.data); if (i < 0) return ""; const x = i * bw + bw / 2;
    return `<path d="M${x.toFixed(1)} ${H - 9} l4 4 -4 4 -4 -4z" fill="${e.campo === "custo" ? "#F59E0B" : "#0F172A"}"><title>${ddmm(e.data)} · ${esc(e.rotulo)} ${sinal(e.var_pct)}</title></path>`; }).join("");
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Vendas por dia nos últimos 60 dias, com as mudanças de preço e custo">${zona}${bars}<line x1="0" x2="${W}" y1="${H - 12}" y2="${H - 12}" stroke="#CBD5E1"/>${marcas}</svg>`;
}
async function renderProblemas() {
  const lista = D.problemas.filter((p) => S.sev === "todos" || p.sev === S.sev).slice(0, 6);
  const tls = await Promise.all(lista.map((p) => timeline(p.a.mlb)));
  $("probs").innerHTML = lista.length ? lista.map((p, i) => {
    const c = causa(p.a, p, tls[i]);
    const desde = c.desde ? (c.desde === D.hoje ? "aberto hoje" : `aberto há ${diasDesde(c.desde, D.hoje)} dias · desde ${ddmm(c.desde)}`) : "aberto no período";
    return `<article class="prob ${p.sev}"><div class="bar"></div><div class="body">
      <div class="ph"><span class="open">ABERTO</span><span>${p.sev === "alto" ? "crítico" : "atenção"}</span><span>·</span><span>${desde}</span></div>
      <h3>${esc(p.nome)} <small>· ${esc(p.a.titulo)} (${esc(p.a.tipo_anuncio)})</small></h3>
      <p class="cause">Causa provável: ${c.txt}</p>
      ${p.outros.length ? `<div class="mais">${p.outros.map((o) => `<span class="badge ${o.sev === "alto" ? "red" : "orange"}">${esc(o.nome)}</span>`).join("")}</div>` : ""}</div>
      <div class="side"><div class="imp"><span class="num">${brl(p.impacto)}</span><span class="lbl">${esc(p.rotImp)}</span></div>${lane(tls[i], c.desde)}
      <button class="go" data-mlb="${p.a.mlb}">Ver o anúncio →</button></div></article>`;
  }).join("") : '<div class="empty">Nenhum problema nesta faixa.</div>';
  const alto = D.problemas.filter((p) => p.sev === "alto").length, medio = D.problemas.filter((p) => p.sev === "medio").length;
  $("prob-t").textContent = `${alto} anúncios críticos e ${medio} em atenção, do maior impacto para o menor`;
}
function ligarProblemas() {
  $("probs").addEventListener("click", (e) => { const b = e.target.closest(".go"); if (b) { selecionar(b.dataset.mlb); abrirFicha(b.dataset.mlb, b); } });
  $("seg-sev").addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    S.sev = b.dataset.v; $("seg-sev").querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    renderProblemas();
  });
}

// ---------------------------------------------------------------- 4. ao vivo
const LV = { pedidos: [], fat: 0, un: 0, ultima: null, pontos: [] };
function horaBR(d = new Date()) {
  const p = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }).formatToParts(d);
  const g = (t) => Number(p.find((x) => x.type === t).value);
  return { h: g("hour") % 24, m: g("minute"), s: g("second") };
}
function renderLive() {
  const vh = D.hojeHoras, h = horaBR(), agora = h.h + h.m / 60;
  const ontem = vh.horas.map((x) => x.ontem_fat), fechaOntem = ontem[23];
  const base = vh.horas[vh.hora_atual]?.hoje_fat ?? 0, baseOntem = vh.horas[vh.hora_atual]?.ontem_fat || 1;
  const hoje = base + LV.fat, ritmo = hoje / baseOntem;
  const proj = Math.max(hoje, fechaOntem * ritmo);
  const W = 640, H = 260, pl = 46, pr = 10, pt = 12, pb = 24, maxY = Math.max(fechaOntem, proj) * 1.08;
  const X = (hr) => pl + (hr / 24) * (W - pl - pr), Y = (v) => pt + (1 - v / maxY) * (H - pt - pb);
  const lOntem = ontem.map((v, i) => (i ? "L" : "M") + X(i + 1).toFixed(1) + " " + Y(v).toFixed(1)).join("");
  const ptsHoje = vh.horas.filter((x) => x.hoje_fat != null).map((x) => [x.h + 1, x.hoje_fat]);
  if (ptsHoje.length) ptsHoje[ptsHoje.length - 1] = [Math.min(24, Math.max(ptsHoje[ptsHoje.length - 1][0] - 1, agora)), base];
  ptsHoje.push(...LV.pontos.map((p) => [p.t, base + p.v]));
  const dHoje = "M" + X(0) + " " + Y(0) + ptsHoje.map((p) => "L" + X(p[0]).toFixed(1) + " " + Y(p[1]).toFixed(1)).join("");
  const ult = ptsHoje[ptsHoje.length - 1] || [agora, hoje];
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => maxY * f);
  $("lv").innerHTML = `
    <div class="lv-top">
      <div><span class="lbl">hoje até agora</span><div class="num big" id="lv-fat">${brl(hoje)}</div><span class="var ${classeVar((ritmo - 1) * 100)}">${sinal((ritmo - 1) * 100)} vs ontem na mesma hora</span></div>
      <div><span class="lbl">projeção do dia</span><div class="num mid">${brl(proj)}</div><span class="var flat">ontem fechou ${brl(fechaOntem)}</span></div>
      <div><span class="lbl">unidades</span><div class="num mid">${nf0.format((vh.horas[vh.hora_atual]?.hoje_un ?? 0) + LV.un)}</div><span class="var flat" id="lv-ult">—</span></div>
    </div>
    <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Faturamento acumulado de hoje comparado com ontem">
      ${ticks.map((v) => `<line x1="${pl}" x2="${W - pr}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}" stroke="#E2E8F0"/><text x="${pl - 6}" y="${(Y(v) + 4).toFixed(1)}" text-anchor="end">${v >= 1000 ? nf0.format(v / 1000) + "k" : nf0.format(v)}</text>`).join("")}
      ${[0, 6, 12, 18, 24].map((hh) => `<text x="${X(hh).toFixed(1)}" y="${H - 6}" text-anchor="middle">${hh}h</text>`).join("")}
      <path d="${lOntem}" fill="none" stroke="#94A3B8" stroke-width="1.5" stroke-dasharray="5 5"/>
      <path d="${dHoje}L${X(ult[0]).toFixed(1)} ${Y(0)}Z" fill="#0284C7" opacity=".10"/>
      <path d="${dHoje}" fill="none" stroke="#0284C7" stroke-width="2.4"/>
      <line x1="${X(ult[0]).toFixed(1)}" x2="${X(ult[0]).toFixed(1)}" y1="${pt}" y2="${H - pb}" stroke="#0284C7" stroke-opacity=".35" stroke-dasharray="2 4"/>
      <circle cx="${X(ult[0]).toFixed(1)}" cy="${Y(ult[1]).toFixed(1)}" r="5" fill="#0284C7"/><circle cx="${X(ult[0]).toFixed(1)}" cy="${Y(ult[1]).toFixed(1)}" r="10" fill="#0284C7" opacity=".18"/>
      <text x="${W - pr}" y="${(Y(fechaOntem) - 6).toFixed(1)}" text-anchor="end">ontem</text>
    </svg>`;
  atualizarUltima();
}
function linhaPedido(p, novo) {
  const mc = p.margem_pct < 0 ? "down" : p.margem_pct < 5 ? "flat" : "up";
  return `<div class="ord${novo ? " novo" : ""}" data-mlb="${p.mlb}" role="button" tabindex="0" aria-label="Ver o anúncio ${esc(p.titulo)}"><span class="h">${p.hora}</span><span class="t">${esc(p.titulo)}<small>${p.qtd} un. × ${brl2(p.preco)} · ${esc(p.tipo)}</small></span><span class="v">${brl2(p.valor)}<small class="${mc}">margem ${pct(p.margem_pct)}</small></span></div>`;
}
function renderFeed(novo) {
  $("feed").innerHTML = LV.pedidos.slice(0, 8).map((p, i) => linhaPedido(p, novo && i === 0 && !reduzMov)).join("");
}
function atualizarUltima() {
  const el = $("lv-ult"); if (!el) return;
  if (!LV.ultima) { el.textContent = "—"; return; }
  const s = Math.round((Date.now() - LV.ultima) / 1000);
  el.textContent = s < 60 ? `última venda há ${s}s` : `última venda há ${Math.round(s / 60)} min`;
}
function novoPedido() {
  const cand = D.itens.filter((a) => /^activ/i.test(a.status) && a.unidades > 0);
  const tot = cand.reduce((s, a) => s + a.unidades, 0);
  let r = Math.random() * tot, a = cand[0];
  for (const c of cand) { r -= c.unidades; if (r <= 0) { a = c; break; } }
  const qtd = Math.random() < 0.12 ? 2 : 1, h = horaBR();
  const p = { hora: `${String(h.h).padStart(2, "0")}:${String(h.m).padStart(2, "0")}`, mlb: a.mlb, titulo: a.titulo, tipo: a.tipo_anuncio, qtd, preco: a.preco, valor: a.preco * qtd, margem_pct: a.margem_atual_pct, vivo: true };
  LV.pedidos.unshift(p); LV.pedidos.length = Math.min(LV.pedidos.length, 30);
  LV.fat += p.valor; LV.un += qtd; LV.ultima = Date.now();
  LV.pontos.push({ t: h.h + h.m / 60 + h.s / 3600, v: LV.fat });
  renderFeed(true); renderLive(); tickerVivo();
}
async function iniciarLive() {
  const prods = (D.hojeDet?.produtos || []).slice(0, 8);
  const dets = await Promise.all(prods.map((p) => detalhe(p.mlb)));
  const ped = [];
  dets.forEach((d, i) => (d?.hoje?.vendas || []).forEach((v) => ped.push({ hora: v.hora, mlb: prods[i].mlb, titulo: prods[i].titulo, tipo: d.tipo_anuncio, qtd: v.quantidade, preco: v.preco_unit, valor: v.valor, margem_pct: v.margem_pct })));
  LV.pedidos = ped.sort((x, y) => (x.hora < y.hora ? 1 : -1));
  renderFeed(false); renderLive();
  // ritmo de vitrine: um pedido a cada 10–20 s (escolhido pelo volume de vendas de cada anúncio)
  const prox = () => setTimeout(() => { novoPedido(); prox(); }, 10000 + Math.random() * 10000);
  setTimeout(() => { novoPedido(); prox(); }, 3000);
  setInterval(atualizarUltima, 1000);
}
function tickerVivo() {
  const vh = D.hojeHoras, base = vh.horas[vh.hora_atual] || {};
  const ul = LV.pedidos[0];
  $("ticker").innerHTML = `<span><i class="dot-live" style="display:inline-block;vertical-align:middle;margin-right:6px"></i>hoje <b>${brl((base.hoje_fat || 0) + LV.fat)}</b></span><span><b>${nf0.format((base.hoje_un || 0) + LV.un)}</b> unidades</span>` +
    (ul ? `<span>última venda <b>${ul.hora}</b> · ${esc(ul.titulo)}</span>` : "") + `<span>estoque lido do ERP às <b>${String(horaBR().h).padStart(2, "0")}:00</b></span><span>Mercado Ads: <b>${D.pub.resumo.campanhas_ativas}</b> campanhas ativas</span>`;
}

// ---------------------------------------------------------------- 5. fluxo de integração (fechamento)
function renderFluxo() {
  const fontes = ["Mercado Livre", "ERP", "Mercado Ads", "Planilhas"], saidas = ["Saúde da loja", "Problemas", "Preço e margem", "Ao vivo"];
  const W = 520, H = 250, y = (i) => 32 + i * 60;
  const ln = (x1, y1, x2, y2, c) => `<path d="M${x1} ${y1} C ${(x1 + x2) / 2} ${y1}, ${(x1 + x2) / 2} ${y2}, ${x2} ${y2}" fill="none" stroke="${c}" stroke-opacity=".5" stroke-width="1.4"/>`;
  $("flow").innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Fontes de dados entram no Gerência, que gera os painéis">
    ${fontes.map((f, i) => ln(140, y(i), 220, 125, "#38BDF8")).join("")}${saidas.map((s, i) => ln(300, 125, 380, y(i), "#E11D48")).join("")}
    ${fontes.map((f, i) => `<g transform="translate(0 ${y(i) - 17})"><rect width="140" height="34" rx="17" fill="#1E293B" stroke="#334155"/><text x="12" y="21" font-size="12" fill="#E2E8F0">${f}</text></g>`).join("")}
    ${saidas.map((s, i) => `<g transform="translate(380 ${y(i) - 17})"><rect width="140" height="34" rx="17" fill="#1E293B" stroke="#334155"/><text x="12" y="21" font-size="12" fill="#E2E8F0">${s}</text></g>`).join("")}
    <g transform="translate(260 125)"><circle r="42" fill="#0F172A" stroke="#38BDF8" stroke-width="2"/><text text-anchor="middle" y="-2" font-size="12" font-weight="600" fill="#F8FAFC">Gerência</text><text text-anchor="middle" y="14" font-size="9.5" fill="#94A3B8">a cada 10 min</text></g></svg>`;
}

// ---------------------------------------------------------------- ficha lateral do anúncio
// Mesmo conteúdo da gaveta do Gerência, no layout da vitrine, com o mapa do Brasil,
// o calendário de vendas em hexágonos e a linha do tempo de preço, custo, frete e margem.
let fichaOrigem = null, fichaAtual = null; // fichaAtual: MLB da ficha aberta (null = fechada)
const FX = { dias: 90, alertas: new Map() };
const dataBR = (s) => (s ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}` : "—");
const horaDe = (s) => { // "AAAA-MM-DD HH:MM:SS" em UTC -> HH:MM de Brasília
  if (!s) return "—";
  const d = new Date(s.replace(" ", "T") + (s.endsWith("Z") ? "" : "Z"));
  return isNaN(d) ? "—" : new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" }).format(d);
};
const kv = (l, v, extra = "") => `<div><span class="lbl">${l}</span><b>${v}</b>${extra}</div>`;
const chip = (v, d = 1) => `<span class="chip-v ${classeVar(v)}">${v > 0 ? "▲" : v < 0 ? "▼" : "■"} ${sinal(v, d)}</span>`;

// ---- estados (UF): distribuição fictícia, estável por anúncio, com o peso do e-commerce de cada estado
const UF_PESO = { sp: 32, rj: 11, mg: 10, pr: 6, rs: 6, sc: 5, ba: 4.5, go: 3, pe: 3, df: 2.5, ce: 2.5, es: 2, pa: 1.8, mt: 1.5, ms: 1.3, am: 1.2, ma: 1.2, pb: 1, rn: 1, al: 0.8, pi: 0.8, se: 0.6, ro: 0.6, to: 0.5, ac: 0.2, ap: 0.2, rr: 0.2 };
const REGIAO = { Norte: ["ac", "ap", "am", "pa", "ro", "rr", "to"], Nordeste: ["al", "ba", "ce", "ma", "pb", "pe", "pi", "rn", "se"], "Centro-Oeste": ["df", "go", "mt", "ms"], Sudeste: ["es", "mg", "rj", "sp"], Sul: ["pr", "rs", "sc"] };
function semente(t) { let h = 2166136261; for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 16777619); } h += 0x6d2b79f5; h = Math.imul(h ^ (h >>> 15), h | 1); h ^= h + Math.imul(h ^ (h >>> 7), h | 61); return ((h ^ (h >>> 14)) >>> 0) / 4294967296; }
function vendasPorUF(a) {
  const pesos = Object.entries(UF_PESO).map(([uf, p]) => [uf, p * (0.45 + 1.1 * semente(a.mlb + uf))]);
  const tot = pesos.reduce((s, [, p]) => s + p, 0), n = a.unidades;
  const base = pesos.map(([uf, p]) => { const x = (p / tot) * n; return { uf, un: Math.floor(x), resto: x - Math.floor(x) }; });
  let falta = n - base.reduce((s, b) => s + b.un, 0);
  base.slice().sort((x, y) => y.resto - x.resto).forEach((b) => { if (falta > 0) { b.un++; falta--; } });
  return Object.fromEntries(base.map((b) => [b.uf, b.un]));
}
function mapaBrasil(a) {
  const M = D.mapa; if (!M) return "";
  const un = vendasPorUF(a), tot = Math.max(1, a.unidades), max = Math.max(1, ...Object.values(un));
  const cor = (v) => { if (!v) return "#F1F5F9"; const t = Math.sqrt(v / max); const c1 = [224, 242, 254], c2 = [2, 132, 199], c3 = [12, 74, 110];
    const m = (x, y, f) => x.map((k, i) => Math.round(k + (y[i] - k) * f)); return `rgb(${(t < 0.6 ? m(c1, c2, t / 0.6) : m(c2, c3, (t - 0.6) / 0.4)).join(",")})`; };
  const nome = Object.fromEntries(M.locations.map((l) => [l.id, l.name]));
  const paths = M.locations.map((l) => `<path d="${l.path}" fill="${cor(un[l.id])}" stroke="#fff" stroke-width="1.2"><title>${esc(l.name)}: ${nf0.format(un[l.id] || 0)} un. (${pct(((un[l.id] || 0) / tot) * 100, 1)})</title></path>`).join("");
  const top = Object.entries(un).sort((x, y) => y[1] - x[1]).slice(0, 6);
  const reg = Object.entries(REGIAO).map(([r, ufs]) => [r, ufs.reduce((s, u) => s + (un[u] || 0), 0)]).sort((x, y) => y[1] - x[1]);
  return `<div class="fx-mapa"><svg viewBox="${M.viewBox}" role="img" aria-label="Vendas por estado nos últimos 30 dias">${paths}</svg>
    <div><div class="fx-uf">${top.map(([uf, v], i) => `<div><span class="uf">${uf.toUpperCase()}</span><span class="nm">${esc(nome[uf])}</span><i style="width:${((v / top[0][1]) * 100).toFixed(1)}%;opacity:${1 - i * 0.12}"></i><b>${nf0.format(v)} un.</b><small>${pct((v / tot) * 100, 0)}</small></div>`).join("")}</div>
    <p class="fx-reg">Região que mais compra: <b>${reg[0][0]}</b> (${pct((reg[0][1] / tot) * 100, 0)}). ${reg.slice(1, 3).map(([r, v]) => `${r} ${pct((v / tot) * 100, 0)}`).join(" · ")}.</p></div></div>
    <p class="fx-cred">Pelo estado do endereço de entrega dos pedidos. Mapa: svg-maps (Victor Cazanave), CC BY 4.0.</p>`;
}

// ---- calendário de vendas em hexágonos (uma coluna por semana, uma linha por dia da semana)
function calendarioHex(tl) {
  const s = (tl?.serie || []).slice(-91);
  if (!s.length) return '<div class="empty">Sem histórico.</div>';
  const evDias = new Set((tl.eventos || []).map((e) => e.data));
  const r = 11, w = Math.sqrt(3) * r, dx = w, dy = r * 1.5;
  const dow = (d) => new Date(d + "T12:00:00Z").getUTCDay();
  const v = s.map((x) => x.unidades || 0).filter((x) => x > 0).sort((a, b) => a - b);
  const q = [0.25, 0.5, 0.75].map((f) => v[Math.floor(f * (v.length - 1))] || 1);
  const nivel = (u) => (!u ? 0 : u <= q[0] ? 1 : u <= q[1] ? 2 : u <= q[2] ? 3 : 4);
  const CORES = ["#E2E8F0", "#BAE6FD", "#38BDF8", "#0284C7", "#0C4A6E"];
  const poly = Array.from({ length: 6 }, (_, k) => { const ang = (Math.PI / 180) * (60 * k - 30); return [(r * 0.94 * Math.cos(ang)).toFixed(2), (r * 0.94 * Math.sin(ang)).toFixed(2)].join(","); }).join(" ");
  let col = 0; const offset = dow(s[0].data);
  const hs = s.map((x, i) => {
    const lin = (offset + i) % 7; col = Math.floor((offset + i) / 7);
    const cx = 30 + col * dx + (lin % 2 ? dx / 2 : 0), cy = 16 + lin * dy;
    const ev = evDias.has(x.data);
    return `<g transform="translate(${cx.toFixed(1)} ${cy.toFixed(1)})"><polygon points="${poly}" fill="${CORES[nivel(x.unidades)]}"${ev ? ' stroke="#E11D48" stroke-width="1.6"' : ""}/><title>${dataBR(x.data)}: ${nf0.format(x.unidades || 0)} venda(s)${ev ? " · mudança de preço/custo" : ""}</title></g>`;
  }).join("");
  const W = 30 + (col + 1) * dx + dx, H = 16 + 6 * dy + r + 16;
  const dias = ["D", "S", "T", "Q", "Q", "S", "S"].map((d, i) => `<text x="12" y="${(16 + i * dy + 3.5).toFixed(1)}">${d}</text>`).join("");
  const meses = []; let ult = "";
  s.forEach((x, i) => { const m = x.data.slice(5, 7); if (m !== ult) { ult = m; const c = Math.floor((offset + i) / 7); meses.push(`<text x="${(30 + c * dx).toFixed(1)}" y="${(H - 3).toFixed(1)}">${["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"][Number(m) - 1]}</text>`); } });
  return `<svg class="fx-cal" width="${(W * 1.25).toFixed(0)}" viewBox="0 0 ${W.toFixed(0)} ${H.toFixed(0)}" role="img" aria-label="Vendas por dia nos últimos 90 dias">${dias}${hs}${meses.join("")}</svg>
    <div class="leg">menos ${CORES.map((c) => `<i style="background:${c}"></i>`).join("")} mais <span><i style="background:#fff;border:1.6px solid #E11D48"></i>mudança de preço ou custo</span></div>`;
}

// ---- gráfico diário de vendas (barras) e visitas (linha), com eixos
function graficoDiario(serie) {
  const s = serie || [];
  if (!s.length) return '<div class="empty">Sem histórico no período.</div>';
  const W = 460, H = 190, pl = 26, pr = 34, pt = 8, pb = 22, iw = W - pl - pr, ih = H - pt - pb;
  const maxU = Math.max(1, ...s.map((x) => x.unidades || 0)), maxV = Math.max(1, ...s.map((x) => x.visitas || 0));
  const bw = iw / s.length, X = (i) => pl + i * bw;
  const barras = s.map((x, i) => { const h = ((x.unidades || 0) / maxU) * ih; return `<rect x="${(X(i) + 1).toFixed(1)}" y="${(pt + ih - h).toFixed(1)}" width="${Math.max(1, bw - 2).toFixed(1)}" height="${h.toFixed(1)}" rx="1.5" fill="#0F172A"><title>${dataBR(x.data)}: ${x.unidades || 0} un. · ${nf0.format(x.visitas || 0)} visitas</title></rect>`; }).join("");
  const linha = s.map((x, i) => (i ? "L" : "M") + (X(i) + bw / 2).toFixed(1) + " " + (pt + ih - ((x.visitas || 0) / maxV) * ih).toFixed(1)).join("");
  const ticks = [0, 0.5, 1].map((f) => `<line x1="${pl}" x2="${W - pr}" y1="${(pt + ih - f * ih).toFixed(1)}" y2="${(pt + ih - f * ih).toFixed(1)}" stroke="#E2E8F0"/><text x="${pl - 5}" y="${(pt + ih - f * ih + 3.5).toFixed(1)}" text-anchor="end">${nf0.format(maxU * f)}</text><text x="${W - pr + 5}" y="${(pt + ih - f * ih + 3.5).toFixed(1)}">${nf0.format(maxV * f)}</text>`).join("");
  const datas = [0, Math.floor(s.length / 2), s.length - 1].map((i) => `<text x="${(X(i) + bw / 2).toFixed(1)}" y="${H - 6}" text-anchor="middle">${ddmm(s[i].data)}</text>`).join("");
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Vendas e visitas por dia">${ticks}${barras}<path d="${linha}" fill="none" stroke="#F59E0B" stroke-width="2"/>${datas}</svg>
    <div class="leg"><span><i style="background:#0F172A"></i>vendas (un., eixo da esquerda)</span><span><i style="background:#F59E0B;height:3px"></i>visitas (eixo da direita)</span></div>`;
}

// ---- composição do preço
function composicao(det, a) {
  const c = det?.precificacao?.composicao;
  const preco = det?.preco?.atual ?? a.preco;
  if (!c || !preco) return "";
  const partes = [["Custo", c.custo, "#0F172A"], ["Frete", c.frete, "#64748B"], ["Comissão ML", c.comissao, "#F59E0B"], ["Imposto", c.imposto, "#94A3B8"], ["Operação", (c.operacao || 0) + (c.armazenagem || 0), "#CBD5E1"]].filter((p) => p[1] > 0);
  const custos = partes.reduce((s, p) => s + p[1], 0), lucro = c.liquido ?? preco - custos, total = Math.max(preco, custos);
  const seg = partes.map(([n, v, cor]) => `<i style="width:${((v / total) * 100).toFixed(2)}%;background:${cor}" title="${n}: ${brl2(v)}"></i>`).join("") + (lucro > 0 ? `<i style="width:${((lucro / total) * 100).toFixed(2)}%;background:#10B981" title="Lucro: ${brl2(lucro)}"></i>` : "");
  const marca = lucro < 0 ? `<b class="preco-marca" style="left:${((preco / total) * 100).toFixed(2)}%" title="Preço de venda"></b>` : "";
  const leg = partes.map(([n, v, cor]) => `<span><i style="background:${cor}"></i>${n} <b>${brl2(v)}</b></span>`).join("") + `<span><i style="background:${lucro >= 0 ? "#10B981" : "#E11D48"}"></i>${lucro >= 0 ? "Lucro" : "Prejuízo"} <b class="${lucro >= 0 ? "up" : "down"}">${brl2(lucro)}</b></span>`;
  return `<div class="comp">${seg}${marca}</div><div class="comp-leg">${leg}</div>${lucro < 0 ? `<p class="fx-alerta">Os custos passam o preço em ${brl2(-lucro)}: a linha vermelha marca onde o preço termina.</p>` : ""}`;
}

// ---- o que fazer (mesmas regras da gaveta do Gerência)
function oQueFazer(a, det, tl) {
  const it = [], pr = det?.preco || {}, est = det?.estoque || {};
  const mAgora = pr.margem_atual_pct ?? a.margem_atual_pct, ativo = /^activ/i.test(a.status);
  if (ativo && est.nivel === "zerado") it.push(["red", "Sem estoque no ERP e o produto vende: reponha ou pause o anúncio para não vender o que não tem."]);
  else if (est.nivel === "critico" || est.nivel === "baixo") it.push(["orange", `O estoque cobre só ${nf0.format(est.cobertura_dias)} dias no ritmo atual: repor ${nf0.format(a.est?.repor_unidades || Math.ceil((est.ritmo_dia || 0) * 30 - (est.saldo || 0)))} un. cobre 30 dias.`]);
  if (mAgora < 10) it.push([mAgora < 0 ? "red" : "orange", `No preço publicado agora (${brl2(pr.atual ?? a.preco)}) a margem é de ${pct(mAgora)}, abaixo de 10%: candidato a reajuste de preço${det?.precificacao?.preco_sugerido > (pr.atual ?? a.preco) ? ` (${brl2(det.precificacao.preco_sugerido)} dá a margem mínima)` : ""}.`]);
  if (a.vari != null && a.unidades_anterior >= 5 && a.vari <= -20) {
    const pb = a.probs.find((p) => p.tipo === "queda"), c = pb ? causa(a, pb, tl) : null;
    it.push(["red", `Vendas caíram ${pct(Math.abs(a.vari), 0)} (de ${nf0.format(a.unidades_anterior)} para ${nf0.format(a.unidades)} un.). ${c ? "Causa provável: " + c.txt.replace(/<[^>]+>/g, "") : "Confira se o preço mudou, se houve falta de estoque ou se o anúncio foi alterado."}`]);
  }
  if (a.vari != null && a.unidades_anterior >= 5 && a.vari >= 20) it.push(["blue", `Vendas subiram ${pct(a.vari, 0)}. Bom candidato para reforçar estoque${a.rec ? " e entrar no ADS" : ""}.`]);
  if (a.faturamento >= D.top20) it.push(["green", `Está entre os 20% que mais faturam. O estoque cobre cerca de ${nf0.format(est.cobertura_dias ?? 0)} dias no ritmo atual.`]);
  const conv = a.probs.find((p) => p.tipo === "conversao"); if (conv) it.push(["orange", `Muita visita e pouca venda: converte ${pct(a.conv, 2)} contra ${pct(D.convMedia, 2)} da loja. Revise fotos, título e preço.`]);
  const ads = a.probs.find((p) => p.tipo === "ads"); if (ads) it.push(["orange", `ADS gastou ${brl2(ads.rv.custo)} sem retorno: tire do ADS ou mova para uma campanha com ACOS que a margem aguente.`]);
  if ((a.fotos || 0) < 12) it.push(["orange", `Adicione ${12 - (a.fotos || 0)} foto(s): hoje tem ${a.fotos || 0} e o ideal é 12 ou mais.`]);
  if (!ativo && a.estoque > 0) it.push(["orange", `Pausado com ${nf0.format(a.estoque)} un. em estoque: reative o anúncio.`]);
  if (!it.length) it.push(["green", "Nada a fazer agora. O anúncio segue no monitoramento."]);
  return `<ul class="fx-todo">${it.map(([c, t]) => `<li class="${c}">${esc(t)}</li>`).join("")}</ul>`;
}

// ---- linha do tempo: preço, custo, frete e margem
function escala(min, max, n = 4) { // passos redondos (1, 2, 2,5 ou 5 × 10^k)
  const bruto = (max - min) / n || 1, mag = 10 ** Math.floor(Math.log10(bruto));
  const passo = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((p) => p >= bruto);
  const ini = Math.floor(min / passo) * passo, fim = Math.ceil(max / passo) * passo;
  const t = []; for (let v = ini; v <= fim + passo / 2; v += passo) t.push(Math.round(v * 1000) / 1000);
  return { min: ini, max: fim, ticks: t };
}
function graficoPrecos(s, retrato) {
  const W = 460, H = 210, pl = 34, pr = 8, pt = 10, pb = 22, iw = W - pl - pr, ih = H - pt - pb;
  const vals = s.flatMap((x) => [x.preco_vendido, x.preco_publicado, x.custo, x.frete_real, x.frete_cadastrado]).filter((v) => v != null);
  const E = escala(0, Math.max(1, ...vals)), max = E.max, X = (i) => pl + (i / Math.max(1, s.length - 1)) * iw, Y = (v) => pt + ih - (v / max) * ih;
  const linha = (k, cor, opt = {}) => { let d = "", on = false; s.forEach((x, i) => { const v = x[k]; if (v == null) { on = false; return; } d += (on ? "L" : "M") + X(i).toFixed(1) + " " + Y(v).toFixed(1); on = true; });
    return `<path d="${d}" fill="none" stroke="${cor}" stroke-width="${opt.w || 1.8}"${opt.dash ? ` stroke-dasharray="${opt.dash}"` : ""}/>`; };
  const pontos = (k, cor) => s.map((x, i) => (x[k] == null ? "" : `<circle cx="${X(i).toFixed(1)}" cy="${Y(x[k]).toFixed(1)}" r="2.2" fill="${cor}"><title>${dataBR(x.data)}: ${brl2(x[k])}</title></circle>`)).join("");
  // custo: tracejado antes do primeiro retrato da Citel (estimado)
  const antes = (i) => retrato && s[i].data < retrato, limite = (i) => retrato && s[i].data >= retrato && (i === 0 || s[i - 1].data < retrato);
  const custoEst = { s: s.map((x, i) => ({ ...x, c1: antes(i) || limite(i) ? x.custo : null, c2: antes(i) ? null : x.custo })) };
  const lc = (k, cor, dash) => { let d = "", on = false; custoEst.s.forEach((x, i) => { const v = x[k]; if (v == null) { on = false; return; } d += (on ? "L" : "M") + X(i).toFixed(1) + " " + Y(v).toFixed(1); on = true; }); return `<path d="${d}" fill="none" stroke="${cor}" stroke-width="2"${dash ? ` stroke-dasharray="${dash}"` : ""}/>`; };
  const ticks = E.ticks.map((v) => `<line x1="${pl}" x2="${W - pr}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}" stroke="#E2E8F0"/><text x="${pl - 5}" y="${(Y(v) + 3.5).toFixed(1)}" text-anchor="end">${nf0.format(v)}</text>`).join("");
  const datas = [0, Math.floor(s.length / 2), s.length - 1].map((i) => `<text x="${X(i).toFixed(1)}" y="${H - 6}" text-anchor="${i === 0 ? "start" : i === s.length - 1 ? "end" : "middle"}">${ddmm(s[i].data)}</text>`).join("");
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Preço vendido, preço publicado, custo e frete por unidade">${ticks}
    ${linha("frete_cadastrado", "#93C5FD", { dash: "4 4", w: 1.6 })}${linha("frete_real", "#3B82F6", { w: 1.4 })}${pontos("frete_real", "#3B82F6")}
    ${lc("c1", "#E11D48", "5 4")}${lc("c2", "#E11D48")}${linha("preco_publicado", "#0F172A", { w: 2 })}${linha("preco_vendido", "#10B981", { w: 1.6 })}${pontos("preco_vendido", "#10B981")}${datas}</svg>
    <div class="leg"><span><i style="background:#10B981"></i>Preço vendido</span><span><i style="background:#0F172A"></i>Preço publicado</span><span><i style="background:#E11D48"></i>Custo</span><span><i style="background:#3B82F6"></i>Frete real</span><span><i style="background:#93C5FD"></i>Frete cadastrado</span></div>`;
}
function graficoMargem(s) {
  const W = 460, H = 210, pl = 30, pr = 8, pt = 10, pb = 22, iw = W - pl - pr, ih = H - pt - pb;
  const vals = s.flatMap((x) => [x.margem_pct, x.margem_citel_pct]).filter((v) => v != null);
  const E = escala(Math.min(0, ...vals), Math.max(5, ...vals)), max = E.max, min = E.min, X = (i) => pl + (i / Math.max(1, s.length - 1)) * iw, Y = (v) => pt + ((max - v) / (max - min)) * ih;
  let d = "", on = false; s.forEach((x, i) => { if (x.margem_pct == null) { on = false; return; } d += (on ? "L" : "M") + X(i).toFixed(1) + " " + Y(x.margem_pct).toFixed(1); on = true; });
  let dc = ""; s.forEach((x, i) => { if (x.margem_citel_pct == null) return; dc += (dc ? "L" : "M") + X(i).toFixed(1) + " " + Y(x.margem_citel_pct).toFixed(1); });
  const pts = s.map((x, i) => (x.margem_pct == null ? "" : `<circle cx="${X(i).toFixed(1)}" cy="${Y(x.margem_pct).toFixed(1)}" r="2.4" fill="${x.margem_pct < 0 ? "#E11D48" : "#10B981"}"><title>${dataBR(x.data)}: margem ${pct(x.margem_pct)}</title></circle>`)).join("");
  const ticks = E.ticks.map((v) => `<line x1="${pl}" x2="${W - pr}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}" stroke="#E2E8F0"/><text x="${pl - 5}" y="${(Y(v) + 3.5).toFixed(1)}" text-anchor="end">${v.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}</text>`).join("");
  const datas = [0, Math.floor(s.length / 2), s.length - 1].map((i) => `<text x="${X(i).toFixed(1)}" y="${H - 6}" text-anchor="${i === 0 ? "start" : i === s.length - 1 ? "end" : "middle"}">${ddmm(s[i].data)}</text>`).join("");
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Margem líquida realizada por dia">${ticks}<line x1="${pl}" x2="${W - pr}" y1="${Y(0).toFixed(1)}" y2="${Y(0).toFixed(1)}" stroke="#0F172A" stroke-width="1.2"/>
    <path d="${dc}" fill="none" stroke="#94A3B8" stroke-width="1.8" stroke-dasharray="5 4"/><path d="${d}" fill="none" stroke="#10B981" stroke-width="1.6"/>${pts}${datas}</svg>
    <div class="leg"><span><i style="background:#10B981"></i>Margem realizada no dia (%)</span><span><i style="background:#94A3B8"></i>Margem da Citel (L.L.)</span></div>`;
}
function linhaDoTempo(tl) {
  const s = tl?.serie || [];
  if (!s.length) return '<div class="empty">Sem histórico.</div>';
  const pri = (k) => s.find((x) => x[k] != null)?.[k], ult = (k) => [...s].reverse().find((x) => x[k] != null)?.[k];
  const resumo = (rot, k) => { const a = pri(k), b = ult(k); if (a == null || b == null) return kv(rot, "—"); const v = ((b - a) / a) * 100;
    return `<div><span class="lbl">${rot}</span><b>${brl2(a)} → ${brl2(b)}</b> <em class="${classeVar(v)}">${sinal(v)}</em></div>`; };
  const evs = (tl.eventos || []).slice().sort((x, y) => (x.data < y.data ? 1 : -1));
  const fmt = (e, v) => (e.tipo === "brl" ? brl2(v) : pct(v));
  return `<div class="fx-tl-res">${resumo("Custo no período", "custo")}${resumo("Preço publicado", "preco_publicado")}${resumo("Frete cadastrado", "frete_cadastrado")}${kv("Margem da Citel (L.L.)", pct(tl.atual?.margem_citel_pct))}</div>
    <div class="fx-2g"><div class="fx-graf">${graficoPrecos(s, tl.primeiro_retrato)}</div><div class="fx-graf">${graficoMargem(s)}</div></div>
    ${tl.primeiro_retrato && s[0].data < tl.primeiro_retrato ? `<p class="fx-nota">Antes de ${dataBR(tl.primeiro_retrato)} (primeiro retrato da Citel) o custo é estimado com o primeiro retrato: linha tracejada. O custo real daquela época pode ter sido outro.</p>` : ""}
    <h5>O que mudou</h5>${evs.length ? `<div class="fx-tab"><table><thead><tr><th>Data</th><th>O quê</th><th class="n">De</th><th class="n">Para</th><th class="n">Variação</th><th>Fonte</th></tr></thead><tbody>${evs.map((e) => `<tr><td>${dataBR(e.data)}</td><td>${esc(e.rotulo)}</td><td class="n">${fmt(e, e.de)}</td><td class="n"><b>${fmt(e, e.para)}</b></td><td class="n ${classeVar(e.var_pct)}">${sinal(e.var_pct)}</td><td><span class="badge">${esc(e.fonte)}</span></td></tr>`).join("")}</tbody></table></div>` : '<div class="empty">Nenhuma mudança de custo, frete ou preço no período.</div>'}`;
}

// ---- ficha inteira
function vendasHojeDoAnuncio(mlb, det) {
  const base = (det?.hoje?.vendas || []).map((v) => ({ hora: v.hora, qtd: v.quantidade, preco: v.preco_unit, valor: v.valor, margem_pct: v.margem_pct, margem_rs: v.margem_rs }));
  const vivo = LV.pedidos.filter((p) => p.mlb === mlb && p.vivo).map((p) => ({ hora: p.hora, qtd: p.qtd, preco: p.preco, valor: p.valor, margem_pct: p.margem_pct, margem_rs: (p.margem_pct / 100) * p.valor }));
  return [...vivo, ...base].sort((x, y) => (x.hora < y.hora ? 1 : -1));
}
function corpoFicha(a, det, se, tl) {
  const pr = det?.preco || {}, est = det?.estoque || {}, pub = det?.publicacao || {};
  const vh = vendasHojeDoAnuncio(a.mlb, det);
  const hjUn = vh.reduce((s, v) => s + v.qtd, 0), hjFat = vh.reduce((s, v) => s + v.valor, 0), hjMg = vh.reduce((s, v) => s + (v.margem_rs || 0), 0);
  const mAgora = pr.margem_atual_pct ?? a.margem_atual_pct, rAgora = pr.margem_atual_rs ?? a.margem_atual_rs;
  const vFat = ((a.faturamento - a.faturamento_anterior) / (a.faturamento_anterior || 1)) * 100;
  const semEst = (est.saldo ?? a.estoque) <= 0;
  const cls = (v) => (v == null ? "" : v < 0 ? "down" : v < 10 ? "warn" : "up");
  const k = (l, v, sub, c = "") => `<div><span class="lbl">${l}</span><span class="num ${c}">${v}</span><small>${sub}</small></div>`;
  const precoMedio = a.unidades ? a.faturamento / a.unidades : null;
  const lucroLoja = D.itens.reduce((s, x) => s + (x.margem_rs || 0), 0) || 1;
  const nivelTxt = { zerado: '<span class="badge red">SEM ESTOQUE</span>', critico: '<span class="badge red">CRÍTICO</span>', baixo: '<span class="badge orange">BAIXO</span>' }[est.nivel] || "";
  const alerta = FX.alertas.get(a.mlb);
  return `
    <div class="fx-lidas"><span>vendas lidas às <b id="fx-lidas">${horaDe(det?.atualizacao?.pedidos_em)}</b></span><button class="fx-btn" id="fx-atualizar">Atualizar agora</button></div>
    <div class="fx-k8">
      ${k("Vendas hoje", `${nf0.format(hjUn)} un.`, hjUn ? `${brl2(hjFat)} · última às ${vh[0].hora}` : "nenhuma venda hoje")}
      ${k("Margem de hoje", hjUn ? pct((hjMg / hjFat) * 100) : "—", hjUn ? `${brl2(hjMg)} de lucro` : "sem vendas hoje", hjUn ? cls((hjMg / hjFat) * 100) : "")}
      ${k("Preço agora", brl2(pr.atual ?? a.preco), pr.ontem != null ? `ontem ${brl2(pr.ontem)}` : "—")}
      ${k("Se vender agora", pct(mAgora), `${brl2(rAgora)} por un.`, cls(mAgora))}
      ${k("Estoque no ERP", `${nf0.format(est.saldo ?? a.estoque)} un.`, semEst ? "sem estoque" : `cobre ${nf0.format(est.cobertura_dias ?? 0)} dias`, semEst ? "down" : "")}
      ${k("Ritmo", `${nf0.format(hjUn)} hoje`, `média ${(det?.ritmo?.media_diaria_30d ?? a.unidades / 30).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}/dia (30 dias)`)}
      ${k("No período", `${nf0.format(a.unidades)} un.`, `${brl(a.faturamento)} · 30 dias · ${sinal(a.vari, 1)}`)}
      ${k("Margem do período", a.unidades ? pct(a.margem_pct) : "—", `${brl(a.margem_rs)} de lucro`, cls(a.margem_pct))}
    </div>
    <div class="fx-cols">
      <div>
        <h5>O que fazer</h5>${oQueFazer(a, det, tl)}
        <h5>Vendas de hoje, uma a uma</h5>${vh.length ? `<div class="fx-tab"><table><thead><tr><th>Hora</th><th class="n">Qtd</th><th class="n">Preço</th><th class="n">Total</th><th class="n">Margem</th></tr></thead><tbody>${vh.map((v) => `<tr><td>${v.hora}</td><td class="n">${v.qtd}</td><td class="n">${brl2(v.preco)}</td><td class="n">${brl2(v.valor)}</td><td class="n ${cls(v.margem_pct)}">${pct(v.margem_pct)}</td></tr>`).join("")}</tbody></table></div>` : '<div class="empty">Este anúncio ainda não vendeu hoje.</div>'}
        <h5>Hoje × período</h5><div class="fx-kv">${kv("Preço publicado agora", brl2(pr.atual ?? a.preco))}${kv("Preço médio vendido (período)", precoMedio ? brl2(precoMedio) : "—")}${kv("Preço de ontem", pr.ontem != null ? brl2(pr.ontem) : "—")}${kv("Custo hoje (ERP)", brl2(pr.custo_hoje ?? a.custo))}${kv("Margem realizada (período)", a.unidades ? `<span class="${cls(a.margem_pct)}">${pct(a.margem_pct)}</span>` : "—")}${kv("Margem no preço de hoje", `<span class="${cls(mAgora)}">${pct(mAgora)}</span>`)}</div>
        <h5>Para onde vai cada venda de ${brl2(pr.atual ?? a.preco)}</h5>${composicao(det, a)}
        <h5>Alerta de venda</h5><p class="fx-nota" style="margin-top:0">Avisa quando este anúncio vender, por exemplo numa promoção relâmpago em que só deveria sair 1 unidade. Só conta pedidos feitos depois de ligar.</p>
        <div class="fx-alerta-venda">${alerta ? `<span class="badge green">Vigiando: avisa ao vender ${alerta} un.</span><button class="fx-btn" data-alerta="off">Desligar</button>` : `<label>Avisar quando vender <input id="fx-alerta-n" type="number" min="1" value="1"> un.</label><button class="fx-btn escuro" data-alerta="on">Ligar alerta de venda</button>`}</div>
      </div>
      <div>
        <h5>Estoque no ERP</h5><div class="fx-kv">${kv("Disponível", `<span class="${semEst ? "down" : ""}">${nf0.format(est.saldo ?? a.estoque)} un.</span>`, nivelTxt)}${kv("Reservado", nf0.format(est.reservado ?? 0))}${kv("Cobre", semEst ? "sem estoque" : `${nf0.format(est.cobertura_dias ?? 0)} dias`, ` <small>${(est.ritmo_dia ?? 0).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} un./dia</small>`)}${kv("Vendas do produto 7 / 30 dias", `${nf0.format(est.unidades_7d ?? 0)} / ${nf0.format(est.unidades_30d ?? a.unidades)}`)}${kv("Última venda no ERP", dataBR(est.ultima_venda_erp))}${kv("Lido no ERP às", horaDe(est.lido_em))}</div>
        ${est.gargalo ? `<p class="fx-nota">Kit: o componente ${esc(est.gargalo.sku)} tem ${nf0.format(est.gargalo.saldo)} un. e monta só ${nf0.format(est.gargalo.monta)} kits.</p>` : ""}
        <h5>Números do período (30 dias)</h5><div class="fx-kv">${kv("Vendas", `${nf0.format(a.unidades)} un.`, chip(a.vari))}${kv("Faturamento", brl2(a.faturamento), chip(vFat))}${kv("Visitas", nf0.format(a.visitas))}${kv("Conversão", pct(a.conv, 1), ` <small>média ${pct(D.convMedia, 1)}</small>`)}${kv("Sem vender há", `${nf0.format(a.dias_sem_vender ?? 0)} dia${a.dias_sem_vender === 1 ? "" : "s"}`)}${kv("Última alteração", `há ${nf0.format(pub.dias_sem_alteracao ?? 0)} dias`)}${kv("Fotos", nf0.format(a.fotos || 0))}${kv("Lucro no período", `<span class="${a.margem_rs < 0 ? "down" : ""}">${brl2(a.margem_rs)}</span>`)}${kv("% do lucro da loja", pct((a.margem_rs / lucroLoja) * 100))}${kv("Devolvidas", `${nf0.format(a.dev_unidades || 0)} un.`)}</div>
        <h5>Vendas e visitas por dia</h5><div class="fx-graf">${graficoDiario(se?.serie)}</div>
      </div>
    </div>
    <div class="fx-cols">
      <div><h5>Onde vende · 30 dias</h5>${mapaBrasil(a)}</div>
      <div><h5>Calendário de vendas · 90 dias</h5><div class="fx-graf">${calendarioHex(tl)}</div>
        <p class="fx-nota">Cada hexágono é um dia; quanto mais escuro, mais vendas. Contorno vermelho: dia em que o preço publicado ou o custo mudou.</p></div>
    </div>
    <section class="fx-tl"><div class="fx-tl-h"><h5>Linha do tempo: preço, custo, frete e margem</h5>
      <span class="seg" id="fx-seg">${[["30", "30 dias"], ["90", "90 dias"], ["180", "180 dias"], ["tudo", "Tudo"]].map(([v, l]) => `<button data-dias="${v}" aria-pressed="${String(FX.dias) === v}">${l}</button>`).join("")}</span></div>
      <div id="fx-tl">${linhaDoTempo(FX.dias === 90 ? tl : null)}</div></section>`;
}
async function abrirFicha(mlb, origem) {
  const a = D.porMlb.get(mlb); if (!a) return;
  fichaOrigem = origem || document.activeElement;
  fichaAtual = mlb;
  const f = $("ficha");
  const pub = a.dias_ativo != null ? ` · publicado há ${nf0.format(a.dias_ativo)} dias` : "";
  const diag = [...(a.faturamento >= D.top20 ? [["green", "Boas vendas"]] : []), ...(a.vari != null && a.unidades_anterior >= 5 && a.vari >= 20 ? [["blue", "Em alta"]] : []), ...a.probs.filter((p) => p.sev !== "baixo").map((p) => [p.sev === "alto" ? "red" : "orange", p.nome])];
  $("fx-titulo").textContent = a.titulo;
  $("fx-sub").innerHTML = `<div class="fx-meta">${esc(a.sku)} · ${esc(a.mlb)} · ${esc(a.marca)}${pub}</div>
    <div class="fx-badges"><span class="badge">${esc(a.tipo_anuncio)}</span>${a.full ? '<span class="badge escuro">Full</span>' : ""}${/^activ/i.test(a.status) ? '<span class="badge green">Ativo</span>' : '<span class="badge orange">Pausado</span>'}${diag.map(([c, t]) => `<span class="badge ${c}">${esc(t)}</span>`).join("")}</div>`;
  $("fx-corpo").innerHTML = '<div class="loading">carregando…</div>';
  $("fx-corpo").scrollTop = 0;
  f.hidden = false; $("fx-fundo").hidden = false;
  requestAnimationFrame(() => { f.classList.add("visivel"); $("fx-fundo").classList.add("visivel"); });
  document.body.classList.add("ficha-aberta");
  f.focus({ preventScroll: true });
  FX.dias = 90;
  const [det, se, tl] = await Promise.all([detalhe(mlb), serie(mlb), timeline(mlb)]);
  if (fichaAtual !== mlb) return; // fechou ou trocou de anúncio enquanto carregava
  $("fx-corpo").innerHTML = corpoFicha(a, det, se, tl);
}
async function trocarPeriodo(v) {
  const mlb = fichaAtual; if (!mlb) return;
  FX.dias = v === "tudo" ? "tudo" : Number(v);
  $("fx-seg").querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.dias === String(FX.dias))));
  const tl = FX.dias === 90 ? await timeline(mlb) : await uma(`tl${mlb}|${FX.dias}`, () => api(`/api/anuncio/timeline?mlb=${mlb}&dias=${FX.dias}`));
  if (fichaAtual === mlb) $("fx-tl").innerHTML = linhaDoTempo(tl);
}
function fecharFicha() {
  const f = $("ficha"); if (fichaAtual === null) return;
  fichaAtual = null;
  f.classList.remove("visivel"); $("fx-fundo").classList.remove("visivel");
  document.body.classList.remove("ficha-aberta");
  setTimeout(() => { if (fichaAtual === null) { f.hidden = true; $("fx-fundo").hidden = true; } }, reduzMov ? 0 : 260);
  if (fichaOrigem && document.contains(fichaOrigem)) fichaOrigem.focus({ preventScroll: true });
}
function ligarFicha() {
  $("fx-fechar").addEventListener("click", fecharFicha);
  $("fx-fundo").addEventListener("click", fecharFicha);
  $("fx-corpo").addEventListener("click", (e) => {
    const p = e.target.closest("#fx-seg [data-dias]"); if (p) return trocarPeriodo(p.dataset.dias);
    if (e.target.closest("#fx-atualizar")) { const h = horaBR(); $("fx-lidas").textContent = `${String(h.h).padStart(2, "0")}:${String(h.m).padStart(2, "0")}`; aviso("Vendas, estoque e preço relidos (somente leitura)."); return; }
    const al = e.target.closest("[data-alerta]");
    if (al && fichaAtual) {
      if (al.dataset.alerta === "on") FX.alertas.set(fichaAtual, Math.max(1, Number($("fx-alerta-n")?.value) || 1)); else FX.alertas.delete(fichaAtual);
      const a = D.porMlb.get(fichaAtual);
      Promise.all([detalhe(a.mlb), serie(a.mlb), timeline(a.mlb)]).then(([det, se, tl]) => { const y = $("fx-corpo").scrollTop; $("fx-corpo").innerHTML = corpoFicha(a, det, se, tl); $("fx-corpo").scrollTop = y; });
      aviso(al.dataset.alerta === "on" ? "Alerta de venda ligado (demonstração)." : "Alerta de venda desligado.");
    }
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") fecharFicha();
    if (e.key === "Tab" && fichaAtual !== null) { // mantém o foco dentro da ficha
      const foc = [...$("ficha").querySelectorAll("button, a[href], input, [tabindex]:not([tabindex='-1'])")].filter((x) => x.offsetParent !== null);
      if (!foc.length) return;
      const [p, u] = [foc[0], foc[foc.length - 1]];
      if (e.shiftKey && document.activeElement === p) { e.preventDefault(); u.focus(); }
      else if (!e.shiftKey && document.activeElement === u) { e.preventDefault(); p.focus(); }
    }
  });
  $("feed").addEventListener("click", (e) => { const o = e.target.closest(".ord[data-mlb]"); if (o) abrirFicha(o.dataset.mlb, o); });
  $("feed").addEventListener("keydown", (e) => { const o = e.target.closest(".ord[data-mlb]"); if (o && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); abrirFicha(o.dataset.mlb, o); } });
}
function aviso(msg) {
  let el = $("fx-aviso");
  if (!el) { el = document.createElement("div"); el.id = "fx-aviso"; el.setAttribute("role", "status"); document.body.appendChild(el); }
  el.textContent = msg; el.classList.add("on"); clearTimeout(aviso.t); aviso.t = setTimeout(() => el.classList.remove("on"), 2800);
}

// ---------------------------------------------------------------- início
function relogio() { const h = horaBR(); $("relogio").textContent = [h.h, h.m, h.s].map((x) => String(x).padStart(2, "0")).join(":"); }

async function iniciar() {
  relogio(); setInterval(relogio, 1000);
  const [perf, est, pub, proj, resumo, evolucao, hojeHoras, hojeDet] = await Promise.all([
    api("/api/performance?periodo=30"), api("/api/estoque/alertas"), api("/api/publicidade"), api("/api/projecao"),
    api("/api/vendas/resumo?periodo=30"), api("/api/vendas/evolucao?periodo=30"), api("/api/vendas/hoje"), api("/api/vendas/hoje/detalhe"),
  ]);
  D = {
    hoje: hojeHoras.data, resumo, evolucao, hojeHoras, hojeDet, pub,
    estoque: new Map((est?.itens || []).flatMap((x) => [[x.sku, x], [x.mlb, x]])),
    rever: new Map((pub?.rever || []).map((x) => [x.mlb, x])),
    recomendados: new Map((pub?.recomendados || []).map((x) => [x.mlb, x])),
    projecao: new Map((proj?.itens || []).map((x) => [x.mlb, x])),
  };
  const it = perf.itens;
  const vis = it.map((a) => a.visitas).sort((a, b) => a - b);
  D.q75 = vis[Math.floor(vis.length * 0.75)] || 0;
  D.convMedia = (it.reduce((s, a) => s + a.unidades, 0) / (it.reduce((s, a) => s + a.visitas, 0) || 1)) * 100;
  D.itens = it.map(avaliar);
  D.porMlb = new Map(D.itens.map((a) => [a.mlb, a]));
  D.mapa = mapaBR;
  const fats = D.itens.map((a) => a.faturamento).sort((x, y) => y - x);
  D.top20 = fats[Math.max(0, Math.ceil(fats.length * 0.2) - 1)] || Infinity; // corte dos 20% que mais faturam
  const sevN = { alto: 0, medio: 1, baixo: 2 };
  // um problema por anúncio: o mais grave (e, no empate, o de maior impacto); os outros viram etiquetas
  D.problemas = D.itens.map((a) => {
    const ps = a.probs.filter((p) => p.sev !== "baixo").sort((x, y) => sevN[x.sev] - sevN[y.sev] || y.impacto - x.impacto);
    return ps.length ? { ...ps[0], a, outros: ps.slice(1) } : null;
  }).filter(Boolean).sort((x, y) => sevN[x.sev] - sevN[y.sev] || y.impacto - x.impacto);

  renderSaude(); tickerVivo();
  renderMapa(); ligarMapa();
  ligarProblemas(); renderProblemas(); ligarFicha();
  renderFluxo();
  const primeiro = D.problemas[0]?.a.mlb || D.itens[0].mlb;
  await selecionar(primeiro);
  iniciarLive();
}
iniciar().catch((e) => { console.error(e); document.querySelector("main").insertAdjacentHTML("afterbegin", '<div class="wrap loading">Não foi possível montar a demonstração.</div>'); });
