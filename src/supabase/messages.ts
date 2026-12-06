import { archetypes, type Archetype } from '../experience/characterAssets'
import { supabase } from './client'

export type DirectPeer = {
  id: string
  name: string
  archetype: Archetype | null
}

export type DirectConversation = {
  id: string
  peerId: string
  peerName: string
  peerArchetype: Archetype | null
  latestId: string | null
  latestBody: string | null
  latestAt: string | null
  latestSenderId: string | null
  unread: boolean
  youBlocked: boolean
}

export type DirectMessage = {
  id: string
  senderId: string
  body: string
  createdAt: string
}

export async function openConversation(peerId: string) {
  const { data, error } = await supabase.rpc('open_conversation', { p_peer: peerId })
  if (error) throw mapped(error, 'Orbit could not open that conversation.')
  if (typeof data !== 'string') throw new Error('Orbit could not open that conversation.')
  return data
}

export async function sendDirectMessage(conversationId: string, body: string, eventId: string) {
  const { data, error } = await supabase.rpc('send_direct_message', {
    p_conversation: conversationId,
    p_body: body,
    p_event: eventId,
  })
  if (error) throw mapped(error, 'Orbit could not send that message.')
  if (typeof data !== 'string') throw new Error('Orbit could not send that message.')
  return data
}

export async function listDirectConversations(eventId: string) {
  const { data, error } = await supabase.rpc('list_direct_conversations', { p_event: eventId })
  if (error) {
    console.error(error)
    throw new Error('Orbit could not open your messages.')
  }
  return (data ?? []).flatMap(conversationFromRow)
}

export async function listDirectMessages(conversationId: string) {
  const { data, error } = await supabase.rpc('list_direct_messages', { p_conversation: conversationId })
  if (error) throw mapped(error, 'Orbit could not open that conversation.')
  return (data ?? []).flatMap(messageFromRow).sort((a: DirectMessage, b: DirectMessage) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id))
}

export async function markConversationRead(conversationId: string) {
  const { error } = await supabase.rpc('mark_conversation_read', { p_conversation: conversationId })
  if (error) {
    console.error(error)
    throw new Error('Orbit could not update that conversation.')
  }
}

function conversationFromRow(row: {
  id: string
  peer_id: string
  peer_name: string
  peer_archetype: string | null
  latest_id: string | null
  latest_body: string | null
  latest_at: string | null
  latest_sender_id: string | null
  unread: boolean
  you_blocked: boolean
}): DirectConversation[] {
  if (!row?.id || !row.peer_id) return []
  return [{
    id: row.id,
    peerId: row.peer_id,
    peerName: row.peer_name,
    peerArchetype: asArchetype(row.peer_archetype),
    latestId: row.latest_id,
    latestBody: row.latest_body,
    latestAt: row.latest_at,
    latestSenderId: row.latest_sender_id,
    unread: row.unread === true,
    youBlocked: row.you_blocked === true,
  }]
}

function messageFromRow(row: {
  id: string
  sender_id: string
  body: string
  created_at: string
}): DirectMessage[] {
  if (!row?.id || !row.sender_id) return []
  return [{
    id: row.id,
    senderId: row.sender_id,
    body: row.body,
    createdAt: row.created_at,
  }]
}

function asArchetype(value: string | null): Archetype | null {
  return value && value in archetypes ? value as Archetype : null
}

function mapped(error: { message: string }, fallback: string) {
  const message = error.message || fallback
  console.error(message)
  if (/you blocked this person/i.test(message)) return new Error('You blocked this person.')
  if (/message is empty/i.test(message)) return new Error('Write a message before sending.')
  if (/too long/i.test(message)) return new Error('That message is too long.')
  if (/duplicate message/i.test(message)) return new Error('That message was just sent.')
  if (/slow down/i.test(message)) return new Error('Wait a moment before sending more.')
  if (/shared an event/i.test(message)) return new Error('You can message people from an event you both attended.')
  if (/already reported/i.test(message)) return new Error('You already reported that message.')
  if (/tell orbit what happened/i.test(message)) return new Error('Tell Orbit what happened.')
  return new Error(fallback)
}
