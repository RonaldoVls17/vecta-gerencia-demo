// API do VECTA Pulse dentro do navegador, para a demonstração estática (GitHub Pages / site institucional).
// Usa o mesmo módulo de leitura do sistema (src/leitura.js) com a loja fictícia gerada em memória:
// nenhum dado sai do navegador e nada é gravado.
import * as L from "PULSE/src/leitura.js";

const empresa = L.empresaDemo(), usuario = L.usuarioDemo(), F = L.fonteDemo();
const fetchOriginal = globalThis.fetch.bind(globalThis);
const resposta = (dados, status = 200) => new Response(JSON.stringify(dados), { status, headers: { "Content-Type": "application/json; charset=utf-8" } });

globalThis.fetch = async (url, init = {}) => {
  const u = new URL(String(url?.url || url), location.href);
  const i = u.pathname.indexOf("/api/");
  if (i < 0) return fetchOriginal(url, init);
  const p = u.pathname.slice(i).replace(/\/+$/, ""), met = String(init.method || "GET").toUpperCase(), q = u.searchParams, agora = new Date();
  try {
    if (met !== "GET") return p === "/api/sair" ? resposta({ ok: true }) : resposta({ erro: "Na demonstração nada pode ser alterado." }, 403);
    if (p === "/api/eu") return resposta(L.lerEu(empresa, usuario, L.estadoDemo()));
    if (p === "/api/painel") return resposta(await L.lerPainel(F, empresa, q, agora));
    if (p.startsWith("/api/pessoa/")) return resposta(await L.lerPessoa(F, empresa, decodeURIComponent(p.slice(12)), q, agora));
    if (p === "/api/vendas") return resposta(await L.lerVendas(F, empresa, q, agora));
    if (p === "/api/aovivo") return resposta(await L.lerAoVivo(F, empresa, agora));
    if (p.startsWith("/api/card/")) return resposta(await L.lerCard(F, empresa, decodeURIComponent(p.slice(10)), agora));
    if (p === "/api/config") return resposta(await L.lerConfig(F, empresa, usuario, L.estadoDemo()));
    if (p === "/api/tv") return resposta(await L.lerTv(F, empresa, agora));
    return resposta({ erro: "Esta parte não está disponível na demonstração." }, 404);
  } catch (e) {
    return resposta({ erro: e.message || "Erro na demonstração." }, e.status || 500);
  }
};
