import type { Archetype } from './characterAssets'
import type { Collider } from './collision'
import type { GroundPosition, SpawnSlot } from './spawnSlots'

type PlanarPosition = readonly [x: number, z: number]
type PropSite = readonly [x: number, z: number, yawStep: number]

type GatheringProp = {
  url: string
  scale: number
  color: string
  radius: number
  firstSlot: number
  sites: readonly PropSite[]
  seats: readonly PlanarPosition[]
}

export type PropCluster = {
  id: string
  model: GatheringProp
  position: GroundPosition
  yaw: number
  cameraPosition: GroundPosition
  slots: SpawnSlot[]
}

// Seats are ordered around the working side (+Z): the easel canvas, or the
// workbench vice. Knight bodies are about 1.05 wide, so neighboring seats stay
// far enough apart that the capes do not overlap. Sites and seat ordering are
// part of the slot map.
// A shallow arc on the working side. Full size keeps about 1.7m between bodies.
const gatheringSeats = [
  [-1.93, 1.22],
  [-0.85, 2.51],
  [0.85, 2.51],
  [1.93, 1.22],
] as const
const seatWallClearance = 1.2
const artistSites = [
  [-2.125, -1.875, 2],
  [-7.375, -6.125, 15],
  [-10.375, -2.625, 14],
  [-6.625, -7.125, 6],
  [-9.875, -6.875, 15],
  [-2.875, -8.875, 1],
  [-11.625, -3.875, 7],
  [-8.875, -7.875, 3],
  [-5.125, -10.125, 1],
] as const

// Builder sites sit on open cobbles on the builder side of the courtyard.
const builderSites = [
  [1.2, -1.5, 0],
  [4.4, -10.3, 0],
  [10, -3.9, 10],
  [5.2, -5.5, 14],
  [1.2, -7.1, 12],
  [6, -1.5, 14],
  [8.4, -7.1, 12],
  [1.2, -10.3, 12],
  [2.8, -3.9, 0],
] as const

const gatheringProps: Partial<Record<Archetype, GatheringProp>> = {
  builder: {
    url: '/models/workbench.glb',
    // The bench is 0.91m to the top. 0.62 puts that surface at a builder's chest.
    scale: 0.62,
    color: '#f3c7c0',
    radius: 0.46,
    firstSlot: 37, // builder-1 through builder-36 retain their original positions.
    // Along the vise side (+Z). The vise is on the left end of this bench.
    seats: [[-0.72, 0.92], [-0.28, 1.22], [0.32, 1.28], [0.78, 1.0]],
    sites: builderSites,
  },
  artist: {
    url: '/models/easel.glb',
    scale: 0.72,
    color: '#f5caff',
    radius: 0.39,
    firstSlot: 37, // artist-1 through artist-36 retain their original positions.
    seats: [[-0.94, 0.45], [-0.57, 1.28], [0.35, 1.43], [1.02, 0.68]],
    sites: artistSites,
  },
}

const courtyardCenter = { x: -0.5, z: 0 }

export function buildPropClusters(
  archetype: Archetype,
  collider: Collider,
  reserved: readonly GroundPosition[],
  blocked: readonly GroundPosition[] = [],
): PropCluster[] {
  const model = gatheringProps[archetype]
  if (!model) return []
  // Lowest slot numbers fill first, so the outermost gathering opens before the ones closer in.
  const sites = [...model.sites].sort((a, b) => {
    const farther = Math.hypot(b[0] - courtyardCenter.x, b[1] - courtyardCenter.z)
    const nearer = Math.hypot(a[0] - courtyardCenter.x, a[1] - courtyardCenter.z)
    return farther - nearer
  })
  const gatherings = sites.map(([x, z, yawStep]) => {
    const yaw = yawStep * Math.PI / 8
    return placeCompact(collider, model, x, z, yaw)
  })
  gatherings.forEach((gathering, index) => {
    const taken = [
      ...blocked,
      ...gatherings.flatMap((other, otherIndex) => otherIndex === index
        ? []
        : [other.position, ...other.slots]),
    ]
    const spread = placeGathering(collider, archetype, model.radius, gathering.yaw, sites[index][0], sites[index][1], taken)
    if (spread) {
      gathering.position = spread.position
      gathering.slots = spread.slots
    }
  })
  const planned = gatherings.map((gathering, index) => {
    const slots = gathering.slots.map((position, seat) => {
      const slotNumber = model.firstSlot + index * model.seats.length + seat
      const [sx, , sz] = position
      return {
        id: `${archetype}-${slotNumber}`,
        position,
        yaw: Math.atan2(gathering.position[0] - sx, gathering.position[2] - sz),
        idlePhase: (slotNumber * 0.71) % 3,
      }
    })
    return { id: slots[0].id, model, position: gathering.position, yaw: gathering.yaw, slots }
  })

  const occupied = [...reserved, ...planned.flatMap(({ position, slots }) =>
    [position, ...slots.map((slot) => slot.position)])]

  return planned.map((prop) => ({
    ...prop,
    cameraPosition: findCamera(collider, prop, occupied),
  }))
}

function placeCompact(collider: Collider, model: GatheringProp, x: number, z: number, yaw: number) {
  const bench = collider.spawnGround(x, z, model.radius)
  if (bench === null) throw new Error(`Gathering position (${x}, ${z}) is obstructed`)
  const slots = model.seats.map(([side, front]) => {
    const sx = x + side * Math.cos(yaw) + front * Math.sin(yaw)
    const sz = z - side * Math.sin(yaw) + front * Math.cos(yaw)
    const y = collider.spawnGround(sx, sz)
    if (y === null) throw new Error(`Gathering position (${sx}, ${sz}) is obstructed`)
    return [sx, y, sz] as GroundPosition
  })
  return { yaw, position: [x, bench, z] as GroundPosition, slots }
}

function placeGathering(
  collider: Collider,
  archetype: Archetype,
  radius: number,
  yaw: number,
  x: number,
  z: number,
  taken: readonly GroundPosition[],
) {
  const dx = courtyardCenter.x - x
  const dz = courtyardCenter.z - z
  const len = Math.hypot(dx, dz) || 1
  const sideX = -dz / len
  const sideZ = dx / len
  for (const gap of [1.5, 1.35]) {
    const scales = gap === 1.5 ? [1, 0.9] : [0.9]
    const clearance = gap === 1.5 ? seatWallClearance : 0.85
    for (let pull = 0; pull <= 6.01; pull += 0.25) {
      for (const lateral of [0, 0.8, -0.8, 1.6, -1.6]) {
        const px = x + (dx / len) * pull + sideX * lateral
        const pz = z + (dz / len) * pull + sideZ * lateral
        for (const scale of scales) {
          const seats: GroundPosition[] = []
          let open = true
          for (const [side, front] of gatheringSeats) {
            const sx = px + side * scale * Math.cos(yaw) + front * scale * Math.sin(yaw)
            const sz = pz - side * scale * Math.sin(yaw) + front * scale * Math.cos(yaw)
            const y = collider.spawnGround(sx, sz) ?? collider.lawnGround(sx, sz)
            const onOwnSide = archetype === 'builder' ? sx >= 0.3 : sx <= -1.3
            const crowded = !onOwnSide || taken.some(([ox, , oz]) => Math.hypot(sx - ox, sz - oz) < gap)
              || seats.some(([ox, , oz]) => Math.hypot(sx - ox, sz - oz) < gap)
            if (y === null || crowded || !clearOfWalls(collider, sx, sz, y, clearance)) {
              open = false
              break
            }
            seats.push([sx, y, sz])
          }
          if (!open) continue
          const bench = findBench(collider, px, pz, radius, taken)
          if (!bench) continue
          return { position: bench, slots: seats }
        }
      }
    }
  }
  return null
}

function findBench(
  collider: Collider,
  x: number,
  z: number,
  radius: number,
  taken: readonly GroundPosition[],
): GroundPosition | null {
  for (const distance of [0, 0.45, 0.9]) {
    const turns = distance === 0 ? 1 : 8
    for (let turn = 0; turn < turns; turn++) {
      const angle = (turn / turns) * Math.PI * 2
      const bx = x + Math.cos(angle) * distance
      const bz = z + Math.sin(angle) * distance
      const y = collider.spawnGround(bx, bz, radius)
      if (y === null) continue
      if (taken.some(([ox, , oz]) => Math.hypot(bx - ox, bz - oz) < radius + 0.8)) continue
      return [bx, y, bz]
    }
  }
  return null
}

function clearOfWalls(collider: Collider, x: number, z: number, y: number, clearance: number) {
  for (let i = 0; i < 12; i++) {
    const angle = i * Math.PI / 6
    if (collider.blocked(x, z, x + Math.cos(angle) * clearance, z + Math.sin(angle) * clearance, y)) {
      return false
    }
  }
  return true
}

function findCamera(
  collider: Collider,
  prop: Omit<PropCluster, 'cameraPosition'>,
  occupied: readonly GroundPosition[],
): GroundPosition {
  const [x, , z] = prop.position
  for (const radius of [2.2, 2.55, 2.95, 3.35, 3.75, 4.15]) {
    for (const offset of [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6, -6, 7, -7, 8]) {
      const angle = prop.yaw + offset * Math.PI / 8
      const px = x + radius * Math.sin(angle)
      const pz = z + radius * Math.cos(angle)
      // Crowd slots are 1.3 apart, so a viewpoint can sit in the gap without covering someone.
      if (occupied.some(([ox, , oz]) => Math.hypot(px - ox, pz - oz) < 0.56)) continue
      const ground = collider.spawnGround(px, pz)
      if (ground === null) continue
      if (prop.slots.some(({ position: [sx, , sz] }) => {
        const dx = sx - px
        const dz = sz - pz
        const t = Math.max(0, Math.min(1, ((x - px) * dx + (z - pz) * dz) / (dx * dx + dz * dz)))
        return Math.hypot(px + t * dx - x, pz + t * dz - z) < prop.model.radius
      })) continue
      return [px, ground, pz]
    }
  }
  throw new Error(`No clear camera position for gathering ${prop.id}`)
}
