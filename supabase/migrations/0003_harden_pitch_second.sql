-- =============================================================================
-- Blindagem: config->>'pitchSecond' pode conter qualquer coisa (edição manual
-- no Supabase Studio, um bug de cliente como o do withDefaults corrigido em
-- 2026-08-15, etc). Antes, um valor não-numérico aqui derrubava a página de
-- Analytics inteira com "invalid input syntax for type integer". Agora só
-- vira NULL — o marcador do pitch some do gráfico, mas o resto continua.
-- =============================================================================

create or replace function public.vsl_overview(
  p_video_id text,
  p_from     timestamptz default null,
  p_to       timestamptz default null,
  p_country  text default null,
  p_device   text default null,
  p_os       text default null,
  p_browser  text default null,
  p_source   text default null,
  p_variant  text default null,
  p_clicked  boolean default null
) returns table (
  views           bigint,
  unique_views    bigint,
  plays           bigint,
  unique_plays    bigint,
  unmuted         bigint,
  completed       bigint,
  cta_clicks      bigint,
  cta_sessions    bigint,
  watched_seconds bigint,
  duration_s      int,
  pitch_second    int,
  reached_pitch   bigint
)
language sql
stable
security definer
set search_path = public
as $$
  with v as (
    select duration_s,
           case when (config->>'pitchSecond') ~ '^-?[0-9]+$'
                then (config->>'pitchSecond')::int
                else null
           end as pitch_second
      from public.videos where id = p_video_id
  ),
  f as (
    select s.* from public.sessions s
     where s.video_id = p_video_id
       and not s.is_test
       and (p_from    is null or s.started_at >= p_from)
       and (p_to      is null or s.started_at <  p_to)
       and (p_country is null or s.country = p_country)
       and (p_device  is null or s.device  = p_device)
       and (p_os      is null or s.os      = p_os)
       and (p_browser is null or s.browser = p_browser)
       and (p_source  is null or s.source  = p_source)
       and (p_variant is null or s.variant = p_variant)
       and (p_clicked is null or (s.cta_clicks > 0) = p_clicked)
  )
  select
    count(*)                                                              as views,
    count(distinct f.visitor_id) filter (where f.visitor_id <> '')        as unique_views,
    count(*) filter (where f.played)                                      as plays,
    count(distinct f.visitor_id) filter (where f.played and f.visitor_id <> '') as unique_plays,
    count(*) filter (where f.unmuted)                                     as unmuted,
    count(*) filter (where f.completed)                                   as completed,
    coalesce(sum(f.cta_clicks), 0)                                        as cta_clicks,
    count(*) filter (where f.cta_clicks > 0)                              as cta_sessions,
    coalesce(sum(f.watched_seconds), 0)                                   as watched_seconds,
    (select duration_s from v)                                            as duration_s,
    (select pitch_second from v)                                          as pitch_second,
    count(*) filter (
      where (select pitch_second from v) is not null
        and f.max_second >= (select pitch_second from v)
    )                                                                     as reached_pitch
  from f;
$$;
