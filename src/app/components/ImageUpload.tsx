import { useRef, useState } from "react";
import { ACCEPT_ATTR, uploadImage } from "../lib/upload";
import { Button, Input } from "./ui";

/**
 * Campo de imagem com upload real (para o bucket `vsl-media` do Supabase) e,
 * como alternativa, colar uma URL de fora — mesma flexibilidade que o VTurb
 * dá no Smart Autoplay (escolher template pronto ou subir uma imagem/GIF).
 */
export function ImageUpload({
  value,
  onChange,
  folder,
  hint,
}: {
  value: string;
  onChange: (url: string) => void;
  folder: string;
  hint?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleFile(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      onChange(await uploadImage(file, folder));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Falha ao enviar a imagem.");
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  return (
    <div className="space-y-2">
      {value ? (
        <div className="flex items-center gap-3 rounded-lg border border-ink-700 bg-ink-950 p-2">
          <img src={value} alt="" className="h-14 w-14 rounded-md object-cover" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[11px] text-ink-400">{value}</p>
          </div>
          <button type="button" className="text-xs text-bad hover:underline" onClick={() => onChange("")}>
            remover
          </button>
        </div>
      ) : null}

      <div className="flex items-center gap-2">
        <input
          ref={inputRef}
          type="file"
          accept={ACCEPT_ATTR}
          className="hidden"
          onChange={(event) => void handleFile(event.target.files?.[0])}
        />
        <Button type="button" variant="ghost" disabled={busy} onClick={() => inputRef.current?.click()}>
          {busy ? "Enviando…" : value ? "Trocar imagem" : "Enviar imagem"}
        </Button>
        <span className="text-[11px] text-ink-400">PNG, JPG, WEBP ou GIF · até 10MB</span>
      </div>

      <Input
        value={value}
        placeholder="ou cole a URL de uma imagem já hospedada"
        onChange={(event) => onChange(event.target.value)}
      />

      {hint ? <p className="text-[11px] text-ink-400">{hint}</p> : null}
      {error ? <p className="text-[11px] text-bad">{error}</p> : null}
    </div>
  );
}
