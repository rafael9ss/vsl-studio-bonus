/** Requisição → API → banco, com o Postgres em memória no lugar do Supabase. */
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import type { PGlite } from "@electric-sql/pglite";
import { as, call, createDb } from "./db.ts";

process.env.SUPABASE_URL = "http://supabase.test";
process.env.SUPABASE_SERVICE_ROLE_KEY = "teste";
const core = await import("../server/core.ts");
const netlify = (await import("../netlify/functions/collect.mts")).default;

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1";
const who = { ip: "200.0.0.1", country: "BR", region: "SP" };
let pg: PGlite;
const realFetch = globalThis.fetch;

before(async () => {
  pg = await createDb();
  await pg.query("insert into videos (id, youtube_id, duration_s, config) values ('v','yt',600,'{\"pitchSecond\":60,\"youtubeId\":\"velho\"}')");
  globalThis.fetch = (async (input: Request | string | URL, init?: RequestInit) => {
    const url = new URL(String(input instanceof Request ? input.url : input));
    const fn = url.pathname.match(/\/rpc\/(\w+)$/)?.[1];
    try {
      if (fn) {
        const args = JSON.parse(String(init!.body)) as Record<string, unknown>;
        const names = Object.keys(args);
        await as(pg, "service_role", "", () => pg.query(
          `select ${fn}(${names.map((n, i) => `${n} => $${i + 1}`).join(",")})`,
          names.map((n) => (typeof args[n] === "object" ? JSON.stringify(args[n]) : args[n]))));
        return new Response(null, { status: 204 });
      }
      const id = url.searchParams.get("id")!.replace("eq.", "");
      const { rows } = await pg.query("select youtube_id, duration_s, config, archived_at from videos where id = $1", [id]);
      return Response.json(rows);
    } catch (e: any) {
      return Response.json({ code: e.code, message: e.message }, { status: 400 });
    }
  }) as typeof fetch;
});
after(async () => { globalThis.fetch = realFetch; await pg.close(); });

const post = (body: unknown, ua = IPHONE) => new Request("http://x/api/collect", {
  method: "POST", headers: { "content-type": "text/plain", "user-agent": ua }, body: typeof body === "string" ? body : JSON.stringify(body) });
const row = async (id: string) => (await pg.query<any>("select * from sessions where id = $1", [id])).rows[0];

describe("collect", () => {
  test("formato atual, com clique", async () => {
    const sessionId = crypto.randomUUID();
    const res = await core.handleCollect(post({ v: 2, sessionId, videoId: "v", youtubeId: "yt", unmuted: true, played: true, maxSecond: 70, watchedSeconds: 65, previewSeconds: 9, duration: 600, utm: { utm_source: "FB", utm_campaign: "a\u0000b" }, page: "loja.com/", clicks: [{ id: crypto.randomUUID(), button: "topo", second: 66 }, { id: "x" }] }), who);
    assert.equal(res.status, 204);
    const s = await row(sessionId);
    assert.deepEqual([s.model_v, s.country, s.device, s.os, s.browser, s.source, s.utm_campaign, s.max_second, s.preview_seconds, s.cta_clicks, s.page],
      [2, "BR", "mobile", "iOS", "Safari", "fb", "ab", 70, 9, 1, "loja.com/"]);
  });
  test("formato antigo continua aceito, pela casca da Netlify", async () => {
    const sessionId = crypto.randomUUID();
    const res = await netlify(post({ sessionId, videoId: "v", played: true, maxSecond: 30, watchedSeconds: 30 }), { ip: "1.1.1.1", geo: { country: { code: "PT" } } } as any);
    assert.equal(res.status, 204);
    const s = await row(sessionId);
    assert.deepEqual([s.model_v, s.country, s.max_second], [1, "PT", 30]);
    assert.equal((await core.handleCta(post({ sessionId, videoId: "v", buttonId: "b", atSecond: 9 }), who)).status, 204);
    assert.equal((await row(sessionId)).cta_clicks, 1);
  });
  test("recusas: corpo ruim 400, vídeo inexistente 404, robô ignorado", async () => {
    const sessionId = crypto.randomUUID();
    for (const bad of ["", "{", "[]", "null", { sessionId: "x", videoId: "v" }, { sessionId }]) {
      assert.equal((await core.handleCollect(post(bad), who)).status, 400);
    }
    assert.equal((await core.handleCollect(post({ v: 2, sessionId, videoId: "nada" }), who)).status, 404);
    assert.equal((await core.handleCollect(post({ v: 2, sessionId, videoId: "v" }, "Googlebot/2.1"), who)).status, 204);
    assert.equal(await row(sessionId), undefined);
  });
  test("limite é por sessão: um celular em loop não derruba os vizinhos de IP", async () => {
    const sessionId = crypto.randomUUID();
    const codes = [];
    for (let i = 0; i < 70; i++) codes.push((await core.handleCollect(post({ v: 2, sessionId, videoId: "v" }), who)).status);
    assert.equal(codes.at(-1), 429);
    assert.equal((await core.handleCollect(post({ v: 2, sessionId: crypto.randomUUID(), videoId: "v" }), who)).status, 204);
  });
});

test("config: colunas vencem o jsonb, com cache e CORS", async () => {
  const res = await core.handleConfig(new Request("http://x/api/config/v"));
  const body: any = await res.json();
  assert.deepEqual([res.status, body.youtubeId, body.durationSeconds, res.headers.get("access-control-allow-origin")], [200, "yt", 600, "*"]);
  assert.match(res.headers.get("cache-control")!, /s-maxage=300/);
  assert.equal((await core.handleConfig(new Request("http://x/api/config/nada"))).status, 404);
  assert.equal((await core.handleConfig(new Request("http://x/api/config/%E0%A4%A"))).status, 400);
});

test("user-agents reais", () => {
  const ua = core.parseUserAgent;
  assert.deepEqual(ua("Mozilla/5.0 (Linux; Android 13; SM-A135M) AppleWebKit/537.36 Chrome/120 [FBAN/EMA;FBAV/1]"), { device: "mobile", os: "Android", browser: "In-app (Meta)" });
  assert.equal(ua("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) AppleWebKit/605 CriOS/120 Mobile Safari/604").browser, "Chrome");
  for (const bot of ["Googlebot/2.1", "Mozilla/5.0 (compatible; bingbot/2.0)", "facebookexternalhit/1.1", "meta-externalagent/1.1", "WhatsApp/2.23", "HeadlessChrome/120"]) assert.ok(core.isBot(bot), bot);
  for (const human of [IPHONE, "Mozilla/5.0 (Linux; Android 11; CUBOT X50) Chrome/120 Mobile", "Mozilla/5.0 (Windows NT 10.0) Chrome/120"]) assert.ok(!core.isBot(human), human);
});

test("painel lê o que a API gravou", async () => {
  const o = await call(pg, "vsl2_overview('v')");
  assert.ok(o.visitors >= 3);
  assert.equal(o.pitch_visitors, 1);
});
