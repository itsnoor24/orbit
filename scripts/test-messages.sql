-- Isolated direct-message checks. This runs against a throwaway database.
-- It never touches a hosted project.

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

create or replace function pg_temp.person(p_name text, p_slug text)
returns uuid
language plpgsql
as $$
declare
  v_id uuid := gen_random_uuid();
begin
  insert into auth.users (id) values (v_id);
  insert into public.profiles (id, full_name, occupation, bio, linkedin_url)
  values (v_id, p_name, 'Test attendee', 'Here for the gathering.', 'https://www.linkedin.com/in/' || p_slug);
  return v_id;
end;
$$;

create or replace function pg_temp.attend(
  p_user uuid,
  p_event uuid,
  p_archetype text,
  p_slot text
)
returns void
language plpgsql
as $$
begin
  perform set_config('request.jwt.claim.sub', p_user::text, true);
  insert into public.event_attendees (
    event_id, user_id, archetype, offering, seeking, cluster_id, spawn_slot_id
  ) values (
    p_event, p_user, p_archetype, '{}', '{}', p_archetype, p_slot
  );
end;
$$;

do $test$
declare
  v_admin text := current_user;
  v_lab uuid;
  v_bridge uuid;
  v_other uuid;
  v_noor uuid;
  v_sam uuid;
  v_riley uuid;
  v_outsider uuid;
  v_conversation uuid;
  v_pair uuid;
  v_again uuid;
  v_message uuid;
  v_peer uuid;
  v_event uuid;
  v_count bigint;
  v_bool boolean;
  v_text text;
  v_archetype text;
begin
  insert into public.events (slug, name, starts_at, ends_at, status)
  values
    ('orbit-message-lab', 'Message Lab', timestamptz '2026-12-01 00:00:00+00', timestamptz '2026-12-31 23:59:59+00', 'live'),
    ('orbit-message-bridge', 'Message Bridge', timestamptz '2026-11-01 00:00:00+00', timestamptz '2026-11-02 00:00:00+00', 'ended'),
    ('orbit-message-other', 'Message Other', timestamptz '2026-12-01 00:00:00+00', timestamptz '2026-12-31 23:59:59+00', 'live');
  select id into v_lab from public.events where slug = 'orbit-message-lab';
  select id into v_bridge from public.events where slug = 'orbit-message-bridge';
  select id into v_other from public.events where slug = 'orbit-message-other';

  v_noor := pg_temp.person('Noor Abbas', 'orbit-message-noor');
  v_sam := pg_temp.person('Sam Lee', 'orbit-message-sam');
  v_riley := pg_temp.person('Riley Chen', 'orbit-message-riley');
  v_outsider := pg_temp.person('Casey Diaz', 'orbit-message-casey');
  perform pg_temp.attend(v_noor, v_lab, 'builder', 'builder-1');
  perform pg_temp.attend(v_sam, v_lab, 'artist', 'artist-1');
  perform pg_temp.attend(v_riley, v_lab, 'explorer', 'explorer-1');
  perform pg_temp.attend(v_outsider, v_other, 'connector', 'connector-1');
  perform pg_temp.attend(v_noor, v_bridge, 'builder', 'builder-1');
  perform pg_temp.attend(v_sam, v_bridge, 'artist', 'artist-1');

  execute format('set local role %I', 'authenticated');
  perform set_config('request.jwt.claim.sub', v_noor::text, true);
  begin
    perform public.open_conversation(v_noor);
    raise exception 'self message should fail';
  exception when others then
    if sqlerrm not like '%yourself%' then raise; end if;
  end;
  perform pg_temp.expect(true, 'you cannot message yourself');

  perform set_config('request.jwt.claim.sub', v_outsider::text, true);
  begin
    perform public.open_conversation(v_noor);
    raise exception 'outsider should fail';
  exception when others then
    if sqlerrm not like '%shared an event%' then raise; end if;
  end;
  perform pg_temp.expect(true, 'someone from another event cannot start a conversation');

  perform set_config('request.jwt.claim.sub', v_noor::text, true);
  v_conversation := public.open_conversation(v_sam);
  perform set_config('request.jwt.claim.sub', v_sam::text, true);
  v_again := public.open_conversation(v_noor);
  perform pg_temp.expect(v_conversation = v_again, 'the same pair shares one conversation');

  execute format('set local role %I', v_admin);
  select count(*) into v_count from public.conversations where user_low = least(v_noor, v_sam) and user_high = greatest(v_noor, v_sam);
  perform pg_temp.expect(v_count = 1, 'opening twice does not duplicate the conversation');
  select count(*) into v_count from public.connections;
  perform pg_temp.expect(v_count = 0, 'a conversation does not create a connection');
  begin
    insert into public.conversations (user_low, user_high)
    values (least(v_noor, v_sam), greatest(v_noor, v_sam));
    raise exception 'duplicate pair should fail';
  exception when unique_violation then
    null;
  end;
  perform pg_temp.expect(true, 'the pair constraint rejects a second conversation');

  execute format('set local role %I', 'authenticated');
  perform set_config('request.jwt.claim.sub', v_noor::text, true);
  begin
    perform public.send_direct_message(v_conversation, '   ', v_lab);
    raise exception 'blank should fail';
  exception when others then
    if sqlerrm not like '%empty%' then raise; end if;
  end;
  perform pg_temp.expect(true, 'an empty message is rejected');
  begin
    perform public.send_direct_message(v_conversation, repeat('a', 1001), v_lab);
    raise exception 'long should fail';
  exception when others then
    if sqlerrm not like '%too long%' then raise; end if;
  end;
  perform pg_temp.expect(true, 'a message over 1000 characters is rejected');

  v_message := public.send_direct_message(v_conversation, ' hello ', v_lab);
  begin
    perform public.send_direct_message(v_conversation, 'hello', v_lab);
    raise exception 'duplicate should fail';
  exception when others then
    if sqlerrm not like '%duplicate%' then raise; end if;
  end;
  perform pg_temp.expect(true, 'the same message cannot be sent twice in a moment');

  execute format('set local role %I', v_admin);
  select body, recipient_id, sender_id, event_id
  into v_text, v_peer, v_again, v_event
  from public.direct_messages where id = v_message;
  perform pg_temp.expect(v_text = 'hello' and v_peer = v_sam and v_again = v_noor and v_event = v_lab, 'the sender, recipient, trimmed body, and event are stored');

  execute format('set local role %I', 'authenticated');
  perform set_config('request.jwt.claim.sub', v_sam::text, true);
  select unread, peer_name, peer_archetype
  into v_bool, v_text, v_archetype
  from public.list_direct_conversations(v_lab)
  where peer_id = v_noor;
  perform pg_temp.expect(v_bool and v_text = 'Noor Abbas' and v_archetype = 'builder', 'the recipient sees an unread conversation with the sender character');
  select count(*) into v_count from public.list_direct_messages(v_conversation);
  perform pg_temp.expect(v_count = 1, 'the recipient can read the message');
  perform public.mark_conversation_read(v_conversation);
  select unread into v_bool from public.list_direct_conversations(v_lab) where peer_id = v_noor;
  perform pg_temp.expect(v_bool = false, 'opening the conversation clears the unread indicator');

  perform set_config('request.jwt.claim.sub', v_noor::text, true);
  select unread into v_bool from public.list_direct_conversations(v_lab) where peer_id = v_sam;
  perform pg_temp.expect(v_bool = false, 'a message you sent is not unread');
  select count(*) into v_count from public.list_direct_messages(v_conversation);
  perform pg_temp.expect(v_count = 1, 'the message is still there on the next read');

  perform public.send_direct_message(v_conversation, 'see you at the bridge', v_bridge);
  execute format('set local role %I', v_admin);
  select count(*) into v_count from public.direct_messages where conversation_id = v_conversation;
  perform pg_temp.expect(v_count = 2, 'messages from two events stay in the same conversation');
  select count(distinct event_id) into v_count from public.direct_messages where conversation_id = v_conversation;
  perform pg_temp.expect(v_count = 2, 'each message keeps the event it was sent from');

  execute format('set local role %I', 'authenticated');
  perform set_config('request.jwt.claim.sub', v_noor::text, true);
  for v_count in 3..20 loop
    perform public.send_direct_message(v_conversation, 'note ' || v_count::text, v_lab);
  end loop;
  begin
    perform public.send_direct_message(v_conversation, 'note 21', v_lab);
    raise exception 'rate limit should fail';
  exception when others then
    if sqlerrm not like '%slow down%' then raise; end if;
  end;
  perform pg_temp.expect(true, 'more than 20 messages in a minute are rejected');

  perform set_config('request.jwt.claim.sub', v_outsider::text, true);
  select count(*) into v_count from public.direct_messages;
  perform pg_temp.expect(v_count = 0, 'someone outside the conversation cannot read the messages');
  select count(*) into v_count from public.conversations;
  perform pg_temp.expect(v_count = 0, 'someone outside the conversation cannot see it');
  begin
    perform public.list_direct_messages(v_conversation);
    raise exception 'outsider list should fail';
  exception when others then
    if sqlerrm not like '%not found%' then raise; end if;
  end;
  perform pg_temp.expect(true, 'listing another pair fails');
  begin
    perform public.send_direct_message(v_conversation, 'intrusion', v_lab);
    raise exception 'outsider send should fail';
  exception when others then
    if sqlerrm not like '%not found%' then raise; end if;
  end;
  perform pg_temp.expect(true, 'sending into another pair fails');
  begin
    insert into public.direct_messages (conversation_id, sender_id, recipient_id, body)
    values (v_conversation, v_outsider, v_noor, 'forged');
    raise exception 'direct insert should fail';
  exception when insufficient_privilege then
    null;
  end;
  perform pg_temp.expect(true, 'clients cannot insert messages directly');

  perform set_config('request.jwt.claim.sub', v_sam::text, true);
  v_pair := public.open_conversation(v_riley);
  v_message := public.send_direct_message(v_pair, 'ping', v_lab);
  perform set_config('request.jwt.claim.sub', v_riley::text, true);
  perform public.block_person(v_sam);
  perform set_config('request.jwt.claim.sub', v_sam::text, true);
  begin
    perform public.send_direct_message(v_pair, 'after block', v_lab);
    raise exception 'blocked send should fail';
  exception when others then
    if sqlerrm like '%you blocked this person%' then
      raise exception 'a block is not revealed to the other person';
    end if;
    if sqlerrm not like '%shared an event%' then raise; end if;
  end;
  perform pg_temp.expect(true, 'a blocked person cannot send, and is not told they were blocked');
  select count(*) into v_count from public.list_direct_messages(v_pair);
  perform pg_temp.expect(v_count = 1, 'blocking keeps the existing messages');
  select count(*) into v_count from public.blocks;
  perform pg_temp.expect(v_count = 0, 'the blocked person cannot see the block row');

  perform set_config('request.jwt.claim.sub', v_riley::text, true);
  begin
    perform public.send_direct_message(v_pair, 'from the blocker', v_lab);
    raise exception 'blocker send should fail';
  exception when others then
    if sqlerrm not like '%you blocked this person%' then raise; end if;
  end;
  perform pg_temp.expect(true, 'the blocker cannot send until they unblock');
  select you_blocked into v_bool from public.list_direct_conversations(v_lab) where peer_id = v_sam;
  perform pg_temp.expect(v_bool, 'the blocker can see that they blocked this person');
  select count(*) into v_count from public.list_direct_messages(v_pair);
  perform pg_temp.expect(v_count = 1, 'the blocker still has the history');
  perform public.report_person(v_sam, v_pair, v_message, 'Unwanted message');
  begin
    perform public.report_person(v_sam, v_pair, v_message, 'Unwanted message');
    raise exception 'duplicate report should fail';
  exception when others then
    if sqlerrm not like '%already reported%' then raise; end if;
  end;
  perform pg_temp.expect(true, 'the same message cannot be reported twice');
  select count(*) into v_count from public.message_reports;
  perform pg_temp.expect(v_count = 1, 'the reporter can see their report');

  perform set_config('request.jwt.claim.sub', v_sam::text, true);
  select count(*) into v_count from public.message_reports;
  perform pg_temp.expect(v_count = 0, 'the reported person cannot read the report');
  perform set_config('request.jwt.claim.sub', v_outsider::text, true);
  select count(*) into v_count from public.message_reports;
  perform pg_temp.expect(v_count = 0, 'someone outside the conversation cannot read the report');

  perform set_config('request.jwt.claim.sub', v_riley::text, true);
  perform public.unblock_person(v_sam);
  perform set_config('request.jwt.claim.sub', v_sam::text, true);
  perform public.send_direct_message(v_pair, 'pong', v_lab);
  perform pg_temp.expect(true, 'unblocking lets messages through again');

  perform set_config('request.jwt.claim.sub', v_noor::text, true);
  select count(*) into v_count from public.direct_messages where conversation_id = v_pair;
  perform pg_temp.expect(v_count = 0, 'another attendee cannot read a private pair');
  begin
    perform public.shares_attendance(v_sam);
    raise exception 'helper should stay private';
  exception when insufficient_privilege then
    null;
  end;
  perform pg_temp.expect(true, 'attendance checks stay on the server');
  perform public.mark_orbit_messages_read();
  perform public.mark_orbit_messages_read(array['recommendation']);
  perform pg_temp.expect(true, 'orbit read state can still be updated for one tab or the whole inbox');

  execute format('set local role %I', v_admin);
  select count(*) into v_count from public.connections;
  perform pg_temp.expect(v_count = 0, 'messages, blocks, and reports do not create connections');
  select count(*) into v_count from public.meetings;
  perform pg_temp.expect(v_count = 0, 'messages do not create meetings');
  select count(*) into v_count from public.direct_messages where conversation_id = v_conversation;
  perform pg_temp.expect(v_count = 20, 'accepted messages stay stored');
  select exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'direct_messages'
  ) into v_bool;
  perform pg_temp.expect(v_bool, 'direct messages are published for realtime');
end;
$test$;
