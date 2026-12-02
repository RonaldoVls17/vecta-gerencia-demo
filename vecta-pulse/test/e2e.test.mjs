// Teste de ponta a ponta do Worker: cadastro, login, isolamento entre empresas, Trello, sincronização,
// métricas, Mercado Livre, painel de TV, demonstração e permissões. Roda com: npm test
import assert from "node:assert/strict";
import worker from "../src/index.js";
import { ambiente, trelloFalso, mlFalso, instalarFetchFalso, TOKEN_TRELLO } from "./apoio.mjs";
import { configDemo } from "../src/demo.js";

const ORIGEM = "https://pulse.teste";
const env = ambiente({ ML_CLIENT_ID: "app-ml", ML_CLIENT_SECRET: "segredo-ml" });
const trello = trelloFalso();
const ml = mlFalso(trello.d);
const restaurar = instalarFetchFalso(trello, ml);

const pendentes = [];
const ctx = { waitUntil: (p) => pendentes.push(p) };
async function chamar(caminho, { metodo = "GET", dados, cookie, ip = "10.0.0.1", tipo = "application/json" } = {}) {
  const headers = { "CF-Connecting-IP": ip };
  if (cookie) headers.Cookie = cookie;
  if (dados !== undefined) headers["Content-Type"] = tipo;
  const r = await worker.fetch(new Request(ORIGEM + caminho, { method: metodo, headers, body: dados === undefined ? undefined : JSON.stringify(dados), redirect: "manual" }), env, ctx);
  const set = r.headers.get("Set-Cookie");
  const ct = r.headers.get("Content-Type") || "";
  return { status: r.status, j: ct.includes("json") ? await r.json() : null, texto: ct.includes("json") ? null : await r.text(), cookie: set ? set.split(";")[0] : null, set, local: r.headers.get("Location") };
}

let ok = 0;
const testes = [];
const t = (nome, fn) => testes.push([nome, fn]);

let ana, beto, leitor;
t("páginas públicas e estáticos", async () => {
  for (const p of ["/", "/entrar", "/criar-conta", "/app", "/tv", "/css/pulse.css", "/js/app.js", "/js/ui.js", "/js/tv.js", "/img/vecta-logo.svg"]) {
    const r = await chamar(p); assert.equal(r.status, 200, p);
  }
  assert.equal((await chamar("/app/")).status, 301);
  assert.equal((await chamar("/nao-existe")).status, 404);
});

t("criar conta valida dados e abre sessão", async () => {
  assert.equal((await chamar("/api/conta", { metodo: "POST", dados: { empresa: "Loja A", nome: "Ana", email: "ana@a.com", senha: "123" } })).status, 400);
  assert.equal((await chamar("/api/conta", { metodo: "POST", dados: { empresa: "Loja A", nome: "Ana", email: "isso-nao", senha: "senha-forte-1" } })).status, 400);
  // corpo sem JSON é recusado (proteção contra formulário de outro site)
  assert.equal((await chamar("/api/conta", { metodo: "POST", dados: { x: 1 }, tipo: "text/plain" })).status, 415);
  const r = await chamar("/api/conta", { metodo: "POST", dados: { empresa: "Loja A", nome: "Ana", email: "Ana@A.com", senha: "senha-forte-1" } });
  assert.equal(r.status, 201); assert.match(r.set, /HttpOnly/); assert.match(r.set, /SameSite=Lax/); assert.match(r.set, /Secure/);
  ana = r.cookie;
  assert.equal((await chamar("/api/conta", { metodo: "POST", dados: { empresa: "Outra", nome: "Ana", email: "ana@a.com", senha: "senha-forte-1" } })).status, 409);
  const eu = await chamar("/api/eu", { cookie: ana });
  assert.equal(eu.j.usuario.papel, "admin"); assert.equal(eu.j.usuario.email, "ana@a.com"); assert.equal(eu.j.empresa.configurado, false);
  assert.equal(eu.j.estado.trello.conectado, false); assert.equal(eu.j.estado.disponivel.trello_app, true);
  beto = (await chamar("/api/conta", { metodo: "POST", dados: { empresa: "Loja B", nome: "Beto", email: "beto@b.com", senha: "senha-forte-2" } })).cookie;
});

t("sem sessão: 401; login com senha errada e limite de tentativas", async () => {
  assert.equal((await chamar("/api/eu")).status, 401);
  assert.equal((await chamar("/api/painel", { cookie: "pulse_sessao=lixo" })).status, 401);
  assert.equal((await chamar("/api/entrar", { metodo: "POST", dados: { email: "ana@a.com", senha: "errada!!" } })).status, 401);
  const bom = await chamar("/api/entrar", { metodo: "POST", dados: { email: "ANA@a.com", senha: "senha-forte-1" }, ip: "10.0.0.2" });
  assert.equal(bom.status, 200); assert.ok(bom.cookie);
  let ultimo;
  for (let i = 0; i < 9; i++) ultimo = await chamar("/api/entrar", { metodo: "POST", dados: { email: "alvo@x.com", senha: "chute-" + i }, ip: "10.9.9.9" });
  assert.equal(ultimo.status, 429);
  // sair invalida a sessão
  assert.equal((await chamar("/api/sair", { metodo: "POST", dados: {}, cookie: bom.cookie })).status, 200);
  assert.equal((await chamar("/api/eu", { cookie: bom.cookie })).status, 401);
});

t("Trello: link de autorização, token inválido e token bom", async () => {
  const a = await chamar("/api/trello/autorizar", { cookie: ana });
  const u = new URL(a.j.url);
  assert.equal(u.hostname, "trello.com"); assert.equal(u.searchParams.get("scope"), "read"); assert.equal(u.searchParams.get("key"), "chave-app-vecta");
  assert.equal(u.searchParams.get("return_url"), `${ORIGEM}/app#/configuracoes/trello-retorno`);
  assert.equal((await chamar("/api/trello/token", { metodo: "POST", dados: { token: "curto" }, cookie: ana })).status, 400);
  assert.equal((await chamar("/api/trello/token", { metodo: "POST", dados: { token: "b".repeat(64) }, cookie: ana })).status, 400);
  const r = await chamar("/api/trello/token", { metodo: "POST", dados: { token: TOKEN_TRELLO }, cookie: ana });
  assert.equal(r.status, 200); assert.match(r.j.conta, /Dona da Loja/);
  // o token fica cifrado no banco
  const linha = env.DB._db.prepare("SELECT segredo FROM integracoes WHERE tipo='trello'").get();
  assert.ok(!linha.segredo.includes(TOKEN_TRELLO)); assert.match(linha.segredo, /^v1\./);
  const q = await chamar("/api/trello/quadros", { cookie: ana });
  assert.equal(q.j.quadros[0].nome, "Anúncios (teste)");
});

t("escolher quadro: sugere colunas e regras, importa pessoas e carrega 90 dias", async () => {
  const r = await chamar("/api/trello/quadro", { metodo: "POST", dados: { id: trello.quadro.id }, cookie: ana });
  assert.equal(r.status, 200);
  assert.equal(r.j.pessoas_novas, 8);
  const tipos = Object.values(r.j.colunas).map((c) => `${c.nome}=${c.tipo}`);
  assert.ok(tipos.includes("Revisão=revisao"), tipos.join(", "));
  assert.ok(tipos.includes("Publicado=publicado"), tipos.join(", "));
  assert.ok(tipos.includes("Revalidar=revalidacao"), tipos.join(", "));
  assert.ok(r.j.regras.criado && r.j.regras.publicado && r.j.regras.revisao);
  await Promise.all(pendentes.splice(0));
  const eu = await chamar("/api/eu", { cookie: ana });
  assert.equal(eu.j.empresa.configurado, true);
  assert.ok(eu.j.estado.sync.acoes > 5000, `ações: ${eu.j.estado.sync.acoes}`);
  assert.ok(eu.j.estado.sync.ultimo_ok);
  // sincronizar de novo não duplica
  const antes = eu.j.estado.sync.acoes;
  const s = await chamar("/api/sincronizar", { metodo: "POST", dados: {}, cookie: ana });
  assert.equal(s.status, 200); assert.equal(s.j.estado.sync.acoes, antes);
});

t("métricas da empresa real batem com a demonstração (mesmos dados)", async () => {
  // A empresa A importou o mesmo histórico da demonstração: ajustamos regras/pesos iguais e comparamos o mês.
  const cfgA = (await chamar("/api/config", { cookie: ana })).j.config;
  const id = (nome) => Object.entries(cfgA.colunas).find(([, c]) => c.nome === nome)[0];
  await chamar("/api/config", { metodo: "POST", cookie: ana, dados: { meta_dia: 9, regras: { criado: id("Revisão"), publicado: id("Publicado"), revisao: id("Revisão"), revalidacao: true } } });
  const demo = (await chamar("/api/demo", { metodo: "POST", dados: {} })).cookie;
  const [a, d] = await Promise.all([chamar("/api/painel?periodo=30d", { cookie: ana }), chamar("/api/painel?periodo=30d", { cookie: demo })]);
  assert.equal(a.status, 200); assert.equal(d.status, 200);
  for (const k of ["criado", "publicado", "publicado_terceiros", "aprovado", "devolvido", "revalidado"]) assert.equal(a.j.time.contagem[k], d.j.time.contagem[k], k);
  assert.ok(a.j.time.contagem.criado > 300, `criados: ${a.j.time.contagem.criado}`);
  assert.equal(a.j.fluxo.gargalo?.nome, d.j.fluxo.gargalo?.nome);
  assert.equal(a.j.fluxo.wip_total, d.j.fluxo.wip_total);
  // pessoas sem função/meta ainda (vieram do Trello), mas com as mesmas entregas
  const ana2 = a.j.pessoas.find((p) => p.nome === "Ana Ribeiro"), demoAna = d.j.pessoas.find((p) => p.nome === "Ana Ribeiro");
  assert.equal(ana2.contagem.criado, demoAna.contagem.criado);
  assert.equal(a.j.atividade.length, 7); assert.equal(a.j.atividade[0].length, 24);
  for (const per of ["hoje", "ontem", "semana", "7d", "mes", "mes_passado"]) assert.equal((await chamar(`/api/painel?periodo=${per}`, { cookie: ana })).status, 200, per);
  const pc = await chamar("/api/painel?periodo=personalizado&de=2026-11-01&ate=2026-11-15", { cookie: ana });
  assert.equal(pc.j.periodo.dias, 15); assert.equal(pc.j.periodo.rotulo, "Personalizado"); assert.equal(pc.j.periodo.nome, "personalizado");
});

t("problemas, saúde, ao vivo e rastro do card (iguais aos da demonstração)", async () => {
  const demo = (await chamar("/api/demo", { metodo: "POST", dados: {} })).cookie;
  // copia tipos e prazos das colunas da demonstração (pelo nome) para a empresa A
  const cfgA = (await chamar("/api/config", { cookie: ana })).j.config, porNome = Object.fromEntries(Object.values(configDemo().colunas).map((c) => [c.nome, c]));
  const colunas = Object.fromEntries(Object.entries(cfgA.colunas).map(([id, c]) => [id, { tipo: porNome[c.nome].tipo, sla_h: porNome[c.nome].sla_h }]));
  assert.equal((await chamar("/api/config", { metodo: "POST", cookie: ana, dados: { colunas } })).status, 200);
  const [a, d] = await Promise.all([chamar("/api/painel?periodo=30d", { cookie: ana }), chamar("/api/painel?periodo=30d", { cookie: demo })]);
  assert.ok(Number.isInteger(a.j.saude.nota) && a.j.saude.nota >= 0 && a.j.saude.nota <= 100);
  assert.equal(a.j.saude.partes.prazo, d.j.saude.partes.prazo);
  const col = a.j.problemas.find((p) => p.entidade.tipo === "coluna");
  assert.ok(col, "esperava um problema de coluna fora do prazo");
  assert.equal(col.entidade.nome, "Revisão"); assert.ok(col.causa.length && col.acao && col.frase && col.serie.v.length);
  assert.deepEqual(a.j.problemas.map((p) => p.titulo).filter((t) => !/meta/.test(t)), d.j.problemas.map((p) => p.titulo).filter((t) => !/meta/.test(t)));
  assert.ok(a.j.fluxo.cards.length > 10 && a.j.fluxo.transicoes.length > 3);
  const v = await chamar("/api/aovivo", { cookie: ana });
  assert.equal(v.status, 200); assert.ok(Array.isArray(v.j.hoje) && Array.isArray(v.j.feed)); assert.ok(v.j.ontem_total >= 0);
  const vd = await chamar("/api/aovivo", { cookie: demo });
  assert.equal(v.j.total, vd.j.total);
  const cid = a.j.fluxo.cards.find((c) => c.status === "atrasado").id;
  const r = await chamar(`/api/card/${cid}`, { cookie: ana });
  assert.equal(r.status, 200); assert.ok(r.j.estadias.length >= 2); assert.ok(r.j.estadias.some((e) => e.aberta && e.acima)); assert.ok(r.j.eventos.length);
  assert.equal((await chamar(`/api/card/${cid}`, { cookie: beto })).status, 404);
  assert.equal((await chamar(`/api/card/${cid}`, { cookie: demo })).status, 200);
  const pes = await chamar(`/api/pessoa/${encodeURIComponent(a.j.pessoas[0].trello_id)}?periodo=30d`, { cookie: ana });
  assert.ok(Array.isArray(pes.j.problemas) && pes.j.time && pes.j.entregas[0].cid);
});

t("pessoas: editar função e meta, detalhe da pessoa", async () => {
  const c = await chamar("/api/config", { cookie: ana });
  const p = c.j.pessoas.find((x) => x.nome === "Ana Ribeiro");
  const r = await chamar("/api/pessoas", { metodo: "POST", cookie: ana, dados: { pessoas: [{ id: p.id, nome: "Ana R.", funcao: "Criação", meta_dia: 10, ativo: true }] } });
  assert.equal(r.status, 200);
  const painel = await chamar("/api/painel?periodo=30d", { cookie: ana });
  const linha = painel.j.pessoas.find((x) => x.trello_id === p.trello_id);
  assert.equal(linha.nome, "Ana R."); assert.equal(linha.funcao, "Criação"); assert.equal(linha.meta_dia, 10);
  const det = await chamar(`/api/pessoa/${encodeURIComponent(p.trello_id)}?periodo=30d`, { cookie: ana });
  assert.equal(det.status, 200); assert.ok(det.j.entregas.length > 20); assert.equal(det.j.horas.length, 24);
  assert.equal((await chamar("/api/pessoa/ninguem?periodo=30d", { cookie: ana })).status, 404);
  // inativa some
  await chamar("/api/pessoas", { metodo: "POST", cookie: ana, dados: { pessoas: [{ id: p.id, nome: "Ana R.", funcao: "Criação", meta_dia: 10, ativo: false }] } });
  const sem = await chamar("/api/painel?periodo=30d", { cookie: ana });
  assert.ok(!sem.j.pessoas.some((x) => x.trello_id === p.trello_id && x.cadastrada));
  await chamar("/api/pessoas", { metodo: "POST", cookie: ana, dados: { pessoas: [{ id: p.id, nome: "Ana R.", funcao: "Criação", meta_dia: 10, ativo: true }] } });
});

t("isolamento: a empresa B não vê nada da A", async () => {
  const b = await chamar("/api/painel?periodo=30d", { cookie: beto });
  assert.equal(b.status, 200); assert.equal(b.j.time.contagem.criado, 0); assert.equal(b.j.pessoas.length, 0);
  const cb = await chamar("/api/config", { cookie: beto });
  assert.equal(cb.j.pessoas.length, 0); assert.equal(cb.j.estado.trello.conectado, false); assert.equal(cb.j.usuarios.length, 1);
  const anaId = env.DB._db.prepare("SELECT trello_id FROM pessoas WHERE nome='Ana R.'").get().trello_id;
  assert.equal((await chamar(`/api/pessoa/${anaId}?periodo=30d`, { cookie: beto })).status, 404);
  // editar pessoa de outra empresa não tem efeito
  const pid = env.DB._db.prepare("SELECT id FROM pessoas WHERE nome='Ana R.'").get().id;
  await chamar("/api/pessoas", { metodo: "POST", cookie: beto, dados: { pessoas: [{ id: pid, nome: "Invadido", ativo: false }] } });
  assert.equal(env.DB._db.prepare("SELECT nome FROM pessoas WHERE id=?").get(pid).nome, "Ana R.");
  // remover usuário de outra empresa
  const uid = env.DB._db.prepare("SELECT id FROM usuarios WHERE email='ana@a.com'").get().id;
  assert.equal((await chamar(`/api/usuarios/${uid}`, { metodo: "DELETE", cookie: beto })).status, 404);
});

t("Mercado Livre: conectar, sincronizar e ligar anúncios às vendas", async () => {
  const c = await chamar("/api/ml/conectar", { cookie: ana });
  const u = new URL(c.j.url);
  assert.equal(u.hostname, "auth.mercadolivre.com.br"); assert.equal(u.searchParams.get("redirect_uri"), `${ORIGEM}/api/ml/retorno`);
  const estado = u.searchParams.get("state");
  const ruim = await chamar(`/api/ml/retorno?code=errado&state=${encodeURIComponent(estado)}`);
  assert.equal(ruim.status, 302); assert.match(ruim.local, /ml=erro/);
  const falso = await chamar(`/api/ml/retorno?code=codigo-bom&state=adulterado`);
  assert.match(falso.local, /ml=erro/);
  const bom = await chamar(`/api/ml/retorno?code=codigo-bom&state=${encodeURIComponent(estado)}`);
  assert.match(bom.local, /ml=ok/);
  const cfg = (await chamar("/api/config", { cookie: ana })).j;
  assert.equal(cfg.config.ml.ativo, true); assert.equal(cfg.config.ml.apelido, "LOJA.TESTE"); assert.equal(cfg.estado.ml.conectado, true);
  const s = await chamar("/api/sincronizar", { metodo: "POST", dados: {}, cookie: ana });
  assert.ok(s.j.ml.publicados > 50, JSON.stringify(s.j.ml));
  assert.ok(s.j.ml.ligados / s.j.ml.publicados > 0.8, JSON.stringify(s.j.ml));
  await chamar("/api/sincronizar", { metodo: "POST", dados: {}, cookie: ana }); // continua a leitura de pedidos
  const v = await chamar("/api/vendas?periodo=30d", { cookie: ana });
  assert.equal(v.status, 200);
  assert.ok(v.j.time.ligados > 30, JSON.stringify(v.j.time));
  assert.ok(v.j.time.vendeu > 0, JSON.stringify(v.j.time));
  assert.ok(v.j.linhas.some((l) => l.status === "vendeu"));
  console.log("    ML:", JSON.stringify(s.j.ml), "· 7 dias:", JSON.stringify(v.j.time));
  assert.ok(v.j.linhas.every((l) => ["vendeu", "aguardando", "nao_vendeu", "sem_anuncio"].includes(l.status)));
  // a empresa B continua sem ML
  assert.equal((await chamar("/api/vendas?periodo=7d", { cookie: beto })).j.ml.ativo, false);
});

t("painel de TV: link público por empresa e troca do link", async () => {
  const cfg = (await chamar("/api/config", { cookie: ana })).j;
  const tv = await chamar(`/api/tv?k=${cfg.tv}`);
  assert.equal(tv.status, 200); assert.equal(tv.j.empresa, "Loja A");
  assert.ok(tv.j.hoje.pessoas.length > 0); assert.ok(Array.isArray(tv.j.semana.pessoas));
  assert.equal(JSON.stringify(tv.j).includes("tv_token"), false);
  assert.equal((await chamar("/api/tv?k=curto")).status, 404);
  const novo = await chamar("/api/tv/novo-link", { metodo: "POST", dados: {}, cookie: ana });
  assert.equal((await chamar(`/api/tv?k=${cfg.tv}`)).status, 404);
  assert.equal((await chamar(`/api/tv?k=${novo.j.tv}`)).status, 200);
});

t("usuários: convite de leitura, permissões e troca de senha", async () => {
  const r = await chamar("/api/usuarios", { metodo: "POST", cookie: ana, dados: { nome: "Leo", email: "leo@a.com", papel: "leitura" } });
  assert.equal(r.status, 201); assert.ok(r.j.senha_provisoria.length >= 10);
  assert.equal((await chamar("/api/usuarios", { metodo: "POST", cookie: ana, dados: { nome: "Leo", email: "leo@a.com", papel: "leitura" } })).status, 409);
  leitor = (await chamar("/api/entrar", { metodo: "POST", dados: { email: "leo@a.com", senha: r.j.senha_provisoria }, ip: "10.0.0.3" })).cookie;
  assert.equal((await chamar("/api/painel?periodo=30d", { cookie: leitor })).status, 200);
  const cfg = await chamar("/api/config", { cookie: leitor });
  assert.equal(cfg.j.usuarios.length, 0); assert.equal(cfg.j.papel, "leitura");
  for (const [m, p] of [["POST", "/api/config"], ["POST", "/api/trello/token"], ["POST", "/api/sincronizar"], ["POST", "/api/usuarios"], ["POST", "/api/tv/novo-link"], ["GET", "/api/ml/conectar"]])
    assert.equal((await chamar(p, { metodo: m, dados: m === "POST" ? {} : undefined, cookie: leitor })).status, 403, p);
  // quem é leitura troca a própria senha provisória
  assert.equal((await chamar("/api/senha", { metodo: "POST", cookie: leitor, dados: { atual: r.j.senha_provisoria, nova: "minha-senha-7" } })).status, 200);
  assert.equal((await chamar("/api/senha", { metodo: "POST", cookie: ana, dados: { atual: "errada-123", nova: "nova-senha-9" } })).status, 400);
  assert.equal((await chamar("/api/senha", { metodo: "POST", cookie: ana, dados: { atual: "senha-forte-1", nova: "nova-senha-9" } })).status, 200);
  assert.equal((await chamar("/api/entrar", { metodo: "POST", dados: { email: "ana@a.com", senha: "nova-senha-9" }, ip: "10.0.0.4" })).status, 200);
  // não dá para remover a si mesmo
  const eu = env.DB._db.prepare("SELECT id FROM usuarios WHERE email='ana@a.com'").get().id;
  assert.equal((await chamar(`/api/usuarios/${eu}`, { metodo: "DELETE", cookie: ana })).status, 400);
  const leoId = env.DB._db.prepare("SELECT id FROM usuarios WHERE email='leo@a.com'").get().id;
  assert.equal((await chamar(`/api/usuarios/${leoId}`, { metodo: "DELETE", cookie: ana })).status, 200);
  assert.equal((await chamar("/api/eu", { cookie: leitor })).status, 401);
});

t("demonstração: somente leitura, dados vivos, sem tocar no banco", async () => {
  const demo = (await chamar("/api/demo", { metodo: "POST", dados: {} })).cookie;
  const eu = await chamar("/api/eu", { cookie: demo });
  assert.equal(eu.j.empresa.demo, true); assert.equal(eu.j.usuario.papel, "demo"); assert.equal(eu.j.empresa.configurado, true);
  for (const p of ["/api/painel?periodo=mes", "/api/painel?periodo=hoje", "/api/vendas?periodo=30d", "/api/config"]) assert.equal((await chamar(p, { cookie: demo })).status, 200, p);
  const pes = await chamar("/api/pessoa/dm_ana?periodo=mes", { cookie: demo });
  assert.equal(pes.status, 200);
  assert.equal((await chamar("/api/config", { metodo: "POST", dados: { meta_dia: 1 }, cookie: demo })).status, 403);
  assert.equal((await chamar("/api/sincronizar", { metodo: "POST", dados: {}, cookie: demo })).status, 403);
  assert.equal((await chamar("/api/senha", { metodo: "POST", dados: { atual: "x", nova: "yyyyyyyy" }, cookie: demo })).status, 403);
  const tvd = (await chamar("/api/config", { cookie: demo })).j.tv;
  assert.equal((await chamar(`/api/tv?k=${tvd}`)).status, 200);
  // só existe uma empresa de demonstração, mesmo com vários visitantes
  await chamar("/api/demo", { metodo: "POST", dados: {} });
  assert.equal(env.DB._db.prepare("SELECT COUNT(*) n FROM empresas WHERE demo=1").get().n, 1);
  assert.equal(env.DB._db.prepare("SELECT COUNT(*) n FROM acoes WHERE empresa_id='emp_demo'").get().n, 0);
});

t("cron: sincroniza as empresas conectadas e ignora as outras", async () => {
  const r = await (await import("../src/sync.js")).sincronizarTodas(env);
  assert.equal(r.length, 1); assert.ok(!r[0].erro, JSON.stringify(r[0]));
});

t("Trello revogado vira 409 (não derruba a sessão) e desconectar limpa o histórico", async () => {
  env.DB._db.prepare("UPDATE integracoes SET segredo=? WHERE tipo='trello'").run(await (await import("../src/cripto.js")).cifrar(env, { token: "c".repeat(64) }));
  const s = await chamar("/api/sincronizar", { metodo: "POST", dados: {}, cookie: ana });
  assert.equal(s.status, 409);
  assert.equal((await chamar("/api/eu", { cookie: ana })).status, 200);
  assert.match((await chamar("/api/eu", { cookie: ana })).j.estado.sync.erro, /reconecte/);
  const d = await chamar("/api/trello/desconectar", { metodo: "POST", dados: {}, cookie: ana });
  assert.equal(d.status, 200);
  assert.equal(env.DB._db.prepare("SELECT COUNT(*) n FROM acoes WHERE empresa_id NOT LIKE 'emp_demo'").get().n, 0);
  assert.equal((await chamar("/api/eu", { cookie: ana })).j.empresa.configurado, false);
});

for (const [nome, fn] of testes) {
  try { await fn(); ok++; console.log("  ✓", nome); }
  catch (e) { console.log("  ✗", nome, "\n   ", e.message.split("\n").slice(0, 6).join("\n    ")); process.exitCode = 1; }
}
restaurar();
console.log(`\n${ok}/${testes.length} testes passaram`);
