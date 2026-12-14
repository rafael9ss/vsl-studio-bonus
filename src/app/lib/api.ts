import { supabase } from "./supabase";
import { TIMEZONE } from "./period";
import { withDefaults, type VslConfig } from "@/shared/config";

export type Dim =
  | "country" | "device" | "os" | "browser" | "source" | "variant" | "medium" | "campaign" | "content" | "youtube";

/** Só entram as chaves ligadas; "" é um filtro válido ("sem campanha"). */
export type Filters = Partial<Record<Dim, string>> & { clicked?: boolean };
/** Recorte de uma consulta: quando + quem. */
export type Scope = { from: string | null; to: string | null; filters: Filters };

export type VideoRow = {
  id: string;
  name: string;
  youtube_id: string;
  duration_s: number;
  config: unknown;
  created_at: string;
  archived_at: string | null;
};

export type Overview = {
  views: number;
  visitors: number;
  plays: number;
  play_visitors: number;
  pitch_visitors: number;
  complete_visitors: number;
  clicks: number;
  click_visitors: number;
  silent_clickers: number;
  watched_seconds: number;
  avg_watched: number;
  engagement: number;
  legacy_plays: number;
  duration_s: number;
  pitch_second: number | null;
};
export type RetentionPoint = { second: number; viewers: number; pct: number };
export type SeriesPoint = { bucket: string; visitors: number; plays: number; clicks: number };
export type HourCell = { dow: number; hour: number; visitors: number; plays: number; clicks: number };
export type LiveRow = { id: string; country: string; region: string; device: string; source: string; max_second: number; last_seen_at: string };
export type DimensionRow = { dim: Dim; value: string; visitors: number };
export type BreakdownRow = { value: string; visitors: number; plays: number; pitch: number; clicks: number; avg_watched: number };
export type Health = {
  sessions: number;
  measured: number;
  legacy: number;
  no_storage: number;
  not_started: number;
  errors: Array<{ code: string; count: number }>;
  pages: Array<{ page: string; sessions: number; last_seen: string }>;
  last_event_at: string | null;
  method_changed_at: string | null;
};
export type ListStats = Record<string, { visitors: number; plays: number; clicks: number; last_event_at: string | null }>;

/** O banco ainda não recebeu as migrations desta versão do painel. */
export class OutdatedDatabase extends Error {}

async function rpc<T>(fn: string, params: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase.rpc(fn, params);
  if (error) throw error.code === "PGRST202" ? new OutdatedDatabase(error.message) : new Error(error.message);
  return data as T;
}

/** Este login pode usar o painel? Na primeira vez, também define o dono. */
export const checkAccess = () => rpc<boolean>("vsl_access");

// --------------------------------------------------------------------- vídeos

export async function listVideos(archived = false): Promise<VideoRow[]> {
  const query = supabase.from("videos").select("*").order("created_at", { ascending: false });
  const { data, error } = await (archived ? query.not("archived_at", "is", null) : query.is("archived_at", null));
  if (error) throw new Error(error.message);
  return (data ?? []) as VideoRow[];
}

export async function getVideo(id: string): Promise<VideoRow | null> {
  const { data, error } = await supabase.from("videos").select("*").eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  return (data as VideoRow) ?? null;
}

/** Config pronta para usar: as colunas vencem a cópia que mora no jsonb. */
export function configOf(video: VideoRow | null): VslConfig {
  const config = withDefaults(video?.config);
  return video ? { ...config, youtubeId: video.youtube_id, durationSeconds: video.duration_s } : config;
}

export async function createVideo(input: { id: string; name: string; youtubeId: string }) {
  const { error } = await supabase.from("videos").insert({
    id: input.id,
    name: input.name,
    youtube_id: input.youtubeId,
    duration_s: 0, // o player informa sozinho
    config: withDefaults({ youtubeId: input.youtubeId }),
  });
  if (error?.code === "23505") throw new Error(`Já existe um vídeo com o identificador "${input.id}". Escolha outro nome.`);
  if (error) throw new Error(error.message);
}

export async function saveVideo(id: string, name: string, config: VslConfig) {
  const { error } = await supabase
    .from("videos")
    .update({
      name,
      youtube_id: config.youtubeId,
      duration_s: config.durationSeconds,
      config,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id);
  if (error) throw new Error(error.message);
}

export async function setArchived(id: string, archived: boolean) {
  const { error } = await supabase
    .from("videos")
    .update({ archived_at: archived ? new Date().toISOString() : null })
    .eq("id", id);
  if (error) throw new Error(error.message);
}

// ------------------------------------------------------------------ analytics

const args = (videoId: string, { from, to, filters }: Scope) => ({ p_video_id: videoId, p_from: from, p_to: to, p_f: filters });

export const fetchOverview = (id: string, scope: Scope) => rpc<Overview>("vsl2_overview", args(id, scope));
export const fetchRetention = (id: string, scope: Scope) => rpc<RetentionPoint[]>("vsl2_retention", args(id, scope));
export const fetchTimeseries = (id: string, scope: Scope, grain: "hour" | "day" | "week") =>
  rpc<SeriesPoint[]>("vsl2_timeseries", { ...args(id, scope), p_grain: grain, p_tz: TIMEZONE });
export const fetchHours = (id: string, scope: Scope) => rpc<HourCell[]>("vsl2_hours", { ...args(id, scope), p_tz: TIMEZONE });
export const fetchBreakdown = (id: string, scope: Scope, dim: Dim) =>
  rpc<BreakdownRow[]>("vsl2_breakdown", { ...args(id, scope), p_dim: dim });
export const fetchDimensions = (id: string, { from, to }: Scope) =>
  rpc<DimensionRow[]>("vsl2_dimensions", { p_video_id: id, p_from: from, p_to: to });
export const fetchHealth = (id: string, from: string | null, to: string | null) =>
  rpc<Health>("vsl2_health", { p_video_id: id, p_from: from, p_to: to });
export const fetchLive = (id: string) => rpc<LiveRow[]>("vsl2_live", { p_video_id: id });
export const fetchListStats = (from: string) => rpc<ListStats>("vsl2_list_stats", { p_from: from });

const DIM_COLUMN: Record<Dim, string> = {
  country: "country", device: "device", os: "os", browser: "browser", source: "source", variant: "variant",
  medium: "utm_medium", campaign: "utm_campaign", content: "utm_content", youtube: "youtube_id",
};

const CSV_PAGE = 1000; // teto por resposta da API do Supabase
export const CSV_LIMIT = 50_000;

/** Linhas cruas para o CSV, página a página. */
export async function fetchSessions(videoId: string, { from, to, filters }: Scope) {
  const rows: Array<Record<string, unknown>> = [];
  while (rows.length < CSV_LIMIT) {
    let query = supabase
      .from("sessions")
      .select(
        "id,started_at,last_seen_at,visitor_id,variant,country,region,device,os,browser,source,utm_source,utm_medium,utm_campaign,utm_content,utm_term,page,youtube_id,duration_s,unmuted,completed,max_second,watched_seconds,preview_seconds,cta_clicks,first_cta_second,error,model_v",
      )
      .eq("video_id", videoId)
      .eq("is_test", false)
      // o id desempata: sem ele, páginas poderiam repetir ou pular linhas
      .order("started_at", { ascending: false })
      .order("id")
      .range(rows.length, rows.length + CSV_PAGE - 1);

    if (from) query = query.gte("started_at", from);
    if (to) query = query.lt("started_at", to);
    for (const dim of Object.keys(DIM_COLUMN) as Dim[]) {
      const value = filters[dim];
      if (value !== undefined) query = query.eq(DIM_COLUMN[dim], value);
    }
    if (filters.clicked === true) query = query.gt("cta_clicks", 0);
    if (filters.clicked === false) query = query.eq("cta_clicks", 0);

    const { data, error } = await query;
    if (error) throw new Error(error.message);
    const page = (data ?? []) as Array<Record<string, unknown>>;
    rows.push(...page);
    if (page.length < CSV_PAGE) break;
  }
  return rows;
}
