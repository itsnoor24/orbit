import { archetypeIds, type Archetype } from './characterAssets'
import type { Collider } from './collision'
import { buildPropClusters, type PropCluster } from './propClusters'

export type GroundPosition = [number, number, number]

export type SpawnSlot = {
  id: string
  position: GroundPosition
  yaw: number
  idlePhase: number
}

export type Cluster = {
  id: Archetype
  slots: SpawnSlot[]
  cameraPosition: GroundPosition
  props: PropCluster[]
}

/** Database assigns `archetype-N` in this slot order. Keep in sync with the migration. */
export const CLUSTER_SLOT_CAPACITY = 36

// World-space center of the enlarged cobblestone ring and its fountain hole.
const center = { x: -0.5, z: 0 }
const spacing = 1.48
// Knight bodies are about 1.05 wide. This leaves a gap between capes instead of overlapping them.
const minSeparation = 1.4
// The outer ring still fills first, but a character stands clear of the ivy.
const wallClearance = 1.1
const quadrants: Record<Archetype, [number, number]> = {
  builder: [1, -1],
  artist: [-1, -1],
  explorer: [1, 1],
  connector: [-1, 1],
}

function fromCenter([x, , z]: GroundPosition) {
  return Math.hypot(x - center.x, z - center.z)
}

function standAt(collider: Collider, x: number, z: number): GroundPosition | null {
  const y = collider.spawnGround(x, z) ?? collider.lawnGround(x, z)
  if (y === null || !clearOfWalls(collider, x, z, y)) return null
  return [x, y, z]
}

function clearOfWalls(collider: Collider, x: number, z: number, y: number) {
  for (let i = 0; i < 12; i++) {
    const angle = i * Math.PI / 6
    if (collider.blocked(x, z, x + Math.cos(angle) * wallClearance, z + Math.sin(angle) * wallClearance, y)) {
      return false
    }
  }
  return true
}

/** Spread this ring so the first arrivals occupy it all the way around before the gaps fill. */
function aroundRing(ring: GroundPosition[]) {
  const pool = ring.slice()
  const mid = Math.atan2(pool[0][2] - center.z, pool[0][0] - center.x)
  pool.sort((a, b) => {
    const turn = (position: GroundPosition) => {
      const angle = Math.atan2(position[2] - center.z, position[0] - center.x) - mid
      return Math.atan2(Math.sin(angle), Math.cos(angle))
    }
    return Math.abs(turn(a)) - Math.abs(turn(b))
  })
  const chosen = [pool.shift()!]
  while (pool.length > 0) {
    const separation = (position: GroundPosition) =>
      Math.min(...chosen.map(([x, , z]) => Math.hypot(position[0] - x, position[2] - z)))
    pool.sort((a, b) => separation(b) - separation(a))
    chosen.push(pool.shift()!)
  }
  return chosen
}

export function buildClusters(collider: Collider): Map<Archetype, Cluster> {
  const clusters = new Map<Archetype, Cluster>(archetypeIds.map((id) => {
    const [sideX, sideZ] = quadrants[id]
    const taken: GroundPosition[] = []
    const accept = (x: number, z: number) => {
      if (fromCenter([x, 0, z]) < 2.7) return
      if (taken.some(([px, , pz]) => Math.hypot(px - x, pz - z) < minSeparation)) return
      const position = standAt(collider, x, z)
      if (position) taken.push(position)
    }

    const facing = Math.atan2(sideZ, sideX)
    for (let row = 0; row < 16; row++) {
      for (let col = 0; col < 16; col++) {
        const dx = 1.15 + (col + (row % 2) * 0.5) * spacing
        const dz = 1.15 + row * spacing * Math.sqrt(3) / 2
        if (Math.hypot(dx / 15.2, dz / 10.4) > 1) continue
        accept(center.x + sideX * dx, center.z + sideZ * dz)
      }
    }

    // Extra samples on each circle so the outer ring can fill all the way around, including on grass.
    const arc = Math.PI / 2 - 0.28
    for (let radius = 13.4; radius >= 3.15; radius -= spacing) {
      const steps = Math.max(4, Math.round(radius * arc / spacing))
      for (let step = 0; step < steps; step++) {
        const theta = facing - arc / 2 + arc * ((step + 0.5) / steps)
        for (const nudge of [0, 0.45, -0.45]) {
          const before = taken.length
          accept(center.x + Math.cos(theta) * (radius + nudge), center.z + Math.sin(theta) * (radius + nudge))
          if (taken.length > before) break
        }
      }
    }

    const rings: GroundPosition[][] = []
    for (const position of taken.slice().sort((a, b) => fromCenter(b) - fromCenter(a))) {
      const ring = rings[rings.length - 1]
      if (!ring || fromCenter(ring[0]) - fromCenter(position) > 1.2) rings.push([position])
      else ring.push(position)
    }
    // A tiny pocket against one stretch of wall would put the first two arrivals
    // shoulder to shoulder. Fold it into the next ring so they spread around the outside.
    const spreadRings: GroundPosition[][] = []
    for (const ring of rings) {
      const open = spreadRings[spreadRings.length - 1]
      if (open && open.length < 4) open.push(...ring)
      else spreadRings.push([...ring])
    }
    const positions = spreadRings.flatMap(aroundRing).slice(0, CLUSTER_SLOT_CAPACITY)
    if (positions.length < CLUSTER_SLOT_CAPACITY) {
      throw new Error(`Only ${positions.length} spawn slots for ${id}`)
    }

    let cameraPosition: GroundPosition | null = null
    let bestClearance = 1.15
    for (let radius = 3.4; radius <= 13.2; radius += 0.8) {
      for (let turn = -arc / 2; turn <= arc / 2; turn += 0.16) {
        const x = center.x + Math.cos(facing + turn) * radius
        const z = center.z + Math.sin(facing + turn) * radius
        const y = collider.spawnGround(x, z) ?? collider.lawnGround(x, z)
        if (y === null) continue
        const clearance = Math.min(...positions.map(([px, , pz]) => Math.hypot(px - x, pz - z)))
        if (clearance <= bestClearance) continue
        bestClearance = clearance
        cameraPosition = [x, y, z]
      }
    }
    if (!cameraPosition) throw new Error(`No walkable camera landing for ${id}`)
    const slots: SpawnSlot[] = positions.map((position, index) => {
      const [x, , z] = position
      return {
        id: `${id}-${index + 1}`,
        position,
        yaw: Math.atan2(center.x - x, center.z - z) + Math.sin(index * 2.4) * 0.35,
        idlePhase: (index * 0.71) % 3,
      }
    })
    return [id, { id, slots, cameraPosition, props: [] }]
  }))
  const reserved = [...clusters.values()].flatMap(({ cameraPosition, slots }) =>
    [cameraPosition, ...slots.slice(0, CLUSTER_SLOT_CAPACITY).map((slot) => slot.position)])
  const blocked: GroundPosition[] = []
  for (const cluster of clusters.values()) {
    cluster.props = buildPropClusters(cluster.id, collider, reserved, blocked)
    for (const prop of cluster.props) {
      blocked.push(prop.position, ...prop.slots.map((slot) => slot.position))
    }
  }
  return clusters
}
