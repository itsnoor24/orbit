import { archetypeIds, type Archetype } from '../experience/characterAssets'
import type { Attendee } from '../experience/attendees'
import { linkedInProfileUrl, type OnboardingData } from '../onboarding/data'
import { normalizeTaxonomySelections } from '../onboarding/taxonomy'
import { supabase } from './client'

export type OrbitEvent = {
  id: string
  slug: string
  name: string
  startsAt: string
  endsAt: string
  status: string
}

export type ConnectionEdge = {
  id: string
  userLow: string
  userHigh: string
  initiatedBy: string
  eventId: string
  status: 'pending' | 'confirmed' | 'declined'
}

export type MeetingRecord = {
  connectionId: string
  eventId: string
  metAt: string
}

type ProfileEmbed = {
  full_name: string
  occupation: string
  bio: string | null
  linkedin_url: string
}

const rosterSelect = `
  user_id, archetype, offering, seeking, cluster_id, spawn_slot_id,
  profiles!inner ( full_name, occupation, bio, linkedin_url )
`

export async function getLiveEvent(slug: string): Promise<OrbitEvent | null> {
  const { data, error } = await supabase
    .from('events')
    .select('id, slug, name, starts_at, ends_at, status')
    .eq('slug', slug)
    .maybeSingle()
  if (error) {
    console.error(error)
    throw new Error('Orbit could not open this event.')
  }
  if (!data) return null
  return {
    id: data.id,
    slug: data.slug,
    name: data.name,
    startsAt: data.starts_at,
    endsAt: data.ends_at,
    status: data.status,
  }
}

export async function getProfile(userId: string): Promise<OnboardingData | null> {
  const { data, error } = await supabase
    .from('profiles')
    .select('full_name, occupation, bio, linkedin_url')
    .eq('id', userId)
    .maybeSingle()
  if (error) {
    console.error(error)
    throw new Error('Orbit could not load your profile.')
  }
  if (!data) return null
  return {
    fullName: data.full_name,
    occupation: data.occupation,
    bio: data.bio?.trim() ?? '',
    linkedIn: data.linkedin_url,
    offering: [],
    seeking: [],
    archetype: null,
  }
}

export async function saveProfile(userId: string, data: OnboardingData) {
  const linkedIn = linkedInProfileUrl(data.linkedIn)
  const bio = data.bio.trim()
  if (!bio) throw new Error('Write a short bio.')
  if (!linkedIn) throw new Error('Enter a valid LinkedIn URL.')
  const { error } = await supabase.from('profiles').upsert({
    id: userId,
    full_name: data.fullName.trim(),
    occupation: data.occupation.trim(),
    bio,
    linkedin_url: linkedIn,
  })
  if (error) {
    console.error(error)
    throw new Error('Orbit could not save your profile.')
  }
}

export async function joinEvent(slug: string, data: OnboardingData) {
  if (!data.archetype) throw new Error('Choose your character.')
  const { data: row, error } = await supabase.rpc('join_event', {
    p_slug: slug,
    p_archetype: data.archetype,
    p_offering: data.offering,
    p_seeking: data.seeking,
  })
  if (error) throw mapped(error, 'Orbit could not place you in the garden.')
  const archetype = asArchetype(row?.archetype)
  const clusterId = asArchetype(row?.cluster_id)
  if (!archetype || !clusterId || typeof row?.spawn_slot_id !== 'string') {
    throw new Error('Orbit could not place you in the garden.')
  }
  return {
    archetype,
    clusterId,
    spawnSlotId: row.spawn_slot_id as string,
    opensProp: row.opens_prop === true,
    offering: normalizeTaxonomySelections(row.offering),
    seeking: normalizeTaxonomySelections(row.seeking),
  }
}

export async function loadOwnAttendance(eventId: string, userId: string): Promise<Attendee | null> {
  const { data, error } = await supabase
    .from('event_attendees')
    .select(rosterSelect)
    .eq('event_id', eventId)
    .eq('user_id', userId)
    .maybeSingle()
  if (error) {
    console.error(error)
    throw new Error('Orbit could not load your place in the garden.')
  }
  return data ? attendeeFromRow(data) : null
}

export async function loadRoster(eventId: string): Promise<Attendee[]> {
  const { data, error } = await supabase
    .from('event_attendees')
    .select(rosterSelect)
    .eq('event_id', eventId)
  if (error) {
    console.error(error)
    throw new Error('Orbit could not load the people here.')
  }
  return (data ?? []).flatMap((row) => {
    const person = attendeeFromRow(row)
    return person ? [person] : []
  })
}

export async function loadConnections(): Promise<ConnectionEdge[]> {
  const { data, error } = await supabase
    .from('connections')
    .select('id, user_low, user_high, initiated_by, event_id, status')
  if (error) {
    console.error(error)
    throw new Error('Orbit could not load connections.')
  }
  return (data ?? []).flatMap((row) => {
    if (row.status !== 'pending' && row.status !== 'confirmed' && row.status !== 'declined') return []
    return [{
      id: row.id,
      userLow: row.user_low,
      userHigh: row.user_high,
      initiatedBy: row.initiated_by,
      eventId: row.event_id,
      status: row.status,
    }]
  })
}

export async function loadMeetings(eventId: string): Promise<MeetingRecord[]> {
  const { data, error } = await supabase
    .from('meetings')
    .select('connection_id, event_id, met_at')
    .eq('event_id', eventId)
  if (error) {
    console.error(error)
    throw new Error('Orbit could not load meetings.')
  }
  return (data ?? []).map((row) => ({
    connectionId: row.connection_id,
    eventId: row.event_id,
    metAt: row.met_at,
  }))
}

export async function loadNames(ids: string[]) {
  const unique = [...new Set(ids)]
  if (!unique.length) return new Map<string, string>()
  const { data, error } = await supabase.from('profiles').select('id, full_name').in('id', unique)
  if (error) {
    console.error(error)
    return new Map<string, string>()
  }
  return new Map((data ?? []).map((row) => [row.id as string, row.full_name as string]))
}

export async function meetPerson(eventId: string, peerId: string) {
  const { error } = await supabase.rpc('meet_person', { p_peer: peerId, p_event: eventId })
  if (error) throw mapped(error, 'Orbit could not send that request.')
}

export async function respondToConnection(connectionId: string, decision: 'confirmed' | 'declined') {
  const { error } = await supabase.rpc('respond_to_connection', {
    p_connection: connectionId,
    p_decision: decision,
  })
  if (error) throw mapped(error, 'Orbit could not update that request.')
}

function attendeeFromRow(row: {
  user_id: string
  archetype: string
  offering: string[] | null
  seeking: string[] | null
  cluster_id: string
  spawn_slot_id: string
  profiles: ProfileEmbed | ProfileEmbed[] | null
}): Attendee | null {
  const archetype = asArchetype(row.archetype)
  const clusterId = asArchetype(row.cluster_id)
  const profile = Array.isArray(row.profiles) ? row.profiles[0] : row.profiles
  if (!archetype || !clusterId || !profile || !row.spawn_slot_id) return null
  return {
    id: row.user_id,
    archetype,
    clusterId,
    spawnSlotId: row.spawn_slot_id,
    profile: {
      fullName: profile.full_name,
      occupation: profile.occupation,
      bio: profile.bio?.trim() ?? '',
      linkedIn: profile.linkedin_url,
      offering: normalizeTaxonomySelections(row.offering),
      seeking: normalizeTaxonomySelections(row.seeking),
    },
  }
}

function asArchetype(value: unknown): Archetype | null {
  return archetypeIds.find((id) => id === value) ?? null
}

function mapped(error: { message: string }, fallback: string): Error {
  const message = error.message || fallback
  console.error(message)
  if (/already chosen/i.test(message)) return new Error('Your character for this event is already in the garden.')
  if (/gathering is full/i.test(message)) return new Error('This gathering is full.')
  if (/not open|event not found/i.test(message)) return new Error('This event is not open.')
  if (/complete your profile/i.test(message)) return new Error('Save your profile before entering.')
  if (/invalid topics/i.test(message)) return new Error('Choose topics from the list.')
  if (/only meet people/i.test(message)) return new Error('You can only meet people in this Orbit.')
  if (/only the recipient/i.test(message)) return new Error('Only the other person can respond.')
  if (/cannot connect with yourself/i.test(message)) return new Error('You cannot connect with yourself.')
  if (/no longer pending/i.test(message)) return new Error('This request has already been answered.')
  return new Error(fallback)
}
