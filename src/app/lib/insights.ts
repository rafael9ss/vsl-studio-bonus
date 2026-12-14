import type { RetentionPoint } from "./api";

/** % de plays ainda assistindo no segundo pedido. */
export function pctAt(curve: RetentionPoint[], second: number): number {
  let value = 0;
  for (const point of curve) {
    if (point.second > second) break;
    value = point.pct;
  }
  return value;
}

/** Primeiro instante em que metade do público já foi embora. */
export function halfLife(curve: RetentionPoint[]): number | null {
  return curve.find((point) => point.pct <= 50)?.second ?? null;
}

/**
 * Trecho que mais perde gente, medido em janelas de ~3% do vídeo. O começo
 * fica de fora: a maior queda de toda VSL é nos primeiros segundos, e dizer
 * isso não ajuda ninguém a decidir onde mexer.
 */
export function steepestDrop(curve: RetentionPoint[]): { from: number; to: number; lost: number } | null {
  if (curve.length < 12) return null;
  const size = Math.max(2, Math.round(curve.length * 0.03));
  const duration = curve[curve.length - 1]!.second;
  const start = Math.min(30, duration * 0.1);
  let best: { from: number; to: number; lost: number } | null = null;

  for (let i = 0; i + size < curve.length; i++) {
    const a = curve[i]!;
    const b = curve[i + size]!;
    // o fim do vídeo também não é abandono
    if (a.second < start || b.second > duration * 0.97) continue;
    const lost = a.pct - b.pct;
    if (lost > (best?.lost ?? 0)) best = { from: a.second, to: b.second, lost };
  }
  return best && best.lost >= 1 ? best : null;
}
