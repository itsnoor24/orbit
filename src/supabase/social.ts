import { supabase } from './client'

export type DegreeLink = { userId: string; degree: number }

export type MeetingHistoryEntry = {
  connectionId: string
  peerId: string
  eventId: string
  eventSlug: string
  eventName: string
  metAt: string
}

export type Encounter = {
  connectionId: string
  eventId: string
  eventSlug: string
  eventName: string
  metAt: string
}

export async function socialNeighborhood(maxDegree: 1 | 2 | 3 = 1): Promise<DegreeLink[]> {
  const { data, error } = await supabase.rpc('social_neighborhood', { max_degree: maxDegree })
  if (error) throw new Error('Orbit could not read the social graph.')
  return (data ?? []).map((row: { user_id: string; degree: number }) => ({
    userId: row.user_id,
    degree: row.degree,
  }))
}

export async function mutualConnections(peerId: string): Promise<string[]> {
  const { data, error } = await supabase.rpc('mutual_connections', { peer: peerId })
  if (error) throw new Error('Orbit could not read mutual connections.')
  return (data ?? []).map((row: { user_id: string }) => row.user_id)
}

export async function meetingHistory(): Promise<MeetingHistoryEntry[]> {
  const { data, error } = await supabase.rpc('meeting_history')
  if (error) throw new Error('Orbit could not read meeting history.')
  return (data ?? []).map((row: {
    connection_id: string
    peer_id: string
    event_id: string
    event_slug: string
    event_name: string
    met_at: string
  }) => ({
    connectionId: row.connection_id,
    peerId: row.peer_id,
    eventId: row.event_id,
    eventSlug: row.event_slug,
    eventName: row.event_name,
    metAt: row.met_at,
  }))
}

export async function previousEncounters(peerId: string): Promise<Encounter[]> {
  const { data, error } = await supabase.rpc('previous_encounters', { peer: peerId })
  if (error) throw new Error('Orbit could not read previous encounters.')
  return (data ?? []).map((row: {
    connection_id: string
    event_id: string
    event_slug: string
    event_name: string
    met_at: string
  }) => ({
    connectionId: row.connection_id,
    eventId: row.event_id,
    eventSlug: row.event_slug,
    eventName: row.event_name,
    metAt: row.met_at,
  }))
}
