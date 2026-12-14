/**
 * API do VSL Studio — a única implementação.
 *
 * `api/` (Vercel) e `netlify/functions/` são cascas que só extraem IP e país
 * do jeito de cada plataforma e chamam os três handlers daqui. Tudo fica num
 * arquivo só de propósito: cada plataforma resolve imports relativos de um
 * jeito, e assim não há nenhum para resolver.
 */

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export type Visitor = { ip: string; country: string; region: string };

// ------------------------------------------------------------------- banco

let client: SupabaseClient | undefined;

/** Cliente com a service_role: ignora RLS e nunca pode chegar ao navegador. */
function db(): SupabaseClient {
  if (client) return client;
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("VITE_SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY precisam estar configuradas. Rode `npm run instalar`.");
  client = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { "x-application-name": "vsl-studio" } },
  });
  return client;
}

// --------------------------------------------------------------- respostas

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Max-Age": "86400",
};

function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...CORS_HEADERS, ...headers },
  });
}

const empty = () => new Response(null, { status: 204, headers: CORS_HEADERS });

// ------------------------------------------------- leitura defensiva do corpo

const MAX_BODY = 16_000;

/** sendBeacon manda text/plain para evitar o preflight: o JSON vem como texto. */
async function readBody(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const text = await request.text();
    if (!text || text.length > MAX_BODY) return null;
    const parsed: unknown = JSON.parse(text);
    return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function str(value: unknown, max = 120): string {
  // o Postgres recusa \u0000 em texto, e a sessão inteira se perderia
  return typeof value === "string" ? value.replace(/\u0000/g, "").trim().slice(0, max) : "";
}

function int(value: unknown): number {
  const n = Math.trunc(Number(value));
  return Number.isFinite(n) ? Math.max(0, Math.min(n, 1_000_000)) : 0;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (value: unknown): value is string => typeof value === "string" && UUID_RE.test(value);

// --------------------------------------------------------- quem é o visitante

export function isBot(ua: string): boolean {
  // CUBOT é marca de celular, não robô
  return /(?<!cu)bot\b|(?<!cu)bot[/;-]|crawler|spider|crawling|preview|headless|lighthouse|pingdom|gtmetrix|facebookexternalhit|facebookcatalog|meta-external|^whatsapp\/|slurp|^curl|^wget|python-|axios|node-fetch|go-http-client|puppeteer|playwright|selenium/i.test(
    ua || "",
  );
}

// Derivados aqui, e não no navegador: o que o cliente declara pode ser forjado.
export function parseUserAgent(ua: string): { device: string; os: string; browser: string } {
  const value = ua || "";

  // O navegador embutido do Facebook/Instagram às vezes omite "Mobile" da UA
  // mesmo num celular — por isso "Android sem Mobile = tablet" não vale nele.
  const isInAppWebview = /FBAN|FBAV|Instagram/i.test(value);
  const isTablet = /iPad|Tablet|PlayBook|Silk/i.test(value) || (!isInAppWebview && /Android(?!.*Mobile)/i.test(value));
  const isMobile = !isTablet && /Mobi|Android|iPhone|iPod|Windows Phone/i.test(value);
  const device = isTablet ? "tablet" : isMobile ? "mobile" : "desktop";

  let os = "outro";
  if (/Windows NT/i.test(value)) os = "Windows";
  else if (/Android/i.test(value)) os = "Android";
  else if (/iPhone|iPad|iPod/i.test(value)) os = "iOS";
  else if (/Mac OS X/i.test(value)) os = "macOS";
  else if (/CrOS/i.test(value)) os = "ChromeOS";
  else if (/Linux/i.test(value)) os = "Linux";

  // A ordem importa: quase todo navegador se declara "Chrome" e "Safari".
  let browser = "outro";
  if (isInAppWebview) browser = "In-app (Meta)";
  else if (/TikTok|musical_ly|BytedanceWebview/i.test(value)) browser = "In-app (TikTok)";
  else if (/Edg(A|iOS)?\//i.test(value)) browser = "Edge";
  else if (/OPR\/|Opera/i.test(value)) browser = "Opera";
  else if (/SamsungBrowser/i.test(value)) browser = "Samsung";
  else if (/Firefox\/|FxiOS\//i.test(value)) browser = "Firefox";
  else if (/Chrome\/|CriOS\//i.test(value)) browser = "Chrome";
  else if (/Safari\//i.test(value)) browser = "Safari";

  return { device, os, browser };
}

/** O editor do Lovable recarrega a página a cada mudança: é o autor, não visita. */
export function isEditorPreview(referrer: string): boolean {
  try {
    const host = new URL(referrer).hostname.toLowerCase();
    return host === "lovable.dev" || host.endsWith(".lovable.dev") || host.endsWith(".lovableproject.com");
  } catch {
    return false;
  }
}

/** Host do referrer, ou o utm_source quando ele existe. */
export function trafficSource(referrer: string, utmSource: string): string {
  if (utmSource) return utmSource.toLowerCase();
  if (!referrer) return "direto";
  try {
    return new URL(referrer).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return "outro";
  }
}

// ----------------------------------------------------------- freio de abuso
//
// Vive na memória da instância: contém um script em loop, não um ataque
// coordenado. O limite apertado é POR SESSÃO; o por IP é folgado porque as
// operadoras de celular põem milhares de pessoas atrás do mesmo IP.

const WINDOW_MS = 60_000;
const hits = new Map<string, { count: number; resetAt: number }>();

export function overLimit(key: string, max: number, now = Date.now()): boolean {
  const entry = hits.get(key);
  if (!entry || entry.resetAt < now) {
    if (hits.size > 10_000) for (const [k, v] of hits) if (v.resetAt < now) hits.delete(k);
    hits.set(key, { count: 1, resetAt: now + WINDOW_MS });
    return false;
  }
  entry.count += 1;
  return entry.count > max;
}

// ---------------------------------------------------------------- handlers

/**
 * POST /api/collect — resumo de uma sessão. Aceita o formato atual (`v: 2`) e
 * o antigo, que continua chegando de páginas abertas ou com o e.js em cache.
 */
export async function handleCollect(request: Request, visitor: Visitor): Promise<Response> {
  if (request.method === "OPTIONS") return empty();
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const userAgent = request.headers.get("user-agent") ?? "";
  if (isBot(userAgent)) return empty();

  const body = await readBody(request);
  const videoId = str(body?.videoId, 80);
  if (!body || !isUuid(body.sessionId) || !videoId) return json({ error: "bad_request" }, 400);

  if (overLimit(`s:${body.sessionId}`, 60) || overLimit(`ip:${visitor.ip}`, 3000)) {
    return json({ error: "rate_limited" }, 429);
  }

  const ua = parseUserAgent(userAgent);
  const referrer = str(body.referrer, 300);
  const rawUtm = (typeof body.utm === "object" && body.utm !== null ? body.utm : {}) as Record<string, unknown>;
  const utm = {
    utm_source: str(rawUtm.utm_source),
    utm_medium: str(rawUtm.utm_medium),
    utm_campaign: str(rawUtm.utm_campaign),
    utm_content: str(rawUtm.utm_content),
    utm_term: str(rawUtm.utm_term),
  };
  const source = trafficSource(referrer, utm.utm_source);
  const isTest = body.isTest === true || isEditorPreview(referrer);

  const { error } =
    body.v === 2
      ? await db().rpc("vsl_ingest2", {
          p: {
            session_id: body.sessionId,
            video_id: videoId,
            visitor_id: str(body.visitorId, 60),
            variant: str(body.variant, 40),
            country: visitor.country,
            region: visitor.region,
            ...ua,
            referrer,
            source,
            ...utm,
            played: body.played === true,
            unmuted: body.unmuted === true,
            completed: body.completed === true,
            max_second: int(body.maxSecond),
            watched_seconds: int(body.watchedSeconds),
            preview_seconds: int(body.previewSeconds),
            duration: int(body.duration),
            youtube_id: str(body.youtubeId, 40),
            error: str(body.error, 40),
            page: str(body.page, 200),
            is_test: isTest,
            clicks: readClicks(body.clicks),
          },
        })
      : await db().rpc("vsl_ingest", {
          p_session_id: body.sessionId,
          p_video_id: videoId,
          p_visitor_id: str(body.visitorId, 60),
          p_variant: str(body.variant, 40),
          p_country: visitor.country,
          p_region: visitor.region,
          p_device: ua.device,
          p_os: ua.os,
          p_browser: ua.browser,
          p_referrer: referrer,
          p_source: source,
          p_utm: utm,
          p_played: body.played === true,
          p_unmuted: body.unmuted === true,
          p_completed: body.completed === true,
          p_max_second: int(body.maxSecond),
          p_watched_seconds: int(body.watchedSeconds),
          p_is_test: isTest,
        });

  if (!error) return empty();
  // Vídeo inexistente é erro de instalação (id errado no data-vsl): o player
  // não deve insistir. O resto é falha nossa, e ele tenta de novo.
  if (error.code === "P0002" || /não existe/.test(error.message)) return json({ error: "unknown_video" }, 404);
  console.error("ingestão falhou", error);
  return json({ error: "ingest_failed" }, 500);
}

function readClicks(raw: unknown): Array<{ id: string; button: string; second: number }> {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(0, 50)
    .filter((c): c is Record<string, unknown> => typeof c === "object" && c !== null && isUuid(c.id))
    .map((c) => ({ id: c.id as string, button: str(c.button, 40) || "principal", second: int(c.second) }));
}

/** POST /api/cta — só para embeds antigos; hoje os cliques vão no collect. */
export async function handleCta(request: Request, visitor: Visitor): Promise<Response> {
  if (request.method === "OPTIONS") return empty();
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  if (isBot(request.headers.get("user-agent") ?? "")) return empty();

  const body = await readBody(request);
  const videoId = str(body?.videoId, 80);
  if (!body || !isUuid(body.sessionId) || !videoId) return json({ error: "bad_request" }, 400);
  if (overLimit(`c:${body.sessionId}`, 60) || overLimit(`ip:${visitor.ip}`, 3000)) {
    return json({ error: "rate_limited" }, 429);
  }

  const { error } = await db().rpc("vsl_track_cta", {
    p_session_id: body.sessionId,
    p_video_id: videoId,
    p_button_id: str(body.buttonId, 40) || "principal",
    p_at_second: int(body.atSecond),
  });
  if (!error) return empty();
  console.error("vsl_track_cta falhou", error);
  return json({ error: "track_failed" }, 500);
}

/**
 * GET /api/config/:videoId — configuração pública do player, com 5 minutos de
 * cache na borda: milhares de visitas não tocam o banco, e é também por isso
 * que uma mudança no painel demora até 5 minutos para aparecer.
 */
export async function handleConfig(request: Request): Promise<Response> {
  if (request.method === "OPTIONS") return empty();
  if (request.method !== "GET") return json({ error: "method_not_allowed" }, 405);

  let videoId = "";
  try {
    videoId = decodeURIComponent(new URL(request.url).pathname.split("/").filter(Boolean).pop() ?? "");
  } catch {
    /* %xx malformado na URL */
  }
  if (!videoId || videoId === "config") return json({ error: "missing_video_id" }, 400);

  const { data, error } = await db()
    .from("videos")
    .select("youtube_id, duration_s, config, archived_at")
    .eq("id", videoId)
    .maybeSingle();
  if (error) return json({ error: "server_error" }, 500);
  if (!data || data.archived_at) return json({ error: "not_found" }, 404);

  // youtube_id e duration_s são colunas de verdade e vencem a cópia no jsonb
  const base = typeof data.config === "object" && data.config !== null ? data.config : {};
  return json({ ...base, youtubeId: data.youtube_id, durationSeconds: data.duration_s }, 200, {
    "Cache-Control": "public, max-age=60, s-maxage=300, stale-while-revalidate=600",
  });
}
