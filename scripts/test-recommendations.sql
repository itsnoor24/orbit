-- Isolated recommendation and introduction checks. This runs against a throwaway
-- database. It never touches a hosted project.

create or replace function pg_temp.expect(p_ok boolean, p_label text)
returns void
language plpgsql
as $$
begin
  if not coalesce(p_ok, false) then
    raise exception 'assertion failed: %', p_label;
  end if;
  raise notice 'ok: %', p_label;
end;
$$;

create or replace function pg_temp.person(p_name text, p_slug text, p_bio text default 'Here for the gathering.')
returns uuid
language plpgsql
as $$
declare
  v_id uuid := gen_random_uuid();
begin
  insert into auth.users (id) values (v_id);
  insert into public.profiles (id, full_name, occupation, bio, linkedin_url)
  values (v_id, p_name, 'Test attendee', p_bio, 'https://www.linkedin.com/in/' || p_slug);
  return v_id;
end;
$$;

create or replace function pg_temp.attend(
  p_user uuid,
  p_event uuid,
  p_archetype text,
  p_slot text,
  p_offering text[],
  p_seeking text[]
)
returns void
language plpgsql
as $$
begin
  perform set_config('request.jwt.claim.sub', p_user::text, true);
  insert into public.event_attendees (
    event_id, user_id, archetype, offering, seeking, cluster_id, spawn_slot_id
  ) values (
    p_event, p_user, p_archetype, p_offering, p_seeking, p_archetype, p_slot
  );
end;
$$;

create or replace function pg_temp.confirm_pair(p_a uuid, p_b uuid, p_event uuid)
returns void
language plpgsql
as $$
declare
  v_id uuid;
begin
  perform set_config('request.jwt.claim.sub', p_a::text, true);
  insert into public.connections (user_low, user_high, initiated_by, event_id, status)
  values (least(p_a, p_b), greatest(p_a, p_b), p_a, p_event, 'pending')
  returning id into v_id;
  perform set_config('request.jwt.claim.sub', p_b::text, true);
  perform public.respond_to_connection(v_id, 'confirmed');
end;
$$;

do $test$
declare
  v_admin text := current_user;
  v_past uuid;
  v_bridge uuid;
  v_lab uuid;
  v_cap uuid;
  v_noor uuid;
  v_sam uuid;
  v_riley uuid;
  v_alex uuid;
  v_casey uuid;
  v_jordan uuid;
  v_blake uuid;
  v_drew uuid;
  v_james uuid;
  v_morgan uuid;
  v_quinn uuid;
  v_skye uuid;
  v_pat uuid;
  v_offer uuid;
  v_intro uuid;
  v_other uuid;
  v_count integer;
  v_text text;
  v_body text;
  v_link text;
  v_bool boolean;
  v_read timestamptz;
  i integer;
begin
  insert into public.events (slug, name, starts_at, ends_at, status)
  values
    ('orbit-recommendation-past', 'Recommendation Past', timestamptz '2026-11-01 00:00:00+00', timestamptz '2026-11-02 00:00:00+00', 'ended'),
    ('orbit-recommendation-bridge', 'Recommendation Bridge', timestamptz '2026-11-03 00:00:00+00', timestamptz '2026-11-04 00:00:00+00', 'ended'),
    ('orbit-recommendation-lab', 'Recommendation Lab', timestamptz '2026-12-01 00:00:00+00', timestamptz '2026-12-31 23:59:59+00', 'live'),
    ('orbit-recommendation-cap', 'Recommendation Cap', timestamptz '2026-12-01 00:00:00+00', timestamptz '2026-12-31 23:59:59+00', 'live');

  select id into v_past from public.events where slug = 'orbit-recommendation-past';
  select id into v_bridge from public.events where slug = 'orbit-recommendation-bridge';
  select id into v_lab from public.events where slug = 'orbit-recommendation-lab';
  select id into v_cap from public.events where slug = 'orbit-recommendation-cap';

  v_noor := pg_temp.person('Noor Abbas', 'orbit-test-noor');
  v_sam := pg_temp.person('Sam Rivera', 'orbit-test-sam');
  v_riley := pg_temp.person('Riley Chen', 'orbit-test-riley');
  v_alex := pg_temp.person('Alex Kim', 'orbit-test-alex');
  v_casey := pg_temp.person('Casey Brooks', 'orbit-test-casey');
  v_jordan := pg_temp.person('Jordan Ellis', 'orbit-test-jordan');
  v_blake := pg_temp.person('Blake Nguyen', 'orbit-test-blake');
  v_drew := pg_temp.person('Drew Patel', 'orbit-test-drew');
  v_james := pg_temp.person('James Hale', 'orbit-test-james', 'Invests in early teams');
  v_morgan := pg_temp.person('Morgan Adeyemi', 'orbit-test-morgan');
  v_quinn := pg_temp.person('Quinn Torres', 'orbit-test-quinn');
  v_skye := pg_temp.person('Skye Rahman', 'orbit-test-skye');
  v_pat := pg_temp.person('Pat Ellis', 'orbit-test-pat');

  perform pg_temp.attend(v_noor, v_past, 'builder', 'builder-1', array['ai-machine-learning'], array['mentorship']);
  perform pg_temp.attend(v_morgan, v_past, 'explorer', 'explorer-1', array['scientific-research'], array['data-science']);
  perform pg_temp.attend(v_casey, v_past, 'explorer', 'explorer-2', array['legal'], array['software-development']);
  perform pg_temp.attend(v_alex, v_bridge, 'connector', 'connector-1', array['content-creation'], array['photography-videography']);
  perform pg_temp.attend(v_james, v_bridge, 'connector', 'connector-2', array['investment-funding'], array['startup-investment-opportunities']);
  perform pg_temp.attend(v_blake, v_bridge, 'artist', 'artist-1', array['marketing-growth'], array['sales-development']);
  perform pg_temp.attend(v_quinn, v_bridge, 'artist', 'artist-2', array['mentorship'], array['professional-talent']);
  perform pg_temp.attend(v_drew, v_bridge, 'connector', 'connector-3', array['product-management'], array['finance']);
  perform pg_temp.attend(v_skye, v_bridge, 'explorer', 'explorer-1', array['photography-videography'], array['content-creation']);

  perform pg_temp.confirm_pair(v_alex, v_james, v_bridge);
  perform pg_temp.confirm_pair(v_noor, v_morgan, v_past);
  perform pg_temp.confirm_pair(v_casey, v_morgan, v_past);
  perform pg_temp.confirm_pair(v_blake, v_quinn, v_bridge);
  perform pg_temp.confirm_pair(v_drew, v_skye, v_bridge);

  perform pg_temp.attend(v_noor, v_lab, 'builder', 'builder-1', array['ai-machine-learning'], array['ui-ux-design', 'graphic-design', 'investment-funding']);
  perform pg_temp.attend(v_sam, v_lab, 'artist', 'artist-1', array['ui-ux-design'], array['ai-machine-learning']);
  perform pg_temp.attend(v_riley, v_lab, 'explorer', 'explorer-1', array['graphic-design'], array['job-opportunities']);
  perform pg_temp.attend(v_alex, v_lab, 'connector', 'connector-1', array['content-creation'], array['photography-videography']);
  perform pg_temp.attend(v_casey, v_lab, 'explorer', 'explorer-2', array['legal'], array['software-development']);
  perform pg_temp.attend(v_blake, v_lab, 'artist', 'artist-2', array['marketing-growth'], array['sales-development']);
  perform pg_temp.attend(v_drew, v_lab, 'connector', 'connector-2', array['product-management'], array['finance']);

  perform set_config('request.jwt.claim.sub', v_noor::text, true);
  v_count := public.process_recommendation_jobs();
  perform pg_temp.expect(v_count = 1, 'joining the lab queues one recommendation job');

  select count(*) into v_count
  from public.recommendations
  where recipient_id = v_noor and event_id = v_lab and active;
  perform pg_temp.expect(v_count = 4, 'Noor receives four prioritized recommendations');

  select body into v_text
  from public.orbit_messages message
  join public.recommendations recommendation on recommendation.id = message.recommendation_id
  where recommendation.recipient_id = v_noor and recommendation.subject_id = v_sam and recommendation.kind = 'reciprocal';
  perform pg_temp.expect(v_text = 'You should meet Sam Rivera! They''re an artist, offering UI/UX design and looking for AI & ML specialists. You both have something the other is looking for.', 'reciprocal copy uses semantic labels');

  select body into v_text
  from public.orbit_messages message
  join public.recommendations recommendation on recommendation.id = message.recommendation_id
  where recommendation.recipient_id = v_sam and recommendation.subject_id = v_noor and recommendation.kind = 'reciprocal';
  perform pg_temp.expect(v_text = 'You should meet Noor Abbas! They''re a builder, offering AI & machine learning and looking for UI/UX designers. You both have something the other is looking for.', 'the match is returned in both directions');

  select offering_topic into v_text
  from public.recommendations
  where recipient_id = v_noor and subject_id = v_riley and kind = 'direct';
  perform pg_temp.expect(v_text = 'graphic-design', 'direct match stores the semantic id');

  select body into v_text
  from public.orbit_messages message
  join public.recommendations recommendation on recommendation.id = message.recommendation_id
  where recommendation.recipient_id = v_noor and recommendation.subject_id = v_riley;
  perform pg_temp.expect(v_text = 'You should meet Riley Chen! They''re an explorer and offer Graphic design, which is something you''re looking for.', 'direct copy names the stored offering');

  select recommendation.subject_id, recommendation.counterpart_id, recommendation.offering_topic, message.body
  into v_offer, v_other, v_text, v_body
  from public.recommendations recommendation
  join public.orbit_messages message on message.recommendation_id = recommendation.id
  where recommendation.recipient_id = v_noor and recommendation.kind = 'warm_introduction';
  perform pg_temp.expect(v_offer = v_alex and v_other = v_james and v_text = 'investment-funding', 'warm introduction points at the confirmed connection');
  perform pg_temp.expect(
    v_body = 'I think you should meet Alex Kim! They''re a connector and connected to James Hale, who offers Investment & funding and could help with what you''re seeking. Would you like to request an introduction?',
    'warm introduction explains the stored relationship'
  );
  perform pg_temp.expect(position('Invests in early teams' in v_body) = 0, 'warm introduction does not reveal a hidden bio');
  perform pg_temp.expect(position('linkedin.com' in v_body) = 0, 'warm introduction does not reveal LinkedIn');

  select body into v_text
  from public.orbit_messages message
  join public.recommendations recommendation on recommendation.id = message.recommendation_id
  where recommendation.recipient_id = v_noor and recommendation.subject_id = v_casey and recommendation.kind = 'mutual_connection';
  perform pg_temp.expect(v_text = 'You should meet Casey Brooks! They''re an explorer. You''ve both met Morgan Adeyemi, so you already have a way to start the conversation.', 'mutual connection uses a confirmed shared relationship');

  select count(*) into v_count from public.orbit_messages message
  join public.recommendations recommendation on recommendation.id = message.recommendation_id
  where recommendation.recipient_id = v_noor and recommendation.subject_id = v_sam and message.kind = 'recommendation';
  perform public.generate_event_recommendations(v_lab);
  select count(*) into i from public.orbit_messages message
  join public.recommendations recommendation on recommendation.id = message.recommendation_id
  where recommendation.recipient_id = v_noor and recommendation.subject_id = v_sam and message.kind = 'recommendation';
  perform pg_temp.expect(v_count = 1 and i = 1, 'generating again does not repeat a recommendation');

  perform set_config('request.jwt.claim.sub', v_riley::text, true);
  update public.event_attendees
  set offering = array['legal']
  where event_id = v_lab and user_id = v_riley;
  perform set_config('request.jwt.claim.sub', v_noor::text, true);
  perform public.process_recommendation_jobs();
  select active into v_bool from public.recommendations
  where recipient_id = v_noor and subject_id = v_riley;
  perform pg_temp.expect(v_bool = false, 'a recommendation retires when the topics no longer match');

  perform set_config('request.jwt.claim.sub', v_riley::text, true);
  update public.event_attendees
  set offering = array['graphic-design']
  where event_id = v_lab and user_id = v_riley;
  perform set_config('request.jwt.claim.sub', v_noor::text, true);
  perform public.process_recommendation_jobs();
  select active, (select count(*) from public.orbit_messages message where message.recommendation_id = recommendation.id)
  into v_bool, v_count
  from public.recommendations recommendation
  where recipient_id = v_noor and subject_id = v_riley;
  perform pg_temp.expect(v_bool and v_count = 1, 'the same opportunity returns without a second message');

  perform pg_temp.attend(v_jordan, v_lab, 'builder', 'builder-2', array['software-development'], array['mentorship']);
  perform set_config('request.jwt.claim.sub', v_casey::text, true);
  perform public.process_recommendation_jobs();
  select body into v_text
  from public.orbit_messages message
  join public.recommendations recommendation on recommendation.id = message.recommendation_id
  where recommendation.recipient_id = v_casey and recommendation.subject_id = v_jordan and recommendation.active;
  perform pg_temp.expect(v_text = 'You should meet Jordan Ellis! They''re a builder and offer Software development, which is something you''re looking for.', 'a new arrival is recommended to people already there');
  select body into v_text
  from public.orbit_messages message
  join public.recommendations recommendation on recommendation.id = message.recommendation_id
  where recommendation.recipient_id = v_jordan and recommendation.subject_id = v_casey and recommendation.active;
  perform pg_temp.expect(v_text = 'You should meet Casey Brooks! They''re an explorer and are looking for Software developers, which is something you offer.', 'people already there are recommended to the new arrival');

  perform pg_temp.attend(v_pat, v_cap, 'explorer', 'explorer-1', array['legal'], array['software-development']);
  for i in 2..7 loop
    v_offer := pg_temp.person('Offer ' || i::text, 'orbit-test-offer-' || i::text);
    perform pg_temp.attend(v_offer, v_cap, 'explorer', 'explorer-' || i::text, array['software-development'], array['graphic-design']);
  end loop;
  perform set_config('request.jwt.claim.sub', v_pat::text, true);
  perform public.process_recommendation_jobs();
  select count(*) into v_count from public.recommendations
  where recipient_id = v_pat and event_id = v_cap and active and kind = 'direct';
  perform pg_temp.expect(v_count = 3, 'direct recommendations stay capped');

  perform set_config('request.jwt.claim.sub', v_noor::text, true);
  perform public.mark_orbit_messages_read();
  select read_at into v_read from public.orbit_messages message
  join public.recommendations recommendation on recommendation.id = message.recommendation_id
  where recommendation.recipient_id = v_noor and recommendation.subject_id = v_sam;
  perform pg_temp.expect(v_read is not null, 'opening the inbox marks a recommendation read');
  select count(*) into v_count from public.orbit_messages message
  join public.recommendations recommendation on recommendation.id = message.recommendation_id
  where recommendation.recipient_id = v_noor and recommendation.subject_id = v_sam and message.read_at = v_read;
  perform pg_temp.expect(v_count = 1, 'the read state is still there on the next read');

  execute format('set local role %I', 'authenticated');
  perform set_config('request.jwt.claim.sub', v_noor::text, true);
  select count(*) into v_count from public.profiles where id = v_james;
  perform pg_temp.expect(v_count = 0, 'a previous-event profile stays hidden before an introduction is accepted');
  execute format('set local role %I', v_admin);

  select recommendation.id into v_intro
  from public.recommendations recommendation
  where recommendation.recipient_id = v_noor and recommendation.kind = 'warm_introduction' and recommendation.counterpart_id = v_james;

  perform set_config('request.jwt.claim.sub', v_noor::text, true);
  v_other := public.request_introduction(v_intro);
  select body into v_text from public.orbit_messages
  where introduction_id = v_other and kind = 'introduction_ask';
  perform pg_temp.expect(v_text = 'Noor Abbas is seeking Investors & funding and would love an introduction to your connection, James Hale. Would you be willing to introduce them?', 'the intermediary receives the request');
  select count(*) into v_count from public.orbit_messages where recipient_id = v_james and introduction_id = v_other;
  perform pg_temp.expect(v_count = 0, 'the target is not contacted before the intermediary agrees');

  begin
    perform public.request_introduction(v_intro);
    raise exception 'duplicate request should fail';
  exception when others then
    if sqlerrm not like '%already requested%' then raise; end if;
  end;
  perform pg_temp.expect(true, 'a second request for the same introduction is rejected');

  begin
    perform public.respond_to_introduction(v_other, 'accepted');
    raise exception 'requester should not accept';
  exception when others then
    if sqlerrm not like '%not allowed%' then raise; end if;
  end;
  perform pg_temp.expect(true, 'the requester cannot approve their own introduction');

  perform set_config('request.jwt.claim.sub', v_james::text, true);
  begin
    perform public.respond_to_introduction(v_other, 'accepted');
    raise exception 'target should not answer yet';
  exception when others then
    if sqlerrm not like '%not allowed%' then raise; end if;
  end;
  perform pg_temp.expect(true, 'the target cannot answer before the intermediary');

  perform set_config('request.jwt.claim.sub', v_casey::text, true);
  begin
    perform public.respond_to_introduction(v_other, 'accepted');
    raise exception 'outsider should not answer';
  exception when others then
    if sqlerrm not like '%not found%' then raise; end if;
  end;
  perform pg_temp.expect(true, 'someone outside the introduction cannot change it');

  perform set_config('request.jwt.claim.sub', v_alex::text, true);
  perform pg_temp.expect(public.respond_to_introduction(v_other, 'accepted') = 'pending_target', 'the intermediary can accept');
  select body into v_text from public.orbit_messages where introduction_id = v_other and kind = 'introduction_forward';
  perform pg_temp.expect(v_text = 'Noor Abbas would like to meet you. They''re seeking Investors & funding, which you offer. Alex Kim is willing to introduce you.', 'the target receives the reason');

  execute format('set local role %I', 'authenticated');
  perform set_config('request.jwt.claim.sub', v_noor::text, true);
  select count(*) into v_count from public.profiles where id = v_james;
  perform pg_temp.expect(v_count = 0, 'agreement from the intermediary does not reveal the target profile');
  execute format('set local role %I', v_admin);

  perform set_config('request.jwt.claim.sub', v_james::text, true);
  perform pg_temp.expect(public.respond_to_introduction(v_other, 'accepted') = 'accepted', 'the target can accept');
  select count(*) into v_count from public.orbit_messages where introduction_id = v_other and kind = 'introduction_accepted';
  perform pg_temp.expect(v_count = 3, 'acceptance notifies the requester, intermediary, and target');
  select body into v_text from public.orbit_messages
  where introduction_id = v_other and recipient_id = v_noor and kind = 'introduction_accepted';
  perform pg_temp.expect(v_text = 'Alex Kim introduced you to James Hale. You can view their profile and LinkedIn.', 'the requester is told the introduction was approved');
  select count(*) into v_count from public.connections
  where user_low = least(v_noor, v_james) and user_high = greatest(v_noor, v_james);
  perform pg_temp.expect(v_count = 0, 'acceptance does not create a social-graph connection');

  execute format('set local role %I', 'authenticated');
  perform set_config('request.jwt.claim.sub', v_noor::text, true);
  select bio, linkedin_url into v_text, v_link
  from public.profiles where id = v_james;
  perform pg_temp.expect(v_text = 'Invests in early teams' and v_link like '%linkedin.com/in/orbit-test-james', 'an accepted introduction reveals the permitted profile');
  perform set_config('request.jwt.claim.sub', v_james::text, true);
  select linkedin_url into v_text from public.profiles where id = v_noor;
  perform pg_temp.expect(v_text like '%linkedin.com/in/orbit-test-noor', 'the target can view the requester profile');
  select count(*) into v_count from public.orbit_messages where recipient_id = v_alex;
  perform pg_temp.expect(v_count = 0, 'introduction messages are visible only to their recipient');
  begin
    update public.introduction_requests set status = 'declined' where id = v_other;
    raise exception 'direct status update should fail';
  exception when insufficient_privilege then
    null;
  end;
  perform pg_temp.expect(true, 'participants cannot change introduction status directly');
  begin
    perform public.generate_event_recommendations(v_lab);
    raise exception 'generation should stay private';
  exception when insufficient_privilege then
    null;
  end;
  perform pg_temp.expect(true, 'recommendation generation is not a public client function');
  execute format('set local role %I', v_admin);

  select read_at is not null into v_bool from public.orbit_messages message
  join public.recommendations recommendation on recommendation.id = message.recommendation_id
  where recommendation.recipient_id = v_noor and recommendation.subject_id = v_sam;
  perform pg_temp.expect(v_bool, 'the original recommendation stays read after later messages');
  select read_at is null into v_bool from public.orbit_messages
  where introduction_id = v_other and recipient_id = v_noor and kind = 'introduction_accepted';
  perform pg_temp.expect(v_bool, 'the approval arrives unread');

  select recommendation.id into v_intro
  from public.recommendations recommendation
  where recommendation.recipient_id = v_jordan and recommendation.counterpart_id = v_quinn and recommendation.kind = 'warm_introduction';
  perform set_config('request.jwt.claim.sub', v_jordan::text, true);
  v_other := public.request_introduction(v_intro);
  perform set_config('request.jwt.claim.sub', v_blake::text, true);
  perform pg_temp.expect(public.respond_to_introduction(v_other, 'declined') = 'declined', 'the intermediary can decline');
  select body into v_text from public.orbit_messages
  where introduction_id = v_other and recipient_id = v_jordan and kind = 'introduction_declined';
  perform pg_temp.expect(v_text = 'Blake Nguyen isn''t able to make this introduction right now.', 'a declined intermediary tells the requester politely');
  select count(*) into v_count from public.orbit_messages where recipient_id = v_quinn and introduction_id = v_other;
  perform pg_temp.expect(v_count = 0, 'declining before the target is involved does not notify the target');

  execute format('set local role %I', 'authenticated');
  perform set_config('request.jwt.claim.sub', v_jordan::text, true);
  select count(*) into v_count from public.profiles where id = v_quinn;
  perform pg_temp.expect(v_count = 0, 'a declined introduction does not reveal the target profile');
  execute format('set local role %I', v_admin);

  select recommendation.id into v_intro
  from public.recommendations recommendation
  where recommendation.recipient_id = v_alex and recommendation.counterpart_id = v_skye and recommendation.kind = 'warm_introduction';
  perform set_config('request.jwt.claim.sub', v_alex::text, true);
  v_other := public.request_introduction(v_intro);
  perform set_config('request.jwt.claim.sub', v_drew::text, true);
  perform public.respond_to_introduction(v_other, 'accepted');
  perform set_config('request.jwt.claim.sub', v_skye::text, true);
  perform pg_temp.expect(public.respond_to_introduction(v_other, 'declined') = 'declined', 'the target can decline');
  select body into v_text from public.orbit_messages
  where introduction_id = v_other and recipient_id = v_alex and kind = 'introduction_declined';
  perform pg_temp.expect(v_text = 'Skye Rahman isn''t available to meet right now.', 'a declined target tells the requester politely');
  select count(*) into v_count from public.orbit_messages
  where introduction_id = v_other and kind = 'introduction_declined' and recipient_id <> v_alex;
  perform pg_temp.expect(v_count = 0, 'only the requester is notified when the target declines');

  select exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'orbit_messages'
  ) and exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'recommendations'
  ) and exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'introduction_requests'
  ) into v_bool;
  perform pg_temp.expect(v_bool, 'recommendation rows are published for realtime');

  select exists (
    select 1 from public.recommendation_jobs job
    join public.events event on event.id = job.event_id
    where event.slug = 'hackai-2026'
  ) into v_bool;
  perform pg_temp.expect(v_bool, 'unrelated live events keep their queued work');

  begin
    insert into public.introduction_requests (event_id, requester_id, intermediary_id, target_id, reason)
    values (v_lab, v_noor, v_noor, v_james, 'Noor wants to meet James.');
    raise exception 'self introduction should fail';
  exception when check_violation then
    null;
  end;
  perform pg_temp.expect(true, 'a person cannot request an introduction to themselves');

  perform pg_temp.expect(
    not ('finance' = any (public.taxonomy_ids())),
    'finance is no longer an accepted topic'
  );
  perform pg_temp.expect(
    public.normalize_topics(array['legal', 'finance', 'mentees', 'legal']) = array['legal'],
    'submissions ignore the retired finance id and keep the other selection'
  );
  perform pg_temp.expect(
    public.canonical_topics(array['finance', 'legal']) = array['legal'],
    'matching ignores a stored finance id'
  );
  perform pg_temp.expect(
    public.topic_offering_label('finance') is null and public.topic_seeking_label('finance') is null,
    'the retired finance id has no labels'
  );
  perform pg_temp.expect(
    public.topic_offering_label('entrepreneurial-experience') = 'Entrepreneurial experience'
    and public.topic_seeking_label('entrepreneurial-experience') = 'Entrepreneurs'
    and public.topic_rank('entrepreneurial-experience') = 20,
    'the entrepreneur pairing keeps its id and offering label'
  );
  perform pg_temp.expect(
    public.topic_offering_label('sales-development') = 'Sales & business development'
    and public.topic_seeking_label('legal') = 'Legal professionals'
    and public.topic_rank('legal') = 17,
    'neighboring taxonomy options keep their labels and ranks'
  );

  insert into public.events (slug, name, starts_at, ends_at, status)
  values (
    'orbit-recommendation-finance',
    'Recommendation Finance',
    timestamptz '2026-12-01 00:00:00+00',
    timestamptz '2026-12-31 23:59:59+00',
    'live'
  );
  select id into v_intro from public.events where slug = 'orbit-recommendation-finance';
  v_offer := pg_temp.person('Legacy Finance', 'orbit-test-finance-legacy');
  perform set_config('request.jwt.claim.sub', v_offer::text, true);
  perform public.join_event(
    'orbit-recommendation-finance',
    'explorer',
    array['finance', 'legal'],
    array['finance', 'software-development']
  );
  select offering = array['legal'] and seeking = array['software-development'] into v_bool
  from public.event_attendees
  where event_id = v_intro and user_id = v_offer;
  perform pg_temp.expect(v_bool, 'joining drops finance and stores the remaining topics');

  v_other := pg_temp.person('Avery Cole', 'orbit-test-avery-cole');
  perform pg_temp.attend(v_other, v_intro, 'artist', 'artist-1', array['legal', 'finance'], array['software-development']);
  v_pat := pg_temp.person('Blair Cole', 'orbit-test-blair-cole');
  perform pg_temp.attend(v_pat, v_intro, 'artist', 'artist-2', array['software-development', 'finance'], array['legal', 'finance']);
  perform pg_temp.attend(
    pg_temp.person('Evan Moss', 'orbit-test-evan-moss'),
    v_intro, 'artist', 'artist-3', array['finance'], array['finance']
  );
  perform pg_temp.attend(
    pg_temp.person('Fran Moss', 'orbit-test-fran-moss'),
    v_intro, 'artist', 'artist-4', array['finance'], array['finance']
  );
  perform public.generate_event_recommendations(v_intro);
  select kind, offering_topic, seeking_topic into v_text, v_body, v_link
  from public.recommendations
  where event_id = v_intro and recipient_id = v_other and subject_id = v_pat and active;
  perform pg_temp.expect(
    v_text = 'reciprocal' and v_body = 'software-development' and v_link = 'legal',
    'a finance overlap does not replace the remaining reciprocal match'
  );
  select count(*) into v_count
  from public.recommendations
  where event_id = v_intro
    and active
    and (offering_topic = 'finance' or seeking_topic = 'finance');
  perform pg_temp.expect(v_count = 0, 'no active recommendation is based on finance');
  select count(*) into v_count
  from public.recommendations recommendation
  join public.profiles recipient on recipient.id = recommendation.recipient_id
  join public.profiles subject on subject.id = recommendation.subject_id
  where recommendation.event_id = v_intro
    and recommendation.active
    and recipient.linkedin_url like '%orbit-test-evan-moss%'
    and subject.linkedin_url like '%orbit-test-fran-moss%';
  perform pg_temp.expect(v_count = 0, 'people who only overlap on finance are not matched');

  delete from auth.users
  where id in (
    v_noor, v_sam, v_riley, v_alex, v_casey, v_jordan, v_blake, v_drew,
    v_james, v_morgan, v_quinn, v_skye, v_pat, v_offer, v_other
  ) or id in (
    select user_id from public.event_attendees where event_id = v_cap and user_id <> v_pat
  ) or id in (
    select id from public.profiles
    where linkedin_url like '%orbit-test-evan-moss%'
      or linkedin_url like '%orbit-test-fran-moss%'
      or linkedin_url like '%orbit-test-finance-legacy%'
      or linkedin_url like '%orbit-test-avery-cole%'
      or linkedin_url like '%orbit-test-blair-cole%'
  );
  delete from public.events where id in (v_past, v_bridge, v_lab, v_cap, v_intro);
  perform pg_temp.expect(
    not exists (select 1 from public.events where slug like 'orbit-recommendation-%'),
    'the isolated events are removed'
  );

  raise notice 'all recommendation tests passed';
end;
$test$;
