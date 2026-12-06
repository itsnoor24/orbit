import * as THREE from 'three'
import { BODY_RADIUS, STEP_HEIGHT } from './constants'

const BODY_HEIGHTS = [0.48, 0.98, 1.4]
// East edge of the circular plaza where the straight stair approach begins.
const STAIR_APPROACH_START_X = 7
/** The courtyard cobbles are flattened onto this height, and some of those faces wind downward. */
const FLAT_COBBLE_Y = 0.1

/** Up-facing amount. The flattened cobblestone sheet counts even when its winding is flipped. */
function upNormal(hit: THREE.Intersection) {
  const ny = hit.face?.normal.y ?? 0
  return Math.abs(hit.point.y - FLAT_COBBLE_Y) < 0.001 ? Math.abs(ny) : ny
}

/**
 * Raycasts against a handful of merged solid meshes.
 * Grass cards are omitted so walking through flowers stays soft.
 */
export class Collider {
  readonly raycaster = new THREE.Raycaster()
  private readonly origin = new THREE.Vector3()
  private readonly direction = new THREE.Vector3()

  constructor(
    readonly meshes: THREE.Mesh[],
    private readonly stairs: ReadonlySet<THREE.Object3D>,
    private readonly stairBounds?: THREE.Box3 | null,
  ) {
    this.raycaster.firstHitOnly = false
  }

  /** Up-facing surfaces under a column, useful while searching for a place to stand. */
  groundYs(x: number, z: number): number[] {
    this.origin.set(x, 16, z)
    this.direction.set(0, -1, 0)
    this.raycaster.near = 0
    this.raycaster.far = 24
    this.raycaster.firstHitOnly = false
    this.raycaster.set(this.origin, this.direction)
    const hits = this.raycaster.intersectObjects(this.meshes, false)
    const ys: number[] = []
    for (const hit of hits) {
      if (upNormal(hit) > 0.7) ys.push(hit.point.y)
    }
    return ys
  }

  /**
   * Ground height near the current feet.
   * `lift` is how far above the feet the ray starts; `drop` is how far below them it may land.
   */
  probeGround(x: number, z: number, feetY: number, lift = 1.5, drop = 1.05): number | null {
    this.origin.set(x, feetY + lift, z)
    this.direction.set(0, -1, 0)
    this.raycaster.near = 0
    this.raycaster.far = lift + drop
    this.raycaster.firstHitOnly = false
    this.raycaster.set(this.origin, this.direction)
    const hits = this.raycaster.intersectObjects(this.meshes, false)
    let best: number | null = null
    let stairGround: number | null = null
    let bestDistance = Infinity
    for (const hit of hits) {
      const onStairs = this.stairs.has(hit.object)
      if (upNormal(hit) < (onStairs ? 0.05 : 0.55)) continue
      const y = hit.point.y
      const delta = y - feetY
      if (delta > STEP_HEIGHT) continue
      if (delta < -drop) continue
      if (onStairs && (stairGround === null || y > stairGround)) stairGround = y
      const distance = Math.abs(delta)
      if (distance < bestDistance) {
        bestDistance = distance
        best = y
      }
    }
    // The stair mesh has up-facing geometry beneath its visible treads.
    return stairGround !== null && (best === null || stairGround > best) ? stairGround : best
  }

  /** True when a wall, trunk, or other tall surface blocks the step. */
  blocked(x0: number, z0: number, x1: number, z1: number, feetY: number): boolean {
    const dx = x1 - x0
    const dz = z1 - z0
    const len = Math.hypot(dx, dz)
    if (len < 1e-5) return false
    const dirx = dx / len
    const dirz = dz / len
    const reach = len + BODY_RADIUS * 0.42
    const lateral = BODY_RADIUS * 0.7

    for (const side of [0, 1, -1]) {
      const ox = -dirz * lateral * side
      const oz = dirx * lateral * side
      for (const height of BODY_HEIGHTS) {
        this.origin.set(x0 + ox, feetY + height, z0 + oz)
        this.direction.set(dirx, 0, dirz)
        this.raycaster.near = 0
        this.raycaster.far = reach
        this.raycaster.firstHitOnly = true
        this.raycaster.set(this.origin, this.direction)
        const hit = this.raycaster.intersectObjects(this.meshes, false)[0]
        if (!hit || hit.distance > reach) continue
        if (upNormal(hit) > 0.62) continue
        if (hit.point.y - feetY <= STEP_HEIGHT) continue
        return true
      }
    }
    return false
  }

  /** Flat cobblestone under the whole footprint. Props and the camera landing use this. */
  spawnGround(x: number, z: number, radius = 0.44): number | null {
    return this.standAt(x, z, radius, { minY: -0.04, maxY: 0.15, normal: 0.9, edgeNormal: 0.8, edge: 0.065 })
  }

  /** Cobble or the mossy lawn. Gentle slopes are fine; walls and steps are not. */
  lawnGround(x: number, z: number, radius = 0.4): number | null {
    return this.standAt(x, z, radius, { minY: -0.28, maxY: 0.34, normal: 0.6, edgeNormal: 0.5, edge: 0.2 })
  }

  private standAt(
    x: number,
    z: number,
    radius: number,
    limits: { minY: number; maxY: number; normal: number; edgeNormal: number; edge: number },
  ): number | null {
    const stairs = this.stairBounds
    if (stairs && x + radius >= STAIR_APPROACH_START_X &&
      z + radius >= stairs.min.z && z - radius <= stairs.max.z) return null

    const surface = (px: number, pz: number) => {
      this.origin.set(px, 5.5, pz)
      this.direction.set(0, -1, 0)
      this.raycaster.near = 0
      this.raycaster.far = 5.7
      this.raycaster.firstHitOnly = true
      this.raycaster.set(this.origin, this.direction)
      return this.raycaster.intersectObjects(this.meshes, false)[0]
    }
    const ground = surface(x, z)
    if (!ground || ground.point.y < limits.minY || ground.point.y > limits.maxY || upNormal(ground) < limits.normal) return null
    const y = ground.point.y
    for (let i = 0; i < 8; i++) {
      const angle = i * Math.PI / 4
      const px = x + Math.cos(angle) * radius
      const pz = z + Math.sin(angle) * radius
      const edge = surface(px, pz)
      if (!edge || Math.abs(edge.point.y - y) > limits.edge || upNormal(edge) < limits.edgeNormal) return null
      if (this.blocked(x, z, px, pz, y)) return null
    }
    return y
  }

  hasRoom(x: number, z: number, feetY: number): boolean {
    const steps: Array<[number, number]> = [
      [0.46, 0],
      [-0.46, 0],
      [0, 0.46],
      [0, -0.46],
    ]
    let blocked = 0
    for (const [dx, dz] of steps) {
      if (this.blocked(x, z, x + dx, z + dz, feetY)) blocked += 1
    }
    return blocked <= 1
  }
}
