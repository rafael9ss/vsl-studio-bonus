import { useEffect, useRef, useState } from "react";
import { createPlayer } from "@/embed/player";
import type { VslConfig } from "@/shared/config";
import { isYoutubeId } from "../lib/youtube";
import { Button, cx, Segmented, TimeInput } from "./ui";

export type Device = "mobile" | "desktop";

/**
 * Preview do editor: o MESMO código que roda na página do cliente, montado
 * aqui com `dryRun` para não gravar sessões falsas no analytics.
 *
 * Remontar o player a cada tecla digitada seria insuportável — daí o debounce.
 */
export function PlayerPreview({
  config,
  videoId,
  device,
  onDevice,
  onDuration,
}: {
  config: VslConfig;
  videoId: string;
  device: Device;
  onDevice: (device: Device) => void;
  onDuration?: (seconds: number, youtubeId: string) => void;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(config);
  /** null = do jeito que o visitante vê; um número = já tocando daquele ponto */
  const [start, setStart] = useState<{ at: number | null; nonce: number }>({ at: null, nonce: 0 });
  const [jump, setJump] = useState<number | null>(config.cta.enabled ? Math.max(config.cta.showAtSecond - 3, 0) : 0);

  // a duração detectada pelo próprio preview não pode fazê-lo recomeçar
  const signature = JSON.stringify({ ...config, durationSeconds: 0 });

  useEffect(() => {
    const id = window.setTimeout(() => setShown(config), 700);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature]);

  const ready = isYoutubeId(shown.youtubeId);

  useEffect(() => {
    const host = hostRef.current;
    if (!host || !ready) return;

    const player = createPlayer({
      host,
      config: shown,
      variant: "",
      endpoint: "/api",
      videoId,
      seekParam: start.at,
      dryRun: true,
      onDuration: (seconds) => onDuration?.(seconds, shown.youtubeId),
    });

    return () => player.destroy();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown, videoId, start, ready]);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs text-ink-400">Prévia, não conta nos dados</p>
        <Segmented
          label="Tamanho da prévia"
          value={device}
          onChange={onDevice}
          options={[
            { key: "mobile", label: "Celular" },
            { key: "desktop", label: "Computador" },
          ]}
        />
      </div>

      {ready ? (
        <>
          <div className={cx("mx-auto", device === "mobile" && "max-w-[360px]")}>
            <div ref={hostRef} className="mx-auto" />
          </div>
          <div className="flex flex-wrap items-end gap-2 border-t border-ink-700 pt-3">
            <label className="block w-24">
              <span className="mb-1 block text-xs text-ink-300">Ver a partir de</span>
              <TimeInput value={jump} onChange={setJump} />
            </label>
            <Button variant="ghost" onClick={() => setStart((v) => ({ at: jump ?? 0, nonce: v.nonce + 1 }))}>
              Ir
            </Button>
            <Button variant="ghost" onClick={() => setStart((v) => ({ at: null, nonce: v.nonce + 1 }))}>
              Do começo
            </Button>
          </div>
        </>
      ) : (
        <p className="rounded-xl border border-dashed border-ink-700 px-4 py-10 text-center text-sm text-ink-400">
          Cole o link do YouTube em “Vídeo” para ver a prévia.
        </p>
      )}
    </div>
  );
}
