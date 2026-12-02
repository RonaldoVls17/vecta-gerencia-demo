// Modelo de limpeza.local.mjs (este arquivo vai para o Git; o .local NÃO vai).
// Copie para limpeza.local.mjs e preencha com os textos reais do seu sistema.

// Pasta do projeto do Gerência (onde fica src/mock.js), relativa a este repositório
export const PROJETO = "../gerencia";

// Cabeçalho do frontend original (src/frontend.js) que é trocado pela marca da demo
export const CABECALHO = {
  titulo: "<title>NOME DO SISTEMA</title>",
  marca: '<div class="sb-logo">XX</div><div><b>NOME DO SISTEMA</b><span>Mercado Livre · Autopeças</span></div>',
  rodape: '<div class="sb-foot">NOME DO CLIENTE · VECTA</div>',
};
// Nome do banco D1 que aparece nas mensagens do sistema: [original, neutro]
export const BANCO = ["nome-do-banco-db", "gerencia-db"];
// Pares [texto real no mock, texto neutro]
export const LIMPEZA = [
  ["Nome de um concorrente real", "Autopeças Exemplo"],
];
// Se qualquer um destes aparecer numa página gerada, o build e os testes param
export const PROIBIDOS = [/NomeDoCliente/i];
