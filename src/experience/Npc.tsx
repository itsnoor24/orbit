import { useLayoutEffect, useMemo, useRef, type RefObject } from 'react'
import { useFrame } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import { clone as cloneSkeleton } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { AnimationMixer, LoopOnce, type AnimationClip, type Mesh } from 'three'
import { archetypeIds, archetypes, characterMovement, characterRig, type Archetype } from './characterAssets'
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
}

export const WORLD_CHARACTER_SCALE = 0.54

export function Npc({ archetype, position, anchor = position, yaw = 0, phase = 0, scale = WORLD_CHARACTER_SCALE, interactive = true, onSelect, landed, landingClip, mobile = false, local = false }: NpcProps) {
  const { url, idle } = archetypes[archetype]
  const gltf = useGLTF(url)
  const rig = useGLTF(characterRig)
  const model = useMemo(() => cloneSkeleton(gltf.scene), [gltf.scene])
  const mixer = useMemo(() => new AnimationMixer(model), [model])
  const idleClip = gltf.animations.find((clip) => clip.name === idle) ??
    rig.animations.find((clip) => clip.name === idle) ?? rig.animations.find((clip) => clip.name === 'Idle_A')
  const touched = useRef(false)
  const pending = useRef(0)

  useLayoutEffect(() => {
    model.traverse((object) => {
      const mesh = object as Mesh
      if (!mesh.isMesh) return
      mesh.castShadow = !mobile || local
      mesh.receiveShadow = true
    })
  }, [local, mobile, model])

  useLayoutEffect(() => {
    if (!idleClip) return
    const action = mixer.clipAction(idleClip).reset().play()
    action.time = phase % idleClip.duration
    touched.current = false
    pending.current = 0
    mixer.update(0)
    return () => {
      mixer.stopAllAction()
      mixer.uncacheRoot(model)
    }
  }, [idleClip, mixer, model, phase])

  useFrame(({ camera }, delta) => {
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
          // Three.js disables an action after fading it out, so re-enable it before blending back.
          idleAction.enabled = true
          idleAction.crossFadeFrom(landing, 0.14, false)
        }
        mixer.addEventListener('finished', resumeIdle)
      }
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

export function preloadCharacters() {
  useGLTF.preload(characterRig)
  useGLTF.preload(characterMovement)
  for (const id of archetypeIds) useGLTF.preload(archetypes[id].url)
}
