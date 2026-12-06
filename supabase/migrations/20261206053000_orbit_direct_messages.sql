-- Private messages between two attendees.
-- A conversation is not a connection and never writes the social graph.
-- History stays with the pair across events. Sending still requires shared attendance.

create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  user_low uuid not null references public.profiles (id) on delete cascade,
  user_high uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint conversations_ordered_check check (user_low < user_high),
  constraint conversations_pair_unique unique (user_low, user_high)
);

create table public.direct_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  sender_id uuid not null references public.profiles (id) on delete cascade,
  recipient_id uuid not null references public.profiles (id) on delete cascade,
  event_id uuid references public.events (id) on delete set null,
  body text not null,
  created_at timestamptz not null default now(),
  constraint direct_messages_people_check check (sender_id <> recipient_id),
  constraint direct_messages_body_check check (char_length(btrim(body)) between 1 and 1000)
);

create table public.conversation_reads (
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key (conversation_id, user_id)
);

create table public.blocks (
  blocker_id uuid not null references public.profiles (id) on delete cascade,
  blocked_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  constraint blocks_distinct_check check (blocker_id <> blocked_id)
);

create table public.message_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.profiles (id) on delete cascade,
  reported_id uuid not null references public.profiles (id) on delete cascade,
  conversation_id uuid references public.conversations (id) on delete set null,
  message_id uuid references public.direct_messages (id) on delete set null,
  reason text not null,
  created_at timestamptz not null default now(),
  constraint message_reports_people_check check (reporter_id <> reported_id),
  constraint message_reports_reason_check check (char_length(btrim(reason)) between 1 and 500)
);

create unique index message_reports_once_idx
  on public.message_reports (reporter_id, message_id)
  where message_id is not null;

create index direct_messages_conversation_idx
  on public.direct_messages (conversation_id, created_at desc, id desc);
create index direct_messages_recipient_idx
  on public.direct_messages (recipient_id, created_at desc);
create index direct_messages_sender_idx
  on public.direct_messages (sender_id, created_at desc);
create index blocks_blocked_idx on public.blocks (blocked_id);
create index message_reports_reporter_idx on public.message_reports (reporter_id, created_at desc);

create or replace function public.shares_attendance(peer uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select auth.uid() is not null
    and peer is not null
    and peer <> auth.uid()
    and exists (
      select 1
      from public.event_attendees mine
      join public.event_attendees theirs
        on theirs.event_id = mine.event_id
       and theirs.user_id = peer
      where mine.user_id = auth.uid()
    )
$$;

create or replace function public.direct_messages_guard()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if auth.uid() is null or new.sender_id is distinct from auth.uid() then
    raise exception 'you can only send as yourself';
  end if;
  if not exists (
    select 1
    from public.conversations
    where id = new.conversation_id
      and auth.uid() in (user_low, user_high)
      and new.recipient_id in (user_low, user_high)
      and new.recipient_id <> auth.uid()
  ) then
    raise exception 'conversation not found';
  end if;
  return new;
end;
$$;

create trigger direct_messages_guard
before insert on public.direct_messages
for each row execute function public.direct_messages_guard();

create or replace function public.open_conversation(p_peer uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_low uuid;
  v_high uuid;
  v_id uuid;
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;
  if p_peer is null or p_peer = auth.uid() then
    raise exception 'you cannot message yourself';
  end if;

  v_low := least(auth.uid(), p_peer);
  v_high := greatest(auth.uid(), p_peer);

  select id into v_id
  from public.conversations
  where user_low = v_low and user_high = v_high;

  if v_id is not null then
    return v_id;
  end if;

  if exists (
    select 1 from public.blocks
    where blocker_id = auth.uid() and blocked_id = p_peer
  ) then
    raise exception 'you blocked this person';
  end if;
  if not public.shares_attendance(p_peer) or exists (
    select 1 from public.blocks
    where blocker_id = p_peer and blocked_id = auth.uid()
  ) then
    raise exception 'you can only message someone you have shared an event with';
  end if;

  insert into public.conversations (user_low, user_high)
  values (v_low, v_high)
  on conflict (user_low, user_high) do nothing
  returning id into v_id;

  if v_id is null then
    select id into v_id
    from public.conversations
    where user_low = v_low and user_high = v_high;
  end if;
  return v_id;
end;
$$;

create or replace function public.send_direct_message(
  p_conversation uuid,
  p_body text,
  p_event uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_body text := btrim(coalesce(p_body, ''));
  v_low uuid;
  v_high uuid;
  v_peer uuid;
  v_event uuid;
  v_recent integer;
  v_id uuid;
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;
  if v_body = '' then
    raise exception 'message is empty';
  end if;
  if char_length(v_body) > 1000 then
    raise exception 'message is too long';
  end if;

  perform pg_advisory_xact_lock(hashtext(auth.uid()::text));

  select user_low, user_high into v_low, v_high
  from public.conversations
  where id = p_conversation
  for update;

  if v_low is null or auth.uid() not in (v_low, v_high) then
    raise exception 'conversation not found';
  end if;
  v_peer := case when v_low = auth.uid() then v_high else v_low end;

  if exists (
    select 1 from public.blocks
    where blocker_id = auth.uid() and blocked_id = v_peer
  ) then
    raise exception 'you blocked this person';
  end if;
  if not public.shares_attendance(v_peer) or exists (
    select 1 from public.blocks
    where blocker_id = v_peer and blocked_id = auth.uid()
  ) then
    raise exception 'you can only message someone you have shared an event with';
  end if;

  select count(*) into v_recent
  from public.direct_messages
  where sender_id = auth.uid()
    and created_at > now() - interval '1 minute';
  if v_recent >= 20 then
    raise exception 'slow down';
  end if;

  if exists (
    select 1
    from public.direct_messages
    where conversation_id = p_conversation
      and sender_id = auth.uid()
      and body = v_body
      and created_at > now() - interval '3 seconds'
  ) then
    raise exception 'duplicate message';
  end if;

  if p_event is not null and exists (
    select 1
    from public.event_attendees mine
    join public.event_attendees theirs
      on theirs.event_id = mine.event_id
     and theirs.user_id = v_peer
    where mine.user_id = auth.uid()
      and mine.event_id = p_event
  ) then
    v_event := p_event;
  end if;

  insert into public.direct_messages (conversation_id, sender_id, recipient_id, event_id, body)
  values (p_conversation, auth.uid(), v_peer, v_event, v_body)
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.list_direct_conversations(p_event uuid default null)
returns table (
  id uuid,
  peer_id uuid,
  peer_name text,
  peer_archetype text,
  latest_id uuid,
  latest_body text,
  latest_at timestamptz,
  latest_sender_id uuid,
  unread boolean,
  you_blocked boolean
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;
  return query
  with mine as (
    select
      conversation.id,
      case
        when conversation.user_low = auth.uid() then conversation.user_high
        else conversation.user_low
      end as peer_id,
      conversation.created_at
    from public.conversations conversation
    where auth.uid() in (conversation.user_low, conversation.user_high)
  )
  select
    mine.id,
    mine.peer_id,
    profile.full_name,
    (
      select attendance.archetype
      from public.event_attendees self_row
      join public.event_attendees attendance
        on attendance.event_id = self_row.event_id
       and attendance.user_id = mine.peer_id
      where self_row.user_id = auth.uid()
      order by (attendance.event_id = p_event) desc, attendance.joined_at desc
      limit 1
    ),
    latest.id,
    latest.body,
    latest.created_at,
    latest.sender_id,
    coalesce(
      latest.sender_id <> auth.uid()
      and (read_state.read_at is null or latest.created_at > read_state.read_at),
      false
    ),
    exists (
      select 1
      from public.blocks
      where blocker_id = auth.uid()
        and blocked_id = mine.peer_id
    )
  from mine
  join public.profiles profile on profile.id = mine.peer_id
  left join lateral (
    select message.id, message.body, message.created_at, message.sender_id
    from public.direct_messages message
    where message.conversation_id = mine.id
    order by message.created_at desc, message.id desc
    limit 1
  ) latest on true
  left join public.conversation_reads read_state
    on read_state.conversation_id = mine.id
   and read_state.user_id = auth.uid()
  order by coalesce(latest.created_at, mine.created_at) desc, mine.id desc;
end;
$$;

create or replace function public.list_direct_messages(
  p_conversation uuid,
  p_limit integer default 80
)
returns table (
  id uuid,
  sender_id uuid,
  body text,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_limit integer := least(greatest(coalesce(p_limit, 80), 1), 100);
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;
  if not exists (
    select 1
    from public.conversations conversation
    where conversation.id = p_conversation
      and auth.uid() in (conversation.user_low, conversation.user_high)
  ) then
    raise exception 'conversation not found';
  end if;
  return query
  select message.id, message.sender_id, message.body, message.created_at
  from (
    select direct.id, direct.sender_id, direct.body, direct.created_at
    from public.direct_messages direct
    where direct.conversation_id = p_conversation
    order by direct.created_at desc, direct.id desc
    limit v_limit
  ) message
  order by message.created_at asc, message.id asc;
end;
$$;

create or replace function public.mark_conversation_read(p_conversation uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;
  if not exists (
    select 1
    from public.conversations
    where id = p_conversation
      and auth.uid() in (user_low, user_high)
  ) then
    raise exception 'conversation not found';
  end if;
  insert into public.conversation_reads (conversation_id, user_id, read_at)
  values (p_conversation, auth.uid(), now())
  on conflict (conversation_id, user_id) do update
  set read_at = excluded.read_at;
end;
$$;

create or replace function public.block_person(p_peer uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;
  if p_peer is null or p_peer = auth.uid() then
    raise exception 'you cannot block yourself';
  end if;
  if not public.shares_attendance(p_peer) and not exists (
    select 1
    from public.conversations
    where user_low = least(auth.uid(), p_peer)
      and user_high = greatest(auth.uid(), p_peer)
  ) then
    raise exception 'you can only block someone you have shared an event with';
  end if;
  insert into public.blocks (blocker_id, blocked_id)
  values (auth.uid(), p_peer)
  on conflict do nothing;
end;
$$;

create or replace function public.unblock_person(p_peer uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;
  delete from public.blocks
  where blocker_id = auth.uid()
    and blocked_id = p_peer;
end;
$$;

create or replace function public.report_person(
  p_peer uuid,
  p_conversation uuid,
  p_message uuid,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_reason text := btrim(coalesce(p_reason, ''));
  v_recent integer;
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;
  if p_peer is null or p_peer = auth.uid() then
    raise exception 'you cannot report yourself';
  end if;
  if v_reason = '' then
    raise exception 'tell orbit what happened';
  end if;
  if char_length(v_reason) > 500 then
    raise exception 'report is too long';
  end if;
  if p_conversation is null or not exists (
    select 1
    from public.conversations
    where id = p_conversation
      and auth.uid() in (user_low, user_high)
      and p_peer in (user_low, user_high)
  ) then
    raise exception 'conversation not found';
  end if;
  if p_message is not null and not exists (
    select 1
    from public.direct_messages
    where id = p_message
      and conversation_id = p_conversation
      and sender_id = p_peer
  ) then
    raise exception 'message not found';
  end if;

  select count(*) into v_recent
  from public.message_reports
  where reporter_id = auth.uid()
    and created_at > now() - interval '1 hour';
  if v_recent >= 5 then
    raise exception 'slow down';
  end if;

  insert into public.message_reports (reporter_id, reported_id, conversation_id, message_id, reason)
  values (auth.uid(), p_peer, p_conversation, p_message, v_reason);
exception
  when unique_violation then
    raise exception 'you already reported that message';
end;
$$;

drop function public.mark_orbit_messages_read();

create or replace function public.mark_orbit_messages_read(p_kinds text[] default null)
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
    and read_at is null
    and (p_kinds is null or kind = any(p_kinds));
end;
$$;

alter table public.conversations enable row level security;
alter table public.direct_messages enable row level security;
alter table public.conversation_reads enable row level security;
alter table public.blocks enable row level security;
alter table public.message_reports enable row level security;

alter table public.conversations force row level security;
alter table public.direct_messages force row level security;
alter table public.conversation_reads force row level security;
alter table public.blocks force row level security;
alter table public.message_reports force row level security;

create policy conversations_select on public.conversations
for select to authenticated
using ((select auth.uid()) in (user_low, user_high));

create policy direct_messages_select on public.direct_messages
for select to authenticated
using (
  (select auth.uid()) in (sender_id, recipient_id)
  and exists (
    select 1
    from public.conversations
    where conversations.id = direct_messages.conversation_id
      and (select auth.uid()) in (conversations.user_low, conversations.user_high)
  )
);

create policy conversation_reads_select on public.conversation_reads
for select to authenticated
using (user_id = (select auth.uid()));

create policy blocks_select on public.blocks
for select to authenticated
using (blocker_id = (select auth.uid()));

create policy message_reports_select on public.message_reports
for select to authenticated
using (reporter_id = (select auth.uid()));

revoke all on table public.conversations from public, anon, authenticated;
revoke all on table public.direct_messages from public, anon, authenticated;
revoke all on table public.conversation_reads from public, anon, authenticated;
revoke all on table public.blocks from public, anon, authenticated;
revoke all on table public.message_reports from public, anon, authenticated;

grant select on table public.conversations to authenticated;
grant select on table public.direct_messages to authenticated;
grant select on table public.conversation_reads to authenticated;
grant select on table public.blocks to authenticated;
grant select on table public.message_reports to authenticated;

revoke all on function public.shares_attendance(uuid) from public, anon, authenticated;
revoke all on function public.direct_messages_guard() from public, anon, authenticated;
revoke all on function public.open_conversation(uuid) from public, anon, authenticated;
revoke all on function public.send_direct_message(uuid, text, uuid) from public, anon, authenticated;
revoke all on function public.list_direct_conversations(uuid) from public, anon, authenticated;
revoke all on function public.list_direct_messages(uuid, integer) from public, anon, authenticated;
revoke all on function public.mark_conversation_read(uuid) from public, anon, authenticated;
revoke all on function public.block_person(uuid) from public, anon, authenticated;
revoke all on function public.unblock_person(uuid) from public, anon, authenticated;
revoke all on function public.report_person(uuid, uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.mark_orbit_messages_read(text[]) from public, anon, authenticated;

grant execute on function public.open_conversation(uuid) to authenticated;
grant execute on function public.send_direct_message(uuid, text, uuid) to authenticated;
grant execute on function public.list_direct_conversations(uuid) to authenticated;
grant execute on function public.list_direct_messages(uuid, integer) to authenticated;
grant execute on function public.mark_conversation_read(uuid) to authenticated;
grant execute on function public.block_person(uuid) to authenticated;
grant execute on function public.unblock_person(uuid) to authenticated;
grant execute on function public.report_person(uuid, uuid, uuid, text) to authenticated;
grant execute on function public.mark_orbit_messages_read(text[]) to authenticated;

alter table public.direct_messages replica identity full;

alter publication supabase_realtime add table public.direct_messages;

notify pgrst, 'reload schema';
