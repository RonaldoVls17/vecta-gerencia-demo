// Problemas detectados (no estilo "Problems" do Dynatrace): o que pede ação, com causa provável,
// desde quando, impacto e uma série para a linha do tempo. Função pura sobre o resultado do motor.
import { diaChave, diaUtil, fuso, deChave, DIA } from "./util.js";

const r1 = (x) => Math.round(x * 10) / 10;
const nf = (x, d = 1) => Number(x).toLocaleString("pt-BR", { maximumFractionDigits: d });
export const dur = (h) => (h == null ? "—" : h < 1 ? `${Math.round(h * 60)} min` : h < 48 ? `${nf(h)} h` : `${nf(h / 24)} dias`);
const ddmm = (k) => (k ? `${k.slice(8, 10)}/${k.slice(5, 7)}` : "");
const primeiro = (nome) => String(nome || "").split(" ")[0];
const terminal = (t) => t === "publicado" || t === "concluido";

// Cards numa coluna no fim de cada dia (estadias encerradas + cards ainda lá).
function wipPorDia(col, dias, estadias, abertos, agora, off) {
  const fins = dias.map((d) => Math.min(deChave(d, off).getTime() + DIA - 1, agora.getTime()));
  const minhas = estadias.filter((e) => e.lista === col).map((e) => [new Date(e.de).getTime(), new Date(e.ate).getTime()]);
  for (const c of abertos) if (c.lista === col) minhas.push([new Date(c.desde).getTime(), Infinity]);
  return fins.map((t) => minhas.filter(([a, b]) => a <= t && t < b).length);
}

export function detectarProblemas({ res, acoes, entregas, criador, estadias, cfg, per, agora }) {
  const off = fuso(cfg);
  const out = [];
  const dias = res.serie.map((s) => s.dia);
  const ult30 = dias.slice(-30);
  const f = res.fluxo;
  const isoI = per.inicio.toISOString(), isoF = per.fim.toISOString();
  const hojeK = diaChave(agora, off);
  const nomeDe = new Map(res.pessoas.map((p) => [p.trello_id, p.nome]));

  // ---- 1. Coluna com cards acima do prazo ----
  for (const c of f.colunas) {
    if (terminal(c.tipo) || c.tipo === "fila" || !c.sla_h || !c.acima_sla) continue;
    const atrasados = f.cards.filter((x) => x.lista === c.id && x.acima);
    const pior = Math.max(...atrasados.map((x) => x.excesso_h || 0));
    const inicioAtraso = atrasados.map((x) => new Date(new Date(x.desde).getTime() + c.sla_h * 3600000).toISOString()).sort()[0];
    const desde = inicioAtraso ? diaChave(inicioAtraso, off) : null;
    // Entradas e saídas da coluna nos últimos 7 dias.
    const sete = new Date(agora.getTime() - 7 * DIA).toISOString();
    let ent = 0, sai = 0; const quemTira = new Map();
    for (const a of acoes) {
      if (!a.la || a.la === a.lb) continue;
      if (a.at >= sete && a.la === c.id) ent++;
      if (a.at >= sete && a.lb === c.id) { sai++; if (a.m) quemTira.set(a.m, (quemTira.get(a.m) || 0) + 1); }
    }
    const uteis7 = Array.from({ length: 7 }, (_, i) => diaChave(new Date(agora.getTime() - i * DIA), off)).filter(diaUtil).length || 1;
    const e7 = r1(ent / uteis7), s7 = r1(sai / uteis7);
    const causa = [];
    if (e7 > s7 * 1.08) causa.push({ t: "Entram " }, { b: `${nf(e7)} cards/dia` }, { t: " e saem " }, { b: `${nf(s7)}/dia` }, { t: ": a fila cresce mais rápido do que anda." });
    else causa.push({ t: "Os cards ficam " }, { b: dur(c.tempo_mediano_h) }, { t: ` na coluna (mediana), para um prazo de ${dur(c.sla_h)}.` });
    const principais = [...quemTira.entries()].sort((a, b) => b[1] - a[1]);
    if (principais.length === 1) causa.push({ t: " Só " }, { b: nomeDe.get(principais[0][0]) || "uma pessoa" }, { t: " tira cards daqui." });
    else if (principais.length > 1 && principais[0][1] / sai > 0.8) causa.push({ t: " Quase tudo passa por " }, { b: nomeDe.get(principais[0][0]) || "uma pessoa" }, { t: ` (${Math.round((principais[0][1] / sai) * 100)}% das saídas).` });
    const sev = c.acima_sla >= 5 || pior > c.sla_h ? "alto" : "medio";
    out.push({
      id: `coluna:${c.id}`, sev, peso: (sev === "alto" ? 1000 : 0) + c.acima_sla * 10 + pior,
      frase: `${c.acima_sla} card${c.acima_sla > 1 ? "s passaram" : " passou"} do prazo na ${c.nome}`,
      titulo: `${c.acima_sla} card${c.acima_sla > 1 ? "s" : ""} fora do prazo`, sub: `${c.nome} · prazo de ${dur(c.sla_h)}`,
      entidade: { tipo: "coluna", id: c.id, nome: c.nome }, causa, desde,
      impacto: { v: String(c.acima_sla), rot: `fora do prazo · o pior passou ${dur(pior)}` },
      serie: { dias: ult30, v: wipPorDia(c.id, ult30, estadias, f.cards, agora, off), rot: "cards na coluna no fim de cada dia", tipo: "barras" },
      tags: [...(f.gargalo?.id === c.id ? [{ t: "Gargalo do quadro", c: "red" }] : []), { t: `${c.wip} cards na coluna`, c: "orange" }],
      acao: `Puxar primeiro os ${Math.min(c.acima_sla, 5)} cards mais antigos da ${c.nome}${principais.length <= 1 ? " e pôr mais uma pessoa nessa etapa" : ""}, ou rever o prazo de ${dur(c.sla_h)} se ele não for realista.`,
    });
  }

  // ---- 2. Pessoa abaixo da meta ----
  const uteisCompletos = dias.filter((d) => diaUtil(d) && d !== hojeK);
  for (const p of res.pessoas) {
    if (!p.cadastrada || !p.meta_dia || p.pct_meta == null || p.pct_meta >= 75 || res.periodo.uteis_ef < 1.5) continue;
    const porDia = new Map(dias.map((d, i) => [d, p.serie[i]]));
    const semEntrega = uteisCompletos.filter((d) => !porDia.get(d)).length;
    const comEntrega = uteisCompletos.filter((d) => porDia.get(d) > 0);
    const mediaCom = comEntrega.length ? r1(comEntrega.reduce((s, d) => s + porDia.get(d), 0) / comEntrega.length) : 0;
    let desde = null;
    for (let i = dias.length - 1; i >= 0; i--) { const d = dias[i]; if (!diaUtil(d) || d === hojeK) continue; if (p.serie[i] < p.meta_dia) desde = d; else break; }
    const vari = p.anterior ? Math.round(((p.ponderada - p.anterior) / p.anterior) * 100) : null;
    let causa, acao;
    if (semEntrega >= 2) {
      causa = [{ t: "Sem entregas em " }, { b: `${semEntrega} dos ${uteisCompletos.length} dias úteis` }, { t: "; nos dias com entrega fez " }, { b: `${nf(mediaCom)} por dia` }, { t: ` (meta ${nf(p.meta_dia)}).` }];
      acao = `Conferir com ${primeiro(p.nome)} os dias sem entrega: ausência, outra tarefa ou trabalho movido no Trello por outra pessoa (nesse caso conta para quem moveu).`;
    } else if (p.pct_meta_anterior != null && p.pct_meta_anterior < 80) {
      causa = [{ t: "Também ficou abaixo no período anterior (" }, { b: `${p.pct_meta_anterior}%` }, { t: "): a meta de " }, { b: `${nf(p.meta_dia)} por dia útil` }, { t: " pode estar alta para a função." }];
      acao = `Rever a meta de ${primeiro(p.nome)} em Configurações → Pessoas, ou o peso das entregas que ${p.funcao ? `a ${p.funcao.toLowerCase()}` : "essa função"} faz.`;
    } else if (vari != null && vari <= -15) {
      causa = [{ t: "A produção caiu " }, { b: `${Math.abs(vari)}%` }, { t: " contra o período anterior (" }, { b: `${nf(p.anterior)} → ${nf(p.ponderada)}` }, { t: ")." }];
      acao = `Abrir a ficha de ${primeiro(p.nome)}: o tempo de criação e as devoluções mostram onde travou.`;
    } else {
      causa = [{ t: "Ritmo de " }, { b: `${nf(p.media_dia)} por dia útil` }, { t: ` contra a meta de ${nf(p.meta_dia)}.` }];
      acao = `Acompanhar ${primeiro(p.nome)} nos próximos dias; se o ritmo não subir, rever a meta ou a divisão do trabalho.`;
    }
    const sev = p.pct_meta < 55 ? "alto" : "medio";
    out.push({
      id: `pessoa:${p.trello_id}`, sev, peso: (sev === "alto" ? 1000 : 0) + (100 - p.pct_meta),
      frase: `${primeiro(p.nome)} está em ${p.pct_meta}% da meta`,
      titulo: `${p.pct_meta}% da meta`, sub: `${p.nome}${p.funcao ? ` · ${p.funcao}` : ""}`,
      entidade: { tipo: "pessoa", id: p.trello_id, nome: p.nome }, causa, desde,
      impacto: { v: `${p.pct_meta}%`, rot: `da meta · faltam ${nf(Math.max(0, p.meta_periodo - p.ponderada))} de produção` },
      serie: { dias, v: p.serie, ref: p.meta_dia, rot: "produção por dia contra a meta", tipo: "barras" },
      tags: [...(semEntrega >= 2 ? [{ t: `${semEntrega} dias sem entrega`, c: "orange" }] : []), ...(vari != null && vari <= -15 ? [{ t: `Caiu ${Math.abs(vari)}%`, c: "orange" }] : [])],
      acao,
    });
  }

  // ---- 3. Muita devolução na revisão (qualidade da criação) ----
  const revs = entregas.filter((e) => (e.tipo === "aprovado" || e.tipo === "devolvido") && e.at >= isoI && e.at <= isoF);
  const timeAp = f.revisoes.total ? 100 - (f.revisoes.taxa_devolucao || 0) : null;
  for (const p of res.pessoas) {
    if (timeAp == null || p.aprovacao_n < 8 || p.aprovacao_primeira == null) continue;
    const ap = p.aprovacao_primeira;
    if (!(ap < 70 || ap < timeAp - 12)) continue;
    const ok = Math.round((ap / 100) * p.aprovacao_n), dev = p.aprovacao_n - ok;
    const porDia = new Map();
    for (const e of revs) if (e.tipo === "devolvido" && criador.get(e.cid)?.m === p.trello_id) { const d = diaChave(e.at, off); porDia.set(d, (porDia.get(d) || 0) + 1); }
    const sev = ap < 55 ? "alto" : "medio";
    out.push({
      id: `qualidade:${p.trello_id}`, sev, peso: (sev === "alto" ? 1000 : 0) + (100 - ap),
      frase: `${Math.round(100 - ap)}% dos cards de ${primeiro(p.nome)} voltam da revisão`,
      titulo: `${Math.round(100 - ap)}% dos cards voltam da revisão`, sub: p.nome,
      entidade: { tipo: "pessoa", id: p.trello_id, nome: p.nome },
      causa: [{ t: "O time passa " }, { b: `${Math.round(timeAp)}%` }, { t: " dos cards de primeira; os de " }, { b: p.nome }, { t: ` passam ${Math.round(ap)}% (${ok} de ${p.aprovacao_n}).` }],
      desde: null, impacto: { v: String(dev), rot: "cards devolvidos para ajuste" },
      serie: { dias, v: dias.map((d) => porDia.get(d) || 0), rot: "devoluções por dia", tipo: "barras" },
      tags: [{ t: "Retrabalho", c: "orange" }],
      acao: `Ler com ${primeiro(p.nome)} os comentários das últimas devoluções e combinar um checklist antes de mandar para a revisão.`,
    });
  }

  // ---- 4. Produção do time em queda ----
  const t = res.time;
  if (t.ponderada_anterior > 0 && res.periodo.uteis_ef >= 3 && t.ponderada < t.ponderada_anterior * 0.85) {
    const vari = Math.round(((t.ponderada - t.ponderada_anterior) / t.ponderada_anterior) * 100);
    const queda = [...res.pessoas].map((p) => ({ p, d: p.ponderada - (p.anterior || 0) })).sort((a, b) => a.d - b.d)[0];
    const sev = vari <= -30 ? "alto" : "medio";
    out.push({
      id: "time:queda", sev, peso: (sev === "alto" ? 1000 : 0) + Math.abs(vari),
      frase: `a produção caiu ${Math.abs(vari)}%`,
      titulo: `Produção do time caiu ${Math.abs(vari)}%`, sub: "Time inteiro", entidade: { tipo: "time", id: "time", nome: "Time" },
      causa: queda ? [{ t: "A maior queda foi de " }, { b: queda.p.nome }, { t: ` (${nf(queda.p.anterior)} → ${nf(queda.p.ponderada)}).` }] : [{ t: "Queda espalhada pelo time." }],
      desde: null, impacto: { v: `${vari}%`, rot: "de produção contra o período anterior" },
      serie: { dias, v: res.serie.map((s) => s.ponderada), rot: "produção do time por dia", tipo: "barras" },
      tags: [], acao: queda ? `Abrir a ficha de ${primeiro(queda.p.nome)} e conferir se a queda é ausência, meta ou travamento no fluxo.` : "Conferir ausências e mudanças no quadro.",
    });
  }

  // ---- 5. Cards esquecidos (sem movimento há mais de 7 dias, fora da fila) ----
  const esquecidos = f.cards.filter((x) => !terminal(x.tipo) && x.tipo !== "fila" && !x.acima && x.parado_h > 24 * 7).sort((a, b) => b.parado_h - a.parado_h);
  if (esquecidos.length >= 3) {
    const cols = [...new Set(esquecidos.map((x) => x.coluna))];
    out.push({
      id: "cards:esquecidos", sev: "medio", peso: esquecidos.length,
      frase: `${esquecidos.length} cards estão parados há mais de 7 dias`,
      titulo: `${esquecidos.length} cards sem movimento há mais de 7 dias`, sub: cols.slice(0, 3).join(", "),
      entidade: { tipo: "card", id: esquecidos[0].id, nome: esquecidos[0].nome },
      causa: [{ t: "O mais antigo é " }, { b: esquecidos[0].nome }, { t: `, parado há ${dur(esquecidos[0].parado_h)} em ${esquecidos[0].coluna}.` }],
      desde: diaChave(new Date(agora.getTime() - esquecidos[0].parado_h * 3600000), off),
      impacto: { v: String(esquecidos.length), rot: "cards esquecidos no quadro" }, serie: null, tags: [],
      acao: "Arquivar o que não vai andar e dar dono e prazo para o resto.",
    });
  }

  // ---- 6. Anúncios de uma pessoa vendem bem menos que os do time ----
  const tv = t.vendas;
  if (cfg.ml?.ativo && tv.ligados >= 20 && tv.taxa != null) {
    for (const p of res.pessoas) {
      const v = p.venda; if (!v || v.ligados < 10 || v.taxa == null || v.taxa >= tv.taxa * 0.65) continue;
      const sev = v.taxa < tv.taxa * 0.4 ? "alto" : "medio";
      out.push({
        id: `venda:${p.trello_id}`, sev, peso: (sev === "alto" ? 1000 : 0) + (tv.taxa - v.taxa),
        frase: `os anúncios de ${primeiro(p.nome)} vendem ${Math.round(v.taxa)}% em ${cfg.venda_dias || 7} dias`,
        titulo: `Só ${Math.round(v.taxa)}% dos anúncios vendem em ${cfg.venda_dias || 7} dias`, sub: p.nome,
        entidade: { tipo: "pessoa", id: p.trello_id, nome: p.nome },
        causa: [{ t: "O time vende " }, { b: `${Math.round(tv.taxa)}%` }, { t: " dos anúncios novos; os criados por " }, { b: p.nome }, { t: ` vendem ${Math.round(v.taxa)}% (${v.vendeu} de ${v.ligados}).` }],
        desde: null, impacto: { v: String(v.ligados - v.vendeu), rot: `anúncios sem venda em ${cfg.venda_dias || 7} dias` }, serie: null, tags: [{ t: "Mercado Livre", c: "orange" }],
        acao: `Comparar título, fotos e preço dos anúncios de ${primeiro(p.nome)} com os que venderam rápido (tela de vendas).`,
      });
    }
  }

  return out.sort((a, b) => b.peso - a.peso).map(({ peso, ...p }) => p);
}

// Nota de saúde da equipe (0–100): metade produção, 30% prazos, 20% qualidade da revisão.
export function saude(res) {
  const prod = res.time.pct_meta == null ? 70 : Math.min(100, res.time.pct_meta);
  const comPrazo = res.fluxo.cards.filter((c) => c.sla_h && !terminal(c.tipo));
  const prazo = comPrazo.length ? 100 * (1 - comPrazo.filter((c) => c.acima).length / comPrazo.length) : 100;
  const qual = res.fluxo.revisoes.taxa_devolucao == null ? 100 : 100 - res.fluxo.revisoes.taxa_devolucao;
  const nota = Math.round(0.5 * prod + 0.3 * prazo + 0.2 * qual);
  const estados = { ok: 0, atencao: 0, problema: 0, parado: 0 };
  for (const p of res.pessoas) if (p.cadastrada) estados[p.estado]++;
  return { nota, rotulo: nota >= 80 ? "No ritmo" : nota >= 60 ? "Pede atenção" : "Crítica",
    partes: { producao: Math.round(prod), prazo: Math.round(prazo), qualidade: Math.round(qual) }, estados };
}
