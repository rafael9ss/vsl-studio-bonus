import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { RetentionPoint } from "../lib/api";
import { clock, n } from "../lib/format";

export type Marker = { second: number; label: string; color: string };

type Row = { second: number; pct: number; viewers: number; comparePct?: number; compareViewers?: number };

/**
 * O gráfico que justifica a ferramenta inteira: onde, exatamente, as pessoas
 * abandonam a VSL. Os marcadores verticais (pitch, botão, mini-ganchos) são o
 * que transforma a curva em decisão — sem eles você vê a queda, mas não sabe
 * o que estava acontecendo ali.
 */
export function RetentionChart({
  data,
  markers,
  compare,
  compareLabel,
  height = 320,
}: {
  data: RetentionPoint[];
  markers: Marker[];
  compare?: RetentionPoint[];
  compareLabel?: string;
  height?: number;
}) {
  const rows: Row[] = data.map((point, index) => ({
    second: point.second,
    pct: Number(point.pct),
    viewers: Number(point.viewers),
    comparePct: compare?.[index] ? Number(compare[index]!.pct) : undefined,
    compareViewers: compare?.[index] ? Number(compare[index]!.viewers) : undefined,
  }));

  return (
    <div style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={rows} margin={{ top: 8, right: 12, bottom: 4, left: -14 }}>
          <defs>
            <linearGradient id="retention-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#22b8f0" stopOpacity={0.35} />
              <stop offset="100%" stopColor="#22b8f0" stopOpacity={0.02} />
            </linearGradient>
          </defs>

          <CartesianGrid stroke="#1d2230" vertical={false} />
          <XAxis
            dataKey="second"
            type="number"
            domain={[0, "dataMax"]}
            tickFormatter={(value: number) => clock(value)}
            stroke="#8a93a8"
            tick={{ fontSize: 11 }}
            tickLine={false}
          />
          <YAxis
            domain={[0, 100]}
            tickFormatter={(value: number) => `${value}%`}
            stroke="#8a93a8"
            tick={{ fontSize: 11 }}
            tickLine={false}
            axisLine={false}
            width={46}
          />
          <Tooltip
            content={({ active, payload }) => {
              if (!active || !payload?.length) return null;
              const row = payload[0]!.payload as Row;
              return (
                <div className="rounded-lg border border-ink-600 bg-ink-900 px-3 py-2 text-xs shadow-xl">
                  <p className="num font-semibold text-ink-100">{clock(row.second)}</p>
                  <p className="num mt-1 text-brand-400">
                    {row.pct.toFixed(1).replace(".", ",")}% · {n(row.viewers)} plays
                  </p>
                  {row.comparePct !== undefined ? (
                    <p className="num mt-0.5 text-warn">
                      {compareLabel ?? "Comparação"}: {row.comparePct.toFixed(1).replace(".", ",")}% ·{" "}
                      {n(row.compareViewers ?? 0)}
                    </p>
                  ) : null}
                </div>
              );
            }}
          />

          {markers.map((marker) => (
            <ReferenceLine
              key={`${marker.label}-${marker.second}`}
              x={marker.second}
              stroke={marker.color}
              strokeDasharray="4 4"
              label={{ value: marker.label, fill: marker.color, fontSize: 10, position: "top" }}
            />
          ))}

          <Area
            type="monotone"
            dataKey="pct"
            stroke="#22b8f0"
            strokeWidth={2}
            fill="url(#retention-fill)"
            isAnimationActive={false}
          />
          {compare ? (
            <Area
              type="monotone"
              dataKey="comparePct"
              stroke="#fbbf24"
              strokeWidth={2}
              strokeDasharray="5 3"
              fill="none"
              isAnimationActive={false}
            />
          ) : null}
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
