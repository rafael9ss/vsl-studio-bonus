/**
 * Camada de vídeo, isolada atrás de uma interface.
 *
 * Todo o resto do embed conversa com `VideoSource` e nunca com o YouTube
 * diretamente — é o que permite trocar por HLS (Cloudflare Stream, Bunny)
 * depois sem mexer em overlays, tracking ou painel.
 */

export interface VideoSource {
  play(): void;
  pause(): void;
  mute(): void;
  unmute(): void;
  setVolume(v: number): void;
  seekTo(second: number): void;
  currentTime(): number;
  duration(): number;
  isPlaying(): boolean;
  destroy(): void;
  /**
   * O elemento de verdade a passar pra `requestFullscreen()`. Precisa ser o
   * IFRAME do YouTube, não uma div qualquer em volta dele — é assim que o
   * YouTube.com faz, e é o único jeito de ganhar a tela cheia nativa "de
   * verdade" (preto em volta, gira sozinho, esconde a barra do navegador)
   * no Safari do iPhone, que só libera isso pra vídeo/iframe de vídeo.
   */
  getFullscreenTarget(): HTMLElement | null;
}

export type MountOptions = {
  videoId: string;
  startAt: number;
  onReady: (source: VideoSource) => void;
  onPlay: () => void;
  onPause: () => void;
  onEnded: () => void;
  /** `code` curto, para o painel dizer o motivo: "yt-150", "yt-blocked"… */
  onError: (code: string) => void;
};

type YTPlayer = {
  destroy(): void;
  mute(): void;
  unMute(): void;
  setVolume(v: number): void;
  playVideo(): void;
  pauseVideo(): void;
  seekTo(s: number, allowSeekAhead: boolean): void;
  getCurrentTime(): number;
  getDuration(): number;
  getPlayerState(): number;
  getIframe(): HTMLIFrameElement;
};

type YTApi = {
  Player: new (
    el: HTMLElement,
    opts: {
      videoId: string;
      playerVars: Record<string, number | string>;
      events: {
        onReady: (e: { target: YTPlayer }) => void;
        onStateChange: (e: { data: number }) => void;
        onError: (e: { data: number }) => void;
      };
    },
  ) => YTPlayer;
};

declare global {
  interface Window {
    YT?: YTApi;
    onYouTubeIframeAPIReady?: () => void;
  }
}

const API_SCRIPT_ID = "vsl-youtube-iframe-api";
const STATE_ENDED = 0;
const STATE_PLAYING = 1;
const STATE_PAUSED = 2;

let apiPromise: Promise<YTApi> | undefined;

/** Abre as conexões com o YouTube antes de precisar delas. */
export function preconnectYouTube(): void {
  for (const href of ["https://www.youtube.com", "https://i.ytimg.com"]) {
    if (document.querySelector(`link[rel="preconnect"][href="${href}"]`)) continue;
    const link = document.createElement("link");
    link.rel = "preconnect";
    link.href = href;
    document.head.appendChild(link);
  }
}

/** Miniatura que o YouTube gera sozinho para qualquer vídeo, inclusive não listado. */
export function youtubePoster(videoId: string): string {
  return `https://i.ytimg.com/vi/${encodeURIComponent(videoId)}/hqdefault.jpg`;
}

/**
 * Injeta a IFrame API uma única vez por página, mesmo com vários players.
 * A Promise global é o que garante isso: o segundo player espera a mesma.
 */
export function loadYouTubeApi(): Promise<YTApi> {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (apiPromise) return apiPromise;

  apiPromise = new Promise<YTApi>((resolve, reject) => {
    let poll = 0;
    let timeout = 0;
    const done = (fn: () => void) => {
      window.clearInterval(poll);
      window.clearTimeout(timeout);
      fn();
    };
    const tryResolve = () => {
      if (window.YT?.Player) done(() => resolve(window.YT!));
    };
    const fail = (message: string) => done(() => reject(new Error(message)));

    const previous = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      previous?.();
      tryResolve();
    };

    // O "load" do script iframe_api chega ANTES do YT.Player existir (ele
    // ainda baixa um segundo arquivo), e se a página já tinha pré-carregado a
    // API o callback acima pode ter disparado antes de nós. Checar em
    // intervalos curtos cobre os dois casos sem depender da ordem.
    poll = window.setInterval(tryResolve, 100);

    const alreadyThere =
      document.getElementById(API_SCRIPT_ID) ??
      Array.from(document.scripts).find((s) => s.src.includes("youtube.com/iframe_api"));
    if (alreadyThere) {
      alreadyThere.addEventListener("error", () => fail("Falha ao carregar o YouTube."), { once: true });
    } else {
      const script = document.createElement("script");
      script.id = API_SCRIPT_ID;
      script.src = "https://www.youtube.com/iframe_api";
      script.async = true;
      script.onerror = () => fail("Falha ao carregar o YouTube.");
      document.head.appendChild(script);
    }

    // Bloqueador de anúncio / DNS filtrado derruba o script sem disparar
    // onerror em alguns casos. Sem este timeout o player fica preto para sempre.
    timeout = window.setTimeout(() => fail("Timeout ao carregar o YouTube."), 10000);
    tryResolve();
  });

  return apiPromise;
}

export function mountYouTube(mountPoint: HTMLElement, options: MountOptions): () => void {
  let player: YTPlayer | undefined;
  let disposed = false;
  let playing = false;

  void loadYouTubeApi()
    .then((YT) => {
      if (disposed) return;

      player = new YT.Player(mountPoint, {
        videoId: options.videoId,
        playerVars: {
          // autoplay só é permitido pelos navegadores se estiver mudo
          autoplay: 1,
          mute: 1,
          // Sem loop nativo do YouTube: ele reiniciaria sozinho por dentro do
          // iframe, sem passar pelo onEnded, e o vídeo repetiria também depois
          // do som ativado. O loop do preview mudo é feito manualmente em
          // player.ts, só enquanto o som ainda não foi ativado.
          controls: 0,
          rel: 0,
          modestbranding: 1,
          playsinline: 1,
          disablekb: 1,
          fs: 0,
          iv_load_policy: 3,
          start: Math.max(0, Math.floor(options.startAt)),
          origin: window.location.origin,
        },
        events: {
          onReady: ({ target }) => {
            if (disposed) return;
            target.getIframe()?.setAttribute("title", "Vídeo");
            target.mute();
            target.setVolume(0);
            target.playVideo();
            options.onReady(wrap(target));
          },
          onStateChange: ({ data }) => {
            if (disposed) return;
            if (data === STATE_PLAYING) {
              playing = true;
              options.onPlay();
            } else if (data === STATE_PAUSED) {
              playing = false;
              options.onPause();
            } else if (data === STATE_ENDED) {
              playing = false;
              options.onEnded();
            }
          },
          onError: ({ data }) => {
            if (!disposed) options.onError(`yt-${data}`);
          },
        },
      });
    })
    .catch(() => {
      // script do YouTube bloqueado (extensão, DNS) ou rede muito lenta
      if (!disposed) options.onError("yt-blocked");
    });

  function wrap(target: YTPlayer): VideoSource {
    return {
      play: () => target.playVideo(),
      pause: () => target.pauseVideo(),
      mute: () => target.mute(),
      unmute: () => target.unMute(),
      setVolume: (v) => target.setVolume(v),
      seekTo: (s) => target.seekTo(s, true),
      currentTime: () => {
        try {
          return target.getCurrentTime() || 0;
        } catch {
          return 0;
        }
      },
      duration: () => {
        try {
          return target.getDuration() || 0;
        } catch {
          return 0;
        }
      },
      isPlaying: () => playing,
      destroy: () => target.destroy(),
      getFullscreenTarget: () => {
        try {
          return target.getIframe() ?? null;
        } catch {
          return null;
        }
      },
    };
  }

  return () => {
    disposed = true;
    try {
      player?.destroy();
    } catch {
      /* o iframe já pode ter sido removido do DOM */
    }
  };
}
