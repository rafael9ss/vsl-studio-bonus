/**
 * Legendas próprias.
 *
 * O CC do YouTube não é estilizável e some junto com os controles que a gente
 * esconde. Aqui o VTT é baixado e renderizado por cima do player, com a fonte
 * e as cores que você configurar no painel.
 */

export type Cue = { from: number; to: number; text: string };

function parseTimestamp(value: string): number {
  // 00:01:02.500  ou  01:02.500
  const parts = value.trim().replace(",", ".").split(":");
  if (parts.length < 2) return NaN;
  const seconds = Number(parts.pop());
  const minutes = Number(parts.pop());
  const hours = parts.length ? Number(parts.pop()) : 0;
  if ([seconds, minutes, hours].some((n) => !Number.isFinite(n))) return NaN;
  return hours * 3600 + minutes * 60 + seconds;
}

export function parseVtt(source: string): Cue[] {
  const cues: Cue[] = [];
  const blocks = source.replace(/\r/g, "").split(/\n{2,}/);

  for (const block of blocks) {
    const lines = block.split("\n").filter((line) => line.trim() !== "");
    const arrowIndex = lines.findIndex((line) => line.includes("-->"));
    if (arrowIndex === -1) continue;

    const [rawFrom, rawTo] = lines[arrowIndex]!.split("-->");
    const from = parseTimestamp(rawFrom ?? "");
    const to = parseTimestamp((rawTo ?? "").split(/\s+/)[0] ?? "");
    if (!Number.isFinite(from) || !Number.isFinite(to)) continue;

    const text = lines
      .slice(arrowIndex + 1)
      .join("\n")
      .replace(/<[^>]+>/g, "")
      .trim();
    if (text) cues.push({ from, to, text });
  }

  return cues.sort((a, b) => a.from - b.from);
}

export async function loadCues(url: string): Promise<Cue[]> {
  try {
    const response = await fetch(url, { mode: "cors" });
    if (!response.ok) return [];
    return parseVtt(await response.text());
  } catch {
    return [];
  }
}

/** Busca binária: roda a cada tick, então precisa ser barata. */
export function cueAt(cues: Cue[], second: number): Cue | undefined {
  let low = 0;
  let high = cues.length - 1;
  while (low <= high) {
    const mid = (low + high) >> 1;
    const cue = cues[mid]!;
    if (second < cue.from) high = mid - 1;
    else if (second >= cue.to) low = mid + 1;
    else return cue;
  }
  return undefined;
}
