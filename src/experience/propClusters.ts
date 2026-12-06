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
  around: readonly PlanarPosition[]
}

export type PropCluster = {
  id: string
  model: GatheringProp
  position: GroundPosition
  yaw: number
  cameraPosition: GroundPosition
  slots: SpawnSlot[]
}

// Four sides of the prop, in order, so the first arrivals already stand on
// different sides. Offsets are meters from the model origin: side, then front.
// Neighboring spots stay about 1.5m apart, outside the mesh.
const builderAround = [
  [0, 1.05],
  [-1.25, 0.05],
  [0, -0.95],
  [1.25, 0.05],
] as const
const artistAround = [
  [0, 0.93],
  [-1.09, -0.17],
  [0, -1.26],
  [1.09, -0.17],
] as const
const explorerAround = [
  [-0.05, 1.25],
  [-1.15, 0.1],
  [-0.05, -1.05],
  [1.05, 0.1],
] as const
const connectorAround = [
  [-0.01, 1.56],
  [-1.22, 0.17],
  [-0.01, -1.23],
  [1.2, 0.17],
] as const
const seatWallClearance = 1.05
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

// Connector sites sit on open cobbles on the connector side of the courtyard.
// The arc faces the campfire, and the outermost fire fills first.
const connectorSites = [
  [-9.6, 8.1, 5],
  [-11, 5.65, 3],
  [-2.6, 11.25, 7],
  [-6.1, 9.85, 5],
  [-11.35, 2.5, 3],
  [-7.15, 7.05, 0],
  [-3.65, 8.8, 0],
  [-8.55, 4.6, 0],
  [-8.9, 1.45, 0],
] as const

// Explorer sites sit on open cobbles on the explorer side of the courtyard.
// The arc faces the telescope, and the outermost telescope fills first.
const explorerSites = [
  [7.8, 8.45, 10],
  [10.25, 4.95, 11],
  [3.95, 10.9, 9],
  [1.15, 11.25, 7],
  [5, 8.45, 0],
  [7.45, 5.65, 0],
  [2.2, 8.8, 0],
  [4.65, 5.65, 0],
  [6.4, 3.2, 0],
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
    // Compact fallback if a full ring will not fit. The vise is on the left end.
    seats: [[-0.72, 0.92], [-0.28, 1.22], [0.32, 1.28], [0.78, 1.0]],
    around: builderAround,
    sites: builderSites,
  },
  artist: {
    url: '/models/easel.glb',
    scale: 0.72,
    color: '#f5caff',
    radius: 0.39,
    firstSlot: 37, // artist-1 through artist-36 retain their original positions.
    seats: [[-0.94, 0.45], [-0.57, 1.28], [0.35, 1.43], [1.02, 0.68]],
    around: artistAround,
    sites: artistSites,
  },
  connector: {
    url: '/models/campfire.glb',
    // The flames reach 0.72, about a connector's chest. The logs stick out toward +Z.
    scale: 1,
    color: '#ffb15a',
    radius: 0.55,
    firstSlot: 37, // connector-1 through connector-36 retain their original positions.
    seats: [[-0.9, 1.35], [-0.32, 1.72], [0.38, 1.76], [1.02, 1.4]],
    around: connectorAround,
    sites: connectorSites,
  },
  explorer: {
    url: '/models/telescope.glb',
    // The authored node is already scaled so the tube stands about 0.9m, at an explorer's eye.
    scale: 1,
    color: '#a7ddd1',
    radius: 0.4,
    firstSlot: 37, // explorer-1 through explorer-36 retain their original positions.
    seats: [[-0.94, 0.45], [-0.57, 1.28], [0.35, 1.43], [1.02, 0.68]],
    around: explorerAround,
    sites: explorerSites,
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
  const spread = gatherings.map(() => false)
  const decided = gatherings.map(() => false)
  const claim = (index: number, avoidCompact: boolean) => {
    const taken = [
      ...blocked,
      ...gatherings.flatMap((other, otherIndex) => {
        if (otherIndex === index) return []
        const kept = spread[otherIndex] || (decided[otherIndex] && !spread[otherIndex]) || avoidCompact
        return kept ? [other.position, ...other.slots] : [other.position]
      }),
    ]
    const placed = placeGathering(collider, archetype, model.radius, model.around, gatherings[index].yaw, sites[index][0], sites[index][1], taken)
    decided[index] = true
    if (!placed) return
    gatherings[index].position = placed.position
    gatherings[index].slots = placed.slots
    spread[index] = true
  }
  gatherings.forEach((_, index) => claim(index, false))
  gatherings.forEach((_, index) => { if (!spread[index]) claim(index, true) })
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
  const slots = layoutSeats(collider, model.seats, x, z, yaw, true)
  if (!slots) throw new Error(`Gathering position (${x}, ${z}) is obstructed`)
  return { yaw, position: [x, bench, z] as GroundPosition, slots }
}

function layoutSeats(
  collider: Collider,
  plan: readonly PlanarPosition[],
  x: number,
  z: number,
  yaw: number,
  strict: boolean,
) {
  const slots: GroundPosition[] = []
  for (const [side, front] of plan) {
    const sx = x + side * Math.cos(yaw) + front * Math.sin(yaw)
    const sz = z - side * Math.sin(yaw) + front * Math.cos(yaw)
    const y = strict
      ? collider.spawnGround(sx, sz)
      : (collider.spawnGround(sx, sz) ?? collider.lawnGround(sx, sz))
    if (y === null) return null
    slots.push([sx, y, sz])
  }
  return slots
}

function placeGathering(
  collider: Collider,
  archetype: Archetype,
  radius: number,
  plan: readonly PlanarPosition[],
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
  const pairGap = 1.25
  const scales = [1, 0.92]
  for (const clearance of [seatWallClearance, 0.55]) {
    for (let pull = 0; pull <= 8.01; pull += 0.5) {
      for (const lateral of [0, 0.8, -0.8, 1.6, -1.6]) {
        const px = x + (dx / len) * pull + sideX * lateral
        const pz = z + (dz / len) * pull + sideZ * lateral
        for (const scale of scales) {
          const scaled = plan.map(([side, front]) => [side * scale, front * scale] as const)
          const seats = layoutSeats(collider, scaled, px, pz, yaw, false)
          if (!seats || seats.some(([sx, sy, sz]) => !ownsSeat(archetype, sx, sz) || !clearOfWalls(collider, sx, sz, sy, clearance))) continue
          if (seats.some(([sx, , sz], index) => seats.some(([ox, , oz], other) => other !== index && Math.hypot(sx - ox, sz - oz) < pairGap))) continue
          if (seats.some(([sx, , sz]) => taken.some(([ox, , oz]) => Math.hypot(sx - ox, sz - oz) < pairGap))) continue
          const bench = findBench(collider, px, pz, radius, taken)
          if (!bench || !ownsProp(archetype, bench[0], bench[2])) continue
          const shiftX = bench[0] - px
          const shiftZ = bench[2] - pz
          const besideProp = seats.map(([sx, , sz]) => {
            const nextX = sx + shiftX
            const nextZ = sz + shiftZ
            const y = collider.spawnGround(nextX, nextZ) ?? collider.lawnGround(nextX, nextZ)
            if (y === null || !ownsSeat(archetype, nextX, nextZ) || !clearOfWalls(collider, nextX, nextZ, y, clearance)) return null
            return [nextX, y, nextZ] as GroundPosition
          })
          if (besideProp.some((seat) => seat === null
            || taken.some(([ox, , oz]) => Math.hypot(seat[0] - ox, seat[2] - oz) < pairGap))) continue
          return { position: bench, slots: besideProp as GroundPosition[] }
        }
      }
    }
  }
  return null
}

function ownsProp(archetype: Archetype, x: number, z: number) {
  if (archetype === 'builder') return x >= 0.3
  if (archetype === 'artist') return x <= -1.3
  if (archetype === 'connector') return x <= -1.3 && z >= 0.35
  return x >= 0.3 && z >= 0.35
}

// A seat may sit on the courtyard side of its prop. The prop itself stays in the quadrant.
function ownsSeat(archetype: Archetype, x: number, z: number) {
  if (archetype === 'builder') return x >= -0.6
  if (archetype === 'artist') return x <= 0.4
  if (archetype === 'connector') return x <= 0.4 && z >= -0.6
  return x >= -0.6 && z >= -0.6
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
