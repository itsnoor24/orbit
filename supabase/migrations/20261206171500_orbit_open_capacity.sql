-- No per-character limit. The event holds 144 people in total.
-- A person takes the first open seat in this order:
--   1. a prop in their own corner (seats 37-72),
--   2. the open crowd in their own corner (seats 1-36),
--   3. a prop in another corner, preferring one already gathered by their own character, then an empty one.
-- cluster_id records the corner, so it can now differ from the archetype.
alter table public.event_attendees
  drop constraint event_attendees_slot_check,
  add constraint event_attendees_slot_check check (
    cluster_id in ('builder', 'artist', 'explorer', 'connector')
    and spawn_slot_id ~ ('^' || cluster_id || '-[1-9][0-9]*$')
    and substring(spawn_slot_id from char_length(cluster_id) + 2)::integer between 1 and 72
  );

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
  v_corner text;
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
      and char_length(btrim(bio)) > 0
      and char_length(btrim(linkedin_url)) > 0
  ) then
    raise exception 'complete your profile before entering';
  end if;

  -- Seats can now be shared across characters, so one lock covers the whole event.
  perform pg_advisory_xact_lock(hashtext('orbit-spawn'), hashtext(v_event.id::text));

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

  if (select count(*) from public.event_attendees where event_id = v_event.id) >= 144 then
    raise exception 'this gathering is full';
  end if;

  -- Seats 37-72 in each corner are props of four. Seats 1-36 are the open crowd.
  with corners(corner) as (
    values ('builder'), ('artist'), ('explorer'), ('connector')
  ), seats as (
    select corners.corner, slot_number,
           case when slot_number >= 37 then (slot_number - 37) / 4 end as prop_number
    from corners
    cross join generate_series(1, 72) as slot_number
  ), taken as (
    select seats.*, existing.archetype as occupant
    from seats
    left join public.event_attendees existing
      on existing.event_id = v_event.id
     and existing.spawn_slot_id = seats.corner || '-' || seats.slot_number::text
  ), occupancy as (
    select taken.*,
           bool_or(occupant is not null) over gathering as prop_in_use,
           bool_or(occupant is not null and occupant <> p_archetype) over gathering as prop_mixed
    from taken
    window gathering as (partition by corner, prop_number)
  )
  select corner, slot_number, prop_number is not null and not prop_in_use
  into v_corner, v_slot_number, v_opens_prop
  from occupancy
  where occupant is null
  order by
    case
      when corner = p_archetype and prop_number is not null and prop_in_use and not prop_mixed then 1
      when corner = p_archetype and prop_number is not null and not prop_in_use then 2
      when corner = p_archetype and prop_number is null then 3
      when prop_number is not null and prop_in_use and not prop_mixed then 4
      when prop_number is not null and not prop_in_use then 5
      when prop_number is not null then 6
      else 7
    end,
    corner = p_archetype desc,
    corner,
    slot_number
  limit 1;

  if v_slot_number is null then
    raise exception 'this gathering is full';
  end if;

  begin
    insert into public.event_attendees (
      event_id, user_id, archetype, offering, seeking, cluster_id, spawn_slot_id
    ) values (
      v_event.id, v_uid, p_archetype, v_offering, v_seeking, v_corner,
      v_corner || '-' || v_slot_number::text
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

notify pgrst, 'reload schema';
