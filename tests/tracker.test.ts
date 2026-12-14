import { afterEach, beforeEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { createTracker } from "../src/embed/tracker.ts";

/** O mínimo de navegador que o tracker enxerga. */
type Sent = { via: "fetch" | "beacon"; body: any };
let sent: Sent[];
let respond: () => Promise<{ ok: boolean; status: number }>;
let doc: EventTarget & { visibilityState: string; referrer: string };
let win: EventTarget & { location: { search: string; hostname: string; pathname: string } };
let nav: { webdriver: boolean; sendBeacon: (url: string, blob: Blob) => boolean };
let beaconBodies: Promise<void>[];

const define = (name: string, value: unknown) => Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });

beforeEach(() => {
  mock.timers.enable({ apis: ["setTimeout", "Date"], now: 1_000_000 });
  sent = []; beaconBodies = [];
  respond = async () => ({ ok: true, status: 204 });
  doc = Object.assign(new EventTarget(), { visibilityState: "visible", referrer: "" });
  win = Object.assign(new EventTarget(), { location: { search: "?utm_campaign=c1&email=x@y.z", hostname: "loja.com", pathname: "/vsl" } });
  nav = {
    webdriver: false,
    sendBeacon: (_url, blob) => {
      const entry: Sent = { via: "beacon", body: null };
      sent.push(entry);
      beaconBodies.push(blob.text().then((t) => { entry.body = JSON.parse(t); }));
      return true;
    },
  };
  const store = new Map<string, string>();
  define("document", doc); define("window", win); define("navigator", nav);
  define("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) });
  define("fetch", async (_url: string, init: { body: string }) => { sent.push({ via: "fetch", body: JSON.parse(init.body) }); return respond(); });
});
afterEach(() => mock.timers.reset());

const settle = async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); await Promise.all(beaconBodies); };
const pass = async (ms: number) => { for (let t = 0; t < ms; t += 1000) { mock.timers.tick(1000); await settle(); } };
const make = (extra = {}) => createTracker({ endpoint: "/api", videoId: "v", youtubeId: "yt", variant: "", isTest: false, ...extra });
const show = (state: string) => { doc.visibilityState = state; doc.dispatchEvent(new Event("visibilitychange")); };
const last = () => sent.at(-1)!.body;

describe("o que conta como assistido", () => {
  test("40s mudos + recomeçar + 10s com som = 10s, não 40s", async () => {
    const t = make();
    for (let s = 0; s < 40; s += 0.25) t.mark(s);
    t.markUnmuted();
    for (let s = 0; s <= 10; s += 0.25) t.mark(s);
    show("hidden"); await settle();
    assert.deepEqual([last().maxSecond, last().watchedSeconds, last().previewSeconds, last().unmuted], [10, 11, 40, true]);
  });
  test("prévia que chega ao fim não é 'assistiu até o fim'", async () => {
    const t = make();
    t.markCompleted(); show("hidden"); await settle();
    assert.equal(sent.some((s) => s.body.completed), false);
    t.markUnmuted(); t.markCompleted(); show("visible"); show("hidden"); await settle();
    assert.equal(last().completed, true);
  });
  test("rever um trecho não soma; aba lenta não perde segundos; pulo não preenche", async () => {
    const t = make(); t.markUnmuted();
    for (const s of [0, 1, 2, 3, 0, 1, 2, 3]) t.mark(s);
    for (const s of [6, 9, 12]) t.mark(s); // lido a cada 3s em segundo plano
    t.mark(300); // retomou de outro ponto
    show("hidden"); await settle();
    assert.deepEqual([last().watchedSeconds, last().maxSecond], [14, 300]);
  });
});

describe("entrega", () => {
  test("registra a visita na hora, com campanha e página sem dados pessoais", async () => {
    make(); await settle();
    assert.equal(sent.length, 1);
    assert.deepEqual([last().v, last().utm, last().page], [2, { utm_campaign: "c1" }, "loja.com/vsl"]);
    assert.ok(!JSON.stringify(last()).includes("x@y.z"));
  });
  test("página pré-carregada só conta quando alguém a vê", async () => {
    doc.visibilityState = "hidden";
    make(); await pass(20_000);
    assert.equal(sent.length, 0);
    show("visible"); await settle();
    assert.equal(sent.length, 1);
  });
  test("navegador automatizado e preview do painel não enviam nada", async () => {
    nav.webdriver = true; make().markUnmuted(); await pass(20_000);
    nav.webdriver = false; make({ enabled: false }).markUnmuted(); await pass(20_000);
    assert.equal(sent.length, 0);
  });
  test("servidor fora do ar: insiste até entregar o estado atual", async () => {
    respond = async () => ({ ok: false, status: 500 });
    const t = make(); t.markUnmuted(); t.mark(7); await pass(60_000);
    const during = sent.length;
    assert.ok(during >= 2 && during < 8, `tentativas: ${during}`);
    respond = async () => ({ ok: true, status: 204 });
    await pass(150_000);
    assert.equal(last().maxSecond, 7);
    const after = sent.length;
    await pass(120_000);
    assert.equal(sent.length, after, "entregue, para de insistir");
  });
  test("sem rede também insiste; vídeo inexistente desiste", async () => {
    respond = async () => { throw new TypeError("offline"); };
    make(); await pass(30_000);
    assert.ok(sent.length >= 2);
    sent = []; respond = async () => ({ ok: false, status: 404 });
    const b = make(); await settle(); sent = [];
    b.markUnmuted(); b.mark(3); await pass(60_000);
    assert.equal(sent.filter((s) => s.body.sessionId === b.sessionId).length, 0);
  });
  test("saiu e voltou: o que foi por beacon é confirmado de novo", async () => {
    const t = make(); await settle(); t.markUnmuted(); await settle(); t.mark(3);
    show("hidden"); await settle();
    assert.equal(sent.at(-1)!.via, "beacon");
    show("visible"); await settle();
    assert.deepEqual([sent.at(-1)!.via, last().maxSecond], ["fetch", 3]);
  });
  test("parado na página sem novidade não gera requisição", async () => {
    const t = make(); await settle();
    for (let s = 0; s < 120; s++) { t.mark(s); await pass(1000); }
    assert.equal(sent.length, 1);
  });
});

describe("cliques", () => {
  test("vai na hora, sobrevive nos envios seguintes com o mesmo id e ignora toque duplo", async () => {
    const t = make(); t.markUnmuted(); await settle();
    t.trackCta("topo", 12.7); t.trackCta("topo", 12.8); await settle();
    assert.equal(sent.at(-1)!.via, "beacon");
    const [click] = last().clicks;
    assert.deepEqual([last().clicks.length, click.button, click.second], [1, "topo", 12]);
    await pass(6000);
    assert.equal(sent.at(-1)!.via, "fetch");
    assert.equal(last().clicks[0].id, click.id);
    await pass(1000); t.trackCta("topo", 20); await settle();
    assert.equal(last().clicks.length, 2);
  });
});
