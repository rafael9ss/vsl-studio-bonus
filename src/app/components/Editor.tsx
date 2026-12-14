import { useEffect, useState } from "react";
import { configOf, getVideo, saveVideo } from "../lib/api";
import { setUnsaved } from "../lib/router";
import { useAsync } from "../lib/useAsync";
import type { VslConfig } from "@/shared/config";
import { AbTestStep, AppearanceStep, CtaStep, ExtrasStep, RetentionStep, StartStep, VideoStep, type StepProps } from "./EditorSteps";
import { PlayerPreview, type Device } from "./PlayerPreview";
import { Button, cx, ErrorNote, Skeleton } from "./ui";

type Draft = { name: string; config: VslConfig };

const STEPS: Array<{ key: string; label: string; hint: string; Step: (props: StepProps) => React.ReactNode }> = [
  { key: "video", label: "Vídeo", hint: "Link, nome e pitch", Step: VideoStep },
  { key: "start", label: "Início", hint: "Como o vídeo começa", Step: StartStep },
  { key: "cta", label: "Botão de ação", hint: "Quando e para onde", Step: CtaStep },
  { key: "look", label: "Aparência", hint: "Formato, moldura e capa", Step: AppearanceStep },
  { key: "retention", label: "Prender atenção", hint: "Barra e ganchos", Step: RetentionStep },
  { key: "extras", label: "Extras", hint: "Legendas e proteção", Step: ExtrasStep },
  { key: "ab", label: "Teste A/B", hint: "Comparar versões", Step: AbTestStep },
];

/** A duração se corrige sozinha: não é uma edição da pessoa. */
const fingerprint = (draft: Draft) => JSON.stringify([draft.name, { ...draft.config, durationSeconds: 0 }]);

export function Editor({ videoId }: { videoId: string }) {
  const video = useAsync(() => getVideo(videoId), [videoId]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saved, setSaved] = useState<Draft | null>(null);
  const [step, setStep] = useState(STEPS[0]!.key);
  const [device, setDevice] = useState<Device>("mobile");
  const [saving, setSaving] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    if (!video.data) return;
    const loaded = { name: video.data.name, config: configOf(video.data) };
    setDraft(loaded);
    setSaved(loaded);
  }, [video.data]);

  const dirty = draft !== null && saved !== null && fingerprint(draft) !== fingerprint(saved);
  useEffect(() => {
    setUnsaved(dirty);
    if (dirty) setJustSaved(false);
    return () => setUnsaved(false);
  }, [dirty]);

  if (video.error) return <ErrorNote error={video.error} />;
  if (!video.loading && !video.data) return <ErrorNote error="Vídeo não encontrado." />;
  if (!draft || !saved) return <Skeleton className="h-96" />;

  const { config } = draft;
  const setConfig = (change: (current: VslConfig) => VslConfig) =>
    setDraft((current) => (current ? { ...current, config: change(current.config) } : current));

  async function save() {
    if (!draft || !saved) return;
    setSaving(true);
    setError(null);
    // mexeu no link e voltou ao mesmo vídeo: a duração conhecida ainda vale
    const sameVideo = draft.config.youtubeId === saved.config.youtubeId;
    const durationSeconds = draft.config.durationSeconds || (sameVideo ? saved.config.durationSeconds : 0);
    try {
      await saveVideo(videoId, draft.name.trim() || videoId, { ...draft.config, durationSeconds });
      setSaved(draft);
      setJustSaved(true);
    } catch (caught) {
      setError(caught);
    } finally {
      setSaving(false);
    }
  }

  const index = STEPS.findIndex((item) => item.key === step);
  const { Step } = STEPS[index]!;
  const next = STEPS[index + 1];

  return (
    <div
      className={cx(
        "grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]",
        device === "desktop"
          ? "xl:grid-cols-[190px_minmax(0,1fr)_minmax(0,560px)]"
          : "xl:grid-cols-[190px_minmax(0,1fr)_360px]",
      )}
    >
      <nav
        aria-label="Partes da configuração"
        className="flex gap-1 overflow-x-auto lg:col-span-2 xl:sticky xl:top-4 xl:col-span-1 xl:flex-col xl:self-start"
      >
        {STEPS.map((item) => (
          <button
            key={item.key}
            type="button"
            aria-current={item.key === step ? "step" : undefined}
            onClick={() => setStep(item.key)}
            className={cx(
              "shrink-0 rounded-lg px-3 py-2 text-left",
              item.key === step ? "bg-ink-800 text-ink-100" : "text-ink-300 hover:bg-ink-900 hover:text-ink-100",
            )}
          >
            <span className="block text-sm font-medium whitespace-nowrap">{item.label}</span>
            <span className="hidden text-xs text-ink-400 xl:block">{item.hint}</span>
          </button>
        ))}
      </nav>

      <div className="min-w-0 space-y-4">
        <Step
          videoId={videoId}
          name={draft.name}
          config={config}
          onName={(name) => setDraft((current) => (current ? { ...current, name } : current))}
          set={(section, patch) =>
            setConfig((current) => ({ ...current, [section]: { ...(current[section] as object), ...patch } }))
          }
          setTop={(patch) => setConfig((current) => ({ ...current, ...patch }))}
        />

        {next ? (
          <button type="button" className="text-sm text-brand-400 hover:underline" onClick={() => setStep(next.key)}>
            Próximo: {next.label} →
          </button>
        ) : null}

        {error ? <ErrorNote error={error} /> : null}

        <div className="sticky bottom-4 z-20 flex flex-wrap items-center gap-3 rounded-xl border border-ink-700 bg-ink-900/95 px-4 py-3 backdrop-blur">
          <Button onClick={() => void save()} disabled={saving || !dirty}>
            {saving ? "Salvando…" : "Salvar"}
          </Button>
          {dirty && !saving ? (
            <Button variant="ghost" onClick={() => setDraft(saved)}>
              Descartar
            </Button>
          ) : null}
          <span role="status" className={cx("text-xs", dirty ? "text-warn" : "text-ink-400")}>
            {dirty
              ? "Alterações não salvas"
              : justSaved
                ? "Salvo. As páginas mostram a nova versão em até 5 minutos."
                : "Tudo salvo"}
          </span>
        </div>
      </div>

      <aside className="min-w-0 lg:sticky lg:top-4 lg:self-start">
        <PlayerPreview
          config={config}
          videoId={videoId}
          device={device}
          onDevice={setDevice}
          onDuration={(seconds, youtubeId) =>
            setConfig((current) =>
              seconds > 0 && current.youtubeId === youtubeId && current.durationSeconds !== seconds
                ? { ...current, durationSeconds: seconds }
                : current,
            )
          }
        />
      </aside>
    </div>
  );
}
