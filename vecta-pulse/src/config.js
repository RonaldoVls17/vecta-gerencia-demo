// Configuração de cada empresa (guardada em empresas.config como JSON).
import { erro, limpar } from "./util.js";

// Tipo de cada coluna do quadro: o que significa um card estar nela.
export const TIPOS_COLUNA = {
  fila: "Fila / entrada",
  producao: "Em produção",
  revisao: "Revisão / aprovação",
  publicado: "Publicado / entregue",
  revalidacao: "Revalidação",
  concluido: "Concluído / arquivo",
  ignorar: "Ignorar",
};
// Entregas reconhecidas e o peso padrão de cada uma na produção ponderada.
export const ENTREGAS = {
  criado: { rotulo: "Criados", ajuda: "Card chegou na coluna de entrega da criação" },
  publicado: { rotulo: "Publicados", ajuda: "Card chegou na coluna de publicado (criado pela mesma pessoa)" },
  publicado_terceiros: { rotulo: "Publicados de outros", ajuda: "Publicou um card criado por outra pessoa" },
  aprovado: { rotulo: "Revisões aprovadas", ajuda: "Tirou o card da revisão para frente" },
  devolvido: { rotulo: "Revisões devolvidas", ajuda: "Tirou o card da revisão para trás (correção)" },
  revalidado: { rotulo: "Revalidações", ajuda: "Comentou e pôs prazo futuro no mesmo dia" },
};
export function configPadrao() {
  return {
    fuso_min: -180,
    quadro: null,
    colunas: {},
    regras: { criado: null, publicado: null, revisao: null, revalidacao: true },
    pesos: { criado: 1, publicado: 1, publicado_terceiros: 0.6, aprovado: 0.5, devolvido: 0.5, revalidado: 0.6 },
    meta_dia: 12,
    venda_dias: 7,
    ml: { ativo: false, seller_id: null, apelido: null },
  };
}

const num = (v, lo, hi) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : null; };

// Aplica uma alteração vinda da tela, validando tudo contra as colunas do quadro.
export function mesclarConfig(atual, mudanca) {
  const cfg = { ...configPadrao(), ...atual };
  if (mudanca.colunas && typeof mudanca.colunas === "object") {
    for (const [id, c] of Object.entries(mudanca.colunas)) {
      if (!cfg.colunas[id]) continue;
      const tipo = TIPOS_COLUNA[c.tipo] ? c.tipo : cfg.colunas[id].tipo;
      const sla = c.sla_h === null || c.sla_h === "" ? null : num(c.sla_h, 1, 24 * 90);
      cfg.colunas[id] = { ...cfg.colunas[id], tipo, sla_h: sla };
    }
  }
  if (mudanca.regras) {
    const ok = (v) => (v === null || v === "" ? null : cfg.colunas[v] ? v : erro(400, "Coluna desconhecida nas regras."));
    cfg.regras = {
      criado: "criado" in mudanca.regras ? ok(mudanca.regras.criado) : cfg.regras.criado,
      publicado: "publicado" in mudanca.regras ? ok(mudanca.regras.publicado) : cfg.regras.publicado,
      revisao: "revisao" in mudanca.regras ? ok(mudanca.regras.revisao) : cfg.regras.revisao,
      revalidacao: "revalidacao" in mudanca.regras ? Boolean(mudanca.regras.revalidacao) : cfg.regras.revalidacao,
    };
  }
  if (mudanca.pesos) {
    const p = { ...cfg.pesos };
    for (const k of Object.keys(ENTREGAS)) if (k in mudanca.pesos) p[k] = num(mudanca.pesos[k], 0, 10) ?? p[k];
    cfg.pesos = p;
  }
  if ("meta_dia" in mudanca) cfg.meta_dia = num(mudanca.meta_dia, 0, 1000) ?? cfg.meta_dia;
  if ("venda_dias" in mudanca) cfg.venda_dias = Math.round(num(mudanca.venda_dias, 1, 30) ?? cfg.venda_dias);
  if (mudanca.ml && "ativo" in mudanca.ml) cfg.ml = { ...cfg.ml, ativo: Boolean(mudanca.ml.ativo) };
  return cfg;
}

// Sugere o tipo de cada coluna pelo nome (o administrador confere e ajusta).
export function sugerirTipo(nome) {
  const n = String(nome || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  if (/revalid/.test(n)) return "revalidacao";
  if (/audi|revis|aprova|conferen|qualidade|valida/.test(n)) return "revisao";
  if (/publica|complet|no ar|ativo|entregue|finaliz|pronto/.test(n)) return "publicado";
  if (/conclu|arquiv|feito|done/.test(n)) return "concluido";
  if (/fila|backlog|entrada|a fazer|todo|para anunciar|pendente/.test(n)) return "fila";
  return "producao";
}

// Ao escolher o quadro: monta as colunas e sugere as regras.
export function colunasDoQuadro(listas, atual = {}) {
  const colunas = {};
  const ordenadas = Object.entries(listas).filter(([, l]) => !l.closed).sort((a, b) => a[1].pos - b[1].pos);
  for (const [id, l] of ordenadas) {
    const antes = atual[id];
    colunas[id] = { nome: limpar(l.name, 80), pos: l.pos, tipo: antes?.tipo || sugerirTipo(l.name), sla_h: antes?.sla_h ?? null };
  }
  const primeira = (tipo) => ordenadas.find(([id]) => colunas[id].tipo === tipo)?.[0] || null;
  return { colunas, regras: { criado: primeira("revisao") || primeira("publicado"), publicado: primeira("publicado"), revisao: primeira("revisao"), revalidacao: true } };
}
