// Contas, sessões e permissões. Cada sessão pertence a um usuário de UMA empresa;
// toda rota da API recebe { usuario, empresa } daqui e filtra os dados por empresa.id.
import { hashSenha, conferirSenha, sha256 } from "./cripto.js";
import { erro, novoId, tokenAleatorio, limpar, emailValido, DIA } from "./util.js";
import { configPadrao } from "./config.js";

const COOKIE = "pulse_sessao";
const DURACAO = 30 * DIA;
const MAX_TENTATIVAS = 8;           // por e-mail e por IP, a cada 15 min
const JANELA = 15 * 60000;

export function lerCookie(request, nome = COOKIE) {
  const c = request.headers.get("Cookie") || "";
  for (const parte of c.split(";")) {
    const [k, ...v] = parte.trim().split("=");
    if (k === nome) return decodeURIComponent(v.join("="));
  }
  return null;
}
export function cookieSessao(token, request) {
  const seguro = new URL(request.url).protocol === "https:" ? "; Secure" : "";
  return `${COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${DURACAO / 1000}${seguro}`;
}
export const cookieSair = () => `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;

async function limitar(env, chave) {
  const agora = Date.now();
  const r = await env.DB.prepare("SELECT n, janela FROM tentativas WHERE chave = ?").bind(chave).first();
  if (r && new Date(r.janela).getTime() > agora && r.n >= MAX_TENTATIVAS) erro(429, "Muitas tentativas. Espere alguns minutos e tente de novo.");
  if (!r || new Date(r.janela).getTime() <= agora) {
    await env.DB.prepare("INSERT OR REPLACE INTO tentativas (chave, n, janela) VALUES (?, 1, ?)").bind(chave, new Date(agora + JANELA).toISOString()).run();
  } else {
    await env.DB.prepare("UPDATE tentativas SET n = n + 1 WHERE chave = ?").bind(chave).run();
  }
}

async function abrirSessao(env, usuario, request) {
  const token = tokenAleatorio(32);
  const agora = new Date();
  await env.DB.prepare("INSERT INTO sessoes (token_hash, usuario_id, empresa_id, criado_em, expira_em) VALUES (?, ?, ?, ?, ?)")
    .bind(await sha256(token), usuario.id, usuario.empresa_id, agora.toISOString(), new Date(agora.getTime() + DURACAO).toISOString()).run();
  await env.DB.prepare("UPDATE usuarios SET ultimo_acesso = ? WHERE id = ?").bind(agora.toISOString(), usuario.id).run();
  return cookieSessao(token, request);
}

export function validarSenha(s) {
  if (typeof s !== "string" || s.length < 8) erro(400, "A senha precisa ter pelo menos 8 caracteres.");
  if (s.length > 200) erro(400, "Senha longa demais.");
}

export async function criarConta(env, request, dados) {
  const empresaNome = limpar(dados.empresa, 80);
  const nome = limpar(dados.nome, 80);
  const email = limpar(dados.email, 160).toLowerCase();
  if (empresaNome.length < 2) erro(400, "Informe o nome da empresa.");
  if (nome.length < 2) erro(400, "Informe o seu nome.");
  if (!emailValido(email)) erro(400, "E-mail inválido.");
  validarSenha(dados.senha);
  await limitar(env, "cadastro:" + (request.headers.get("CF-Connecting-IP") || "local"));
  if (await env.DB.prepare("SELECT 1 FROM usuarios WHERE email = ?").bind(email).first()) erro(409, "Já existe uma conta com este e-mail.");

  const agora = new Date().toISOString();
  const empresa = { id: novoId("emp_"), nome: empresaNome };
  const usuario = { id: novoId("usr_"), empresa_id: empresa.id, nome, email, papel: "admin" };
  await env.DB.batch([
    env.DB.prepare("INSERT INTO empresas (id, nome, criado_em, config, tv_token) VALUES (?, ?, ?, ?, ?)")
      .bind(empresa.id, empresa.nome, agora, JSON.stringify(configPadrao()), tokenAleatorio(18)),
    env.DB.prepare("INSERT INTO usuarios (id, empresa_id, nome, email, senha_hash, papel, criado_em) VALUES (?, ?, ?, ?, ?, 'admin', ?)")
      .bind(usuario.id, empresa.id, nome, email, await hashSenha(dados.senha), agora),
  ]);
  return { cookie: await abrirSessao(env, usuario, request), usuario, empresa };
}

export async function entrar(env, request, dados) {
  const email = limpar(dados.email, 160).toLowerCase();
  const ip = request.headers.get("CF-Connecting-IP") || "local";
  await limitar(env, "login:" + email);
  await limitar(env, "ip:" + ip);
  const u = await env.DB.prepare("SELECT * FROM usuarios WHERE email = ?").bind(email).first();
  // Mesmo erro para e-mail inexistente e senha errada (não revela quem tem conta).
  if (!u || u.papel === "demo" || !(await conferirSenha(String(dados.senha || ""), u.senha_hash))) erro(401, "E-mail ou senha incorretos.");
  await env.DB.prepare("DELETE FROM tentativas WHERE chave = ?").bind("login:" + email).run();
  return { cookie: await abrirSessao(env, u, request) };
}

export async function entrarDemo(env, request) {
  const u = await env.DB.prepare("SELECT * FROM usuarios WHERE papel = 'demo' LIMIT 1").first();
  if (!u) erro(503, "Demonstração indisponível no momento.");
  return { cookie: await abrirSessao(env, u, request) };
}

export async function sair(env, request) {
  const token = lerCookie(request);
  if (token) await env.DB.prepare("DELETE FROM sessoes WHERE token_hash = ?").bind(await sha256(token)).run();
}

// Sessão atual -> { usuario, empresa } ou null.
export async function sessao(env, request) {
  const token = lerCookie(request);
  if (!token) return null;
  const r = await env.DB.prepare(
    `SELECT s.expira_em, u.id AS uid, u.nome AS unome, u.email, u.papel, e.id AS eid, e.nome AS enome, e.demo, e.config, e.tv_token, e.plano
       FROM sessoes s JOIN usuarios u ON u.id = s.usuario_id JOIN empresas e ON e.id = u.empresa_id
      WHERE s.token_hash = ?`
  ).bind(await sha256(token)).first();
  if (!r || new Date(r.expira_em) < new Date()) return null;
  let config = {};
  try { config = JSON.parse(r.config || "{}"); } catch { /* config corrompida: usa o padrão */ }
  return {
    usuario: { id: r.uid, nome: r.unome, email: r.email, papel: r.papel },
    empresa: { id: r.eid, nome: r.enome, demo: Boolean(r.demo), plano: r.plano, tv_token: r.tv_token, config: { ...configPadrao(), ...config } },
  };
}

export function exigirAdmin(s) {
  if (s.usuario.papel === "demo") erro(403, "Na demonstração as configurações são só para ver.");
  if (s.usuario.papel !== "admin") erro(403, "Só administradores podem mudar isso.");
}

// ---------- usuários da empresa ----------
export async function listarUsuarios(env, empresaId) {
  const { results } = await env.DB.prepare("SELECT id, nome, email, papel, criado_em, ultimo_acesso FROM usuarios WHERE empresa_id = ? ORDER BY criado_em")
    .bind(empresaId).all();
  return results || [];
}
export async function convidarUsuario(env, empresaId, dados) {
  const nome = limpar(dados.nome, 80), email = limpar(dados.email, 160).toLowerCase();
  const papel = dados.papel === "admin" ? "admin" : "leitura";
  if (nome.length < 2) erro(400, "Informe o nome.");
  if (!emailValido(email)) erro(400, "E-mail inválido.");
  if (await env.DB.prepare("SELECT 1 FROM usuarios WHERE email = ?").bind(email).first()) erro(409, "Este e-mail já tem conta.");
  // Senha provisória mostrada uma vez para o administrador repassar (envio por e-mail fica para a etapa de cobrança/e-mails).
  const provisoria = tokenAleatorio(9);
  await env.DB.prepare("INSERT INTO usuarios (id, empresa_id, nome, email, senha_hash, papel, criado_em) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .bind(novoId("usr_"), empresaId, nome, email, await hashSenha(provisoria), papel, new Date().toISOString()).run();
  return { email, senha_provisoria: provisoria };
}
export async function removerUsuario(env, empresaId, usuarioId, euId) {
  if (usuarioId === euId) erro(400, "Você não pode remover a si mesmo.");
  const r = await env.DB.prepare("DELETE FROM usuarios WHERE id = ? AND empresa_id = ?").bind(usuarioId, empresaId).run();
  if (!r.meta?.changes) erro(404, "Usuário não encontrado.");
}
export async function trocarSenha(env, usuarioId, atual, nova) {
  validarSenha(nova);
  const u = await env.DB.prepare("SELECT senha_hash FROM usuarios WHERE id = ?").bind(usuarioId).first();
  if (!u || !(await conferirSenha(String(atual || ""), u.senha_hash))) erro(400, "Senha atual incorreta.");
  await env.DB.prepare("UPDATE usuarios SET senha_hash = ? WHERE id = ?").bind(await hashSenha(nova), usuarioId).run();
}
