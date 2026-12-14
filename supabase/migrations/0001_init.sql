-- =============================================================================
-- VSL Studio — esquema inicial
--
-- Cole este arquivo inteiro no SQL Editor do Supabase e execute.
--
-- Princípio de projeto: UMA linha por sessão, nunca uma linha por segundo
-- assistido. Como o player esconde os controles e bloqueia o seek, a posição
-- máxima alcançada (`max_second`) descreve a sessão inteira — e a curva de
-- retenção sai de um histograma dessa coluna, não de milhões de heartbeats.
-- =============================================================================

create extension if not exists "pgcrypto";

-- -----------------------------------------------------------------------------
-- Vídeos
-- -----------------------------------------------------------------------------
create table if not exists public.videos (
  id          text primary key,            -- slug curto usado no data-vsl
  name        text not null default 'Novo vídeo',
  youtube_id  text not null default '',
  duration_s  int  not null default 0,
  config      jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  archived_at timestamptz
);

-- -----------------------------------------------------------------------------
-- Sessões (o coração do analytics)
-- -----------------------------------------------------------------------------
create table if not exists public.sessions (
  id               uuid primary key,
  video_id         text not null references public.videos(id) on delete cascade,
  visitor_id       text not null default '',
  variant          text not null default '',

  started_at       timestamptz not null default now(),
  last_seen_at     timestamptz not null default now(),

  -- derivados no servidor, nunca enviados pelo cliente
  country          text not null default '',
  region           text not null default '',
  device           text not null default '',   -- mobile | tablet | desktop
  os               text not null default '',
  browser          text not null default '',

  referrer         text not null default '',
  source           text not null default '',   -- host do referrer, ou utm_source
  utm_source       text not null default '',
  utm_medium       text not null default '',
  utm_campaign     text not null default '',
  utm_content      text not null default '',
  utm_term         text not null default '',

  played           boolean not null default false,
  unmuted          boolean not null default false,
  completed        boolean not null default false,
  max_second       int not null default 0,
  watched_seconds  int not null default 0,
  cta_clicks       int not null default 0,
  first_cta_second int,

  -- sessões abertas com ?vsl_t= (você testando a página) ficam de fora de
  -- toda métrica; a coluna existe para poder auditá-las depois
  is_test          boolean not null default false
);

create index if not exists sessions_video_started_idx  on public.sessions (video_id, started_at desc) where not is_test;
create index if not exists sessions_video_max_idx      on public.sessions (video_id, max_second)      where not is_test;
create index if not exists sessions_video_lastseen_idx on public.sessions (video_id, last_seen_at desc);
create index if not exists sessions_visitor_idx        on public.sessions (video_id, visitor_id);

-- -----------------------------------------------------------------------------
-- Cliques no botão (guardados em detalhe: são poucos e valem muito)
-- -----------------------------------------------------------------------------
create table if not exists public.cta_events (
  id         bigserial primary key,
  session_id uuid not null references public.sessions(id) on delete cascade,
  video_id   text not null references public.videos(id) on delete cascade,
  button_id  text not null default 'principal',
  at_second  int  not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists cta_events_video_idx on public.cta_events (video_id, created_at desc);

-- -----------------------------------------------------------------------------
-- RLS — o painel usa a chave anon + login; as Functions usam a service_role,
-- que ignora RLS. Ninguém deslogado enxerga nada.
-- -----------------------------------------------------------------------------
alter table public.videos     enable row level security;
alter table public.sessions   enable row level security;
alter table public.cta_events enable row level security;

drop policy if exists videos_rw       on public.videos;
drop policy if exists sessions_read   on public.sessions;
drop policy if exists cta_events_read on public.cta_events;

create policy videos_rw       on public.videos     for all    to authenticated using (true) with check (true);
create policy sessions_read   on public.sessions   for select to authenticated using (true);
create policy cta_events_read on public.cta_events for select to authenticated using (true);


-- =============================================================================
-- Ingestão
-- =============================================================================

-- Upsert idempotente e fora de ordem: uma requisição atrasada nunca reduz o
-- progresso já registrado, porque tudo entra por GREATEST / OR.
create or replace function public.vsl_ingest(
  p_session_id      uuid,
  p_video_id        text,
  p_visitor_id      text,
  p_variant         text,
  p_country         text,
  p_region          text,
  p_device          text,
  p_os              text,
  p_browser         text,
  p_referrer        text,
  p_source          text,
  p_utm             jsonb,
  p_played          boolean,
  p_unmuted         boolean,
  p_completed       boolean,
  p_max_second      int,
  p_watched_seconds int,
  p_is_test         boolean
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_duration int;
begin
  select duration_s into v_duration from public.videos where id = p_video_id;
  if not found then
    raise exception 'video % não existe', p_video_id using errcode = 'no_data_found';
  end if;

  -- teto de sanidade: nenhum número pode passar da duração real do vídeo
  -- (+2s de folga para arredondamento do player)
  if v_duration > 0 then
    p_max_second      := least(greatest(p_max_second, 0), v_duration + 2);
    p_watched_seconds := least(greatest(p_watched_seconds, 0), v_duration + 2);
  else
    p_max_second      := greatest(p_max_second, 0);
    p_watched_seconds := greatest(p_watched_seconds, 0);
  end if;

  insert into public.sessions as s (
    id, video_id, visitor_id, variant,
    country, region, device, os, browser,
    referrer, source,
    utm_source, utm_medium, utm_campaign, utm_content, utm_term,
    played, unmuted, completed, max_second, watched_seconds,
    is_test, started_at, last_seen_at
  ) values (
    p_session_id, p_video_id, coalesce(p_visitor_id, ''), coalesce(p_variant, ''),
    coalesce(p_country, ''), coalesce(p_region, ''), coalesce(p_device, ''),
    coalesce(p_os, ''), coalesce(p_browser, ''),
    coalesce(p_referrer, ''), coalesce(p_source, ''),
    coalesce(p_utm->>'utm_source', ''), coalesce(p_utm->>'utm_medium', ''),
    coalesce(p_utm->>'utm_campaign', ''), coalesce(p_utm->>'utm_content', ''),
    coalesce(p_utm->>'utm_term', ''),
    coalesce(p_played, false), coalesce(p_unmuted, false), coalesce(p_completed, false),
    p_max_second, p_watched_seconds,
    coalesce(p_is_test, false), now(), now()
  )
  on conflict (id) do update set
    played          = s.played    or excluded.played,
    unmuted         = s.unmuted   or excluded.unmuted,
    completed       = s.completed or excluded.completed,
    max_second      = greatest(s.max_second, excluded.max_second),
    watched_seconds = greatest(s.watched_seconds, excluded.watched_seconds),
    last_seen_at    = now();
end;
$$;

create or replace function public.vsl_track_cta(
  p_session_id uuid,
  p_video_id   text,
  p_button_id  text,
  p_at_second  int
) returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (select 1 from public.sessions where id = p_session_id) then
    return; -- clique sem sessão conhecida: ignora em silêncio
  end if;

  insert into public.cta_events (session_id, video_id, button_id, at_second)
  values (p_session_id, p_video_id, coalesce(p_button_id, 'principal'), greatest(coalesce(p_at_second, 0), 0));

  update public.sessions
     set cta_clicks       = cta_clicks + 1,
         first_cta_second = coalesce(first_cta_second, greatest(coalesce(p_at_second, 0), 0)),
         last_seen_at     = now()
   where id = p_session_id;
end;
$$;


-- =============================================================================
-- Consultas do painel
--
-- Todas compartilham a mesma assinatura de filtros. Passar NULL desliga o
-- filtro — é assim que o painel monta "só mobile, só Brasil, só quem clicou"
-- sem construir SQL na mão do lado do cliente.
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
           nullif((config->>'pitchSecond'), '')::int as pitch_second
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


-- Curva de retenção.
--
-- Histograma de max_second + soma cumulativa invertida: O(n) numa passada, em
-- vez de comparar cada sessão contra cada bucket. É o que permite o gráfico
-- responder na hora mesmo com centenas de milhares de sessões.
create or replace function public.vsl_retention(
  p_video_id text,
  p_from     timestamptz default null,
  p_to       timestamptz default null,
  p_country  text default null,
  p_device   text default null,
  p_os       text default null,
  p_browser  text default null,
  p_source   text default null,
  p_variant  text default null,
  p_clicked  boolean default null,
  p_buckets  int default 240
) returns table (
  second  int,
  viewers bigint,
  pct     numeric
)
language sql
stable
security definer
set search_path = public
as $$
  with v as (select greatest(duration_s, 1) as duration_s from public.videos where id = p_video_id),
  f as (
    select s.max_second from public.sessions s
     where s.video_id = p_video_id
       and not s.is_test
       and s.played
       and (p_from    is null or s.started_at >= p_from)
       and (p_to      is null or s.started_at <  p_to)
       and (p_country is null or s.country = p_country)
       and (p_device  is null or s.device  = p_device)
       and (p_os      is null or s.os      = p_os)
       and (p_browser is null or s.browser = p_browser)
       and (p_source  is null or s.source  = p_source)
       and (p_variant is null or s.variant = p_variant)
       and (p_clicked is null or (s.cta_clicks > 0) = p_clicked)
  ),
  n as (select count(*)::numeric as total from f),
  buckets as (select generate_series(0, greatest(p_buckets, 1)) as b),
  hist as (
    select least(
             (f.max_second::numeric * greatest(p_buckets, 1) / (select duration_s from v))::int,
             greatest(p_buckets, 1)
           ) as b,
           count(*) as c
      from f group by 1
  ),
  joined as (
    select buckets.b, coalesce(hist.c, 0) as c
      from buckets left join hist on hist.b = buckets.b
  )
  select
    (joined.b::numeric * (select duration_s from v) / greatest(p_buckets, 1))::int as second,
    sum(joined.c) over (order by joined.b desc rows between unbounded preceding and current row) as viewers,
    case when (select total from n) = 0 then 0
         else round(
           100 * sum(joined.c) over (order by joined.b desc rows between unbounded preceding and current row)
           / (select total from n), 2)
    end as pct
  from joined
  order by joined.b;
$$;


create or replace function public.vsl_timeseries(
  p_video_id text,
  p_from     timestamptz default null,
  p_to       timestamptz default null,
  p_grain    text default 'day',
  p_country  text default null,
  p_device   text default null,
  p_os       text default null,
  p_browser  text default null,
  p_source   text default null,
  p_variant  text default null,
  p_clicked  boolean default null
) returns table (
  bucket       timestamptz,
  views        bigint,
  plays        bigint,
  cta_clicks   bigint,
  avg_watched  numeric
)
language sql
stable
security definer
set search_path = public
as $$
  select
    date_trunc(case when p_grain in ('hour','day','week') then p_grain else 'day' end, s.started_at) as bucket,
    count(*)                                as views,
    count(*) filter (where s.played)        as plays,
    coalesce(sum(s.cta_clicks), 0)          as cta_clicks,
    round(avg(s.watched_seconds) filter (where s.played), 1) as avg_watched
  from public.sessions s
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
  group by 1
  order by 1;
$$;


-- Melhores horários: dia da semana × hora, no fuso informado.
create or replace function public.vsl_hours(
  p_video_id text,
  p_from     timestamptz default null,
  p_to       timestamptz default null,
  p_tz       text default 'America/Sao_Paulo'
) returns table (
  dow      int,
  hour     int,
  sessions bigint,
  plays    bigint,
  clicks   bigint
)
language sql
stable
security definer
set search_path = public
as $$
  select
    extract(dow  from s.started_at at time zone p_tz)::int as dow,
    extract(hour from s.started_at at time zone p_tz)::int as hour,
    count(*)                         as sessions,
    count(*) filter (where s.played) as plays,
    coalesce(sum(s.cta_clicks), 0)   as clicks
  from public.sessions s
  where s.video_id = p_video_id
    and not s.is_test
    and (p_from is null or s.started_at >= p_from)
    and (p_to   is null or s.started_at <  p_to)
  group by 1, 2
  order by 1, 2;
$$;


-- Ao vivo: quem está assistindo agora.
create or replace function public.vsl_live(
  p_video_id text,
  p_window_s int default 90
) returns table (
  session_id   uuid,
  country      text,
  region       text,
  device       text,
  max_second   int,
  unmuted      boolean,
  last_seen_at timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  select s.id, s.country, s.region, s.device, s.max_second, s.unmuted, s.last_seen_at
    from public.sessions s
   where s.video_id = p_video_id
     and not s.is_test
     and s.last_seen_at > now() - make_interval(secs => greatest(p_window_s, 10))
   order by s.last_seen_at desc
   limit 200;
$$;


-- Valores disponíveis para os menus de filtro, já ordenados por volume.
create or replace function public.vsl_dimensions(
  p_video_id text,
  p_from     timestamptz default null,
  p_to       timestamptz default null
) returns table (
  dim      text,
  value    text,
  sessions bigint
)
language sql
stable
security definer
set search_path = public
as $$
  with f as (
    select * from public.sessions s
     where s.video_id = p_video_id
       and not s.is_test
       and (p_from is null or s.started_at >= p_from)
       and (p_to   is null or s.started_at <  p_to)
  )
  select 'country' as dim, country as value, count(*) from f where country <> '' group by 2
  union all
  select 'device',  device,  count(*) from f where device  <> '' group by 2
  union all
  select 'os',      os,      count(*) from f where os      <> '' group by 2
  union all
  select 'browser', browser, count(*) from f where browser <> '' group by 2
  union all
  select 'source',  source,  count(*) from f where source  <> '' group by 2
  union all
  select 'variant', variant, count(*) from f where variant <> '' group by 2
  order by 1, 3 desc;
$$;


-- Quebra por variante de teste A/B.
create or replace function public.vsl_variants(
  p_video_id text,
  p_from     timestamptz default null,
  p_to       timestamptz default null
) returns table (
  variant         text,
  views           bigint,
  plays           bigint,
  cta_sessions    bigint,
  avg_watched     numeric,
  reached_pitch   bigint
)
language sql
stable
security definer
set search_path = public
as $$
  with v as (select nullif((config->>'pitchSecond'), '')::int as pitch from public.videos where id = p_video_id)
  select
    coalesce(nullif(s.variant, ''), '—')      as variant,
    count(*)                                  as views,
    count(*) filter (where s.played)          as plays,
    count(*) filter (where s.cta_clicks > 0)  as cta_sessions,
    round(avg(s.watched_seconds) filter (where s.played), 1) as avg_watched,
    count(*) filter (where (select pitch from v) is not null and s.max_second >= (select pitch from v)) as reached_pitch
  from public.sessions s
  where s.video_id = p_video_id
    and not s.is_test
    and (p_from is null or s.started_at >= p_from)
    and (p_to   is null or s.started_at <  p_to)
  group by 1
  order by 2 desc;
$$;


-- -----------------------------------------------------------------------------
-- Permissões: ingestão só pela service_role (Netlify Functions);
-- leitura só por quem está logado no painel.
-- -----------------------------------------------------------------------------
revoke all on function public.vsl_ingest    from public, anon, authenticated;
revoke all on function public.vsl_track_cta from public, anon, authenticated;
grant execute on function public.vsl_ingest    to service_role;
grant execute on function public.vsl_track_cta to service_role;

do $$
declare fn text;
begin
  foreach fn in array array['vsl_overview','vsl_retention','vsl_timeseries','vsl_hours','vsl_live','vsl_dimensions','vsl_variants']
  loop
    execute format('revoke all on function public.%I from public, anon;', fn);
    execute format('grant execute on function public.%I to authenticated, service_role;', fn);
  end loop;
end $$;
