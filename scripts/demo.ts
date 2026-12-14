/**
 * Painel completo com dados de mentira, sem conta em lugar nenhum.
 *
 *   npm run demo
 *
 * Sobe um Postgres em memória com as migrations de verdade e imita só o pedaço
 * da API do Supabase que o painel usa. Nada é gravado: fechar o terminal apaga
 * tudo, e o seu .env nunca é lido.
 */

import type { IncomingMessage, ServerResponse } from "node:http";
import { createServer } from "vite";
import { as, createDb } from "../tests/db.ts";
import { sampleSessions } from "./sample.ts";

const PORT = Number(process.env.PORT) || 5180;
const ORIGIN = `http://localhost:${PORT}`;
const SERVICE_KEY = "demo-service";
const USER = { id: "00000000-0000-4000-8000-000000000001", aud: "authenticated", role: "authenticated", email: "demo@demo.com" };

// têm prioridade sobre o .env, então o banco real fica fora do alcance
Object.assign(process.env, {
  VITE_SUPABASE_URL: `${ORIGIN}/supabase`,
  VITE_SUPABASE_ANON_KEY: "demo-anon",
  SUPABASE_URL: `${ORIGIN}/supabase`,
  SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY,
  VSL_PAIS_LOCAL: "BR",
});

const pg = await createDb();
await pg.query("insert into auth.users (id, email) values ($1, $2)", [USER.id, USER.email]);
await pg.exec("select vsl_seed_owner()");

// "Big Buck Bunny", curta aberto da Blender Foundation (CC BY 3.0): o player da
// demonstração toca de verdade
const VIDEO = { id: "vsl-demonstracao", youtube: "aqz-KE-bpKQ", duration: 635, pitch: 370 };
await pg.query("insert into videos (id, name, youtube_id, duration_s, config) values ($1, $2, $3, $4, $5)", [
  VIDEO.id,
  "VSL de demonstração",
  VIDEO.youtube,
  VIDEO.duration,
  JSON.stringify({
    pitchSecond: VIDEO.pitch,
    cta: { enabled: true, showAtSecond: 380, label: "Quero garantir o meu", url: "https://example.com/checkout" },
  }),
]);
await pg.query("insert into videos (id, name) values ('rascunho', 'Rascunho sem vídeo')");

const rows = sampleSessions({ videoId: VIDEO.id, youtubeId: VIDEO.youtube, duration: VIDEO.duration, pitch: VIDEO.pitch, total: 3000, days: 30 });
for (const row of rows) {
  // a amostra imagina um vídeo de meia hora; aqui o abandono é proporcional ao vídeo
  if (!row.completed) {
    row.max_second = Math.min(Math.floor(row.max_second * 0.8 + (row.unmuted ? 3 : 0)), VIDEO.duration);
    row.watched_seconds = Math.min(row.watched_seconds, row.max_second);
    const clicks = row.unmuted && row.max_second >= VIDEO.pitch && Math.random() < 0.25;
    row.cta_clicks = clicks ? 1 : 0;
    row.first_cta_second = clicks ? row.max_second : null;
  }
}
// só as colunas da amostra: as outras ficam com o valor padrão do banco
const columns = Object.keys(rows[0]!).join(", ");
await pg.query(`insert into sessions (${columns}) select ${columns} from jsonb_populate_recordset(null::sessions, $1::jsonb)`, [
  JSON.stringify(rows),
]);

// ------------------------------------------------- imitação da API do Supabase

/** O banco em memória tem uma conexão só, e o papel é trocado nela. */
let queue: Promise<unknown> = Promise.resolve();
function exclusive<T>(run: () => Promise<T>): Promise<T> {
  const result = queue.then(run, run);
  queue = result.catch(() => undefined);
  return result;
}

const OPERATORS: Record<string, string> = { eq: "=", gt: ">", gte: ">=", lt: "<", lte: "<=" };
const identifier = (name: string) => {
  if (!/^[a-z_][a-z0-9_]*$/.test(name)) throw new Error(`nome inválido: ${name}`);
  return `"${name}"`;
};
const param = (value: unknown) => (typeof value === "object" && value !== null ? JSON.stringify(value) : value);

function where(search: URLSearchParams, values: unknown[]): string {
  const clauses: string[] = [];
  for (const [column, raw] of search) {
    if (["select", "order", "limit", "offset", "columns"].includes(column)) continue;
    if (raw === "is.null") clauses.push(`${identifier(column)} is null`);
    else if (raw === "not.is.null") clauses.push(`${identifier(column)} is not null`);
    else {
      const dot = raw.indexOf(".");
      values.push(raw.slice(dot + 1));
      clauses.push(`${identifier(column)} ${OPERATORS[raw.slice(0, dot)]} $${values.length}`);
    }
  }
  return clauses.length ? ` where ${clauses.join(" and ")}` : "";
}

async function rest(method: string, url: URL, body: any): Promise<unknown> {
  const fn = /\/rpc\/(\w+)$/.exec(url.pathname)?.[1];
  if (fn) {
    const names = Object.keys(body ?? {});
    const sql = `select ${identifier(fn)}(${names.map((name, i) => `${identifier(name)} => $${i + 1}`).join(", ")}) as r`;
    return (await pg.query<{ r: unknown }>(sql, names.map((name) => param(body[name])))).rows[0]?.r ?? null;
  }

  const table = identifier(url.pathname.split("/").pop()!);
  const values: unknown[] = [];
  if (method === "GET") {
    const columns = url.searchParams.get("select") ?? "*";
    const list = columns === "*" ? "*" : columns.split(",").map(identifier).join(", ");
    const order = (url.searchParams.get("order") ?? "").split(",").filter(Boolean)
      .map((item) => `${identifier(item.split(".")[0]!)} ${item.includes(".desc") ? "desc" : "asc"}`).join(", ");
    const sql = `select ${list} from ${table}${where(url.searchParams, values)}${order ? ` order by ${order}` : ""}`;
    const limit = Math.min(Number(url.searchParams.get("limit") ?? 1000), 1000);
    return (await pg.query(`${sql} limit ${limit} offset ${Number(url.searchParams.get("offset") ?? 0)}`, values)).rows;
  }
  const entries = Object.entries(Array.isArray(body) ? body[0] : body);
  if (method === "POST") {
    const names = entries.map(([name]) => identifier(name)).join(", ");
    await pg.query(`insert into ${table} (${names}) values (${entries.map((_, i) => `$${i + 1}`).join(", ")})`, entries.map(([, v]) => param(v)));
    return null;
  }
  if (method === "PATCH") {
    values.push(...entries.map(([, value]) => param(value)));
    const set = entries.map(([name], i) => `${identifier(name)} = $${i + 1}`).join(", ");
    await pg.query(`update ${table} set ${set}${where(url.searchParams, values)}`, values);
    return null;
  }
  throw new Error(`não imitado: ${method}`);
}

function auth(path: string): unknown {
  if (path.endsWith("/token")) {
    const expires_in = 30 * 86_400;
    const expires_at = Math.floor(Date.now() / 1000) + expires_in;
    const part = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
    const access_token = `${part({ alg: "HS256", typ: "JWT" })}.${part({ sub: USER.id, exp: expires_at, role: "authenticated" })}.${part({ demo: true })}`;
    return { access_token, token_type: "bearer", expires_in, expires_at, refresh_token: "demo", user: USER };
  }
  return path.endsWith("/user") ? USER : {};
}

async function readText(request: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString("utf8");
}

const CORS = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };

function reply(response: ServerResponse, status: number, body?: unknown) {
  response.writeHead(status, { "content-type": "application/json", ...CORS });
  response.end(body === undefined ? undefined : JSON.stringify(body));
}

async function supabase(request: IncomingMessage, response: ServerResponse) {
  const url = new URL(request.url!, ORIGIN);
  if (request.method === "OPTIONS") return reply(response, 204);
  if (url.pathname.includes("/auth/v1/")) return reply(response, 200, auth(url.pathname));
  if (url.pathname.includes("/storage/v1/")) return reply(response, 400, { message: "Na demonstração não há envio de imagens. Cole o endereço de uma." });

  const text = await readText(request);
  const role = request.headers.apikey === SERVICE_KEY ? "service_role" : "authenticated";
  try {
    const result = await exclusive(() =>
      as(pg, role, role === "authenticated" ? USER.id : "", () => rest(request.method!, url, text ? JSON.parse(text) : null)),
    );
    reply(response, 200, result);
  } catch (error) {
    const { code, message } = error as { code?: string; message: string };
    reply(response, code === "23505" ? 409 : 400, { code: code === "42883" ? "PGRST202" : code, message, details: null, hint: null });
  }
}

const vite = await createServer({
  server: { port: PORT, strictPort: true },
  plugins: [
    {
      name: "vsl-demo",
      configureServer(server) {
        server.middlewares.use((request, response, next) => {
          if (!request.url?.startsWith("/supabase/")) return next();
          supabase(request, response).catch(next);
        });
      },
    },
  ],
});
await vite.listen();
console.log(`\nPainel de demonstração: ${ORIGIN}\nEntre com qualquer e-mail e senha. Nada é gravado.\n`);
console.log(`Página com o player:    ${ORIGIN}/demo.html?vsl=${VIDEO.id}\n`);
