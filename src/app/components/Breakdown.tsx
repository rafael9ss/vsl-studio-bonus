import { useState } from "react";
import { fetchBreakdown, type BreakdownRow, type Dim, type Filters, type Scope } from "../lib/api";
import { clock, n, pct } from "../lib/format";
import { DIM_LABEL, DIM_UTM, dimValue } from "../lib/labels";
import { useAsync } from "../lib/useAsync";
import { Card, cx, Empty, ErrorNote, Help, Segmented, Skeleton } from "./ui";

const TABS: Dim[] = ["campaign", "medium", "content", "source", "device", "country", "variant"];
const TOP = 10;

type Column = { key: string; label: string; rank: (row: BreakdownRow) => number; cell: (row: BreakdownRow) => string };

const COLUMNS: Column[] = [
  { key: "visitors", label: "Visitantes", rank: (r) => r.visitors, cell: (r) => n(r.visitors) },
  { key: "play", label: "Play rate", rank: (r) => r.plays / Math.max(r.visitors, 1), cell: (r) => pct(r.plays, r.visitors) },
  { key: "time", label: "Tempo médio", rank: (r) => r.avg_watched, cell: (r) => clock(r.avg_watched) },
  { key: "pitch", label: "Chegou no pitch", rank: (r) => r.pitch / Math.max(r.plays, 1), cell: (r) => pct(r.pitch, r.plays) },
  { key: "clicks", label: "Clicaram", rank: (r) => r.clicks, cell: (r) => n(r.clicks) },
  { key: "rate", label: "Taxa de clique", rank: (r) => r.clicks / Math.max(r.plays, 1), cell: (r) => pct(r.clicks, r.plays) },
];

/** De onde vem quem assiste e quem clica. Uma linha vira filtro com um toque. */
export function Breakdown({
  videoId,
  scope,
  hasPitch,
  onFilters,
}: {
  videoId: string;
  scope: Scope;
  hasPitch: boolean;
  onFilters: (next: Filters) => void;
}) {
  const [dim, setDim] = useState<Dim>("campaign");
  const [sort, setSort] = useState("visitors");
  const [all, setAll] = useState(false);
  const rows = useAsync(() => fetchBreakdown(videoId, scope, dim), [videoId, scope, dim]);

  const columns = COLUMNS.filter((column) => column.key !== "pitch" || hasPitch);
  const { rank } = columns.find((column) => column.key === sort) ?? columns[0]!;
  const sorted = [...(rows.data ?? [])].sort((a, b) => rank(b) - rank(a) || b.visitors - a.visitors);
  const visible = all ? sorted : sorted.slice(0, TOP);
  const utm = DIM_UTM[dim];

  return (
    <Card>
      <header className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-1.5 text-sm font-semibold text-ink-100">
          De onde vêm
          <Help>Clique no título de uma coluna para ordenar, ou no nome de uma linha para ver a tela inteira só com aquele público.</Help>
        </h2>
        <Segmented
          label="Agrupar por"
          value={dim}
          options={TABS.map((key) => ({ key, label: DIM_LABEL[key] }))}
          onChange={(next) => {
            setDim(next);
            setAll(false);
          }}
        />
      </header>

      {rows.error ? (
        <ErrorNote error={rows.error} />
      ) : !rows.data ? (
        <Skeleton className="h-40" />
      ) : sorted.length === 0 ? (
        <Empty>Sem visitas neste período.</Empty>
      ) : utm && sorted.every((row) => row.value === "") ? (
        <Empty>
          Nenhuma visita chegou com <code className="text-ink-100">{utm}</code> no link. Coloque as UTMs nos seus anúncios para ver o
          resultado de cada {DIM_LABEL[dim].toLowerCase()} aqui.
        </Empty>
      ) : (
        <div className={cx("overflow-x-auto transition-opacity", rows.loading && "opacity-60")}>
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="text-xs text-ink-400">
                <th className="pb-2 text-left font-medium">{DIM_LABEL[dim]}</th>
                {columns.map((column) => (
                  <th key={column.key} className="pb-2 text-right font-medium" aria-sort={sort === column.key ? "descending" : undefined}>
                    <button
                      type="button"
                      onClick={() => setSort(column.key)}
                      className={cx("hover:text-ink-100", sort === column.key && "text-ink-100")}
                    >
                      {column.label}
                      {sort === column.key ? " ↓" : ""}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="num">
              {visible.map((row) => (
                <tr key={row.value} className="border-t border-ink-700 hover:bg-ink-800/50">
                  <td className="max-w-[280px] py-2 pr-3">
                    <button
                      type="button"
                      title={`Ver só: ${dimValue(dim, row.value)}`}
                      onClick={() => onFilters({ ...scope.filters, [dim]: row.value })}
                      className={cx(
                        "block max-w-full truncate text-left hover:text-brand-400 hover:underline",
                        row.value ? "font-medium text-ink-100" : "text-ink-400",
                      )}
                    >
                      {dimValue(dim, row.value)}
                    </button>
                  </td>
                  {columns.map((column) => (
                    <td key={column.key} className="py-2 text-right text-ink-100">
                      {column.cell(row)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {sorted.length > TOP ? (
            <button type="button" className="mt-3 text-xs text-brand-400 hover:underline" onClick={() => setAll((v) => !v)}>
              {all ? `Mostrar só as ${TOP} primeiras` : `Mostrar todas (${sorted.length})`}
            </button>
          ) : null}
        </div>
      )}
    </Card>
  );
}
