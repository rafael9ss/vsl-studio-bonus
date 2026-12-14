import { useState, type ReactNode } from "react";
import type { Dim, DimensionRow, Filters } from "../lib/api";
import { n } from "../lib/format";
import { DIM_LABEL, dimValue } from "../lib/labels";
import { addDays, dayOf, type Period, type PresetKey } from "../lib/period";
import { Button, Input, Segmented, Select } from "./ui";

const PRESETS: Array<{ key: PresetKey | "custom"; label: string }> = [
  { key: "today", label: "Hoje" },
  { key: "yesterday", label: "Ontem" },
  { key: "7", label: "7 dias" },
  { key: "30", label: "30 dias" },
  { key: "90", label: "90 dias" },
  { key: "all", label: "Tudo" },
  { key: "custom", label: "Escolher datas" },
];

const DIMS = Object.keys(DIM_LABEL) as Dim[];

export function FiltersBar({
  period,
  onPeriod,
  filters,
  onFilters,
  dimensions,
}: {
  period: Period;
  onPeriod: (next: Period) => void;
  filters: Filters;
  onFilters: (next: Filters) => void;
  dimensions: DimensionRow[];
}) {
  const [open, setOpen] = useState(false);
  const today = dayOf(Date.now());
  const active = DIMS.filter((dim) => filters[dim] !== undefined);
  const count = active.length + (filters.clicked === undefined ? 0 : 1);

  function set(dim: Dim, value: string | undefined) {
    const next = { ...filters };
    if (value === undefined) delete next[dim];
    else next[dim] = value;
    onFilters(next);
  }

  function setClicked(value: boolean | undefined) {
    const next = { ...filters };
    if (value === undefined) delete next.clicked;
    else next.clicked = value;
    onFilters(next);
  }

  return (
    <div className="min-w-0 space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <Segmented
          label="Período"
          value={period.preset}
          options={PRESETS}
          onChange={(key) =>
            onPeriod(key === "custom" ? { preset: "custom", from: addDays(today, -6), to: today } : { preset: key })
          }
        />
        <Button variant="ghost" className="py-1.5 text-xs" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
          Filtros{count > 0 ? ` (${count})` : ""} <span aria-hidden>{open ? "▴" : "▾"}</span>
        </Button>
      </div>

      {period.preset === "custom" ? (
        <div className="flex flex-wrap items-center gap-2 text-xs text-ink-300">
          <label className="flex items-center gap-2">
            De
            <Input
              type="date"
              className="w-auto py-1.5 text-xs [color-scheme:dark]"
              value={period.from}
              max={today}
              onChange={(event) => event.target.value && onPeriod({ ...period, from: event.target.value })}
            />
          </label>
          <label className="flex items-center gap-2">
            até
            <Input
              type="date"
              className="w-auto py-1.5 text-xs [color-scheme:dark]"
              value={period.to}
              max={today}
              onChange={(event) => event.target.value && onPeriod({ ...period, to: event.target.value })}
            />
          </label>
        </div>
      ) : null}

      {open ? (
        <div className="grid grid-cols-2 gap-3 rounded-xl border border-ink-700 bg-ink-900/70 p-3 sm:grid-cols-3 lg:grid-cols-5">
          {DIMS.map((dim) => {
            const list = dimensions.filter((row) => row.dim === dim);
            const selected = filters[dim];
            // o "=" na frente separa o filtro "sem campanha" (valor vazio) de "todos"
            return (
              <label key={dim} className="block min-w-0">
                <span className="mb-1 block text-xs text-ink-300">{DIM_LABEL[dim]}</span>
                <Select
                  value={selected === undefined ? "all" : `=${selected}`}
                  disabled={list.length === 0 && selected === undefined}
                  onChange={(event) => set(dim, event.target.value === "all" ? undefined : event.target.value.slice(1))}
                  className="py-1.5 text-xs disabled:opacity-50"
                >
                  <option value="all">{list.length === 0 ? "Sem dados" : "Todos"}</option>
                  {selected !== undefined && !list.some((row) => row.value === selected) ? (
                    <option value={`=${selected}`}>{dimValue(dim, selected)}</option>
                  ) : null}
                  {list.map((row) => (
                    <option key={row.value} value={`=${row.value}`}>
                      {dimValue(dim, row.value)} ({n(row.visitors)})
                    </option>
                  ))}
                </Select>
              </label>
            );
          })}
          <label className="block min-w-0">
            <span className="mb-1 block text-xs text-ink-300">Clicou no botão</span>
            <Select
              value={filters.clicked === undefined ? "" : filters.clicked ? "yes" : "no"}
              onChange={(event) => setClicked(event.target.value === "" ? undefined : event.target.value === "yes")}
              className="py-1.5 text-xs"
            >
              <option value="">Todos</option>
              <option value="yes">Só quem clicou</option>
              <option value="no">Só quem não clicou</option>
            </Select>
          </label>
        </div>
      ) : null}

      {count > 0 ? (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-ink-400">Mostrando só:</span>
          {active.map((dim) => (
            <Chip key={dim} onRemove={() => set(dim, undefined)}>
              {DIM_LABEL[dim]}: {dimValue(dim, filters[dim]!)}
            </Chip>
          ))}
          {filters.clicked !== undefined ? (
            <Chip onRemove={() => setClicked(undefined)}>
              {filters.clicked ? "Clicou no botão" : "Não clicou no botão"}
            </Chip>
          ) : null}
          <button type="button" className="text-brand-400 hover:underline" onClick={() => onFilters({})}>
            Limpar filtros
          </button>
        </div>
      ) : null}
    </div>
  );
}

function Chip({ children, onRemove }: { children: ReactNode; onRemove: () => void }) {
  return (
    <button
      type="button"
      title="Remover filtro"
      onClick={onRemove}
      className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-brand-600/60 bg-brand-500/10 px-2.5 py-1 text-ink-100 hover:border-brand-400"
    >
      <span className="truncate">{children}</span>
      <span aria-hidden>×</span>
    </button>
  );
}
