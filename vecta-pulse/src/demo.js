// Empresa de demonstração: quadro, pessoas e ~90 dias de histórico fictícios, gerados em memória
// (mesma semente o dia todo; as ações de hoje aparecem conforme o horário passa).
import { hashSenha } from "./cripto.js";
import { configPadrao } from "./config.js";
import { novoId, tokenAleatorio, DIA, diaChave, deChave, diaUtil } from "./util.js";

const L = { fila: "dl_fila", cri: "dl_cri", aj: "dl_aj", rev: "dl_rev", apr: "dl_apr", pub: "dl_pub", reval: "dl_reval", conc: "dl_conc" };
const COLUNAS = {
  [L.fila]: { nome: "Produtos para anunciar", pos: 1000, tipo: "fila", sla_h: null },
  [L.cri]: { nome: "Em criação", pos: 2000, tipo: "producao", sla_h: 24 },
  [L.aj]: { nome: "Ajustes", pos: 2500, tipo: "producao", sla_h: 24 },
  [L.rev]: { nome: "Revisão", pos: 3000, tipo: "revisao", sla_h: 8 },
  [L.apr]: { nome: "Aprovado para publicar", pos: 3500, tipo: "producao", sla_h: 24 },
  [L.pub]: { nome: "Publicado", pos: 5000, tipo: "publicado", sla_h: null },
  [L.reval]: { nome: "Revalidar", pos: 6000, tipo: "revalidacao", sla_h: 72 },
  [L.conc]: { nome: "Concluído", pos: 7000, tipo: "concluido", sla_h: null },
};
export const PESSOAS_DEMO = [
  { m: "dm_ana", nome: "Ana Ribeiro", funcao: "Criação", meta: 9, ritmo: 1.15, erro: 0.12 },
  { m: "dm_bruno", nome: "Bruno Tavares", funcao: "Criação", meta: 9, ritmo: 0.95, erro: 0.22 },
  { m: "dm_carla", nome: "Carla Mendes", funcao: "Criação", meta: 9, ritmo: 1.05, erro: 0.08 },
  { m: "dm_diego", nome: "Diego Prado", funcao: "Criação", meta: 9, ritmo: 0.8, erro: 0.3 },
  { m: "dm_elisa", nome: "Elisa Fonseca", funcao: "Revisão", meta: 14 },
  { m: "dm_fabio", nome: "Fábio Nunes", funcao: "Revalidação", meta: 5, ritmo: 1.1 },
  { m: "dm_gabriel", nome: "Gabriel Lopes", funcao: "Revalidação", meta: 5, ritmo: 0.85 },
];
const PRODUTOS = ["Kit Embreagem", "Pastilha de Freio Dianteira", "Amortecedor Traseiro", "Filtro de Óleo", "Correia Dentada", "Bomba d'Água",
  "Vela de Ignição", "Radiador", "Sensor de Oxigênio", "Disco de Freio", "Junta do Cabeçote", "Bobina de Ignição", "Terminal de Direção",
  "Bieleta", "Coxim do Motor", "Cabo de Vela", "Termostato", "Rolamento de Roda", "Bandeja de Suspensão", "Kit Correia Poly V"];
const CARROS = ["Gol G5", "Onix 1.0", "HB20 1.6", "Palio Fire", "Corolla 2.0", "Civic 1.8", "Uno Way", "Fiesta 1.6", "Sandero 1.0", "Strada 1.4", "Saveiro G6", "Celta 1.0"];

function rng(semente) { let s = semente >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const hashTexto = (t) => { let h = 2166136261; for (const c of t) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };

let cache = null; // { dia, dados }
export function configDemo() {
  return { ...configPadrao(), quadro: { id: "demo", nome: "Anúncios · Loja Demonstração", short: "demo" }, colunas: COLUNAS,
    regras: { criado: L.rev, publicado: L.pub, revisao: L.rev, revalidacao: true }, meta_dia: 9,
    ml: { ativo: true, seller_id: "000", apelido: "LOJA.DEMONSTRACAO" } };
}

// Gera tudo do dia (até 23:59); quem usa filtra por "agora".
function gerar(agora) {
  const off = -180, hojeK = diaChave(agora, off);
  const r = rng(hashTexto(hojeK));
  const acoes = [], vendas = [], cards = new Map();
  let seq = 0;
  const pessoa = (m) => PESSOAS_DEMO.find((p) => p.m === m);
  const act = (t, at, m, card, extra = {}) => {
    acoes.push({ id: `da${++seq}`, t, at: new Date(at).toISOString(), m, mn: pessoa(m)?.nome || "Gestão", cid: card.id, cn: card.nome, cs: card.short, ...extra });
  };
  const mover = (at, m, card, para) => { act("updateCard", at, m, card, { lb: card.lista, la: para }); card.lista = para; card.mov = new Date(at).toISOString(); };
  const novoCard = (nome, lista, at) => { const id = `dc${cards.size + 1}`; const c = { id, nome, short: `d${(cards.size + 1).toString(36)}`, lista, mov: new Date(at).toISOString() }; cards.set(id, c); return c; };
  const nomeProduto = () => `${PRODUTOS[Math.floor(r() * PRODUTOS.length)]} ${CARROS[Math.floor(r() * CARROS.length)]}${r() < 0.3 ? " Original" : ""}`;
  const publicar = (tp, quem, card, criador) => {
    mover(tp, quem, card, L.pub);
    const item_criado = new Date(tp + (3 + r() * 20) * 60000).toISOString();
    const chance = 0.5 + (criador.ritmo - 0.8) * 0.4 - (criador.erro ?? 0.15) * 0.5;
    const vende = r() < chance;
    vendas.push({ card_id: card.id, card_nome: card.nome, criador_id: criador.m, publicado_em: new Date(tp).toISOString(), item_id: `MLB${4100000000 + seq}`,
      item_titulo: card.nome, item_criado, score: 0.9, primeira_venda: vende ? new Date(new Date(item_criado).getTime() + (2 + r() * 150) * 3600000).toISOString() : null });
  };
  const hora = (dia, h, mi = 0) => deChave(dia, off).getTime() + (h * 60 + mi) * 60000;
  const horario = (dia, de = 8, ate = 17.5) => hora(dia, de + r() * (ate - de));

  // Estoque de anúncios antigos para revalidar.
  const antigos = Array.from({ length: 260 }, () => novoCard(nomeProduto(), L.reval, agora.getTime() - 120 * DIA));
  let pAntigo = 0;
  const filaDeRevisao = []; // { card, criador, pronto }
  const emCriacao = [];     // começados e não terminados no dia: terminam na manhã seguinte
  const paraPublicar = [];  // aprovados que ficaram para publicar no dia seguinte
  const filaReval = [];     // anúncios antigos separados pela gestão para revalidar
  const dias = [];
  for (let k = 92; k >= 0; k--) dias.push(diaChave(new Date(agora.getTime() - k * DIA), off));

  for (const dia of dias) {
    if (!diaUtil(dia)) continue;
    const ruim = r() < 0.08; // alguns dias fracos
    // Gestão abastece a fila logo cedo.
    const fila = Array.from({ length: 36 }, () => { const c = novoCard(nomeProduto(), L.fila, hora(dia, 7, 30)); act("createCard", hora(dia, 7, 30 + r() * 20), "dm_gestao", c, { la: L.fila }); return c; });
    let iFila = 0;
    // O que ficou do dia anterior termina cedo.
    for (const it of emCriacao.splice(0)) { const t = hora(dia, 8, 10 + r() * 50); mover(t, it.criador.m, it.card, L.rev); filaDeRevisao.push({ card: it.card, criador: it.criador, pronto: t }); }
    for (const it of paraPublicar.splice(0)) { const t = hora(dia, 8, 30 + r() * 90); publicar(t, it.quem, it.card, it.criador); }
    // Criação: cada pessoa cria alguns anúncios.
    for (const p of PESSOAS_DEMO.filter((x) => x.funcao === "Criação")) {
      const n = Math.max(1, Math.round((5 + r() * 4) * p.ritmo * (ruim ? 0.6 : 1)));
      let t = hora(dia, 8, r() * 40);
      for (let i = 0; i < n && iFila < fila.length; i++) {
        const c = fila[iFila++];
        mover(t, p.m, c, L.cri);
        if (r() < 0.6) act("commentCard", t + 20 * 60000, p.m, c);
        t += (35 + r() * 55) * 60000 / p.ritmo;
        if (t > hora(dia, 18)) { emCriacao.push({ card: c, criador: p }); break; }
        mover(t, p.m, c, L.rev);
        filaDeRevisao.push({ card: c, criador: p, pronto: t });
        t += (5 + r() * 15) * 60000;
      }
    }
    // Revisão: Elisa revisa ao longo do dia (alguns ficam para o dia seguinte).
    const elisa = "dm_elisa";
    filaDeRevisao.sort((a, b) => a.pronto - b.pronto);
    let tr = hora(dia, 9);
    const pendentes = filaDeRevisao.splice(0);
    for (const item of pendentes) {
      const { card, criador } = item;
      tr = Math.max(tr, item.pronto + 30 * 60000) + (8 + r() * 18) * 60000;
      if (tr > hora(dia, 17, 45)) { filaDeRevisao.push(item); continue; }
      if (r() < (criador.erro ?? 0.15) && !card.voltou) {
        mover(tr, elisa, card, L.aj); act("commentCard", tr + 60000, elisa, card); card.voltou = true;
        const tc = tr + (40 + r() * 120) * 60000;
        if (tc < hora(dia, 18)) { mover(tc, criador.m, card, L.rev); filaDeRevisao.push({ card, criador, pronto: tc }); }
        else filaDeRevisao.push({ card, criador, pronto: hora(dia, 8) + DIA, ajuste: true });
        continue;
      }
      mover(tr, elisa, card, L.apr);
      // Publicação: normalmente quem criou; às vezes a revisão publica.
      const quem = r() < 0.18 ? elisa : criador.m;
      const tp = tr + (20 + r() * 150) * 60000;
      if (tp < hora(dia, 18, 30)) publicar(tp, quem, card, criador);
      else paraPublicar.push({ quem, card, criador });
    }
    // Ajustes que ficaram para o dia seguinte voltam para a revisão.
    for (const it of filaDeRevisao.filter((x) => x.ajuste)) { it.ajuste = false; const tc = hora(dia, 8, 30 + r() * 60); if (it.card.lista === L.aj) mover(tc, it.criador.m, it.card, L.rev); it.pronto = tc; }
    // Revalidação: a gestão separa ~13 anúncios antigos de manhã; a equipe comenta, põe prazo e conclui (fila por ordem de chegada).
    for (let i = 0; i < 13; i++) { const c = antigos[pAntigo++ % antigos.length]; mover(hora(dia, 7, 40 + i), "dm_gestao", c, L.reval); filaReval.push(c); }
    for (const p of PESSOAS_DEMO.filter((x) => x.funcao === "Revalidação")) {
      const n = Math.round((5 + r() * 5) * p.ritmo * (ruim ? 0.6 : 1));
      let t = hora(dia, 8, 20 + r() * 50);
      for (let i = 0; i < n && filaReval.length; i++) {
        const c = filaReval.shift();
        act("commentCard", t, p.m, c);
        act("updateCard", t + 4 * 60000, p.m, c, { dc: 1, due: new Date(t + 30 * DIA).toISOString() });
        mover(t + 6 * 60000, p.m, c, L.conc);
        t += (30 + r() * 40) * 60000 / p.ritmo;
        if (t > hora(dia, 17, 30)) break;
      }
    }
  }
  // Alguns cards "esquecidos" para o painel de parados.
  return { acoes: acoes.sort((a, b) => a.at.localeCompare(b.at)), cards: [...cards.values()], vendas };
}

export function dadosDemo(agora = new Date()) {
  const dia = diaChave(agora, -180);
  if (!cache || cache.dia !== dia) cache = { dia, dados: gerar(agora) };
  const iso = agora.toISOString();
  const { acoes, cards, vendas } = cache.dados;
  const visiveis = acoes.filter((a) => a.at <= iso);
  // Retrato atual: a coluna de cada card é a da última movimentação já acontecida.
  const ondeEsta = new Map();
  for (const a of visiveis) if (a.la) ondeEsta.set(a.cid, { lista: a.la, at: a.at });
  const abertos = [];
  for (const c of cards) {
    const o = ondeEsta.get(c.id); const lista = o?.lista || null;
    if (!lista || lista === L.conc) continue;
    if (lista === L.pub && o && new Date(agora) - new Date(o.at) > 10 * DIA) continue; // publicados antigos saem do quadro
    if (lista === L.fila && o && new Date(agora) - new Date(o.at) > 4 * DIA) continue;  // fila antiga é arquivada
    abertos.push({ id: c.id, nome: c.nome, short: c.short, lista, membros: [], ultima_atividade: o?.at || new Date(agora.getTime() - 40 * DIA).toISOString(), prazo: null });
  }
  return {
    acoes: visiveis,
    cards: abertos,
    vendas: vendas.filter((v) => v.publicado_em <= iso).map((v) => ({ ...v, primeira_venda: v.primeira_venda && v.primeira_venda <= iso ? v.primeira_venda : null })),
  };
}

// Cria (uma vez) a empresa e o usuário da demonstração.
export async function garantirDemo(env) {
  const e = await env.DB.prepare("SELECT id FROM empresas WHERE demo = 1 LIMIT 1").first();
  if (e) return e.id;
  const id = "emp_demo", agora = new Date().toISOString();
  const stmts = [
    env.DB.prepare("INSERT OR IGNORE INTO empresas (id, nome, criado_em, plano, demo, config, tv_token) VALUES (?, 'Loja Demonstração', ?, 'demo', 1, ?, ?)")
      .bind(id, agora, JSON.stringify(configDemo()), "demo-" + tokenAleatorio(10)),
    env.DB.prepare("INSERT OR IGNORE INTO usuarios (id, empresa_id, nome, email, senha_hash, papel, criado_em) VALUES (?, ?, 'Visitante', 'demo@vecta.invalid', ?, 'demo', ?)")
      .bind(novoId("usr_"), id, await hashSenha(tokenAleatorio(24), 1000), agora),
    ...PESSOAS_DEMO.map((p) => env.DB.prepare("INSERT OR IGNORE INTO pessoas (id, empresa_id, trello_id, nome, funcao, meta_dia) VALUES (?, ?, ?, ?, ?, ?)")
      .bind(novoId("pes_"), id, p.m, p.nome, p.funcao, p.meta)),
  ];
  await env.DB.batch(stmts);
  return id;
}
