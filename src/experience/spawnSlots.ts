import { archetypeIds, type Archetype } from './characterAssets'
import type { Collider } from './collision'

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
}

// World-space center of the enlarged cobblestone ring and its fountain hole.
const center = { x: -0.5, z: 0 }
const spacing = 1.17
const quadrants: Record<Archetype, [number, number]> = {
  builder: [1, -1],
  artist: [-1, -1],
  explorer: [1, 1],
  connector: [-1, 1],
}

export function buildClusters(collider: Collider): Map<Archetype, Cluster> {
  return new Map(archetypeIds.map((id) => {
    const [sideX, sideZ] = quadrants[id]
    const focusX = center.x + sideX * 4.8
    const focusZ = center.z + sideZ * 3.6
    const candidates: GroundPosition[] = []

    // Stagger the rows with fixed offsets and keep a clear aisle between quadrants.
    for (let row = 0; row < 8; row++) {
      for (let col = 0; col < 9; col++) {
        const dx = 0.75 + (col + (row % 2) * 0.5) * spacing
        const dz = 0.8 + row * spacing * Math.sqrt(3) / 2
        if (Math.hypot(dx / 10.6, dz / 7.8) > 1 || Math.hypot(dx, dz) < 2.65) continue
        const x = center.x + sideX * dx
        const z = center.z + sideZ * dz
        const y = collider.spawnGround(x, z)
        if (y !== null) candidates.push([x, y, z])
      }
    }

    const distanceToFocus = ([x, , z]: GroundPosition) => Math.hypot(x - focusX, z - focusZ)
    candidates.sort((a, b) => distanceToFocus(a) - distanceToFocus(b))
    const first = candidates[0]
    if (!first) throw new Error(`No walkable spawn slots for ${id}`)
    // Frame the first attendee from outside the group, with extra space in front.
    const cameraIndex = candidates.findIndex(([x, , z], index) =>
      index > 0 && x > first[0] &&
      Math.hypot(x - first[0], z - first[2]) > 2 &&
      Math.hypot(x - first[0], z - first[2]) < 3.3)
    const [cameraPosition] = candidates.splice(cameraIndex === -1 ? 1 : cameraIndex, 1)
    if (!cameraPosition) throw new Error(`No walkable camera landing for ${id}`)

    // Spread early attendees across the quadrant before filling in the gaps.
    const slots: SpawnSlot[] = []
    const positions = [candidates.shift()!]
    while (candidates.length > 0) {
      const separation = ([x, , z]: GroundPosition) =>
        Math.min(...positions.map(([px, , pz]) => Math.hypot(px - x, pz - z)))
      candidates.sort((a, b) => separation(b) - separation(a) || distanceToFocus(a) - distanceToFocus(b))
      positions.push(candidates.shift()!)
    }
    positions.forEach((position, index) => {
      const [x, , z] = position
      const [lookX, , lookZ] = index === 0 ? cameraPosition : first
      slots.push({
        id: `${id}-${index + 1}`,
        position,
        yaw: Math.atan2(lookX - x, lookZ - z) + Math.sin(index * 2.4) * 0.45,
        idlePhase: (index * 0.71) % 3,
      })
    })
    return [id, { id, slots, cameraPosition }]
  }))
}
