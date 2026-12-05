import type { Archetype } from './characterAssets'
import type { OnboardingData } from '../onboarding/data'
import type { Cluster, SpawnSlot } from './spawnSlots'

export const LOCAL_ATTENDEE_ID = 'local'

export type Attendee = {
  id: string
  archetype: Archetype
  profile?: Omit<OnboardingData, 'archetype'>
}

export type PlacedAttendee = Attendee & {
  clusterId: Archetype
  spawnSlotId: string
  slot: SpawnSlot
}

/** Retain occupied slots when a new attendee snapshot arrives. */
export function assignAttendees(
  clusters: ReadonlyMap<Archetype, Cluster>,
  attendees: readonly Attendee[],
  previous: readonly PlacedAttendee[],
): PlacedAttendee[] {
  const retained = new Map(previous.map((attendee) => [attendee.id, attendee]))
  const occupied = new Set<string>()
  const placed = new Map<string, PlacedAttendee>()
  for (const attendee of attendees) {
    const prior = retained.get(attendee.id)
    if (prior?.archetype !== attendee.archetype) continue
    placed.set(attendee.id, prior.profile === attendee.profile ? prior : { ...prior, profile: attendee.profile })
    occupied.add(prior.spawnSlotId)
  }
  for (const attendee of attendees) {
    if (placed.has(attendee.id)) continue
    const cluster = clusters.get(attendee.archetype)
    const slot = cluster?.slots.find((candidate) => !occupied.has(candidate.id))
    if (!slot || !cluster) continue
    occupied.add(slot.id)
    placed.set(attendee.id, { ...attendee, clusterId: cluster.id, spawnSlotId: slot.id, slot })
  }
  return [...placed.values()]
}
