import { useLayoutEffect, useMemo, useRef, type RefObject } from 'react'
import { useFrame } from '@react-three/fiber'
import { preloadGardenModel, useGardenModel } from './gardenModels'
import { clone as cloneSkeleton } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { AnimationMixer, LoopOnce, MathUtils, MeshStandardMaterial, type AnimationClip, type Material, type Mesh, type Object3D } from 'three'
import { archetypeIds, archetypes, characterMovement, characterRig, heldGear, type Archetype } from './characterAssets'
import type { GroundPosition } from './spawnSlots'

type NpcProps = {
  archetype: Archetype
  position: GroundPosition
  anchor?: GroundPosition
  yaw?: number
  phase?: number
  scale?: number
  interactive?: boolean
  onSelect?: () => void
  landed?: RefObject<boolean>
  landingClip?: AnimationClip
  mobile?: boolean
  local?: boolean
  settled?: boolean
  dimmed?: boolean
  discoveryReady?: RefObject<boolean>
  reducedMotion?: boolean
  /** When set, the character walks only while this is true and idles otherwise. */
  pace?: RefObject<boolean>
}

export const WORLD_CHARACTER_SCALE = 0.54

export function Npc({
  archetype, position, anchor = position, yaw = 0, phase = 0, scale = WORLD_CHARACTER_SCALE,
  interactive = true, onSelect, landed, landingClip, mobile = false, local = false, settled = false,
  dimmed = false, discoveryReady, reducedMotion = false, pace,
}: NpcProps) {
  const { url, idle } = archetypes[archetype]
  const gear = heldGear[archetype]
  const gltf = useGardenModel(url)
  const rig = useGardenModel(characterRig)
  const movement = useGardenModel(characterMovement)
  const rightGear = useGardenModel(gear.right)
  const leftGear = useGardenModel(gear.left ?? gear.right)
  const model = useMemo(() => cloneSkeleton(gltf.scene), [gltf.scene])
  const mixer = useMemo(() => new AnimationMixer(model), [model])
  const idleClip = gltf.animations.find((clip) => clip.name === idle) ??
    rig.animations.find((clip) => clip.name === idle) ?? rig.animations.find((clip) => clip.name === 'Idle_A')
  const walkClip = movement.animations.find((clip) => clip.name === 'Walking_A')
  const touched = useRef(settled)
  const pending = useRef(0)
  const shade = useRef<ReturnType<typeof createShade> | null>(null)
  const brightness = useRef(1)
  const landingActive = useRef(false)
  const walking = useRef(false)

  useLayoutEffect(() => {
    model.traverse((object) => {
      const mesh = object as Mesh
      if (!mesh.isMesh) return
      mesh.castShadow = !mobile || local
      mesh.receiveShadow = true
    })
  }, [local, mobile, model])

  useLayoutEffect(() => {
    const copies: Object3D[] = []
    const attach = (handName: string, source: Object3D) => {
      const hand = model.getObjectByName(handName)
      if (!hand) return
      const item = source.clone(true)
      item.traverse((object) => {
        const mesh = object as Mesh
        if (!mesh.isMesh) return
        mesh.castShadow = true
        mesh.receiveShadow = true
      })
      hand.add(item)
      copies.push(item)
    }
    attach('handslotr', rightGear.scene)
    if (gear.left) attach('handslotl', leftGear.scene)
    return () => {
      for (const item of copies) item.removeFromParent()
    }
  }, [gear.left, leftGear.scene, model, rightGear.scene])

  useLayoutEffect(() => () => {
    shade.current?.dispose()
    shade.current = null
    brightness.current = 1
  }, [model])

  useLayoutEffect(() => {
    if (!idleClip) return
    const action = mixer.clipAction(idleClip).reset().play()
    action.time = phase % idleClip.duration
    touched.current = settled
    pending.current = 0
    mixer.update(0)
    return () => {
      mixer.stopAllAction()
      mixer.uncacheRoot(model)
    }
  }, [idleClip, mixer, model, phase, settled])

  useFrame(({ camera }, delta) => {
    const target = dimmed && discoveryReady?.current ? 0.62 : 1
    if (brightness.current !== target) {
      const next = MathUtils.damp(brightness.current, target, 8, Math.min(delta, 0.05))
      brightness.current = reducedMotion || Math.abs(next - target) < 0.004 ? target : next
      shade.current ??= createShade(model)
      shade.current.apply(brightness.current)
    }
    if (!idleClip) return
    if (landed?.current && !touched.current) {
      touched.current = true
      if (landingClip) {
        const landing = mixer.clipAction(landingClip).reset()
        landing.setLoop(LoopOnce, 1)
        landing.clampWhenFinished = true
        landing.setDuration(0.32).play()
        const idleAction = mixer.clipAction(idleClip)
        landing.crossFadeFrom(idleAction, 0.08, false)
        const resumeIdle = () => {
          mixer.removeEventListener('finished', resumeIdle)
          landingActive.current = false
          const settle = pace?.current && walkClip ? walkClip : idleClip
          const next = mixer.clipAction(settle)
          next.enabled = true
          next.reset().setEffectiveTimeScale(settle === walkClip ? 0.65 : 1).play()
          next.crossFadeFrom(landing, 0.14, false)
          walking.current = settle === walkClip
        }
        landingActive.current = true
        mixer.addEventListener('finished', resumeIdle)
      }
    }
    const wantWalk = Boolean(pace?.current && walkClip && landed?.current && !landingActive.current)
    if (wantWalk !== walking.current && walkClip) {
      const next = mixer.clipAction(wantWalk ? walkClip : idleClip)
      const previous = mixer.clipAction(wantWalk ? idleClip : walkClip)
      next.enabled = true
      next.reset().setEffectiveTimeScale(wantWalk ? 0.65 : 1).play()
      next.crossFadeFrom(previous, 0.3, false)
      walking.current = wantWalk
    }
    const distance = Math.hypot(camera.position.x - anchor[0], camera.position.z - anchor[2])
    const interval = !local && touched.current && distance > 9 ? (mobile ? 1 / 12 : 1 / 24) : 0
    pending.current += Math.min(delta, 0.05)
    if (pending.current >= interval) {
      mixer.update(pending.current)
      pending.current = 0
    }
  })

  return (
    <group position={position} rotation={[0, yaw, 0]} scale={scale} onClick={!interactive || !onSelect ? undefined : (event) => {
      if (event.delta > 6 || !landed?.current) return
      event.stopPropagation()
      onSelect()
    }}>
      <primitive object={model} />
    </group>
  )
}

function createShade(model: Object3D) {
  const copies = new Map<MeshStandardMaterial, MeshStandardMaterial>()
  const meshes: { mesh: Mesh; original: Material | Material[]; shaded: Material | Material[] }[] = []
  let isShaded = false

  const cloneMaterial = (material: Material) => {
    if (!(material instanceof MeshStandardMaterial)) return material
    const copy = copies.get(material) ?? material.clone()
    copies.set(material, copy)
    return copy
  }

  model.traverse((object) => {
    const mesh = object as Mesh
    if (!mesh.isMesh) return
    const original = mesh.material
    meshes.push({ mesh, original, shaded: Array.isArray(original) ? original.map(cloneMaterial) : cloneMaterial(original) })
  })

  return {
    apply(brightness: number) {
      const dim = brightness < 1
      if (isShaded !== dim) {
        for (const { mesh, original, shaded } of meshes) mesh.material = dim ? shaded : original
        isShaded = dim
      }
      if (!dim) return
      for (const [original, copy] of copies) {
        copy.color.copy(original.color).multiplyScalar(brightness)
        copy.emissiveIntensity = original.emissiveIntensity * brightness
      }
    },
    dispose() {
      if (isShaded) {
        for (const { mesh, original } of meshes) mesh.material = original
      }
      for (const copy of copies.values()) copy.dispose()
    },
  }
}

export function preloadCharacters(ids: readonly Archetype[] = archetypeIds) {
  preloadGardenModel(characterRig)
  preloadGardenModel(characterMovement)
  for (const id of ids) {
    const { right, left } = heldGear[id]
    preloadGardenModel(archetypes[id].url)
    preloadGardenModel(right)
    if (left) preloadGardenModel(left)
  }
}
