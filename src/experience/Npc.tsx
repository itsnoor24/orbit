import { Suspense, useEffect, useMemo } from 'react'
import { useGLTF, useAnimations } from '@react-three/drei'
import { clone as cloneSkeleton } from 'three/examples/jsm/utils/SkeletonUtils.js'
import * as THREE from 'three'
import { playEffect } from '../audio/effects'
import type { Collider } from './collision'
import { courtyardWalkBounds } from './courtyardExpansion'

const PACK = '/characters/KayKit_Adventurers_2.0_FREE'

/** KayKit adventurers. Each file keeps its own texture and the shared medium rig. */
export const characters = {
  mage: `${PACK}/Characters/gltf/Mage.glb`,
  knight: `${PACK}/Characters/gltf/Knight.glb`,
  rogue: `${PACK}/Characters/gltf/Rogue.glb`,
  hooded: `${PACK}/Characters/gltf/Rogue_Hooded.glb`,
} as const

/** Idle, emotes and the other clips these rigs can play. */
export const characterRig = `${PACK}/Animations/gltf/Rig_Medium/Rig_Medium_General.glb`

/**
 * The tiered stone at the middle of the courtyard.
 * The four stand on the far side of it, so the path in from the south stays open.
 */
const FOUNTAIN = { x: -0.47, z: -0.01 }
const RING = 2.35

const gathering = [
  { url: characters.mage, animation: 'Idle_A', phase: 0.1, angle: 35 },
  { url: characters.knight, animation: 'Idle_B', phase: 0.55, angle: 90 },
  { url: characters.rogue, animation: 'Idle_A', phase: 0.8, angle: 145 },
  { url: characters.hooded, animation: 'Idle_B', phase: 1.35, angle: 200 },
] as const

type NpcProps = {
  url: string
  position: [number, number, number]
  /** Radians. 0 looks along +Z, which is the direction these models face. */
  yaw?: number
  /** Clip from the character file, or from the shared rig when the file has none. */
  animation?: string
  /** Seconds into the clip, so two copies of the same idle do not move together. */
  phase?: number
  /**
   * Recolours every mesh except the head, keeping the face texture.
   * Leave this unset to keep the model's original colours.
   */
  clothingColor?: string
  /** 1 is the model's own height. */
  scale?: number
}

export function Npc({ url, position, yaw = 0, animation = 'Idle_A', phase = 0, clothingColor, scale = 0.54 }: NpcProps) {
  const gltf = useGLTF(url)
  const rig = useGLTF(characterRig)
  const model = useMemo(() => dress(gltf.scene, clothingColor), [gltf.scene, clothingColor])
  const clips = useMemo(() => mergeClips(rig.animations, gltf.animations), [rig.animations, gltf.animations])
  const { actions } = useAnimations(clips, model)

  useEffect(() => {
    const action = actions[animation] ?? actions.Idle_A
    if (!action) return
    action.reset()
    action.play()
    action.time = phase
    return () => {
      action.stop()
    }
  }, [actions, animation, phase])

  return (
    <group
      position={position}
      rotation={[0, yaw, 0]}
      scale={scale}
      onClick={(event) => {
        if (event.delta > 6) return
        event.stopPropagation()
        playEffect('popup')
      }}
    >
      <primitive object={model} />
    </group>
  )
}

/** The four adventurers gathered around the fountain. */
export function FountainNpcs({ collider }: { collider: Collider }) {
  const spots = useMemo(
    () =>
      gathering.map((spot) => {
        const angle = (spot.angle * Math.PI) / 180
        const x = FOUNTAIN.x + Math.cos(angle) * RING
        const z = FOUNTAIN.z + Math.sin(angle) * RING
        const yaw = Math.atan2(FOUNTAIN.x - x, FOUNTAIN.z - z)
        return {
          ...spot,
          position: [x, groundNear(collider, x, z), z] as [number, number, number],
          yaw,
        }
      }),
    [collider],
  )

  return (
    <group name="npcs">
      {spots.map((spot) => (
        <Npc
          key={spot.url}
          url={spot.url}
          position={spot.position}
          yaw={spot.yaw}
          animation={spot.animation}
          phase={spot.phase}
        />
      ))}
    </group>
  )
}

const CROWD_COLORS = [undefined, '#6e4b3a', '#2c3c4a', '#7a3b45', '#3e4c38'] as const

/**
 * Temporary crowd for judging how many characters the expanded court can hold.
 * The four by the fountain stay either way.
 */
export function CrowdNpcs({ collider, count }: { collider: Collider; count: number }) {
  const spots = useMemo(() => placeCrowd(collider, count), [collider, count])
  return (
    <group name="crowd">
      {spots.map((spot) => (
        <Npc
          key={spot.id}
          url={spot.url}
          position={spot.position}
          yaw={spot.yaw}
          animation={spot.animation}
          phase={spot.phase}
          clothingColor={spot.clothingColor}
        />
      ))}
    </group>
  )
}

export function NpcSuspense({ collider, crowd }: { collider: Collider; crowd: number }) {
  return (
    <Suspense fallback={null}>
      <FountainNpcs collider={collider} />
      {crowd > 0 && <CrowdNpcs collider={collider} count={crowd} />}
    </Suspense>
  )
}

function placeCrowd(collider: Collider, count: number) {
  const bounds = courtyardWalkBounds()
  const random = mulberry32(20261130)
  const models = Object.values(characters)
  const spots: Array<{
    id: string
    url: string
    position: [number, number, number]
    yaw: number
    animation: 'Idle_A' | 'Idle_B'
    phase: number
    clothingColor?: string
  }> = []

  const accept = (x: number, z: number, gap: number) => {
    if (x < bounds.minX || x > bounds.maxX || z < bounds.minZ || z > bounds.maxZ) return false
    if (Math.hypot(x - FOUNTAIN.x, z - FOUNTAIN.z) < 3.15) return false
    if (Math.hypot(x - 0.05, z - 3.55) < 1.75) return false
    for (const spot of spots) {
      const dx = x - spot.position[0]
      const dz = z - spot.position[2]
      if (dx * dx + dz * dz < gap * gap) return false
    }
    const y = groundNear(collider, x, z)
    if (!collider.hasRoom(x, z, y)) return false
    const index = spots.length
    const clothing = CROWD_COLORS[index % CROWD_COLORS.length]
    spots.push({
      id: `crowd-${index}`,
      url: models[index % models.length],
      position: [x, y, z],
      yaw: random() * Math.PI * 2,
      animation: index % 2 === 0 ? 'Idle_A' : 'Idle_B',
      phase: random() * 3.2,
      clothingColor: clothing,
    })
    return true
  }

  const width = bounds.maxX - bounds.minX
  const depth = bounds.maxZ - bounds.minZ
  const cols = Math.max(4, Math.round(Math.sqrt(count * (width / depth)) * 1.25))
  const rows = Math.max(4, Math.ceil((count * 1.35) / cols))
  for (let row = 0; row < rows && spots.length < count; row++) {
    for (let col = 0; col < cols && spots.length < count; col++) {
      const jitterX = (random() - 0.5) * (width / cols) * 0.65
      const jitterZ = (random() - 0.5) * (depth / rows) * 0.65
      const x = bounds.minX + ((col + 0.5) / cols) * width + jitterX
      const z = bounds.minZ + ((row + 0.5) / rows) * depth + jitterZ
      accept(x, z, 0.92)
    }
  }

  let guard = 0
  while (spots.length < count && guard < count * 40) {
    guard += 1
    const x = bounds.minX + random() * width
    const z = bounds.minZ + random() * depth
    accept(x, z, spots.length > count * 0.7 ? 0.72 : 0.88)
  }

  return spots
}

function mulberry32(seed: number) {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function groundNear(collider: Collider, x: number, z: number) {
  let best: number | null = null
  for (const y of collider.groundYs(x, z)) {
    if (y < -0.4 || y > 0.7) continue
    if (best === null || Math.abs(y - 0.08) < Math.abs(best - 0.08)) best = y
  }
  return best ?? 0.08
}

function mergeClips(shared: THREE.AnimationClip[], own: THREE.AnimationClip[]) {
  const byName = new Map<string, THREE.AnimationClip>()
  for (const clip of shared) byName.set(clip.name, clip)
  for (const clip of own) byName.set(clip.name, clip)
  return [...byName.values()]
}

function dress(source: THREE.Object3D, clothingColor?: string) {
  const model = cloneSkeleton(source)
  model.traverse((object) => {
    const mesh = object as THREE.SkinnedMesh
    if (!mesh.isMesh) return
    mesh.castShadow = true
    mesh.receiveShadow = true
    if (!clothingColor || /head/i.test(mesh.name)) return
    mesh.material = tintClothing(mesh.material, clothingColor)
  })
  return model
}

function tintClothing(source: THREE.Material | THREE.Material[], color: string) {
  const list = Array.isArray(source) ? source : [source]
  const tinted = list.map((material) => recolor(material, color))
  return Array.isArray(source) ? tinted : tinted[0]
}

function recolor(source: THREE.Material, color: string) {
  const material = source.clone()
  const tint = new THREE.Color(color)
  material.userData.npcOwned = true
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uClothing = { value: tint }
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uClothing;')
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
         {
           float clothLuma = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
           float tintLuma = max(dot(uClothing, vec3(0.2126, 0.7152, 0.0722)), 1e-4);
           diffuseColor.rgb = uClothing * (clothLuma / tintLuma);
         }`,
      )
  }
  const previous = material.customProgramCacheKey.bind(material)
  material.customProgramCacheKey = () => `npc-clothing-${previous()}`
  return material
}

for (const url of Object.values(characters)) useGLTF.preload(url)
useGLTF.preload(characterRig)
