import { useMemo, useRef, type RefObject } from 'react'
import { useGLTF } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import {
  AdditiveBlending, Box3, Color, DataTexture, DynamicDrawUsage, LinearFilter, MathUtils,
  Object3D, PlaneGeometry, type InstancedMesh,
} from 'three'
import type { PlacedAttendee } from './attendees'
import { archetypeIds, archetypes } from './characterAssets'
import { WORLD_CHARACTER_SCALE } from './Npc'
import { bodyAt } from './strollBodies'

const NO_RAYCAST = () => undefined
const archetypeUrls = archetypeIds.map((id) => archetypes[id].url)
const plane = new PlaneGeometry(1, 1)
const gold = new Color('#ffdfaa')
const trailGold = new Color('#ffc16f')
const TRAIL_HEIGHT = 3.6
const GLINT_OFFSET = 0.65
const HALO_CENTER = 0.67
const HALO_HEIGHT = 1.52

function glowTexture(alpha: (x: number, y: number) => number) {
  const size = 96
  const pixels = new Uint8Array(size * size * 4).fill(255)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      pixels[(y * size + x) * 4 + 3] = 255 * Math.min(1, alpha(
        2 * (x + 0.5) / size - 1, 2 * (y + 0.5) / size - 1,
      ))
    }
  }
  const texture = new DataTexture(pixels, size, size)
  texture.minFilter = texture.magFilter = LinearFilter
  texture.needsUpdate = true
  return texture
}

const ring = glowTexture((x, y) => {
  const edge = Math.hypot(x, y) - 0.69
  return 0.50 * Math.exp(-((edge / 0.024) ** 2)) + 0.20 * Math.exp(-((edge / 0.10) ** 2))
})

// A single billboard contains the soft body glow and the four-point glint.
const halo = glowTexture((x, y) => {
  const radius = Math.hypot(x, (y + 0.24) / 0.70)
  const aura = 0.47 * Math.max(0, 1 - radius ** 2) ** 2
  const dy = y - GLINT_OFFSET
  const glint = Math.sqrt(Math.abs(x) / 0.14) + Math.sqrt(Math.abs(dy) / 0.13)
  const sparkle = 0.95 * Math.max(0, 1 - glint ** 2)
  return aura + sparkle + 0.20 * Math.exp(-((x ** 2 + dy ** 2) / 0.010))
})

// A bright core with a soft edge narrows and fades toward the sky.
const trail = glowTexture((x, y) => {
  const rise = (y + 1) / 2
  const width = 1 - 0.72 * rise
  const edge = x / width
  const core = Math.exp(-((edge / 0.16) ** 2))
  const fringe = Math.exp(-((edge / 0.44) ** 2))
  const fade = MathUtils.smoothstep(rise, 0, 0.035) * (1 - MathUtils.smoothstep(rise, 0.18, 1))
  return (0.78 * core + 0.28 * fringe) * fade
})

export function DiscoveryGlow({ attendees, matches, ready, paused, reducedMotion }: {
  attendees: readonly PlacedAttendee[]
  matches: ReadonlySet<string>
  ready: ReadonlyMap<string, RefObject<boolean>>
  paused: boolean
  reducedMotion: boolean
}) {
  const models = useGLTF(archetypeUrls)
  const heights = useMemo(() => models.map(({ scene }) =>
    new Box3().setFromObject(scene).max.y * WORLD_CHARACTER_SCALE,
  ), [models])
  const feet = useRef<InstancedMesh>(null)
  const crowns = useRef<InstancedMesh>(null)
  const trails = useRef<InstancedMesh>(null)
  const fades = useRef(new Map<string, number>())
  const time = useRef(0)
  const scratch = useMemo(() => ({ pose: new Object3D(), tint: new Color() }), [])
  const capacity = 2 ** Math.ceil(Math.log2(Math.max(32, attendees.length)))

  useFrame(({ camera }, delta) => {
    const floorMesh = feet.current
    const haloMesh = crowns.current
    const trailMesh = trails.current
    if (!floorMesh || !haloMesh || !trailMesh || paused) return
    const levels = fades.current
    if (!matches.size && !levels.size && !floorMesh.count) return
    const dt = Math.min(delta, 0.05)
    time.current += dt
    const { pose, tint } = scratch
    let count = 0

    for (const attendee of attendees) {
      const { id, slot } = attendee
      if (!ready.get(id)?.current) {
        levels.delete(id)
        continue
      }
      const target = Number(matches.has(id))
      const previous = levels.get(id) ?? 0
      if (!target && !previous) continue
      const fade = reducedMotion ? target : MathUtils.damp(previous, target, 8, dt)
      if (fade < 0.005 && !target) {
        levels.delete(id)
        continue
      }
      levels.set(id, fade)

      const [homeX, y, homeZ] = slot.position
      const body = bodyAt(id)
      const x = body?.x ?? homeX
      const z = body?.z ?? homeZ
      const distance = Math.hypot(camera.position.x - x, camera.position.z - z)
      const nearby = 1 - MathUtils.smoothstep(distance, 19, 32)
      if (!nearby) continue
      const pulse = reducedMotion ? 1 : 0.91 + 0.09 * Math.sin(time.current * 1.9 + slot.idlePhase)

      pose.position.set(x, y + 0.022, z)
      pose.rotation.set(-Math.PI / 2, 0, 0)
      pose.scale.setScalar(1.16)
      pose.updateMatrix()
      floorMesh.setMatrixAt(count, pose.matrix)
      floorMesh.setColorAt(count, tint.copy(gold).multiplyScalar(fade * nearby * pulse))

      const height = heights[archetypeIds.indexOf(attendee.archetype)]
      pose.position.set(x, y + height * HALO_CENTER, z)
      pose.quaternion.copy(camera.quaternion)
      pose.scale.set(1.1, height * HALO_HEIGHT, 1)
      pose.updateMatrix()
      haloMesh.setMatrixAt(count, pose.matrix)
      haloMesh.setColorAt(count, tint.multiplyScalar(0.54))

      const glintY = y + height * (HALO_CENTER + GLINT_OFFSET * HALO_HEIGHT / 2)
      pose.position.set(x, glintY + TRAIL_HEIGHT / 2 - 0.10, z)
      pose.rotation.set(0, Math.atan2(camera.position.x - x, camera.position.z - z), 0)
      pose.scale.set(0.50, TRAIL_HEIGHT, 1)
      pose.updateMatrix()
      trailMesh.setMatrixAt(count, pose.matrix)
      trailMesh.setColorAt(count, tint.copy(trailGold).multiplyScalar(fade * nearby * pulse))
      count++
    }

    for (const id of levels.keys()) {
      if (!ready.has(id)) levels.delete(id)
    }
    for (const mesh of [floorMesh, haloMesh, trailMesh]) {
      mesh.count = count
      if (!count) continue
      mesh.instanceMatrix.needsUpdate = true
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    }
  })

  return (
    <>
      <instancedMesh key={`ring-${capacity}`} ref={feet} args={[plane, undefined, capacity]} count={0}
        instanceMatrix-usage={DynamicDrawUsage} frustumCulled={false} raycast={NO_RAYCAST} name="discovery-rings">
        <meshBasicMaterial map={ring} transparent depthWrite={false} toneMapped={false} fog={false} blending={AdditiveBlending} />
      </instancedMesh>
      <instancedMesh key={`halo-${capacity}`} ref={crowns} args={[plane, undefined, capacity]} count={0}
        instanceMatrix-usage={DynamicDrawUsage} frustumCulled={false} raycast={NO_RAYCAST} name="discovery-halos">
        <meshBasicMaterial map={halo} transparent depthWrite={false} toneMapped={false} fog={false} blending={AdditiveBlending} />
      </instancedMesh>
      <instancedMesh key={`trail-${capacity}`} ref={trails} args={[plane, undefined, capacity]} count={0}
        instanceMatrix-usage={DynamicDrawUsage} frustumCulled={false} raycast={NO_RAYCAST} name="discovery-trails">
        <meshBasicMaterial map={trail} transparent depthWrite={false} toneMapped={false} fog={false} blending={AdditiveBlending} />
      </instancedMesh>
    </>
  )
}
