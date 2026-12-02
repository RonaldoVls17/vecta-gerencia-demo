// Senhas (PBKDF2-SHA256) e criptografia dos tokens das integrações (AES-GCM).
const enc = new TextEncoder();
const dec = new TextDecoder();
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const deB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

const ITERACOES = 100000; // limite do PBKDF2 no Workers

export async function hashSenha(senha, iteracoes = ITERACOES) {
  const sal = crypto.getRandomValues(new Uint8Array(16));
  const chave = await crypto.subtle.importKey("raw", enc.encode(senha), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: sal, iterations: iteracoes }, chave, 256);
  return `pbkdf2$${iteracoes}$${b64(sal)}$${b64(bits)}`;
}

export async function conferirSenha(senha, guardado) {
  const [tipo, it, sal, hash] = String(guardado || "").split("$");
  if (tipo !== "pbkdf2") return false;
  const chave = await crypto.subtle.importKey("raw", enc.encode(senha), "PBKDF2", false, ["deriveBits"]);
  const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: deB64(sal), iterations: Number(it) }, chave, 256));
  const esperado = deB64(hash);
  if (bits.length !== esperado.length) return false;
  let dif = 0; for (let i = 0; i < bits.length; i++) dif |= bits[i] ^ esperado[i]; // comparação em tempo constante
  return dif === 0;
}

export async function sha256(texto) {
  return b64(await crypto.subtle.digest("SHA-256", enc.encode(texto)));
}

async function chaveAes(env) {
  const segredo = env.CHAVE_CRIPTO;
  if (!segredo || segredo.length < 32) throw new Error("Configure o segredo CHAVE_CRIPTO (32+ caracteres).");
  const bruto = await crypto.subtle.digest("SHA-256", enc.encode(segredo));
  return crypto.subtle.importKey("raw", bruto, "AES-GCM", false, ["encrypt", "decrypt"]);
}

export async function cifrar(env, obj) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const dados = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await chaveAes(env), enc.encode(JSON.stringify(obj)));
  return `v1.${b64(iv)}.${b64(dados)}`;
}

export async function decifrar(env, texto) {
  const [v, iv, dados] = String(texto || "").split(".");
  if (v !== "v1") throw new Error("Segredo em formato desconhecido.");
  const claro = await crypto.subtle.decrypt({ name: "AES-GCM", iv: deB64(iv) }, await chaveAes(env), deB64(dados));
  return JSON.parse(dec.decode(claro));
}

// "state" assinado do OAuth (empresa + validade), para o retorno do Mercado Livre.
export async function assinarEstado(env, obj) { return encodeURIComponent(await cifrar(env, { ...obj, exp: Date.now() + 15 * 60000 })); }
export async function lerEstado(env, texto) {
  const o = await decifrar(env, decodeURIComponent(texto));
  if (!o.exp || o.exp < Date.now()) throw new Error("Link de autorização expirado. Tente de novo.");
  return o;
}
