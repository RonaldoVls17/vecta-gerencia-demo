// Gera a demonstração pública do Gerência, em duas páginas autossuficientes (HTML único cada):
//   docs/index.html          vitrine: página única no estilo painel de observabilidade
//   docs/sistema/index.html  o sistema completo (23 telas) em modo demonstração
// As duas usam o mesmo mock do sistema (src/mock.js), executado no navegador: sem backend.
//
// Uso:
//   npm install
//   npm run build                                   (lê o projeto indicado em limpeza.local.mjs e grava em docs/)
//   node build.mjs --projeto C:\caminho\do\gerencia --saida docs
//   node build.mjs --tema vecta                     (sistema completo com o tema escuro da VECTA)
// Precisa de limpeza.local.mjs (fora do Git): veja limpeza.exemplo.mjs.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";
import { trocarCores, aplicarTema, scriptGraficos } from "./tema-vecta.mjs";

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const arg = (nome, padrao) => { const i = process.argv.indexOf("--" + nome); return i > 0 ? process.argv[i + 1] : padrao; };
const SAIDA = path.resolve(AQUI, arg("saida", "docs"));
// Visual do sistema completo: original (claro, padrão) | vecta (escuro)
const TEMA = arg("tema", "original");

// Marca exibida no sistema completo (troque aqui se quiser outro nome)
const MARCA = {
  titulo: "VECTA Gerência · Sistema completo (demonstração)",
  nome: "VECTA Gerência",
  sigla: "VG",
  sub: "Mercado Livre · Autopeças",
  rodape: "Demonstração · VECTA",
};

// Textos reais a trocar e a barrar: ficam em limpeza.local.mjs, fora do Git
const arqLimpeza = path.join(AQUI, "limpeza.local.mjs");
if (!fs.existsSync(arqLimpeza)) throw new Error("Falta limpeza.local.mjs: copie limpeza.exemplo.mjs e preencha com os textos reais.");
const LOCAL = await import(pathToFileURL(arqLimpeza).href);
const { CABECALHO, BANCO, LIMPEZA, PROIBIDOS } = LOCAL;
const PROJETO = path.resolve(AQUI, arg("projeto", LOCAL.PROJETO || "../gerencia"));
if (!fs.existsSync(path.join(PROJETO, "src", "mock.js"))) throw new Error("Projeto do Gerência não encontrado em " + PROJETO + " (use --projeto).");

const mockPath = path.join(PROJETO, "src", "mock.js");
const pluginMock = {
  name: "mock-demo",
  setup(b) {
    b.onResolve({ filter: /^@gerencia\/mock$/ }, () => ({ path: mockPath }));
    b.onLoad({ filter: /[\\/]src[\\/]mock\.js$/ }, () => {
      let c = fs.readFileSync(mockPath, "utf8");
      for (const [de, para] of LIMPEZA) c = c.split(de).join(para);
      return { contents: c, loader: "js", resolveDir: path.dirname(mockPath) };
    });
  },
};
const empacotar = async (entrada) => (await build({
  entryPoints: [path.join(AQUI, entrada)], bundle: true, write: false, format: "iife",
  platform: "browser", target: "es2020", minify: true, legalComments: "none", plugins: [pluginMock],
})).outputFiles[0].text;
const inline = (js) => js.replace(/<\/script/gi, "<\\/script").replace(/<!--/g, "<\\!--");

function conferir(html, nome) {
  for (const p of PROIBIDOS) {
    const m = html.match(p);
    if (m) throw new Error(`Sobrou dado real em ${nome}: "${m[0]}" … ${html.slice(Math.max(0, m.index - 80), m.index + 80)}`);
  }
}
function gravar(arquivo, html) {
  fs.mkdirSync(path.dirname(arquivo), { recursive: true });
  fs.writeFileSync(arquivo, html);
  console.log(`ok  ${path.relative(process.cwd(), arquivo)}  (${(html.length / 1024).toFixed(0)} KB)`);
}

// ---------------------------------------------------------------- sistema completo
async function sistema() {
  const src = (f) => pathToFileURL(path.join(PROJETO, "src", f)).href;
  const { default: worker } = await import(src("index.js"));
  const { CHART_JS } = await import(src("chartjsLib.js"));
  let html = await (await worker.fetch(new Request("http://x/"), { MOCK_MODE: "true" })).text();
  if (TEMA === "vecta") html = trocarCores(html); // antes de embutir bibliotecas: só o código do sistema

  const troca = (de, para) => {
    if (!html.includes(de)) throw new Error("Trecho não encontrado na página (o frontend mudou?): " + de.slice(0, 70));
    html = html.split(de).join(para);
  };
  troca(CABECALHO.titulo, `<title>${MARCA.titulo}</title>`);
  troca(CABECALHO.marca, `<div class="sb-logo">${MARCA.sigla}</div><div><b>${MARCA.nome}</b><span>${MARCA.sub}</span></div>`);
  troca(CABECALHO.rodape, `<div class="sb-foot">${MARCA.rodape}</div>`);
  troca("🧪 MODO DEMONSTRAÇÃO — dados fictícios. Nada aqui vem do Mercado Livre nem da Citel.",
    "🧪 MODO DEMONSTRAÇÃO — loja e números fictícios. Explore à vontade: nada é gravado. " +
    `<a href="../index.html" style="color:inherit;text-decoration:underline;font-weight:600">← Voltar para a visão geral</a>`);

  if (TEMA === "vecta") html = aplicarTema(html);
  const graficos = TEMA === "vecta" ? `<script>${inline(scriptGraficos)}</script>` : "";
  html = html.replace(/<script src="\/vendor\/chart-[\d.]+\.js"><\/script>/, () => `<script>${inline(CHART_JS)}</script>${graficos}`);
  if (/src="\/vendor\//.test(html)) throw new Error("Ainda há referência a /vendor/ na página.");
  const camada = inline(await empacotar("demo-entry.js"));
  html = html.replace(/<head>/i, () => `<head>\n<meta name="robots" content="noindex">\n<script>${camada}</script>`);
  html = html.split(BANCO[0]).join(BANCO[1]);
  conferir(html, "sistema");
  gravar(path.join(SAIDA, "sistema", "index.html"), html);
}

// ---------------------------------------------------------------- vitrine
async function vitrine() {
  const dir = path.join(AQUI, "vitrine");
  let html = fs.readFileSync(path.join(dir, "vitrine.html"), "utf8");
  const css = fs.readFileSync(path.join(dir, "vitrine.css"), "utf8");
  const logo = fs.readFileSync(path.join(AQUI, "assets", "vecta-logo-claro.svg"), "utf8");
  const js = await empacotar("vitrine/vitrine.js");
  html = html.replace("/*CSS*/", () => css).replace("<!--LOGO-->", () => logo).replace("/*JS*/", () => inline(js));
  html = html.split(BANCO[0]).join(BANCO[1]);
  conferir(html, "vitrine");
  gravar(path.join(SAIDA, "index.html"), html);
}

await vitrine();
await sistema();
fs.writeFileSync(path.join(SAIDA, ".nojekyll"), ""); // GitHub Pages: servir os arquivos como estão
