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
 * Connectors who joined before campfires keep a courtyard slot number.
 * Stand them at the next open fire so the gathering still appears.
 */
function campfireForLegacyConnector(
  cluster: Cluster,
  attendee: Attendee,
  occupied: Set<string>,
): { prop: PropCluster; slot: SpawnSlot } | undefined {
  const number = slotNumber(attendee.spawnSlotId)
  if (attendee.archetype !== 'connector' || number > CLUSTER_SLOT_CAPACITY) return undefined
  for (const prop of cluster.props) {
    for (const slot of prop.slots) {
      if (occupied.has(slot.id)) continue
      occupied.add(slot.id)
      return { prop, slot }
    }
  }
  return undefined
}

/** Place people on the server-assigned slot. A connector from before campfires stands at an open fire. */
export function placeAttendees(
  clusters: ReadonlyMap<Archetype, Cluster>,
  attendees: readonly Attendee[],
): PlacedAttendee[] {
  const placed: PlacedAttendee[] = []
  const seen = new Set<string>()
  const occupiedFires = new Set(
    attendees
      .filter((attendee) => attendee.archetype === 'connector' && slotNumber(attendee.spawnSlotId) > CLUSTER_SLOT_CAPACITY)
      .map((attendee) => attendee.spawnSlotId),
  )
  for (const attendee of attendees) {
    if (seen.has(attendee.id) || attendee.clusterId !== attendee.archetype) continue
    seen.add(attendee.id)
    const cluster = clusters.get(attendee.clusterId)
    const number = slotNumber(attendee.spawnSlotId)
    if (!cluster || !Number.isInteger(number) || number < 1) continue
    const legacy = campfireForLegacyConnector(cluster, attendee, occupiedFires)
    const prop = legacy?.prop ?? cluster.props.find(({ slots }) => slots.some(({ id }) => id === attendee.spawnSlotId))
    const slot = legacy?.slot ?? (number <= CLUSTER_SLOT_CAPACITY
      ? cluster.slots[number - 1]
      : prop?.slots.find(({ id }) => id === attendee.spawnSlotId))
    if (!slot || (!legacy && slot.id !== attendee.spawnSlotId)) continue
    placed.push({ ...attendee, slot, prop })
  }
  return placed
}
