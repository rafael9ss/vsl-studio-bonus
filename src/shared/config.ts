/**
 * Contrato único de configuração do player.
 *
 * O mesmo arquivo é lido pelo script de embed (src/embed), pelas Netlify
 * Functions (netlify/functions) e pelo painel (src/app). Se um campo nasce
 * aqui, os três lados enxergam a mesma forma — nada de JSON solto.
 */

export type Position =
  | "top-left"
  | "top-center"
  | "top-right"
  | "center"
  | "bottom-left"
  | "bottom-center"
  | "bottom-right";

export type MiniHook = {
  id: string;
  /** segundo em que aparece */
  from: number;
  /** segundo em que some */
  to: number;
  kind: "text" | "image";
  /** aceita {mm:ss} — substituído por uma contagem regressiva até `to` */
  text: string;
  imageUrl: string;
  position: Position;
  bgColor: string;
  textColor: string;
  fontSize: number;
  radius: number;
  maxWidth: number;
};

export type CtaConfig = {
  enabled: boolean;
  /** segundo do vídeo em que o botão aparece */
  showAtSecond: number;
  label: string;
  url: string;
  bgColor: string;
  textColor: string;
  /** "inside" = sobre o player; "below" = logo abaixo dele */
  placement: "inside" | "below";
  /** rola a página suavemente até o botão quando ele aparece */
  scrollIntoView: boolean;
  /** identificador livre, para separar cliques de botões diferentes */
  buttonId: string;
};

export type VslConfig = {
  version: 1;
  youtubeId: string;
  /** duração real em segundos — base de toda métrica de retenção */
  durationSeconds: number;
  /** momento do pitch, usado como marcador no gráfico de retenção */
  pitchSecond: number | null;

  layout: {
    /** "9/16", "3/4", "16/9", "1/1" */
    aspectRatio: string;
    maxWidth: number;
    radius: number;
    /** moldura escura em volta, no estilo de um aparelho */
    frame: boolean;
    frameColor: string;
    background: string;
    /** botão de tela cheia — única função nativa liberada apesar do guard anti-interação */
    fullscreenButton: boolean;
  };

  thumbnail: {
    enabled: boolean;
    url: string;
  };

  autoplay: {
    enabled: boolean;
    /** ao ativar o som, volta para o segundo 0 */
    restartOnUnmute: boolean;
    /** trecho tocado em loop mudo enquanto o overlay está na tela */
    backgroundFrom: number | null;
    backgroundTo: number | null;
    /** qualquer clique/rolagem na página também ativa o som */
    unmuteOnPageInteraction: boolean;
    headline: string;
    subline: string;
    bgColor: string;
    textColor: string;
    /** 0–100, opacidade do véu escuro sobre o vídeo */
    scrimOpacity: number;
    /** imagem de fundo atrás do botão (opcional) */
    imageUrl: string;
    /**
     * "styled" = botão padrão (cor + texto + ícone), como hoje.
     * "custom" = a imagem de `customPromptUrl` substitui o cartão inteiro —
     * sem texto, sem caixa colorida, só a imagem enviada.
     * "youtube" = botão vermelho de play no estilo do YouTube, pulsando.
     */
    promptMode: "styled" | "custom" | "youtube";
    customPromptUrl: string;
    /** troca só o símbolo (o círculo com o ícone de mudo) no botão padrão; vazio usa o ícone padrão */
    iconUrl: string;
  };

  /**
   * Barra de progresso não-linear. `points` são pares [segundo real, segundo
   * exibido]; entre os pares a posição é interpolada. Com
   * [[0,0],[60,300],[1200,1500],[1800,1800]] a barra dispara no primeiro
   * minuto e arrasta no pitch, escondendo a duração verdadeira.
   */
  progress: {
    enabled: boolean;
    color: string;
    height: number;
    points: Array<[number, number]>;
    showTimeLabel: boolean;
  };

  cta: CtaConfig;

  hooks: MiniHook[];

  resume: {
    enabled: boolean;
    /** só oferece retomar se o espectador tinha passado deste segundo */
    minSecond: number;
    headline: string;
    continueLabel: string;
    restartLabel: string;
  };

  captions: {
    enabled: boolean;
    vttUrl: string;
    fontSize: number;
    bgColor: string;
    textColor: string;
  };

  pip: {
    enabled: boolean;
    position: "bottom-right" | "bottom-left";
    width: number;
  };

  guard: {
    /** overlay transparente que engole cliques no player do YouTube */
    blockClicks: boolean;
    /** neutraliza espaço, setas, k, j, l */
    blockKeys: boolean;
  };

  abTest: {
    enabled: boolean;
    variants: Array<{
      key: string;
      weight: number;
      /** sobrescreve campos da config base; aceita caminhos como "cta.label" */
      patch: Record<string, unknown>;
    }>;
  };
};

export const DEFAULT_CONFIG: VslConfig = {
  version: 1,
  youtubeId: "",
  durationSeconds: 0,
  pitchSecond: null,
  layout: {
    aspectRatio: "9/16",
    maxWidth: 380,
    radius: 16,
    frame: true,
    frameColor: "#1a1a1a",
    background: "#000000",
    fullscreenButton: true,
  },
  thumbnail: { enabled: false, url: "" },
  autoplay: {
    enabled: true,
    restartOnUnmute: true,
    backgroundFrom: null,
    backgroundTo: null,
    unmuteOnPageInteraction: false,
    headline: "Clique aqui",
    subline: "para ativar o som",
    bgColor: "#ef4444",
    textColor: "#ffffff",
    scrimOpacity: 20,
    imageUrl: "",
    promptMode: "styled",
    customPromptUrl: "",
    iconUrl: "",
  },
  progress: {
    enabled: false,
    color: "#ef4444",
    height: 6,
    points: [],
    showTimeLabel: false,
  },
  cta: {
    enabled: false,
    showAtSecond: 0,
    label: "Quero garantir o meu agora",
    url: "",
    bgColor: "#16a34a",
    textColor: "#ffffff",
    placement: "below",
    scrollIntoView: false,
    buttonId: "principal",
  },
  hooks: [],
  resume: {
    enabled: false,
    minSecond: 30,
    headline: "Você parou no meio do vídeo",
    continueLabel: "Continuar de onde parei",
    restartLabel: "Começar do início",
  },
  captions: {
    enabled: false,
    vttUrl: "",
    fontSize: 16,
    bgColor: "#000000",
    textColor: "#ffffff",
  },
  pip: { enabled: false, position: "bottom-right", width: 220 },
  guard: { blockClicks: true, blockKeys: true },
  abTest: { enabled: false, variants: [] },
};

/** Mescla a config guardada no banco com os defaults, campo a campo. */
export function withDefaults(raw: unknown): VslConfig {
  const source = (raw ?? {}) as Record<string, unknown>;
  const out = { ...DEFAULT_CONFIG } as Record<string, unknown>;

  for (const key of Object.keys(DEFAULT_CONFIG) as Array<keyof VslConfig>) {
    const fallback = DEFAULT_CONFIG[key];
    const value = source[key];
    if (value === undefined || value === null) continue;

    // `typeof null === "object"` em JS — sem o `fallback === null` aqui,
    // um campo com valor padrão `null` (como pitchSecond) cai no ramo de
    // mesclar objeto, e `{ ...null, ...60 }` vira `{}` silenciosamente.
    if (fallback === null || Array.isArray(fallback) || typeof fallback !== "object") {
      out[key] = value;
    } else {
      out[key] = { ...(fallback as object), ...(value as object) };
    }
  }

  return out as VslConfig;
}

/** Aplica o patch de uma variante de teste A/B usando caminhos "a.b.c". */
export function applyPatch(config: VslConfig, patch: Record<string, unknown>): VslConfig {
  // JSON puro em vez de structuredClone: a config não tem Date/Map/Set e o
  // embed roda em navegadores antigos onde structuredClone não existe.
  const clone = JSON.parse(JSON.stringify(config)) as Record<string, unknown>;

  for (const [path, value] of Object.entries(patch)) {
    const parts = path.split(".");
    let cursor = clone;
    for (let i = 0; i < parts.length - 1; i++) {
      const part = parts[i]!;
      const next = cursor[part];
      if (typeof next !== "object" || next === null) break;
      cursor = next as Record<string, unknown>;
    }
    cursor[parts[parts.length - 1]!] = value;
  }

  return clone as unknown as VslConfig;
}
