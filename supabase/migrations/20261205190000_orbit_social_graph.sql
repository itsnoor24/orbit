-- Orbit social graph.
-- Spawn slots are `archetype-N` (N from 1) in the same order as buildClusters().
-- CLUSTER_SLOT_CAPACITY in src/experience/spawnSlots.ts must stay in sync with 36 below.
-- Anonymous users are normal auth users. Linking an email or OAuth identity later
-- keeps this id, so profiles, attendance, and connections survive the upgrade.

create type public.event_status as enum ('scheduled', 'live', 'ended');
create type public.connection_status as enum ('pending', 'confirmed', 'declined');

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null,
  occupation text not null,
  bio text,
  linkedin_url text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_full_name_check check (char_length(btrim(full_name)) between 1 and 80),
  constraint profiles_occupation_check check (char_length(btrim(occupation)) between 1 and 100),
  constraint profiles_bio_check check (bio is null or char_length(bio) <= 320),
  constraint profiles_linkedin_check check (
    linkedin_url ~* '^https?://([a-z0-9-]+\.)*linkedin\.com/[^[:space:]]+$'
    and char_length(linkedin_url) <= 300
  )
);

create table public.events (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status public.event_status not null default 'scheduled',
  constraint events_slug_check check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  constraint events_name_check check (char_length(btrim(name)) between 1 and 120),
  constraint events_time_check check (ends_at > starts_at)
);

create table public.event_attendees (
  event_id uuid not null references public.events (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  archetype text not null,
  offering text[] not null default '{}',
  seeking text[] not null default '{}',
  cluster_id text not null,
  spawn_slot_id text not null,
  joined_at timestamptz not null default now(),
  primary key (event_id, user_id),
  constraint event_attendees_archetype_check check (
    archetype in ('builder', 'artist', 'explorer', 'connector')
  ),
  constraint event_attendees_slot_check check (
    cluster_id = archetype
    and spawn_slot_id ~ ('^' || archetype || '-[1-9][0-9]*$')
    and substring(spawn_slot_id from char_length(archetype) + 2)::integer between 1 and 36
  ),
  constraint event_attendees_spawn_unique unique (event_id, spawn_slot_id)
);

create table public.connections (
  id uuid primary key default gen_random_uuid(),
  user_low uuid not null references public.profiles (id) on delete cascade,
  user_high uuid not null references public.profiles (id) on delete cascade,
  initiated_by uuid not null references public.profiles (id) on delete cascade,
  event_id uuid not null references public.events (id) on delete cascade,
  status public.connection_status not null default 'pending',
  requested_at timestamptz not null default now(),
  confirmed_at timestamptz,
  constraint connections_ordered_check check (user_low < user_high),
  constraint connections_initiator_check check (initiated_by in (user_low, user_high)),
  constraint connections_confirmed_time_check check (
    (status = 'confirmed' and confirmed_at is not null)
    or (status <> 'confirmed' and confirmed_at is null)
  ),
  constraint connections_pair_unique unique (user_low, user_high)
);

create table public.meetings (
  connection_id uuid not null references public.connections (id) on delete cascade,
  event_id uuid not null references public.events (id) on delete cascade,
  met_at timestamptz not null default now(),
  primary key (connection_id, event_id)
);

create index event_attendees_user_id_idx on public.event_attendees (user_id);
create index connections_user_high_idx on public.connections (user_high);
create index connections_event_id_idx on public.connections (event_id);
create index connections_pending_idx on public.connections (initiated_by) where status = 'pending';
create index meetings_event_id_idx on public.meetings (event_id);

create or replace function public.taxonomy_ids()
returns text[]
language sql
immutable
set search_path = public
as $$
  select array[
    'software-development', 'ai-machine-learning', 'data-science', 'cloud-devops', 'cybersecurity', 'hardware-robotics',
    'ui-ux-design', 'graphic-design', 'product-design', 'branding', 'content-creation', 'photography-videography',
    'product-management', 'business-strategy', 'marketing-growth', 'sales-development', 'operations', 'finance', 'legal', 'consulting',
    'investment-funding', 'startup-investment-opportunities', 'entrepreneurial-experience', 'co-founding', 'project-collaboration', 'business-partnerships', 'products-services',
    'job-opportunities', 'professional-talent', 'mentorship', 'mentees', 'professional-introductions', 'freelance-services', 'freelance-opportunities',
    'scientific-research', 'healthcare', 'education', 'sustainability', 'social-impact'
  ]::text[]
$$;

create or replace function public.normalize_topics(ids text[])
returns text[]
language sql
immutable
set search_path = public
as $$
  select coalesce((
    select array_agg(topic.id order by topic.ord)
    from (
      select id, min(ord) as ord
      from unnest(coalesce(ids, '{}'::text[])) with ordinality as topic(id, ord)
      group by id
    ) topic
  ), '{}'::text[])
$$;

create or replace function public.profiles_stamp()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    new.created_at := now();
    new.updated_at := now();
    return new;
  end if;
  new.id := old.id;
  new.created_at := old.created_at;
  new.updated_at := now();
  return new;
end;
$$;

create trigger profiles_stamp
before insert or update on public.profiles
for each row execute function public.profiles_stamp();

create or replace function public.event_attendees_guard()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    if auth.uid() is null or new.user_id is distinct from auth.uid() then
      raise exception 'you can only join as yourself';
    end if;
    return new;
  end if;

  if new.user_id is distinct from old.user_id
     or new.event_id is distinct from old.event_id
     or new.archetype is distinct from old.archetype
     or new.cluster_id is distinct from old.cluster_id
     or new.spawn_slot_id is distinct from old.spawn_slot_id
     or new.joined_at is distinct from old.joined_at then
    raise exception 'cluster and spawn assignments cannot be changed';
  end if;

  if auth.uid() is null or auth.uid() is distinct from old.user_id then
    raise exception 'you can only update your own attendance';
  end if;

  return new;
end;
$$;

create trigger event_attendees_guard
before insert or update on public.event_attendees
for each row execute function public.event_attendees_guard();

create or replace function public.connections_guard()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    if auth.uid() is null
       or new.initiated_by is distinct from auth.uid()
       or auth.uid() not in (new.user_low, new.user_high) then
      raise exception 'you can only start a connection as yourself';
    end if;
    if new.status is distinct from 'pending' or new.confirmed_at is not null then
      raise exception 'new connections start as pending';
    end if;
    return new;
  end if;

  if new.id is distinct from old.id
     or new.user_low is distinct from old.user_low
     or new.user_high is distinct from old.user_high then
    raise exception 'connection participants are fixed';
  end if;

  if old.status = 'confirmed' and new.status is distinct from 'confirmed' then
    raise exception 'confirmed connections stay in the graph';
  end if;

  if old.status = 'pending' and new.status in ('confirmed', 'declined') then
    if auth.uid() is null
       or auth.uid() = old.initiated_by
       or auth.uid() not in (old.user_low, old.user_high) then
      raise exception 'only the recipient can respond';
    end if;
  end if;

  if old.status = 'declined' and new.status = 'pending' then
    if auth.uid() is null
       or auth.uid() not in (old.user_low, old.user_high)
       or new.initiated_by is distinct from auth.uid() then
      raise exception 'only a participant can reopen a request';
    end if;
  end if;

  if new.status = 'confirmed' and new.confirmed_at is null then
    raise exception 'confirmed connections need a time';
  end if;

  return new;
end;
$$;

create trigger connections_guard
before insert or update on public.connections
for each row execute function public.connections_guard();

create or replace function public.meetings_guard()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_low uuid;
  v_high uuid;
  v_status public.connection_status;
begin
  select user_low, user_high, status
  into v_low, v_high, v_status
  from public.connections
  where id = new.connection_id;

  if v_status is distinct from 'confirmed' then
    raise exception 'meetings require a confirmed connection';
  end if;

  if (
    select count(distinct user_id)
    from public.event_attendees
    where event_id = new.event_id
      and user_id in (v_low, v_high)
  ) < 2 then
    raise exception 'both people must be at the event';
  end if;

  if tg_op = 'UPDATE' and (
    new.connection_id is distinct from old.connection_id
    or new.event_id is distinct from old.event_id
  ) then
    raise exception 'meeting identity is fixed';
  end if;

  return new;
end;
$$;

create trigger meetings_guard
before insert or update on public.meetings
for each row execute function public.meetings_guard();

create or replace function public.attends_event(target uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.event_attendees
    where event_id = target
      and user_id = auth.uid()
  )
$$;

create or replace function public.shares_context(peer uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select auth.uid() is not null and peer is not null and peer <> auth.uid() and (
    exists (
      select 1
      from public.connections
      where status = 'confirmed'
        and auth.uid() in (user_low, user_high)
        and peer in (user_low, user_high)
    )
    or exists (
      select 1
      from public.event_attendees mine
      join public.event_attendees theirs
        on theirs.event_id = mine.event_id
       and theirs.user_id = peer
      where mine.user_id = auth.uid()
    )
  )
$$;

create or replace function public.join_event(
  p_slug text,
  p_archetype text,
  p_offering text[],
  p_seeking text[]
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_event public.events%rowtype;
  v_existing public.event_attendees%rowtype;
  v_slot_number integer;
  v_offering text[] := public.normalize_topics(p_offering);
  v_seeking text[] := public.normalize_topics(p_seeking);
begin
  if v_uid is null then
    raise exception 'not authenticated';
  end if;
  if p_archetype not in ('builder', 'artist', 'explorer', 'connector') then
    raise exception 'invalid archetype';
  end if;
  if cardinality(v_offering) > 40 or cardinality(v_seeking) > 40
     or exists (select 1 from unnest(v_offering) topic where topic <> all (public.taxonomy_ids()))
     or exists (select 1 from unnest(v_seeking) topic where topic <> all (public.taxonomy_ids())) then
    raise exception 'invalid topics';
  end if;

  select * into v_event from public.events where slug = p_slug;
  if not found then
    raise exception 'event not found';
  end if;
  if v_event.status <> 'live' or v_event.starts_at > now() or v_event.ends_at <= now() then
    raise exception 'event is not open';
  end if;
  if not exists (
    select 1 from public.profiles
    where id = v_uid
      and char_length(btrim(full_name)) > 0
      and char_length(btrim(occupation)) > 0
      and char_length(btrim(linkedin_url)) > 0
  ) then
    raise exception 'complete your profile before entering';
  end if;

  perform pg_advisory_xact_lock(hashtext('orbit-spawn'), hashtext(v_event.id::text || ':' || p_archetype));

  select * into v_existing
  from public.event_attendees
  where event_id = v_event.id and user_id = v_uid
  for update;

  if found then
    if v_existing.archetype <> p_archetype then
      raise exception 'character for this event is already chosen';
    end if;
    update public.event_attendees
    set offering = v_offering, seeking = v_seeking
    where event_id = v_event.id and user_id = v_uid
    returning * into v_existing;
    return to_jsonb(v_existing);
  end if;

  select slot_number into v_slot_number
  from generate_series(1, 36) as slot_number
  where not exists (
    select 1 from public.event_attendees existing
    where existing.event_id = v_event.id
      and existing.spawn_slot_id = p_archetype || '-' || slot_number::text
  )
  order by slot_number
  limit 1;

  if v_slot_number is null then
    raise exception 'this gathering is full';
  end if;

  begin
    insert into public.event_attendees (
      event_id, user_id, archetype, offering, seeking, cluster_id, spawn_slot_id
    ) values (
      v_event.id, v_uid, p_archetype, v_offering, v_seeking, p_archetype,
      p_archetype || '-' || v_slot_number::text
    )
    returning * into v_existing;
  exception
    when unique_violation then
      select * into v_existing
      from public.event_attendees
      where event_id = v_event.id and user_id = v_uid;
      if not found then
        raise exception 'this gathering is full';
      end if;
  end;

  return to_jsonb(v_existing);
end;
$$;

create or replace function public.meet_person(p_peer uuid, p_event uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_low uuid;
  v_high uuid;
  v_connection public.connections%rowtype;
  v_meeting public.meetings%rowtype;
begin
  if v_uid is null then
    raise exception 'not authenticated';
  end if;
  if p_peer is null or p_peer = v_uid then
    raise exception 'you cannot connect with yourself';
  end if;
  if not exists (
    select 1 from public.event_attendees where event_id = p_event and user_id = v_uid
  ) or not exists (
    select 1 from public.event_attendees where event_id = p_event and user_id = p_peer
  ) then
    raise exception 'you can only meet people at this event';
  end if;

  v_low := least(v_uid, p_peer);
  v_high := greatest(v_uid, p_peer);
  perform pg_advisory_xact_lock(hashtext('orbit-pair'), hashtext(v_low::text || ':' || v_high::text));

  select * into v_connection
  from public.connections
  where user_low = v_low and user_high = v_high
  for update;

  if not found then
    insert into public.connections (user_low, user_high, initiated_by, event_id, status, requested_at)
    values (v_low, v_high, v_uid, p_event, 'pending', now())
    returning * into v_connection;
    return jsonb_build_object('connection', to_jsonb(v_connection), 'meeting', null);
  end if;

  if v_connection.status = 'declined' then
    update public.connections
    set status = 'pending', initiated_by = v_uid, event_id = p_event, requested_at = now(), confirmed_at = null
    where id = v_connection.id
    returning * into v_connection;
    return jsonb_build_object('connection', to_jsonb(v_connection), 'meeting', null);
  end if;

  if v_connection.status = 'pending' then
    return jsonb_build_object('connection', to_jsonb(v_connection), 'meeting', null);
  end if;

  insert into public.meetings (connection_id, event_id, met_at)
  values (v_connection.id, p_event, now())
  on conflict (connection_id, event_id) do update set met_at = public.meetings.met_at
  returning * into v_meeting;

  return jsonb_build_object('connection', to_jsonb(v_connection), 'meeting', to_jsonb(v_meeting));
end;
$$;

create or replace function public.respond_to_connection(p_connection uuid, p_decision text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_connection public.connections%rowtype;
  v_meeting public.meetings%rowtype;
begin
  if v_uid is null then
    raise exception 'not authenticated';
  end if;
  if p_decision not in ('confirmed', 'declined') then
    raise exception 'invalid decision';
  end if;

  select * into v_connection from public.connections where id = p_connection for update;
  if not found or v_uid not in (v_connection.user_low, v_connection.user_high) then
    raise exception 'connection not found';
  end if;
  if v_uid = v_connection.initiated_by then
    raise exception 'only the recipient can respond';
  end if;
  if v_connection.status <> 'pending' then
    raise exception 'this request is no longer pending';
  end if;

  if p_decision = 'declined' then
    update public.connections
    set status = 'declined', confirmed_at = null
    where id = v_connection.id
    returning * into v_connection;
    return jsonb_build_object('connection', to_jsonb(v_connection), 'meeting', null);
  end if;

  update public.connections
  set status = 'confirmed', confirmed_at = now()
  where id = v_connection.id
  returning * into v_connection;

  insert into public.meetings (connection_id, event_id, met_at)
  values (v_connection.id, v_connection.event_id, now())
  on conflict (connection_id, event_id) do update set met_at = public.meetings.met_at
  returning * into v_meeting;

  return jsonb_build_object('connection', to_jsonb(v_connection), 'meeting', to_jsonb(v_meeting));
end;
$$;

create or replace function public.social_neighborhood(max_degree integer default 1)
returns table (user_id uuid, degree integer)
language sql
stable
security definer
set search_path = public
as $$
  with recursive walk as (
    select
      case when c.user_low = auth.uid() then c.user_high else c.user_low end as user_id,
      1 as degree,
      array[auth.uid(), case when c.user_low = auth.uid() then c.user_high else c.user_low end] as path
    from public.connections c
    where auth.uid() is not null
      and c.status = 'confirmed'
      and auth.uid() in (c.user_low, c.user_high)
    union all
    select
      case when c.user_low = walk.user_id then c.user_high else c.user_low end,
      walk.degree + 1,
      walk.path || case when c.user_low = walk.user_id then c.user_high else c.user_low end
    from walk
    join public.connections c
      on c.status = 'confirmed'
     and walk.user_id in (c.user_low, c.user_high)
    where walk.degree < least(greatest(coalesce(max_degree, 1), 1), 3)
      and not (
        case when c.user_low = walk.user_id then c.user_high else c.user_low end = any (walk.path)
      )
  )
  select nearest.user_id, nearest.degree
  from (
    select distinct on (walk.user_id) walk.user_id, walk.degree
    from walk
    order by walk.user_id, walk.degree
  ) nearest
  order by nearest.degree, nearest.user_id
  limit 500
$$;

create or replace function public.mutual_connections(peer uuid)
returns table (user_id uuid)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;
  if peer is null or peer = auth.uid() or not public.shares_context(peer) then
    raise exception 'not allowed';
  end if;

  return query
  with mine as (
    select case when user_low = auth.uid() then user_high else user_low end as user_id
    from public.connections
    where status = 'confirmed' and auth.uid() in (user_low, user_high)
  ),
  theirs as (
    select case when user_low = peer then user_high else user_low end as user_id
    from public.connections
    where status = 'confirmed' and peer in (user_low, user_high)
  )
  select mine.user_id
  from mine
  join theirs using (user_id);
end;
$$;

create or replace function public.meeting_history()
returns table (
  connection_id uuid,
  peer_id uuid,
  event_id uuid,
  event_slug text,
  event_name text,
  met_at timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  select
    meetings.connection_id,
    case when connections.user_low = auth.uid() then connections.user_high else connections.user_low end,
    meetings.event_id,
    events.slug,
    events.name,
    meetings.met_at
  from public.meetings
  join public.connections on connections.id = meetings.connection_id
  join public.events on events.id = meetings.event_id
  where auth.uid() is not null
    and connections.status = 'confirmed'
    and auth.uid() in (connections.user_low, connections.user_high)
  order by meetings.met_at desc
$$;

create or replace function public.previous_encounters(peer uuid)
returns table (
  connection_id uuid,
  event_id uuid,
  event_slug text,
  event_name text,
  met_at timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  select
    meetings.connection_id,
    meetings.event_id,
    events.slug,
    events.name,
    meetings.met_at
  from public.meetings
  join public.connections on connections.id = meetings.connection_id
  join public.events on events.id = meetings.event_id
  where auth.uid() is not null
    and peer is not null
    and peer <> auth.uid()
    and connections.status = 'confirmed'
    and auth.uid() in (connections.user_low, connections.user_high)
    and peer in (connections.user_low, connections.user_high)
  order by meetings.met_at desc
$$;

alter table public.profiles enable row level security;
alter table public.events enable row level security;
alter table public.event_attendees enable row level security;
alter table public.connections enable row level security;
alter table public.meetings enable row level security;

alter table public.profiles force row level security;
alter table public.events force row level security;
alter table public.event_attendees force row level security;
alter table public.connections force row level security;
alter table public.meetings force row level security;

create policy profiles_select on public.profiles
for select to authenticated
using (
  id = (select auth.uid())
  or exists (
    select 1
    from public.event_attendees mine
    join public.event_attendees theirs
      on theirs.event_id = mine.event_id
     and theirs.user_id = profiles.id
    where mine.user_id = (select auth.uid())
  )
);

create policy profiles_insert on public.profiles
for insert to authenticated
with check (id = (select auth.uid()));

create policy profiles_update on public.profiles
for update to authenticated
using (id = (select auth.uid()))
with check (id = (select auth.uid()));

create policy events_select on public.events
for select to anon, authenticated
using (status = 'live');

create policy event_attendees_select on public.event_attendees
for select to authenticated
using (public.attends_event(event_id));

create policy connections_select on public.connections
for select to authenticated
using ((select auth.uid()) in (user_low, user_high));

create policy meetings_select on public.meetings
for select to authenticated
using (
  exists (
    select 1
    from public.connections
    where connections.id = meetings.connection_id
      and (select auth.uid()) in (connections.user_low, connections.user_high)
  )
);

revoke all on table public.profiles from public, anon, authenticated;
revoke all on table public.events from public, anon, authenticated;
revoke all on table public.event_attendees from public, anon, authenticated;
revoke all on table public.connections from public, anon, authenticated;
revoke all on table public.meetings from public, anon, authenticated;

grant select, insert, update on table public.profiles to authenticated;
grant select on table public.events to anon, authenticated;
grant select on table public.event_attendees to authenticated;
grant select on table public.connections to authenticated;
grant select on table public.meetings to authenticated;

revoke all on function public.taxonomy_ids() from public, anon, authenticated;
revoke all on function public.normalize_topics(text[]) from public, anon, authenticated;
revoke all on function public.profiles_stamp() from public, anon, authenticated;
revoke all on function public.event_attendees_guard() from public, anon, authenticated;
revoke all on function public.connections_guard() from public, anon, authenticated;
revoke all on function public.meetings_guard() from public, anon, authenticated;
revoke all on function public.shares_context(uuid) from public, anon, authenticated;
revoke all on function public.attends_event(uuid) from public, anon, authenticated;
revoke all on function public.join_event(text, text, text[], text[]) from public, anon, authenticated;
revoke all on function public.meet_person(uuid, uuid) from public, anon, authenticated;
revoke all on function public.respond_to_connection(uuid, text) from public, anon, authenticated;
revoke all on function public.social_neighborhood(integer) from public, anon, authenticated;
revoke all on function public.mutual_connections(uuid) from public, anon, authenticated;
revoke all on function public.meeting_history() from public, anon, authenticated;
revoke all on function public.previous_encounters(uuid) from public, anon, authenticated;

grant execute on function public.profiles_stamp() to authenticated;
grant execute on function public.attends_event(uuid) to authenticated;
grant execute on function public.join_event(text, text, text[], text[]) to authenticated;
grant execute on function public.meet_person(uuid, uuid) to authenticated;
grant execute on function public.respond_to_connection(uuid, text) to authenticated;
grant execute on function public.social_neighborhood(integer) to authenticated;
grant execute on function public.mutual_connections(uuid) to authenticated;
grant execute on function public.meeting_history() to authenticated;
grant execute on function public.previous_encounters(uuid) to authenticated;

alter table public.event_attendees replica identity full;
alter table public.connections replica identity full;
alter table public.meetings replica identity full;

alter publication supabase_realtime add table public.event_attendees;
alter publication supabase_realtime add table public.connections;
alter publication supabase_realtime add table public.meetings;

insert into public.events (slug, name, starts_at, ends_at, status)
values
  ('hackai-2026', 'HackAI 2026', timestamptz '2026-12-01 00:00:00+00', timestamptz '2026-12-31 23:59:59+00', 'live'),
  ('orbit-isolation', 'Orbit Isolation Test', timestamptz '2026-12-01 00:00:00+00', timestamptz '2026-12-31 23:59:59+00', 'live');

notify pgrst, 'reload schema';
