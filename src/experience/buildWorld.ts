import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { MeshBVH, acceleratedRaycast } from 'three-mesh-bvh'
import type { GroundPosition } from './spawnSlots'
import { Collider } from './collision'
import { EYE_HEIGHT, INTRO_FLIGHT_SECONDS, INTRO_SECONDS, WORLD_LIMIT } from './constants'
import {
  beginCourtyardExpansion,
  courtyardExtension,
  prepareGround,
  copyWestGate,
  EAVE,
  expansionEnabled,
  expandMesh,
  GATE,
  IVY,
  shouldRemovePlant,
  STAIRS,
  WALL,
  WEST_STAIRS,
} from './courtyardExpansion'

export type WorldInfo = {
  collider: Collider
  maxWalkX: number
  introFlight: THREE.CubicBezierCurve3
  introDescent: THREE.CubicBezierCurve3
}

export type BuiltWorld = {
  root: THREE.Group
  info: WorldInfo
}

const built = new WeakMap<THREE.Object3D, BuiltWorld>()

let bvhReady = false

function installBvh() {
  if (bvhReady) return
  bvhReady = true
  THREE.Mesh.prototype.raycast = acceleratedRaycast
}

function triangleCount(geometry: THREE.BufferGeometry) {
  if (geometry.index) return geometry.index.count / 3
  const position = geometry.getAttribute('position')
  return position ? position.count / 3 : 0
}

function attributeSignature(geometry: THREE.BufferGeometry) {
  return Object.keys(geometry.attributes)
    .sort()
    .map((name) => {
      const attribute = geometry.getAttribute(name)
      return `${name}:${attribute.itemSize}:${attribute.normalized ? 1 : 0}`
    })
    .join('|')
}

function worldMaxDimension(mesh: THREE.Mesh) {
  const geometry = mesh.geometry
  if (!geometry.boundingBox) geometry.computeBoundingBox()
  const box = geometry.boundingBox
  if (!box) return 0
  const world = box.clone().applyMatrix4(mesh.matrixWorld)
  const size = world.getSize(new THREE.Vector3())
  return Math.max(size.x, size.y, size.z)
}

/**
 * Foliage cards stranded above the back wall, the courtyard statue, the mossy
 * block behind the guard, the courtyard lantern, and the flat temple walls
 * past the gate. The gate and the distant pagoda stay.
 */
const omitted = new Set([
  'Plane.001_jo4_0',
  'Plane.002_jo4_0',
  'Plane.010_jo4_0',
  'Plane.011_jo4_0',
  'Plane.013_jo4_0',
  'node_0.005_jo2_0',
  'node_0.006_jo5_0',
  'Cube_jo3_0',
  'Cube.001_jo5_0',
  'Cube.002_jo5_0',
  'Cube.003_jo5_0',
  'node_0.007_jo3_0',
])

/**
 * The distant pagoda shares the foliage atlas, but it stands past fogFar.
 * Scene fog then replaces the whole facade with the sky color, so looking
 * straight at it shows an empty white silhouette. Keep its own material
 * and let the paint show through the haze.
 */
const landmarkName = 'node_0.002_jo4_0'

function landmarkMaterial(mesh: THREE.Mesh, material: THREE.Material) {
  if (mesh.userData.name !== landmarkName) return material
  const landmark = material.clone()
  landmark.name = 'landmark'
  landmark.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <fog_fragment>',
      /* glsl */ `
        #ifdef USE_FOG
          #ifdef FOG_EXP2
            float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
          #else
            float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
          #endif
          fogFactor = min(fogFactor, 0.28);
          gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
        #endif
      `,
    )
  }
  return landmark
}

type Kind = 'sky' | 'card' | 'solid'

function classify(mesh: THREE.Mesh, material: THREE.Material): Kind {
  if (worldMaxDimension(mesh) > 30) return 'sky'
  const alphaTest = 'alphaTest' in material ? material.alphaTest : 0
  if (triangleCount(mesh.geometry) <= 8 && alphaTest > 0) return 'card'
  return 'solid'
}

/**
 * Sketchfab exported every duplicated grass card as its own mesh: 836 draw calls
 * for ~36k triangles. Merging by material keeps the original textures, UVs and
 * normals, and brings the scene down to a handful of draws.
 */
export function buildWorld(source: THREE.Object3D): BuiltWorld {
  const cached = built.get(source)
  if (cached) return cached

  installBvh()
  source.updateMatrixWorld(true)
  beginCourtyardExpansion()


  const groups = new Map<string, { material: THREE.Material; kind: Kind; geos: THREE.BufferGeometry[] }>()
  const sources: Array<{ mesh: THREE.Mesh; material: THREE.Material }> = []
  source.traverse((object) => {
    const mesh = object as THREE.Mesh
    if (!mesh.isMesh || omitted.has(mesh.userData.name)) return
    if (mesh.userData.name === WEST_STAIRS && expansionEnabled()) return
    const material = mesh.material
    if (Array.isArray(material)) return
    sources.push({ mesh, material })
  })

  const prepared: Array<{
    mesh: THREE.Mesh
    surface: THREE.Material
    kind: Kind
    geometry: THREE.BufferGeometry
  }> = []
  for (const { mesh, material } of sources) {
    const kind = classify(mesh, material)
    const surface = landmarkMaterial(mesh, material)
    const geometry = mesh.geometry.clone()
    geometry.applyMatrix4(mesh.matrixWorld)
    expandMesh(mesh, geometry)
    prepared.push({ mesh, surface, kind, geometry })
  }

  const root = new THREE.Group()
  root.name = 'garden'
  const colliders: THREE.Mesh[] = []
  const stairColliders = new Set<THREE.Mesh>()
  const stairBounds = prepared.find(({ mesh }) => mesh.userData.name === STAIRS)?.geometry.boundingBox
  for (const { mesh, surface, kind, geometry } of prepared) {
    prepareGround(mesh, geometry)
    if (mesh.userData.name === STAIRS) {
      stairColliders.add(addMesh(root, colliders, geometry, surface, 'solid'))
      continue
    }
    if (mesh.userData.name === GATE && expansionEnabled()) {
      addMesh(root, colliders, copyWestGate(geometry), surface, 'solid')
    }
    if (shouldRemovePlant(mesh, geometry, stairBounds)) {
      geometry.dispose()
      continue
    }
    const key = `${kind}::${surface.uuid}::${geometry.index ? 'indexed' : 'unindexed'}::${attributeSignature(geometry)}`
    const group = groups.get(key)
    if (group) group.geos.push(geometry)
    else groups.set(key, { material: surface, kind, geos: [geometry] })
  }

  for (const group of groups.values()) {
    let geometry: THREE.BufferGeometry
    if (group.geos.length === 1) {
      geometry = group.geos[0]
    } else {
      const merged = mergeGeometries(group.geos, false)
      if (!merged) {
        if (group.kind === 'sky') {
          for (const geo of group.geos) geo.dispose()
        } else {
          for (const geo of group.geos) addMesh(root, colliders, geo, group.material, group.kind)
        }
        continue
      }
      geometry = merged
      for (const geo of group.geos) geo.dispose()
    }
    if (group.kind === 'sky') {
      geometry.dispose()
      continue
    }
    addMesh(root, colliders, geometry, group.material, group.kind)
  }

  const wallMaterials = Object.fromEntries([WALL, IVY, EAVE].map((name) => [
    name, prepared.find(({ mesh }) => mesh.userData.name === name)?.surface,
  ]))
  for (const piece of courtyardExtension(wallMaterials)) {
    const mesh = addMesh(root, colliders, piece.geometry, piece.material, piece.decorative ? 'card' : 'solid')
    if (piece.hidden) {
      mesh.visible = false
      mesh.castShadow = false
      mesh.receiveShadow = false
    }
  }

  const collider = new Collider(colliders, stairColliders, stairBounds)
  const maxWalkX = Math.max(WORLD_LIMIT.maxX, ...Array.from(stairColliders, ({ geometry }) => geometry.boundingBox!.max.x))
  const info = chooseViewpoint(collider, maxWalkX, stairBounds)
  const result = { root, info }
  built.set(source, result)
  return result
}

function addMesh(
  root: THREE.Group,
  colliders: THREE.Mesh[],
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  kind: 'card' | 'solid',
): THREE.Mesh {
  geometry.computeBoundingBox()
  geometry.computeBoundingSphere()
  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = kind
  mesh.castShadow = kind === 'solid'
  mesh.receiveShadow = kind === 'solid'
  if (kind === 'card') {
    mesh.raycast = () => undefined
  } else {
    geometry.boundsTree = new MeshBVH(geometry)
    colliders.push(mesh)
  }
  root.add(mesh)
  return mesh
}

function chooseViewpoint(collider: Collider, maxWalkX: number, stairs?: THREE.Box3 | null): WorldInfo {
  let stairTop: THREE.Vector3 | undefined
  let landing: THREE.Vector3 | undefined
  if (stairs) {
    const x = THREE.MathUtils.lerp(stairs.min.x, stairs.max.x, 0.93)
    const z = (stairs.min.z + stairs.max.z) * 0.5
    const groundY = Math.max(...collider.groundYs(x, z))
    if (Number.isFinite(groundY)) stairTop = new THREE.Vector3(x, groundY + EYE_HEIGHT, z)

    const footX = stairs.min.x - 0.95
    const footY = collider.probeGround(footX, z, stairs.min.y)
    if (footY !== null) landing = new THREE.Vector3(footX, footY + EYE_HEIGHT, z)
  }
  landing ??= findCourtyardSpawn(collider)
  stairTop ??= landing

  // Finish banking outside the stairs, then travel straight between the rails.
  const approach = stairTop.clone().add(new THREE.Vector3(6, 2.5, 0))
  const descentTangent = approach.clone().sub(landing).multiplyScalar(0.44)
  const flightTangent = descentTangent.clone().multiplyScalar(INTRO_FLIGHT_SECONDS / (INTRO_SECONDS - INTRO_FLIGHT_SECONDS))
  const flightExitHandle = approach.clone().add(flightTangent)
  // Keep moving toward the staircase along X while the flight curves onto its centerline.
  const introFlight = new THREE.CubicBezierCurve3(
    new THREE.Vector3(flightExitHandle.x + 24, stairTop.y + 29, stairTop.z - 52),
    new THREE.Vector3(flightExitHandle.x + 10, stairTop.y + 29, stairTop.z - 36),
    flightExitHandle,
    approach,
  )
  const introDescent = new THREE.CubicBezierCurve3(
    approach,
    approach.clone().sub(descentTangent),
    landing,
    landing,
  )
  return { collider, maxWalkX, introFlight, introDescent }
}

function findCourtyardSpawn(collider: Collider) {
  let best: { x: number; y: number; z: number; score: number } | null = null

  for (let x = -5; x <= 6.5; x += 0.85) {
    for (let z = -5.5; z <= 5.5; z += 0.85) {
      const ys = collider.groundYs(x, z)
      let ground: number | null = null
      for (const y of ys) {
        if (y < -0.35 || y > 0.95) continue
        if (ground === null || Math.abs(y - 0.1) < Math.abs(ground - 0.1)) ground = y
      }
      if (ground === null) continue
      if (!collider.hasRoom(x, z, ground)) continue
      const score = -(x * x + (z + 1.35) * (z + 1.35))
      if (!best || score > best.score) best = { x, y: ground, z, score }
    }
  }

  const ground = best ?? { x: 0, y: 0, z: -1.2, score: 0 }
  return new THREE.Vector3(ground.x, ground.y + EYE_HEIGHT, ground.z)
}

/** Keep the original flight and stair approach, then land at the character's gathering spot. */
export function arrivalFor(info: WorldInfo, [x, ground, z]: GroundPosition): WorldInfo {
  const landing = new THREE.Vector3(x, ground + EYE_HEIGHT, z)
  const { v0, v1, v3 } = info.introDescent
  const throughStairs = v3.clone()
  throughStairs.y = Math.max(throughStairs.y, landing.y) + 0.3
  return { ...info, introDescent: new THREE.CubicBezierCurve3(v0, v1, throughStairs, landing) }
}
