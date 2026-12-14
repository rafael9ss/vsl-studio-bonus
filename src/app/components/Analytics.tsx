import { useMemo, useState } from "react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import {
  configOf,
  CSV_LIMIT,
  fetchDimensions,
  fetchHealth,
  fetchHours,
  fetchLive,
  fetchOverview,
  fetchRetention,
  fetchSessions,
  fetchTimeseries,
  getVideo,
  type Filters,
  type Overview,
  type RetentionPoint,
  type Scope,
  type SeriesPoint,
} from "../lib/api";
import { clock, downloadCsv, n, pct, toCsv } from "../lib/format";
import { halfLife, pctAt, steepestDrop } from "../lib/insights";
import { dimValue, SERIES } from "../lib/labels";
import { ago, dayOf, rangeOf, shortDay, type Period } from "../lib/period";
import { navigate, videoPath } from "../lib/router";
import { useAsync, useInterval } from "../lib/useAsync";
import { Breakdown } from "./Breakdown";
import { FiltersBar } from "./Filters";
import { Funnel } from "./Funnel";
import { HealthCard } from "./HealthCard";
import { HoursHeatmap } from "./HoursHeatmap";
import { RetentionChart, type Marker } from "./RetentionChart";
import {
  Button,
  Card,
  CardTitle,
  cx,
  Empty,
  ErrorNote,
  Help,
  Metric,
  Notice,
  Segmented,
  Skeleton,
  type DeltaValue,
} from "./ui";

type Grain = "hour" | "day" | "week";
const HOURLY_MAX_DAYS = 31;

export function Analytics({ videoId }: { videoId: string }) {
  const [period, setPeriod] = useState<Period>({ preset: "7" });
  const [filters, setFilters] = useState<Filters>({});
  const [grain, setGrain] = useState<Grain>("day");
  const [heatMetric, setHeatMetric] = useState<"visitors" | "plays" | "clicks">("plays");
  const [compare, setCompare] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<unknown>(null);
  const [refreshes, setRefreshes] = useState(0);

  // `refreshes` entra para "hoje" andar junto com o relógio ao atualizar
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const range = useMemo(() => rangeOf(period), [period, refreshes]);
  const scope = useMemo<Scope>(() => ({ from: range.from, to: range.to, filters }), [range, filters]);
  const previous = useMemo<Scope | null>(() => (range.previous ? { ...range.previous, filters } : null), [range, filters]);

  const video = useAsync(() => getVideo(videoId), [videoId]);
  const overview = useAsync(() => fetchOverview(videoId, scope), [videoId, scope]);
  const before = useAsync(() => fetchOverview(videoId, previous!), [videoId, previous], previous !== null);
  const retention = useAsync(() => fetchRetention(videoId, scope), [videoId, scope]);
  const retentionBefore = useAsync(
    () => fetchRetention(videoId, previous!),
    [videoId, previous],
    compare && previous !== null,
  );
  const series = useAsync(() => fetchTimeseries(videoId, scope, grain), [videoId, scope, grain]);
  const hours = useAsync(() => fetchHours(videoId, scope), [videoId, scope]);
  const dimensions = useAsync(() => fetchDimensions(videoId, scope), [videoId, range]);
  const health = useAsync(() => fetchHealth(videoId, range.from, range.to), [videoId, range]);
  const live = useAsync(() => fetchLive(videoId), [videoId]);
  useInterval(live.reload, 15_000);

  const config = useMemo(() => configOf(video.data), [video.data]);
  const markers = useMemo<Marker[]>(() => {
    const list: Marker[] = [];
    if (config.pitchSecond !== null) list.push({ second: config.pitchSecond, label: "pitch", color: "#fbbf24" });
    if (config.cta.enabled) list.push({ second: config.cta.showAtSecond, label: "botão", color: "#34d399" });
    for (const hook of config.hooks) list.push({ second: hook.from, label: "gancho", color: "#a78bfa" });
    return list;
  }, [config]);

  const stats = overview.data;
  const prior = previous && before.data && before.data.visitors > 0 ? before.data : null;
  const curve = retention.data ?? [];
  const youtubeIds = (dimensions.data ?? []).filter((row) => row.dim === "youtube");
  const currentYoutube = video.data?.youtube_id;
  const changedAt = health.data?.method_changed_at ? dayOf(health.data.method_changed_at) : null;

  function changePeriod(next: Period) {
    const { days } = rangeOf(next);
    setPeriod(next);
    // um dia visto "por dia" é um ponto só; num intervalo longo, hora é ruído
    if (days === 1) setGrain("hour");
    else if (grain === "hour") setGrain("day");
  }

  async function exportCsv() {
    setExporting(true);
    setExportError(null);
    try {
      const rows = await fetchSessions(videoId, scope);
      downloadCsv(`vsl-${videoId}-${dayOf(Date.now())}.csv`, toCsv(rows));
      if (rows.length >= CSV_LIMIT) {
        window.alert(`O arquivo traz as ${n(CSV_LIMIT)} sessões mais recentes. Escolha um período menor para ver o restante.`);
      }
    } catch (error) {
      setExportError(error);
    } finally {
      setExporting(false);
    }
  }

  // vídeo recém-criado: um painel cheio de zeros não diz o que fazer
  if (health.data && !health.data.last_event_at) {
    return (
      <Empty>
        <span className="block text-base font-semibold text-ink-100">Este vídeo ainda não recebeu visitas</span>
        <span className="mt-1 mb-4 block">Coloque o código na sua página e os dados aparecem aqui na hora.</span>
        <Button onClick={() => navigate(videoPath(videoId, "install"))}>Ver como instalar</Button>
      </Empty>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <FiltersBar
          period={period}
          onPeriod={changePeriod}
          filters={filters}
          onFilters={setFilters}
          dimensions={dimensions.data ?? []}
        />
        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            className="py-1.5 text-xs"
            onClick={() => {
              setRefreshes((v) => v + 1);
              live.reload();
            }}
          >
            Atualizar
          </Button>
          <Button variant="ghost" className="py-1.5 text-xs" disabled={exporting} onClick={() => void exportCsv()}>
            {exporting ? "Exportando…" : "Exportar CSV"}
          </Button>
        </div>
      </div>

      {overview.error ? <ErrorNote error={overview.error} /> : null}
      {exportError ? <ErrorNote error={exportError} /> : null}

      {stats && stats.legacy_plays > 0 ? (
        <Notice
          tone="warn"
          action={
            changedAt ? (
              <Button
                variant="ghost"
                className="py-1.5 text-xs"
                onClick={() => changePeriod({ preset: "custom", from: changedAt, to: dayOf(Date.now()) })}
              >
                Ver a partir de {shortDay(changedAt)}
              </Button>
            ) : undefined
          }
        >
          {pct(stats.legacy_plays, stats.plays, 0)} dos plays deste período vêm da medição antiga, que somava a prévia sem som ao tempo
          assistido. Neles, retenção, tempo médio e chegada ao pitch aparecem maiores que o real.
        </Notice>
      ) : null}

      {youtubeIds.length > 1 && currentYoutube && filters.youtube === undefined ? (
        <Notice
          action={
            <Button
              variant="ghost"
              className="py-1.5 text-xs"
              onClick={() => setFilters({ ...filters, youtube: currentYoutube })}
            >
              Ver só o vídeo atual
            </Button>
          }
        >
          Este player exibiu {youtubeIds.length} vídeos diferentes do YouTube no período. A retenção abaixo mistura todos eles.
        </Notice>
      ) : null}

      {/* ------------------------------------------------- os 4 principais */}
      {stats ? (
        <div className={cx("grid grid-cols-2 gap-3 transition-opacity lg:grid-cols-4", overview.loading && "opacity-60")}>
          <Metric
            label="Visitantes"
            value={n(stats.visitors)}
            sub={`${n(stats.views)} visualizações da página`}
            delta={prior ? change(stats.visitors, prior.visitors) : null}
            help="Pessoas diferentes que abriram a página com este vídeo. Quem volta no mesmo navegador conta uma vez só."
          />
          <Metric
            label="Play rate"
            value={pct(stats.play_visitors, stats.visitors)}
            sub={`${n(stats.play_visitors)} assistiram com som`}
            delta={prior ? points(stats, prior, "play_visitors", "visitors") : null}
            help="De cada 100 visitantes, quantos ativaram o som. A prévia muda que roda sozinha não conta como play."
          />
          <Metric
            label="Chegou no pitch"
            value={stats.pitch_second === null ? "—" : pct(stats.pitch_visitors, stats.play_visitors)}
            sub={
              stats.pitch_second === null
                ? "Marque o momento do pitch na aba Editar"
                : `${n(stats.pitch_visitors)} pessoas, aos ${clock(stats.pitch_second)}`
            }
            delta={prior && stats.pitch_second !== null ? points(stats, prior, "pitch_visitors", "play_visitors") : null}
            help="De quem deu play, quantos ainda assistiam no momento da oferta."
          />
          <Metric
            label="Taxa de clique"
            value={pct(stats.click_visitors, stats.play_visitors)}
            sub={`${n(stats.click_visitors)} clicaram no botão`}
            delta={prior ? points(stats, prior, "click_visitors", "play_visitors") : null}
            help="De quem deu play, quantos clicaram no botão do player ou em um botão da sua página marcado na aba Instalar."
          />
        </div>
      ) : overview.error ? null : (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-[106px]" />
          ))}
        </div>
      )}

      {/* ------------------------------------------------------- retenção */}
      <Card>
        <header className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-1.5 text-sm font-semibold text-ink-100">
            Retenção
            <Help>
              De quem deu play, quantos chegaram a cada momento do vídeo. Onde a linha cai mais rápido é onde ele perde gente.
            </Help>
          </h2>
          {previous ? (
            <label className="flex cursor-pointer items-center gap-2 text-xs text-ink-300">
              <input
                type="checkbox"
                className="accent-brand-500"
                checked={compare}
                onChange={(event) => setCompare(event.target.checked)}
              />
              Comparar com o período anterior
            </label>
          ) : null}
        </header>
        {retention.error ? (
          <ErrorNote error={retention.error} />
        ) : !retention.data ? (
          <Skeleton className="h-[320px]" />
        ) : curve.length > 0 ? (
          <>
            <RetentionInsights curve={curve} pitch={stats?.pitch_second ?? null} />
            <RetentionChart
              data={curve}
              markers={markers}
              compare={compare && retentionBefore.data?.length ? retentionBefore.data : undefined}
              compareLabel="Período anterior"
            />
          </>
        ) : (
          <Empty>Ninguém ativou o som neste período, então não há curva para mostrar.</Empty>
        )}
      </Card>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Card>
          <CardTitle hint="pessoas diferentes">Caminho até o clique</CardTitle>
          {stats ? (
            <Funnel
              steps={[
                { label: "Abriram a página", value: stats.visitors },
                { label: "Deram play com som", value: stats.play_visitors },
                ...(stats.pitch_second !== null
                  ? [{ label: `Chegaram no pitch (${clock(stats.pitch_second)})`, value: stats.pitch_visitors }]
                  : []),
                { label: "Clicaram no botão", value: stats.click_visitors },
              ]}
            />
          ) : (
            <Skeleton className="h-60" />
          )}
        </Card>

        <div className="space-y-4">
          <Card>
            <CardTitle>Mais detalhes</CardTitle>
            {stats ? (
              <dl className="space-y-2.5 text-sm">
                <Detail
                  label="Tempo médio assistido"
                  value={clock(stats.avg_watched)}
                  help="Média por play, contando só o que tocou com som e sem somar trechos revistos."
                />
                <Detail
                  label="Engajamento"
                  value={`${String(stats.engagement).replace(".", ",")}%`}
                  help="Que parte do vídeo, em média, cada play assistiu."
                />
                <Detail
                  label="Assistiram até o fim"
                  value={`${n(stats.complete_visitors)} (${pct(stats.complete_visitors, stats.play_visitors)})`}
                />
                <Detail label="Não ativaram o som" value={n(stats.visitors - stats.play_visitors)} />
                <Detail
                  label="Total de cliques"
                  value={n(stats.clicks)}
                  help="Todos os cliques, incluindo os repetidos pela mesma pessoa."
                />
                {stats.silent_clickers > 0 ? (
                  <Detail
                    label="Clicaram sem ativar o som"
                    value={n(stats.silent_clickers)}
                    help="Ficam fora da taxa de clique, que é calculada sobre quem deu play."
                  />
                ) : null}
              </dl>
            ) : (
              <Skeleton className="h-32" />
            )}
          </Card>

          <Card>
            <CardTitle hint="atualiza a cada 15s">
              Assistindo agora
              {live.data ? <span className="num ml-2 text-brand-400">{n(live.data.length)}</span> : null}
            </CardTitle>
            {live.data && live.data.length > 0 ? (
              <ul className="max-h-[200px] space-y-1 overflow-y-auto text-sm">
                {live.data.map((row) => (
                  <li key={row.id} className="flex items-center justify-between gap-3 rounded-lg bg-ink-800/60 px-3 py-2">
                    <span className="flex min-w-0 items-center gap-2 text-ink-300">
                      <span className="h-2 w-2 shrink-0 rounded-full bg-good" />
                      <span className="truncate">
                        {[row.region, dimValue("country", row.country), dimValue("device", row.device), row.source]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    </span>
                    <span className="num text-ink-100">{clock(row.max_second)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-ink-400">Ninguém neste momento. Última atividade: {ago(health.data?.last_event_at)}.</p>
            )}
          </Card>
        </div>
      </div>

      <Breakdown
        videoId={videoId}
        scope={scope}
        hasPitch={stats?.pitch_second != null}
        onFilters={(next) => {
          setFilters(next);
          window.scrollTo({ top: 0, behavior: "smooth" });
        }}
      />

      {/* ------------------------------------------------------- evolução */}
      <Card>
        <header className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-ink-100">Evolução</h2>
          <div className="flex flex-wrap items-center gap-4">
            <ul className="flex gap-4 text-xs text-ink-300">
              {Object.values(SERIES).map((item) => (
                <li key={item.label} className="flex items-center gap-1.5">
                  <span className="h-0.5 w-3.5 rounded" style={{ background: item.color }} />
                  {item.label}
                </li>
              ))}
            </ul>
            <Segmented
              label="Agrupar por"
              value={grain}
              onChange={setGrain}
              options={[
                { key: "hour", label: "Hora", disabled: range.days === null || range.days > HOURLY_MAX_DAYS },
                { key: "day", label: "Dia" },
                { key: "week", label: "Semana" },
              ]}
            />
          </div>
        </header>
        {series.error ? (
          <ErrorNote error={series.error} />
        ) : !series.data ? (
          <Skeleton className="h-[260px]" />
        ) : series.data.some((point) => point.visitors > 0) ? (
          <Evolution data={series.data} grain={grain} />
        ) : (
          <Empty>Sem visitas neste período.</Empty>
        )}
      </Card>

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Card>
          <header className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-ink-100">Melhores horários</h2>
            <Segmented
              label="Métrica"
              value={heatMetric}
              onChange={setHeatMetric}
              options={[
                { key: "visitors", label: "Visitantes" },
                { key: "plays", label: "Plays" },
                { key: "clicks", label: "Cliques" },
              ]}
            />
          </header>
          {hours.error ? (
            <ErrorNote error={hours.error} />
          ) : !hours.data ? (
            <Skeleton className="h-52" />
          ) : hours.data.length > 0 ? (
            <HoursHeatmap cells={hours.data} metric={heatMetric} />
          ) : (
            <Empty>Sem visitas neste período.</Empty>
          )}
        </Card>
        {health.data ? (
          <HealthCard health={health.data} />
        ) : health.error ? (
          <ErrorNote error={health.error} />
        ) : (
          <Skeleton className="h-52" />
        )}
      </div>
    </div>
  );
}

// --------------------------------------------------------------- variações

function change(now: number, before: number): DeltaValue {
  const diff = ((now - before) / before) * 100;
  if (Math.abs(diff) < 0.5) return { text: "estável", direction: "flat" };
  return { text: `${Math.abs(diff).toFixed(0)}%`, direction: diff > 0 ? "up" : "down" };
}

/** Taxa contra taxa se compara em pontos: 10% → 15% subiu 5 pontos, não 50%. */
function points(now: Overview, before: Overview, part: keyof Overview, whole: keyof Overview): DeltaValue | null {
  const a = Number(now[whole]);
  const b = Number(before[whole]);
  if (!a || !b) return null;
  const diff = (Number(now[part]) / a - Number(before[part]) / b) * 100;
  if (Math.abs(diff) < 0.05) return { text: "estável", direction: "flat" };
  return { text: `${Math.abs(diff).toFixed(1).replace(".", ",")} pts`, direction: diff > 0 ? "up" : "down" };
}

function Detail({ label, value, help }: { label: string; value: string; help?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="flex items-center gap-1.5 text-ink-300">
        {label}
        {help ? <Help>{help}</Help> : null}
      </dt>
      <dd className="num shrink-0 font-medium text-ink-100">{value}</dd>
    </div>
  );
}

function RetentionInsights({ curve, pitch }: { curve: RetentionPoint[]; pitch: number | null }) {
  const decimal = (value: number) => value.toFixed(1).replace(".", ",");
  const duration = curve[curve.length - 1]!.second;
  const half = halfLife(curve);
  const drop = steepestDrop(curve);

  const items: Array<[label: string, value: string]> = [];
  if (duration > 30) items.push(["Passaram dos 30s", `${decimal(pctAt(curve, 30))}%`]);
  if (half !== null && half < duration) items.push(["Metade já saiu em", clock(half)]);
  if (drop) items.push(["Maior perda depois do início", `${clock(drop.from)} a ${clock(drop.to)} (−${decimal(drop.lost)} pts)`]);
  if (pitch !== null && pitch < duration) items.push(["Ainda assistiam no pitch", `${decimal(pctAt(curve, pitch))}%`]);

  return (
    <dl className="mb-4 flex flex-wrap gap-x-8 gap-y-2">
      {items.map(([label, value]) => (
        <div key={label}>
          <dt className="text-xs text-ink-400">{label}</dt>
          <dd className="num text-sm font-semibold text-ink-100">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function Evolution({ data, grain }: { data: SeriesPoint[]; grain: Grain }) {
  // `bucket` já vem no horário de Brasília: só recorta, sem passar por Date
  const label = (bucket: string) => {
    const day = shortDay(bucket);
    return grain === "hour" ? `${day} ${bucket.slice(11, 13)}h` : grain === "week" ? `sem. ${day}` : day;
  };

  return (
    <div style={{ height: 260 }}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart
          data={data.map((point) => ({ ...point, label: label(point.bucket) }))}
          margin={{ top: 8, right: 12, bottom: 4, left: -18 }}
        >
          <CartesianGrid stroke="#1d2230" vertical={false} />
          <XAxis dataKey="label" stroke="#8a93a8" tick={{ fontSize: 11 }} tickLine={false} minTickGap={24} />
          <YAxis stroke="#8a93a8" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} width={46} allowDecimals={false} />
          <Tooltip
            cursor={{ stroke: "#2a3142" }}
            contentStyle={{ background: "#0d0f14", border: "1px solid #2a3142", borderRadius: 8, fontSize: 12 }}
            labelStyle={{ color: "#e6e9f0", fontWeight: 600 }}
            itemStyle={{ color: "#98a1b5" }}
            formatter={(value, name) => [n(Number(value)), name]}
          />
          {(Object.keys(SERIES) as Array<keyof typeof SERIES>).map((key) => (
            <Line
              key={key}
              type="linear"
              dataKey={key}
              name={SERIES[key].label}
              stroke={SERIES[key].color}
              strokeWidth={2}
              // com um ou dois pontos a linha some: mostra as bolinhas
              dot={data.length <= 2 ? { r: 4 } : false}
              isAnimationActive={false}
            />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
