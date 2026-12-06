-- builder-37 through builder-72 map to nine workbenches with four seats each.
-- The original slots remain valid so previously assigned Builders stay put.
alter table public.event_attendees
  drop constraint event_attendees_slot_check,
  add constraint event_attendees_slot_check check (
    cluster_id = archetype
    and spawn_slot_id ~ ('^' || archetype || '-[1-9][0-9]*$')
    and substring(spawn_slot_id from char_length(archetype) + 2)::integer
        between 1 and case
          when archetype in ('artist', 'builder') then 72
          else 36
        end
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
  v_first_slot integer := 1;
  v_seats_per_prop integer := 1;
  v_opens_prop boolean := false;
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
