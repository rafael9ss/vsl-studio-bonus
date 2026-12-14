import { n, pct } from "../lib/format";

export type FunnelStep = { label: string; value: number; hint?: string };

/**
 * Funil em degraus. A largura de cada barra é relativa ao topo do funil, e o
 * percentual mostrado é sempre contra o passo anterior — é ali que se enxerga
 * qual etapa está sangrando.
 */
export function Funnel({ steps }: { steps: FunnelStep[] }) {
  const top = steps[0]?.value ?? 0;

  return (
    <ol className="space-y-2">
      {steps.map((step, index) => {
        const previous = index === 0 ? step.value : steps[index - 1]!.value;
        const width = top === 0 ? 0 : Math.max((step.value / top) * 100, 1.5);
        const drop = index === 0 ? null : previous - step.value;

        return (
          <li key={step.label}>
            <div className="mb-1 flex items-baseline justify-between gap-3 text-xs">
              <span className="font-medium text-ink-100">{step.label}</span>
              <span className="num text-ink-300">
                {n(step.value)}
                <span className="ml-2 text-ink-400">{pct(step.value, top)}</span>
              </span>
            </div>
            <div className="h-7 overflow-hidden rounded-md bg-ink-800">
              <div
                className="flex h-full items-center bg-linear-to-r from-brand-600 to-brand-400 px-2"
                style={{ width: `${width}%` }}
              />
            </div>
            {drop !== null && drop > 0 ? (
              <p className="num mt-1 text-[11px] text-ink-400">
                −{n(drop)} em relação ao passo anterior ({pct(drop, previous)})
              </p>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}
