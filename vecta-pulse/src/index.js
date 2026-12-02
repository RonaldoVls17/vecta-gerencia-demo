// VECTA Pulse — Worker: /api/* (JSON), telas estáticas (public/) e sincronização agendada.
import { rotear } from "./api.js";
import { ErroHttp, json } from "./util.js";
import { sincronizarTodas } from "./sync.js";

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/")) {
      try {
        return await rotear(request, env, ctx);
      } catch (e) {
        if (e instanceof ErroHttp) return json({ erro: e.message }, e.status);
        if (e?.status === 401) return json({ erro: e.message }, 409); // token do Trello revogado (não é a sessão)
        console.error(e);
        return json({ erro: "Erro interno. Tente de novo em instantes." }, 500);
      }
    }
    if (url.pathname === "/app/") return Response.redirect(`${url.origin}/app`, 301);
    return env.ASSETS.fetch(request);
  },

  async scheduled(_evento, env, ctx) {
    ctx.waitUntil(sincronizarTodas(env).then((r) => console.log("sync", JSON.stringify(r).slice(0, 500))));
  },
};
