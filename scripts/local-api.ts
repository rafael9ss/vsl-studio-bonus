/**
 * A API do player rodando dentro do `npm run dev` e do `npm run demo`, com o
 * mesmo código que vai para a hospedagem. É o que permite usar tudo no
 * computador sem nenhum programa a mais.
 */
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Plugin } from "vite";
import { loadEnv } from "./env.ts";

async function readText(request: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString("utf8");
}

export function localApi(): Plugin {
  return {
    name: "vsl-api-local",
    apply: "serve",
    configureServer(server) {
      loadEnv();
      const handle = async (request: IncomingMessage, response: ServerResponse) => {
        const core = (await server.ssrLoadModule("/server/core.ts")) as typeof import("../server/core.ts");
        const method = request.method ?? "GET";
        const web = new Request(new URL(request.url!, "http://localhost"), {
          method,
          headers: { "user-agent": request.headers["user-agent"] ?? "" },
          body: method === "POST" ? await readText(request) : undefined,
        });
        const visitor = { ip: "127.0.0.1", country: process.env.VSL_PAIS_LOCAL ?? "", region: "" };
        const path = new URL(web.url).pathname;
        const result = path.startsWith("/api/config/")
          ? await core.handleConfig(web)
          : path === "/api/collect"
            ? await core.handleCollect(web, visitor)
            : await core.handleCta(web, visitor);
        response.writeHead(result.status, { ...Object.fromEntries(result.headers), "cache-control": "no-store" });
        response.end(Buffer.from(await result.arrayBuffer()));
      };
      server.middlewares.use((request, response, next) => {
        if (!request.url?.startsWith("/api/")) return next();
        handle(request, response).catch(next);
      });
    },
  };
}
