import { useState, type ReactNode } from "react";
import { configOf, fetchHealth, getVideo } from "../lib/api";
import { clock, n } from "../lib/format";
import { ago } from "../lib/period";
import { navigate, videoPath } from "../lib/router";
import { useAsync, useInterval } from "../lib/useAsync";
import { isYoutubeId } from "../lib/youtube";
import { Button, Card, cx, ErrorNote, Field, Input, Notice, Skeleton, TimeInput } from "./ui";

/** No computador da pessoa o código precisa apontar para o painel publicado. */
const LOCAL = ["localhost", "127.0.0.1"].includes(window.location.hostname);
const PANEL_URL = LOCAL ? (import.meta.env.VITE_PAINEL_URL as string | undefined) || undefined : undefined;

/** Tudo que a pessoa faz na página dela, na ordem em que faz. */
export function Install({ videoId }: { videoId: string }) {
  const video = useAsync(() => getVideo(videoId), [videoId]);
  const health = useAsync(() => fetchHealth(videoId, null, null), [videoId]);
  // a pessoa cola o código em outra aba e volta para ver se funcionou
  useInterval(health.reload, 10_000);

  const [pageUrl, setPageUrl] = useState("");
  const [testAt, setTestAt] = useState<number | null>(null);

  if (video.error) return <ErrorNote error={video.error} />;
  if (!video.data) return <Skeleton className="h-96" />;

  const config = configOf(video.data);
  const embed = `<div data-vsl="${videoId}"></div>\n<script src="${PANEL_URL ?? window.location.origin}/e.js" async></script>`;
  const button = `<a href="LINK-DO-SEU-CHECKOUT" data-vsl-cta="topo">Quero comprar</a>`;
  const reveal = `<div data-vsl-reveal="${config.pitchSecond ?? 120}" hidden>\n  Seu botão, preço ou depoimentos\n</div>`;
  const testUrl = buildTestUrl(pageUrl, testAt ?? config.pitchSecond ?? 0);
  const last = health.data?.last_event_at;

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      {LOCAL && !PANEL_URL ? (
        <Notice tone="warn">
          Este painel está só no seu computador, e sua página na internet não consegue chegar até ele. Publique antes (peça à sua IA para
          rodar “npm run publicar”) e copie o código do painel publicado.
        </Notice>
      ) : null}
      {!isYoutubeId(video.data.youtube_id) ? (
        <Notice tone="warn" action={<Button onClick={() => navigate(videoPath(videoId, "editor"))}>Editar vídeo</Button>}>
          Este vídeo ainda não tem um link do YouTube válido, então o player não vai aparecer na página.
        </Notice>
      ) : null}

      <Card>
        <div className="flex items-center gap-3">
          <span className={cx("h-2.5 w-2.5 shrink-0 rounded-full", last ? "bg-good" : "animate-pulse bg-warn")} />
          <div className="min-w-0 text-sm">
            <p className="font-semibold text-ink-100">
              {last ? `Instalado. Última visita ${ago(last)}.` : "Aguardando a primeira visita…"}
            </p>
            <p className="truncate text-xs text-ink-400">
              {health.data?.pages.length
                ? health.data.pages.map((page) => `${page.page} (${n(page.sessions)})`).join(" · ")
                : "Cole o código, abra sua página e esta tela se atualiza sozinha."}
            </p>
          </div>
        </div>
      </Card>

      <Card>
        <h2 className="text-base font-semibold text-ink-100">Cole este código na sua página, onde o vídeo deve aparecer</h2>
        <p className="mt-1 mb-3 text-sm leading-relaxed text-ink-300">
          É só isso. No construtor da página, use o bloco “HTML” ou “Código”. O que você mudar em Editar aparece lá sozinho, e os cliques
          nos links de compra da página são contados sem configurar nada.
        </p>
        <Code text={embed} />
      </Card>

      <p className="pt-2 text-xs text-ink-400">Opcional: só abra se precisar</p>

      <Extra title="Testar a página sem contar nos dados">
        <p>Este link abre sua página já no momento escolhido, e a visita não entra nas estatísticas.</p>
        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_130px]">
          <Field label="Endereço da sua página">
            <Input type="url" value={pageUrl} onChange={(event) => setPageUrl(event.target.value)} placeholder="https://sualoja.com/vsl" />
          </Field>
          <Field label="Começar em">
            <TimeInput value={testAt ?? config.pitchSecond ?? 0} onChange={setTestAt} />
          </Field>
        </div>
        {testUrl ? <Code text={testUrl} openable /> : null}
      </Extra>

      <Extra title="Esconder parte da página até a hora da oferta">
        <p>
          O que estiver dentro deste bloco só aparece quando o vídeo chega no segundo indicado
          {config.pitchSecond !== null ? ` (${config.pitchSecond} é o seu pitch, ${clock(config.pitchSecond)})` : ""}.
        </p>
        <Code text={reveal} />
      </Extra>

      <Extra title="Um botão de compra não está sendo contado">
        <p>
          Links para checkout ou para outro site já contam sozinhos. Se o seu botão abre um pop-up, leva ao WhatsApp ou a uma página sem
          cara de checkout no seu próprio site, acrescente <code className="text-ink-100">data-vsl-cta</code> nele:
        </p>
        <Code text={button} />
      </Extra>
    </div>
  );
}

function buildTestUrl(page: string, second: number): string | null {
  const text = page.trim();
  if (!text) return null;
  try {
    const url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
    if (!url.hostname.includes(".") && url.hostname !== "localhost") return null;
    url.searchParams.set("vsl_t", String(second));
    return url.toString();
  } catch {
    return null;
  }
}

function Extra({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details className="min-w-0 rounded-xl border border-ink-700 bg-ink-900/70">
      <summary className="cursor-pointer px-4 py-3 text-sm font-medium text-ink-100 hover:text-brand-400">{title}</summary>
      <div className="space-y-3 px-4 pb-4 text-sm leading-relaxed text-ink-300">{children}</div>
    </details>
  );
}

function Code({ text, openable = false }: { text: string; openable?: boolean }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");

  function copy() {
    navigator.clipboard.writeText(text).then(
      () => setState("copied"),
      () => setState("failed"),
    );
    window.setTimeout(() => setState("idle"), 2000);
  }

  return (
    <div className="rounded-lg border border-ink-700 bg-ink-950">
      <pre className="overflow-x-auto p-3 text-xs leading-relaxed text-ink-100">{text}</pre>
      <div className="flex gap-2 border-t border-ink-700 p-2">
        <Button className="py-1.5 text-xs" onClick={copy}>
          {state === "copied" ? "Copiado ✓" : state === "failed" ? "Selecione e copie manualmente" : "Copiar"}
        </Button>
        {openable ? (
          <a
            href={text}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center rounded-lg border border-ink-600 px-3 py-1.5 text-xs font-semibold text-ink-100 hover:bg-ink-800"
          >
            Abrir teste
          </a>
        ) : null}
      </div>
    </div>
  );
}
