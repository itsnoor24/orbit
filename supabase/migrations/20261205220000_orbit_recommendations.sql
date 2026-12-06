-- Personalized recommendations and warm introductions.
-- Triggers only enqueue a job. Generation runs later in process_recommendation_jobs
-- so joining an event and entering the garden are not blocked.
-- Matching uses canonical taxonomy ids, confirmed connections, and stored attendance.
-- An accepted introduction does not create a social-graph connection.

create type public.recommendation_kind as enum (
  'direct', 'reciprocal', 'warm_introduction', 'mutual_connection'
);

create type public.introduction_status as enum (
  'pending_intermediary', 'pending_target', 'accepted', 'declined'
);

create table public.recommendations (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  recipient_id uuid not null references public.profiles (id) on delete cascade,
  kind public.recommendation_kind not null,
  subject_id uuid not null references public.profiles (id) on delete cascade,
  subject_name text not null,
  subject_archetype text not null,
  counterpart_id uuid references public.profiles (id) on delete cascade,
  counterpart_name text,
  offering_topic text,
  seeking_topic text,
  score smallint not null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint recommendations_people_check check (
    subject_id <> recipient_id
    and (counterpart_id is null or (counterpart_id <> recipient_id and counterpart_id <> subject_id))
  ),
  constraint recommendations_archetype_check check (
    subject_archetype in ('builder', 'artist', 'explorer', 'connector')
  ),
  constraint recommendations_name_check check (
    char_length(btrim(subject_name)) between 1 and 80
    and (counterpart_name is null or char_length(btrim(counterpart_name)) between 1 and 80)
  ),
  constraint recommendations_score_check check (score > 0),
  constraint recommendations_shape_check check (
    (kind = 'reciprocal' and counterpart_id is null and offering_topic is not null and seeking_topic is not null)
    or (kind = 'direct' and counterpart_id is null and num_nonnulls(offering_topic, seeking_topic) = 1)
    or (
      kind = 'warm_introduction'
      and counterpart_id is not null
      and counterpart_name is not null
      and (offering_topic is not null or seeking_topic is not null)
    )
    or (
      kind = 'mutual_connection'
      and counterpart_id is not null
      and counterpart_name is not null
      and offering_topic is null
      and seeking_topic is null
    )
  )
);

create unique index recommendations_topic_match_key
  on public.recommendations (event_id, recipient_id, subject_id)
  where kind in ('direct', 'reciprocal');

create unique index recommendations_warm_key
  on public.recommendations (event_id, recipient_id, counterpart_id)
  where kind = 'warm_introduction';

create unique index recommendations_mutual_key
  on public.recommendations (event_id, recipient_id, subject_id)
  where kind = 'mutual_connection';

create index recommendations_recipient_idx
  on public.recommendations (recipient_id, event_id, created_at desc);

create table public.introduction_requests (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  recommendation_id uuid references public.recommendations (id) on delete set null,
  requester_id uuid not null references public.profiles (id) on delete cascade,
  intermediary_id uuid not null references public.profiles (id) on delete cascade,
  target_id uuid not null references public.profiles (id) on delete cascade,
  reason text not null,
  offering_topic text,
  seeking_topic text,
  status public.introduction_status not null default 'pending_intermediary',
  decided_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint introduction_requests_people_check check (
    requester_id <> intermediary_id
    and requester_id <> target_id
    and intermediary_id <> target_id
  ),
  constraint introduction_requests_reason_check check (char_length(btrim(reason)) between 1 and 400),
  constraint introduction_requests_once unique (requester_id, intermediary_id, target_id)
);

create index introduction_requests_intermediary_idx on public.introduction_requests (intermediary_id, status);
create index introduction_requests_target_idx on public.introduction_requests (target_id, status);
create index introduction_requests_accepted_idx
  on public.introduction_requests (requester_id, target_id)
  where status = 'accepted';

create table public.orbit_messages (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references public.profiles (id) on delete cascade,
  event_id uuid references public.events (id) on delete cascade,
  kind text not null,
  recommendation_id uuid references public.recommendations (id) on delete cascade,
  introduction_id uuid references public.introduction_requests (id) on delete cascade,
  subject_id uuid references public.profiles (id) on delete set null,
  body text not null,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  constraint orbit_messages_kind_check check (
    kind in (
      'recommendation',
      'introduction_ask',
      'introduction_forward',
      'introduction_accepted',
      'introduction_declined'
    )
  ),
  constraint orbit_messages_body_check check (char_length(body) between 1 and 600),
  constraint orbit_messages_link_check check (
    (kind = 'recommendation' and recommendation_id is not null)
    or (kind <> 'recommendation' and introduction_id is not null)
  )
);

create unique index orbit_messages_recommendation_once
  on public.orbit_messages (recommendation_id)
  where kind = 'recommendation';

create unique index orbit_messages_introduction_once
  on public.orbit_messages (introduction_id, recipient_id, kind)
  where introduction_id is not null;

create index orbit_messages_recipient_idx
  on public.orbit_messages (recipient_id, created_at desc);

create index orbit_messages_unread_idx
  on public.orbit_messages (recipient_id)
  where read_at is null;

create table public.recommendation_jobs (
  event_id uuid primary key references public.events (id) on delete cascade,
  requested_at timestamptz not null default now()
);

create or replace function public.taxonomy_catalog()
returns table (id text, rank integer, offering text, seeking text)
language sql
immutable
set search_path = public
as $$
  select * from (values
    ('software-development', 1, 'Software development', 'Software developers'),
    ('ai-machine-learning', 2, 'AI & machine learning', 'AI & ML specialists'),
    ('data-science', 3, 'Data science', 'Data specialists'),
    ('cloud-devops', 4, 'Cloud & DevOps', 'Cloud & DevOps specialists'),
    ('cybersecurity', 5, 'Cybersecurity', 'Cybersecurity specialists'),
    ('hardware-robotics', 6, 'Hardware & robotics', 'Hardware & robotics engineers'),
    ('scientific-research', 7, 'Research', 'Researchers'),
    ('ui-ux-design', 8, 'UI/UX design', 'UI/UX designers'),
    ('graphic-design', 9, 'Graphic design', 'Graphic designers'),
    ('product-design', 10, 'Product design', 'Product designers'),
    ('content-creation', 11, 'Content creation', 'Content creators'),
    ('photography-videography', 12, 'Photography & videography', 'Photographers & videographers'),
    ('product-management', 13, 'Product management', 'Product managers'),
    ('marketing-growth', 14, 'Marketing & growth', 'Marketing specialists'),
    ('sales-development', 15, 'Sales & business development', 'Sales specialists'),
    ('finance', 16, 'Finance', 'Financial specialists'),
    ('legal', 17, 'Legal', 'Legal professionals'),
    ('investment-funding', 18, 'Investment & funding', 'Investors & funding'),
    ('startup-investment-opportunities', 19, 'Startup investment opportunities', 'Startups to invest in'),
    ('entrepreneurial-experience', 20, 'Entrepreneurial experience', 'Experienced entrepreneurs'),
    ('co-founding-collaboration', 21, 'Co-founding & collaboration', 'Co-founders & collaborators'),
    ('job-opportunities', 22, 'Job opportunities', 'Job opportunities'),
    ('professional-talent', 23, 'Professional talent', 'Talent to hire'),
    ('mentorship', 24, 'Mentorship', 'A mentor'),
    ('freelance-services', 25, 'Freelance services', 'Freelancers'),
    ('freelance-opportunities', 26, 'Freelance opportunities', 'Freelance work')
  ) as catalog(id, rank, offering, seeking)
$$;

create or replace function public.topic_offering_label(p_id text)
returns text
language sql
immutable
set search_path = public
as $$
  select offering from public.taxonomy_catalog() where id = p_id
$$;

create or replace function public.topic_seeking_label(p_id text)
returns text
language sql
immutable
set search_path = public
as $$
  select seeking from public.taxonomy_catalog() where id = p_id
$$;

create or replace function public.topic_rank(p_id text)
returns integer
language sql
immutable
set search_path = public
as $$
  select rank from public.taxonomy_catalog() where id = p_id
$$;

create or replace function public.canonical_topics(p_ids text[])
returns text[]
language sql
immutable
set search_path = public
as $$
  select coalesce((
    select array_agg(catalog.id order by catalog.rank)
    from (
      select distinct case
        when input.id in ('co-founding', 'project-collaboration') then 'co-founding-collaboration'
        else input.id
      end as id
      from unnest(coalesce(p_ids, '{}'::text[])) as input(id)
      where input.id is distinct from 'mentees'
    ) mapped
    join public.taxonomy_catalog() catalog on catalog.id = mapped.id
  ), '{}'::text[])
$$;

create or replace function public.first_shared_topic(p_left text[], p_right text[])
returns text
language sql
immutable
set search_path = public
as $$
  select shared.id
  from unnest(coalesce(p_left, '{}'::text[])) as shared(id)
  where shared.id = any (coalesce(p_right, '{}'::text[]))
  order by public.topic_rank(shared.id)
  limit 1
$$;

create or replace function public.character_name(p_archetype text)
returns text
language sql
immutable
set search_path = public
as $$
  select case p_archetype
    when 'builder' then 'The Builder'
    when 'artist' then 'The Artist'
    when 'explorer' then 'The Explorer'
    when 'connector' then 'The Connector'
    else null
  end
$$;

create or replace function public.character_phrase(p_archetype text)
returns text
language sql
immutable
set search_path = public
as $$
  select case p_archetype
    when 'builder' then 'the Builder'
    when 'artist' then 'the Artist'
    when 'explorer' then 'the Explorer'
    when 'connector' then 'the Connector'
    else null
  end
$$;

create or replace function public.recommendation_body(
  p_kind public.recommendation_kind,
  p_subject_name text,
  p_subject_archetype text,
  p_counterpart_name text,
  p_offering_topic text,
  p_seeking_topic text
)
returns text
language plpgsql
immutable
set search_path = public
as $$
declare
  v_character text := public.character_phrase(p_subject_archetype);
  v_offer text := public.topic_offering_label(p_offering_topic);
  v_seek text := public.topic_seeking_label(p_seeking_topic);
begin
  if v_character is null or btrim(coalesce(p_subject_name, '')) = '' then
    return null;
  end if;

  if p_kind = 'reciprocal' then
    if v_offer is null or v_seek is null then
      return null;
    end if;
    return format(
      'You should meet %s! They''re %s, offering %s and looking for %s. You both have something the other is looking for.',
      btrim(p_subject_name), v_character, v_offer, v_seek
    );
  end if;

  if p_kind = 'direct' then
    if v_offer is not null and v_seek is null then
      return format(
        'You should meet %s! They''re %s and offer %s, which is something you''re looking for.',
        btrim(p_subject_name), v_character, v_offer
      );
    end if;
    if v_seek is not null and v_offer is null then
      return format(
        'You should meet %s! They''re %s and are looking for %s, which is something you offer.',
        btrim(p_subject_name), v_character, v_seek
      );
    end if;
    return null;
  end if;

  if p_kind = 'warm_introduction' then
    if btrim(coalesce(p_counterpart_name, '')) = '' then
      return null;
    end if;
    if v_offer is not null and v_seek is not null then
      return format(
        'I think you should meet %s! They''re %s and connected to %s, who offers %s and is looking for %s. Would you like to request an introduction?',
        btrim(p_subject_name), v_character, btrim(p_counterpart_name), v_offer, v_seek
      );
    end if;
    if v_offer is not null then
      return format(
        'I think you should meet %s! They''re %s and connected to %s, who offers %s and could help with what you''re seeking. Would you like to request an introduction?',
        btrim(p_subject_name), v_character, btrim(p_counterpart_name), v_offer
      );
    end if;
    if v_seek is not null then
      return format(
        'I think you should meet %s! They''re %s and connected to %s, who is looking for %s, which is something you offer. Would you like to request an introduction?',
        btrim(p_subject_name), v_character, btrim(p_counterpart_name), v_seek
      );
    end if;
    return null;
  end if;

  if p_kind = 'mutual_connection' and btrim(coalesce(p_counterpart_name, '')) <> '' then
    return format(
      'You should meet %s! They''re %s. You''ve both met %s, so you already have a way to start the conversation.',
      btrim(p_subject_name), v_character, btrim(p_counterpart_name)
    );
  end if;

  return null;
end;
$$;

create or replace function public.introduction_reason(
  p_requester text,
  p_target text,
  p_offering_topic text,
  p_seeking_topic text
)
returns text
language plpgsql
immutable
set search_path = public
as $$
declare
  v_seeking text := public.topic_seeking_label(p_offering_topic);
  v_offering text := public.topic_offering_label(p_seeking_topic);
  v_reason text;
begin
  if p_offering_topic is not null and v_seeking is not null then
    v_reason := format('%s is seeking %s, which %s offers.', btrim(p_requester), v_seeking, btrim(p_target));
    if p_seeking_topic is not null and v_offering is not null then
      v_reason := v_reason || ' They each have something the other is looking for.';
    end if;
    return v_reason;
  end if;
  if p_seeking_topic is not null and v_offering is not null then
    return format(
      '%s offers %s, which %s is looking for.',
      btrim(p_requester), v_offering, btrim(p_target)
    );
  end if;
  return null;
end;
$$;

create or replace function public.introduction_ask_body(
  p_requester text,
  p_target text,
  p_offering_topic text,
  p_seeking_topic text
)
returns text
language plpgsql
immutable
set search_path = public
as $$
declare
  v_seeking text := public.topic_seeking_label(p_offering_topic);
  v_offering text := public.topic_offering_label(p_seeking_topic);
  v_body text;
begin
  if p_offering_topic is not null and v_seeking is not null then
    v_body := format(
      '%s is seeking %s and would love an introduction to your connection, %s.',
      btrim(p_requester), v_seeking, btrim(p_target)
    );
    if p_seeking_topic is not null and v_offering is not null then
      v_body := v_body || ' They each have something the other is looking for.';
    end if;
    return v_body || ' Would you be willing to introduce them?';
  end if;
  if p_seeking_topic is not null and v_offering is not null then
    return format(
      '%s offers %s and would love an introduction to your connection, %s, who is looking for that. Would you be willing to introduce them?',
      btrim(p_requester), v_offering, btrim(p_target)
    );
  end if;
  return null;
end;
$$;

create or replace function public.introduction_forward_body(
  p_requester text,
  p_intermediary text,
  p_offering_topic text,
  p_seeking_topic text
)
returns text
language plpgsql
immutable
set search_path = public
as $$
declare
  v_seeking text := public.topic_seeking_label(p_offering_topic);
  v_offering text := public.topic_offering_label(p_seeking_topic);
  v_reason text;
begin
  if p_offering_topic is not null and v_seeking is not null then
    v_reason := format('They''re seeking %s, which you offer.', v_seeking);
    if p_seeking_topic is not null and v_offering is not null then
      v_reason := v_reason || ' You each have something the other is looking for.';
    end if;
  elsif p_seeking_topic is not null and v_offering is not null then
    v_reason := format('They offer %s, which you''re looking for.', v_offering);
  else
    return null;
  end if;
  return format(
    '%s would like to meet you. %s %s is willing to introduce you.',
    btrim(p_requester), v_reason, btrim(p_intermediary)
  );
end;
$$;

create or replace function public.enqueue_recommendation_job(p_event uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.recommendation_jobs (event_id, requested_at)
  values (p_event, now())
  on conflict (event_id) do update set requested_at = excluded.requested_at;
end;
$$;

create or replace function public.event_attendees_recommend()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT'
     or new.offering is distinct from old.offering
     or new.seeking is distinct from old.seeking then
    perform public.enqueue_recommendation_job(new.event_id);
  end if;
  return null;
end;
$$;

create trigger event_attendees_recommend
after insert or update of offering, seeking on public.event_attendees
for each row execute function public.event_attendees_recommend();

create or replace function public.connections_recommend()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status = 'confirmed' and old.status is distinct from 'confirmed' then
    insert into public.recommendation_jobs (event_id, requested_at)
    select distinct attendance.event_id, now()
    from public.event_attendees attendance
    join public.events event on event.id = attendance.event_id
    where event.status = 'live'
      and attendance.user_id in (new.user_low, new.user_high)
    on conflict (event_id) do update set requested_at = excluded.requested_at;
  end if;
  return null;
end;
$$;

create trigger connections_recommend
after update of status on public.connections
for each row execute function public.connections_recommend();

create or replace function public.generate_event_recommendations(p_event uuid)
returns void
language plpgsql
security definer
set search_path = pg_temp, public
as $$
declare
  v_chosen record;
  v_total integer;
  v_kind_total integer;
  v_id uuid;
  v_body text;
begin
  perform pg_advisory_xact_lock(hashtext('orbit-recommendations'), hashtext(p_event::text));
  set local client_min_messages = warning;

  drop table if exists rec_counts;
  drop table if exists rec_candidates;
  drop table if exists rec_known_topics;
  drop table if exists rec_links;
  drop table if exists rec_attendees;

  create temp table rec_attendees on commit drop as
  select
    attendance.user_id,
    attendance.archetype,
    btrim(profile.full_name) as full_name,
    public.canonical_topics(attendance.offering) as offering,
    public.canonical_topics(attendance.seeking) as seeking
  from public.event_attendees attendance
  join public.profiles profile on profile.id = attendance.user_id
  where attendance.event_id = p_event
    and public.character_name(attendance.archetype) is not null;

  create temp table rec_links on commit drop as
  select attendee.user_id as intermediary_id, connection.user_high as neighbor_id, connection.confirmed_at
  from rec_attendees attendee
  join public.connections connection
    on connection.status = 'confirmed' and connection.user_low = attendee.user_id
  union all
  select attendee.user_id, connection.user_low, connection.confirmed_at
  from rec_attendees attendee
  join public.connections connection
    on connection.status = 'confirmed' and connection.user_high = attendee.user_id;

  create temp table rec_known_topics on commit drop as
  select attendee.user_id, attendee.full_name, attendee.offering, attendee.seeking
  from rec_attendees attendee
  union all
  select latest.user_id, latest.full_name, latest.offering, latest.seeking
  from (
    select distinct on (attendance.user_id)
      attendance.user_id,
      btrim(profile.full_name) as full_name,
      public.canonical_topics(attendance.offering) as offering,
      public.canonical_topics(attendance.seeking) as seeking
    from public.event_attendees attendance
    join public.profiles profile on profile.id = attendance.user_id
    where attendance.user_id in (select neighbor_id from rec_links)
      and attendance.user_id not in (select user_id from rec_attendees)
    order by attendance.user_id, attendance.joined_at desc
  ) latest;

  create temp table rec_candidates (
    recipient_id uuid not null,
    kind public.recommendation_kind not null,
    subject_id uuid not null,
    subject_name text not null,
    subject_archetype text not null,
    counterpart_id uuid,
    counterpart_name text,
    offering_topic text,
    seeking_topic text,
    score integer not null
  ) on commit drop;

  insert into rec_candidates (
    recipient_id, kind, subject_id, subject_name, subject_archetype,
    counterpart_id, counterpart_name, offering_topic, seeking_topic, score
  )
  select
    me.user_id,
    case
      when me.seeking && them.offering and me.offering && them.seeking then 'reciprocal'::public.recommendation_kind
      else 'direct'::public.recommendation_kind
    end,
    them.user_id,
    them.full_name,
    them.archetype,
    null,
    null,
    public.first_shared_topic(them.offering, me.seeking),
    public.first_shared_topic(them.seeking, me.offering),
    case
      when me.seeking && them.offering and me.offering && them.seeking then 400
      else 300
    end + 5 * (
      (select count(*) from unnest(them.offering) topic(id) where topic.id = any (me.seeking))
      + (select count(*) from unnest(them.seeking) topic(id) where topic.id = any (me.offering))
    )
  from rec_attendees me
  join rec_attendees them on them.user_id <> me.user_id
  where (me.seeking && them.offering or me.offering && them.seeking)
    and not exists (
      select 1 from public.connections connection
      where connection.status = 'confirmed'
        and me.user_id in (connection.user_low, connection.user_high)
        and them.user_id in (connection.user_low, connection.user_high)
    );

  insert into rec_candidates (
    recipient_id, kind, subject_id, subject_name, subject_archetype,
    counterpart_id, counterpart_name, offering_topic, seeking_topic, score
  )
  select distinct on (me.user_id, known.user_id)
    me.user_id,
    'warm_introduction',
    intermediary.user_id,
    intermediary.full_name,
    intermediary.archetype,
    known.user_id,
    known.full_name,
    public.first_shared_topic(known.offering, me.seeking),
    public.first_shared_topic(known.seeking, me.offering),
    200 + 5 * (
      (select count(*) from unnest(known.offering) topic(id) where topic.id = any (me.seeking))
      + (select count(*) from unnest(known.seeking) topic(id) where topic.id = any (me.offering))
    )
  from rec_attendees me
  join rec_attendees intermediary on intermediary.user_id <> me.user_id
  join rec_links link on link.intermediary_id = intermediary.user_id
  join rec_known_topics known on known.user_id = link.neighbor_id
  where known.user_id <> me.user_id
    and known.user_id <> intermediary.user_id
    and known.user_id not in (select user_id from rec_attendees)
    and (known.offering && me.seeking or known.seeking && me.offering)
    and not exists (
      select 1 from public.connections connection
      where connection.status = 'confirmed'
        and me.user_id in (connection.user_low, connection.user_high)
        and known.user_id in (connection.user_low, connection.user_high)
    )
  order by me.user_id, known.user_id, intermediary.user_id;

  insert into rec_candidates (
    recipient_id, kind, subject_id, subject_name, subject_archetype,
    counterpart_id, counterpart_name, offering_topic, seeking_topic, score
  )
  select
    pair.me_id,
    'mutual_connection',
    pair.them_id,
    them.full_name,
    them.archetype,
    pair.mutual_id,
    mutual.full_name,
    null,
    null,
    100
  from (
    select distinct on (me.user_id, them.user_id)
      me.user_id as me_id,
      them.user_id as them_id,
      mine.neighbor_id as mutual_id
    from rec_attendees me
    join rec_attendees them on them.user_id > me.user_id
    join rec_links mine on mine.intermediary_id = me.user_id
    join rec_links theirs
      on theirs.intermediary_id = them.user_id
     and theirs.neighbor_id = mine.neighbor_id
    where mine.neighbor_id <> me.user_id
      and mine.neighbor_id <> them.user_id
      and not exists (
        select 1 from public.connections connection
        where connection.status = 'confirmed'
          and me.user_id in (connection.user_low, connection.user_high)
          and them.user_id in (connection.user_low, connection.user_high)
      )
      and not exists (
        select 1 from rec_candidates existing
        where existing.kind in ('direct', 'reciprocal')
          and (
            (existing.recipient_id = me.user_id and existing.subject_id = them.user_id)
            or (existing.recipient_id = them.user_id and existing.subject_id = me.user_id)
          )
      )
    order by me.user_id, them.user_id, mine.confirmed_at desc, mine.neighbor_id
  ) pair
  join rec_attendees them on them.user_id = pair.them_id
  join rec_known_topics mutual on mutual.user_id = pair.mutual_id;

  insert into rec_candidates (
    recipient_id, kind, subject_id, subject_name, subject_archetype,
    counterpart_id, counterpart_name, offering_topic, seeking_topic, score
  )
  select
    existing.subject_id,
    'mutual_connection',
    existing.recipient_id,
    me.full_name,
    me.archetype,
    existing.counterpart_id,
    existing.counterpart_name,
    null,
    null,
    100
  from rec_candidates existing
  join rec_attendees me on me.user_id = existing.recipient_id
  where existing.kind = 'mutual_connection';

  delete from rec_candidates candidate
  where public.recommendation_body(
    candidate.kind,
    candidate.subject_name,
    candidate.subject_archetype,
    candidate.counterpart_name,
    candidate.offering_topic,
    candidate.seeking_topic
  ) is null;

  update public.recommendations recommendation
  set active = false, updated_at = now()
  where recommendation.event_id = p_event
    and recommendation.active
    and not exists (
      select 1 from rec_candidates candidate
      where candidate.recipient_id = recommendation.recipient_id
        and (
          (
            recommendation.kind in ('direct', 'reciprocal')
            and candidate.kind in ('direct', 'reciprocal')
            and candidate.subject_id = recommendation.subject_id
          )
          or (
            recommendation.kind = 'warm_introduction'
            and candidate.kind = 'warm_introduction'
            and candidate.counterpart_id = recommendation.counterpart_id
          )
          or (
            recommendation.kind = 'mutual_connection'
            and candidate.kind = 'mutual_connection'
            and candidate.subject_id = recommendation.subject_id
          )
        )
    );

  update public.recommendations recommendation
  set
    kind = candidate.kind,
    subject_name = candidate.subject_name,
    subject_archetype = candidate.subject_archetype,
    offering_topic = candidate.offering_topic,
    seeking_topic = candidate.seeking_topic,
    score = candidate.score,
    active = true,
    updated_at = now()
  from rec_candidates candidate
  where recommendation.event_id = p_event
    and recommendation.recipient_id = candidate.recipient_id
    and recommendation.kind in ('direct', 'reciprocal')
    and candidate.kind in ('direct', 'reciprocal')
    and recommendation.subject_id = candidate.subject_id;

  update public.recommendations recommendation
  set
    subject_id = case
      when exists (
        select 1 from public.introduction_requests intro
        where intro.recommendation_id = recommendation.id
      ) or exists (
        select 1 from rec_links link
        where link.intermediary_id = recommendation.subject_id
          and link.neighbor_id = recommendation.counterpart_id
      ) then recommendation.subject_id
      else candidate.subject_id
    end,
    subject_name = case
      when exists (
        select 1 from public.introduction_requests intro
        where intro.recommendation_id = recommendation.id
      ) or exists (
        select 1 from rec_links link
        where link.intermediary_id = recommendation.subject_id
          and link.neighbor_id = recommendation.counterpart_id
      ) then recommendation.subject_name
      else candidate.subject_name
    end,
    subject_archetype = case
      when exists (
        select 1 from public.introduction_requests intro
        where intro.recommendation_id = recommendation.id
      ) or exists (
        select 1 from rec_links link
        where link.intermediary_id = recommendation.subject_id
          and link.neighbor_id = recommendation.counterpart_id
      ) then recommendation.subject_archetype
      else candidate.subject_archetype
    end,
    counterpart_name = candidate.counterpart_name,
    offering_topic = candidate.offering_topic,
    seeking_topic = candidate.seeking_topic,
    score = candidate.score,
    active = true,
    updated_at = now()
  from rec_candidates candidate
  where recommendation.event_id = p_event
    and recommendation.kind = 'warm_introduction'
    and candidate.kind = 'warm_introduction'
    and recommendation.recipient_id = candidate.recipient_id
    and recommendation.counterpart_id = candidate.counterpart_id;

  update public.recommendations recommendation
  set
    subject_name = candidate.subject_name,
    subject_archetype = candidate.subject_archetype,
    counterpart_name = candidate.counterpart_name,
    score = candidate.score,
    active = true,
    updated_at = now()
  from rec_candidates candidate
  where recommendation.event_id = p_event
    and recommendation.kind = 'mutual_connection'
    and candidate.kind = 'mutual_connection'
    and recommendation.recipient_id = candidate.recipient_id
    and recommendation.subject_id = candidate.subject_id;

  update public.orbit_messages message
  set body = refreshed.body
  from public.recommendations recommendation
  join lateral (
    select public.recommendation_body(
      recommendation.kind,
      recommendation.subject_name,
      recommendation.subject_archetype,
      recommendation.counterpart_name,
      recommendation.offering_topic,
      recommendation.seeking_topic
    ) as body
  ) refreshed on true
  where message.recommendation_id = recommendation.id
    and message.kind = 'recommendation'
    and recommendation.event_id = p_event
    and recommendation.active
    and refreshed.body is not null
    and message.body is distinct from refreshed.body
    and not exists (
      select 1 from public.introduction_requests intro
      where intro.recommendation_id = recommendation.id
    );

  create temp table rec_counts (
    recipient_id uuid primary key,
    total integer not null,
    reciprocal integer not null,
    direct integer not null,
    warm_introduction integer not null,
    mutual_connection integer not null
  ) on commit drop;

  insert into rec_counts (recipient_id, total, reciprocal, direct, warm_introduction, mutual_connection)
  select user_id, 0, 0, 0, 0, 0 from rec_attendees;

  update rec_counts count
  set
    total = tally.total,
    reciprocal = tally.reciprocal,
    direct = tally.direct,
    warm_introduction = tally.warm_introduction,
    mutual_connection = tally.mutual_connection
  from (
    select
      recipient_id,
      count(*)::integer as total,
      count(*) filter (where kind = 'reciprocal')::integer as reciprocal,
      count(*) filter (where kind = 'direct')::integer as direct,
      count(*) filter (where kind = 'warm_introduction')::integer as warm_introduction,
      count(*) filter (where kind = 'mutual_connection')::integer as mutual_connection
    from public.recommendations
    where event_id = p_event and active
    group by recipient_id
  ) tally
  where count.recipient_id = tally.recipient_id;

  for v_chosen in
    select candidate.*
    from rec_candidates candidate
    where not exists (
      select 1 from public.recommendations recommendation
      where recommendation.event_id = p_event
        and recommendation.recipient_id = candidate.recipient_id
        and (
          (
            candidate.kind in ('direct', 'reciprocal')
            and recommendation.kind in ('direct', 'reciprocal')
            and recommendation.subject_id = candidate.subject_id
          )
          or (
            candidate.kind = 'warm_introduction'
            and recommendation.kind = 'warm_introduction'
            and recommendation.counterpart_id = candidate.counterpart_id
          )
          or (
            candidate.kind = 'mutual_connection'
            and recommendation.kind = 'mutual_connection'
            and recommendation.subject_id = candidate.subject_id
          )
        )
    )
    order by candidate.recipient_id, candidate.score desc, candidate.subject_id, candidate.counterpart_id nulls first
  loop
    select
      total,
      case v_chosen.kind
        when 'reciprocal' then reciprocal
        when 'direct' then direct
        when 'warm_introduction' then warm_introduction
        else mutual_connection
      end
    into v_total, v_kind_total
    from rec_counts
    where recipient_id = v_chosen.recipient_id;

    if v_total is null or v_total >= 8 then
      continue;
    end if;
    if v_chosen.kind = 'reciprocal' and v_kind_total >= 3 then
      continue;
    end if;
    if v_chosen.kind = 'direct' and v_kind_total >= 3 then
      continue;
    end if;
    if v_chosen.kind = 'warm_introduction' and v_kind_total >= 2 then
      continue;
    end if;
    if v_chosen.kind = 'mutual_connection' and v_kind_total >= 2 then
      continue;
    end if;

    v_body := public.recommendation_body(
      v_chosen.kind,
      v_chosen.subject_name,
      v_chosen.subject_archetype,
      v_chosen.counterpart_name,
      v_chosen.offering_topic,
      v_chosen.seeking_topic
    );
    if v_body is null or char_length(v_body) > 600 then
      continue;
    end if;

    begin
      insert into public.recommendations (
        event_id, recipient_id, kind, subject_id, subject_name, subject_archetype,
        counterpart_id, counterpart_name, offering_topic, seeking_topic, score, active
      ) values (
        p_event, v_chosen.recipient_id, v_chosen.kind, v_chosen.subject_id, v_chosen.subject_name,
        v_chosen.subject_archetype, v_chosen.counterpart_id, v_chosen.counterpart_name,
        v_chosen.offering_topic, v_chosen.seeking_topic, v_chosen.score, true
      )
      returning id into v_id;
    exception
      when unique_violation then
        continue;
    end;

    insert into public.orbit_messages (recipient_id, event_id, kind, recommendation_id, subject_id, body)
    values (v_chosen.recipient_id, p_event, 'recommendation', v_id, v_chosen.subject_id, v_body);

    update rec_counts
    set
      total = total + 1,
      reciprocal = reciprocal + case when v_chosen.kind = 'reciprocal' then 1 else 0 end,
      direct = direct + case when v_chosen.kind = 'direct' then 1 else 0 end,
      warm_introduction = warm_introduction + case when v_chosen.kind = 'warm_introduction' then 1 else 0 end,
      mutual_connection = mutual_connection + case when v_chosen.kind = 'mutual_connection' then 1 else 0 end
    where recipient_id = v_chosen.recipient_id;
  end loop;
end;
$$;

create or replace function public.process_recommendation_jobs()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_job record;
  v_done integer := 0;
begin
  if v_uid is null then
    raise exception 'not authenticated';
  end if;

  delete from public.recommendation_jobs job
  using public.events event
  where event.id = job.event_id
    and event.status <> 'live';

  for v_job in
    select job.event_id, job.requested_at
    from public.recommendation_jobs job
    join public.events event on event.id = job.event_id
    where event.status = 'live'
      and exists (
        select 1 from public.event_attendees attendance
        where attendance.event_id = job.event_id
          and attendance.user_id = v_uid
      )
    order by job.event_id
    for update of job skip locked
  loop
    perform public.generate_event_recommendations(v_job.event_id);
    delete from public.recommendation_jobs
    where event_id = v_job.event_id
      and requested_at <= v_job.requested_at;
    v_done := v_done + 1;
  end loop;

  return v_done;
end;
$$;

create or replace function public.request_introduction(p_recommendation uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_rec public.recommendations%rowtype;
  v_requester text;
  v_target text;
  v_reason text;
  v_body text;
  v_id uuid;
begin
  if v_uid is null then
    raise exception 'not authenticated';
  end if;

  select * into v_rec
  from public.recommendations
  where id = p_recommendation
  for update;

  if not found
     or v_rec.recipient_id <> v_uid
     or not v_rec.active
     or v_rec.kind <> 'warm_introduction'
     or v_rec.counterpart_id is null then
    raise exception 'recommendation not found';
  end if;

  if v_uid in (v_rec.subject_id, v_rec.counterpart_id) or v_rec.subject_id = v_rec.counterpart_id then
    raise exception 'you cannot introduce yourself';
  end if;

  if not exists (
    select 1 from public.event_attendees
    where event_id = v_rec.event_id and user_id = v_uid
  ) or not exists (
    select 1 from public.event_attendees
    where event_id = v_rec.event_id and user_id = v_rec.subject_id
  ) then
    raise exception 'you can only request an introduction from this event';
  end if;

  if not exists (
    select 1 from public.connections
    where status = 'confirmed'
      and v_rec.subject_id in (user_low, user_high)
      and v_rec.counterpart_id in (user_low, user_high)
  ) then
    raise exception 'that introduction is no longer available';
  end if;

  if exists (
    select 1 from public.connections
    where status = 'confirmed'
      and v_uid in (user_low, user_high)
      and v_rec.counterpart_id in (user_low, user_high)
  ) then
    raise exception 'you are already connected';
  end if;

  if exists (
    select 1 from public.introduction_requests
    where requester_id = v_uid
      and intermediary_id = v_rec.subject_id
      and target_id = v_rec.counterpart_id
  ) then
    raise exception 'introduction already requested';
  end if;

  select full_name into v_requester from public.profiles where id = v_uid;
  select full_name into v_target from public.profiles where id = v_rec.counterpart_id;
  v_reason := public.introduction_reason(v_requester, v_target, v_rec.offering_topic, v_rec.seeking_topic);
  v_body := public.introduction_ask_body(v_requester, v_target, v_rec.offering_topic, v_rec.seeking_topic);
  if v_reason is null or v_body is null or char_length(v_reason) > 400 or char_length(v_body) > 600 then
    raise exception 'that introduction is no longer available';
  end if;

  insert into public.introduction_requests (
    event_id, recommendation_id, requester_id, intermediary_id, target_id,
    reason, offering_topic, seeking_topic, status
  ) values (
    v_rec.event_id, v_rec.id, v_uid, v_rec.subject_id, v_rec.counterpart_id,
    v_reason, v_rec.offering_topic, v_rec.seeking_topic, 'pending_intermediary'
  )
  returning id into v_id;

  insert into public.orbit_messages (
    recipient_id, event_id, kind, recommendation_id, introduction_id, subject_id, body
  ) values (
    v_rec.subject_id, v_rec.event_id, 'introduction_ask', v_rec.id, v_id, v_uid, v_body
  );

  return v_id;
exception
  when unique_violation then
    raise exception 'introduction already requested';
end;
$$;

create or replace function public.respond_to_introduction(p_request uuid, p_decision text)
returns public.introduction_status
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_request public.introduction_requests%rowtype;
  v_requester text;
  v_intermediary text;
  v_target text;
  v_body text;
begin
  if v_uid is null then
    raise exception 'not authenticated';
  end if;
  if p_decision not in ('accepted', 'declined') then
    raise exception 'not allowed';
  end if;

  select * into v_request
  from public.introduction_requests
  where id = p_request
  for update;

  if not found or v_uid not in (v_request.requester_id, v_request.intermediary_id, v_request.target_id) then
    raise exception 'introduction not found';
  end if;

  select full_name into v_requester from public.profiles where id = v_request.requester_id;
  select full_name into v_intermediary from public.profiles where id = v_request.intermediary_id;
  select full_name into v_target from public.profiles where id = v_request.target_id;

  if v_request.status = 'pending_intermediary' then
    if v_uid is distinct from v_request.intermediary_id then
      raise exception 'not allowed';
    end if;
    if p_decision = 'declined' then
      update public.introduction_requests
      set status = 'declined', decided_by = v_uid, updated_at = now()
      where id = v_request.id;
      insert into public.orbit_messages (recipient_id, event_id, kind, introduction_id, subject_id, body)
      values (
        v_request.requester_id,
        v_request.event_id,
        'introduction_declined',
        v_request.id,
        v_request.intermediary_id,
        format('%s isn''t able to make this introduction right now.', v_intermediary)
      );
      return 'declined';
    end if;

    if not exists (
      select 1 from public.connections
      where status = 'confirmed'
        and v_request.intermediary_id in (user_low, user_high)
        and v_request.target_id in (user_low, user_high)
    ) then
      raise exception 'that introduction is no longer available';
    end if;

    v_body := public.introduction_forward_body(
      v_requester, v_intermediary, v_request.offering_topic, v_request.seeking_topic
    );
    if v_body is null or char_length(v_body) > 600 then
      raise exception 'that introduction is no longer available';
    end if;

    update public.introduction_requests
    set status = 'pending_target', decided_by = v_uid, updated_at = now()
    where id = v_request.id;

    insert into public.orbit_messages (recipient_id, event_id, kind, introduction_id, subject_id, body)
    values (v_request.target_id, v_request.event_id, 'introduction_forward', v_request.id, null, v_body);
    return 'pending_target';
  end if;

  if v_request.status = 'pending_target' then
    if v_uid is distinct from v_request.target_id then
      raise exception 'not allowed';
    end if;
    if p_decision = 'declined' then
      update public.introduction_requests
      set status = 'declined', decided_by = v_uid, updated_at = now()
      where id = v_request.id;
      insert into public.orbit_messages (recipient_id, event_id, kind, introduction_id, subject_id, body)
      values (
        v_request.requester_id,
        v_request.event_id,
        'introduction_declined',
        v_request.id,
        null,
        format('%s isn''t available to meet right now.', v_target)
      );
      return 'declined';
    end if;

    update public.introduction_requests
    set status = 'accepted', decided_by = v_uid, updated_at = now()
    where id = v_request.id;

    insert into public.orbit_messages (recipient_id, event_id, kind, introduction_id, subject_id, body)
    values
      (
        v_request.requester_id,
        v_request.event_id,
        'introduction_accepted',
        v_request.id,
        v_request.target_id,
        format('%s introduced you to %s. You can view their profile and LinkedIn.', v_intermediary, v_target)
      ),
      (
        v_request.target_id,
        v_request.event_id,
        'introduction_accepted',
        v_request.id,
        v_request.requester_id,
        format('You and %s are introduced. You can view their profile and LinkedIn.', v_requester)
      ),
      (
        v_request.intermediary_id,
        v_request.event_id,
        'introduction_accepted',
        v_request.id,
        null,
        format('%s and %s accepted the introduction. Thank you for connecting them.', v_requester, v_target)
      );
    return 'accepted';
  end if;

  raise exception 'this introduction is no longer pending';
end;
$$;

create or replace function public.mark_orbit_messages_read()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;
  update public.orbit_messages
  set read_at = now()
  where recipient_id = auth.uid()
    and read_at is null;
end;
$$;

alter table public.recommendations enable row level security;
alter table public.introduction_requests enable row level security;
alter table public.orbit_messages enable row level security;
alter table public.recommendation_jobs enable row level security;

alter table public.recommendations force row level security;
alter table public.introduction_requests force row level security;
alter table public.orbit_messages force row level security;
alter table public.recommendation_jobs force row level security;

create policy recommendations_select on public.recommendations
for select to authenticated
using (recipient_id = (select auth.uid()));

create policy introduction_requests_select on public.introduction_requests
for select to authenticated
using ((select auth.uid()) in (requester_id, intermediary_id, target_id));

create policy orbit_messages_select on public.orbit_messages
for select to authenticated
using (recipient_id = (select auth.uid()));

create policy profiles_select_accepted_introduction on public.profiles
for select to authenticated
using (
  exists (
    select 1
    from public.introduction_requests intro
    where intro.status = 'accepted'
      and (
        (intro.requester_id = (select auth.uid()) and intro.target_id = profiles.id)
        or (intro.target_id = (select auth.uid()) and intro.requester_id = profiles.id)
      )
  )
);

revoke all on table public.recommendations from public, anon, authenticated;
revoke all on table public.introduction_requests from public, anon, authenticated;
revoke all on table public.orbit_messages from public, anon, authenticated;
revoke all on table public.recommendation_jobs from public, anon, authenticated;

grant select on table public.recommendations to authenticated;
grant select on table public.introduction_requests to authenticated;
grant select on table public.orbit_messages to authenticated;

revoke all on function public.taxonomy_catalog() from public, anon, authenticated;
revoke all on function public.topic_offering_label(text) from public, anon, authenticated;
revoke all on function public.topic_seeking_label(text) from public, anon, authenticated;
revoke all on function public.topic_rank(text) from public, anon, authenticated;
revoke all on function public.canonical_topics(text[]) from public, anon, authenticated;
revoke all on function public.first_shared_topic(text[], text[]) from public, anon, authenticated;
revoke all on function public.character_name(text) from public, anon, authenticated;
revoke all on function public.character_phrase(text) from public, anon, authenticated;
revoke all on function public.recommendation_body(public.recommendation_kind, text, text, text, text, text) from public, anon, authenticated;
revoke all on function public.introduction_reason(text, text, text, text) from public, anon, authenticated;
revoke all on function public.introduction_ask_body(text, text, text, text) from public, anon, authenticated;
revoke all on function public.introduction_forward_body(text, text, text, text) from public, anon, authenticated;
revoke all on function public.enqueue_recommendation_job(uuid) from public, anon, authenticated;
revoke all on function public.event_attendees_recommend() from public, anon, authenticated;
revoke all on function public.connections_recommend() from public, anon, authenticated;
revoke all on function public.generate_event_recommendations(uuid) from public, anon, authenticated;
revoke all on function public.process_recommendation_jobs() from public, anon, authenticated;
revoke all on function public.request_introduction(uuid) from public, anon, authenticated;
revoke all on function public.respond_to_introduction(uuid, text) from public, anon, authenticated;
revoke all on function public.mark_orbit_messages_read() from public, anon, authenticated;

grant execute on function public.process_recommendation_jobs() to authenticated;
grant execute on function public.request_introduction(uuid) to authenticated;
grant execute on function public.respond_to_introduction(uuid, text) to authenticated;
grant execute on function public.mark_orbit_messages_read() to authenticated;

alter table public.recommendations replica identity full;
alter table public.orbit_messages replica identity full;
alter table public.introduction_requests replica identity full;

alter publication supabase_realtime add table public.recommendations;
alter publication supabase_realtime add table public.orbit_messages;
alter publication supabase_realtime add table public.introduction_requests;

insert into public.recommendation_jobs (event_id, requested_at)
select id, now() from public.events where status = 'live'
on conflict (event_id) do update set requested_at = excluded.requested_at;

notify pgrst, 'reload schema';
