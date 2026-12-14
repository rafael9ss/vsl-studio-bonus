/**
 * Ponto de entrada do embed.
 *
 * Uso na página do cliente:
 *
 *   <div data-vsl="meu-video"></div>
 *   <script src="https://seu-painel.vercel.app/e.js" async></script>
 *
 * O script descobre sozinho de onde foi servido e é dali que busca a config e
 * manda os eventos — não existe URL para configurar do lado do cliente.
 */

import { applyPatch, withDefaults, type VslConfig } from "../shared/config";
import { createPlayer } from "./player";
import { loadYouTubeApi, preconnectYouTube } from "./youtube";

const MOUNTED = "vslMounted";

function resolveEndpoint(): string {
  const override = (window as unknown as { VSL_ENDPOINT?: string }).VSL_ENDPOINT;
  if (override) return override.replace(/\/$/, "");

  const current = document.currentScript as HTMLScriptElement | null;
  const src = current?.src ?? findOwnScript();
  try {
    return `${new URL(src, window.location.href).origin}/api`;
  } catch {
    return "/api";
  }
}

function findOwnScript(): string {
  const scripts = Array.from(document.getElementsByTagName("script"));
  const match = scripts.find((script) => /\/e\.js(\?|$)/.test(script.src));
  return match?.src ?? window.location.origin;
}

const ENDPOINT = resolveEndpoint();

function readSeekParam(): number | null {
  const raw = new URLSearchParams(window.location.search).get("vsl_t");
  if (raw === null) return null;
  const value = Number(raw);
  return Number.isFinite(value) && value >= 0 ? value : null;
}

/**
 * Sorteia a variante do teste A/B uma vez por visitante e a congela — trocar
 * de versão a cada recarga sujaria a comparação.
 */
function pickVariant(videoId: string, config: VslConfig): { key: string; config: VslConfig } {
  const variants = config.abTest.variants.filter((v) => v.key && v.weight > 0);
  if (!config.abTest.enabled || variants.length === 0) return { key: "", config };

  const storageKey = `vsl:ab:${videoId}`;
  let key = "";
  try {
    key = localStorage.getItem(storageKey) ?? "";
  } catch {
    /* storage bloqueado: sorteia de novo a cada visita */
  }

  if (!variants.some((v) => v.key === key)) {
    const total = variants.reduce((sum, v) => sum + v.weight, 0);
    let ticket = Math.random() * total;
    key = variants[variants.length - 1]!.key;
    for (const variant of variants) {
      ticket -= variant.weight;
      if (ticket <= 0) {
        key = variant.key;
        break;
      }
    }
    try {
      localStorage.setItem(storageKey, key);
    } catch {
      /* idem */
    }
  }

  const chosen = variants.find((v) => v.key === key);
  return { key, config: chosen ? applyPatch(config, chosen.patch) : config };
}

async function mount(host: HTMLElement): Promise<void> {
  const videoId = host.getAttribute("data-vsl");
  if (!videoId || host.dataset[MOUNTED] === "1") return;
  host.dataset[MOUNTED] = "1";
  preconnectYouTube();
  // em paralelo com a config: o player reaproveita a mesma Promise depois
  loadYouTubeApi().catch(() => undefined);

  let raw: unknown;
  try {
    const response = await fetch(`${ENDPOINT}/config/${encodeURIComponent(videoId)}`, { mode: "cors" });
    if (!response.ok) throw new Error(`config ${response.status}`);
    raw = await response.json();
  } catch {
    host.dataset[MOUNTED] = "";
    console.warn(`[vsl] não foi possível carregar a configuração de "${videoId}"`);
    return;
  }

  const base = withDefaults(raw);
  if (!base.youtubeId) {
    console.warn(`[vsl] o vídeo "${videoId}" ainda não tem um id do YouTube configurado`);
    return;
  }

  const { key, config } = pickVariant(videoId, base);

  createPlayer({
    host,
    config,
    variant: key,
    endpoint: ENDPOINT,
    videoId,
    seekParam: readSeekParam(),
  });
}

function mountAll() {
  for (const host of Array.from(document.querySelectorAll<HTMLElement>("[data-vsl]"))) {
    void mount(host);
  }
}

// Busca da config e da API do YouTube começam juntas, já no carregamento:
// antes eram em fila (config -> API -> player) e ainda esperavam a folga do
// navegador (até 1,8 s), o que somava segundos até o vídeo aparecer. O
// script continua async, então isso não bloqueia a renderização da página.
function boot() {
  mountAll();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", boot, { once: true });
} else {
  boot();
}

// Para páginas que injetam o container depois (SPAs, popups de upsell).
(window as unknown as { VslStudio?: unknown }).VslStudio = { mount, mountAll, endpoint: ENDPOINT };
