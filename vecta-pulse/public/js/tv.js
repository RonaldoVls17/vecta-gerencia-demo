// Painel de TV: produção do dia por pessoa, números do time, colunas do quadro e últimas entregas. Atualiza a cada minuto.
import { esc, n0, n1, pct, duracao, hora, NOME, VERBO } from "/js/ui.js";

const k = new URLSearchParams(location.search).get("k") || "";
const raiz = document.getElementById("raiz");
let dados = null, erroAtual = null;

function relogio() {
  const el = document.getElementById("rel"); if (!el) return;
  el.firstChild.textContent = new Date().toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });
}

function desenhar() {
  if (!dados) return;
  const h = dados.hoje, t = h.time, c = t.contagem, f = h.fluxo;
  const semana = new Map(dados.semana.pessoas.map((p) => [p.trello_id, p]));
  const pessoas = h.pessoas.filter((p) => p.cadastrada).slice(0, 12);
  const max = Math.max(1, ...pessoas.map((p) => Math.max(p.ponderada, p.meta_dia || 0)));
  const cor = (p) => (p == null ? "#38BDF8" : p >= 100 ? "#34D399" : p >= 60 ? "#38BDF8" : p >= 35 ? "#FBBF24" : "#FB7185");
  const terminal = (x) => x === "publicado" || x === "concluido" || x === "fila";
  const dataHoje = new Date().toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "long", day: "2-digit", month: "long" });
  raiz.innerHTML = `<div class="tela">
    <header><div class="marca"><img src="/img/vecta-logo.svg" alt=""><div><b>${esc(dados.empresa)}</b><br><span>${esc(dataHoje)}</span></div></div>
      <div class="relogio" id="rel"><span></span><small>atualizado às ${hora(dados.agora)}${erroAtual ? " · sem conexão, tentando de novo" : ""}</small></div></header>
    <main>
      <section class="card"><h2><span>Produção de hoje</span><span>meta do dia ▏ semana</span></h2>
        <div class="pessoas">${pessoas.map((p) => { const s = semana.get(p.trello_id);
          return `<div class="p"><div class="nm">${esc(p.nome)}<small>${esc(p.funcao || "")}</small></div>
            <div class="trilho"><i style="width:${(p.ponderada / max) * 100}%;background:${cor(p.pct_meta)}"></i>${p.meta_dia ? `<b style="left:${(p.meta_dia / max) * 100}%"></b>` : ""}</div>
            <div class="v">${n1(p.ponderada)}</div><div class="pc" style="color:${cor(s?.pct_meta)}">${s?.pct_meta == null ? "—" : pct(s.pct_meta)}</div></div>`; }).join("") || '<div class="flat">Ninguém cadastrado.</div>'}</div></section>
      <div class="lado">
        <section class="card"><h2><span>Time hoje</span><span>${t.pessoas_ativas} pessoas com entregas</span></h2>
          <div class="kpis">
            <div class="k grande"><div><span>Produção ponderada</span><b>${n1(t.ponderada)}</b></div><div style="text-align:right"><span>da meta do dia</span><b style="color:${cor(t.pct_meta)}">${t.pct_meta == null ? "—" : pct(t.pct_meta)}</b></div></div>
            <div class="k"><span>Criados</span><b>${n0(c.criado)}</b></div>
            <div class="k"><span>Publicados</span><b>${n0(c.publicado + c.publicado_terceiros)}</b></div>
            <div class="k"><span>Revalidações</span><b>${n0(c.revalidado)}</b></div>
            <div class="k"><span>Revisões</span><b>${n0(c.aprovado + c.devolvido)}</b><small>${n0(c.devolvido)} devolvidas</small></div>
            <div class="k"><span>Em andamento</span><b>${n0(f.wip_total)}</b></div>
            <div class="k"><span>Acima do prazo</span><b class="${f.acima_sla_total ? "down" : "up"}">${n0(f.acima_sla_total)}</b></div>
          </div></section>
        <section class="card"><h2><span>Quadro agora</span><span>cards · acima do prazo</span></h2>
          <div class="cols">${f.colunas.filter((x) => !terminal(x.tipo)).map((x) => `<div class="col${f.gargalo?.id === x.id ? " gargalo" : ""}"><span class="nm">${esc(x.nome)}</span><b>${n0(x.wip)}</b><span class="sla ${x.acima_sla ? "down" : "flat"}">${x.sla_h ? (x.acima_sla ? `${n0(x.acima_sla)} atrasado${x.acima_sla > 1 ? "s" : ""}` : "no prazo") : "sem prazo"}</span></div>`).join("")}</div></section>
      </div>
    </main>
    <footer><span>Últimas entregas</span><div class="ult">${h.recentes.slice(0, 8).map((e) => `<span><em>${hora(e.at)}</em><b>${esc(e.pessoa.split(" ")[0])}</b> ${VERBO[e.tipo]} ${esc(e.card.length > 34 ? e.card.slice(0, 33) + "…" : e.card)}</span>`).join("") || '<span class="flat">Nenhuma entrega ainda hoje.</span>'}</div></footer>
  </div>`;
  relogio();
}

async function atualizar() {
  try {
    const r = await fetch(`/api/tv?k=${encodeURIComponent(k)}`, { cache: "no-store" });
    const j = await r.json();
    if (!r.ok) { raiz.innerHTML = `<div class="msg">${esc(j.erro || "Painel indisponível.")}</div>`; return; }
    dados = j; erroAtual = null;
  } catch (e) { erroAtual = e; }
  desenhar();
}
atualizar();
setInterval(atualizar, 60000);
setInterval(relogio, 1000 * 15);
