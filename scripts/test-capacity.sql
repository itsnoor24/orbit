-- Capacity checks for join_event. Runs against a throwaway database only.

create or replace function pg_temp.expect(p_ok boolean, p_label text)
returns void language plpgsql as $$
begin
  if not coalesce(p_ok, false) then raise exception 'assertion failed: %', p_label; end if;
  raise notice 'ok: %', p_label;
end;
$$;

create or replace function pg_temp.join_as(p_archetype text)
returns jsonb language plpgsql as $$
declare v_id uuid := gen_random_uuid();
begin
  insert into auth.users (id) values (v_id);
  insert into public.profiles (id, full_name, occupation, bio, linkedin_url)
  values (v_id, 'Guest', 'Tester', 'Here.', 'https://www.linkedin.com/in/badr-abbas/');
  perform set_config('request.jwt.claim.sub', v_id::text, true);
  return public.join_event('cap-test', p_archetype, '{}', '{}');
end;
$$;

insert into public.events (slug, name, starts_at, ends_at, status)
values ('cap-test', 'Capacity', now() - interval '1 hour', now() + interval '1 day', 'live');

do $$
declare
  v jsonb;
  v_event uuid := (select id from public.events where slug = 'cap-test');
  i integer;
begin
  -- One lopsided crowd: everyone picks explorer.
  for i in 1..36 loop
    v := pg_temp.join_as('explorer');
    perform pg_temp.expect(v ->> 'cluster_id' = 'explorer' and (substring(v ->> 'spawn_slot_id' from 10))::int >= 37,
      'explorer ' || i || ' sits at an explorer telescope');
  end loop;
  for i in 37..72 loop
    v := pg_temp.join_as('explorer');
    perform pg_temp.expect(v ->> 'cluster_id' = 'explorer' and (substring(v ->> 'spawn_slot_id' from 10))::int <= 36,
      'explorer ' || i || ' stands in the explorer crowd');
  end loop;
  v := pg_temp.join_as('explorer');
  perform pg_temp.expect(v ->> 'cluster_id' <> 'explorer' and (v ->> 'opens_prop')::boolean,
    'explorer 73 opens a prop in another corner');

  -- A builder arriving now still gets an untouched workbench, not a mixed one.
  v := pg_temp.join_as('builder');
  perform pg_temp.expect(v ->> 'cluster_id' = 'builder', 'builder still sits in the builder corner');

  -- Fill the rest of the event with explorers.
  for i in 1..70 loop
    v := pg_temp.join_as('explorer');
  end loop;
  perform pg_temp.expect((select count(*) from public.event_attendees where event_id = v_event) = 144, 'event holds 144');
  perform pg_temp.expect((select count(*) from public.event_attendees where event_id = v_event and archetype = 'explorer') = 143,
    'one character can take 143 seats');

  begin
    v := pg_temp.join_as('artist');
    raise exception 'assertion failed: 145th person was admitted';
  exception when others then
    perform pg_temp.expect(sqlerrm = 'this gathering is full', 'the 145th person is turned away');
  end;
end;
$$;
