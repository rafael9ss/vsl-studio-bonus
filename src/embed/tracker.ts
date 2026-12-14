/**
 * Coleta de dados do lado do cliente.
 *
 * Três regras:
 *   1. Prévia muda não é vídeo assistido. Só conta o que tocou com o som
 *      ativado; o resto vai para `previewSeconds`, separado.
 *   2. Todo envio é o retrato INTEIRO da sessão, nunca um incremento. Repetir
 *      não duplica, então na dúvida o tracker reenvia.
 *   3. Nada de uma requisição por segundo: só há envio quando algo mudou.
 *
 * Este arquivo não importa nada de propósito — é o que deixa os testes
 * rodarem direto no Node (tests/tracker.test.ts).
 */

const VISITOR_KEY = "vsl:visitor";
const VISITOR_MAX_AGE_DAYS = 365;
/** A maioria sai nos primeiros segundos: ali o envio é mais frequente. */
const EARLY_FLUSH_MS = 5_000;
const EARLY_PHASE_MS = 30_000;
const FLUSH_MS = 15_000;
const MAX_CLICKS = 50;
const DOUBLE_TAP_MS = 800;
/** Entre duas leituras seguidas, um salto até este tamanho é reprodução normal. */
const MAX_GAP_S = 5;

export type TrackerOptions = {
  endpoint: string;
  videoId: string;
  youtubeId: string;
  variant: string;
  isTest: boolean;
  /** false no preview do painel: mede tudo, não manda nada para o servidor */
  enabled?: boolean;
};

type Click = { id: string; button: string; second: number };

function uuid(): string {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === "function") return c.randomUUID();
  // Fallback para contextos sem crypto.randomUUID (http:// em rede local)
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0;
    return (ch === "x" ? r : (r & 0x3) | 0x8).toString(16);
  });
}

function readVisitorId(): string {
  try {
    const raw = localStorage.getItem(VISITOR_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { id: string; at: number };
      if (parsed.id && (Date.now() - parsed.at) / 86_400_000 < VISITOR_MAX_AGE_DAYS) return parsed.id;
    }
  } catch {
    /* valor corrompido ou storage bloqueado: tenta gravar um novo abaixo */
  }
  try {
    const fresh = uuid();
    localStorage.setItem(VISITOR_KEY, JSON.stringify({ id: fresh, at: Date.now() }));
    return fresh;
  } catch {
    // sem storage a sessão ainda conta; só não é ligada a visitas futuras
    return "";
  }
}

function readUtm(): Record<string, string> {
  const params = new URLSearchParams(window.location.search);
  const utm: Record<string, string> = {};
  for (const key of ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"]) {
    const value = params.get(key);
    if (value) utm[key] = value.slice(0, 120);
  }
  return utm;
}

/** Segundos distintos: rever um trecho não soma de novo. */
function createMeter() {
  const seconds = new Set<number>();
  let last: number | null = null;
  return {
    get size() {
      return seconds.size;
    },
    max: 0,
    mark(second: number) {
      const whole = Math.floor(second);
      // Aba em segundo plano só é consultada uma vez por segundo ou menos, e
      // sem preencher o intervalo quem ouve com a tela apagada perderia tempo.
      const from = last !== null && whole > last && whole - last <= MAX_GAP_S ? last + 1 : whole;
      for (let s = from; s <= whole; s++) seconds.add(s);
      if (whole > this.max) this.max = whole;
      last = whole;
    },
  };
}

export function createTracker(options: TrackerOptions) {
  const sessionId = uuid();
  const visitorId = readVisitorId();
  const utm = readUtm();
  const referrer = document.referrer.slice(0, 300);
  // sem a query string: ela pode trazer e-mail ou telefone do visitante
  const page = `${window.location.hostname}${window.location.pathname}`.slice(0, 200);
  const enabled = options.enabled !== false && !navigator.webdriver;

  const watched = createMeter();
  const preview = createMeter();
  const clicks: Click[] = [];
  let played = false;
  let unmuted = false;
  let completed = false;
  let duration = 0;
  let error = "";

  /** muda a cada dado novo; `confirmed` é a última versão que o servidor aceitou */
  let version = 1;
  let confirmed = 0;
  let previewSent = 0;
  let sending = false;
  /** já foi vista por alguém? Página pré-carregada em segundo plano não conta */
  let seen = false;
  let stopped = false;
  let failures = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const startedAt = Date.now();
  let lastClick = { button: "", at: 0 };

  function payload(): string {
    return JSON.stringify({
      v: 2,
      sessionId,
      videoId: options.videoId,
      youtubeId: options.youtubeId,
      visitorId,
      variant: options.variant,
      isTest: options.isTest,
      played,
      unmuted,
      completed,
      maxSecond: watched.max,
      watchedSeconds: watched.size,
      previewSeconds: preview.size,
      duration,
      error,
      clicks,
      referrer,
      page,
      utm,
    });
  }

  const url = `${options.endpoint}/collect`;
  const headers = { "Content-Type": "text/plain;charset=UTF-8" }; // sem preflight de CORS

  function flush() {
    if (!enabled || stopped || !seen || sending || version === confirmed) return;
    const snapshot = version;
    sending = true;
    previewSent = preview.size;

    fetch(url, { method: "POST", body: payload(), headers, keepalive: true, mode: "cors" })
      .then((response) => {
        if (response.ok) {
          confirmed = Math.max(confirmed, snapshot);
          failures = 0;
        } else if (response.status === 429 || response.status >= 500) {
          failures++;
        } else {
          stopped = true; // pedido recusado em definitivo (ex.: vídeo não existe)
        }
      })
      .catch(() => {
        failures++;
      })
      .then(() => {
        sending = false;
        // algo mudou durante o envio, ou ele falhou: não espera o ciclo cheio
        if (!stopped && version !== confirmed) schedule();
      });
  }

  /** Na saída da página só o beacon sobrevive, e ele não diz se chegou. */
  function flushOnExit() {
    if (!enabled || stopped || !seen || (version === confirmed && preview.size === previewSent)) return;
    const body = payload();
    previewSent = preview.size;
    // `confirmed` fica como está: se a pessoa voltar, o retrato vai de novo
    if (navigator.sendBeacon?.(url, new Blob([body], { type: headers["Content-Type"] }))) return;
    void fetch(url, { method: "POST", body, headers, keepalive: true, mode: "cors" }).catch(() => undefined);
  }

  function schedule() {
    clearTimeout(timer);
    if (!enabled || stopped) return;
    const base = Date.now() - startedAt < EARLY_PHASE_MS ? EARLY_FLUSH_MS : FLUSH_MS;
    // servidor fora do ar: 10s, 20s, 40s… até 2 minutos entre tentativas
    const delay = failures > 0 ? Math.min(base * 2 ** failures, 120_000) : base;
    timer = setTimeout(() => {
      flush();
      schedule();
    }, delay);
  }

  function onVisibility() {
    if (document.visibilityState === "hidden") return flushOnExit();
    seen = true;
    flush();
  }

  document.addEventListener("visibilitychange", onVisibility);
  window.addEventListener("pagehide", flushOnExit);

  // Registra a visita na hora: quem abre e fecha em 2 segundos precisa estar
  // no denominador do play rate.
  if (document.visibilityState === "visible") onVisibility();
  schedule();

  return {
    sessionId,
    visitorId,
    /** Uma leitura do player. Antes do som, é prévia; depois, é audiência. */
    mark(second: number) {
      if (!Number.isFinite(second) || second < 0) return;
      const meter = unmuted ? watched : preview;
      const before = meter.size;
      meter.mark(second);
      // a prévia vai de carona no próximo envio, não provoca um
      if (unmuted && meter.size !== before) version++;
    },
    markPlayed() {
      if (played) return;
      played = true;
      version++;
      flush();
    },
    markUnmuted() {
      if (unmuted) return;
      unmuted = true;
      version++;
      flush();
    },
    /** Terminar a prévia muda não é ter assistido até o fim. */
    markCompleted() {
      if (completed || !unmuted) return;
      completed = true;
      version++;
      flush();
    },
    setDuration(seconds: number) {
      const rounded = Math.round(seconds);
      if (!Number.isFinite(rounded) || rounded <= 0 || rounded === duration) return;
      duration = rounded;
      version++;
    },
    markError(code: string) {
      if (error) return;
      error = code;
      version++;
      flush();
    },
    trackCta(button: string, second: number) {
      const now = Date.now();
      if (button === lastClick.button && now - lastClick.at < DOUBLE_TAP_MS) return;
      lastClick = { button, at: now };
      if (clicks.length >= MAX_CLICKS) return;
      clicks.push({ id: uuid(), button, second: Math.max(0, Math.floor(second) || 0) });
      version++;
      seen = true;
      // o clique costuma trocar de página em seguida
      flushOnExit();
    },
    destroy() {
      flushOnExit();
      stopped = true;
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", flushOnExit);
      clearTimeout(timer);
    },
  };
}

export type Tracker = ReturnType<typeof createTracker>;
