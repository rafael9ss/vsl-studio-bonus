/**
 * Orquestrador do player: junta vídeo, overlays, progresso e tracking.
 *
 * Tudo vive num Shadow DOM criado sobre o `<div data-vsl="...">` do cliente.
 */

import { DEFAULT_CONFIG, type MiniHook, type VslConfig } from "../shared/config";
import { mountYouTube, youtubePoster, type VideoSource } from "./youtube";
import { createTracker } from "./tracker";
import { createProgressMapper, formatClock } from "./progress";
import { cueAt, loadCues, type Cue } from "./captions";
import { isBuyLink } from "./checkout";
import { STYLES } from "./styles";

export type PlayerOptions = {
  host: HTMLElement;
  config: VslConfig;
  variant: string;
  endpoint: string;
  videoId: string;
  /** valor de ?vsl_t= — adianta o vídeo e marca a sessão como teste */
  seekParam: number | null;
  /** preview do painel: renderiza igual, mas não grava nada no banco */
  dryRun?: boolean;
  /** avisa a duração real assim que o YouTube a informa */
  onDuration?: (seconds: number) => void;
};

const TICK_MS = 250;
/** depois de um seek o YouTube ainda devolve a posição antiga por um instante */
const SEEK_TOLERANCE_S = 3;
const SEEK_TIMEOUT_MS = 5_000;

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  init?: Partial<HTMLElementTagNameMap[K]>,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (init) Object.assign(node, init);
  return node;
}

// Alto-falante mudo com as ondas de som acendendo uma depois da outra.
const SPEAKER_ICON = `<svg class="speaker" xmlns="http://www.w3.org/2000/svg" width="56" height="48" viewBox="0 0 28 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path fill="currentColor" d="M11 5 6 9H2v6h4l5 4V5Z"/><path class="wave w1" d="M15 9a4.5 4.5 0 0 1 0 6"/><path class="wave w2" d="M18 6.5a8 8 0 0 1 0 11"/><path class="wave w3" d="M21 4a11.5 11.5 0 0 1 0 16"/><path stroke-width="2.6" d="M3 2.5 23 21.5"/></svg>`;
const YT_PLAY_ICON = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 68 48" aria-hidden="true"><path fill="#ff0033" d="M66.52 7.74c-.78-2.93-2.49-5.41-5.42-6.19C55.79.13 34 0 34 0S12.21.13 6.9 1.55C3.97 2.33 2.27 4.81 1.48 7.74.06 13.05 0 24 0 24s.06 10.95 1.48 16.26c.78 2.93 2.49 5.41 5.42 6.19C12.21 47.87 34 48 34 48s21.79-.13 27.1-1.55c2.93-.78 4.64-3.26 5.42-6.19C67.94 34.95 68 24 68 24s-.06-10.95-1.48-16.26z"/><path fill="#fff" d="M45 24 27 14v20z"/></svg>`;
const EXPAND_ICON = `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3H5a2 2 0 0 0-2 2v3"/><path d="M21 8V5a2 2 0 0 0-2-2h-3"/><path d="M3 16v3a2 2 0 0 0 2 2h3"/><path d="M16 21h3a2 2 0 0 0 2-2v-3"/></svg>`;
const SHRINK_ICON = `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3v3a2 2 0 0 1-2 2H3"/><path d="M21 8h-3a2 2 0 0 1-2-2V3"/><path d="M3 16h3a2 2 0 0 1 2 2v3"/><path d="M16 21v-3a2 2 0 0 1 2-2h3"/></svg>`;

// A Fullscreen API padrão não existe (ou é recusada) em boa parte dos
// celulares — Safari no iPhone só suporta nativamente dentro de um <video>,
// não em elementos genéricos como o nosso. Por isso NUNCA confiamos só nela:
// se ela falhar ou nem existir, `enterFullscreen` rejeita a Promise, e quem
// chama cai automaticamente no modo CSS (`setPseudoFullscreen`), que sempre
// funciona porque não depende de nenhuma permissão do navegador.
function enterFullscreen(node: HTMLElement): Promise<void> {
  const anyNode = node as any;
  if (node.requestFullscreen) return node.requestFullscreen();
  if (anyNode.webkitRequestFullscreen) return anyNode.webkitRequestFullscreen();
  return Promise.reject(new Error("Fullscreen API indisponível"));
}

function exitFullscreen(): Promise<void> {
  const doc = document as any;
  if (document.exitFullscreen) return document.exitFullscreen();
  if (doc.webkitExitFullscreen) return doc.webkitExitFullscreen();
  return Promise.resolve();
}

export function createPlayer(options: PlayerOptions) {
  const { host, config, endpoint, videoId, variant, seekParam } = options;
  const isTest = seekParam !== null;
  const resumeKey = `vsl:resume:${videoId}`;

  // a config pode estar com a duração zerada ou de um vídeo antigo: a do
  // próprio player substitui esta assim que ele a informa
  let duration = Math.max(config.durationSeconds, 0);
  let progress = createProgressMapper(config.progress.points, duration);
  const tracker = createTracker({
    endpoint,
    videoId,
    youtubeId: config.youtubeId,
    variant,
    isTest,
    enabled: !options.dryRun,
  });

  // ---------------------------------------------------------------- estado
  let source: VideoSource | undefined;
  let unmuted = false;
  let pitchFired = false;
  let ctaVisible = false;
  let cues: Cue[] = [];
  let lastCue: Cue | undefined;
  let pipDismissed = false;
  let pendingSeek: { to: number; until: number } | null = null;
  let pseudoFullscreen = false;
  let bodyOverflowBefore = "";
  const liveHooks = new Map<string, HTMLElement>();

  const storedResume = readResume();

  // ------------------------------------------------------------------ DOM
  //
  // O host (a div light-DOM que o site do cliente coloca na página) precisa
  // de uma largura DEFINIDA aqui fora, não só dentro do shadow root. Se o
  // container do site for um flex/grid sem largura própria (comum em builders
  // como Lovable/Framer), "width:100%" dentro do shadow vira uma referência
  // circular e some — a página inteira colapsa para ~12px. Uma largura fixa
  // em px resolve esse caso.
  //
  // O oposto também acontece: em containers flex sem largura própria (ex.
  // `display:flex; justify-content:center` sem width no pai), o próprio
  // "max-width:100%" vira circular — 100% de um pai que só existe pra caber
  // o filho não trava nada, e o player fica gigante e estoura a tela no
  // celular. "100vw" nunca é ambíguo (é sempre a largura real da janela),
  // então resolve os dois containers problemáticos ao mesmo tempo; o
  // min(100%, 100vw) mantém o encolhimento normal em containers estreitos
  // legítimos (ex. uma coluna de artigo mais estreita que a tela).
  host.style.width = `${config.layout.maxWidth}px`;
  host.style.maxWidth = "min(100%, 100vw)";

  const root = host.shadowRoot ?? host.attachShadow({ mode: "open" });
  root.innerHTML = "";

  const style = el("style");
  style.textContent = STYLES;
  root.appendChild(style);

  const wrap = el("div", "wrap");
  applyThemeVars(wrap.style);

  const frame = el("div", "frame");
  const stage = el("div", "stage");
  const mount = el("div", "mount");

  const guard = el("div", "guard");
  guard.hidden = !config.guard.blockClicks;

  const cover = el("div", "cover");
  // Sempre há uma capa: a sua, ou a miniatura do próprio YouTube. Sem ela o
  // visitante encara um retângulo preto enquanto o vídeo carrega.
  const poster = (config.thumbnail.enabled && config.thumbnail.url) || youtubePoster(config.youtubeId);
  cover.style.backgroundImage = `url("${cssUrl(poster)}")`;

  const hooksLayer = el("div", "layer");

  const captions = el("div", "captions");
  const captionText = el("span");
  captions.appendChild(captionText);
  captions.hidden = true;

  const progressBar = el("div", "progress");
  const progressFill = el("i");
  const progressClock = el("b", "clock");
  progressBar.appendChild(progressFill);
  if (config.progress.showTimeLabel) progressBar.appendChild(progressClock);
  progressBar.hidden = !config.progress.enabled;

  const failNote = el("div", "fail", { textContent: "O vídeo não pôde ser carregado agora." });
  failNote.hidden = true;

  const unmuteOverlay = buildUnmuteOverlay();
  const resumeOverlay = buildResumeOverlay();

  const ctaButton = buildCta();
  const fullscreenBtn = buildFullscreenButton();
  // Só aparece no modo tela cheia via CSS (reserva do Safari) enquanto o
  // celular ainda está na vertical — o CSS que mostra/esconde é 100% por
  // media query de orientação, então some sozinho assim que a pessoa gira,
  // sem precisar de nenhum listener de orientationchange.
  const rotateHint = el("div", "rotate-hint", { textContent: "↻ Gire a tela" });
  const pipClose = el("button", "pip-close", { textContent: "×", title: "Fechar" });
  pipClose.hidden = true;
  pipClose.addEventListener("click", () => {
    pipDismissed = true;
    setPip(false);
  });

  stage.append(mount, cover, guard, captions, hooksLayer, progressBar, unmuteOverlay, resumeOverlay, failNote);
  if (config.layout.fullscreenButton) stage.append(fullscreenBtn, rotateHint);
  if (config.cta.placement === "inside") stage.appendChild(ctaButton);
  frame.appendChild(stage);
  wrap.append(pipClose, frame);
  if (config.cta.placement === "below") wrap.appendChild(ctaButton);
  root.appendChild(wrap);

  if (!config.layout.frame) {
    frame.style.padding = "0";
    frame.style.background = "transparent";
    frame.style.boxShadow = "none";
  }

  // Com o autoplay desligado o vídeo continua rodando mudo, mas escondido atrás
  // da capa: é um "clique para assistir". Começar a tocar só no clique seria
  // barrado no iPhone, que não deixa a página iniciar um iframe com som.
  const wantsResume =
    config.resume.enabled && storedResume > config.resume.minSecond && (duration === 0 || storedResume < duration - 5);
  unmuteOverlay.hidden = wantsResume;
  resumeOverlay.hidden = !wantsResume;

  // ---------------------------------------------------------------- vídeo
  const startAt = isTest ? Math.max(0, seekParam!) : config.autoplay.backgroundFrom ?? 0;

  const disposeVideo = mountYouTube(mount, {
    videoId: config.youtubeId,
    startAt,
    onReady: (created) => {
      source = created;
      // O botão de som nasce desabilitado: clicar antes do onReady chamaria
      // unMute() num player que ainda não existe.
      unmuteOverlay.querySelector("button")?.removeAttribute("disabled");
      learnDuration();
      if (isTest) {
        // modo de teste: já entra com som e no ponto pedido
        activate(Math.max(0, seekParam!));
      }
    },
    onPlay: () => {
      if (unmuted || config.autoplay.enabled) cover.hidden = true;
      tracker.markPlayed();
      learnDuration(); // em alguns celulares ela só existe depois do play
    },
    onPause: () => {
      // Com os controles escondidos, uma pausa quase sempre é o navegador
      // suspendendo a aba. Retomamos assim que a aba volta a ficar visível.
      if (unmuted && document.visibilityState === "visible") source?.play();
    },
    onEnded: () => {
      tracker.markCompleted();
      // Antes do som ativado, o preview mudo deve continuar em loop (era o
      // que o `loop:1` do YouTube fazia sozinho). Depois de ativado, o vídeo
      // termina de verdade — só toca de novo se a pessoa clicar em play.
      if (unmuted) {
        clearResume();
      } else {
        source?.seekTo(0);
        source?.play();
      }
    },
    onError: (code) => {
      tracker.markError(code);
      failNote.hidden = false;
      unmuteOverlay.hidden = true;
      resumeOverlay.hidden = true;
    },
  });

  // ----------------------------------------------------------- legendas
  if (config.captions.enabled && config.captions.vttUrl) {
    void loadCues(config.captions.vttUrl).then((loaded) => {
      cues = loaded;
    });
  }

  // ---------------------------------------------------- revelar na página
  // Elementos da SUA página com data-vsl-reveal="120" e o atributo `hidden`
  // aparecem quando o vídeo chega naquele segundo.
  const revealTargets = Array.from(document.querySelectorAll<HTMLElement>("[data-vsl-reveal]")).map((node) => ({
    node,
    at: Number(node.getAttribute("data-vsl-reveal")) || 0,
  }));

  // ------------------------------------------------------------------ PiP
  let observer: IntersectionObserver | undefined;
  if (config.pip.enabled && "IntersectionObserver" in window) {
    observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry) return;
        const shouldFloat = !entry.isIntersecting && !pipDismissed && unmuted;
        setPip(shouldFloat);
      },
      { threshold: 0.15 },
    );
    observer.observe(host);
  }

  // -------------------------------------------------------------- teclado
  const onKeyDown = (event: KeyboardEvent) => {
    if (!config.guard.blockKeys) return;
    const target = event.target as Node | null;
    if (target && target !== document.body && !host.contains(target)) return;
    if ([" ", "ArrowLeft", "ArrowRight", "k", "j", "l"].includes(event.key)) event.preventDefault();
  };
  document.addEventListener("keydown", onKeyDown);
  document.addEventListener("fullscreenchange", onFullscreenChange);
  document.addEventListener("webkitfullscreenchange", onFullscreenChange);

  guard.addEventListener("contextmenu", (event) => event.preventDefault());
  if (config.autoplay.enabled && config.autoplay.unmuteOnPageInteraction) {
    const kick = () => activate(null);
    document.addEventListener("click", kick, { once: true });
    document.addEventListener("touchstart", kick, { once: true, passive: true });
  }

  // ------------------------------------------------- botões da sua página
  // Links de compra são reconhecidos sozinhos. data-vsl-cta="nome" força a
  // contagem de qualquer elemento; data-vsl-cta="off" ignora. Com mais de um
  // player na página, vale o primeiro — ou o indicado em data-vsl-video.
  const ownsPage = () => (document.querySelector("[data-vsl]") ?? host) === host;
  let lastTapAt = 0;
  let lastCountedAt = 0;

  const countClick = (buttonId: string) => {
    lastCountedAt = Date.now();
    const second = source?.currentTime() ?? 0;
    tracker.trackCta(buttonId, second);
    dispatch("vsl:cta-click", { second, buttonId });
  };

  const onPageClick = (event: MouseEvent) => {
    lastTapAt = Date.now();
    const target = event.target as Element | null;
    const marked = target?.closest?.("[data-vsl-cta]");
    if (marked) {
      const name = marked.getAttribute("data-vsl-cta")?.trim();
      // "off": nem agora, nem pela navegação que vem em seguida
      if (name === "off") return void (lastTapAt = 0);
      const owner = marked.getAttribute("data-vsl-video");
      if (owner ? owner === videoId : ownsPage()) countClick(name || "pagina");
      return;
    }
    const link = target?.closest?.("a[href]") as HTMLAnchorElement | null | undefined;
    if (link && ownsPage() && isBuyLink(link.href, window.location.href, config.cta.url)) {
      countClick(link.textContent?.replace(/\s+/g, " ").trim().slice(0, 40) || "pagina");
    }
  };
  // na fase de captura: um stopPropagation do site não esconde o clique
  document.addEventListener("click", onPageClick, true);

  // Botões que trocam de página por código não têm link para ler: quem avisa é
  // o navegador, na saída. Só vale logo após um toque e se ainda não contou.
  const navigation = (window as unknown as { navigation?: EventTarget }).navigation;
  const onNavigate = (event: Event) => {
    const now = Date.now();
    if (now - lastTapAt > 3000 || now - lastCountedAt < 3000 || !ownsPage()) return;
    const url = (event as Event & { destination?: { url?: string } }).destination?.url;
    if (url && isBuyLink(url, window.location.href, config.cta.url)) countClick("pagina");
  };
  navigation?.addEventListener("navigate", onNavigate);

  // ------------------------------------------------------------------ tick
  const timer = window.setInterval(tick, TICK_MS);
  let resumeSaveAt = 0;

  function tick() {
    if (!source) return;
    const t = source.currentTime();
    if (!Number.isFinite(t)) return;

    if (pendingSeek) {
      // Ainda é a posição de antes do seek. Medir agora daria à pessoa os
      // minutos da prévia muda como se ela os tivesse assistido.
      if (Math.abs(t - pendingSeek.to) > SEEK_TOLERANCE_S && Date.now() < pendingSeek.until) return;
      pendingSeek = null;
    }
    tracker.mark(t);

    // trecho de fundo em loop enquanto o overlay de som está na tela
    const { backgroundFrom, backgroundTo } = config.autoplay;
    if (!unmuted && backgroundFrom !== null && backgroundTo !== null && backgroundTo > backgroundFrom) {
      if (t >= backgroundTo || t < backgroundFrom - 1) source.seekTo(backgroundFrom);
    }

    if (config.progress.enabled) {
      progressFill.style.width = `${progress.pct(t).toFixed(2)}%`;
      if (config.progress.showTimeLabel) {
        progressClock.textContent = `${formatClock(progress.shown(t))} / ${formatClock(progress.shownTotal)}`;
      }
    }

    if (config.pitchSecond !== null && !pitchFired && t >= config.pitchSecond) {
      pitchFired = true;
      dispatch("vsl:pitch", { second: t });
    }

    if (config.cta.enabled && !ctaVisible && t >= config.cta.showAtSecond) {
      ctaVisible = true;
      ctaButton.hidden = false;
      dispatch("vsl:cta-shown", { second: t });
      if (config.cta.scrollIntoView) ctaButton.scrollIntoView({ behavior: "smooth", block: "center" });
    }

    for (const target of revealTargets) {
      if (t >= target.at && target.node.hasAttribute("hidden")) target.node.removeAttribute("hidden");
    }

    renderHooks(t);
    renderCaption(t);

    if (config.resume.enabled && unmuted && t - resumeSaveAt > 5) {
      resumeSaveAt = t;
      saveResume(t);
    }
  }

  function renderHooks(t: number) {
    for (const hook of config.hooks) {
      const active = t >= hook.from && t < hook.to;
      const existing = liveHooks.get(hook.id);

      if (active && !existing) {
        const node = buildHook(hook);
        liveHooks.set(hook.id, node);
        hooksLayer.appendChild(node);
      } else if (!active && existing) {
        existing.remove();
        liveHooks.delete(hook.id);
      }

      if (active && hook.kind === "text" && hook.text.includes("{mm:ss}")) {
        const node = liveHooks.get(hook.id);
        if (node) node.textContent = hook.text.replace("{mm:ss}", formatClock(Math.max(0, hook.to - t)));
      }
    }
  }

  function renderCaption(t: number) {
    if (!config.captions.enabled || cues.length === 0) return;
    const cue = cueAt(cues, t);
    if (cue === lastCue) return;
    lastCue = cue;
    captions.hidden = !cue;
    captionText.textContent = cue?.text ?? "";
  }

  // ------------------------------------------------------------- ações
  /** Liga o som. `at` = segundo para onde pular antes de tocar. */
  function activate(at: number | null) {
    if (!source || unmuted) return;
    unmuted = true;

    unmuteOverlay.hidden = true;
    resumeOverlay.hidden = true;
    cover.hidden = true;

    source.unmute();
    source.setVolume(100);

    const target = at !== null ? at : config.autoplay.restartOnUnmute ? 0 : null;
    if (target !== null) {
      source.seekTo(target);
      pendingSeek = { to: target, until: Date.now() + SEEK_TIMEOUT_MS };
      resumeSaveAt = target;
    }

    source.play();
    tracker.markUnmuted();
    dispatch("vsl:unmute", { second: target ?? source.currentTime() });
  }

  function learnDuration() {
    const real = Math.round(source?.duration() ?? 0);
    if (real <= 0) return;
    tracker.setDuration(real);
    if (Math.abs(real - duration) > 1) {
      duration = real;
      progress = createProgressMapper(config.progress.points, duration);
    }
    options.onDuration?.(real);
  }

  function setPip(on: boolean) {
    if (on === wrap.classList.contains("pip")) return;
    if (on) {
      // congela a altura do host para a página não dar um pulo quando o
      // player sai do fluxo
      host.style.height = `${host.offsetHeight}px`;
      wrap.classList.add("pip", config.pip.position === "bottom-left" ? "left" : "right");
      pipClose.hidden = false;
    } else {
      wrap.classList.remove("pip", "left", "right");
      host.style.height = "";
      pipClose.hidden = true;
    }
  }

  function dispatch(name: string, detail: Record<string, unknown>) {
    document.dispatchEvent(new CustomEvent(name, { detail: { videoId, variant, ...detail } }));
  }

  // ------------------------------------------------------------ builders
  function buildUnmuteOverlay(): HTMLElement {
    const overlay = el("div", "overlay");
    if (config.autoplay.imageUrl) overlay.style.backgroundImage = `url("${cssUrl(config.autoplay.imageUrl)}")`;

    const useCustomPrompt = config.autoplay.promptMode === "custom" && Boolean(config.autoplay.customPromptUrl);
    const useYoutube = config.autoplay.promptMode === "youtube";
    // no "clique para assistir" o texto padrão sobre som não faz sentido
    const subline =
      !config.autoplay.enabled && config.autoplay.subline === DEFAULT_CONFIG.autoplay.subline
        ? "para assistir"
        : config.autoplay.subline;

    const variantClass = useCustomPrompt ? " unmute--custom" : useYoutube ? " unmute--youtube" : "";
    const button = el("button", `unmute${variantClass}`, {
      type: "button",
      disabled: true,
    });
    button.setAttribute("aria-label", config.autoplay.enabled ? "Ativar o som do vídeo" : "Assistir ao vídeo");

    if (useYoutube) {
      button.innerHTML = YT_PLAY_ICON;
    } else if (useCustomPrompt) {
      // a imagem enviada já traz o layout inteiro (fundo, texto, ícone) —
      // o botão só empresta o clique e a semântica de acessibilidade a ela
      button.appendChild(el("img", undefined, { src: config.autoplay.customPromptUrl, alt: "" }));
    } else {
      const icon = el("span", config.autoplay.iconUrl ? "icon" : "icon icon--speaker");
      if (config.autoplay.iconUrl) {
        // símbolo trocado por imagem/GIF enviado — cabe dentro do círculo padrão
        icon.appendChild(el("img", undefined, { src: config.autoplay.iconUrl, alt: "" }));
      } else {
        icon.innerHTML = SPEAKER_ICON;
      }

      button.append(
        el("span", "big", { textContent: config.autoplay.headline }),
        icon,
        el("span", "small", { textContent: subline }),
      );
    }

    // no vídeo inteiro, não só no botão: quem toca ao lado também quer assistir
    overlay.addEventListener("click", () => activate(null));
    overlay.style.cursor = "pointer";

    overlay.appendChild(button);
    return overlay;
  }

  function buildResumeOverlay(): HTMLElement {
    const overlay = el("div", "overlay");
    const box = el("div", "resume-box");
    const label = el("p", undefined, {
      textContent: `${config.resume.headline} (${formatClock(progress.shown(storedResume))})`,
    });

    const primary = el("button", "primary", { type: "button", textContent: config.resume.continueLabel });
    primary.addEventListener("click", () => activate(storedResume));

    const ghost = el("button", "ghost", { type: "button", textContent: config.resume.restartLabel });
    ghost.addEventListener("click", () => activate(0));

    box.append(label, primary, ghost);
    overlay.appendChild(box);
    return overlay;
  }

  function buildCta(): HTMLElement {
    const useLink = Boolean(config.cta.url);
    const node = useLink
      ? el("a", `cta ${config.cta.placement === "inside" ? "inside" : "below"}`, { href: config.cta.url })
      : el("button", `cta ${config.cta.placement === "inside" ? "inside" : "below"}`, { type: "button" });

    node.textContent = config.cta.label;
    node.style.setProperty("--cta-bg", config.cta.bgColor);
    node.style.setProperty("--cta-fg", config.cta.textColor);
    // Nasce escondido: quem o revela é o tick, no segundo configurado.
    node.hidden = true;

    node.addEventListener("click", () => countClick(config.cta.buttonId));

    return node;
  }

  // Única função nativa do vídeo liberada apesar do guard anti-interação.
  // O alvo da tela cheia é o IFRAME de verdade do YouTube (via
  // `source.getFullscreenTarget()`), não uma div nossa em volta — é assim
  // que o YouTube.com faz, e no Safari do iPhone é o único jeito de ganhar
  // a tela cheia nativa "de verdade" (preto em volta, gira sozinho, some a
  // barra do navegador): o Safari só libera isso pra vídeo/iframe de vídeo,
  // nunca pra uma div genérica.
  function buildFullscreenButton(): HTMLElement {
    // Sem checagem de suporte aqui: o modo CSS (setPseudoFullscreen) sempre
    // funciona, então o botão nunca precisa ficar escondido.
    const node = el("button", "fullscreen-btn", { type: "button" });
    node.setAttribute("aria-label", "Tela cheia");
    node.innerHTML = EXPAND_ICON;

    node.addEventListener("click", (event) => {
      event.stopPropagation();
      if (document.fullscreenElement || (document as any).webkitFullscreenElement) {
        void exitFullscreen();
        return;
      }
      if (pseudoFullscreen) {
        setPseudoFullscreen(false);
        return;
      }
      // Entrar em tela cheia sem ter ativado o som ainda deixaria a pessoa
      // presa num vídeo mudo lá dentro, sem como alcançar nosso botão de som
      // (ele fica escondido atrás do iframe em tela cheia de verdade).
      if (!unmuted) activate(null);
      const target = source?.getFullscreenTarget() ?? stage;
      enterFullscreen(target).catch(() => setPseudoFullscreen(true));
    });

    return node;
  }

  function onFullscreenChange(): void {
    const target = source?.getFullscreenTarget();
    const active =
      document.fullscreenElement === target ||
      document.fullscreenElement === stage ||
      (document as any).webkitFullscreenElement === target ||
      (document as any).webkitFullscreenElement === stage;
    fullscreenBtn.innerHTML = active ? SHRINK_ICON : EXPAND_ICON;
  }

  // Reserva pra quando a Fullscreen API do navegador não existe ou é
  // recusada (comum no Safari do iPhone): simula a tela cheia expandindo o
  // próprio player com CSS `position:fixed`, cobrindo a tela inteira. Não
  // depende de nenhuma permissão do navegador, então funciona sempre.
  function setPseudoFullscreen(active: boolean): void {
    pseudoFullscreen = active;
    wrap.classList.toggle("pseudo-fs", active);
    fullscreenBtn.innerHTML = active ? SHRINK_ICON : EXPAND_ICON;
    if (active) {
      bodyOverflowBefore = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      // Truque conhecido pro Safari do iPhone encolher a barra de endereço
      // sozinho — ele só faz isso em resposta a uma rolagem de verdade, o
      // que normalmente não rola porque `overflow:hidden` acima trava o
      // scroll. Um empurrão mínimo (1px) é suficiente pra disparar o mesmo
      // comportamento sem mover nada visualmente.
      window.scrollTo(0, 1);
    } else {
      document.body.style.overflow = bodyOverflowBefore;
    }
  }

  function buildHook(hook: MiniHook): HTMLElement {
    const node = el("div", `hook pos-${hook.position}`);
    node.style.setProperty("--hook-bg", hook.bgColor);
    node.style.setProperty("--hook-fg", hook.textColor);
    node.style.setProperty("--hook-size", `${hook.fontSize}px`);
    node.style.setProperty("--hook-radius", `${hook.radius}px`);
    node.style.setProperty("--hook-max", `${hook.maxWidth}%`);
    node.style.whiteSpace = "pre-line";

    if (hook.kind === "image" && hook.imageUrl) {
      const img = el("img", undefined, { src: hook.imageUrl, alt: "" });
      node.appendChild(img);
      node.style.padding = "0";
      node.style.background = "transparent";
    } else {
      node.textContent = hook.text.replace("{mm:ss}", formatClock(Math.max(0, hook.to - hook.from)));
    }

    return node;
  }

  function applyThemeVars(target: CSSStyleDeclaration) {
    target.setProperty("--vsl-max-width", `${config.layout.maxWidth}px`);
    target.setProperty("--vsl-radius", `${config.layout.radius}px`);
    target.setProperty("--vsl-frame-color", config.layout.frameColor);
    target.setProperty("--vsl-frame-pad", config.layout.frame ? "6px" : "0px");
    target.setProperty("--vsl-bg", config.layout.background);
    target.setProperty("--vsl-aspect", config.layout.aspectRatio.replace("/", " / "));
    target.setProperty("--vsl-accent", config.autoplay.bgColor);
    target.setProperty("--vsl-accent-text", config.autoplay.textColor);
    target.setProperty("--vsl-scrim", String(Math.max(0, Math.min(config.autoplay.scrimOpacity, 100)) / 100));
    target.setProperty("--vsl-progress-c", config.progress.color);
    target.setProperty("--vsl-progress-h", `${config.progress.height}px`);
    target.setProperty("--cap-bg", withAlpha(config.captions.bgColor, 0.72));
    target.setProperty("--cap-fg", config.captions.textColor);
    target.setProperty("--cap-size", `${config.captions.fontSize}px`);
    target.setProperty("--pip-w", `${config.pip.width}px`);
    target.setProperty("--vsl-font", "inherit");
  }

  // ---------------------------------------------------------- persistência
  function readResume(): number {
    try {
      return Number(localStorage.getItem(resumeKey)) || 0;
    } catch {
      return 0;
    }
  }
  function saveResume(second: number) {
    try {
      localStorage.setItem(resumeKey, String(Math.floor(second)));
    } catch {
      /* storage bloqueado: seguir sem retomada */
    }
  }
  function clearResume() {
    try {
      localStorage.removeItem(resumeKey);
    } catch {
      /* idem */
    }
  }

  return {
    destroy() {
      window.clearInterval(timer);
      if (pseudoFullscreen) document.body.style.overflow = bodyOverflowBefore;
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("click", onPageClick, true);
      navigation?.removeEventListener("navigate", onNavigate);
      document.removeEventListener("fullscreenchange", onFullscreenChange);
      document.removeEventListener("webkitfullscreenchange", onFullscreenChange);
      observer?.disconnect();
      tracker.destroy();
      disposeVideo();
      root.innerHTML = "";
    },
  };
}

function cssUrl(value: string): string {
  return value.replace(/["\\]/g, "");
}

function withAlpha(hex: string, alpha: number): string {
  const match = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!match) return hex;
  const int = parseInt(match[1]!, 16);
  return `rgba(${(int >> 16) & 255}, ${(int >> 8) & 255}, ${int & 255}, ${alpha})`;
}
