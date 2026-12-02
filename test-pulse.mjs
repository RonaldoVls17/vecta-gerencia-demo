// Testa a API de demonstração do VECTA Pulse (a mesma que roda no navegador em docs/pulse).
//   PULSE_DIR=/caminho/do/vecta-pulse node test-pulse.mjs      (padrão: ../vecta-pulse; sem ele, só confere os arquivos gerados)
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const RAIZ = path.dirname(fileURLToPath(import.meta.url));
const PULSE = path.resolve(RAIZ, process.env.PULSE_DIR || "../vecta-pulse");
const DOCS = path.join(RAIZ, "docs", "pulse");
let ok = 0;
const t = async (nome, fn) => { try { await fn(); ok++; console.log("  ✓", nome); } catch (e) { console.log("  ✗", nome, "\n   ", e.message); process.exitCode = 1; } };

await t("arquivos gerados em docs/pulse, sem caminho absoluto nem dado real", () => {
  for (const f of ["index.html", "app.js", "tv.html", "tv.js", "pulse.css", "img/vecta-logo.svg"]) assert.ok(fs.existsSync(path.join(DOCS, f)), f);
  const html = fs.readFileSync(path.join(DOCS, "index.html"), "utf8");
  assert.match(html, /src="app.js"/); assert.match(html, /href="pulse.css"/);
  for (const f of ["index.html", "app.js", "tv.html", "tv.js"]) {
    const txt = fs.readFileSync(path.join(DOCS, f), "utf8");
    assert.ok(!/duarte/i.test(txt), `dado real em ${f}`); assert.ok(!/(src|href)="\/(js|css|img)\//.test(txt), `caminho absoluto em ${f}`);
  }
  assert.ok(fs.readFileSync(path.join(DOCS, "app.js"), "utf8").includes("vectaconsultoria.com.br"));
});

if (!fs.existsSync(path.join(PULSE, "src", "leitura.js"))) {
  console.log(`  (projeto vecta-pulse não encontrado em ${PULSE}: testes da API de demonstração pulados)`);
} else {
  const r = await build({ entryPoints: [path.join(RAIZ, "pulse/demo-api.js")], bundle: true, format: "esm", platform: "neutral", write: false,
    plugins: [{ name: "p", setup(b) { b.onResolve({ filter: /^PULSE\// }, (a) => ({ path: path.join(PULSE, a.path.slice(6)) })); } }] });
  globalThis.location = new URL("https://exemplo.github.io/vecta-gerencia-demo/pulse/");
  const fora = [];
  globalThis.fetch = async (u) => { fora.push(String(u)); return new Response("ok"); };
  await import("data:text/javascript;base64," + Buffer.from(r.outputFiles[0].text).toString("base64"));
  const get = async (u, init) => { const x = await fetch(u, init); return { status: x.status, j: await x.json() }; };

  await t("sessão de demonstração e configuração somente leitura", async () => {
    const eu = await get("/api/eu");
    assert.equal(eu.j.empresa.demo, true); assert.equal(eu.j.usuario.papel, "demo"); assert.equal(eu.j.empresa.configurado, true);
    const c = await get("/api/config");
    assert.equal(c.j.pessoas.length, 7); assert.equal(c.j.papel, "demo");
    assert.equal((await get("/api/config", { method: "POST", body: "{}" })).status, 403);
    assert.equal((await get("/api/sair", { method: "POST" })).status, 200);
  });
  await t("painel, pessoa, vendas, ao vivo, rastro do card e TV", async () => {
    for (const per of ["hoje", "semana", "30d", "mes", "mes_passado"]) {
      const p = await get(`/vecta-gerencia-demo/api/painel?periodo=${per}`);
      assert.equal(p.status, 200, per); assert.ok(p.j.pessoas.length && p.j.saude && p.j.fluxo.cards, per);
    }
    const p = (await get("/api/painel?periodo=30d")).j;
    assert.ok(p.time.contagem.criado > 300); assert.ok(p.fluxo.cards.length > 10);
    const pes = await get(`/api/pessoa/${p.pessoas[0].trello_id}?periodo=30d`);
    assert.equal(pes.status, 200); assert.ok(pes.j.entregas.length && pes.j.entregas[0].cid);
    assert.equal((await get("/api/pessoa/ninguem?periodo=30d")).status, 404);
    const v = await get("/api/vendas?periodo=30d"); assert.ok(v.j.linhas.length > 50 && v.j.ml.ativo);
    const av = await get("/api/aovivo"); assert.ok(Array.isArray(av.j.hoje) && Array.isArray(av.j.feed));
    const card = await get(`/api/card/${p.fluxo.cards[0].id}`); assert.equal(card.status, 200); assert.ok(card.j.estadias.length);
    const tv = await get("/api/tv?k=demo"); assert.equal(tv.j.empresa, "Loja Demonstração");
  });
  await t("nada sai do navegador além de arquivos estáticos", async () => {
    await fetch("pulse.css"); assert.deepEqual(fora.map((u) => u.replace(/.*\//, "")), ["pulse.css"]);
  });
}
console.log(`\n${ok} testes passaram`);
