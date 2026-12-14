import { test } from "node:test";
import assert from "node:assert/strict";
import { ago, dayOf, rangeOf, startOfDay } from "../src/app/lib/period.ts";
import { parseTime } from "../src/app/lib/time.ts";
import { toCsv } from "../src/app/lib/format.ts";
import { extractYoutubeId, isYoutubeId } from "../src/app/lib/youtube.ts";

// 13/12/2026 22:30 em Brasília — em UTC já é dia 14
const NOW = Date.parse("2026-12-14T01:30:00Z");

test("o dia é o de Brasília, não o de UTC", () => {
  assert.equal(dayOf(NOW), "2026-12-13");
  assert.equal(startOfDay("2026-12-13"), "2026-12-13T03:00:00.000Z");
  assert.equal(startOfDay("2018-12-13"), "2018-12-13T02:00:00.000Z"); // ainda havia horário de verão
});
test("hoje compara com ontem até a mesma hora", () => {
  assert.deepEqual(rangeOf({ preset: "today" }, NOW), {
    from: "2026-12-13T03:00:00.000Z", to: "2026-12-14T03:00:00.000Z", days: 1,
    previous: { from: "2026-12-12T03:00:00.000Z", to: "2026-12-13T01:30:00.000Z" } });
});
test("7 dias inclui hoje; ontem compara com o dia inteiro anterior", () => {
  const week = rangeOf({ preset: "7" }, NOW);
  assert.deepEqual([week.from, week.days, week.previous!.from], ["2026-12-07T03:00:00.000Z", 7, "2026-11-30T03:00:00.000Z"]);
  const y = rangeOf({ preset: "yesterday" }, NOW);
  assert.deepEqual([y.from, y.to, y.previous], ["2026-12-12T03:00:00.000Z", "2026-12-13T03:00:00.000Z", { from: "2026-12-11T03:00:00.000Z", to: "2026-12-12T03:00:00.000Z" }]);
});
test("período personalizado aceita as datas invertidas", () => {
  const a = rangeOf({ preset: "custom", from: "2026-11-10", to: "2026-11-01" }, NOW);
  assert.deepEqual([a.from, a.to, a.days], ["2026-11-01T03:00:00.000Z", "2026-11-11T03:00:00.000Z", 10]);
});
test("tempo relativo", () => {
  assert.deepEqual([ago(null), ago(new Date(NOW - 5000).toISOString(), NOW), ago(new Date(NOW - 26 * 3600e3).toISOString(), NOW)], ["nunca", "agora mesmo", "há 1 dia"]);
});
test("tempo digitado", () => {
  assert.deepEqual(["12:30", "90", "1:02:03", " 45s ", "1:75", "abc", ""].map(parseTime), [750, 90, 3723, 45, null, null, null]);
});
test("CSV não executa fórmula vinda de uma UTM", () => {
  assert.equal(toCsv([{ a: "=HYPERLINK(1)", b: -5, c: "x;y" }]), "a;b;c\n'=HYPERLINK(1);-5;\"x;y\"");
});
test("link do YouTube", () => {
  for (const s of ["https://www.youtube.com/watch?v=aqz-KE-bpKQ&t=3", "youtu.be/aqz-KE-bpKQ?si=1", "https://youtube.com/shorts/aqz-KE-bpKQ?feature=share", "aqz-KE-bpKQ"])
    assert.equal(extractYoutubeId(s), "aqz-KE-bpKQ");
  assert.ok(isYoutubeId("aqz-KE-bpKQ") && !isYoutubeId("minha-vsl") && !isYoutubeId(""));
});
