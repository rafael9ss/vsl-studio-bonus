import { useMemo, useState, type FormEvent } from "react";
import { createVideo, fetchListStats, listVideos, setArchived, type ListStats, type VideoRow } from "../lib/api";
import { useAsync } from "../lib/useAsync";
import { clock, n, pct } from "../lib/format";
import { ago, rangeOf } from "../lib/period";
import { navigate, videoPath } from "../lib/router";
import { extractYoutubeId, isYoutubeId } from "../lib/youtube";
import { youtubePoster } from "@/embed/youtube";
import { Button, Card, CardTitle, cx, Empty, ErrorNote, Field, Input, Skeleton } from "./ui";

const LIVE_WINDOW_MS = 24 * 3600_000;

export function VideoList() {
  const [archived, setShowArchived] = useState(false);
  const [creating, setCreating] = useState(false);
  const [search, setSearch] = useState("");
  const [error, setError] = useState<unknown>(null);

  const videos = useAsync(() => listVideos(archived), [archived]);
  const stats = useAsync(() => fetchListStats(rangeOf({ preset: "7" }).from!), []);

  const visible = useMemo(() => {
    const term = plain(search);
    return (videos.data ?? []).filter((video) => !term || plain(`${video.name} ${video.id}`).includes(term));
  }, [videos.data, search]);

  async function toggleArchive(video: VideoRow) {
    if (!archived && !window.confirm(`Arquivar "${video.name}"?\n\nO vídeo para de aparecer nas páginas onde está instalado. Os dados ficam guardados e você pode restaurar depois.`)) {
      return;
    }
    setError(null);
    try {
      await setArchived(video.id, !archived);
      videos.reload();
    } catch (caught) {
      setError(caught);
    }
  }

  const empty = videos.data?.length === 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-lg font-semibold">{archived ? "Vídeos arquivados" : "Seus vídeos"}</h1>
        <div className="flex items-center gap-2">
          <Button variant="ghost" onClick={() => setShowArchived((v) => !v)}>
            {archived ? "Voltar aos ativos" : "Arquivados"}
          </Button>
          {archived ? null : <Button onClick={() => setCreating((v) => !v)}>{creating ? "Cancelar" : "Novo vídeo"}</Button>}
        </div>
      </div>

      {creating && !archived ? <CreateForm /> : null}
      {error ? <ErrorNote error={error} /> : null}
      {videos.error ? <ErrorNote error={videos.error} /> : null}
      {stats.error ? <ErrorNote error={stats.error} /> : null}

      {(videos.data?.length ?? 0) > 6 ? (
        <Input
          type="search"
          aria-label="Buscar vídeo"
          placeholder="Buscar pelo nome"
          className="max-w-sm"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      ) : null}

      {videos.loading && !videos.data ? (
        <div className="grid gap-3 md:grid-cols-2">
          <Skeleton className="h-44" />
          <Skeleton className="h-44" />
        </div>
      ) : null}

      {empty && archived ? <Empty>Nenhum vídeo arquivado.</Empty> : null}
      {empty && !archived && !creating ? (
        <Empty>
          <span className="block text-base font-semibold text-ink-100">Coloque sua primeira VSL no ar</span>
          <span className="mt-1 mb-4 block">Você só precisa do link do vídeo no YouTube. Ele pode estar como “Não listado”.</span>
          <Button onClick={() => setCreating(true)}>Criar primeiro vídeo</Button>
        </Empty>
      ) : null}
      {!empty && videos.data && visible.length === 0 ? <Empty>Nenhum vídeo com esse nome.</Empty> : null}

      <div className="grid gap-3 md:grid-cols-2">
        {visible.map((video) => (
          <VideoCard
            key={video.id}
            video={video}
            stats={stats.data?.[video.id]}
            statsReady={stats.data !== null}
            archived={archived}
            onToggleArchive={() => void toggleArchive(video)}
          />
        ))}
      </div>
    </div>
  );
}

function VideoCard({
  video,
  stats,
  statsReady,
  archived,
  onToggleArchive,
}: {
  video: VideoRow;
  stats: ListStats[string] | undefined;
  statsReady: boolean;
  archived: boolean;
  onToggleArchive: () => void;
}) {
  const open = (tab?: "editor" | "install") => navigate(videoPath(video.id, tab));

  return (
    <Card className="flex flex-col gap-4">
      <div className="flex gap-4">
        <div
          aria-hidden
          className="h-20 w-20 shrink-0 rounded-lg bg-ink-800 bg-cover bg-center"
          style={isYoutubeId(video.youtube_id) ? { backgroundImage: `url("${youtubePoster(video.youtube_id)}")` } : undefined}
        />
        <div className="min-w-0 flex-1">
          <h2 className="truncate font-semibold text-ink-100">
            {archived ? (
              video.name
            ) : (
              <button type="button" onClick={() => open()} className="max-w-full truncate hover:text-brand-400">
                {video.name}
              </button>
            )}
          </h2>
          <p className="num mt-0.5 truncate text-xs text-ink-400">
            {video.duration_s > 0 ? clock(video.duration_s) : "duração detectada no primeiro play"}
          </p>
          {archived ? null : <Status video={video} stats={stats} ready={statsReady} />}
        </div>
      </div>

      {archived ? null : (
        <dl className="grid grid-cols-3 gap-3 border-t border-ink-700 pt-3">
          <Stat label="Visitantes em 7 dias" value={stats ? n(stats.visitors) : "—"} />
          <Stat label="Play rate" value={stats?.visitors ? pct(stats.plays, stats.visitors) : "—"} />
          <Stat label="Taxa de clique" value={stats?.plays ? pct(stats.clicks, stats.plays) : "—"} />
        </dl>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {archived ? null : (
          <>
            <Button variant="ghost" onClick={() => open()}>
              Dados
            </Button>
            <Button variant="ghost" onClick={() => open("editor")}>
              Editar
            </Button>
            <Button variant="ghost" onClick={() => open("install")}>
              Instalar
            </Button>
          </>
        )}
        <button type="button" className="ml-auto px-1 py-2 text-xs text-ink-400 hover:text-ink-100" onClick={onToggleArchive}>
          {archived ? "Restaurar" : "Arquivar"}
        </button>
      </div>
    </Card>
  );
}

function Status({ video, stats, ready }: { video: VideoRow; stats: ListStats[string] | undefined; ready: boolean }) {
  if (!isYoutubeId(video.youtube_id)) return <Pill tone="warn">Falta o link do YouTube</Pill>;
  if (!ready) return null;
  const last = stats?.last_event_at;
  if (!last) return <Pill tone="muted">Aguardando instalação</Pill>;
  if (Date.now() - new Date(last).getTime() < LIVE_WINDOW_MS) return <Pill tone="good">Recebendo dados, {ago(last)}</Pill>;
  return <Pill tone="muted">Sem visitas {ago(last)}</Pill>;
}

function Pill({ tone, children }: { tone: "good" | "warn" | "muted"; children: React.ReactNode }) {
  return (
    <p className="mt-2 flex items-center gap-1.5 text-xs text-ink-300">
      <span
        className={cx("h-2 w-2 shrink-0 rounded-full", tone === "good" ? "bg-good" : tone === "warn" ? "bg-warn" : "bg-ink-600")}
      />
      {children}
    </p>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-ink-400">{label}</dt>
      <dd className="num text-lg font-semibold text-ink-100">{value}</dd>
    </div>
  );
}

// --------------------------------------------------------------- novo vídeo

function CreateForm() {
  const [name, setName] = useState("");
  const [link, setLink] = useState("");
  const [customId, setCustomId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const youtubeId = extractYoutubeId(link);
  const badLink = link.trim() !== "" && !isYoutubeId(youtubeId);
  const id = slug(customId || name);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await createVideo({ id, name: name.trim(), youtubeId });
      navigate(videoPath(id, "editor"));
    } catch (caught) {
      setError(caught);
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardTitle>Novo vídeo</CardTitle>
      <form onSubmit={(event) => void submit(event)} className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Nome" hint="só você vê">
            <Input autoFocus required value={name} onChange={(event) => setName(event.target.value)} placeholder="VSL Emagrecimento" />
          </Field>
          <Field label="Link do vídeo no YouTube" hint={badLink ? undefined : "vídeo normal, Shorts ou link curto; pode estar “Não listado”"}>
            <Input
              required
              value={link}
              aria-invalid={badLink}
              className={badLink ? "border-bad" : undefined}
              onChange={(event) => setLink(event.target.value)}
              placeholder="https://youtu.be/…"
            />
            {badLink ? <span className="mt-1 block text-[11px] text-bad">Não reconheci um vídeo nesse link.</span> : null}
          </Field>
        </div>

        <details className="text-sm">
          <summary className="cursor-pointer text-xs text-ink-400 hover:text-ink-100">Identificador no código da página</summary>
          <div className="mt-2 max-w-sm">
            <Field label="Identificador" hint="não muda depois de criado">
              <Input value={customId} onChange={(event) => setCustomId(event.target.value)} placeholder={slug(name)} />
            </Field>
          </div>
        </details>

        {error ? <ErrorNote error={error} /> : null}
        <Button type="submit" disabled={busy || !name.trim() || !isYoutubeId(youtubeId)}>
          {busy ? "Criando…" : "Criar e configurar"}
        </Button>
      </form>
    </Card>
  );
}

/** Sem acentos e em minúsculas, para a busca e para o identificador. */
function plain(value: string): string {
  return value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
}

/** "Minha VSL de Emagrecimento" -> "minha-vsl-de-emagrecimento" */
function slug(value: string): string {
  return plain(value).replace(/[^a-z0-9]+/g, "-").slice(0, 40).replace(/^-|-$/g, "") || "minha-vsl";
}
