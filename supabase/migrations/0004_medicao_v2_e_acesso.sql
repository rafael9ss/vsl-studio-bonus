-- =============================================================================
-- 0004 — Acesso restrito + medição v2
--
-- 1. ACESSO. Até aqui, qualquer usuário autenticado do projeto lia e editava
--    tudo. Com o cadastro público do Supabase ligado (é o padrão), bastava
--    pegar a chave anon no navegador e criar uma conta. Agora só entra quem
--    está em `vsl_members`.
--
-- 2. MEDIÇÃO. A prévia muda contava como vídeo assistido. Na v2 "play" é ter
--    o som ativado, e só conta o que tocou depois disso.
--
-- É aditiva: as funções antigas continuam respondendo, então dá para aplicar
-- antes de publicar o código novo sem derrubar o painel nem os embeds no ar.
-- =============================================================================


-- =============================================================================
-- 1. Acesso
-- =============================================================================

create table if not exists public.vsl_members (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.vsl_members enable row level security;
-- sem nenhuma policy de propósito: só as funções abaixo e a service_role leem
revoke all on public.vsl_members from anon, authenticated;

create or replace function public.vsl_is_member() returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.vsl_members m where m.user_id = auth.uid());
$$;

-- O dono é sempre o usuário MAIS ANTIGO do projeto, nunca "quem logou
-- primeiro": senão um estranho que se cadastrasse antes do seu login viraria
-- dono. Os demais precisam ser liberados com `npm run acesso -- email`.
create or replace function public.vsl_seed_owner() returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtext('vsl_seed_owner'));
  if not exists (select 1 from public.vsl_members) then
    insert into public.vsl_members (user_id)
    select u.id from auth.users u
     where coalesce(to_jsonb(u)->>'is_anonymous', 'false') <> 'true'
     order by u.created_at, u.id
     limit 1
    on conflict do nothing;
  end if;
end;
$$;

/* O painel chama no login: define o dono na primeira vez e diz se pode entrar. */
create or replace function public.vsl_access() returns boolean
language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null then return false; end if;
  perform public.vsl_seed_owner();
  return public.vsl_is_member();
end;
$$;

revoke all on function public.vsl_is_member()  from public, anon, authenticated;
revoke all on function public.vsl_seed_owner() from public, anon, authenticated;
revoke all on function public.vsl_access()     from public, anon, authenticated;
-- as policies rodam como o usuário logado, então ele precisa poder executá-la
grant execute on function public.vsl_is_member() to authenticated, service_role;
grant execute on function public.vsl_access()    to authenticated;
grant execute on function public.vsl_seed_owner() to service_role;

select public.vsl_seed_owner();

drop policy if exists videos_rw       on public.videos;
drop policy if exists sessions_read   on public.sessions;
drop policy if exists cta_events_read on public.cta_events;

-- o `(select …)` faz o Postgres avaliar a checagem uma vez por consulta, e não
-- uma vez por linha
create policy videos_rw on public.videos for all to authenticated
  using ((select public.vsl_is_member())) with check ((select public.vsl_is_member()));
create policy sessions_read on public.sessions for select to authenticated
  using ((select public.vsl_is_member()));
create policy cta_events_read on public.cta_events for select to authenticated
  using ((select public.vsl_is_member()));

grant select, insert, update, delete on public.videos to authenticated;
grant select on public.sessions, public.cta_events to authenticated;
grant all on public.videos, public.sessions, public.cta_events, public.vsl_members to service_role;

-- Imagens: a URL pública não depende de policy de leitura. O que a policy
-- antiga liberava era LISTAR todos os arquivos do bucket sem login.
drop policy if exists "vsl-media public read"          on storage.objects;
drop policy if exists "vsl-media authenticated insert" on storage.objects;
drop policy if exists "vsl-media authenticated update" on storage.objects;
drop policy if exists "vsl-media authenticated delete" on storage.objects;
drop policy if exists "vsl-media membros"              on storage.objects;
create policy "vsl-media membros" on storage.objects for all to authenticated
  using (bucket_id = 'vsl-media' and (select public.vsl_is_member()))
  with check (bucket_id = 'vsl-media' and (select public.vsl_is_member()));

-- As consultas antigas rodavam como dono do banco e ignoravam o RLS acima.
do $$
declare fn regprocedure;
begin
  for fn in
    select p.oid::regprocedure from pg_proc p
     where p.pronamespace = 'public'::regnamespace
       and p.proname in ('vsl_overview','vsl_retention','vsl_timeseries','vsl_hours',
                         'vsl_live','vsl_dimensions','vsl_variants')
  loop
    execute format('alter function %s security invoker', fn);
  end loop;
end $$;


-- =============================================================================
-- 2. Medição v2 — colunas
-- =============================================================================

alter table public.sessions
  -- 1 = sessões antigas (prévia muda misturada no tempo assistido)
  add column if not exists model_v         smallint not null default 1,
  add column if not exists preview_seconds int      not null default 0,
  -- qual vídeo estava no ar e quanto ele dura, informados pelo próprio player:
  -- trocar o vídeo no painel não distorce mais as sessões anteriores
  add column if not exists youtube_id      text     not null default '',
  add column if not exists duration_s      int      not null default 0,
  add column if not exists error           text     not null default '',
  add column if not exists page            text     not null default '';

-- id gerado no navegador: o mesmo clique reenviado nunca conta duas vezes
alter table public.cta_events add column if not exists event_id uuid;
create unique index if not exists cta_events_event_id_idx on public.cta_events (event_id);
create index if not exists cta_events_session_idx on public.cta_events (session_id);


-- =============================================================================
-- 3. Ingestão v2
-- =============================================================================

create or replace function public.vsl_ingest2(p jsonb) returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_session  uuid := (p->>'session_id')::uuid;
  v_video    text := p->>'video_id';
  v_youtube  text := coalesce(p->>'youtube_id', '');
  v_current  text;
  v_stored   int;
  v_duration int := coalesce((p->>'duration')::int, 0);
  v_cap      int;
  v_unmuted  boolean := coalesce((p->>'unmuted')::boolean, false);
  v_inserted int;
begin
  select youtube_id, duration_s into v_current, v_stored from public.videos where id = v_video;
  if not found then
    raise exception 'video % não existe', v_video using errcode = 'no_data_found';
  end if;

  if v_duration < 1 or v_duration > 86400 then v_duration := 0; end if;

  -- teto de sanidade (+2s de folga para o arredondamento do player)
  v_cap := case
    when v_duration > 0 then v_duration + 2
    when coalesce(v_stored, 0) > 0 and v_youtube in ('', v_current) then v_stored + 2
    else 86400
  end;

  insert into public.sessions as s (
    id, video_id, visitor_id, variant, country, region, device, os, browser,
    referrer, source, utm_source, utm_medium, utm_campaign, utm_content, utm_term,
    played, unmuted, completed, max_second, watched_seconds, preview_seconds,
    youtube_id, duration_s, error, page, model_v, is_test
  ) values (
    v_session, v_video,
    coalesce(p->>'visitor_id', ''), coalesce(p->>'variant', ''),
    coalesce(p->>'country', ''), coalesce(p->>'region', ''),
    coalesce(p->>'device', ''), coalesce(p->>'os', ''), coalesce(p->>'browser', ''),
    coalesce(p->>'referrer', ''), coalesce(p->>'source', ''),
    coalesce(p->>'utm_source', ''), coalesce(p->>'utm_medium', ''),
    coalesce(p->>'utm_campaign', ''), coalesce(p->>'utm_content', ''), coalesce(p->>'utm_term', ''),
    coalesce((p->>'played')::boolean, false), v_unmuted,
    v_unmuted and coalesce((p->>'completed')::boolean, false),
    case when v_unmuted then least(greatest(coalesce((p->>'max_second')::int, 0), 0), v_cap) else 0 end,
    case when v_unmuted then least(greatest(coalesce((p->>'watched_seconds')::int, 0), 0), v_cap) else 0 end,
    least(greatest(coalesce((p->>'preview_seconds')::int, 0), 0), v_cap),
    v_youtube, v_duration, coalesce(p->>'error', ''), coalesce(p->>'page', ''), 2,
    coalesce((p->>'is_test')::boolean, false)
  )
  on conflict (id) do update set
    played          = s.played    or excluded.played,
    unmuted         = s.unmuted   or excluded.unmuted,
    completed       = s.completed or excluded.completed,
    max_second      = greatest(s.max_second, excluded.max_second),
    watched_seconds = greatest(s.watched_seconds, excluded.watched_seconds),
    preview_seconds = greatest(s.preview_seconds, excluded.preview_seconds),
    duration_s      = greatest(s.duration_s, excluded.duration_s),
    youtube_id      = coalesce(nullif(s.youtube_id, ''), excluded.youtube_id),
    error           = coalesce(nullif(s.error, ''), excluded.error),
    is_test         = s.is_test or excluded.is_test,
    last_seen_at    = now()
  where s.video_id = excluded.video_id;

  -- id de sessão já usado em outro vídeo: não é nosso player
  if not found then return; end if;

  -- Os cliques viajam junto com a sessão. Antes iam numa requisição separada,
  -- que se chegasse primeiro era descartada por "sessão desconhecida".
  if jsonb_typeof(p->'clicks') = 'array' and jsonb_array_length(p->'clicks') > 0 then
    insert into public.cta_events (session_id, video_id, button_id, at_second, event_id)
    select v_session, v_video,
           coalesce(nullif(c->>'button', ''), 'principal'),
           least(greatest(coalesce((c->>'second')::int, 0), 0), v_cap),
           (c->>'id')::uuid
      from jsonb_array_elements(p->'clicks') c
    on conflict (event_id) do nothing;
    get diagnostics v_inserted = row_count;

    if v_inserted > 0 then
      update public.sessions s
         set cta_clicks = e.n, first_cta_second = e.first
        from (select count(*) as n, min(at_second) as first
                from public.cta_events where session_id = v_session) e
       where s.id = v_session;
    end if;
  end if;

  -- A duração do vídeo se corrige sozinha, mas só quando sessões diferentes
  -- concordam: um único envio forjado não muda a régua do painel.
  if v_duration > 0 and v_youtube <> '' and v_youtube = v_current and v_duration <> coalesce(v_stored, 0) then
    if coalesce(v_stored, 0) = 0 or 3 <= (
      select count(*) from (
        select s.duration_s from public.sessions s
         where s.video_id = v_video and s.youtube_id = v_youtube and s.duration_s > 0 and not s.is_test
         order by s.started_at desc limit 5
      ) recent where recent.duration_s = v_duration
    ) then
      update public.videos set duration_s = v_duration where id = v_video;
    end if;
  end if;
end;
$$;

revoke all on function public.vsl_ingest2(jsonb) from public, anon, authenticated;
grant execute on function public.vsl_ingest2(jsonb) to service_role;


-- =============================================================================
-- 4. Consultas v2
--
-- Regras que valem para todas:
--   play      = ativou o som (`unmuted`), nas sessões antigas e nas novas
--   visitante = visitor_id; sem ele (storage bloqueado), a própria sessão
--   retorno   = um único jsonb, porque a API do Supabase corta respostas em
--               1000 linhas sem avisar
-- =============================================================================

create or replace function public.vsl2_visitor(s public.sessions) returns text
language sql immutable
as $$ select coalesce(nullif(s.visitor_id, ''), s.id::text) $$;

create or replace function public.vsl2_dim(s public.sessions, p_dim text) returns text
language sql immutable
as $$
  select case p_dim
    when 'country'  then s.country
    when 'device'   then s.device
    when 'os'       then s.os
    when 'browser'  then s.browser
    when 'source'   then s.source
    when 'variant'  then s.variant
    when 'medium'   then s.utm_medium
    when 'campaign' then s.utm_campaign
    when 'content'  then s.utm_content
    when 'term'     then s.utm_term
    when 'youtube'  then s.youtube_id
  end
$$;

-- `p_f` é um objeto com os filtros ligados, ex.: {"device":"mobile"}.
create or replace function public.vsl2_sessions(
  p_video_id text, p_from timestamptz, p_to timestamptz, p_f jsonb
) returns setof public.sessions
language sql stable
as $$
  select s.* from public.sessions s
   where s.video_id = p_video_id
     and not s.is_test
     and (p_from is null or s.started_at >= p_from)
     and (p_to   is null or s.started_at <  p_to)
     and (p_f->>'country'  is null or s.country      = p_f->>'country')
     and (p_f->>'device'   is null or s.device       = p_f->>'device')
     and (p_f->>'os'       is null or s.os           = p_f->>'os')
     and (p_f->>'browser'  is null or s.browser      = p_f->>'browser')
     and (p_f->>'source'   is null or s.source       = p_f->>'source')
     and (p_f->>'variant'  is null or s.variant      = p_f->>'variant')
     and (p_f->>'medium'   is null or s.utm_medium   = p_f->>'medium')
     and (p_f->>'campaign' is null or s.utm_campaign = p_f->>'campaign')
     and (p_f->>'content'  is null or s.utm_content  = p_f->>'content')
     and (p_f->>'youtube'  is null or s.youtube_id   = p_f->>'youtube')
     and (p_f->>'clicked'  is null or (s.cta_clicks > 0) = (p_f->>'clicked')::boolean)
$$;

create or replace function public.vsl2_pitch(p_video_id text) returns int
language sql stable
as $$
  select case when config->>'pitchSecond' ~ '^[0-9]{1,6}(\.[0-9]+)?$'
              then floor((config->>'pitchSecond')::numeric)::int end
    from public.videos where id = p_video_id
$$;


create or replace function public.vsl2_overview(
  p_video_id text, p_from timestamptz default null, p_to timestamptz default null, p_f jsonb default '{}'
) returns jsonb
language sql stable
as $$
  with v as (
    select duration_s, public.vsl2_pitch(id) as pitch from public.videos where id = p_video_id
  ),
  f as (
    select public.vsl2_visitor(s) as who, s.*,
           coalesce(nullif(s.duration_s, 0), (select duration_s from v)) as len
      from public.vsl2_sessions(p_video_id, p_from, p_to, p_f) s
  )
  select jsonb_build_object(
    'views',            count(*),
    'visitors',         count(distinct who),
    'plays',            count(*) filter (where unmuted),
    'play_visitors',    count(distinct who) filter (where unmuted),
    'pitch_visitors',   count(distinct who) filter (where unmuted and max_second >= (select pitch from v)),
    'complete_visitors',count(distinct who) filter (where unmuted and completed),
    'clicks',           coalesce(sum(cta_clicks), 0),
    'click_visitors',   count(distinct who) filter (where unmuted and cta_clicks > 0),
    -- clicou sem nunca ter ativado o som: fica fora da taxa, mas não some
    'silent_clickers',  count(distinct who) filter (where not unmuted and cta_clicks > 0),
    'watched_seconds',  coalesce(sum(watched_seconds) filter (where unmuted), 0),
    'avg_watched',      coalesce(round(avg(watched_seconds) filter (where unmuted), 1), 0),
    'engagement',       coalesce(round(
                          100.0 * sum(least(watched_seconds, len)) filter (where unmuted and len > 0)
                          / nullif(sum(len) filter (where unmuted and len > 0), 0), 1), 0),
    'legacy_plays',     count(*) filter (where unmuted and model_v < 2),
    'duration_s',       (select duration_s from v),
    'pitch_second',     (select pitch from v)
  ) from f;
$$;


-- Curva de retenção: histograma de max_second + soma cumulativa invertida.
-- Cada ponto é exatamente "quantos plays chegaram ao segundo X".
create or replace function public.vsl2_retention(
  p_video_id text, p_from timestamptz default null, p_to timestamptz default null,
  p_f jsonb default '{}', p_buckets int default 240
) returns jsonb
language sql stable
as $$
  with s as materialized (
    select max_second, completed, duration_s
      from public.vsl2_sessions(p_video_id, p_from, p_to, p_f) where unmuted
  ),
  d as (
    select greatest(coalesce(
      case when p_f->>'youtube' is not null
           then (select mode() within group (order by duration_s) from s where duration_s > 0) end,
      (select nullif(duration_s, 0) from public.videos where id = p_video_id),
      (select max(max_second) from s), 1), 1) as dur
  ),
  k as (select dur, least(greatest(p_buckets, 1), dur) as nb from d),
  h as (
    -- quem terminou conta como a duração inteira, mesmo que o último tique do
    -- player tenha caído um segundo antes do fim
    select least(floor((case when completed then dur else least(max_second, dur) end)::numeric * nb / dur)::int, nb) as b,
           count(*) as c
      from s cross join k group by 1
  ),
  points as (
    select g.b, ceil(g.b::numeric * k.dur / k.nb)::int as second,
           sum(coalesce(h.c, 0)) over (order by g.b desc) as viewers
      from k cross join lateral generate_series(0, k.nb) as g(b)
      left join h on h.b = g.b
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'second', second, 'viewers', viewers,
           'pct', round(100.0 * viewers / nullif((select count(*) from s), 0), 2)
         ) order by b), '[]')
    from points where (select count(*) from s) > 0;
$$;


-- `bucket` sai como horário local já pronto ("2026-12-13T00:00"): o dia vira à
-- meia-noite do fuso pedido, não às 21h como acontecia com UTC. Períodos sem
-- visita aparecem zerados em vez de sumirem do gráfico.
create or replace function public.vsl2_timeseries(
  p_video_id text, p_from timestamptz default null, p_to timestamptz default null,
  p_f jsonb default '{}', p_grain text default 'day', p_tz text default 'America/Sao_Paulo'
) returns jsonb
language sql stable
as $$
  with g as (select case when p_grain in ('hour','day','week') then p_grain else 'day' end as grain),
  s as (
    select date_trunc((select grain from g), x.started_at at time zone p_tz) as bucket,
           public.vsl2_visitor(x) as who, x.unmuted, x.cta_clicks
      from public.vsl2_sessions(p_video_id, p_from, p_to, p_f) x
  ),
  a as (
    select bucket, count(distinct who) as visitors,
           count(distinct who) filter (where unmuted) as plays,
           count(distinct who) filter (where unmuted and cta_clicks > 0) as clicks
      from s group by 1
  ),
  r as (
    select coalesce(date_trunc((select grain from g), p_from at time zone p_tz), (select min(bucket) from a)) as lo,
           date_trunc((select grain from g),
             least(coalesce(p_to - interval '1 microsecond', now()), now()) at time zone p_tz) as hi
  ),
  t as (
    select generate_series(lo, hi, ('1 ' || (select grain from g))::interval) as bucket from r where lo is not null
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'bucket', to_char(t.bucket, 'YYYY-MM-DD"T"HH24:MI'),
           'visitors', coalesce(a.visitors, 0),
           'plays', coalesce(a.plays, 0),
           'clicks', coalesce(a.clicks, 0)
         ) order by t.bucket), '[]')
    from t left join a using (bucket);
$$;


create or replace function public.vsl2_hours(
  p_video_id text, p_from timestamptz default null, p_to timestamptz default null,
  p_f jsonb default '{}', p_tz text default 'America/Sao_Paulo'
) returns jsonb
language sql stable
as $$
  with a as (
    select extract(dow  from s.started_at at time zone p_tz)::int as dow,
           extract(hour from s.started_at at time zone p_tz)::int as hour,
           count(distinct public.vsl2_visitor(s)) as visitors,
           count(distinct public.vsl2_visitor(s)) filter (where s.unmuted) as plays,
           count(distinct public.vsl2_visitor(s)) filter (where s.unmuted and s.cta_clicks > 0) as clicks
      from public.vsl2_sessions(p_video_id, p_from, p_to, p_f) s
     group by 1, 2
  )
  select coalesce(jsonb_agg(to_jsonb(a) order by dow, hour), '[]') from a;
$$;


-- Opções dos filtros, por volume.
create or replace function public.vsl2_dimensions(
  p_video_id text, p_from timestamptz default null, p_to timestamptz default null
) returns jsonb
language sql stable
as $$
  with a as (
    select d.dim, public.vsl2_dim(s, d.dim) as value, count(distinct public.vsl2_visitor(s)) as visitors
      from public.vsl2_sessions(p_video_id, p_from, p_to, '{}') s
     cross join unnest(array['country','device','os','browser','source','variant',
                             'medium','campaign','content','youtube']) as d(dim)
     group by 1, 2
  ),
  ranked as (
    select a.*, row_number() over (partition by dim order by visitors desc, value) as pos
      from a where value <> ''
  )
  select coalesce(jsonb_agg(jsonb_build_object('dim', dim, 'value', value, 'visitors', visitors)
                            order by dim, pos), '[]')
    from ranked where pos <= 200;
$$;


-- Desempenho por campanha, criativo, origem, variante…
create or replace function public.vsl2_breakdown(
  p_video_id text, p_dim text, p_from timestamptz default null, p_to timestamptz default null, p_f jsonb default '{}'
) returns jsonb
language sql stable
as $$
  with a as (
    select coalesce(public.vsl2_dim(s, p_dim), '') as value,
           count(distinct public.vsl2_visitor(s)) as visitors,
           count(distinct public.vsl2_visitor(s)) filter (where s.unmuted) as plays,
           count(distinct public.vsl2_visitor(s)) filter (
             where s.unmuted and s.max_second >= public.vsl2_pitch(p_video_id)) as pitch,
           count(distinct public.vsl2_visitor(s)) filter (where s.unmuted and s.cta_clicks > 0) as clicks,
           coalesce(round(avg(s.watched_seconds) filter (where s.unmuted), 1), 0) as avg_watched
      from public.vsl2_sessions(p_video_id, p_from, p_to, p_f) s
     group by 1 order by 2 desc, 1 limit 200
  )
  select coalesce(jsonb_agg(to_jsonb(a) order by visitors desc, value), '[]') from a;
$$;


create or replace function public.vsl2_live(p_video_id text, p_window_s int default 45) returns jsonb
language sql stable
as $$
  with a as (
    select s.id, s.country, s.region, s.device, s.source, s.max_second, s.last_seen_at
      from public.sessions s
     where s.video_id = p_video_id and not s.is_test and s.unmuted and not s.completed
       and s.last_seen_at > now() - make_interval(secs => greatest(p_window_s, 10))
     order by s.last_seen_at desc limit 200
  )
  select coalesce(jsonb_agg(to_jsonb(a) order by last_seen_at desc), '[]') from a;
$$;


-- Quanto dá para confiar nos números do período.
create or replace function public.vsl2_health(
  p_video_id text, p_from timestamptz default null, p_to timestamptz default null
) returns jsonb
language sql stable
as $$
  with s as materialized (select * from public.vsl2_sessions(p_video_id, p_from, p_to, '{}'))
  select jsonb_build_object(
    'sessions',   (select count(*) from s),
    'measured',   (select count(*) from s where model_v >= 2),
    'legacy',     (select count(*) from s where model_v < 2),
    'no_storage', (select count(*) from s where visitor_id = ''),
    'not_started',(select count(*) from s where model_v >= 2 and not played and error = ''),
    'errors',     (select coalesce(jsonb_agg(jsonb_build_object('code', error, 'count', c) order by c desc), '[]')
                     from (select error, count(*) c from s where error <> '' group by 1) e),
    'pages',      (select coalesce(jsonb_agg(jsonb_build_object('page', page, 'sessions', c, 'last_seen', l) order by c desc), '[]')
                     from (select page, count(*) c, max(last_seen_at) l from s where page <> ''
                            group by 1 order by 2 desc limit 10) g),
    'last_event_at',     (select max(last_seen_at) from public.sessions where video_id = p_video_id and not is_test),
    'method_changed_at', (select min(started_at) from public.sessions
                           where video_id = p_video_id and not is_test and model_v >= 2)
  );
$$;


-- Resumo de todos os vídeos para a tela inicial, numa consulta só.
create or replace function public.vsl2_list_stats(p_from timestamptz) returns jsonb
language sql stable
as $$
  select coalesce(jsonb_object_agg(v.id, jsonb_build_object(
    'visitors', coalesce(a.visitors, 0), 'plays', coalesce(a.plays, 0), 'clicks', coalesce(a.clicks, 0),
    'last_event_at', l.last_seen_at)), '{}')
  from public.videos v
  left join lateral (
    select count(distinct public.vsl2_visitor(s)) as visitors,
           count(distinct public.vsl2_visitor(s)) filter (where s.unmuted) as plays,
           count(distinct public.vsl2_visitor(s)) filter (where s.unmuted and s.cta_clicks > 0) as clicks
      from public.sessions s where s.video_id = v.id and not s.is_test and s.started_at >= p_from
  ) a on true
  left join lateral (
    select s.last_seen_at from public.sessions s
     where s.video_id = v.id and not s.is_test order by s.last_seen_at desc limit 1
  ) l on true
  where v.archived_at is null;
$$;


do $$
declare fn regprocedure;
begin
  for fn in select p.oid::regprocedure from pg_proc p
             where p.pronamespace = 'public'::regnamespace and p.proname like 'vsl2\_%'
  loop
    execute format('revoke all on function %s from public, anon', fn);
    execute format('grant execute on function %s to authenticated, service_role', fn);
  end loop;
end $$;

-- faz a API do Supabase enxergar as funções novas na hora
notify pgrst, 'reload schema';
