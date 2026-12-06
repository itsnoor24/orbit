import type { PropCluster } from './propClusters'
import type { Archetype } from './characterAssets'
import type { OnboardingData } from '../onboarding/data'
import { CLUSTER_SLOT_CAPACITY, type Cluster, type SpawnSlot } from './spawnSlots'

export type Attendee = {
  id: string
  archetype: Archetype
  profile?: Omit<OnboardingData, 'archetype'>
  clusterId: Archetype
  spawnSlotId: string
}

export type PlacedAttendee = Attendee & {
  slot: SpawnSlot
  prop?: PropCluster
}

export function replacePeople(people: readonly Attendee[]): Attendee[] {
  const unique = new Map<string, Attendee>()
  for (const person of people) unique.set(person.id, person)
  return [...unique.values()]
}

export type ArrivalState = {
  ready: boolean
  seen: ReadonlySet<string>
  dropping: ReadonlySet<string>
}

/** The first snapshot is already in the garden. Later ids play the arrival once. */
export function noteRoster(state: ArrivalState, ids: readonly string[], localId: string): ArrivalState {
  const seen = new Set(state.seen)
  const dropping = new Set(state.dropping)
  if (state.ready) {
    for (const id of ids) {
      if (id !== localId && !seen.has(id)) dropping.add(id)
    }
  }
  const present = new Set(ids)
  for (const id of ids) seen.add(id)
  for (const id of seen) {
    if (!present.has(id)) {
      seen.delete(id)
      dropping.delete(id)
    }
  }
  return { ready: true, seen, dropping }
}

function slotNumber(spawnSlotId: string) {
  return Number(spawnSlotId.slice(spawnSlotId.lastIndexOf('-') + 1))
}

/**
 * Place people on the server-assigned slot. clusterId is the corner they stand in,
 * which can differ from their character once their own corner is full.
 */
export function placeAttendees(
  clusters: ReadonlyMap<Archetype, Cluster>,
  attendees: readonly Attendee[],
): PlacedAttendee[] {
  const placed: PlacedAttendee[] = []
  const seen = new Set<string>()
  for (const attendee of attendees) {
    if (seen.has(attendee.id)) continue
    seen.add(attendee.id)
    const cluster = clusters.get(attendee.clusterId)
    const number = slotNumber(attendee.spawnSlotId)
    if (!cluster || !Number.isInteger(number) || number < 1) continue
    const prop = cluster.props.find(({ slots }) => slots.some(({ id }) => id === attendee.spawnSlotId))
    const slot = number <= CLUSTER_SLOT_CAPACITY
      ? cluster.slots[number - 1]
      : prop?.slots.find(({ id }) => id === attendee.spawnSlotId)
    if (!slot || slot.id !== attendee.spawnSlotId) continue
    placed.push({ ...attendee, slot, prop })
  }
  return placed
}
