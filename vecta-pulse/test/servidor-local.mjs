// Servidor local para ver as telas sem Cloudflare: node test/servidor-local.mjs  →  http://localhost:8787
// Usa SQLite em memória e um Trello/Mercado Livre falsos (dados fictícios da demonstração).
import http from "node:http";
import worker from "../src/index.js";
import { ambiente, trelloFalso, mlFalso, instalarFetchFalso } from "./apoio.mjs";

const env = ambiente({ ML_CLIENT_ID: "app-ml", ML_CLIENT_SECRET: "segredo-ml" });
const trello = trelloFalso();
instalarFetchFalso(trello, mlFalso(trello.d));
const ctx = { waitUntil: (p) => p.catch((e) => console.error(e)) };
const porta = Number(process.env.PORT || 8787);

http.createServer(async (req, res) => {
  const partes = []; for await (const c of req) partes.push(c);
  const corpo = partes.length ? Buffer.concat(partes) : undefined;
  const r = await worker.fetch(new Request(`http://localhost:${porta}${req.url}`, { method: req.method, headers: req.headers, body: corpo, redirect: "manual" }), env, ctx);
  res.writeHead(r.status, Object.fromEntries(r.headers));
  res.end(Buffer.from(await r.arrayBuffer()));
}).listen(porta, () => console.log(`VECTA Pulse local em http://localhost:${porta}`));
