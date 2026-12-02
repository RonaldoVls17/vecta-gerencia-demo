// VECTA Pulse — app (telas logadas). Rotas por hash: #/visao, #/pessoas, #/fluxo, #/vendas, #/tv, #/configuracoes
import { $, $$, esc, api, n0, n1, pct, sinal, classe, variacao, duracao, quando, ddmm, hora, dataHora, iniciais, primeiro, COR, NOME, VERBO, EST, NOME_EST,
  barrasEmpilhadas, barrasDuplas, spark, mapaCalor, barraMeta, toast, ICONES, ring, animarAneis, colmeia, ligarDica, dica, curvaAoVivo, cascata } from "/js/ui.js";

const TIPOS = ["criado", "publicado", "publicado_terceiros", "aprovado", "devolvido", "revalidado"];
const MENU = [["visao", "Visão geral"], ["pessoas", "Pessoas"], ["fluxo", "Fluxo do quadro"], ["vendas", "Vendas pós-publicação"], ["tv", "Painel de TV"], ["configuracoes", "Configurações"]];
const PERIODOS = [["hoje", "Hoje"], ["semana", "Semana"], ["30d", "30 dias"], ["mes", "Este mês"], ["mes_passado", "Mês passado"], ["personalizado", "Período"]];
const S = { eu: null, per: { nome: "30d", de: "", ate: "" }, gaveta: null, d: null, vivo: null, timer: null };
try { Object.assign(S.per, JSON.parse(localStorage.getItem("pulse_periodo") || "{}")); } catch { /* sem armazenamento: usa o padrão */ }
const principal = $("#principal");
const qs = () => new URLSearchParams({ periodo: S.per.nome, ...(S.per.nome === "personalizado" ? { de: S.per.de, ate: S.per.ate } : {}) }).toString();
const ponto = (t) => `${esc(t)}<span class="ponto">.</span>`;
const admin = () => S.eu?.usuario.papel === "admin";

// ---------------------------------------------------------------- casca
function montarMenu(atual) {
  $("#nav").innerHTML = MENU.map(([k, t]) => `<a href="#/${k}"${k === atual ? ' aria-current="page"' : ""}>${ICONES[k === "visao" ? "visao" : k === "configuracoes" ? "config" : k]}${t}</a>`).join("");
}
function topo(titulo, sub, comPeriodo = true) {
  const custom = S.per.nome === "personalizado";
  return `${S.eu.empresa.demo ? `<div class="faixa-demo"><span>Você está na <b>demonstração</b>: loja, pessoas e números fictícios. Nada é gravado.</span><a href="/criar-conta">Criar conta com o meu Trello →</a></div>` : ""}
    <div class="topo"><div><button class="btn linha pq menu-movel" id="abrir-menu" aria-label="Abrir menu">${ICONES.menu}</button><h1>${ponto(titulo)}</h1><div class="sub">${sub}</div></div>
    ${comPeriodo ? `<div class="linha-form" style="justify-content:flex-end"><span class="seg" role="group" aria-label="Período">${PERIODOS.map(([k, t]) => `<button data-per="${k}" aria-pressed="${S.per.nome === k}">${t}</button>`).join("")}</span>
      <span class="per-custom"${custom ? "" : " hidden"}><input type="date" id="per-de" value="${esc(S.per.de)}" aria-label="De"><input type="date" id="per-ate" value="${esc(S.per.ate)}" aria-label="Até"><button class="btn pq" id="per-ok">Ver</button></span></div>` : ""}</div>`;
}
function ligarTopo() {
  $$("[data-per]").forEach((b) => b.addEventListener("click", () => {
    if (b.dataset.per === "personalizado") { $(".per-custom").hidden = false; $$("[data-per]").forEach((x) => x.setAttribute("aria-pressed", String(x === b))); return; }
    S.per = { nome: b.dataset.per, de: "", ate: "" }; salvarPer(); rota();
  }));
  $("#per-ok")?.addEventListener("click", () => { S.per = { nome: "personalizado", de: $("#per-de").value, ate: $("#per-ate").value }; salvarPer(); rota(); });
  $("#abrir-menu")?.addEventListener("click", () => document.body.classList.toggle("menu-aberto"));
}
function salvarPer() { try { localStorage.setItem("pulse_periodo", JSON.stringify(S.per)); } catch { /* sem armazenamento */ } }
const avisoConfig = () => (!S.eu.empresa.configurado ? `<div class="aviso"><span><b>Falta configurar.</b> Conecte o Trello e diga quais colunas contam como criação, revisão e publicação.</span><a class="btn pq" href="#/configuracoes">Configurar agora</a></div>` : "");

async function rota() {
  document.body.classList.remove("menu-aberto");
  clearInterval(S.timer); S.timer = null; $("#tip")?.classList.remove("on");
  const h = location.hash.replace(/^#\/?/, "");
  const nome = h.split(/[/?#]/)[0] || "visao";
  const view = VIEWS[nome] || VIEWS.visao;
  montarMenu(VIEWS[nome] ? nome : "visao");
  principal.innerHTML = '<div class="carregando">carregando…</div>';
  try { await view(h); } catch (e) { principal.innerHTML = `${S.eu ? topo("Ops", "", false) : ""}<div class="card"><p class="erro-form">${esc(e.message)}</p></div>`; }
  principal.focus({ preventScroll: true });
  animarAneis(principal);
}

// ---------------------------------------------------------------- visão geral
const VIEWS = {};
VIEWS.visao = async () => {
  const [d, v] = await Promise.all([api(`/api/painel?${qs()}`), api("/api/aovivo").catch(() => null)]);
  S.d = d; S.vivo = v;
  const t = d.time, c = t.contagem, a = t.anterior;
  const pub = c.publicado + c.publicado_terceiros, pubA = a.publicado + a.publicado_terceiros, rev = c.aprovado + c.devolvido;
  const k = (l, v2, sub, va, extra = "") => `<div class="kpi ${extra}"><span class="lbl">${l}</span><span class="num">${v2}</span><small>${sub}</small>${va === undefined ? "" : `<span class="var ${classe(va)}">${sinal(va)} vs período anterior</span>`}</div>`;
  const metaDia = d.periodo.uteis_ef ? (t.meta || 0) / d.periodo.uteis_ef : null;
  const f = d.fluxo, sd = d.saude;
  const corNota = sd.nota >= 80 ? EST.ok : sd.nota >= 60 ? EST.atencao : EST.problema;
  const curto = { ok: "Na meta", atencao: "Perto", problema: "Abaixo", parado: "Sem entregas" };
  principal.innerHTML = `${topo("Visão geral", `${esc(d.periodo.rotulo)} · ${n1(d.periodo.uteis_ef)} dias úteis · ${t.pessoas_ativas} pessoas com entregas`)}${avisoConfig()}
    <div class="kpis">
      ${k("Produção ponderada", n1(t.ponderada), t.meta ? `${pct(t.pct_meta)} da meta de ${n1(t.meta)}` : "sem meta definida", variacao(t.ponderada, t.ponderada_anterior), "destaque")}
      ${k("Criados", n0(c.criado), "entregues para revisão", variacao(c.criado, a.criado))}
      ${k("Publicados", n0(pub), c.publicado_terceiros ? `${n0(c.publicado_terceiros)} publicados por outra pessoa` : "todos por quem criou", variacao(pub, pubA))}
      ${k("Revisões", n0(rev), `${pct(f.revisoes.taxa_devolucao, 1)} devolvidas para ajuste`, variacao(rev, a.aprovado + a.devolvido))}
      ${k("Revalidações", n0(c.revalidado), "comentário + novo prazo", variacao(c.revalidado, a.revalidado))}
      ${k(`Venda em ${S.eu.vendaDias || 7} dias`, t.vendas.ligados ? pct(t.vendas.taxa, 0) : "—", t.vendas.ligados ? `${n0(t.vendas.vendeu)} de ${n0(t.vendas.ligados)} anúncios novos` : "conecte o Mercado Livre")}
    </div>
    <div class="grade g-vivo">
      <section class="card saude"><div>${ring(sd.nota, corNota, sd.rotulo)}</div>
        <div><h3>Saúde da equipe</h3><p class="flat" style="margin:0 0 10px;font-size:13px">Produção contra a meta (50%), cards dentro do prazo (30%) e aprovação na revisão (20%).</p>
          <div class="partes"><span>produção <b>${sd.partes.producao}</b></span><span>prazo <b>${sd.partes.prazo}</b></span><span>qualidade <b>${sd.partes.qualidade}</b></span></div>
          <div class="states">${["ok", "atencao", "problema", "parado"].map((x) => `<div class="st"><b>${sd.estados[x]}</b><span><i class="sw" style="background:${EST[x]}"></i>${curto[x]}</span></div>`).join("")}</div></div></section>
      <section class="card"><div class="cab"><h3>Produção de hoje, ao vivo</h3><small>contra ontem no mesmo horário · atualiza a cada minuto</small></div><div id="lv"></div></section>
    </div>
    <div class="grade g21" style="margin-top:16px">
      <section class="card"><div class="cab"><h3>Produção do time por dia</h3><small>ponderada pelos pesos de cada entrega</small></div>
        <div class="graf">${barrasEmpilhadas(d.serie, TIPOS, { meta: metaDia, pesos: d.pesos })}</div>
        <div class="legenda">${TIPOS.map((x) => `<span><i style="background:${COR[x]}"></i>${NOME[x]} ×${n1(d.pesos[x])}</span>`).join("")}</div></section>
      <section class="card"><div class="cab"><h3>Fluxo do quadro agora</h3><a href="#/fluxo" class="cap">ver fluxo →</a></div>
        <div class="grade" style="gap:12px">
          ${f.gargalo ? `<div><span class="lbl">Gargalo</span><div class="num" style="font-size:20px;font-family:var(--head);font-stretch:125%;text-transform:uppercase">${esc(f.gargalo.nome)}</div><small class="flat">cards ficam ${duracao(f.gargalo.tempo_mediano_h)} (mediana)</small></div>` : '<div class="flat">Sem gargalo claro no período.</div>'}
          <div class="grade g2" style="gap:10px">
            <div><span class="lbl">Em andamento</span><div class="num" style="font-size:22px">${n0(f.wip_total)}</div></div>
            <div><span class="lbl">Acima do prazo</span><div class="num ${f.acima_sla_total ? "down" : ""}" style="font-size:22px">${n0(f.acima_sla_total)}</div></div>
            <div><span class="lbl">Lead time</span><div class="num" style="font-size:22px">${duracao(f.lead_time.mediana_h)}</div><small class="flat">p85 ${duracao(f.lead_time.p85_h)}</small></div>
            <div><span class="lbl">Criação → publicação</span><div class="num" style="font-size:22px">${duracao(f.criacao_ate_publicar.mediana_h)}</div></div>
          </div></div></section>
    </div>
    <div class="grade g2" style="margin-top:16px">
      <section class="card"><div class="cab"><h3>Mapa da equipe</h3><small>cada hexágono é uma pessoa · clique para abrir</small></div>
        <div class="colmeia" id="colmeia"></div>
        <div class="legenda">${["ok", "atencao", "problema", "parado"].map((x) => `<span><i style="background:${EST[x]}"></i>${NOME_EST[x]} ${sd.estados[x]}</span>`).join("")}<span class="flat">perto = 75% a 99% da meta</span></div></section>
      <section class="card"><div class="cab"><h3>Últimas entregas de hoje</h3><small>clique para ver o rastro do card</small></div><div id="feed"></div></section>
    </div>
    <section class="card" style="margin-top:16px"><div class="cab"><h3>Pessoas</h3><small>clique para ver o detalhe · <a href="#/pessoas">ver todas as colunas</a></small></div>${tabelaPessoas(d, false)}</section>`;
  ligarTopo(); ligarTabela(d);
  renderColmeia();
  ligarDica($("#colmeia"), (id) => { const p = S.d.pessoas.find((x) => x.trello_id === id); if (!p) return "";
    return dica(p.nome, [["função", p.funcao || "—"], ["produção", n1(p.ponderada)], ["da meta", pct(p.pct_meta)], ["vs anterior", p.anterior ? sinal(variacao(p.ponderada, p.anterior)) : "—"]]); },
  (id, el) => abrirPessoa(id, el));
  if (v) renderVivo(v, new Set()); else $("#lv").innerHTML = '<div class="vazio">Sem dados de hoje.</div>';
  const fd = $("#feed");
  fd.addEventListener("click", (e) => { const o = e.target.closest("[data-card]"); if (o) abrirCard(o.dataset.card, o); });
  fd.addEventListener("keydown", (e) => { const o = e.target.closest("[data-card]"); if (o && e.key === "Enter") abrirCard(o.dataset.card, o); });
  S.timer = setInterval(async () => {
    if (document.hidden) return;
    try {
      const v2 = await api("/api/aovivo");
      const antes = new Set((S.vivo?.feed || []).map((e) => e.id));
      S.vivo = v2; renderVivo(v2, new Set(v2.feed.filter((e) => !antes.has(e.id)).map((e) => e.id)));
    } catch { /* tenta de novo no próximo minuto */ }
  }, 60000);
};

function renderColmeia() {
  const el = $("#colmeia"); if (!el || !S.d) return;
  const lista = S.d.pessoas.filter((p) => p.cadastrada || Object.values(p.contagem).some(Boolean))
    .sort((x, y) => ({ problema: 0, atencao: 1, ok: 2, parado: 3 }[x.estado] - { problema: 0, atencao: 1, ok: 2, parado: 3 }[y.estado]) || y.ponderada - x.ponderada);
  if (!lista.length) { el.innerHTML = '<div class="vazio">Ninguém com entregas no período.</div>'; return; }
  const cols = Math.min(lista.length, Math.max(3, Math.ceil(Math.sqrt(lista.length * 1.6))));
  const r = Math.min(46, ((el.clientWidth || 480) - 8) / ((cols + 0.5) * Math.sqrt(3)));
  el.innerHTML = colmeia(lista.map((p) => ({ id: p.trello_id, cor: EST[p.estado], texto: iniciais(p.nome), sub: p.pct_meta == null ? n1(p.ponderada) : `${p.pct_meta}%`, rotulo: `${p.nome}, ${NOME_EST[p.estado]}` })), r, cols);
}
let rz; addEventListener("resize", () => { clearTimeout(rz); rz = setTimeout(() => { renderColmeia(); if ($("#colmeia-cards")) renderCards(); }, 150); });

function renderVivo(v, novos) {
  const lv = $("#lv"); if (!lv) return;
  const ritmo = v.ontem_mesma_hora ? ((v.total / v.ontem_mesma_hora) - 1) * 100 : null;
  const tot = Object.values(v.contagem).reduce((a, b) => a + b, 0);
  lv.innerHTML = `<div class="vivo-top">
      <div><span class="lbl">Hoje até agora</span><div class="num grande">${n1(v.total)}</div><span class="var ${classe(ritmo)}">${ritmo == null ? "sem base de ontem" : `${sinal(ritmo)} vs ontem na mesma hora`}</span></div>
      <div><span class="lbl">Projeção do dia</span><div class="num">${n1(v.projecao)}</div><small class="flat">ontem fechou ${n1(v.ontem_total)}</small></div>
      <div><span class="lbl">Entregas</span><div class="num">${n0(tot)}</div><small class="flat">${v.pessoas_ativas} pessoas</small></div>
    </div><div class="vivo">${curvaAoVivo(v)}</div>`;
  $("#feed").innerHTML = v.feed.length ? `<div class="feed">${v.feed.slice(0, 6).map((e) => `<div class="${novos.has(e.id) ? "novo" : ""}" data-card="${esc(e.cid)}" role="button" tabindex="0" aria-label="Ver o rastro de ${esc(e.card)}"><span class="h">${hora(e.at)}</span><span class="t"><b>${esc(e.pessoa)}</b> ${VERBO[e.tipo]}<small>${esc(e.card)}${e.autor ? ` · criado por ${esc(e.autor)}` : ""}</small></span><span class="badge" style="background:${COR[e.tipo]}1a;color:${e.tipo === "publicado_terceiros" ? "#0369A1" : COR[e.tipo]}">${NOME[e.tipo]}</span></div>`).join("")}</div>`
    : '<div class="vazio">Nenhuma entrega ainda hoje.</div>';
}

function feed(lst) {
  if (!lst.length) return '<div class="vazio">Nenhuma entrega no período.</div>';
  return `<div class="feed">${lst.map((e) => `<div><span class="h">${quando(e.at)}</span><span class="t"><b>${esc(e.pessoa)}</b> ${VERBO[e.tipo]}<small>${esc(e.card)}${e.autor ? ` · criado por ${esc(e.autor)}` : ""}</small></span><span class="badge" style="background:${COR[e.tipo]}1a;color:${e.tipo === "publicado_terceiros" ? "#0369A1" : COR[e.tipo]}">${NOME[e.tipo]}</span></div>`).join("")}</div>`;
}

// ---------------------------------------------------------------- pessoas
let ordem = { campo: "ponderada", desc: true };
function tabelaPessoas(d, completa) {
  const linhas = [...d.pessoas].sort((x, y) => {
    const v = (p) => (ordem.campo === "nome" ? p.nome : ordem.campo === "pub" ? p.contagem.publicado + p.contagem.publicado_terceiros : ordem.campo === "rev" ? p.contagem.aprovado + p.contagem.devolvido :
      ordem.campo in p.contagem ? p.contagem[ordem.campo] : ordem.campo === "venda" ? p.venda?.taxa ?? -1 : p[ordem.campo] ?? -1);
    const a = v(x), b = v(y); return (a > b ? 1 : a < b ? -1 : 0) * (ordem.desc ? -1 : 1);
  });
  if (!linhas.length) return '<div class="vazio">Ninguém com entregas no período.</div>';
  const th = (campo, t, n = true) => `<th data-ord="${campo}" class="${n ? "n" : ""}${ordem.campo === campo ? " ativo" : ""}">${t}${ordem.campo === campo ? (ordem.desc ? " ↓" : " ↑") : ""}</th>`;
  return `<div class="tabela"><table><thead><tr>${th("nome", "Pessoa", false)}${th("ponderada", "Produção")}<th>Meta</th>${th("anterior", "Anterior")}${th("criado", "Criados")}${th("pub", "Publicados")}${th("rev", "Revisões")}${th("revalidado", "Revalidações")}
    ${completa ? `${th("media_dia", "Média/dia útil")}${th("criacao_mediana_h", "Tempo de criação")}${th("aprovacao_primeira", "Aprovado de 1ª")}${th("venda", "Venda 7 dias")}<th>Por dia</th>` : ""}</tr></thead><tbody>
    ${linhas.map((p) => {
      const va = variacao(p.ponderada, p.anterior);
      return `<tr class="clicavel" data-pessoa="${esc(p.trello_id)}" tabindex="0"><td><b>${esc(p.nome)}</b><span class="t-sub">${esc(p.funcao || (p.cadastrada ? "—" : "fora do cadastro"))}</span></td>
        <td class="n"><b>${n1(p.ponderada)}</b></td><td>${barraMeta(p.pct_meta)}</td><td class="n"><span class="${classe(va)}">${sinal(va)}</span></td>
        <td class="n">${n0(p.contagem.criado)}</td><td class="n">${n0(p.contagem.publicado + p.contagem.publicado_terceiros)}${p.contagem.publicado_terceiros ? `<span class="t-sub">${n0(p.contagem.publicado_terceiros)} de outros</span>` : ""}</td>
        <td class="n">${n0(p.contagem.aprovado + p.contagem.devolvido)}${p.contagem.devolvido ? `<span class="t-sub">${n0(p.contagem.devolvido)} devolvidas</span>` : ""}</td><td class="n">${n0(p.contagem.revalidado)}</td>
        ${completa ? `<td class="n">${n1(p.media_dia)}</td><td class="n">${duracao(p.criacao_mediana_h)}</td><td class="n">${p.aprovacao_primeira == null ? "—" : pct(p.aprovacao_primeira)}${p.aprovacao_n ? `<span class="t-sub">${p.aprovacao_n} cards</span>` : ""}</td>
          <td class="n">${p.venda?.ligados ? `${pct(p.venda.taxa)}<span class="t-sub">${p.venda.vendeu} de ${p.venda.ligados}</span>` : "—"}</td><td style="width:140px"><div class="sp">${spark(p.serie, { h: 26, w: 140 })}</div></td>` : ""}</tr>`;
    }).join("")}</tbody></table></div>`;
}
function ligarTabela(d, completa = false) {
  $$("th[data-ord]").forEach((th) => th.addEventListener("click", () => {
    ordem = { campo: th.dataset.ord, desc: ordem.campo === th.dataset.ord ? !ordem.desc : th.dataset.ord !== "nome" };
    th.closest("section").querySelector(".tabela").outerHTML = tabelaPessoas(d, completa); ligarTabela(d, completa);
  }));
  $$("tr[data-pessoa]").forEach((tr) => {
    const abrir = () => abrirPessoa(tr.dataset.pessoa, tr);
    tr.addEventListener("click", abrir);
    tr.addEventListener("keydown", (e) => { if (e.key === "Enter") abrir(); });
  });
}
VIEWS.pessoas = async () => {
  const d = await api(`/api/painel?${qs()}`);
  principal.innerHTML = `${topo("Pessoas", `${esc(d.periodo.rotulo)} · produção ponderada = soma das entregas × peso de cada uma (Configurações)`)}${avisoConfig()}
    <section class="card">${tabelaPessoas(d, true)}</section>
    <p class="flat" style="font-size:12.5px;margin-top:12px">Meta: produção ponderada por dia útil × dias úteis do período. Tempo de criação: primeira ação da pessoa no card até entregá-lo para revisão.
    Aprovado de 1ª: cards criados pela pessoa que passaram na primeira revisão.</p>
    <section class="card" style="margin-top:16px"><div class="cab"><h3>Quando a equipe trabalha</h3><small>ações no quadro por dia e hora</small></div>${mapaCalor(d.atividade)}</section>`;
  ligarTopo(); ligarTabela(d, true);
};

function abrirGaveta(rotulo, origem) {
  const orig = S.gaveta ? S.gaveta.origem : origem;
  fecharGaveta(false);
  const fundo = document.createElement("div"); fundo.className = "fundo";
  const g = document.createElement("aside"); g.className = "gaveta"; g.setAttribute("role", "dialog"); g.setAttribute("aria-modal", "true"); g.tabIndex = -1;
  g.innerHTML = `<div class="g-topo"><div><span class="eyebrow">${rotulo}</span><h2 id="g-titulo">…</h2></div><button class="fechar" aria-label="Fechar">✕</button></div><div class="g-corpo"><div class="carregando">carregando…</div></div>`;
  document.body.append(fundo, g); document.body.classList.add("travado");
  S.gaveta = { g, fundo, origem: orig };
  fundo.addEventListener("click", () => fecharGaveta()); $(".fechar", g).addEventListener("click", () => fecharGaveta()); g.focus();
  g.addEventListener("click", (e) => { const c = e.target.closest("tr[data-card]"); if (c && !e.target.closest("a")) abrirCard(c.dataset.card); });
  return g;
}

async function abrirPessoa(tid, origem) {
  const g = abrirGaveta("Pessoa", origem);
  try {
    const d = await api(`/api/pessoa/${encodeURIComponent(tid)}?${qs()}`);
    const p = d.pessoa;
    $("#g-titulo", g).innerHTML = ponto(p.nome);
    const dias = d.serieDias.map((dia, i) => ({ dia, util: true, ponderada: p.serie[i] }));
    const maxT = Math.max(1, ...TIPOS.map((x) => p.contagem[x]));
    const maxH = Math.max(1, ...d.horas);
    $(".g-corpo", g).innerHTML = `
      <div class="flat" style="margin-top:-6px">${esc(p.funcao || "Sem função definida")} · ${esc(d.dias.uteis)} dias úteis no período</div>
      <div class="kpis" style="grid-template-columns:repeat(3,minmax(0,1fr));margin:0">
        <div class="kpi destaque"><span class="lbl">Produção ponderada</span><span class="num">${n1(p.ponderada)}</span><small>${p.pct_meta == null ? "sem meta" : `${pct(p.pct_meta)} da meta de ${n1(p.meta_periodo)}`}</small></div>
        <div class="kpi"><span class="lbl">Média por dia útil</span><span class="num">${n1(p.media_dia)}</span><small>meta ${n1(p.meta_dia)}/dia</small></div>
        <div class="kpi"><span class="lbl">Vs período anterior</span><span class="num ${classe(variacao(p.ponderada, p.anterior))}">${sinal(variacao(p.ponderada, p.anterior))}</span><small>antes ${n1(p.anterior)}</small></div>
        <div class="kpi"><span class="lbl">Tempo de criação</span><span class="num">${duracao(p.criacao_mediana_h)}</span><small>mediana por card</small></div>
        <div class="kpi"><span class="lbl">Aprovado de 1ª</span><span class="num">${p.aprovacao_primeira == null ? "—" : pct(p.aprovacao_primeira)}</span><small>${p.aprovacao_n} cards revisados</small></div>
        <div class="kpi"><span class="lbl">Venda em 7 dias</span><span class="num">${p.venda?.ligados ? pct(p.venda.taxa) : "—"}</span><small>${p.venda?.ligados ? `${p.venda.vendeu} de ${p.venda.ligados} anúncios` : "sem anúncios ligados"}</small></div>
      </div>
      <section><h3>Produção por dia</h3><div class="graf">${barrasEmpilhadas(dias.map((x) => ({ dia: x.dia, util: true, criado: x.ponderada })), ["criado"], { meta: p.meta_dia })}</div></section>
      <div class="grade g2">
        <section><h3>Entregas por tipo</h3>${TIPOS.map((x) => `<div style="display:grid;grid-template-columns:150px minmax(0,1fr) 44px;gap:8px;align-items:center;font-size:13px;margin:6px 0"><span>${NOME[x]}</span><span class="barra" style="margin:0"><i style="width:${(p.contagem[x] / maxT) * 100}%;background:${COR[x]}"></i></span><b class="mono" style="text-align:right">${n0(p.contagem[x])}</b></div>`).join("")}</section>
        <section><h3>Horário das ações</h3><div style="display:flex;align-items:flex-end;gap:2px;height:110px">${d.horas.map((v, h) => `<i title="${h}h: ${v} ações" style="flex:1;height:${Math.max(2, (v / maxH) * 100)}%;background:${v ? "#0284C7" : "#E2E8F0"};border-radius:2px 2px 0 0"></i>`).join("")}</div>
          <div class="legenda" style="justify-content:space-between"><span>0h</span><span>6h</span><span>12h</span><span>18h</span><span>23h</span></div></section>
      </div>
      <section><h3>Entregas no período</h3><p class="flat" style="margin:-6px 0 10px;font-size:12.5px">Clique numa entrega para ver o rastro do card no quadro.</p>${d.entregas.length ? `<div class="tabela"><table><thead><tr><th>Quando</th><th>Entrega</th><th>Card</th></tr></thead><tbody>${d.entregas.slice(0, 60).map((e) => `<tr class="clicavel" data-card="${esc(e.cid || "")}" title="Ver o rastro do card"><td>${quando(e.at)}</td><td><span class="badge" style="background:${COR[e.tipo]}1a;color:${e.tipo === "publicado_terceiros" ? "#0369A1" : COR[e.tipo]}">${NOME[e.tipo]}</span></td><td class="quebra">${e.short && !S.eu.empresa.demo ? `<a href="https://trello.com/c/${esc(e.short)}" target="_blank" rel="noopener">${esc(e.card)}</a>` : esc(e.card)}${e.autor ? `<span class="t-sub">criado por ${esc(e.autor)}</span>` : ""}</td></tr>`).join("")}</tbody></table></div>` : '<div class="vazio">Nenhuma entrega no período.</div>'}</section>`;
  } catch (e) { $(".g-corpo", g).innerHTML = `<p class="erro-form">${esc(e.message)}</p>`; }
}
function fecharGaveta(devolverFoco = true) {
  if (!S.gaveta) return;
  S.gaveta.g.remove(); S.gaveta.fundo.remove(); document.body.classList.remove("travado");
  if (devolverFoco) S.gaveta.origem?.focus?.();
  S.gaveta = null;
}

// Rastro do card: cada passagem pelas colunas, com o tempo em cada uma contra o prazo.
async function abrirCard(cid, origem) {
  if (!cid) return;
  const g = abrirGaveta("Rastro do card", origem);
  try {
    const d = await api(`/api/card/${encodeURIComponent(cid)}`);
    if (S.gaveta?.g !== g) return;
    const r = d.resumo, atual = d.estadias.find((e) => e.aberta);
    $("#g-titulo", g).innerHTML = ponto(d.card.nome);
    const texto = (e) => e.tipo === "moveu" ? `moveu de ${esc(e.de || "—")} para <b>${esc(e.para)}</b>` : e.tipo === "criou" ? `criou o card em <b>${esc(e.para || "—")}</b>` : e.tipo === "prazo" ? (e.prazo ? `pôs prazo para <b>${dataHora(e.prazo)}</b>` : "tirou o prazo") : "comentou";
    $(".g-corpo", g).innerHTML = `
      <div><div class="flat" style="margin-top:-6px">${d.card.aberto ? `Agora em ${esc(d.card.coluna || "—")}` : "Fora do quadro (arquivado ou concluído)"} · ${r.acoes} ações · começou em ${r.inicio ? dataHora(r.inicio) : "—"}</div>
        <div style="margin-top:8px">${d.card.aberto ? '<span class="badge green">aberto</span>' : '<span class="badge">fechado</span>'}${atual?.acima ? ` <span class="badge red">fora do prazo há ${duracao(atual.h - atual.sla_h)}</span>` : ""}${r.devolucoes ? ` <span class="badge orange">devolvido ${r.devolucoes}×</span>` : ""}${r.publicado_em ? ' <span class="badge blue">publicado</span>' : ""}</div></div>
      <div class="kpis" style="grid-template-columns:repeat(4,minmax(0,1fr));margin:0">
        <div class="kpi destaque"><span class="lbl">Lead time</span><span class="num">${duracao(r.lead_h)}</span><small>${r.publicado_em ? "do 1º registro à publicação" : "ainda não publicado"}</small></div>
        <div class="kpi"><span class="lbl">Na coluna atual</span><span class="num ${atual?.acima ? "down" : ""}">${atual ? duracao(atual.h) : "—"}</span><small>${atual ? `${esc(atual.coluna)}${atual.sla_h ? ` · prazo ${duracao(atual.sla_h)}` : ""}` : "card fechado"}</small></div>
        <div class="kpi"><span class="lbl">Criado por</span><span class="num" style="font-size:16px">${esc(r.criador || "—")}</span><small>${r.criado_em ? dataHora(r.criado_em) : "sem entrega de criação"}</small></div>
        <div class="kpi"><span class="lbl">Publicado por</span><span class="num" style="font-size:16px">${esc(r.publicador || "—")}</span><small>${r.publicado_em ? dataHora(r.publicado_em) : "—"}</small></div>
      </div>
      <section><h3>Caminho no quadro</h3><p class="flat" style="margin:-6px 0 10px;font-size:12.5px">Cada barra é o tempo numa coluna, na escala da vida do card; o traço escuro é o prazo da coluna. Vermelho = passou do prazo.</p>
        ${cascata(d.estadias, new Date().toISOString())}</section>
      <div class="grade g2">
        <section><h3>Eventos</h3><div class="evs">${d.eventos.slice(0, 40).map((e) => `<div><span>${ddmm(e.at.slice(0, 10))} ${hora(e.at)}</span><p><b>${esc(e.pessoa)}</b> ${texto(e)}</p></div>`).join("") || '<div class="vazio">Sem eventos.</div>'}</div></section>
        <section><h3>Entregas que o card gerou</h3>${d.entregas.length ? `<div class="feed">${d.entregas.map((e) => `<div><span class="h">${ddmm(e.at.slice(0, 10))}</span><span class="t"><b>${esc(e.pessoa)}</b> ${VERBO[e.tipo]}<small>${dataHora(e.at)}</small></span><span class="badge" style="background:${COR[e.tipo]}1a;color:${e.tipo === "publicado_terceiros" ? "#0369A1" : COR[e.tipo]}">${NOME[e.tipo]}</span></div>`).join("")}</div>` : '<div class="vazio">Nenhuma entrega contada para este card.</div>'}
          ${d.card.short && !S.eu.empresa.demo ? `<p style="margin-top:14px"><a class="btn pq linha" href="https://trello.com/c/${esc(d.card.short)}" target="_blank" rel="noopener">Abrir no Trello ↗</a></p>` : ""}</section>
      </div>`;
  } catch (e) { if (S.gaveta?.g === g) $(".g-corpo", g).innerHTML = `<p class="erro-form">${esc(e.message)}</p>`; }
}
document.addEventListener("keydown", (e) => { if (e.key === "Escape") fecharGaveta(); });
addEventListener("scroll", () => $("#tip")?.classList.remove("on"), { passive: true });

// ---------------------------------------------------------------- fluxo
VIEWS.fluxo = async () => {
  const d = await api(`/api/painel?${qs()}`);
  const f = d.fluxo;
  const terminal = (t) => t === "publicado" || t === "concluido";
  const k = (l, v, sub, cls = "") => `<div class="kpi"><span class="lbl">${l}</span><span class="num ${cls}">${v}</span><small>${sub}</small></div>`;
  principal.innerHTML = `${topo("Fluxo do quadro", `Tempos medidos em ${esc(d.periodo.rotulo.toLowerCase())}; cards em andamento e prazos são de agora`)}${avisoConfig()}
    <div class="kpis">
      ${k("Em andamento", n0(f.wip_total), "cards fora de publicado/concluído")}
      ${k("Acima do prazo", n0(f.acima_sla_total), "passaram do prazo da coluna", f.acima_sla_total ? "down" : "")}
      ${k("Lead time", duracao(f.lead_time.mediana_h), `do 1º registro à publicação · p85 ${duracao(f.lead_time.p85_h)}`)}
      ${k("Criação → publicação", duracao(f.criacao_ate_publicar.mediana_h), `p85 ${duracao(f.criacao_ate_publicar.p85_h)}`)}
      ${k("Devolvidas na revisão", pct(f.revisoes.taxa_devolucao, 1), `${n0(f.revisoes.devolvidas)} de ${n0(f.revisoes.total)} revisões`)}
      ${k("Gargalo", f.gargalo ? esc(f.gargalo.nome) : "—", f.gargalo ? `mediana de ${duracao(f.gargalo.tempo_mediano_h)} na coluna` : "sem dados suficientes")}
    </div>
    <section class="card"><div class="cab"><h3>Colunas do quadro</h3><small>da esquerda para a direita, como no Trello</small></div>
      <div class="colunas-fluxo">${f.colunas.map((c) => `<div class="colf${f.gargalo?.id === c.id ? " gargalo" : ""}"><span class="lbl">${esc(d.colunas[c.id] ? { fila: "Fila", producao: "Produção", revisao: "Revisão", publicado: "Publicado", revalidacao: "Revalidação", concluido: "Concluído" }[c.tipo] || "" : "")}</span>
        <h4>${esc(c.nome)}</h4>${terminal(c.tipo) ? `<div class="kv"><span>cards</span><b>${n0(c.wip)}</b></div>` : `<div class="wip">${n0(c.wip)}</div>
        <div class="kv"><span>acima do prazo</span><b class="${c.acima_sla ? "down" : ""}">${c.sla_h ? n0(c.acima_sla) : "sem prazo"}</b></div>
        <div class="kv"><span>idade média</span><b>${duracao(c.idade_media_h)}</b></div>
        <div class="kv"><span>tempo mediano</span><b>${duracao(c.tempo_mediano_h)}</b></div>
        <div class="kv"><span>p85</span><b>${duracao(c.tempo_p85_h)}</b></div>
        <div class="kv"><span>prazo</span><b>${c.sla_h ? duracao(c.sla_h) : "—"}</b></div>`}</div>`).join("")}</div></section>
    <section class="card" style="margin-top:16px"><div class="cab"><h3>Cards em andamento</h3><small>cada hexágono é um card · passe o mouse para ver o tempo · clique para ver o rastro</small></div>
      <div class="colmeia-grupos" id="colmeia-cards"></div>
      <div class="legenda">${Object.keys(NOME_STATUS).map((x) => `<span><i style="background:${COR_STATUS[x]}"></i>${NOME_STATUS[x]} ${f.cards.filter((c) => c.status === x).length}</span>`).join("")}</div></section>
    <div class="grade g2" style="margin-top:16px">
      <section class="card"><div class="cab"><h3>Vazão semanal</h3><small>últimas 8 semanas</small></div><div class="graf">${barrasDuplas(f.vazao, "criados", "publicados", ["Criados", "Publicados"], ["#0F172A", "#0284C7"])}</div>
        <div class="legenda"><span><i style="background:#0F172A"></i>Criados</span><span><i style="background:#0284C7"></i>Publicados</span></div></section>
      <section class="card"><div class="cab"><h3>Tempo em cada coluna</h3><small>passagens concluídas no período</small></div>
        <div class="tabela"><table><thead><tr><th>Coluna</th><th class="n">Passagens</th><th class="n">Mediana</th><th class="n">p85</th><th class="n">Prazo</th></tr></thead><tbody>
        ${f.colunas.filter((c) => !terminal(c.tipo) && c.passagens).map((c) => `<tr><td>${esc(c.nome)}${f.gargalo?.id === c.id ? ' <span class="badge red">gargalo</span>' : ""}</td><td class="n">${n0(c.passagens)}</td><td class="n">${duracao(c.tempo_mediano_h)}</td><td class="n">${duracao(c.tempo_p85_h)}</td><td class="n">${c.sla_h ? duracao(c.sla_h) : "—"}</td></tr>`).join("") || '<tr><td colspan="5" class="vazio">Sem passagens no período.</td></tr>'}
        </tbody></table></div></section>
    </div>
    <section class="card" style="margin-top:16px"><div class="cab"><h3>Cards parados</h3><small>acima do prazo da coluna ou sem movimento há mais de 7 dias · clique para ver o rastro</small></div>
      ${f.parados.length ? `<div class="tabela"><table><thead><tr><th>Card</th><th>Coluna</th><th class="n">Na coluna há</th><th class="n">Prazo</th><th class="n">Passou</th><th>Motivo</th></tr></thead><tbody>
      ${f.parados.map((c) => `<tr class="clicavel" data-card="${esc(c.id)}"><td class="quebra">${esc(c.nome)}</td><td>${esc(c.coluna)}</td><td class="n">${duracao(c.idade_h)}</td><td class="n">${c.sla_h ? duracao(c.sla_h) : "—"}</td>
        <td class="n ${c.motivo === "sla" ? "down" : ""}">${c.motivo === "sla" ? duracao(c.excesso_h) : "—"}</td><td>${c.motivo === "sla" ? '<span class="badge red">acima do prazo</span>' : `<span class="badge orange">sem movimento há ${duracao(c.parado_h)}</span>`}</td></tr>`).join("")}</tbody></table></div>` : '<div class="vazio">Nenhum card parado. 👍</div>'}</section>`;
  ligarTopo();
  S.d = d; renderCards();
  ligarDica($("#colmeia-cards"), (id) => { const c = S.d.fluxo.cards.find((x) => x.id === id); if (!c) return "";
    return dica(c.nome, [["coluna", c.coluna], ["na coluna há", duracao(c.idade_h)], ["prazo", c.sla_h ? duracao(c.sla_h) : "sem prazo"], ["situação", NOME_STATUS[c.status]]]); }, (id, el) => abrirCard(id, el));
  $$("tr[data-card]").forEach((tr) => tr.addEventListener("click", () => abrirCard(tr.dataset.card, tr)));
};
const NOME_STATUS = { atrasado: "Fora do prazo", perto: "Perto do prazo", ok: "No prazo", parado: "Sem movimento há 7+ dias", sem_prazo: "Coluna sem prazo" };
const COR_STATUS = { atrasado: EST.problema, perto: EST.atencao, ok: EST.ok, parado: "#475569", sem_prazo: EST.parado };
function renderCards() {
  const el = $("#colmeia-cards"); if (!el) return;
  const f = S.d.fluxo, ordemS = { atrasado: 0, perto: 1, parado: 2, ok: 3, sem_prazo: 4 };
  const m = new Map();
  for (const c of [...f.cards].sort((a, b) => ordemS[a.status] - ordemS[b.status] || b.idade_h - a.idade_h)) { if (!m.has(c.coluna)) m.set(c.coluna, []); m.get(c.coluna).push(c); }
  const pos = new Map(f.colunas.map((c, i) => [c.nome, i]));
  const r = innerWidth < 600 ? 11 : 14;
  el.innerHTML = m.size ? [...m.entries()].sort((a, b) => pos.get(a[0]) - pos.get(b[0])).map(([nome, cs]) => `<div class="grupo"><span class="lbl">${esc(nome)} · ${cs.length}</span>${colmeia(cs.map((c) => ({ id: c.id, cor: COR_STATUS[c.status], rotulo: `${c.nome}, ${NOME_STATUS[c.status]}` })), r, Math.min(cs.length, 10))}</div>`).join("")
    : '<div class="vazio">Nenhum card em andamento.</div>';
}


// ---------------------------------------------------------------- vendas
VIEWS.vendas = async () => {
  const d = await api(`/api/vendas?${qs()}`);
  if (!d.ml?.ativo) {
    principal.innerHTML = `${topo("Vendas pós-publicação", "Quanto dos anúncios novos vende logo depois de publicado", false)}
      <section class="card" style="max-width:720px"><h3>Conecte o Mercado Livre</h3><p>O ${esc(S.eu.produto.nome)} liga cada card publicado ao anúncio novo da sua conta (pelo título e pela data) e mostra quantos venderam nos primeiros ${d.venda_dias} dias, por pessoa que criou.</p>
      ${admin() ? '<a class="btn" href="#/configuracoes">Conectar em Configurações</a>' : '<p class="flat">Peça a um administrador da sua empresa para conectar.</p>'}</section>`;
    ligarTopo(); return;
  }
  const t = d.time;
  const st = { vendeu: ["green", "vendeu"], aguardando: ["blue", "dentro do prazo"], nao_vendeu: ["red", "não vendeu"], sem_anuncio: ["", "anúncio não achado"] };
  const aguardando = d.linhas.filter((l) => l.status === "aguardando").length;
  principal.innerHTML = `${topo("Vendas pós-publicação", `${esc(d.periodo.rotulo)} · anúncios novos publicados no período · conta ${esc(d.ml.apelido || "")}`)}
    <div class="kpis" style="grid-template-columns:repeat(4,minmax(0,1fr))">
      <div class="kpi destaque"><span class="lbl">Venderam em ${d.venda_dias} dias</span><span class="num">${t.ligados ? pct(t.taxa) : "—"}</span><small>${n0(t.vendeu)} de ${n0(t.ligados)} anúncios ligados</small></div>
      <div class="kpi"><span class="lbl">Anúncios novos</span><span class="num">${n0(t.publicados)}</span><small>publicados no período</small></div>
      <div class="kpi"><span class="lbl">Ligados ao ML</span><span class="num">${n0(t.ligados)}</span><small>${t.publicados ? pct((t.ligados / t.publicados) * 100) : "—"} dos publicados</small></div>
      <div class="kpi"><span class="lbl">Ainda no prazo</span><span class="num">${n0(aguardando)}</span><small>publicados há menos de ${d.venda_dias} dias</small></div>
    </div>
    <div class="grade g12">
      <section class="card"><div class="cab"><h3>Por pessoa que criou</h3></div>${d.pessoas.length ? d.pessoas.sort((a, b) => (b.taxa ?? -1) - (a.taxa ?? -1)).map((p) => `<div style="margin:10px 0"><div style="display:flex;justify-content:space-between;font-size:13.5px"><b>${esc(p.nome)}</b><span class="mono">${p.ligados ? pct(p.taxa) : "—"} <small class="flat">${p.vendeu}/${p.ligados}</small></span></div><div class="barra"><i class="${p.taxa >= 45 ? "ok" : p.taxa >= 30 ? "" : "baixo"}" style="width:${p.taxa || 0}%"></i></div></div>`).join("") : '<div class="vazio">Sem anúncios no período.</div>'}</section>
      <section class="card"><div class="cab"><h3>Anúncios</h3><small>mais recentes primeiro · clique para ver o rastro do card</small></div>
        ${d.linhas.length ? `<div class="tabela" style="max-height:560px"><table><thead><tr><th>Card</th><th>Criou</th><th>Publicado</th><th class="n">1ª venda em</th><th>Situação</th></tr></thead><tbody>${d.linhas.slice(0, 200).map((l) => `<tr class="clicavel" data-card="${esc(l.cid || "")}"><td class="quebra">${esc(l.card)}${l.item_id ? `<span class="t-sub">${esc(l.item_id)}</span>` : ""}</td><td>${esc(l.pessoa)}</td><td>${quando(l.publicado_em)}</td><td class="n">${l.horas_ate_venda == null ? "—" : duracao(l.horas_ate_venda)}</td><td><span class="badge ${st[l.status][0]}">${st[l.status][1]}</span></td></tr>`).join("")}</tbody></table></div>` : '<div class="vazio">Sem anúncios no período.</div>'}</section>
    </div>`;
  ligarTopo();
  $$("tr[data-card]").forEach((tr) => tr.addEventListener("click", () => abrirCard(tr.dataset.card, tr)));
};

// ---------------------------------------------------------------- painel de TV
VIEWS.tv = async () => {
  const c = await api("/api/config");
  const link = `${location.origin}/tv?k=${encodeURIComponent(c.tv)}`;
  principal.innerHTML = `${topo("Painel de TV", "Para o monitor do escritório: produção do dia, prazos e entregas, atualizando sozinho", false)}
    <section class="card" style="max-width:820px"><h3>Link do painel</h3>
      <p>Abra este link no navegador da TV. Ele não precisa de login e mostra só números da equipe (sem configurações). Quem tiver o link consegue ver o painel: se ele vazar, gere um novo.</p>
      <div class="cop"><input type="text" readonly value="${esc(link)}" id="tv-link" aria-label="Link do painel de TV"><button class="btn pq" id="tv-copiar">Copiar</button><a class="btn pq linha" href="${esc(link)}" target="_blank" rel="noopener">Abrir</a></div>
      ${admin() ? '<p style="margin-top:16px"><button class="btn perigo pq" id="tv-novo">Gerar link novo (o antigo para de funcionar)</button></p>' : ""}
      <p class="flat" style="font-size:12.5px">Dica: em TV fixa, use o modo tela cheia do navegador (F11). O painel atualiza a cada minuto.</p></section>`;
  $("#tv-copiar").addEventListener("click", async () => { try { await navigator.clipboard.writeText(link); toast("Link copiado."); } catch { $("#tv-link").select(); } });
  $("#tv-novo")?.addEventListener("click", async () => { if (!confirm("Gerar um link novo? Telas abertas com o link antigo param de atualizar.")) return; await api("/api/tv/novo-link", { metodo: "POST", dados: {} }); toast("Link novo gerado."); rota(); });
};

// ---------------------------------------------------------------- configurações
VIEWS.configuracoes = async (h) => {
  // Volta da autorização do Trello: #/configuracoes/trello-retorno#token=...
  const tok = location.hash.match(/token=([A-Za-z0-9]+)/);
  if (tok) {
    history.replaceState(null, "", "/app#/configuracoes");
    try { await api("/api/trello/token", { metodo: "POST", dados: { token: tok[1] } }); toast("Trello conectado. Agora escolha o quadro."); S.eu = await api("/api/eu"); }
    catch (e) { toast(e.message); }
  }
  const msgML = /ml=ok/.test(h) ? "Mercado Livre conectado." : /ml=erro/.test(h) ? decodeURIComponent((h.match(/msg=([^&]+)/) || [])[1] || "Não foi possível conectar o Mercado Livre.") : null;
  if (msgML) { toast(msgML); history.replaceState(null, "", "/app#/configuracoes"); }

  const c = await api("/api/config");
  const cfg = c.config, est = c.estado, so = !admin();
  const dis = so ? " disabled" : "";
  const passos = [
    ["Conectar o Trello", est.trello.conectado], ["Escolher o quadro", Boolean(cfg.quadro)],
    ["Dizer o que cada coluna significa", Boolean(cfg.regras?.criado)], ["Revisar pessoas e metas", c.pessoas.length > 0 && Boolean(cfg.regras?.criado)],
  ];
  const atual = passos.findIndex((p) => !p[1]);
  const listaCols = Object.entries(cfg.colunas || {}).sort((a, b) => a[1].pos - b[1].pos);
  const opcoes = (sel, vazio = "— nenhuma —") => `<option value="">${vazio}</option>${listaCols.map(([id, col]) => `<option value="${esc(id)}"${id === sel ? " selected" : ""}>${esc(col.nome)}</option>`).join("")}`;

  principal.innerHTML = `${topo("Configurações", `${esc(c.empresa.nome)}${so ? " · somente leitura" : ""}`, false)}
    ${S.eu.empresa.demo ? "" : `<div class="passos">${passos.map(([t, ok], i) => `<div class="passo${ok ? " feito" : i === atual ? " atual" : ""}"><b>${ok ? "✓" : i + 1}</b>${t}</div>`).join("")}</div>`}

    <section class="card secao" id="sec-trello"><div class="cab"><h3>Trello</h3>${est.trello.conectado ? `<span class="badge green">conectado · ${esc(est.trello.conta)}</span>` : '<span class="badge orange">não conectado</span>'}</div>
      ${!est.trello.conectado ? `<p>Autorize o ${esc(S.eu.produto.nome)} a <b>ler</b> os seus quadros (só leitura: nada é alterado no Trello).</p>
        <div class="linha-form"><button class="btn" id="tr-conectar"${dis}>Conectar com o Trello</button></div>
        <details><summary class="flat" style="cursor:pointer;font-size:13px">Prefere colar um token?</summary><div class="linha-form" style="margin-top:10px"><label class="campo"><span>Token do Trello</span><input type="text" id="tr-token" autocomplete="off"${dis}></label><button class="btn linha" id="tr-token-ok"${dis}>Conectar</button></div></details>` : `
        <div class="linha-form"><label class="campo"><span>Quadro</span><select id="tr-quadro"${dis}>${cfg.quadro ? `<option value="${esc(cfg.quadro.id)}">${esc(cfg.quadro.nome)}</option>` : '<option value="">Carregando quadros…</option>'}</select></label>
          <button class="btn" id="tr-quadro-ok"${dis}>${cfg.quadro ? "Trocar quadro" : "Usar este quadro"}</button></div>
        ${cfg.quadro ? `<div class="flat" style="font-size:13px">Última sincronização: ${est.sync?.ultimo_ok ? quando(est.sync.ultimo_ok) : "ainda não terminou"} · ${n0(est.sync?.acoes)} ações guardadas${est.sync?.erro ? ` · <span class="down">${esc(est.sync.erro)}</span>` : ""}. Atualiza sozinho a cada 5 minutos.</div>
          <div class="linha-form"><button class="btn linha pq" id="tr-sync"${dis}>Sincronizar agora</button><button class="btn perigo pq" id="tr-sair"${dis}>Desconectar o Trello</button></div>` : ""}`}
    </section>

    ${cfg.quadro ? `<section class="card secao"><div class="cab"><h3>Colunas e regras</h3><small>diga o que significa um card chegar em cada coluna</small></div>
      <div class="tabela cfg-tab"><table><thead><tr><th>Coluna no Trello</th><th>Tipo</th><th class="n">Prazo na coluna (horas)</th></tr></thead><tbody>
      ${listaCols.map(([id, col]) => `<tr><td>${esc(col.nome)}</td><td><select data-col-tipo="${esc(id)}"${dis}>${Object.entries(c.tipos).map(([k, t]) => `<option value="${k}"${k === col.tipo ? " selected" : ""}>${t}</option>`).join("")}</select></td>
        <td class="n"><input type="number" class="curto" min="1" step="1" data-col-sla="${esc(id)}" value="${col.sla_h ?? ""}" placeholder="—"${dis}></td></tr>`).join("")}</tbody></table></div>
      <div class="grade g3">
        <label class="campo"><span>Conta como CRIADO quando chega em</span><select id="rg-criado"${dis}>${opcoes(cfg.regras.criado)}</select><small>Quem levou o card até lá é quem criou.</small></label>
        <label class="campo"><span>Conta como PUBLICADO quando chega em</span><select id="rg-publicado"${dis}>${opcoes(cfg.regras.publicado)}</select><small>Publicar card de outra pessoa conta separado.</small></label>
        <label class="campo"><span>Coluna de REVISÃO</span><select id="rg-revisao"${dis}>${opcoes(cfg.regras.revisao, "— sem revisão —")}</select><small>Tirar para a direita = aprovado; para a esquerda = devolvido.</small></label>
      </div>
      <label class="check"><input type="checkbox" id="rg-reval"${cfg.regras.revalidacao ? " checked" : ""}${dis}> Contar <b>revalidação</b> quando a mesma pessoa comenta e põe um prazo futuro no card, no mesmo dia</label>
      <div><button class="btn" id="salvar-regras"${dis}>Salvar colunas e regras</button></div></section>

    <section class="card secao"><div class="cab"><h3>Produção ponderada e metas</h3><small>quanto vale cada entrega na produção (1 = uma unidade)</small></div>
      <div class="grade g3">${Object.entries(c.entregas).map(([k, e]) => `<label class="campo"><span>${esc(e.rotulo)}</span><input type="number" min="0" max="10" step="0.1" data-peso="${k}" value="${cfg.pesos[k] ?? 0}"${dis}><small>${esc(e.ajuda)}</small></label>`).join("")}</div>
      <div class="grade g3"><label class="campo"><span>Meta padrão por dia útil</span><input type="number" min="0" step="0.5" id="meta-dia" value="${cfg.meta_dia}"${dis}><small>Em produção ponderada. Cada pessoa pode ter a sua (abaixo).</small></label>
        <label class="campo"><span>Janela de venda (dias)</span><input type="number" min="1" max="30" id="venda-dias" value="${cfg.venda_dias}"${dis}><small>Para "vendeu em N dias" no Mercado Livre.</small></label></div>
      <div><button class="btn" id="salvar-pesos"${dis}>Salvar pesos e metas</button></div></section>

    <section class="card secao"><div class="cab"><h3>Pessoas</h3><small>membros do quadro; inativos somem dos números</small></div>
      ${c.pessoas.length ? `<div class="tabela"><table><thead><tr><th>Nome</th><th>Função / equipe</th><th class="n">Meta por dia útil</th><th>Ativo</th></tr></thead><tbody>
      ${c.pessoas.map((p) => `<tr data-pid="${esc(p.id)}"><td><input type="text" data-p="nome" value="${esc(p.nome)}"${dis}></td><td><input type="text" data-p="funcao" value="${esc(p.funcao || "")}" placeholder="ex.: Criação"${dis}></td>
        <td class="n"><input type="number" class="curto" min="0" step="0.5" data-p="meta_dia" value="${p.meta_dia ?? ""}" placeholder="${cfg.meta_dia}"${dis}></td><td><input type="checkbox" data-p="ativo"${p.ativo ? " checked" : ""}${dis} aria-label="Ativo"></td></tr>`).join("")}</tbody></table></div>` : '<div class="vazio">Escolha o quadro para importar as pessoas.</div>'}
      <div class="linha-form"><button class="btn" id="salvar-pessoas"${dis}>Salvar pessoas</button><button class="btn linha pq" id="importar-pessoas"${dis}>Buscar membros novos no quadro</button></div></section>` : ""}

    <section class="card secao"><div class="cab"><h3>Mercado Livre</h3>${est.ml.conectado ? `<span class="badge green">conectado · ${esc(est.ml.conta)}</span>` : '<span class="badge">opcional</span>'}</div>
      <p>Ligue a conta do Mercado Livre para medir quantos anúncios novos vendem nos primeiros ${cfg.venda_dias} dias, por pessoa que criou. Acesso só de leitura.</p>
      <div class="linha-form">${est.ml.conectado ? `<button class="btn perigo pq" id="ml-sair"${dis}>Desconectar</button>` : `<button class="btn" id="ml-conectar"${dis}>Conectar o Mercado Livre</button>`}</div></section>

    ${admin() ? `<section class="card secao"><div class="cab"><h3>Usuários</h3><small>quem acessa o ${esc(S.eu.produto.nome)} desta empresa</small></div>
      <div class="tabela"><table><thead><tr><th>Nome</th><th>E-mail</th><th>Acesso</th><th>Último acesso</th><th></th></tr></thead><tbody>
      ${c.usuarios.map((u) => `<tr><td>${esc(u.nome)}</td><td>${esc(u.email)}</td><td>${u.papel === "admin" ? "Administrador" : "Leitura"}</td><td>${u.ultimo_acesso ? quando(u.ultimo_acesso) : "—"}</td><td>${u.email === S.eu.usuario.email ? '<span class="flat">você</span>' : `<button class="btn perigo pq" data-remover="${esc(u.id)}">Remover</button>`}</td></tr>`).join("")}</tbody></table></div>
      <div class="linha-form"><label class="campo"><span>Nome</span><input type="text" id="nu-nome"></label><label class="campo"><span>E-mail</span><input type="email" id="nu-email"></label>
        <label class="campo" style="flex:0 1 180px"><span>Acesso</span><select id="nu-papel"><option value="leitura">Leitura</option><option value="admin">Administrador</option></select></label><button class="btn" id="nu-ok">Adicionar</button></div>
      <div id="nu-res"></div></section>

    <section class="card secao"><div class="cab"><h3>Empresa</h3></div>
      <div class="linha-form"><label class="campo"><span>Nome da empresa</span><input type="text" id="emp-nome" value="${esc(c.empresa.nome)}"></label><button class="btn linha" id="emp-ok">Salvar nome</button></div></section>` : ""}
    ${S.eu.empresa.demo ? "" : `<section class="card secao"><div class="cab"><h3>Minha senha</h3><small>${esc(S.eu.usuario.email)}</small></div>
      <div class="linha-form"><label class="campo"><span>Senha atual</span><input type="password" id="s-atual" autocomplete="current-password"></label><label class="campo"><span>Nova senha</span><input type="password" id="s-nova" autocomplete="new-password" minlength="8"></label><button class="btn linha" id="s-ok">Trocar senha</button></div></section>`}`;

  // ---- ações ----
  const acao = (id, fn) => $(id)?.addEventListener("click", async (ev) => {
    const b = ev.currentTarget; b.disabled = true;
    try { await fn(); } catch (e) { toast(e.message); } finally { b.disabled = false; }
  });
  acao("#tr-conectar", async () => { const r = await api("/api/trello/autorizar"); location.href = r.url; });
  acao("#tr-token-ok", async () => { await api("/api/trello/token", { metodo: "POST", dados: { token: $("#tr-token").value } }); toast("Trello conectado."); S.eu = await api("/api/eu"); rota(); });
  if ($("#tr-quadro") && !so) api("/api/trello/quadros").then((r) => {
    const sel = $("#tr-quadro"); if (!sel) return;
    sel.innerHTML = r.quadros.map((q) => `<option value="${esc(q.id)}"${q.id === cfg.quadro?.id ? " selected" : ""}>${esc(q.nome)}</option>`).join("") || '<option value="">Nenhum quadro nesta conta</option>';
  }).catch((e) => toast(e.message));
  acao("#tr-quadro-ok", async () => {
    const id = $("#tr-quadro").value; if (!id) return;
    if (cfg.quadro && id !== cfg.quadro.id && !confirm("Trocar de quadro apaga o histórico guardado do quadro atual. Continuar?")) return;
    const r = await api("/api/trello/quadro", { metodo: "POST", dados: { id } });
    toast(`Quadro escolhido. ${r.pessoas_novas} pessoas importadas; o histórico de 90 dias está carregando.`); S.eu = await api("/api/eu"); rota();
  });
  acao("#tr-sync", async () => { const r = await api("/api/sincronizar", { metodo: "POST", dados: {} }); toast(`Sincronizado: ${n0(r.acoes)} ações novas, ${n0(r.cards)} cards abertos.`); rota(); });
  acao("#tr-sair", async () => { if (!confirm("Desconectar o Trello apaga o histórico guardado. Continuar?")) return; await api("/api/trello/desconectar", { metodo: "POST", dados: {} }); S.eu = await api("/api/eu"); rota(); });
  acao("#salvar-regras", async () => {
    const colunas = {};
    $$("[data-col-tipo]").forEach((s) => { colunas[s.dataset.colTipo] = { tipo: s.value, sla_h: $(`[data-col-sla="${s.dataset.colTipo}"]`).value || null }; });
    await api("/api/config", { metodo: "POST", dados: { colunas, regras: { criado: $("#rg-criado").value || null, publicado: $("#rg-publicado").value || null, revisao: $("#rg-revisao").value || null, revalidacao: $("#rg-reval").checked } } });
    toast("Colunas e regras salvas."); S.eu = await api("/api/eu"); rota();
  });
  acao("#salvar-pesos", async () => {
    const pesos = {}; $$("[data-peso]").forEach((i) => (pesos[i.dataset.peso] = Number(i.value)));
    await api("/api/config", { metodo: "POST", dados: { pesos, meta_dia: Number($("#meta-dia").value), venda_dias: Number($("#venda-dias").value) } }); toast("Pesos e metas salvos.");
  });
  acao("#salvar-pessoas", async () => {
    const pessoas = $$("tr[data-pid]").map((tr) => ({ id: tr.dataset.pid, nome: $('[data-p="nome"]', tr).value, funcao: $('[data-p="funcao"]', tr).value, meta_dia: $('[data-p="meta_dia"]', tr).value, ativo: $('[data-p="ativo"]', tr).checked }));
    await api("/api/pessoas", { metodo: "POST", dados: { pessoas } }); toast("Pessoas salvas.");
  });
  acao("#importar-pessoas", async () => { const r = await api("/api/pessoas/importar", { metodo: "POST", dados: {} }); toast(`${r.novas} pessoa(s) nova(s).`); rota(); });
  acao("#ml-conectar", async () => { const r = await api("/api/ml/conectar"); location.href = r.url; });
  acao("#ml-sair", async () => { if (!confirm("Desconectar o Mercado Livre apaga as vendas guardadas. Continuar?")) return; await api("/api/ml/desconectar", { metodo: "POST", dados: {} }); rota(); });
  acao("#nu-ok", async () => {
    const r = await api("/api/usuarios", { metodo: "POST", dados: { nome: $("#nu-nome").value, email: $("#nu-email").value, papel: $("#nu-papel").value } });
    $("#nu-res").innerHTML = `<p class="ok-form">Usuário criado. Passe para ${esc(r.email)} a senha provisória <b class="mono">${esc(r.senha_provisoria)}</b> (ela não aparece de novo; dá para trocar depois de entrar).</p>`;
  });
  $$("[data-remover]").forEach((b) => b.addEventListener("click", async () => { if (!confirm("Remover este usuário?")) return; try { await api(`/api/usuarios/${b.dataset.remover}`, { metodo: "DELETE" }); rota(); } catch (e) { toast(e.message); } }));
  acao("#emp-ok", async () => { await api("/api/config", { metodo: "POST", dados: { empresa_nome: $("#emp-nome").value } }); S.eu = await api("/api/eu"); chip(); toast("Nome salvo."); });
  acao("#s-ok", async () => { await api("/api/senha", { metodo: "POST", dados: { atual: $("#s-atual").value, nova: $("#s-nova").value } }); $("#s-atual").value = $("#s-nova").value = ""; toast("Senha trocada."); });
};

// ---------------------------------------------------------------- início
function chip() {
  $("#empresa-chip").innerHTML = `${esc(S.eu.empresa.nome)}<small>${S.eu.empresa.quadro ? esc(S.eu.empresa.quadro.nome) : "quadro não escolhido"}</small>`;
  $("#usuario-nome").textContent = `${S.eu.usuario.nome} · ${S.eu.usuario.papel === "admin" ? "administrador" : S.eu.usuario.papel === "demo" ? "demonstração" : "leitura"}`;
}
$("#sair").addEventListener("click", async () => { await api("/api/sair", { metodo: "POST", dados: {} }).catch(() => {}); location.href = S.eu?.empresa.demo ? "/" : "/entrar"; });
(async () => {
  S.eu = await api("/api/eu");
  try { S.eu.vendaDias = (await api("/api/config")).config.venda_dias; } catch { /* usa 7 */ }
  document.title = `${S.eu.empresa.nome} · ${S.eu.produto.nome}`;
  chip();
  if (!location.hash || location.hash === "#") location.hash = S.eu.empresa.configurado ? "#/visao" : "#/configuracoes";
  window.addEventListener("hashchange", () => { fecharGaveta(false); rota(); });
  rota();
})();
