import type { HourCell } from "../lib/api";
import { DOW_LABELS, n } from "../lib/format";

/**
 * Melhores horários: dia da semana × hora, no fuso de Brasília.
 * A intensidade é relativa ao pico da própria tabela.
 */
export function HoursHeatmap({ cells, metric }: { cells: HourCell[]; metric: "visitors" | "plays" | "clicks" }) {
  const grid = new Map<string, number>();
  let peak = 0;

  for (const cell of cells) {
    const value = Number(cell[metric] ?? 0);
    grid.set(`${cell.dow}-${cell.hour}`, value);
    if (value > peak) peak = value;
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] border-separate border-spacing-[2px]">
        <thead>
          <tr>
            <th className="w-9" />
            {Array.from({ length: 24 }, (_, hour) => (
              <th key={hour} className="num text-[10px] font-medium text-ink-400">
                {hour}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {DOW_LABELS.map((label, dow) => (
            <tr key={label}>
              <th className="pr-1 text-right text-[11px] font-medium text-ink-400">{label}</th>
              {Array.from({ length: 24 }, (_, hour) => {
                const value = grid.get(`${dow}-${hour}`) ?? 0;
                const intensity = peak === 0 ? 0 : value / peak;
                return (
                  <td
                    key={hour}
                    title={`${label} ${String(hour).padStart(2, "0")}h — ${n(value)}`}
                    className="h-6 rounded-[3px]"
                    style={{
                      background:
                        value === 0 ? "#141821" : `color-mix(in oklab, #22b8f0 ${12 + intensity * 88}%, #0d0f14)`,
                    }}
                  />
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
