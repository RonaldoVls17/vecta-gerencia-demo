// Utilitários das telas: API, formatação e componentes em SVG no padrão do VECTA Gerência
// (colmeia, anel de saúde, mapa de dependências, linha do tempo dos problemas, curva ao vivo).
export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];
export const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export async function api(caminho, { metodo = "GET", dados } = {}) {
  const r = await fetch(caminho, {
    method: metodo, credentials: "same-origin",
    headers: dados !== undefined ? { "Content-Type": "application/json" } : {},
    body: dados !== undefined ? JSON.stringify(dados) : undefined,
  });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 && !caminho.startsWith("/api/entrar")) { location.href = "/entrar?volta=" + encodeURIComponent(location.pathname + location.hash); throw new Error("Sessão expirada."); }
  if (!r.ok) throw Object.assign(new Error(j.erro || `Erro ${r.status}`), { status: r.status });
  return j;
}

// ---------- formatação ----------
const nf = (d) => new Intl.NumberFormat("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d });
export const n0 = (v) => (v == null || !isFinite(v) ? "—" : nf(0).format(v));
export const n1 = (v) => (v == null || !isFinite(v) ? "—" : nf(Math.round(v * 10) % 10 ? 1 : 0).format(v));
export const pct = (v, d = 0) => (v == null || !isFinite(v) ? "—" : nf(d).format(v) + "%");
export const sinal = (v, d = 0) => (v == null || !isFinite(v) ? "—" : (v > 0 ? "+" : "") + nf(d).format(v) + "%");
export const classe = (v) => (v == null || Math.abs(v) < 0.5 ? "flat" : v > 0 ? "up" : "down");
export const variacao = (a, b) => (b ? ((a - b) / b) * 100 : a ? null : 0);
export function duracao(h) {
  if (h == null || !isFinite(h)) return "—";
  if (h < 1) return `${Math.max(1, Math.round(h * 60))} min`;
  if (h < 48) return `${nf(h < 10 ? 1 : 0).format(h)} h`;
  return `${nf(h < 240 ? 1 : 0).format(h / 24)} dias`;
}
const fusoBR = { timeZone: "America/Sao_Paulo" };
export const dataHora = (iso) => new Date(iso).toLocaleString("pt-BR", { ...fusoBR, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
export const hora = (iso) => new Date(iso).toLocaleTimeString("pt-BR", { ...fusoBR, hour: "2-digit", minute: "2-digit" });
export const ddmm = (k) => (k ? `${k.slice(8, 10)}/${k.slice(5, 7)}` : "—");
export const hojeK = () => new Date().toLocaleDateString("sv-SE", fusoBR);
export const diasDesde = (k) => Math.max(0, Math.round((Date.parse(hojeK() + "T12:00:00Z") - Date.parse(k + "T12:00:00Z")) / 864e5));
export const quando = (iso) => {
  const d = new Date(iso);
  return d.toLocaleDateString("pt-BR", fusoBR) === new Date().toLocaleDateString("pt-BR", fusoBR) ? hora(iso) : dataHora(iso);
};
export const iniciais = (nome) => String(nome || "?").split(/\s+/).filter(Boolean).map((p, i, a) => (i === 0 || i === a.length - 1 ? p[0] : "")).join("").toUpperCase().slice(0, 2);
export const primeiro = (nome) => String(nome || "").split(" ")[0];

// ---------- cores ----------
// Entregas (mesma ordem em todos os gráficos)
export const COR = { criado: "#0F172A", publicado: "#0284C7", publicado_terceiros: "#7DD3FC", aprovado: "#10B981", devolvido: "#F59E0B", revalidado: "#7C3AED" };
export const NOME = { criado: "Criados", publicado: "Publicados", publicado_terceiros: "Publicados de outros", aprovado: "Revisões aprovadas", devolvido: "Revisões devolvidas", revalidado: "Revalidações" };
export const VERBO = { criado: "criou", publicado: "publicou", publicado_terceiros: "publicou (de outra pessoa)", aprovado: "aprovou na revisão", devolvido: "devolveu para ajuste", revalidado: "revalidou" };
export const BADGE = { criado: "", publicado: "blue", publicado_terceiros: "blue", aprovado: "green", devolvido: "orange", revalidado: "roxo" };
// Estados (como no Gerência): saudável, atenção, problema, parado
export const EST = { ok: "#10B981", atencao: "#F59E0B", problema: "#E11D48", parado: "#CBD5E1" };
export const NOME_EST = { ok: "Na meta", atencao: "Perto da meta", problema: "Abaixo da meta", parado: "Sem entregas" };

// ---------- gráficos pequenos ----------
export function spark(vals, { cor = "#0284C7", w = 200, h = 38, area = true } = {}) {
  const v = (vals || []).map((x) => (x == null || !isFinite(x) ? 0 : x));
  if (!v.length) return "";
  const min = Math.min(...v, 0), max = Math.max(...v), rng = max - min || 1;
  const pts = v.map((y, i) => [(i / Math.max(1, v.length - 1)) * w, h - 2 - ((y - min) / rng) * (h - 6)]);
  const d = pts.map((p, i) => (i ? "L" : "M") + p[0].toFixed(1) + " " + p[1].toFixed(1)).join("");
  return `<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true">${area ? `<path d="${d}L${w} ${h}L0 ${h}Z" fill="${cor}" opacity=".10"/>` : ""}<path d="${d}" fill="none" stroke="${cor}" stroke-width="1.6" vector-effect="non-scaling-stroke"/></svg>`;
}

export function ring(nota, cor, rotulo) {
  const C = 2 * Math.PI * 80;
  return `<div class="ring" role="img" aria-label="Nota de saúde ${nota} de 100">
    <svg viewBox="0 0 190 190"><circle cx="95" cy="95" r="80" fill="none" stroke="#E2E8F0" stroke-width="14"/>
    <circle class="ring-arc" cx="95" cy="95" r="80" fill="none" stroke="${cor}" stroke-width="14" stroke-linecap="round" stroke-dasharray="${C}" stroke-dashoffset="${C}" data-alvo="${C * (1 - nota / 100)}" style="transition:stroke-dashoffset 1.2s ease-out"/></svg>
    <div class="c"><b>${nota}</b><span>de 100</span><span>${esc(rotulo)}</span></div></div>`;
}
export function animarAneis(el = document) {
  requestAnimationFrame(() => setTimeout(() => $$(".ring-arc", el).forEach((a) => (a.style.strokeDashoffset = a.dataset.alvo)), 60));
}

// ---------- colmeia ----------
const poligono = (r, f = 0.93) => Array.from({ length: 6 }, (_, k) => { const a = (Math.PI / 180) * (60 * k - 30); return `${(r * f * Math.cos(a)).toFixed(2)},${(r * f * Math.sin(a)).toFixed(2)}`; }).join(" ");
// itens: [{ id, cor, rotulo (aria), texto?, sub? }]
export function colmeia(itens, r, colsFixas, sel = null) {
  const n = itens.length; if (!n) return "";
  const cols = colsFixas || Math.max(1, Math.min(n, Math.ceil(Math.sqrt(n * 1.3))));
  const rows = Math.ceil(n / cols), w = Math.sqrt(3) * r;
  const W = w * (cols + (rows > 1 ? 0.5 : 0)) + 4, H = r * 1.5 * (rows - 1) + 2 * r + 4;
  const poly = poligono(r);
  const claro = (c) => ["#CBD5E1", "#E2E8F0", "#F59E0B", "#7DD3FC"].includes(c);
  const hs = itens.map((a, i) => {
    const row = Math.floor(i / cols), col = i % cols;
    const x = 2 + w / 2 + col * w + (row % 2 ? w / 2 : 0), y = 2 + r + row * r * 1.5;
    const tc = claro(a.cor) ? "#0F172A" : "#FFFFFF";
    const txt = a.texto && r >= 24 ? `<text class="hx-t" text-anchor="middle" y="${a.sub ? -2 : 5}" fill="${tc}" font-size="${Math.round(r * 0.36)}">${esc(a.texto)}</text>${a.sub ? `<text class="hx-s" text-anchor="middle" y="${Math.round(r * 0.36)}" fill="${tc}" font-size="${Math.round(r * 0.22)}">${esc(a.sub)}</text>` : ""}` : "";
    return `<g class="hex${sel === a.id ? " sel" : ""}" data-id="${esc(a.id)}" tabindex="0" role="button" aria-label="${esc(a.rotulo)}" transform="translate(${x.toFixed(1)} ${y.toFixed(1)})"><polygon class="hx" points="${poly}" fill="${a.cor}"/>${txt}</g>`;
  });
  return `<svg width="${W.toFixed(0)}" height="${H.toFixed(0)}" viewBox="0 0 ${W.toFixed(1)} ${H.toFixed(1)}">${hs.join("")}</svg>`;
}
// Tooltip comum das colmeias
export function ligarDica(raiz, conteudo, aoClicar) {
  const tip = $("#tip");
  const mostrar = (g) => {
    const html = conteudo(g.dataset.id); if (!html) return;
    tip.innerHTML = html; tip.classList.add("on");
    const b = g.getBoundingClientRect(), tw = tip.offsetWidth, th = tip.offsetHeight;
    let y = b.top - th - 10; if (y < 70) y = b.bottom + 10;
    tip.style.left = Math.max(8, Math.min(innerWidth - tw - 8, b.left + b.width / 2 - tw / 2)) + "px"; tip.style.top = y + "px";
  };
  const esconder = () => tip.classList.remove("on");
  raiz.addEventListener("mouseover", (e) => { const g = e.target.closest(".hex"); if (g) mostrar(g); });
  raiz.addEventListener("mouseout", (e) => { if (e.target.closest(".hex")) esconder(); });
  raiz.addEventListener("focusin", (e) => { const g = e.target.closest(".hex"); if (g) mostrar(g); });
  raiz.addEventListener("focusout", esconder);
  raiz.addEventListener("click", (e) => { const g = e.target.closest(".hex"); if (g) { esconder(); aoClicar(g.dataset.id, g); } });
  raiz.addEventListener("keydown", (e) => { const g = e.target.closest(".hex"); if (g && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); esconder(); aoClicar(g.dataset.id, g); } });
}
export const dica = (titulo, linhas) => `<b>${esc(titulo)}</b>${linhas.map(([k, v]) => `<div><span>${esc(k)}</span><em>${esc(v)}</em></div>`).join("")}`;

// Calendário em hexágonos (um por dia, semanas em colunas). dias: chaves; vals: números; ref: meta por dia útil
export function calendarioHex(dias, vals, ref = null) {
  if (!dias.length) return '<div class="empty">Sem histórico.</div>';
  const r = 11, w = Math.sqrt(3) * r, dy = r * 1.5;
  const dow = (d) => new Date(d + "T12:00:00Z").getUTCDay();
  const util = (d) => { const x = dow(d); return x !== 0 && x !== 6; };
  const v = vals.filter((x) => x > 0).sort((a, b) => a - b);
  const q = [0.25, 0.5, 0.75].map((f) => v[Math.floor(f * (v.length - 1))] || 1);
  const nivel = (u) => (!u ? 0 : u <= q[0] ? 1 : u <= q[1] ? 2 : u <= q[2] ? 3 : 4);
  const CORES = ["#E2E8F0", "#BAE6FD", "#38BDF8", "#0284C7", "#0C4A6E"];
  const poly = poligono(r, 0.94);
  const offset = dow(dias[0]); let col = 0;
  const hs = dias.map((d, i) => {
    const lin = (offset + i) % 7; col = Math.floor((offset + i) / 7);
    const cx = 30 + col * w + (lin % 2 ? w / 2 : 0), cy = 16 + lin * dy;
    const abaixo = ref && util(d) && d !== hojeK() && vals[i] < ref;
    return `<g transform="translate(${cx.toFixed(1)} ${cy.toFixed(1)})"><polygon points="${poly}" fill="${CORES[nivel(vals[i])]}"${abaixo ? ' stroke="#E11D48" stroke-width="1.6"' : ""}/><title>${ddmm(d)}: ${n1(vals[i])} de produção${abaixo ? " · abaixo da meta" : ""}</title></g>`;
  }).join("");
  const W = 30 + (col + 1) * w + w, H = 16 + 6 * dy + r + 6;
  const rot = ["D", "S", "T", "Q", "Q", "S", "S"].map((d, i) => `<text x="12" y="${(16 + i * dy + 3.5).toFixed(1)}">${d}</text>`).join("");
  return `<svg class="fx-cal" width="${Math.min(560, W * 1.3).toFixed(0)}" viewBox="0 0 ${W.toFixed(0)} ${H.toFixed(0)}" role="img" aria-label="Produção por dia">${rot}${hs}</svg>
    <div class="leg">menos ${CORES.map((c) => `<i style="background:${c}"></i>`).join("")} mais${ref ? ' <span><i style="background:#fff;border:1.6px solid #E11D48"></i>dia útil abaixo da meta</span>' : ""}</div>`;
}

// ---------- mapa de dependências (entidade no centro, seis nós em volta) ----------
// nos: [{ t, v, s, c }]; centro: { cor, l1, l2 }
export function topologia(nos, centro, rotulo = "Dependências") {
  const W = 560, H = 300, cx = W / 2, cy = H / 2, nw = 150, nh = 52;
  const pos = [[18, 18], [W - nw - 18, 18], [18, cy - nh / 2], [W - nw - 18, cy - nh / 2], [18, H - nh - 18], [W - nw - 18, H - nh - 18]];
  const ns = nos.slice(0, 6);
  const linhas = ns.map((n, i) => { const [x, y] = pos[i]; const ax = x < cx ? x + nw : x, ay = y + nh / 2;
    return `<path d="M${cx} ${cy} C ${(cx + ax) / 2} ${cy}, ${(cx + ax) / 2} ${ay}, ${ax} ${ay}" fill="none" stroke="${n.c}" stroke-width="1.6" opacity=".7"/><circle cx="${ax}" cy="${ay}" r="3" fill="${n.c}"/>`; }).join("");
  const caixas = ns.map((n, i) => { const [x, y] = pos[i];
    return `<g transform="translate(${x} ${y})"><rect width="${nw}" height="${nh}" rx="10" fill="#FFFFFF" stroke="${n.c}" stroke-opacity=".7"/><rect width="3" height="${nh - 16}" x="0" y="8" rx="1.5" fill="${n.c}"/>
      <text x="12" y="17" font-size="10" fill="#94A3B8">${esc(n.t)}</text><text x="12" y="33" font-size="13" font-weight="600" fill="#0F172A">${esc(n.v)}</text><text x="12" y="46" font-size="9.5" fill="#64748B">${esc(n.s)}</text></g>`; }).join("");
  const meio = `<g transform="translate(${cx} ${cy})"><circle r="44" fill="#FFFFFF" stroke="${centro.cor}" stroke-width="2.5"/><circle r="52" fill="none" stroke="${centro.cor}" stroke-opacity=".25"/>
    <text text-anchor="middle" y="-4" font-size="10" fill="#64748B">${esc(centro.l1)}</text><text text-anchor="middle" y="14" font-size="14" font-weight="600" fill="#0F172A">${esc(centro.l2)}</text></g>`;
  const lista = `<ul class="topo-lista">${ns.map((n) => `<li><i class="sw" style="background:${n.c}"></i><span>${esc(n.t)}</span><b>${esc(n.v)}</b><small>${esc(n.s)}</small></li>`).join("")}</ul>`;
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(rotulo)}">${linhas}${caixas}${meio}</svg>${lista}`;
}

// ---------- linha do tempo de um problema (barras por dia, início do problema destacado) ----------
export function faixa(serie, desde) {
  if (!serie?.v?.length) return "";
  const W = 300, H = 58, base = H - 12, max = Math.max(1, serie.ref || 0, ...serie.v), bw = W / serie.v.length;
  const i0 = desde ? serie.dias.findIndex((d) => d >= desde) : -1;
  const zona = i0 >= 0 ? `<rect x="${(i0 * bw).toFixed(1)}" y="0" width="${(W - i0 * bw).toFixed(1)}" height="${base}" fill="#E11D48" opacity=".07"/><line x1="${(i0 * bw).toFixed(1)}" x2="${(i0 * bw).toFixed(1)}" y1="0" y2="${base}" stroke="#E11D48" stroke-dasharray="3 3"/>` : "";
  const bars = serie.v.map((v, i) => { const h = ((v || 0) / max) * (base - 6); return `<rect x="${(i * bw + 0.5).toFixed(1)}" y="${(base - h).toFixed(1)}" width="${Math.max(1, bw - 1).toFixed(1)}" height="${h.toFixed(1)}" fill="#0284C7" opacity=".45"><title>${ddmm(serie.dias[i])}: ${n1(v)}</title></rect>`; }).join("");
  const ref = serie.ref ? `<line x1="0" x2="${W}" y1="${(base - (serie.ref / max) * (base - 6)).toFixed(1)}" y2="${(base - (serie.ref / max) * (base - 6)).toFixed(1)}" stroke="#E11D48" stroke-width="1.2" stroke-dasharray="4 3" vector-effect="non-scaling-stroke"/>` : "";
  const ini = serie.dias[0], fim = serie.dias[serie.dias.length - 1];
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="${esc(serie.rot || "Série por dia")}">${zona}${bars}${ref}<line x1="0" x2="${W}" y1="${base}" y2="${base}" stroke="#CBD5E1"/></svg>
    <div class="faixa-leg"><span>${ddmm(ini)}</span><span>${esc(serie.rot || "")}</span><span>${ddmm(fim)}</span></div>`;
}

// ---------- curva ao vivo: produção acumulada de hoje contra ontem ----------
export function curvaAoVivo(v) {
  const W = 640, H = 260, pl = 40, pr = 10, pt = 12, pb = 24, h0 = 6, h1 = 22;
  const maxY = Math.max(4, v.ontem_total, v.projecao, v.total) * 1.08;
  const E = escala(0, maxY);
  const X = (h) => pl + ((Math.min(h1, Math.max(h0, h)) - h0) / (h1 - h0)) * (W - pl - pr), Y = (y) => pt + (1 - y / E.max) * (H - pt - pb);
  const degrau = (pts, ate) => { let d = `M${X(h0)} ${Y(0)}`, ult = 0; for (const [h, y] of pts) { d += `L${X(h).toFixed(1)} ${Y(ult).toFixed(1)}L${X(h).toFixed(1)} ${Y(y).toFixed(1)}`; ult = y; } return { d: d + `L${X(ate).toFixed(1)} ${Y(ult).toFixed(1)}`, ult }; };
  const on = degrau(v.ontem, h1), hj = degrau(v.hoje, v.hora);
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Produção acumulada de hoje comparada com ontem">
    ${E.ticks.map((y) => `<line x1="${pl}" x2="${W - pr}" y1="${Y(y).toFixed(1)}" y2="${Y(y).toFixed(1)}" stroke="#E2E8F0"/><text x="${pl - 6}" y="${(Y(y) + 4).toFixed(1)}" text-anchor="end">${n1(y)}</text>`).join("")}
    ${[6, 9, 12, 15, 18, 21].map((h) => `<text x="${X(h).toFixed(1)}" y="${H - 6}" text-anchor="middle">${h}h</text>`).join("")}
    <path d="${on.d}" fill="none" stroke="#94A3B8" stroke-width="1.5" stroke-dasharray="5 5"/>
    <path d="${hj.d}L${X(v.hora).toFixed(1)} ${Y(0)}Z" fill="#0284C7" opacity=".10"/>
    <path d="${hj.d}" fill="none" stroke="#0284C7" stroke-width="2.4"/>
    <line x1="${X(v.hora).toFixed(1)}" x2="${X(v.hora).toFixed(1)}" y1="${pt}" y2="${H - pb}" stroke="#0284C7" stroke-opacity=".35" stroke-dasharray="2 4"/>
    <circle cx="${X(v.hora).toFixed(1)}" cy="${Y(hj.ult).toFixed(1)}" r="5" fill="#0284C7"/><circle cx="${X(v.hora).toFixed(1)}" cy="${Y(hj.ult).toFixed(1)}" r="10" fill="#0284C7" opacity=".18"/>
    <text x="${W - pr}" y="${(Y(v.ontem_total) - 6).toFixed(1)}" text-anchor="end">ontem</text></svg>`;
}

// ---------- mapa do quadro: colunas em sequência, passagens para frente (em cima) e devoluções (embaixo) ----------
export function mapaQuadro(colunas, transicoes, sel = null) {
  const cols = colunas; const n = cols.length; if (!n) return "";
  const nw = 120, gap = 34, nh = 96, W = n * nw + (n - 1) * gap + 24, H = 280, y0 = 92;
  const xDe = new Map(cols.map((c, i) => [c.id, 12 + i * (nw + gap)]));
  const idx = new Map(cols.map((c, i) => [c.id, i]));
  const maxN = Math.max(1, ...transicoes.map((t) => t.n));
  const larg = (k) => 1.2 + (Math.log(1 + k) / Math.log(1 + maxN)) * 4;
  const arestas = transicoes.filter((t) => idx.has(t.de) && idx.has(t.para)).slice(0, 24).map((t) => {
    const a = idx.get(t.de), b = idx.get(t.para), frente = b > a;
    const x1 = xDe.get(t.de) + (frente ? nw : 0), x2 = xDe.get(t.para) + (frente ? 0 : nw);
    const sx = xDe.get(t.de) + nw / 2, ex = xDe.get(t.para) + nw / 2;
    if (frente && b === a + 1) {
      const y = y0 + nh / 2;
      return `<path d="M${x1 + 2} ${y}L${x2 - 9} ${y}" stroke="#0284C7" stroke-width="${larg(t.n).toFixed(1)}" opacity=".55" marker-end="url(#seta)"/><text x="${(x1 + x2) / 2}" y="${y - 10}" text-anchor="middle" class="ar-n">${n0(t.n)}</text>`;
    }
    const alt = Math.min(y0 - 12, 30 + Math.abs(b - a) * 10), yb = frente ? y0 : y0 + nh, cy = frente ? yb - alt : yb + alt;
    const cor = frente ? "#64748B" : "#E11D48";
    return `<path d="M${sx} ${yb} C ${sx} ${cy}, ${ex} ${cy}, ${ex} ${yb + (frente ? -4 : 4)}" fill="none" stroke="${cor}" stroke-width="${larg(t.n).toFixed(1)}" opacity=".45" ${frente ? "" : 'stroke-dasharray="5 4"'} marker-end="url(#${frente ? "seta-c" : "seta-v"})"/>
      <text x="${(sx + ex) / 2}" y="${(frente ? cy + 10 : cy - 2).toFixed(1)}" text-anchor="middle" class="ar-n" style="fill:${cor}">${n0(t.n)}</text>`;
  }).join("");
  const terminal = (t) => t === "publicado" || t === "concluido";
  const nos = cols.map((c) => {
    const x = xDe.get(c.id);
    const cor = terminal(c.tipo) ? "#94A3B8" : c.acima_sla ? "#E11D48" : c.perto ? "#F59E0B" : c.sla_h ? "#10B981" : "#94A3B8";
    const nome = c.nome.length > 17 ? c.nome.slice(0, 16) + "…" : c.nome;
    return `<g class="no${sel === c.id ? " sel" : ""}" data-col="${esc(c.id)}" tabindex="0" role="button" aria-label="${esc(c.nome)}: ${c.wip} cards" transform="translate(${x} ${y0})">
      <rect width="${nw}" height="${nh}" rx="14" fill="#FFFFFF" stroke="${cor}" stroke-width="${c.gargalo ? 2.5 : 1.4}"/>
      <rect x="0" y="10" width="3" height="${nh - 20}" rx="1.5" fill="${cor}"/>
      <title>${esc(c.nome)}</title>
      <text x="12" y="20" font-size="10.5" fill="#64748B">${esc(nome)}</text>
      <text x="12" y="50" font-size="26" font-weight="600" fill="#0F172A">${n0(c.wip)}</text>
      <text x="12" y="67" font-size="10" fill="${c.acima_sla ? "#E11D48" : "#64748B"}">${terminal(c.tipo) ? "no fim do fluxo" : c.acima_sla ? `${c.acima_sla} fora do prazo` : c.sla_h ? "todos no prazo" : "sem prazo"}</text>
      <text x="12" y="81" font-size="10" fill="#94A3B8">${terminal(c.tipo) ? "" : `mediana ${duracao(c.tempo_mediano_h)}`}</text>
      ${!terminal(c.tipo) && c.sla_h ? `<text x="12" y="${nh - 3}" font-size="9" fill="#94A3B8" dy="-1">prazo ${duracao(c.sla_h)}</text>` : ""}
      ${c.gargalo ? `<rect x="${nw - 58}" y="-9" width="58" height="18" rx="9" fill="#E11D48"/><text x="${nw - 29}" y="3.5" font-size="9" font-weight="600" text-anchor="middle" fill="#fff">GARGALO</text>` : ""}</g>`;
  }).join("");
  const defs = `<defs>${[["seta", "#0284C7"], ["seta-c", "#64748B"], ["seta-v", "#E11D48"]].map(([id, c]) => `<marker id="${id}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="9" markerHeight="9" markerUnits="userSpaceOnUse" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="${c}"/></marker>`).join("")}</defs>`;
  return `<svg class="mq" width="${W}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Mapa do quadro">${defs}${arestas}${nos}</svg>`;
}

// ---------- cascata do card (como o rastro de uma requisição): uma linha por passagem de coluna ----------
export function cascata(estadias, agoraIso) {
  if (!estadias.length) return '<div class="empty">Sem passagens registradas.</div>';
  const t0 = new Date(estadias[0].de).getTime(), t1 = Math.max(new Date(agoraIso).getTime(), ...estadias.map((e) => new Date(e.ate || agoraIso).getTime()));
  const tot = Math.max(1, t1 - t0);
  return `<div class="cascata">${estadias.map((e) => {
    const a = (new Date(e.de).getTime() - t0) / tot, b = (new Date(e.ate || agoraIso).getTime() - t0) / tot;
    const terminal = e.tipo === "publicado" || e.tipo === "concluido";
    const cor = terminal ? "#94A3B8" : e.acima ? "#E11D48" : "#0284C7";
    const prazo = e.sla_h && !terminal ? Math.min(1, (new Date(e.de).getTime() + e.sla_h * 3600000 - t0) / tot) : null;
    return `<div class="cs-l"><div class="cs-n"><b>${esc(e.coluna)}</b><small>${esc(e.pessoa)} · ${dataHora(e.de)}</small></div>
      <div class="cs-t"><i style="left:${(a * 100).toFixed(2)}%;width:${Math.max(0.6, (b - a) * 100).toFixed(2)}%;background:${cor}${e.aberta ? ";animation:pisca 2s infinite" : ""}"></i>${prazo != null ? `<em style="left:${(prazo * 100).toFixed(2)}%" title="prazo da coluna"></em>` : ""}</div>
      <div class="cs-d ${e.acima ? "down" : ""}">${terminal && !e.aberta ? "—" : duracao(e.h)}${e.aberta ? " · agora" : ""}</div></div>`;
  }).join("")}</div>`;
}

// ---------- gráficos maiores ----------
export function escala(min, max, n = 4) {
  const bruto = (max - min) / n || 1, mag = 10 ** Math.floor(Math.log10(bruto));
  const passo = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((p) => p >= bruto);
  const ini = Math.floor(min / passo) * passo, fim = Math.ceil(max / passo) * passo, t = [];
  for (let v = ini; v <= fim + passo / 2; v += passo) t.push(Math.round(v * 1000) / 1000);
  return { min: ini, max: fim, ticks: t };
}

// Barras empilhadas por dia + linha de meta. dias: [{dia, util, tipo: n...}]
export function barrasEmpilhadas(dias, tipos, { meta = null, pesos = null, cores = COR } = {}) {
  const W = 760, H = 230, pl = 34, pr = 10, pt = 14, pb = 24, iw = W - pl - pr, ih = H - pt - pb;
  const total = (d) => tipos.reduce((s, t) => s + (d[t] || 0) * (pesos ? pesos[t] ?? 0 : 1), 0);
  const E = escala(0, Math.max(1, meta || 0, ...dias.map(total)));
  const bw = iw / Math.max(1, dias.length), Y = (v) => pt + ih - (v / E.max) * ih;
  const barras = dias.map((d, i) => {
    let base = 0;
    const segs = tipos.map((t) => {
      const v = (d[t] || 0) * (pesos ? pesos[t] ?? 0 : 1); if (!v) return "";
      const y0 = Y(base), y1 = Y(base + v); base += v;
      return `<rect x="${(pl + i * bw + bw * 0.14).toFixed(1)}" y="${y1.toFixed(1)}" width="${(bw * 0.72).toFixed(1)}" height="${Math.max(0, y0 - y1).toFixed(1)}" fill="${cores[t] || "#0284C7"}"${d.util === false ? ' opacity=".45"' : ""}/>`;
    }).join("");
    return `<g><title>${ddmm(d.dia)}: ${tipos.map((t) => `${NOME[t] || "produção"} ${n1(d[t] || 0)}`).join(" · ")}</title>${segs}</g>`;
  }).join("");
  const grade = E.ticks.map((v) => `<line x1="${pl}" x2="${W - pr}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}" stroke="#E2E8F0"/><text x="${pl - 6}" y="${(Y(v) + 3.5).toFixed(1)}" text-anchor="end">${n1(v)}</text>`).join("");
  const passo = Math.max(1, Math.ceil(dias.length / 10));
  const datas = dias.map((d, i) => (i % passo === 0 || i === dias.length - 1 ? `<text x="${(pl + i * bw + bw / 2).toFixed(1)}" y="${H - 6}" text-anchor="middle">${ddmm(d.dia)}</text>` : "")).join("");
  const linhaMeta = meta ? `<line x1="${pl}" x2="${W - pr}" y1="${Y(meta).toFixed(1)}" y2="${Y(meta).toFixed(1)}" stroke="#E11D48" stroke-width="1.5" stroke-dasharray="6 4"/><rect x="${W - pr - 118}" y="${(Y(meta) - 17).toFixed(1)}" width="118" height="14" rx="4" fill="#fff" opacity=".9"/><text x="${W - pr - 4}" y="${(Y(meta) - 6).toFixed(1)}" text-anchor="end" style="fill:#E11D48">meta ${n1(meta)}/dia útil</text>` : "";
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Produção por dia">${grade}${barras}${linhaMeta}${datas}</svg>`;
}

export function barrasDuplas(sem, a, b, nomes, cores) {
  const W = 520, H = 200, pl = 30, pr = 6, pt = 10, pb = 24, iw = W - pl - pr, ih = H - pt - pb;
  const E = escala(0, Math.max(1, ...sem.map((s) => Math.max(s[a], s[b]))));
  const gw = iw / sem.length, Y = (v) => pt + ih - (v / E.max) * ih;
  const grade = E.ticks.map((v) => `<line x1="${pl}" x2="${W - pr}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}" stroke="#E2E8F0"/><text x="${pl - 6}" y="${(Y(v) + 3.5).toFixed(1)}" text-anchor="end">${n0(v)}</text>`).join("");
  const barras = sem.map((s, i) => [a, b].map((k, j) => `<rect x="${(pl + i * gw + gw * 0.16 + j * gw * 0.34).toFixed(1)}" y="${Y(s[k]).toFixed(1)}" width="${(gw * 0.32).toFixed(1)}" height="${(Y(0) - Y(s[k])).toFixed(1)}" rx="2" fill="${cores[j]}"><title>Semana até ${ddmm(s.ate)}: ${nomes[j]} ${s[k]}</title></rect>`).join("")).join("");
  const datas = sem.map((s, i) => `<text x="${(pl + i * gw + gw / 2).toFixed(1)}" y="${H - 6}" text-anchor="middle">${ddmm(s.ate)}</text>`).join("");
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Vazão semanal">${grade}${barras}${datas}</svg>`;
}

export function mapaCalor(m) {
  const max = Math.max(1, ...m.flat());
  const dias = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"], ordem = [1, 2, 3, 4, 5, 6, 0];
  const cel = (v) => { const t = v / max; return `background:${v ? `rgba(2,132,199,${(0.12 + t * 0.88).toFixed(2)})` : "#F1F5F9"}`; };
  return `<div class="calor">${ordem.map((d) => `<span>${dias[d]}</span>${m[d].map((v, h) => `<i style="${cel(v)}" title="${dias[d]} ${h}h: ${v} ações"></i>`).join("")}`).join("")}
    <span></span>${Array.from({ length: 24 }, (_, h) => `<span class="h">${h % 3 === 0 ? h : ""}</span>`).join("")}</div>`;
}

export function barraMeta(p) {
  if (p == null) return '<span class="flat">sem meta</span>';
  const c = p >= 100 ? EST.ok : p >= 75 ? EST.atencao : EST.problema;
  return `<span class="mini-barra"><i style="width:${Math.min(100, p)}%;background:${c}"></i></span><span class="mono">${p}%</span>`;
}

export function toast(msg) {
  let el = $("#toast");
  if (!el) { el = document.createElement("div"); el.id = "toast"; el.className = "toast"; el.setAttribute("role", "status"); document.body.appendChild(el); }
  el.textContent = msg; el.classList.add("on"); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove("on"), 3200);
}
export const ICONES = {
  visao: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/></svg>',
  pessoas: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14.6c1.8.7 3 2.4 3.5 5.4"/></svg>',
  fluxo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="4" width="5" height="16" rx="1.5"/><rect x="10" y="4" width="5" height="11" rx="1.5"/><rect x="17" y="4" width="4" height="7" rx="1.5"/></svg>',
  vendas: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 17l5-5 4 4 8-9"/><path d="M15 7h5v5"/></svg>',
  tv: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="2.5" y="4" width="19" height="13" rx="2"/><path d="M8 21h8M12 17v4"/></svg>',
  config: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
  menu: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 7h16M4 12h16M4 17h16"/></svg>',
};
