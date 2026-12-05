import * as THREE from 'three'

/**
 * Horizontal expansion of the courtyard, applied to cloned geometry in
 * buildWorld. The source GLB is never modified.
 *
 * Set COURTYARD_SCALE to 1 to restore the authored courtyard.
 *
 * Mesh roles, from the Sketchfab hierarchy:
 * - Plane_jo3_0: courtyard ground and stone paths. Unique top-down bake, so it
 *   stays put. Rocks in that bake that rise through the cobblestone are cut
 *   away so the stone floor stays flat.
 * - Cylinder_jo1_0: enclosing stone wall. Moved outward. U repeats with the
 *   longer perimeter so the brick keeps its size.
 * - Cylinder.003_jo5_0: ivy on that wall. Moves with the wall.
 * - Cylinder.002_jo7_0: roof tiles on the wall. The lip keeps its width and
 *   slides out with the wall. U repeats along the longer run.
 * - node_0: the west staircase. Replaced with a copy of the red gate.
 * - node_0.003: the staircase in the east opening. Translated with the wall,
 *   then widened, centered in the opening, and raised from its base.
 * - node_0.001: the gate. Translated with the wall. The ivy opening is drawn
 *   in on both sides, and the gate is widened only enough to meet the new ends.
 * - node_0.004: fountain. Left where it is.
 * - node_0.007: courtyard lantern. Removed.
 * - Cube*: stair pedestal. Left where it is.
 * - Cylinder.001_jo3_0: the cobblestone ring. Grown from the fountain hole so
 *   it stays the walkable floor, then laid flat. Green and brown growth on
 *   the stones is drained to grey. A plain mortar sheet sits under the
 *   cracks. The moss skirt follows the real outline of the ring and the
 *   path, and tucks under the outermost stones so that edge meets the map.
 * - Plane.003–014 (except the foliage cards): banners on the walls. Slide out
 *   with the wall they hang on.
 * - node_0.002: distant pagoda. Slides out so it stays beyond the new wall.
 * - material_5 cards: existing plants. Repositioned, not resized. Tufts that
 *   sit on the cobblestone ring are dropped. The fountain bed and the moss
 *   keep theirs.
 */
export const COURTYARD_SCALE = 2

/** Center of the wall's bounding box, so both axes grow together. */
export const COURTYARD_PIVOT = { x: 0.23, z: -0.155 }

export const WALL = 'Cylinder_jo1_0'
export const IVY = 'Cylinder.003_jo5_0'
export const EAVE = 'Cylinder.002_jo7_0'
const GROUND = 'Plane_jo3_0'
const FLOOR_RING = 'Cylinder.001_jo3_0'
/** Center of the hole in the cobblestone ring. The fountain stands here. */
const FLOOR_RING_CENTER = { x: -0.5, z: 0 }
const PAGODA = 'node_0.002_jo4_0'

export const GATE = 'node_0.001_jo2_0'
/**
 * Ends of the ivy wall around the gate, in authored space. The gate is
 * stretched between these after the courtyard grows.
 */
const GATE_JAMBS = [
  { x: -5.1585, z: 4.8478 },
  { x: -6.4741, z: 2.8789 },
]
/** How far each wall end closes over the gate opening, after the courtyard grows. */
const GATE_PINCH = 0.9

export const STAIRS = 'node_0.003_jo2_0'
export const WEST_STAIRS = 'node_0_jo2_0'
const STAIR_RISE_SCALE = 1.3
const STAIR_LENGTH_SCALE = 3
const WEST_GATE_HEADING = THREE.MathUtils.degToRad(215)
const westRun = new THREE.Vector3(Math.cos(WEST_GATE_HEADING), 0, Math.sin(WEST_GATE_HEADING))
const WEST_GATE_DEPTH = 2.75
const WEST_GATE_WALL_JOIN_HALF_WIDTH = 6.35
const WEST_GATE_WALL_JOIN_DEPTH = -3.3
const WEST_GATE_BACKDROP_DEPTH = WEST_GATE_DEPTH + 0.35
const WEST_GATE_BACKDROP_HALF_WIDTH = 6.85
const westAcross = new THREE.Vector3(-westRun.z, 0, westRun.x)
/**
 * The two wall faces that frame the east opening, in authored space.
 * The staircase is widened to this span after the courtyard grows.
 */
const STAIR_JAMBS = { south: -1.333, north: 1.333 }

const SLIDE_OUT = new Set([
  'Plane.003_jo3_0',
  'Plane.004_jo3_0',
  'Plane.005_jo3_0',
  'Plane.006_jo3_0',
  'Plane.007__0',
  'Plane.008_jo3_0',
  'Plane.009_jo3_0',
  'Plane.012_jo3_0',
  'Plane.014_jo3_0',
])

/** Authored atlas rects on the ground texture (image y-down). */
const MOSS_RECT = { x: 690, y: 640, w: 160, h: 160 }

const SEGMENTS = 144
const GROUND_TILE = 3.4

type Point = { x: number; y: number; z: number }

let groundPoints: Point[] = []
let wallPoints: Point[] = []
/** Bottom edge of the wall after it has moved outward. The floor meets this line. */
let wallBase: Array<{ x: number; z: number }> = []
let outerWallFootprint: ReturnType<typeof wallFootprint> | null = null
let groundMap: THREE.Texture | null = null
let groundNormal: THREE.Texture | null = null

type CobbleTri = { ax: number; az: number; bx: number; bz: number; cx: number; cz: number }
let cobbleTris: CobbleTri[] = []
let cobbleMinX = 0
let cobbleMaxX = 0
let cobbleMinZ = 0
let cobbleMaxZ = 0
const COBBLE_BINS = 128
/** Inner and outer radius of the ring, around the fountain hole. */
let cobbleInner = new Float64Array(COBBLE_BINS)
let cobbleOuter = new Float64Array(COBBLE_BINS)
/** Outer edge of the cobblestone, measured from the courtyard pivot. */
let cobbleSkirt = new Float64Array(SEGMENTS)

export function expansionEnabled() {
  return COURTYARD_SCALE > 1.001
}

export function scaleAboutPivot(value: number, axis: 'x' | 'z') {
  const origin = axis === 'x' ? COURTYARD_PIVOT.x : COURTYARD_PIVOT.z
  return origin + (value - origin) * COURTYARD_SCALE
}

export function courtyardWalkBounds() {
  return {
    minX: scaleAboutPivot(-9.14, 'x') + 1.6,
    maxX: scaleAboutPivot(9.6, 'x') - 1.6,
    minZ: scaleAboutPivot(-6.48, 'z') + 1.45,
    maxZ: scaleAboutPivot(6.17, 'z') - 1.45,
  }
}

export function beginCourtyardExpansion() {
  groundPoints = []
  wallPoints = []
  wallBase = []
  outerWallFootprint = null
  groundMap = null
  groundNormal = null
  cobbleTris = []
  cobbleInner = new Float64Array(COBBLE_BINS)
  cobbleOuter = new Float64Array(COBBLE_BINS)
  cobbleSkirt = new Float64Array(SEGMENTS)
}

export function expandMesh(mesh: THREE.Mesh, geometry: THREE.BufferGeometry) {
  if (!expansionEnabled()) return
  const name = String(mesh.userData.name ?? mesh.name ?? '')
  const material = mesh.material as THREE.MeshStandardMaterial

  if (name === WALL) {
    capture(geometry, wallPoints, null)
    homothety(geometry)
    scaleUv(geometry, COURTYARD_SCALE, 1)
    pinchOpening(geometry, 0.45, true)
    captureWallBase(geometry)
    cutWestGateOpening(geometry)
    return
  }
  if (name === IVY) {
    homothety(geometry)
    scaleUv(geometry, COURTYARD_SCALE, 1)
    pinchOpening(geometry, 0.45, true)
    cutWestGateOpening(geometry)
    return
  }
  if (name === EAVE) {
    expandEave(geometry)
    extendEave(geometry)
    cutWestGateOpening(geometry)
    return
  }
  if (name === FLOOR_RING) {
    enlargeFloorRing(geometry)
    stripCobbleMoss(material.map)
    return
  }
  if (name === GROUND) {
    capture(geometry, groundPoints, 0.42)
    if (material.map) groundMap = material.map
    if (material.normalMap) groundNormal = material.normalMap
    return
  }
  if (name === PAGODA) {
    slideRigid(geometry, 'near')
    return
  }
  if (name === GATE) {
    slideRigid(geometry, 'far')
    widenGate(geometry)
    return
  }
  if (name === STAIRS) {
    slideRigid(geometry, 'far')
    reshapeStairs(geometry)
    return
  }
  if (SLIDE_OUT.has(name)) {
    slideRigid(geometry, 'far')
    return
  }
  if (material.name === 'material_5') spreadFoliage(geometry)
}

type ExtensionPiece = {
  geometry: THREE.BufferGeometry
  material: THREE.Material
  /** Collision only. The gate blocks the path the way the wall does. */
  hidden?: boolean
  decorative?: boolean
}

export function courtyardExtension(wallMaterials: Partial<Record<typeof WALL | typeof IVY | typeof EAVE, THREE.Material>>): ExtensionPiece[] {
  if (!expansionEnabled() || groundPoints.length < 8 || wallPoints.length < 8) return []

  const floorY = medianHeight(groundPoints)
  const groundLoop = loopRadius(groundPoints, true)
  const wallLoop = loopRadius(wallPoints, false)
  const moss = tileTexture(groundMap, MOSS_RECT, THREE.SRGBColorSpace)
  const mossNormal = tileTexture(groundNormal, MOSS_RECT, THREE.NoColorSpace)

  const pieces: ExtensionPiece[] = []
  const mortar = mortarGeometry()
  if (mortar) {
    const mortarMaterial = new THREE.MeshStandardMaterial({
      color: '#8e8980',
      roughness: 0.96,
      metalness: 0.02,
    })
    mortarMaterial.name = 'courtyard-mortar'
    pieces.push({ geometry: mortar, material: mortarMaterial })
  }

  const skirt = skirtGeometry(groundLoop, wallLoop, floorY)
  if (skirt) {
    trimWestGateBackdrop(skirt)
    const skirtMaterial = stoneMaterial(moss, mossNormal, '#e7e2d8', 0.94)
    skirtMaterial.name = 'courtyard-floor'
    pieces.push({ geometry: skirt, material: skirtMaterial })
    pieces.push({ geometry: westGateThresholdGround(), material: skirtMaterial })
  }

  const barrier = new THREE.MeshBasicMaterial({ color: '#000000' })
  barrier.name = 'gate-barrier'
  const originalBarrier = gateBarrier()
  pieces.push({ geometry: originalBarrier, material: barrier, hidden: true })
  pieces.push({ geometry: copyWestGate(originalBarrier), material: barrier, hidden: true })
  const stone = wallMaterials[WALL]
  const ivy = wallMaterials[IVY]
  const eave = wallMaterials[EAVE]
  if (stone) {
    for (const side of [-1, 1]) {
      const curves = westGateWallCurves(side)
      pieces.push({ geometry: westGateWall(curves), material: stone })
      if (ivy) pieces.push({ geometry: westGateWallDetail(curves, 'ivy'), material: ivy, decorative: true })
      if (eave) pieces.push({ geometry: westGateWallDetail(curves, 'eave'), material: eave, decorative: true })
    }
  }
  return pieces
}

const COBBLE_Y = 0.1
/** Anything this far above the stone is a rock, not the floor. */
const ROCK_Y = 0.18
/** How far the surrounding floor slides under the outermost stones, along the edge. */
const SKIRT_TUCK = 0.36

function enlargeFloorRing(geometry: THREE.BufferGeometry) {
  const { x: cx, z: cz } = FLOOR_RING_CENTER
  transformPositions(geometry, (x, y, z) => [
    cx + (x - cx) * COURTYARD_SCALE,
    y,
    cz + (z - cz) * COURTYARD_SCALE,
  ])
  flattenCobble(geometry)
  rememberCobble(geometry)
}

/** Keep the stone faces and lay them on one height. Vertical edges have no floor area, so they go. */
function flattenCobble(geometry: THREE.BufferGeometry) {
  const position = geometry.getAttribute('position')
  const index = geometry.getIndex()
  const count = index ? index.count : position.count
  const keep: number[] = []

  for (let i = 0; i < count; i += 3) {
    const ia = index ? index.getX(i) : i
    const ib = index ? index.getX(i + 1) : i + 1
    const ic = index ? index.getX(i + 2) : i + 2
    const ax = position.getX(ia)
    const az = position.getZ(ia)
    const bx = position.getX(ib)
    const bz = position.getZ(ib)
    const cx = position.getX(ic)
    const cz = position.getZ(ic)
    const area = (bx - ax) * (cz - az) - (cx - ax) * (bz - az)
    if (area < 1e-4) continue
    keep.push(ia, ib, ic)
    position.setY(ia, COBBLE_Y)
    position.setY(ib, COBBLE_Y)
    position.setY(ic, COBBLE_Y)
  }

  geometry.setIndex(keep)
  position.needsUpdate = true
  geometry.computeBoundingBox()
  geometry.computeBoundingSphere()
}

/** Grey sheet under the stones, so cracks show mortar instead of moss. */
function mortarGeometry() {
  if (cobbleOuter[0] <= 0) return null
  const { x: cx, z: cz } = FLOOR_RING_CENTER
  const positions: number[] = []
  const normals: number[] = []
  const uvs: number[] = []
  const indices: number[] = []

  for (let i = 0; i < COBBLE_BINS; i++) {
    const angle = ((i + 0.5) / COBBLE_BINS) * Math.PI * 2 - Math.PI
    const push = (radius: number) => {
      positions.push(cx + Math.cos(angle) * radius, COBBLE_Y - 0.04, cz + Math.sin(angle) * radius)
      normals.push(0, 1, 0)
      uvs.push(0, 0)
    }
    push(cobbleInner[i])
    push(cobbleOuter[i])
  }

  for (let i = 0; i < COBBLE_BINS; i++) {
    const next = (i + 1) % COBBLE_BINS
    const inner = i * 2
    const outer = inner + 1
    const innerNext = next * 2
    const outerNext = innerNext + 1
    indices.push(inner, outerNext, outer, inner, innerNext, outerNext)
  }

  return surfaceGeometry(positions, normals, uvs, indices)
}

/** Cobble atlas rect. Only the ring samples it, so the ground and lantern stay. */
const COBBLE_ATLAS = { u0: 0.014, u1: 0.506, v0: 0.604, v1: 0.948 }

function stripCobbleMoss(map: THREE.Texture | null) {
  if (!map || map.userData.cobbleStripped) return
  const image = map.image as CanvasImageSource & { width?: number; height?: number }
  const width = image?.width ?? 0
  const height = image?.height ?? 0
  if (width < 8 || height < 8) return

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) return
  context.drawImage(image, 0, 0, width, height)
  const frame = context.getImageData(0, 0, width, height)
  const data = frame.data
  const x0 = Math.floor(COBBLE_ATLAS.u0 * width)
  const x1 = Math.ceil(COBBLE_ATLAS.u1 * width)
  const y0 = Math.floor(COBBLE_ATLAS.v0 * height)
  const y1 = Math.ceil(COBBLE_ATLAS.v1 * height)

  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const pixel = (y * width + x) * 4
      const red = data[pixel]
      const green = data[pixel + 1]
      const blue = data[pixel + 2]
      const lum = 0.3 * red + 0.59 * green + 0.11 * blue
      if (lum > 215 || lum < 28) continue
      const keep = 0.1
      data[pixel] = red * keep + lum * (1 - keep)
      data[pixel + 1] = green * keep + lum * (1 - keep)
      data[pixel + 2] = blue * keep + lum * (1 - keep)
    }
  }

  context.putImageData(frame, 0, 0)
  map.image = canvas
  map.needsUpdate = true
  map.userData.cobbleStripped = true
}

/** Cut raised ground that sits on the cobblestone, including the rest of that same rock. */
export function prepareGround(mesh: THREE.Mesh, geometry: THREE.BufferGeometry) {
  const name = String(mesh.userData.name ?? mesh.name ?? '')
  if (name !== GROUND) return
  clearCobbleRocks(geometry)
  if (expansionEnabled()) trimWestGateBackdrop(geometry)
}

function clearCobbleRocks(geometry: THREE.BufferGeometry) {
  if (cobbleTris.length === 0) return
  const position = geometry.getAttribute('position')
  const index = geometry.getIndex()
  if (!index) return

  type Tri = { ia: number; ib: number; ic: number; raised: boolean; onStone: boolean }
  const tris: Tri[] = []
  for (let i = 0; i < index.count; i += 3) {
    const ia = index.getX(i)
    const ib = index.getX(i + 1)
    const ic = index.getX(i + 2)
    const ax = position.getX(ia)
    const ay = position.getY(ia)
    const az = position.getZ(ia)
    const bx = position.getX(ib)
    const by = position.getY(ib)
    const bz = position.getZ(ib)
    const cx = position.getX(ic)
    const cy = position.getY(ic)
    const cz = position.getZ(ic)
    const maxY = Math.max(ay, by, cy)
    tris.push({
      ia,
      ib,
      ic,
      raised: maxY > ROCK_Y,
      onStone: nearCobble(ax, az) || nearCobble(bx, bz) || nearCobble(cx, cz),
    })
  }

  const parent = tris.map((_, i) => i)
  const find = (i: number): number => {
    let root = i
    while (parent[root] !== root) root = parent[root]
    while (parent[i] !== root) {
      const next = parent[i]
      parent[i] = root
      i = next
    }
    return root
  }
  const unite = (a: number, b: number) => {
    const ra = find(a)
    const rb = find(b)
    if (ra !== rb) parent[rb] = ra
  }

  const owner = new Map<number, number>()
  tris.forEach((tri, i) => {
    if (!tri.raised) return
    for (const vertex of [tri.ia, tri.ib, tri.ic]) {
      const previous = owner.get(vertex)
      if (previous === undefined) owner.set(vertex, i)
      else unite(previous, i)
    }
  })

  const drop = new Set<number>()
  tris.forEach((tri, i) => {
    if (tri.raised && tri.onStone) drop.add(find(i))
  })

  const keep: number[] = []
  tris.forEach((tri, i) => {
    if (tri.raised && drop.has(find(i))) return
    const ax = position.getX(tri.ia)
    const az = position.getZ(tri.ia)
    const bx = position.getX(tri.ib)
    const bz = position.getZ(tri.ib)
    const cx = position.getX(tri.ic)
    const cz = position.getZ(tri.ic)
    let onStone = 0
    if (cobbleContains(ax, az)) onStone++
    if (cobbleContains(bx, bz)) onStone++
    if (cobbleContains(cx, cz)) onStone++
    if (onStone >= 2) return
    const height = Math.max(position.getY(tri.ia), position.getY(tri.ib), position.getY(tri.ic))
    if (height > 0.8) return
    keep.push(tri.ia, tri.ib, tri.ic)
  })

  geometry.setIndex(keep)
  geometry.computeBoundingBox()
  geometry.computeBoundingSphere()
}

function nearCobble(x: number, z: number) {
  if (cobbleContains(x, z)) return true
  const reach = 0.45
  return (
    cobbleContains(x + reach, z) ||
    cobbleContains(x - reach, z) ||
    cobbleContains(x, z + reach) ||
    cobbleContains(x, z - reach)
  )
}

/** Flat faces of the enlarged ring, used to tell stone from moss. */
function rememberCobble(geometry: THREE.BufferGeometry) {
  const position = geometry.getAttribute('position')
  const index = geometry.getIndex()
  const count = index ? index.count : position.count
  const tris: CobbleTri[] = []
  let minX = Infinity
  let maxX = -Infinity
  let minZ = Infinity
  let maxZ = -Infinity

  for (let i = 0; i < count; i += 3) {
    const ia = index ? index.getX(i) : i
    const ib = index ? index.getX(i + 1) : i + 1
    const ic = index ? index.getX(i + 2) : i + 2
    const ax = position.getX(ia)
    const ay = position.getY(ia)
    const az = position.getZ(ia)
    const bx = position.getX(ib)
    const by = position.getY(ib)
    const bz = position.getZ(ib)
    const cx = position.getX(ic)
    const cy = position.getY(ic)
    const cz = position.getZ(ic)
    const e1x = bx - ax
    const e1y = by - ay
    const e1z = bz - az
    const e2x = cx - ax
    const e2y = cy - ay
    const e2z = cz - az
    const nx = e1y * e2z - e1z * e2y
    const ny = e1z * e2x - e1x * e2z
    const nz = e1x * e2y - e1y * e2x
    const len = Math.hypot(nx, ny, nz)
    if (len < 1e-8 || Math.abs(ny) / len < 0.55) continue
    tris.push({ ax, az, bx, bz, cx, cz })
    minX = Math.min(minX, ax, bx, cx)
    maxX = Math.max(maxX, ax, bx, cx)
    minZ = Math.min(minZ, az, bz, cz)
    maxZ = Math.max(maxZ, az, bz, cz)
  }

  cobbleTris = tris
  cobbleMinX = minX
  cobbleMaxX = maxX
  cobbleMinZ = minZ
  cobbleMaxZ = maxZ
  traceCobbleEdge(tris)
}

function traceCobbleEdge(tris: CobbleTri[]) {
  const { x: cx, z: cz } = FLOOR_RING_CENTER
  for (const tri of tris) {
    for (const [x, z] of [
      [tri.ax, tri.az],
      [tri.bx, tri.bz],
      [tri.cx, tri.cz],
    ] as const) {
      const radius = Math.hypot(x - cx, z - cz)
      const bin = binOf(Math.atan2(z - cz, x - cx), COBBLE_BINS)
      if (cobbleInner[bin] === 0 || radius < cobbleInner[bin]) cobbleInner[bin] = radius
    }
  }

  const holeSamples: number[] = []
  for (let i = 0; i < COBBLE_BINS; i++) {
    if (cobbleInner[i] > 0 && cobbleInner[i] < 3.2) holeSamples.push(cobbleInner[i])
  }
  holeSamples.sort((a, b) => a - b)
  const hole = holeSamples[Math.floor(holeSamples.length / 2)] || 1.8
  for (let i = 0; i < COBBLE_BINS; i++) {
    if (cobbleInner[i] === 0 || cobbleInner[i] > hole * 1.35) cobbleInner[i] = hole
  }
  // Vertex bins miss the straight sides of the path, and a max-radius fill
  // then bridges across those sides. March each ray to the real edge instead.
  writeSilhouette(FLOOR_RING_CENTER, cobbleOuter, COBBLE_BINS)
  writeSilhouette(COURTYARD_PIVOT, cobbleSkirt, SEGMENTS)
}

/** Outermost stone along each ray, so the floor can meet the path sides and the ring. */
function writeSilhouette(origin: { x: number; z: number }, into: Float64Array, segments: number) {
  for (let i = 0; i < segments; i++) {
    const angle = (i / segments) * Math.PI * 2 - Math.PI
    const dx = Math.cos(angle)
    const dz = Math.sin(angle)
    let hit = -1
    for (let radius = 18; radius >= 1.2; radius -= 0.45) {
      if (cobbleContains(origin.x + dx * radius, origin.z + dz * radius)) {
        hit = radius
        break
      }
    }
    if (hit < 0) {
      into[i] = 0
      continue
    }
    let lo = hit
    let hi = Math.min(18.5, hit + 0.45)
    for (let step = 0; step < 12; step++) {
      const mid = (lo + hi) * 0.5
      if (cobbleContains(origin.x + dx * mid, origin.z + dz * mid)) lo = mid
      else hi = mid
    }
    into[i] = lo
  }
  fillGaps(into)
}

/** Remove foliage outside the wall, on the cobblestones, or in the stair or gate approaches. */
export function shouldRemovePlant(mesh: THREE.Mesh, geometry: THREE.BufferGeometry, stairs?: THREE.Box3 | null) {
  const material = mesh.material
  if (Array.isArray(material) || material.name !== 'material_5') return false

  const footprint = outerWallFootprint ??= wallFootprint()
  const position = geometry.getAttribute('position')
  const westEntrance = expansionEnabled() ? westGateApproach() : null
  const gateHalfWidth = westEntrance ? westOpeningHalfWidth() : 0
  const eastCenterZ = stairs ? (stairs.min.z + stairs.max.z) * 0.5 : 0
  const halfWidth = stairs ? (stairs.max.z - stairs.min.z) * 0.5 : 0
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i)
    const z = position.getZ(i)
    const dx = x - COURTYARD_PIVOT.x
    const dz = z - COURTYARD_PIVOT.z
    if (Math.hypot(dx, dz) > wallRadiusAt(Math.atan2(dz, dx), footprint)) return true
    if (stairs && isStairApproach(x - stairs.min.x, z - eastCenterZ, halfWidth)) return true
    if (westEntrance) {
      const relativeX = x - westEntrance.x
      const relativeZ = z - westEntrance.z
      const westDepth = relativeX * westRun.x + relativeZ * westRun.z
      const westSide = relativeX * westAcross.x + relativeZ * westAcross.z
      if (isStairApproach(westDepth, westSide, gateHalfWidth)) return true
      if (westDepth > WEST_GATE_BACKDROP_DEPTH && Math.abs(westSide) < WEST_GATE_BACKDROP_HALF_WIDTH) return true
    }
  }

  if (cobbleTris.length === 0) return false
  if (!geometry.boundingBox) geometry.computeBoundingBox()
  const box = geometry.boundingBox
  if (!box || box.min.y > 0.55) return false

  const midX = (box.min.x + box.max.x) * 0.5
  const midZ = (box.min.z + box.max.z) * 0.5
  const samples: Array<[number, number]> = [
    [midX, midZ],
    [box.min.x, box.min.z],
    [box.min.x, box.max.z],
    [box.max.x, box.min.z],
    [box.max.x, box.max.z],
    [box.min.x, midZ],
    [box.max.x, midZ],
    [midX, box.min.z],
    [midX, box.max.z],
  ]
  const fromFountain = Math.hypot(midX - FLOOR_RING_CENTER.x, midZ - FLOOR_RING_CENTER.z)
  const reach = fromFountain < 2.2 ? 0 : 0.7
  return samples.some(([x, z]) => closeToCobble(x, z, reach))
}

function isStairApproach(depth: number, side: number, halfWidth: number) {
  return depth >= -2 && depth <= 3 && Math.abs(side) <= halfWidth
}

/** A plant sitting just past the stone still belongs to a tuft that was cut off on the ring. */
function closeToCobble(x: number, z: number, reach: number) {
  if (cobbleContains(x, z)) return true
  if (reach <= 0) return false
  for (let i = 0; i < 8; i++) {
    const angle = (i / 8) * Math.PI * 2
    if (cobbleContains(x + Math.cos(angle) * reach, z + Math.sin(angle) * reach)) return true
  }
  return false
}

function cobbleContains(x: number, z: number) {
  if (x < cobbleMinX || x > cobbleMaxX || z < cobbleMinZ || z > cobbleMaxZ) return false
  for (let i = 0; i < cobbleTris.length; i++) {
    if (pointOnTri(x, z, cobbleTris[i])) return true
  }
  return false
}

function pointOnTri(px: number, pz: number, tri: CobbleTri) {
  const abx = tri.bx - tri.ax
  const abz = tri.bz - tri.az
  const acx = tri.cx - tri.ax
  const acz = tri.cz - tri.az
  const apx = px - tri.ax
  const apz = pz - tri.az
  const dot00 = abx * abx + abz * abz
  const dot01 = abx * acx + abz * acz
  const dot02 = abx * apx + abz * apz
  const dot11 = acx * acx + acz * acz
  const dot12 = acx * apx + acz * apz
  const denom = dot00 * dot11 - dot01 * dot01
  if (Math.abs(denom) < 1e-12) return false
  const inv = 1 / denom
  const u = (dot11 * dot02 - dot01 * dot12) * inv
  const v = (dot00 * dot12 - dot01 * dot02) * inv
  return u >= -1e-4 && v >= -1e-4 && u + v <= 1 + 1e-4
}

function capture(geometry: THREE.BufferGeometry, into: Point[], maxY: number | null) {
  const position = geometry.getAttribute('position')
  for (let i = 0; i < position.count; i++) {
    const y = position.getY(i)
    if (maxY !== null && (y < -0.35 || y > maxY)) continue
    into.push({ x: position.getX(i), y, z: position.getZ(i) })
  }
}

function homothety(geometry: THREE.BufferGeometry) {
  transformPositions(geometry, (x, y, z) => [
    COURTYARD_PIVOT.x + (x - COURTYARD_PIVOT.x) * COURTYARD_SCALE,
    y,
    COURTYARD_PIVOT.z + (z - COURTYARD_PIVOT.z) * COURTYARD_SCALE,
  ])
}

/** Keep the tile lip's width. Only its outer edge scales with the wall. */
function expandEave(geometry: THREE.BufferGeometry) {
  const position = geometry.getAttribute('position')
  const bins = 96
  const outer = new Float64Array(bins)

  for (let i = 0; i < position.count; i++) {
    const dx = position.getX(i) - COURTYARD_PIVOT.x
    const dz = position.getZ(i) - COURTYARD_PIVOT.z
    const r = Math.hypot(dx, dz)
    const bin = binOf(Math.atan2(dz, dx), bins)
    if (r > outer[bin]) outer[bin] = r
  }
  fillGaps(outer)

  transformPositions(geometry, (x, y, z) => {
    const dx = x - COURTYARD_PIVOT.x
    const dz = z - COURTYARD_PIVOT.z
    const r = Math.hypot(dx, dz)
    if (r < 1e-4) return [x, y, z]
    const extra = outer[binOf(Math.atan2(dz, dx), bins)] * (COURTYARD_SCALE - 1)
    const nr = r + extra
    return [COURTYARD_PIVOT.x + (dx / r) * nr, y, COURTYARD_PIVOT.z + (dz / r) * nr]
  })
  scaleUv(geometry, COURTYARD_SCALE, 1)
}

type Opening = {
  ends: Array<{ x: number; z: number }>
  dirX: number
  dirZ: number
  length: number
  pinch: number
  a: { x: number; z: number }
  b: { x: number; z: number }
}

/** The ivy gap, before and after the walls close over it. */
function openingFrame(): Opening {
  const ends = GATE_JAMBS.map((jamb) => ({
    x: COURTYARD_PIVOT.x + (jamb.x - COURTYARD_PIVOT.x) * COURTYARD_SCALE,
    z: COURTYARD_PIVOT.z + (jamb.z - COURTYARD_PIVOT.z) * COURTYARD_SCALE,
  }))
  const spanX = ends[1].x - ends[0].x
  const spanZ = ends[1].z - ends[0].z
  const span = Math.hypot(spanX, spanZ) || 1
  const dirX = spanX / span
  const dirZ = spanZ / span
  const pinch = Math.min(GATE_PINCH, span * 0.3)
  return {
    ends,
    dirX,
    dirZ,
    length: span - pinch * 2,
    pinch,
    a: { x: ends[0].x + dirX * pinch, z: ends[0].z + dirZ * pinch },
    b: { x: ends[1].x - dirX * pinch, z: ends[1].z - dirZ * pinch },
  }
}

/**
 * Draw one end of the wall opening inward. `reach` is how far a vertex may sit
 * off the opening line and still count as that end. The eave stops short of
 * the stone edge, so it needs a wider reach than the wall.
 */
function pinchOpening(geometry: THREE.BufferGeometry, reach: number, adjustUv: boolean) {
  const { ends, dirX, dirZ, length, pinch } = openingFrame()
  const full = length + pinch * 2
  const position = geometry.getAttribute('position')
  const uv = adjustUv ? geometry.getAttribute('uv') : null
  let minT = Infinity
  let maxT = -Infinity
  const picked: Array<{ index: number; t: number }> = []

  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i) - ends[0].x
    const z = position.getZ(i) - ends[0].z
    const t = x * dirX + z * dirZ
    const dist = Math.hypot(x - dirX * t, z - dirZ * t)
    if (dist > reach || t < -0.6 || t > full + 0.6) continue
    picked.push({ index: i, t })
    if (t < minT) minT = t
    if (t > maxT) maxT = t
  }

  for (const item of picked) {
    let shift = 0
    if (item.t <= minT + 0.5 && item.t < full * 0.5) shift = pinch
    else if (item.t >= maxT - 0.5 && item.t > full * 0.5) shift = -pinch
    if (shift === 0) continue
    position.setXYZ(
      item.index,
      position.getX(item.index) + dirX * shift,
      position.getY(item.index),
      position.getZ(item.index) + dirZ * shift,
    )
    if (uv) uv.setX(item.index, uv.getX(item.index) - shift)
  }

  position.needsUpdate = true
  if (uv) uv.needsUpdate = true
  geometry.computeBoundingBox()
  geometry.computeBoundingSphere()
}

/**
 * The roof tiles stop a bay short of the stone edge. Slide that end cap up to
 * the gate so the wall roof and the gate roof meet.
 */
function extendEave(geometry: THREE.BufferGeometry) {
  const { ends, dirX, dirZ, length, pinch, a, b } = openingFrame()
  const full = length + pinch * 2
  const position = geometry.getAttribute('position')
  let minT = Infinity
  let maxT = -Infinity
  const picked: Array<{ index: number; t: number }> = []

  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i) - ends[0].x
    const z = position.getZ(i) - ends[0].z
    const t = x * dirX + z * dirZ
    const dist = Math.hypot(x - dirX * t, z - dirZ * t)
    if (dist > 2.6 || t < -0.6 || t > full + 0.6) continue
    picked.push({ index: i, t })
    if (t < minT) minT = t
    if (t > maxT) maxT = t
  }

  const caps = [
    { items: picked.filter((item) => item.t <= minT + 0.5 && item.t < full * 0.5), target: a },
    { items: picked.filter((item) => item.t >= maxT - 0.5 && item.t > full * 0.5), target: b },
  ]
  for (const cap of caps) {
    if (cap.items.length === 0) continue
    let cx = 0
    let cz = 0
    for (const item of cap.items) {
      cx += position.getX(item.index)
      cz += position.getZ(item.index)
    }
    cx /= cap.items.length
    cz /= cap.items.length
    const dx = cap.target.x - cx
    const dz = cap.target.z - cz
    const dist = Math.hypot(dx, dz)
    const remain = 0.28
    if (dist <= remain) continue
    const scale = (dist - remain) / dist
    const sx = dx * scale
    const sz = dz * scale
    for (const item of cap.items) {
      position.setXYZ(item.index, position.getX(item.index) + sx, position.getY(item.index), position.getZ(item.index) + sz)
    }
  }

  position.needsUpdate = true
  geometry.computeBoundingBox()
  geometry.computeBoundingSphere()
}

/** A solid slab across the gate, so the doorway blocks the way a wall does. */
function gateBarrier() {
  const { a, b, length, dirX, dirZ } = openingFrame()
  const geometry = new THREE.BoxGeometry(length + 0.8, 3.4, 0.7)
  const angle = Math.atan2(dirZ, dirX)
  geometry.applyMatrix4(new THREE.Matrix4().makeRotationY(-angle))
  geometry.translate((a.x + b.x) * 0.5, 1.5, (a.z + b.z) * 0.5)
  return geometry
}

/** Widen the gate just enough that both ends sink into the narrowed ivy walls. */
function widenGate(geometry: THREE.BufferGeometry) {
  const { a, dirX, dirZ, length } = openingFrame()
  if (length < 1e-3) return

  const position = geometry.getAttribute('position')
  const along = new Float64Array(position.count)
  let minT = Infinity
  let maxT = -Infinity
  for (let i = 0; i < position.count; i++) {
    const t = (position.getX(i) - a.x) * dirX + (position.getZ(i) - a.z) * dirZ
    along[i] = t
    if (t < minT) minT = t
    if (t > maxT) maxT = t
  }
  const current = maxT - minT
  if (current < 1e-3) return

  // How far each end sinks into the wall, so the posts meet the ivy with no crack.
  const tuck = 0.42
  const targetMin = -tuck
  const targetMax = length + tuck
  const scale = (targetMax - targetMin) / current

  for (let i = 0; i < position.count; i++) {
    const shift = targetMin + (along[i] - minT) * scale - along[i]
    position.setXYZ(i, position.getX(i) + dirX * shift, position.getY(i), position.getZ(i) + dirZ * shift)
  }
  position.needsUpdate = true

  rescaleVectors(geometry.getAttribute('normal'), dirX, dirZ, 1 / scale)
  rescaleVectors(geometry.getAttribute('tangent'), dirX, dirZ, scale)

  geometry.computeBoundingBox()
  geometry.computeBoundingSphere()
}

/** Normals use the inverse scale; tangents use the forward scale. w is kept. */
function rescaleVectors(
  attribute: THREE.BufferAttribute | THREE.InterleavedBufferAttribute | undefined,
  dirX: number,
  dirZ: number,
  scale: number,
) {
  if (!attribute) return
  for (let i = 0; i < attribute.count; i++) {
    const x = attribute.getX(i)
    const y = attribute.getY(i)
    const z = attribute.getZ(i)
    const along = x * dirX + z * dirZ
    const nx = x + dirX * along * (scale - 1)
    const nz = z + dirZ * along * (scale - 1)
    const length = Math.hypot(nx, y, nz) || 1
    attribute.setXYZ(i, nx / length, y / length, nz / length)
  }
  attribute.needsUpdate = true
}

/**
 * Center the widened flight in the east opening and extend it uphill
 * from its courtyard entrance.
 */
function reshapeStairs(geometry: THREE.BufferGeometry) {
  geometry.computeBoundingBox()
  const bounds = geometry.boundingBox!
  const footX = bounds.min.x
  const baseY = bounds.min.y
  const stairCenter = (bounds.min.z + bounds.max.z) * 0.5
  const south = scaleAboutPivot(STAIR_JAMBS.south, 'z')
  const north = scaleAboutPivot(STAIR_JAMBS.north, 'z')
  const openingCenter = (south + north) * 0.5

  const riseScale = STAIR_RISE_SCALE * STAIR_LENGTH_SCALE
  const transform = new THREE.Matrix4().makeScale(STAIR_LENGTH_SCALE, riseScale, COURTYARD_SCALE)
  transform.setPosition(
    footX * (1 - STAIR_LENGTH_SCALE),
    baseY * (1 - riseScale),
    openingCenter - stairCenter * COURTYARD_SCALE,
  )
  geometry.applyMatrix4(transform)
}

/** Start of the west gate approach at the former staircase entrance. */
function westGateApproach() {
  const pivot = new THREE.Vector3(COURTYARD_PIVOT.x, 0, COURTYARD_PIVOT.z)
  const anchor = new THREE.Vector3(-7.251, 0, -3.622)
  return westRun.clone().multiplyScalar(3.588)
    .addScaledVector(westAcross, -0.303)
    .addScaledVector(anchor.sub(pivot), COURTYARD_SCALE - 1)
}

export function copyWestGate(original: THREE.BufferGeometry) {
  const { a, b, dirX, dirZ } = openingFrame()
  const west = original.clone()
  west.translate(-(a.x + b.x) * 0.5, 0, -(a.z + b.z) * 0.5)
  // In the west approach's local frame the gate spans the positive Z axis.
  west.rotateY(Math.atan2(dirZ, dirX) - Math.PI / 2)
  west.translate(WEST_GATE_DEPTH, 0, 0)
  placeAtWestGateApproach(west)
  return west
}

function placeAtWestGateApproach(geometry: THREE.BufferGeometry) {
  geometry.rotateY(-WEST_GATE_HEADING)
  const entrance = westGateApproach()
  geometry.translate(entrance.x, 0, entrance.z)
}

function westOpeningHalfWidth() {
  return openingFrame().length * 0.5
}

/** Join the courtyard floor to the underside of the gate steps and lantern bases. */
function westGateThresholdGround() {
  const front = 0.65
  const back = WEST_GATE_BACKDROP_DEPTH
  const geometry = new THREE.PlaneGeometry(back - front, (westOpeningHalfWidth() + 0.65) * 2)
  geometry.rotateX(-Math.PI / 2)
  geometry.translate((front + back) * 0.5, -0.015, 0)
  placeAtWestGateApproach(geometry)

  const position = geometry.getAttribute('position')
  const uv = geometry.getAttribute('uv')
  for (let i = 0; i < position.count; i++) {
    uv.setXY(i, position.getX(i) / GROUND_TILE, position.getZ(i) / GROUND_TILE)
  }
  return geometry
}

function westGateWallCurves(side: number) {
  const halfWidth = westOpeningHalfWidth()
  const joinDepth = side < 0 ? -2.4 : -0.45
  const joinAdvance = side < 0 ? 0.7 : 0.5
  const inner = new THREE.CubicBezierCurve(
    new THREE.Vector2(joinDepth, -side * 6.65),
    new THREE.Vector2(joinDepth + joinAdvance, -side * 5.65),
    new THREE.Vector2(0.5, -side * halfWidth),
    new THREE.Vector2(WEST_GATE_DEPTH, -side * halfWidth),
  )
  const outer = new THREE.CubicBezierCurve(
    new THREE.Vector2(joinDepth + 0.25, -side * 6.85),
    new THREE.Vector2(joinDepth + joinAdvance + 0.2, -side * 5.95),
    new THREE.Vector2(0.6, -side * (halfWidth + 0.32)),
    new THREE.Vector2(WEST_GATE_DEPTH, -side * (halfWidth + 0.32)),
  )
  return { inner, outer }
}

/** Sweep the existing circular wall into the posts of the west gate. */
function westGateWall({ inner, outer }: ReturnType<typeof westGateWallCurves>) {
  const shape = new THREE.Shape()
  shape.moveTo(inner.v0.x, inner.v0.y)
  shape.bezierCurveTo(inner.v1.x, inner.v1.y, inner.v2.x, inner.v2.y, inner.v3.x, inner.v3.y)
  shape.lineTo(outer.v3.x, outer.v3.y)
  shape.bezierCurveTo(outer.v2.x, outer.v2.y, outer.v1.x, outer.v1.y, outer.v0.x, outer.v0.y)
  shape.closePath()
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: 2.55, bevelEnabled: false, curveSegments: 12 })
  geometry.rotateX(-Math.PI / 2)
  geometry.translate(0, -0.16, 0)
  placeAtWestGateApproach(geometry)
  return geometry
}

/** Follow the stone's curves with the same ivy mask and tile texture as the courtyard. */
function westGateWallDetail({ inner, outer }: ReturnType<typeof westGateWallCurves>, detail: 'ivy' | 'eave') {
  const positions: number[] = []
  const uvs: number[] = []
  const indices: number[] = []
  const segments = 12
  const profile = detail === 'eave'
    ? [[-0.29, 2.27, 0], [-0.29, 2.42, 0.12], [0.45, 2.74, 0.5], [1.29, 2.42, 0.88], [1.29, 2.27, 1]]
    : [[-0.014, 0.16, 0.04], [-0.014, 2.4, 0.96], [1.014, 2.4, 0.96], [1.014, 0.16, 0.04]]
  const innerPoints = inner.getPoints(segments)
  const outerPoints = outer.getPoints(segments)
  let distance = 0
  for (let i = 0; i <= segments; i++) {
    const start = innerPoints[i]
    const end = outerPoints[i]
    if (i > 0) distance += start.distanceTo(innerPoints[i - 1])
    for (const [across, y, v] of profile) {
      positions.push(THREE.MathUtils.lerp(start.x, end.x, across), y, -THREE.MathUtils.lerp(start.y, end.y, across))
      uvs.push(distance * (detail === 'ivy' ? 0.37 : 0.075), v)
    }
    if (i === 0) continue
    for (let row = 0; row < profile.length - 1; row++) {
      const a = (i - 1) * profile.length + row
      const b = a + profile.length
      indices.push(a, b, a + 1, b, b + 1, a + 1)
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  placeAtWestGateApproach(geometry)
  return geometry
}

/** Replace the old wall and eaves between the two curved gate approaches. */
function cutWestGateOpening(geometry: THREE.BufferGeometry) {
  cutWestGateCorridor(geometry, WEST_GATE_WALL_JOIN_DEPTH, WEST_GATE_WALL_JOIN_HALF_WIDTH)
  trimWestGateBackdrop(geometry)
}

/** Clear the wider area visible from inside the gate while preserving its front approach. */
function trimWestGateBackdrop(geometry: THREE.BufferGeometry) {
  cutWestGateCorridor(geometry, WEST_GATE_BACKDROP_DEPTH, WEST_GATE_BACKDROP_HALF_WIDTH)
}

function cutWestGateCorridor(geometry: THREE.BufferGeometry, startDepth: number, halfWidth: number) {
  const entrance = westGateApproach()
  const attributes = Object.entries(geometry.attributes)
  const position = geometry.getAttribute('position')
  const index = geometry.getIndex()
  const count = index ? index.count : position.count
  const output = attributes.map(() => [] as number[])

  // A vertex's three weights let us interpolate its position, normal and UVs together.
  function clip(polygon: THREE.Vector3[], distances: THREE.Vector3) {
    const result: THREE.Vector3[] = []
    for (let i = 0; i < polygon.length; i++) {
      const a = polygon[i]
      const b = polygon[(i + 1) % polygon.length]
      const da = a.dot(distances)
      const db = b.dot(distances)
      if (da >= 0) result.push(a)
      if ((da < 0 && db > 0) || (da > 0 && db < 0)) result.push(a.clone().lerp(b, da / (da - db)))
    }
    return result
  }

  for (let i = 0; i < count; i += 3) {
    const ids = [0, 1, 2].map((offset) => index ? index.getX(i + offset) : i + offset)
    const points = ids.map((id) => new THREE.Vector3().fromBufferAttribute(position, id).sub(entrance))
    const run = points.map((point) => point.dot(westRun) - startDepth)
    const across = points.map((point) => point.dot(westAcross))
    const triangle = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)]
    const outside = clip(triangle, new THREE.Vector3(...run.map((value) => -value)))
    const beyondEntrance = clip(triangle, new THREE.Vector3(...run))
    const polygons = [outside]
    for (const side of [-1, 1]) {
      polygons.push(clip(beyondEntrance, new THREE.Vector3(...across.map((value) => side * value - halfWidth))))
    }
    for (const polygon of polygons) {
      for (let k = 1; k + 1 < polygon.length; k++) {
        for (const weights of [polygon[0], polygon[k], polygon[k + 1]]) {
          attributes.forEach(([, attribute], a) => {
            for (let c = 0; c < attribute.itemSize; c++) {
              output[a].push(weights.x * attribute.getComponent(ids[0], c) +
                weights.y * attribute.getComponent(ids[1], c) + weights.z * attribute.getComponent(ids[2], c))
            }
          })
        }
      }
    }
  }

  geometry.setIndex(null)
  attributes.forEach(([name, attribute], i) => {
    geometry.setAttribute(name, new THREE.Float32BufferAttribute(output[i], attribute.itemSize))
  })
  geometry.computeBoundingBox()
  geometry.computeBoundingSphere()
}

function slideRigid(geometry: THREE.BufferGeometry, anchor: 'near' | 'far') {
  const position = geometry.getAttribute('position')
  let index = 0
  let score = anchor === 'far' ? -1 : Number.POSITIVE_INFINITY
  for (let i = 0; i < position.count; i++) {
    const dx = position.getX(i) - COURTYARD_PIVOT.x
    const dz = position.getZ(i) - COURTYARD_PIVOT.z
    const r2 = dx * dx + dz * dz
    const better = anchor === 'far' ? r2 > score : r2 < score
    if (!better) continue
    score = r2
    index = i
  }
  const x = position.getX(index)
  const z = position.getZ(index)
  geometry.translate(
    COURTYARD_PIVOT.x + (x - COURTYARD_PIVOT.x) * COURTYARD_SCALE - x,
    0,
    COURTYARD_PIVOT.z + (z - COURTYARD_PIVOT.z) * COURTYARD_SCALE - z,
  )
}

function spreadFoliage(geometry: THREE.BufferGeometry) {
  if (!geometry.boundingBox) geometry.computeBoundingBox()
  const box = geometry.boundingBox
  if (!box) return
  const x = (box.min.x + box.max.x) * 0.5
  const z = (box.min.z + box.max.z) * 0.5
  const dx = x - COURTYARD_PIVOT.x
  const dz = z - COURTYARD_PIVOT.z
  const radius = Math.hypot(dx, dz)
  const t = THREE.MathUtils.smoothstep(radius, 2.15, 5.6)
  const shift = (COURTYARD_SCALE - 1) * t
  if (shift < 1e-4) return
  geometry.translate(dx * shift, 0, dz * shift)
}

function transformPositions(
  geometry: THREE.BufferGeometry,
  fn: (x: number, y: number, z: number) => [number, number, number],
) {
  const position = geometry.getAttribute('position')
  for (let i = 0; i < position.count; i++) {
    const [x, y, z] = fn(position.getX(i), position.getY(i), position.getZ(i))
    position.setXYZ(i, x, y, z)
  }
  position.needsUpdate = true
  geometry.computeBoundingBox()
  geometry.computeBoundingSphere()
}

function scaleUv(geometry: THREE.BufferGeometry, su: number, sv: number) {
  const uv = geometry.getAttribute('uv')
  if (!uv) return
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv)
  uv.needsUpdate = true
}

function loopRadius(points: Point[], lowOnly: boolean) {
  const radius = new Float64Array(SEGMENTS)
  for (const point of points) {
    if (lowOnly && (point.y < -0.35 || point.y > 0.42)) continue
    const dx = point.x - COURTYARD_PIVOT.x
    const dz = point.z - COURTYARD_PIVOT.z
    const r = Math.hypot(dx, dz)
    const bin = binOf(Math.atan2(dz, dx), SEGMENTS)
    if (r > radius[bin]) radius[bin] = r
  }
  fillGaps(radius)
  smoothLoop(radius)
  return radius
}

function captureWallBase(geometry: THREE.BufferGeometry) {
  const position = geometry.getAttribute('position')
  for (let i = 0; i < position.count; i++) {
    if (position.getY(i) > 0.05) continue
    wallBase.push({ x: position.getX(i), z: position.getZ(i) })
  }
}

/** The wall's footprint, one point per direction, in order around the court. */
function wallFootprint() {
  const bins = 360
  const best: Array<{ x: number; z: number; r: number } | null> = new Array(bins).fill(null)
  for (const point of wallBase) {
    const dx = point.x - COURTYARD_PIVOT.x
    const dz = point.z - COURTYARD_PIVOT.z
    const r = Math.hypot(dx, dz)
    const bin = binOf(Math.atan2(dz, dx), bins)
    const current = best[bin]
    if (!current || r > current.r) best[bin] = { x: point.x, z: point.z, r }
  }
  return best.filter((point): point is { x: number; z: number; r: number } => point !== null)
}

/** Distance from the courtyard center to the wall along a ray. */
function wallRadiusAt(angle: number, footprint: Array<{ x: number; z: number }>) {
  const dx = Math.cos(angle)
  const dz = Math.sin(angle)
  let best = Infinity
  for (let i = 0; i < footprint.length; i++) {
    const a = footprint[i]
    const b = footprint[(i + 1) % footprint.length]
    const ex = b.x - a.x
    const ez = b.z - a.z
    const det = dx * ez - dz * ex
    if (Math.abs(det) < 1e-8) continue
    const rx = a.x - COURTYARD_PIVOT.x
    const rz = a.z - COURTYARD_PIVOT.z
    const t = (rx * ez - rz * ex) / det
    const u = (rx * dz - rz * dx) / det
    if (t > 0.5 && u >= -1e-3 && u <= 1 + 1e-3 && t < best) best = t
  }
  return best
}

/** Pull the traced outline under the stones. The path sides need a sideways tuck, not a shorter radius. */
function insetCobbleOutline() {
  const outline: Array<{ x: number; z: number }> = []
  for (let i = 0; i < SEGMENTS; i++) {
    const angle = (i / SEGMENTS) * Math.PI * 2 - Math.PI
    const radius = cobbleSkirt[i] > 1 ? cobbleSkirt[i] : 2.2
    outline.push({
      x: COURTYARD_PIVOT.x + Math.cos(angle) * radius,
      z: COURTYARD_PIVOT.z + Math.sin(angle) * radius,
    })
  }
  return outline.map((point, index) => {
    const prev = outline[(index - 1 + SEGMENTS) % SEGMENTS]
    const next = outline[(index + 1) % SEGMENTS]
    let tx = next.x - prev.x
    let tz = next.z - prev.z
    const span = Math.hypot(tx, tz) || 1
    tx /= span
    tz /= span
    let nx = -tz
    let nz = tx
    const inwardX = COURTYARD_PIVOT.x - point.x
    const inwardZ = COURTYARD_PIVOT.z - point.z
    if (nx * inwardX + nz * inwardZ < 0) {
      nx = -nx
      nz = -nz
    }
    return { x: point.x + nx * SKIRT_TUCK, z: point.z + nz * SKIRT_TUCK }
  })
}

function skirtGeometry(groundLoop: Float64Array, wallLoop: Float64Array, floorY: number) {
  const positions: number[] = []
  const normals: number[] = []
  const uvs: number[] = []
  const indices: number[] = []
  const footprint = outerWallFootprint ??= wallFootprint()
  const outline = insetCobbleOutline()

  for (let i = 0; i < SEGMENTS; i++) {
    const angle = (i / SEGMENTS) * Math.PI * 2 - Math.PI
    const inner = outline[i]
    const innerR = Math.hypot(inner.x - COURTYARD_PIVOT.x, inner.z - COURTYARD_PIVOT.z)
    const fallback = Math.max(2.2, groundLoop[i] - 1.85)
    const hit = footprint.length > 8 ? wallRadiusAt(angle, footprint) : Infinity
    const wallR = Number.isFinite(hit) ? hit : wallLoop[i] * COURTYARD_SCALE
    const outerR = Math.max((cobbleSkirt[i] > 1 ? innerR : fallback) + 0.8, wallR + 0.2)
    pushVertex(positions, normals, uvs, inner.x, COBBLE_Y - 0.012, inner.z)
    pushRingVertex(positions, normals, uvs, angle, outerR, floorY)
  }

  for (let i = 0; i < SEGMENTS; i++) {
    const next = (i + 1) % SEGMENTS
    const inner = i * 2
    const outer = inner + 1
    const innerNext = next * 2
    const outerNext = innerNext + 1
    indices.push(inner, outerNext, outer, inner, innerNext, outerNext)
  }

  return surfaceGeometry(positions, normals, uvs, indices)
}

function pushVertex(
  positions: number[],
  normals: number[],
  uvs: number[],
  x: number,
  y: number,
  z: number,
) {
  positions.push(x, y, z)
  normals.push(0, 1, 0)
  uvs.push(x / GROUND_TILE, z / GROUND_TILE)
}

function pushRingVertex(
  positions: number[],
  normals: number[],
  uvs: number[],
  angle: number,
  radius: number,
  y: number,
) {
  pushVertex(
    positions,
    normals,
    uvs,
    COURTYARD_PIVOT.x + Math.cos(angle) * radius,
    y,
    COURTYARD_PIVOT.z + Math.sin(angle) * radius,
  )
}

function surfaceGeometry(positions: number[], normals: number[], uvs: number[], indices: number[]) {
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geometry.setIndex(indices)
  geometry.computeBoundingBox()
  geometry.computeBoundingSphere()
  return geometry
}

function stoneMaterial(
  map: THREE.Texture | null,
  normalMap: THREE.Texture | null,
  color: string,
  roughness: number,
) {
  return new THREE.MeshStandardMaterial({
    color,
    map: map ?? undefined,
    normalMap: normalMap ?? undefined,
    roughness,
    metalness: 0.04,
  })
}

function tileTexture(
  source: THREE.Texture | null,
  rect: { x: number; y: number; w: number; h: number },
  colorSpace: THREE.ColorSpace,
) {
  const image = source?.image as CanvasImageSource & { width?: number }
  if (!image || !image.width) return null
  const canvas = document.createElement('canvas')
  canvas.width = rect.w
  canvas.height = rect.h
  const context = canvas.getContext('2d')
  if (!context) return null
  context.drawImage(image, rect.x, rect.y, rect.w, rect.h, 0, 0, rect.w, rect.h)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = colorSpace
  texture.wrapS = THREE.RepeatWrapping
  texture.wrapT = THREE.RepeatWrapping
  texture.flipY = false
  texture.anisotropy = source?.anisotropy || 4
  texture.needsUpdate = true
  return texture
}

function medianHeight(points: Point[]) {
  const heights: number[] = []
  for (const point of points) {
    if (point.y < -0.02 || point.y > 0.18) continue
    heights.push(point.y)
  }
  if (heights.length === 0) return 0.05
  heights.sort((a, b) => a - b)
  return heights[Math.floor(heights.length * 0.55)]
}

function binOf(angle: number, segments: number) {
  const turned = (angle + Math.PI) / (Math.PI * 2)
  const bin = Math.floor(turned * segments) % segments
  return bin < 0 ? bin + segments : bin
}

function fillGaps(radius: Float64Array) {
  const n = radius.length
  for (let i = 0; i < n; i++) {
    if (radius[i] > 0) continue
    let before = 0
    let after = 0
    for (let step = 1; step < n; step++) {
      if (!before) before = radius[(i - step + n) % n]
      if (!after) after = radius[(i + step) % n]
      if (before && after) break
    }
    radius[i] = before && after ? (before + after) * 0.5 : before || after
  }
}

function smoothLoop(radius: Float64Array) {
  const n = radius.length
  const next = new Float64Array(n)
  for (let i = 0; i < n; i++) {
    const prev = radius[(i - 1 + n) % n]
    const curr = radius[i]
    const after = radius[(i + 1) % n]
    next[i] = prev * 0.18 + curr * 0.64 + after * 0.18
  }
  radius.set(next)
}
