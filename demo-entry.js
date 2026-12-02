// Camada de demonstração: responde as rotas /api/* dentro do próprio navegador,
// usando o mesmo mock do Worker (src/mock.js). Nenhuma chamada sai para servidor,
// Mercado Livre ou Citel. Tudo o que o visitante altera vive só nesta aba.
import { handleMock } from "@gerencia/mock";

const BASE = "https://demo.local";
const realFetch = window.fetch ? window.fetch.bind(window) : null;
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

function aviso(msg) {
  let el = document.getElementById("demo-toast");
  if (!el) {
    el = document.createElement("div");
    el.id = "demo-toast";
    el.setAttribute("role", "status");
    el.style.cssText = "position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:99999;background:#11192B;color:#fff;" +
      "padding:10px 16px;border-radius:8px;font:500 13px/1.4 system-ui,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.25);max-width:90vw;transition:opacity .2s";
    document.body.appendChild(el);
  }
  el.textContent = msg;
  el.style.opacity = "1";
  clearTimeout(aviso.t);
  aviso.t = setTimeout(() => { el.style.opacity = "0"; }, 3200);
}

function caminho(input) {
  const s = typeof input === "string" ? input : input instanceof URL ? input.href : input && input.url;
  try { return new URL(s, location.href.startsWith("http") ? location.href : BASE); } catch { return null; }
}

window.fetch = async function (input, init = {}) {
  const u = caminho(input);
  if (u && u.pathname.startsWith("/api/")) {
    const url = new URL(u.pathname + u.search, BASE);
    const metodo = (init.method || (input && input.method) || "GET").toUpperCase();
    const req = new Request(url, { method: metodo, headers: init.headers, body: metodo === "GET" || metodo === "HEAD" ? undefined : init.body });
    await espera(60 + Math.random() * 140); // ritmo parecido com o de um servidor
    try {
      const resp = await handleMock(url, req);
      if (resp) return resp;
    } catch (e) {
      console.warn("[demo]", url.pathname, e);
    }
    return new Response(JSON.stringify({ error: "Disponível na versão completa do sistema." }), {
      status: 404, headers: { "Content-Type": "application/json; charset=utf-8" },
    });
  }
  if (!realFetch) throw new Error("fetch indisponível");
  return realFetch(input, init);
};

// Diagnósticos abrem rotas cruas da API numa aba nova: na demo, só avisa.
const realOpen = window.open ? window.open.bind(window) : null;
window.open = function (url, ...resto) {
  const u = caminho(url);
  if (u && u.pathname.startsWith("/api/")) { aviso("Os diagnósticos da API ficam na versão completa do sistema."); return null; }
  return realOpen ? realOpen(url, ...resto) : null;
};

// Os anúncios da demo são fictícios: links para o Mercado Livre ficam desligados.
document.addEventListener("click", (ev) => {
  const a = ev.target && ev.target.closest && ev.target.closest('a[href*="mercadolivre.com"], a[href*="mercadolibre.com"]');
  if (a) { ev.preventDefault(); aviso("Anúncio fictício: na demonstração o link para o Mercado Livre fica desligado."); }
}, true);
