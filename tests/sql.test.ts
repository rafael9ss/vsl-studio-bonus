import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import type { PGlite } from "@electric-sql/pglite";
import { applyMigrations, as, call, createDb, migrations } from "./db.ts";

const OWNER = "00000000-0000-4000-8000-000000000001";
const STRANGER = "00000000-0000-4000-8000-000000000002";
const uuid = () => crypto.randomUUID();

let pg: PGlite;
before(async () => { pg = await createDb(); });
after(async () => { await pg.close(); });

async function video(id: string, duration = 600, config: object = { pitchSecond: 300 }, youtube = "yt1") {
  await pg.query("insert into videos (id, name, youtube_id, duration_s, config) values ($1,$1,$2,$3,$4)", [id, youtube, duration, JSON.stringify(config)]);
}
const ingest = (p: Record<string, unknown>) => call(pg, "vsl_ingest2($1::jsonb)", [JSON.stringify({ session_id: uuid(), youtube_id: "yt1", ...p })]);
const session = async (id: string) => (await pg.query<any>("select * from sessions where id = $1", [id])).rows[0];

describe("acesso", () => {
  test("sem login e com login de estranho não se lê nem se escreve nada", async () => {
    await video("acesso");
    await ingest({ video_id: "acesso", unmuted: true, max_second: 10 });
    await pg.query("insert into auth.users (id, email, created_at) values ($1,'dono','2026-01-01'),($2,'estranho','2026-02-01')", [OWNER, STRANGER]);

    // o estranho tenta entrar ANTES do dono: quem vira dono ainda é o mais antigo
    await as(pg, "authenticated", STRANGER, async () => {
      assert.equal(await call(pg, "vsl_access()"), false);
      assert.equal((await pg.query("select * from videos")).rows.length, 0);
      assert.equal((await pg.query("select * from sessions")).rows.length, 0);
      assert.equal((await call(pg, "vsl2_overview('acesso')")).views, 0);
      // a função antiga ignorava o RLS
      assert.equal(Number((await pg.query<any>("select * from vsl_overview('acesso')")).rows[0].views), 0);
      assert.equal((await pg.query("update videos set name = 'x' returning id")).rows.length, 0);
      await assert.rejects(pg.query("insert into videos (id) values ('invasor')"), /row-level security/);
      await assert.rejects(pg.query("insert into vsl_members (user_id) values ($1)", [STRANGER]), /permission denied/);
      await assert.rejects(call(pg, "vsl_ingest2('{}'::jsonb)"), /permission denied/);
      await assert.rejects(pg.query("insert into storage.objects (bucket_id, name) values ('vsl-media','x')"), /row-level security/);
    });
    await as(pg, "anon", "", async () => {
      assert.equal((await pg.query("select * from videos")).rows.length, 0);
      await assert.rejects(call(pg, "vsl2_overview('acesso')"), /permission denied/);
      await assert.rejects(call(pg, "vsl_access()"), /permission denied/);
    });
    await as(pg, "authenticated", OWNER, async () => {
      assert.equal(await call(pg, "vsl_access()"), true);
      assert.equal((await pg.query("select * from videos where id = 'acesso'")).rows.length, 1);
      assert.equal((await call(pg, "vsl2_overview('acesso')")).plays, 1);
      assert.equal((await pg.query("update videos set name = 'ok' where id = 'acesso' returning id")).rows.length, 1);
      await pg.query("insert into storage.objects (bucket_id, name) values ('vsl-media','x')");
    });
  });

  test("rodar as migrations de novo não reabre o acesso nem promove ninguém", async () => {
    await applyMigrations(pg);
    await as(pg, "authenticated", STRANGER, async () => {
      assert.equal(await call(pg, "vsl_access()"), false);
      assert.equal((await pg.query("select * from videos")).rows.length, 0);
      assert.equal(Number((await pg.query<any>("select * from vsl_overview('acesso')")).rows[0].views), 0);
    });
  });

  test("atualizar um banco já em uso mantém o dono e os dados", async () => {
    const old = await createDb({ migrate: false });
    const list = migrations();
    await applyMigrations(old, list.slice(0, 3));
    await old.query("insert into auth.users (id, email) values ($1,'dono')", [OWNER]);
    await old.query("insert into videos (id, duration_s) values ('v', 100)");
    await old.query("insert into sessions (id, video_id, played, unmuted, max_second) values ($1,'v',true,true,50),($2,'v',true,false,90)", [uuid(), uuid()]);
    await applyMigrations(old, list.slice(3));
    await as(old, "authenticated", OWNER, async () => {
      const o = await call(old, "vsl2_overview('v')");
      assert.deepEqual([o.views, o.plays, o.legacy_plays], [2, 1, 1]);
    });
    // o embed antigo, ainda em cache nas páginas, continua gravando
    await old.query("select vsl_ingest($1,'v','x','','BR','','mobile','','','','','{}',true,false,false,10,10,false)", [uuid()]);
    assert.equal((await old.query("select * from sessions")).rows.length, 3);
    await old.close();
  });
});

describe("ingestão", () => {
  test("prévia muda não vira play, tempo assistido nem retenção", async () => {
    await video("mudo");
    const id = uuid();
    await ingest({ session_id: id, video_id: "mudo", played: true, unmuted: false, completed: true, max_second: 400, watched_seconds: 400, preview_seconds: 400, duration: 600 });
    const s = await session(id);
    assert.deepEqual([s.max_second, s.watched_seconds, s.completed, s.preview_seconds], [0, 0, false, 400]);
    const o = await call(pg, "vsl2_overview('mudo')");
    assert.deepEqual([o.visitors, o.plays, o.pitch_visitors, o.complete_visitors], [1, 0, 0, 0]);
    assert.deepEqual(await call(pg, "vsl2_retention('mudo')"), []);
  });

  test("envio atrasado ou repetido nunca reduz nem duplica", async () => {
    await video("ordem");
    const id = uuid(), click = uuid();
    const full = { session_id: id, video_id: "ordem", unmuted: true, max_second: 120, watched_seconds: 110, duration: 600, clicks: [{ id: click, button: "topo", second: 118 }] };
    await ingest(full);
    await ingest(full);
    await ingest({ ...full, max_second: 30, watched_seconds: 20, clicks: [] });
    const s = await session(id);
    assert.deepEqual([s.max_second, s.watched_seconds, s.cta_clicks, s.first_cta_second], [120, 110, 1, 118]);
    await ingest({ ...full, clicks: [{ id: click, button: "topo", second: 118 }, { id: uuid(), button: "rodape", second: 90 }] });
    assert.deepEqual([(await session(id)).cta_clicks, (await session(id)).first_cta_second], [2, 90]);
  });

  test("clique que chega no primeiro envio da sessão é gravado", async () => {
    await video("clique");
    const id = uuid();
    await ingest({ session_id: id, video_id: "clique", unmuted: true, max_second: 5, clicks: [{ id: uuid(), button: "a", second: 5 }] });
    assert.equal((await session(id)).cta_clicks, 1);
  });

  test("uma sessão não muda de vídeo", async () => {
    await video("a1"); await video("a2");
    const id = uuid();
    await ingest({ session_id: id, video_id: "a1", unmuted: true, max_second: 5 });
    await ingest({ session_id: id, video_id: "a2", unmuted: true, max_second: 99, clicks: [{ id: uuid(), button: "x", second: 1 }] });
    const s = await session(id);
    assert.deepEqual([s.video_id, s.max_second, s.cta_clicks], ["a1", 5, 0]);
  });

  test("vídeo inexistente devolve o código que a API traduz em 404", async () => {
    await assert.rejects(ingest({ video_id: "nao-existe" }), (e: any) => e.code === "P0002");
  });

  test("duração: preenche quando zerada; depois só muda por consenso", async () => {
    const dur = async () => (await pg.query<any>("select duration_s from videos where id = 'dur'")).rows[0].duration_s;
    await video("dur", 0);
    await ingest({ video_id: "dur", duration: 900 });
    assert.equal(await dur(), 900);
    await ingest({ video_id: "dur", duration: 5 });
    assert.equal(await dur(), 900, "um envio isolado não muda a régua");
    await ingest({ video_id: "dur", duration: 1200, youtube_id: "outro" });
    await ingest({ video_id: "dur", duration: 1200 }); await ingest({ video_id: "dur", duration: 1200 });
    assert.equal(await dur(), 900);
    await ingest({ video_id: "dur", duration: 1200 });
    assert.equal(await dur(), 1200);
  });

  test("duração antiga no painel não corta a sessão", async () => {
    await video("corte", 60);
    const id = uuid();
    await ingest({ session_id: id, video_id: "corte", unmuted: true, duration: 1800, max_second: 1500, watched_seconds: 1400 });
    assert.equal((await session(id)).max_second, 1500);
    const absurd = uuid();
    await ingest({ session_id: absurd, video_id: "corte", unmuted: true, duration: 1800, max_second: 999999 });
    assert.equal((await session(absurd)).max_second, 1802);
  });
});

describe("consultas conferidas contra cálculo direto", () => {
  type S = { who: string; unmuted: boolean; max: number; watched: number; clicks: number; completed: boolean; at: Date; device: string; campaign: string };
  const rows: S[] = [];
  const DUR = 1777, PITCH = 900;
  const uniq = (list: S[]) => new Set(list.map((s) => s.who)).size;
  const brt = (d: Date) => new Date(d.getTime() - 3 * 3600_000).toISOString();

  before(async () => {
    await video("calc", DUR, { pitchSecond: PITCH });
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const base = Date.now() - 6 * 86400_000;
    for (let i = 0; i < 900; i++) {
      const unmuted = rnd() < 0.6, completed = unmuted && rnd() < 0.05;
      const max = unmuted ? (completed ? DUR - 1 : Math.floor(rnd() * rnd() * DUR)) : 0;
      rows.push({
        who: `p${Math.floor(rnd() * 700)}`, unmuted, completed, max, watched: Math.floor(max * 0.9),
        clicks: rnd() < 0.1 ? 1 + Math.floor(rnd() * 2) : 0, at: new Date(base + rnd() * 5.5 * 86400_000),
        device: rnd() < 0.7 ? "mobile" : "desktop", campaign: rnd() < 0.5 ? "c1" : rnd() < 0.5 ? "c2" : "",
      });
    }
    for (const r of rows) {
      await pg.query(
        `insert into sessions (id, video_id, visitor_id, unmuted, completed, max_second, watched_seconds, cta_clicks, started_at, device, utm_campaign, duration_s, youtube_id, model_v)
         values ($1,'calc',$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'yt1',2)`,
        [uuid(), r.who, r.unmuted, r.completed, r.max, r.watched, r.clicks, r.at.toISOString(), r.device, r.campaign, DUR]);
    }
    await pg.query("insert into sessions (id, video_id, unmuted, is_test, max_second) values ($1,'calc',true,true,1000)", [uuid()]);
  });

  for (const [label, filter, keep] of [
    ["sem filtro", {}, () => true],
    ["só mobile", { device: "mobile" }, (s: S) => s.device === "mobile"],
    ["campanha vazia", { campaign: "" }, (s: S) => s.campaign === ""],
    ["só quem clicou", { clicked: true }, (s: S) => s.clicks > 0],
  ] as Array<[string, object, (s: S) => boolean]>) {
    test(`visão geral, retenção e recortes — ${label}`, async () => {
      const f = JSON.stringify(filter), set = rows.filter(keep), plays = set.filter((s) => s.unmuted);
      const o = await call(pg, "vsl2_overview('calc', null, null, $1::jsonb)", [f]);
      assert.equal(o.views, set.length);
      assert.equal(o.visitors, uniq(set));
      assert.equal(o.plays, plays.length);
      assert.equal(o.play_visitors, uniq(plays));
      assert.equal(o.pitch_visitors, uniq(plays.filter((s) => s.max >= PITCH)));
      assert.equal(o.click_visitors, uniq(plays.filter((s) => s.clicks > 0)));
      assert.equal(o.clicks, set.reduce((a, s) => a + s.clicks, 0));
      assert.ok(Math.abs(o.engagement - (100 * plays.reduce((a, s) => a + s.watched, 0)) / (plays.length * DUR)) < 0.06);

      const curve = await call<any[]>(pg, "vsl2_retention('calc', null, null, $1::jsonb)", [f]);
      assert.equal(curve.length, 241);
      assert.deepEqual([curve[0].second, curve[0].pct, curve[240].second], [0, 100, DUR]);
      for (const p of curve) {
        assert.equal(p.viewers, plays.filter((s) => (s.completed ? DUR : s.max) >= p.second).length, `segundo ${p.second}`);
      }

      const byCampaign = await call<any[]>(pg, "vsl2_breakdown('calc','campaign', null, null, $1::jsonb)", [f]);
      for (const row of byCampaign) {
        const part = set.filter((s) => s.campaign === row.value);
        assert.equal(row.visitors, uniq(part));
        assert.equal(row.clicks, uniq(part.filter((s) => s.unmuted && s.clicks > 0)));
      }
    });
  }

  test("evolução: dia vira à meia-noite de Brasília e não faltam dias", async () => {
    const series = await call<any[]>(pg, "vsl2_timeseries('calc')");
    for (const p of series) {
      assert.equal(p.visitors, uniq(rows.filter((s) => brt(s.at).slice(0, 10) === p.bucket.slice(0, 10))), p.bucket);
    }
    for (let i = 1; i < series.length; i++) {
      assert.equal(Date.parse(series[i].bucket + "Z") - Date.parse(series[i - 1].bucket + "Z"), 86400_000);
    }
    const hourly = await call<any[]>(pg, "vsl2_timeseries('calc', null, null, '{}', 'hour')");
    assert.ok(hourly.length > 120);
  });

  test("22h de Brasília cai no mesmo dia, não no seguinte", async () => {
    await video("fuso");
    await pg.query("insert into sessions (id, video_id, visitor_id, started_at) values ($1,'fuso','x','2026-03-11T01:00:00Z')", [uuid()]);
    const series = await call<any[]>(pg, "vsl2_timeseries('fuso','2026-03-10T03:00:00Z','2026-03-12T03:00:00Z')");
    assert.deepEqual(series.map((p) => [p.bucket, p.visitors]), [["2026-03-10T00:00", 1], ["2026-03-11T00:00", 0]]);
  });

  test("horários respeitam o filtro", async () => {
    const cells = await call<any[]>(pg, "vsl2_hours('calc', null, null, '{\"device\":\"mobile\"}')");
    for (const c of cells) {
      const part = rows.filter((s) => s.device === "mobile" && new Date(brt(s.at)).getUTCDay() === c.dow && new Date(brt(s.at)).getUTCHours() === c.hour);
      assert.equal(c.visitors, uniq(part));
    }
  });

  test("filtros, saúde, ao vivo e lista", async () => {
    const dims = await call<any[]>(pg, "vsl2_dimensions('calc')");
    assert.equal(dims.find((d) => d.dim === "device" && d.value === "mobile").visitors, uniq(rows.filter((s) => s.device === "mobile")));
    assert.ok(!dims.some((d) => d.value === ""));

    await video("saude");
    await ingest({ video_id: "saude", error: "yt-150", visitor_id: "a", page: "loja.com/vsl" });
    await ingest({ video_id: "saude", played: true, unmuted: true, max_second: 12 });
    await ingest({ video_id: "saude", visitor_id: "b" });
    const h = await call(pg, "vsl2_health('saude')");
    assert.deepEqual([h.sessions, h.not_started, h.no_storage, h.errors], [3, 1, 1, [{ code: "yt-150", count: 1 }]]);
    assert.equal(h.pages[0].page, "loja.com/vsl");
    assert.equal((await call<any[]>(pg, "vsl2_live('saude')")).length, 1);
    const list = await call(pg, "vsl2_list_stats(now() - interval '7 days')");
    assert.equal(list.saude.visitors, 3);
    assert.equal(list.calc.visitors, uniq(rows));
  });

  test("pitch inválido na configuração não derruba a consulta", async () => {
    await video("pitch-ruim", 100, { pitchSecond: {} });
    const o = await call(pg, "vsl2_overview('pitch-ruim')");
    assert.deepEqual([o.pitch_second, o.pitch_visitors], [null, 0]);
  });

  test("trocar o vídeo do YouTube: cada um é medido pela própria duração", async () => {
    await video("troca", 1000, {}, "novo");
    for (let i = 0; i < 4; i++) await ingest({ video_id: "troca", youtube_id: "velho", duration: 100, unmuted: true, completed: true, max_second: 99 });
    const old = await call<any[]>(pg, "vsl2_retention('troca', null, null, '{\"youtube\":\"velho\"}')");
    assert.deepEqual([old.at(-1).second, old.at(-1).pct], [100, 100]);
  });
});
