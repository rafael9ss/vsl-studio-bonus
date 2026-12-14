/**
 * Barra de progresso não-linear ("progresso inteligente").
 *
 * A ideia: nos primeiros minutos a barra corre depressa, dando a sensação de
 * que o vídeo é curto; perto do pitch ela quase para, escondendo quanto ainda
 * falta. `points` são pares [segundo real, segundo exibido] e o resto é
 * interpolação linear entre eles.
 *
 * Com [[0,0],[60,300],[1200,1500],[1800,1800]] num vídeo de 30 minutos, o
 * primeiro minuto já pinta 17% da barra e os 10 minutos do pitch pintam só 17%.
 */

export type ProgressMapper = {
  /** posição da barra, de 0 a 100 */
  pct(realSecond: number): number;
  /** tempo que o espectador enxerga, em segundos */
  shown(realSecond: number): number;
  /** duração aparente do vídeo, em segundos */
  shownTotal: number;
};

export function createProgressMapper(points: Array<[number, number]>, duration: number): ProgressMapper {
  const total = Math.max(duration, 1);

  const clean = (points ?? [])
    .filter((p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]))
    .map(([real, shown]) => [Math.max(0, Math.min(real, total)), Math.max(0, shown)] as [number, number])
    .sort((a, b) => a[0] - b[0]);

  // Sem pontos configurados a barra é linear — o comportamento de sempre.
  if (clean.length === 0) {
    return {
      pct: (s) => Math.max(0, Math.min(100, (s / total) * 100)),
      shown: (s) => Math.max(0, Math.min(s, total)),
      shownTotal: total,
    };
  }

  const nodes: Array<[number, number]> = [];
  if (clean[0]![0] > 0) nodes.push([0, 0]);
  for (const point of clean) {
    const last = nodes[nodes.length - 1];
    if (last && point[0] === last[0]) continue;
    // o tempo exibido nunca pode andar para trás
    nodes.push([point[0], last ? Math.max(point[1], last[1]) : point[1]]);
  }

  const lastNode = nodes[nodes.length - 1]!;
  if (lastNode[0] < total) nodes.push([total, lastNode[1] + (total - lastNode[0])]);

  const shownTotal = Math.max(nodes[nodes.length - 1]![1], 1);

  function shown(realSecond: number): number {
    const s = Math.max(0, Math.min(realSecond, total));
    for (let i = 1; i < nodes.length; i++) {
      const [x1, y1] = nodes[i]!;
      const [x0, y0] = nodes[i - 1]!;
      if (s <= x1) {
        if (x1 === x0) return y1;
        return y0 + ((s - x0) / (x1 - x0)) * (y1 - y0);
      }
    }
    return shownTotal;
  }

  return {
    shown,
    shownTotal,
    pct: (s) => Math.max(0, Math.min(100, (shown(s) / shownTotal) * 100)),
  };
}

export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(s / 3600);
  const minutes = Math.floor((s % 3600) / 60);
  const seconds = s % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${minutes}:${pad(seconds)}`;
}
