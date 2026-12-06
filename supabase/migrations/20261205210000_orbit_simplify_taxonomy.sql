-- Existing attendance arrays stay in place. Orbit resolves the legacy collaboration
-- IDs on read, and this migration canonicalizes them on subsequent submissions.
create or replace function public.taxonomy_ids()
returns text[]
language sql
immutable
set search_path = public
as $$
  select array[
    'software-development', 'ai-machine-learning', 'data-science', 'cloud-devops', 'cybersecurity', 'hardware-robotics', 'scientific-research',
    'ui-ux-design', 'graphic-design', 'product-design', 'content-creation', 'photography-videography',
    'product-management', 'marketing-growth', 'sales-development', 'finance', 'legal',
    'investment-funding', 'startup-investment-opportunities', 'entrepreneurial-experience', 'co-founding-collaboration',
    'job-opportunities', 'professional-talent', 'mentorship', 'mentees', 'freelance-services', 'freelance-opportunities'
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
      from unnest(array_replace(
        array_replace(ids, 'co-founding', 'co-founding-collaboration'),
        'project-collaboration', 'co-founding-collaboration'
      )) with ordinality as input(id, ord)
      group by id
    ) topic
  ), '{}'::text[])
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
  v_first_slot integer := 1;
  v_seats_per_prop integer := 1;
  v_opens_prop boolean := false;
  -- Older clients may still submit retired selections during rollout.
  v_retired_topics constant text[] := array[
    'branding', 'business-strategy', 'operations', 'consulting',
    'business-partnerships', 'products-services', 'professional-introductions',
    'healthcare', 'education', 'sustainability', 'social-impact'
  ];
  v_accepted_topics constant text[] := public.taxonomy_ids() || v_retired_topics;
  v_offering text[] := public.normalize_topics(p_offering);
  v_seeking text[] := public.normalize_topics(p_seeking);
begin
  if v_uid is null then
    raise exception 'not authenticated';
  end if;
  if p_archetype not in ('builder', 'artist', 'explorer', 'connector') then
    raise exception 'invalid archetype';
  end if;
  if not (v_offering <@ v_accepted_topics and v_seeking <@ v_accepted_topics) then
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
    -- Preserve historical retired selections when the current client edits an attendance.
    update public.event_attendees
    set offering = public.normalize_topics(v_offering || array(
          select id from unnest(v_existing.offering) as old_topic(id) where id = any(v_retired_topics)
        )),
        seeking = public.normalize_topics(v_seeking || array(
          select id from unnest(v_existing.seeking) as old_topic(id) where id = any(v_retired_topics)
        ))
    where event_id = v_event.id and user_id = v_uid
    returning * into v_existing;
    return to_jsonb(v_existing) || jsonb_build_object('opens_prop', false);
  end if;

  if p_archetype in ('artist', 'builder') then
    v_first_slot := 37;
    v_seats_per_prop := 4;
    -- Keep the event's 36-person limit, including assignments made before props.
    if (select count(*) from public.event_attendees
        where event_id = v_event.id and archetype = p_archetype) >= 36 then
      raise exception 'this gathering is full';
    end if;
  end if;

  -- Each run of seats shares a prop. Keep filling occupied props even if
  -- an earlier prop became empty when its attendees were removed.
  with seats as (
    select slot_number,
           (slot_number - v_first_slot) / v_seats_per_prop as prop_number,
           exists (
             select 1 from public.event_attendees existing
             where existing.event_id = v_event.id
               and existing.spawn_slot_id = p_archetype || '-' || slot_number::text
           ) as occupied
    from generate_series(v_first_slot, v_first_slot + 35) as slot_number
  ), occupancy as (
    select slot_number, occupied, bool_or(occupied) over (partition by prop_number) as prop_in_use
    from seats
  )
  select slot_number, v_seats_per_prop > 1 and not prop_in_use
  into v_slot_number, v_opens_prop
  from occupancy
  where not occupied
  order by prop_in_use desc, slot_number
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
      v_opens_prop := false;
      select * into v_existing
      from public.event_attendees
      where event_id = v_event.id and user_id = v_uid;
      if not found then
        raise exception 'this gathering is full';
      end if;
  end;

  return to_jsonb(v_existing) || jsonb_build_object('opens_prop', v_opens_prop);
end;
$$;
