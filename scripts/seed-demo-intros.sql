-- Warm introductions for the hackai-2026 demo.
-- A warm introduction needs someone at the event who is connected to someone who is not.
-- This creates an ended "Toronto Founders Mixer" where demo attendees already met a few
-- people who are not at hackai-2026, then regenerates recommendations so Orbit itself
-- writes the warm-introduction notes into everyone's inbox.
-- Re-runnable. Run after scripts/seed-demo.sql.

begin;

insert into public.events (slug, name, starts_at, ends_at, status)
values ('toronto-founders-mixer', 'Toronto Founders Mixer',
        timestamptz '2026-11-14 23:00:00+00', timestamptz '2026-11-15 03:00:00+00', 'ended')
on conflict (slug) do nothing;

create temp table demo_links (
  intermediary text, target text, target_archetype text, slot integer,
  offering text[], seeking text[]
) on commit drop;

-- Targets are demo people who are not seated at hackai-2026.
-- Their mixer topics match what newcomers commonly offer and seek, so they surface as introductions.
insert into demo_links values
  ('badr-abbas', 'co-17', 'connector', 37, '{job-opportunities,professional-talent,mentorship}', '{software-development,ai-machine-learning}'),
  ('co-01',      'co-19', 'connector', 38, '{mentorship,investment-funding}', '{ai-machine-learning,software-development}'),
  ('bu-02',      'bu-18', 'builder',   37, '{software-development,mentorship,job-opportunities}', '{ui-ux-design,product-design}'),
  ('ar-01',      'ar-17', 'artist',    37, '{product-design,mentorship,professional-talent}', '{software-development,marketing-growth}'),
  ('ex-02',      'co-18', 'connector', 39, '{entrepreneurial-experience,investment-funding}', '{software-development,data-science}');

do $$
declare
  v_mixer uuid := (select id from public.events where slug = 'toronto-founders-mixer');
  v_live uuid := (select id from public.events where slug = 'hackai-2026');
  l record;
  v_a uuid;
  v_b uuid;
begin
  for l in select * from demo_links loop
    v_a := md5('orbit-demo:' || l.intermediary)::uuid;
    v_b := md5('orbit-demo:' || l.target)::uuid;

    if not exists (select 1 from public.event_attendees where event_id = v_live and user_id = v_a) then
      raise exception 'intermediary % is not at hackai-2026', l.intermediary;
    end if;
    if exists (select 1 from public.event_attendees where event_id = v_live and user_id = v_b) then
      raise exception 'target % is at hackai-2026, so they cannot be introduced', l.target;
    end if;

    -- Both met at the mixer. Only the target's mixer topics matter for matching.
    perform set_config('request.jwt.claim.sub', v_b::text, true);
    insert into public.event_attendees (event_id, user_id, archetype, offering, seeking, cluster_id, spawn_slot_id)
    values (v_mixer, v_b, l.target_archetype, l.offering, l.seeking, l.target_archetype, l.target_archetype || '-' || l.slot)
    on conflict (event_id, user_id) do nothing;

    -- Requested by the intermediary, confirmed by the target.
    perform set_config('request.jwt.claim.sub', v_a::text, true);
    insert into public.connections (user_low, user_high, initiated_by, event_id, status)
    values (least(v_a, v_b), greatest(v_a, v_b), v_a, v_mixer, 'pending')
    on conflict (user_low, user_high) do nothing;

    perform set_config('request.jwt.claim.sub', v_b::text, true);
    update public.connections
    set status = 'confirmed', confirmed_at = timestamptz '2026-11-15 01:30:00+00'
    where user_low = least(v_a, v_b) and user_high = greatest(v_a, v_b) and status = 'pending';
  end loop;

  perform set_config('request.jwt.claim.sub', '', true);
  perform public.generate_event_recommendations(v_live);
  delete from public.recommendation_jobs where event_id = v_live;
end;
$$;

commit;
