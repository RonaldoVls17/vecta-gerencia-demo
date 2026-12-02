// Motor de métricas (função pura): histórico do quadro + configuração -> produção, fluxo e atividade.
// Nada aqui chama rede ou banco, para ser testável e igual na demonstração e nas empresas reais.
import { ENTREGAS } from "./config.js";
import { detectarProblemas, saude } from "./problemas.js";
import { diaChave, horaLocal, diaSemana, diaUtil, diasDoPeriodo, fuso, DIA } from "./util.js";

const mediana = (xs) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const percentil = (xs, p) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
const horas = (a, b) => (new Date(b) - new Date(a)) / 3600000;
const r1 = (x) => (x == null ? null : Math.round(x * 10) / 10);
const pctDe = (a, b) => (b ? r1((a / b) * 100) : null);

// ---------- entregas (o que cada pessoa fez) ----------
export function extrairEntregas(acoes, cfg) {
  const { regras = {}, colunas = {} } = cfg;
  const pos = (id) => colunas[id]?.pos ?? null;
  const ordem = [...acoes].sort((a, b) => a.at.localeCompare(b.at));
  const out = [];
  const criador = new Map();      // card -> { m, mn, at }
  const publicado = new Set();
  const naRevisao = new Map();    // card -> quem pôs na revisão (null = já estava)
  const entrou = (a) => a.la && a.la !== a.lb;

  for (const a of ordem) {
    if (!a.cid || !a.m) continue;
    const base = { cid: a.cid, card: a.cn || "Sem nome", short: a.cs || null, m: a.m, mn: a.mn, at: a.at };
    if (regras.criado && entrou(a) && a.la === regras.criado && !criador.has(a.cid)) {
      criador.set(a.cid, { m: a.m, mn: a.mn, at: a.at });
      out.push({ ...base, tipo: "criado", id: `criado:${a.cid}` });
    }
    if (regras.publicado && entrou(a) && a.la === regras.publicado && !publicado.has(a.cid)) {
      publicado.add(a.cid);
      const c = criador.get(a.cid);
      const terceiros = Boolean(c && c.m !== a.m);
      out.push({ ...base, tipo: terceiros ? "publicado_terceiros" : "publicado", id: `publicado:${a.cid}`, autor: terceiros ? c.mn : null });
    }
    if (regras.revisao) {
      if (entrou(a) && a.la === regras.revisao) naRevisao.set(a.cid, a.m);
      else if (a.lb === regras.revisao && a.la && a.la !== a.lb) {
        const quemPos = naRevisao.has(a.cid) ? naRevisao.get(a.cid) : undefined;
        naRevisao.delete(a.cid);
        if (quemPos === a.m) continue; // tirar da revisão o que a própria pessoa pôs não é revisão
        const pa = pos(a.la), pr = pos(regras.revisao);
        const aprovado = pa != null && pr != null ? pa > pr : a.la === regras.publicado;
        out.push({ ...base, tipo: aprovado ? "aprovado" : "devolvido", id: `rev:${a.id}`, autor: criador.get(a.cid)?.mn || null });
      }
    }
  }

  // Revalidação: a mesma pessoa comentou e pôs prazo futuro no mesmo dia, no mesmo card.
  if (regras.revalidacao) {
    const off = fuso(cfg);
    const porChave = new Map();
    for (const a of ordem) {
      if (!a.cid || !a.m) continue;
      const k = `${a.cid}|${a.m}|${diaChave(a.at, off)}`;
      const e = porChave.get(k) || { com: null, prazo: null, a };
      if (a.t === "commentCard" && !e.com) e.com = a.at;
      if (a.t === "updateCard" && a.dc && a.due && new Date(a.due) > new Date(a.at) && !e.prazo) e.prazo = a.at;
      porChave.set(k, e);
    }
    for (const [k, e] of porChave) {
      if (!e.com || !e.prazo) continue;
      const a = e.a;
      out.push({ cid: a.cid, card: a.cn || "Sem nome", short: a.cs || null, m: a.m, mn: a.mn, at: e.com > e.prazo ? e.com : e.prazo, tipo: "revalidado", id: `reval:${k}` });
    }
  }
  return { entregas: out.sort((a, b) => a.at.localeCompare(b.at)), criador };
}

// ---------- produção por pessoa ----------
function resumoPessoas(entregas, pessoasCad, cfg, ini, fim, agora, extras) {
  const off = fuso(cfg);
  const dentro = entregas.filter((e) => e.at >= ini.toISOString() && e.at <= fim.toISOString());
  const dias = diasDoPeriodo(ini, fim, off);
  const uteis = dias.filter(diaUtil).length;
  // Hoje conta só a parte do expediente (8h–18h) que já passou: às 9h a meta do dia ainda é pequena.
  const hojeK = diaChave(agora, off);
  let uteisEf = uteis;
  if (dias.includes(hojeK) && diaUtil(hojeK) && fim.getTime() >= agora.getTime() - 60000) {
    const h = (((agora.getTime() + off * 60000) % DIA) + DIA) % DIA / 3600000;
    uteisEf = uteis - 1 + Math.min(1, Math.max(0.05, (h - 8) / 10));
  }
  const porTrello = new Map(pessoasCad.map((p) => [p.trello_id, p]));
  const linhas = new Map();
  const linha = (m, mn) => {
    if (!linhas.has(m)) {
      const p = porTrello.get(m);
      if (p && !p.ativo) return null;
      linhas.set(m, { trello_id: m, id: p?.id || null, nome: p?.nome || mn || "Sem nome", funcao: p?.funcao || "", cadastrada: Boolean(p),
        meta_dia: p?.meta_dia ?? cfg.meta_dia, contagem: Object.fromEntries(Object.keys(ENTREGAS).map((k) => [k, 0])), ponderada: 0, porDia: {} });
    }
    return linhas.get(m);
  };
  for (const p of pessoasCad.filter((x) => x.ativo && x.trello_id)) linha(p.trello_id, p.nome);
  for (const e of dentro) {
    const l = linha(e.m, e.mn); if (!l) continue;
    const peso = cfg.pesos?.[e.tipo] ?? 0;
    l.contagem[e.tipo] += 1; l.ponderada += peso;
    const d = diaChave(e.at, off); l.porDia[d] = (l.porDia[d] || 0) + peso;
  }
  const out = [];
  for (const l of linhas.values()) {
    const meta = (l.meta_dia || 0) * uteisEf;
    const pct = meta ? Math.round((l.ponderada / meta) * 100) : null;
    const total = Object.values(l.contagem).reduce((a, b) => a + b, 0);
    out.push({ ...l, ponderada: r1(l.ponderada), meta_periodo: r1(meta), pct_meta: pct,
      estado: !total ? "parado" : pct == null || pct >= 100 ? "ok" : pct >= 75 ? "atencao" : "problema",
      media_dia: uteisEf ? r1(l.ponderada / uteisEf) : null, serie: dias.map((d) => r1(l.porDia[d] || 0)), porDia: undefined, ...extras(l.trello_id) });
  }
  return { linhas: out.sort((a, b) => b.ponderada - a.ponderada), dias, uteis, uteisEf: r1(uteisEf) };
}

// Tempo de criação: primeira ação da pessoa no card até entregar na coluna de criação.
function temposCriacao(acoes, entregas) {
  const primeira = new Map();
  for (const a of acoes) { if (!a.cid || !a.m) continue; const k = `${a.cid}|${a.m}`; if (!primeira.has(k) || a.at < primeira.get(k)) primeira.set(k, a.at); }
  const porPessoa = new Map();
  for (const e of entregas) {
    if (e.tipo !== "criado") continue;
    const p = primeira.get(`${e.cid}|${e.m}`); if (!p || p >= e.at) continue;
    const h = horas(p, e.at); if (h > 24 * 30) continue;
    if (!porPessoa.has(e.m)) porPessoa.set(e.m, []); porPessoa.get(e.m).push(h);
  }
  return porPessoa;
}

// Qualidade da criação: dos cards que a pessoa criou e passaram pela revisão, quantos foram aprovados de primeira.
function aprovacaoDePrimeira(entregas, criador, isoI, isoF) {
  const primeira = new Map();
  for (const e of entregas) if ((e.tipo === "aprovado" || e.tipo === "devolvido") && !primeira.has(e.cid)) primeira.set(e.cid, e);
  for (const [cid, e] of primeira) if (e.at < isoI || e.at > isoF) primeira.delete(cid); else primeira.set(cid, e.tipo);
  const porPessoa = new Map();
  for (const [cid, t] of primeira) {
    const c = criador.get(cid); if (!c) continue;
    const r = porPessoa.get(c.m) || { ok: 0, total: 0 }; r.total += 1; if (t === "aprovado") r.ok += 1; porPessoa.set(c.m, r);
  }
  return porPessoa;
}

// ---------- fluxo do quadro ----------
function permanencias(acoes) {
  const porCard = new Map();
  for (const a of acoes) {
    if (!a.cid || !a.la || a.la === a.lb) continue;
    if (!porCard.has(a.cid)) porCard.set(a.cid, []);
    porCard.get(a.cid).push(a);
  }
  const estadias = [];
  const ultimaEntrada = new Map();
  for (const [cid, movs] of porCard) {
    movs.sort((x, y) => x.at.localeCompare(y.at));
    for (let i = 0; i < movs.length; i++) {
      const ent = movs[i], sai = movs[i + 1];
      if (sai) estadias.push({ cid, lista: ent.la, de: ent.at, ate: sai.at, h: horas(ent.at, sai.at) });
    }
    const u = movs[movs.length - 1]; ultimaEntrada.set(cid, { lista: u.la, at: u.at });
  }
  return { estadias, ultimaEntrada };
}

function fluxo(acoes, cards, cfg, entregas, ini, fim, agora, { estadias, ultimaEntrada }) {
  const off = fuso(cfg);
  const cols = Object.entries(cfg.colunas || {}).filter(([, c]) => c.tipo !== "ignorar").sort((a, b) => a[1].pos - b[1].pos);
  const terminal = (tipo) => tipo === "publicado" || tipo === "concluido";
  const isoI = ini.toISOString(), isoF = fim.toISOString();

  // Cards abertos agora: idade na coluna atual e SLA.
  const abertos = cards.filter((c) => cfg.colunas?.[c.lista] && cfg.colunas[c.lista].tipo !== "ignorar").map((c) => {
    const ue = ultimaEntrada.get(c.id);
    const desde = ue && ue.lista === c.lista ? ue.at : c.ultima_atividade;
    const col = cfg.colunas[c.lista];
    const idade = Math.max(0, horas(desde, agora));
    const sla = col.sla_h || null;
    return { id: c.id, nome: c.nome, short: c.short, lista: c.lista, coluna: col.nome, tipo: col.tipo, desde, idade_h: r1(idade),
      sla_h: sla, acima: sla ? idade > sla : false, excesso_h: sla ? r1(idade - sla) : null, parado_h: r1(horas(c.ultima_atividade, agora)), membros: c.membros };
  });

  const porColuna = cols.map(([id, c]) => {
    const es = estadias.filter((e) => e.lista === id && e.ate >= isoI && e.ate <= isoF).map((e) => e.h);
    const aq = abertos.filter((x) => x.lista === id);
    return { id, nome: c.nome, tipo: c.tipo, sla_h: c.sla_h || null, wip: aq.length, acima_sla: aq.filter((x) => x.acima).length,
      idade_media_h: r1(aq.length ? aq.reduce((s, x) => s + x.idade_h, 0) / aq.length : null),
      tempo_mediano_h: r1(mediana(es)), tempo_p85_h: r1(percentil(es, 0.85)), passagens: es.length };
  });

  // Gargalo: entre as colunas de trabalho, a de maior tempo mediano (com pelo menos 3 passagens) ou com mais cards acima do SLA.
  const trabalho = porColuna.filter((c) => !terminal(c.tipo) && c.tipo !== "fila");
  const gargalo = [...trabalho].filter((c) => c.passagens >= 3).sort((a, b) => (b.tempo_mediano_h || 0) - (a.tempo_mediano_h || 0))[0] || null;
  const maisAtraso = [...trabalho].sort((a, b) => b.acima_sla - a.acima_sla)[0];

  // Lead time: do primeiro registro do card até publicar.
  const primeiro = new Map();
  for (const a of acoes) if (a.cid && (!primeiro.has(a.cid) || a.at < primeiro.get(a.cid))) primeiro.set(a.cid, a.at);
  const pubs = entregas.filter((e) => (e.tipo === "publicado" || e.tipo === "publicado_terceiros") && e.at >= isoI && e.at <= isoF);
  const lead = pubs.map((e) => horas(primeiro.get(e.cid) || e.at, e.at)).filter((h) => h >= 0);
  const criadoEm = new Map(entregas.filter((e) => e.tipo === "criado").map((e) => [e.cid, e.at]));
  const criacaoAtePub = pubs.filter((e) => criadoEm.has(e.cid)).map((e) => horas(criadoEm.get(e.cid), e.at)).filter((h) => h >= 0);

  // Vazão: publicados e criados por semana (8 semanas até o fim do período).
  const semanas = [];
  for (let k = 7; k >= 0; k--) {
    const f = new Date(fim.getTime() - k * 7 * DIA), i = new Date(f.getTime() - 7 * DIA);
    const n = (tipos) => entregas.filter((e) => tipos.includes(e.tipo) && e.at > i.toISOString() && e.at <= f.toISOString()).length;
    semanas.push({ ate: diaChave(f, off), publicados: n(["publicado", "publicado_terceiros"]), criados: n(["criado"]) });
  }
  const rev = entregas.filter((e) => (e.tipo === "aprovado" || e.tipo === "devolvido") && e.at >= isoI && e.at <= isoF);
  const devolvidas = rev.filter((e) => e.tipo === "devolvido").length;

  const parados = abertos.filter((x) => !terminal(x.tipo))
    .map((x) => ({ ...x, motivo: x.acima ? "sla" : x.parado_h > 24 * 7 ? "sem_movimento" : null }))
    .filter((x) => x.motivo)
    .sort((a, b) => (b.motivo === "sla") - (a.motivo === "sla") || (b.excesso_h ?? b.parado_h) - (a.excesso_h ?? a.parado_h));

  return {
    colunas: porColuna,
    gargalo: gargalo ? { id: gargalo.id, nome: gargalo.nome, tempo_mediano_h: gargalo.tempo_mediano_h } : null,
    mais_atraso: maisAtraso && maisAtraso.acima_sla ? { id: maisAtraso.id, nome: maisAtraso.nome, acima_sla: maisAtraso.acima_sla } : null,
    lead_time: { mediana_h: r1(mediana(lead)), p85_h: r1(percentil(lead, 0.85)), n: lead.length },
    criacao_ate_publicar: { mediana_h: r1(mediana(criacaoAtePub)), p85_h: r1(percentil(criacaoAtePub, 0.85)), n: criacaoAtePub.length },
    vazao: semanas,
    revisoes: { total: rev.length, devolvidas, taxa_devolucao: pctDe(devolvidas, rev.length) },
    wip_total: abertos.filter((x) => !terminal(x.tipo)).length,
    acima_sla_total: abertos.filter((x) => x.acima).length,
    parados: parados.slice(0, 40),
    // Todos os cards em andamento (para a colmeia) e as passagens entre colunas no período (para o mapa do quadro).
    cards: abertos.filter((x) => !terminal(x.tipo)).sort((a, b) => b.idade_h - a.idade_h).slice(0, 400).map((x) => ({ ...x,
      status: x.acima ? "atrasado" : x.parado_h > 24 * 7 ? "parado" : !x.sla_h ? "sem_prazo" : x.idade_h > x.sla_h * 0.75 ? "perto" : "ok" })),
    transicoes: (() => {
      const m = new Map();
      for (const a of acoes) {
        if (!a.la || !a.lb || a.la === a.lb || a.at < isoI || a.at > isoF) continue;
        if (!cfg.colunas?.[a.la] || !cfg.colunas?.[a.lb] || cfg.colunas[a.la].tipo === "ignorar" || cfg.colunas[a.lb].tipo === "ignorar") continue;
        const k = `${a.lb}>${a.la}`; m.set(k, (m.get(k) || 0) + 1);
      }
      return [...m.entries()].map(([k, n]) => { const [de, para] = k.split(">"); return { de, para, n }; }).sort((a, b) => b.n - a.n);
    })(),
  };
}

// ---------- tudo junto ----------
// vendas: linhas de ml_anuncios (opcional); per: { inicio, fim, anterior }
export function calcular({ acoes, cards = [], pessoas = [], cfg, per, vendas = [], agora = new Date() }) {
  const off = fuso(cfg);
  const { entregas, criador } = extrairEntregas(acoes, cfg);
  const tempos = temposCriacao(acoes, entregas);
  const aprov = aprovacaoDePrimeira(entregas, criador, per.inicio.toISOString(), per.fim.toISOString());
  const vjanela = (cfg.venda_dias || 7) * DIA;
  const vendaPorPessoa = new Map();
  for (const v of vendas) {
    if (!v.criador_id || !v.publicado_em || v.publicado_em < per.inicio.toISOString() || v.publicado_em > per.fim.toISOString()) continue;
    const r = vendaPorPessoa.get(v.criador_id) || { vendeu: 0, ligados: 0, publicados: 0, aguardando: 0 };
    r.publicados += 1;
    // Só entra na taxa quem já vendeu ou já fechou a janela (anúncio de ontem ainda pode vender).
    const vendeu = Boolean(v.primeira_venda && v.item_criado && new Date(v.primeira_venda) - new Date(v.item_criado) <= vjanela);
    const fechou = v.item_criado && new Date(v.item_criado).getTime() + vjanela <= agora.getTime();
    if (v.item_id && (vendeu || fechou)) r.ligados += 1; else if (v.item_id) r.aguardando += 1;
    if (vendeu) r.vendeu += 1;
    vendaPorPessoa.set(v.criador_id, r);
  }
  const extras = (m) => {
    const t = tempos.get(m) || [], a = aprov.get(m), v = vendaPorPessoa.get(m);
    return { criacao_mediana_h: r1(mediana(t)), aprovacao_primeira: a ? pctDe(a.ok, a.total) : null, aprovacao_n: a?.total || 0,
      venda: v ? { ...v, taxa: pctDe(v.vendeu, v.ligados) } : null };
  };
  const atual = resumoPessoas(entregas, pessoas, cfg, per.inicio, per.fim, agora, extras);
  const anterior = resumoPessoas(entregas, pessoas, cfg, per.anterior.inicio, per.anterior.fim, agora, () => ({}));
  const antPor = new Map(anterior.linhas.map((l) => [l.trello_id, l]));
  for (const l of atual.linhas) {
    const a = antPor.get(l.trello_id);
    l.anterior = a ? a.ponderada : 0; l.pct_meta_anterior = a ? a.pct_meta : null;
    l.contagem_anterior = a ? a.contagem : Object.fromEntries(Object.keys(ENTREGAS).map((k) => [k, 0]));
  }

  const isoI = per.inicio.toISOString(), isoF = per.fim.toISOString();
  const noPer = entregas.filter((e) => e.at >= isoI && e.at <= isoF);
  const noAnt = entregas.filter((e) => e.at >= per.anterior.inicio.toISOString() && e.at <= per.anterior.fim.toISOString());
  const conta = (lst) => Object.fromEntries(Object.keys(ENTREGAS).map((k) => [k, lst.filter((e) => e.tipo === k).length]));
  const pond = (lst) => r1(lst.reduce((s, e) => s + (cfg.pesos?.[e.tipo] ?? 0), 0));

  // Série diária do time por tipo.
  const serie = atual.dias.map((d) => {
    const doDia = noPer.filter((e) => diaChave(e.at, off) === d);
    return { dia: d, util: diaUtil(d), ...conta(doDia), ponderada: pond(doDia) };
  });

  // Atividade por dia da semana × hora (ações das pessoas no período).
  const mapa = Array.from({ length: 7 }, () => Array(24).fill(0));
  for (const a of acoes) if (a.m && a.at >= isoI && a.at <= isoF) mapa[diaSemana(a.at, off)][horaLocal(a.at, off)] += 1;

  const vendasTot = [...vendaPorPessoa.values()].reduce((s, v) => ({ vendeu: s.vendeu + v.vendeu, ligados: s.ligados + v.ligados, publicados: s.publicados + v.publicados, aguardando: s.aguardando + v.aguardando }), { vendeu: 0, ligados: 0, publicados: 0, aguardando: 0 });
  const metaTime = atual.linhas.filter((l) => l.cadastrada).reduce((s, l) => s + (l.meta_periodo || 0), 0);
  const nomeDe = new Map(atual.linhas.map((l) => [l.trello_id, l.nome]));

  const perm = permanencias(acoes);
  const res = {
    periodo: { inicio: isoI, fim: isoF, dias: atual.dias.length, uteis: atual.uteis, uteis_ef: atual.uteisEf },
    time: {
      contagem: conta(noPer), anterior: conta(noAnt), ponderada: pond(noPer), ponderada_anterior: pond(noAnt),
      meta: r1(metaTime), pct_meta: metaTime ? Math.round((pond(noPer) / metaTime) * 100) : null,
      pessoas_ativas: new Set(noPer.map((e) => e.m)).size,
      vendas: { ...vendasTot, taxa: pctDe(vendasTot.vendeu, vendasTot.ligados) },
    },
    pessoas: atual.linhas,
    serie,
    atividade: mapa,
    fluxo: fluxo(acoes, cards, cfg, entregas, per.inicio, per.fim, agora, perm),
    recentes: noPer.slice(-40).reverse().map((e) => ({ tipo: e.tipo, at: e.at, card: e.card, short: e.short, cid: e.cid, pessoa: nomeDe.get(e.m) || e.mn, trello_id: e.m, autor: e.autor || null })),
  };
  res.saude = saude(res);
  res.problemas = detectarProblemas({ res, acoes, entregas, criador, estadias: perm.estadias, cfg, per, agora });
  return res;
}

// ---------- ao vivo: produção acumulada de hoje contra ontem ----------
export function aoVivo({ acoes, pessoas = [], cfg, agora = new Date() }) {
  const off = fuso(cfg);
  const { entregas } = extrairEntregas(acoes, cfg);
  const hojeK = diaChave(agora, off), ontemK = diaChave(new Date(agora.getTime() - DIA), off);
  const ativa = new Map(pessoas.map((p) => [p.trello_id, p]));
  const conta = (e) => { const p = ativa.get(e.m); return !p || p.ativo; };
  const hora = (at) => ((((new Date(at).getTime() + off * 60000) % DIA) + DIA) % DIA) / 3600000;
  const curva = (k) => {
    let acc = 0; const pts = [];
    for (const e of entregas) if (diaChave(e.at, off) === k && conta(e)) { acc += cfg.pesos?.[e.tipo] ?? 0; pts.push([Math.round(hora(e.at) * 100) / 100, r1(acc)]); }
    return { pts, total: r1(acc) };
  };
  const hoje = curva(hojeK), ontem = curva(ontemK);
  const hAgora = hora(agora);
  const ontemAteAgora = [...ontem.pts].reverse().find((p) => p[0] <= hAgora)?.[1] || 0;
  const doDia = entregas.filter((e) => diaChave(e.at, off) === hojeK && conta(e));
  const nome = (m, mn) => ativa.get(m)?.nome || mn || "Sem nome";
  const contagem = Object.fromEntries(Object.keys(ENTREGAS).map((k) => [k, doDia.filter((e) => e.tipo === k).length]));
  // Projeção: o ritmo de hoje aplicado ao que ontem fez no resto do dia (sem ontem, extrapola pelo expediente).
  const ritmo = ontemAteAgora ? hoje.total / ontemAteAgora : null;
  const projecao = ritmo != null ? r1(Math.max(hoje.total, ontem.total * ritmo)) : r1(hAgora > 8 ? hoje.total * Math.max(1, 10 / Math.min(10, hAgora - 8)) : hoje.total);
  return {
    agora: agora.toISOString(), hora: Math.round(hAgora * 100) / 100, hoje: hoje.pts, ontem: ontem.pts, total: hoje.total, ontem_total: ontem.total,
    ontem_mesma_hora: ontemAteAgora, projecao, contagem, pessoas_ativas: new Set(doDia.map((e) => e.m)).size,
    feed: doDia.slice(-40).reverse().map((e) => ({ id: e.id, tipo: e.tipo, at: e.at, card: e.card, cid: e.cid, pessoa: nome(e.m, e.mn), trello_id: e.m, autor: e.autor || null, peso: cfg.pesos?.[e.tipo] ?? 0 })),
  };
}
