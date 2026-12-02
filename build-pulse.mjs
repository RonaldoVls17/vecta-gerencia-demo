// Gera a demonstração estática do VECTA Pulse em docs/pulse/ (GitHub Pages), a partir do projeto vecta-pulse.
//   PULSE_DIR=/caminho/do/vecta-pulse npm run build:pulse      (padrão: ../vecta-pulse)
// O app e o painel de TV são empacotados com a API de demonstração (pulse/demo-api.js), que roda no navegador.
import { build } from "esbuild";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = path.dirname(fileURLToPath(import.meta.url));
const PULSE = path.resolve(RAIZ, process.env.PULSE_DIR || "../vecta-pulse");
const SAIDA = path.join(RAIZ, "docs", "pulse");
if (!fs.existsSync(path.join(PULSE, "src", "leitura.js"))) {
  console.error(`Não achei o projeto vecta-pulse em ${PULSE}. Use PULSE_DIR=/caminho/do/vecta-pulse npm run build:pulse`);
  process.exit(1);
}
const SITE = "https://vectaconsultoria.com.br/";

// Ajustes que só fazem sentido na demonstração estática (cada um precisa existir no código; senão o build para).
const AJUSTES = {
  "public/js/app.js": [
    ['<a href="/criar-conta">Criar conta com o meu Trello →</a>', `<a href="${SITE}" target="_blank" rel="noopener">Quero o Pulse na minha empresa →</a>`],
    ['location.href = S.eu?.empresa.demo ? "/" : "/entrar";', `location.href = "${SITE}";`],
    ["const link = `${location.origin}/tv?k=${encodeURIComponent(c.tv)}`;", "const link = new URL(`tv.html?k=${encodeURIComponent(c.tv)}`, location.href).href;"],
  ],
  "public/js/tv.js": [['src="/img/vecta-logo.svg"', 'src="img/vecta-logo.svg"']],
};
const plugin = {
  name: "pulse",
  setup(b) {
    b.onResolve({ filter: /^PULSE\// }, (a) => ({ path: path.join(PULSE, a.path.slice(6)) }));
    b.onResolve({ filter: /^\/js\// }, (a) => ({ path: path.join(PULSE, "public", a.path) }));
    b.onLoad({ filter: /\.js$/ }, (a) => {
      let txt = fs.readFileSync(a.path, "utf8");
      const rel = path.relative(PULSE, a.path).split(path.sep).join("/");
      for (const [de, para] of AJUSTES[rel] || []) {
        if (!txt.includes(de)) throw new Error(`Ajuste não encontrado em ${rel}: ${de.slice(0, 60)}`);
        txt = txt.split(de).join(para);
      }
      return { contents: txt, loader: "js" };
    });
  },
};

fs.rmSync(SAIDA, { recursive: true, force: true });
fs.mkdirSync(path.join(SAIDA, "img"), { recursive: true });
for (const [entrada, saida] of [["pulse/entrada-app.js", "app.js"], ["pulse/entrada-tv.js", "tv.js"]]) {
  await build({ entryPoints: [path.join(RAIZ, entrada)], bundle: true, format: "esm", platform: "browser", target: "es2022", minify: true,
    legalComments: "none", outfile: path.join(SAIDA, saida), plugins: [plugin], logLevel: "warning" });
}
const html = (arq, troca) => {
  let t = fs.readFileSync(path.join(PULSE, "public", arq), "utf8");
  for (const [de, para] of troca) { if (!t.includes(de)) throw new Error(`Não achei "${de}" em ${arq}`); t = t.split(de).join(para); }
  return t;
};
fs.writeFileSync(path.join(SAIDA, "index.html"), html("app.html", [
  ["<title>VECTA Pulse</title>", "<title>VECTA Pulse · Demonstração</title>"],
  ['href="/css/pulse.css"', 'href="pulse.css"'], ["/img/vecta-logo.svg", "img/vecta-logo.svg"], ['src="/js/app.js"', 'src="app.js"'],
]));
fs.writeFileSync(path.join(SAIDA, "tv.html"), html("tv.html", [["/img/vecta-logo.svg", "img/vecta-logo.svg"], ['src="/js/tv.js"', 'src="tv.js"']]));
fs.copyFileSync(path.join(PULSE, "public", "css", "pulse.css"), path.join(SAIDA, "pulse.css"));
fs.copyFileSync(path.join(PULSE, "public", "img", "vecta-logo.svg"), path.join(SAIDA, "img", "vecta-logo.svg"));

// Conferências: nada de dado real nem caminho absoluto que quebre no GitHub Pages.
for (const f of fs.readdirSync(SAIDA).filter((x) => /\.(js|html|css)$/.test(x))) {
  const t = fs.readFileSync(path.join(SAIDA, f), "utf8");
  if (/duarte/i.test(t)) throw new Error(`Sobrou dado real em ${f}`);
  if (/(src|href)="\/(js|css|img)\//.test(t)) throw new Error(`Caminho absoluto em ${f}`);
}
const kb = (f) => (fs.statSync(path.join(SAIDA, f)).size / 1024).toFixed(0) + " KB";
console.log(`docs/pulse pronto: index.html, app.js (${kb("app.js")}), tv.html, tv.js (${kb("tv.js")}), pulse.css`);
