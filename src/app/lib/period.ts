/**
 * Períodos do painel, sempre no fuso de Brasília.
 *
 * O fuso é fixo, e não o do navegador, para o mesmo relatório mostrar os
 * mesmos números em qualquer computador — e bater com o dia do gerenciador de
 * anúncios e do checkout. Outro fuso: VITE_TIMEZONE no .env.
 */
export const TIMEZONE: string = import.meta.env?.VITE_TIMEZONE || "America/Sao_Paulo";

export type PresetKey = "today" | "yesterday" | "7" | "30" | "90" | "all";
export type Period = { preset: PresetKey } | { preset: "custom"; from: string; to: string };

export type Range = {
  from: string | null;
  to: string | null;
  /** mesmo tamanho, imediatamente antes; null quando não há com o que comparar */
  previous: { from: string; to: string } | null;
  days: number | null;
};

const DAY_MS = 86_400_000;

const partsFormat = new Intl.DateTimeFormat("en-CA", {
  timeZone: TIMEZONE, hourCycle: "h23",
  year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
});

/** O relógio de parede do fuso, lido como se fosse UTC. */
function wallClock(at: number): number {
  const p = Object.fromEntries(partsFormat.formatToParts(at).map((x) => [x.type, Number(x.value)]));
  return Date.UTC(p.year!, p.month! - 1, p.day!, p.hour!, p.minute!, p.second!);
}

/** "2026-12-13" no fuso do painel. */
export function dayOf(at: number | string | Date): string {
  return new Date(wallClock(new Date(at).getTime())).toISOString().slice(0, 10);
}

export function addDays(day: string, amount: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + amount * DAY_MS).toISOString().slice(0, 10);
}

/** Instante em que o dia começa no fuso do painel. */
export function startOfDay(day: string): string {
  const target = Date.parse(`${day}T00:00:00Z`);
  let guess = target;
  // duas voltas bastam mesmo em dia de mudança de horário de verão
  for (let i = 0; i < 2; i++) guess += target - wallClock(guess);
  return new Date(guess).toISOString();
}

export function rangeOf(period: Period, now = Date.now()): Range {
  if (period.preset === "all") return { from: null, to: null, previous: null, days: null };

  const today = dayOf(now);
  let first = today;
  let last = today;
  if (period.preset === "custom") {
    [first, last] = period.from <= period.to ? [period.from, period.to] : [period.to, period.from];
  } else if (period.preset === "yesterday") {
    first = last = addDays(today, -1);
  } else if (period.preset !== "today") {
    first = addDays(today, 1 - Number(period.preset));
  }

  const days = Math.round((Date.parse(`${last}T00:00:00Z`) - Date.parse(`${first}T00:00:00Z`)) / DAY_MS) + 1;
  const to = startOfDay(addDays(last, 1));
  // Hoje ainda não acabou: compara com o período anterior ATÉ ESTA HORA, senão
  // todo relatório da manhã pareceria uma queda.
  const previousTo = Date.parse(to) > now ? new Date(now - days * DAY_MS).toISOString() : startOfDay(first);

  return { from: startOfDay(first), to, previous: { from: startOfDay(addDays(first, -days)), to: previousTo }, days };
}

export function shortDay(day: string): string {
  return `${day.slice(8, 10)}/${day.slice(5, 7)}`;
}

/** "há 3 min" */
export function ago(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return "nunca";
  const s = Math.max(0, (now - new Date(iso).getTime()) / 1000);
  if (s < 60) return "agora mesmo";
  if (s < 3600) return `há ${Math.floor(s / 60)} min`;
  if (s < 86_400) return `há ${Math.floor(s / 3600)} h`;
  const days = Math.floor(s / 86_400);
  return days === 1 ? "há 1 dia" : `há ${days} dias`;
}
