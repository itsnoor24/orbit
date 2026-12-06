import { useLayoutEffect, useRef, type RefObject } from 'react'
import { useFrame } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import {
  AdditiveBlending, BufferAttribute, BufferGeometry, DataTexture, LinearFilter, MathUtils, RingGeometry,
  type Group, type Mesh, type MeshBasicMaterial, type Points, type PointsMaterial,
} from 'three'
import { playArrival } from '../audio/effects'
import type { PlacedAttendee } from './attendees'
import { archetypes, characterMovement } from './characterAssets'
import { Npc } from './Npc'
import { AttendeeNameplate } from './AttendeeNameplate'
import { SelectionAura } from './SelectionAura'

export const DESCENT_SECONDS = 1
const AFTERGLOW_SECONDS = 0.6
const sparks = new Float32Array(Array.from({ length: 10 }, (_, index) => {
  const angle = index * Math.PI * (3 - Math.sqrt(5))
  const radius = 0.24 + (index % 4) * 0.09
  return [Math.cos(angle) * radius, 0.04 + (index % 5) * 0.052, Math.sin(angle) * radius]
}).flat())
export const sparkGeometry = new BufferGeometry().setAttribute('position', new BufferAttribute(sparks, 3))
const rippleGeometry = new RingGeometry(0.48, 0.54, 28)

function softSparkTexture() {
  const size = 16
  const pixels = new Uint8Array(size * size * 4).fill(255)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const radius = Math.hypot((x + 0.5) * 2 / size - 1, (y + 0.5) * 2 / size - 1)
      pixels[(y * size + x) * 4 + 3] = 255 * (1 - Math.min(radius, 1)) ** 2
    }
  }
  const texture = new DataTexture(pixels, size, size)
  texture.magFilter = LinearFilter
  texture.minFilter = LinearFilter
  texture.needsUpdate = true
  return texture
}

export const sparkTexture = softSparkTexture()

export function AttendeeArrival({ attendee, descend, active, paused, mobile, local, reducedMotion, selected, discoveryReady, dimmed, onSelect, onLand }: {
  attendee: PlacedAttendee
  descend: boolean
  active: boolean
  paused: boolean
  mobile: boolean
  local: boolean
  reducedMotion: boolean
  selected: boolean
  discoveryReady: Map<string, RefObject<boolean>>
  dimmed: boolean
  onSelect?: () => void
  onLand?: () => void
}) {
  const body = useRef<Group>(null)
  const ripple = useRef<Mesh>(null)
  const rippleMaterial = useRef<MeshBasicMaterial>(null)
  const particles = useRef<Points>(null)
  const particleMaterial = useRef<PointsMaterial>(null)
  const elapsed = useRef(descend ? 0 : DESCENT_SECONDS + AFTERGLOW_SECONDS + 1)
  const landed = useRef(!descend)
  const settled = useRef(!descend)
  const { slot, archetype } = attendee
  const displayName = local ? 'You' : (attendee.profile?.fullName || '')
  const color = archetypes[archetype].color
  const landing = useGLTF(characterMovement).animations.find((clip) => clip.name === 'Jump_Land')

  useLayoutEffect(() => {
    if (!active || local) return
    discoveryReady.set(attendee.id, settled)
    return () => { discoveryReady.delete(attendee.id) }
  }, [active, attendee.id, discoveryReady, local])

  useFrame((_, delta) => {
    if (!active || paused || !body.current || elapsed.current > DESCENT_SECONDS + AFTERGLOW_SECONDS) return
    elapsed.current += Math.min(delta, 0.1)
    if (reducedMotion) elapsed.current = DESCENT_SECONDS + AFTERGLOW_SECONDS + 0.01
    const t = Math.min(elapsed.current / DESCENT_SECONDS, 1)
    // Move quickly through the air, then brake gently before making contact.
    body.current.position.y = 4.3 * (1 - MathUtils.smoothstep(t, 0, 1))
    if (t < 1) return
    if (!landed.current) {
      landed.current = true
      playArrival()
      onLand?.()
    }

    const glow = Math.min((elapsed.current - DESCENT_SECONDS) / AFTERGLOW_SECONDS, 1)
    if (glow === 1) settled.current = true
    if (ripple.current && rippleMaterial.current) {
      ripple.current.visible = glow < 1
      ripple.current.scale.setScalar(0.25 + glow * 1.35)
      rippleMaterial.current.opacity = 0.34 * (1 - glow) ** 2
    }
    if (particles.current && particleMaterial.current) {
      particles.current.visible = glow < 1
      particles.current.position.y = glow * 0.27
      particles.current.scale.setScalar(0.45 + glow * 0.85)
      particleMaterial.current.opacity = 0.51 * (1 - glow)
    }
  }, -1)

  return (
    <group name={local ? 'player-avatar' : attendee.id} position={slot.position} visible={active}>
      <group ref={body} position-y={descend ? 4.3 : 0}>
        <Npc archetype={archetype} position={[0, 0, 0]} anchor={slot.position} yaw={slot.yaw}
          phase={slot.idlePhase} landed={landed} landingClip={landing} mobile={mobile} local={local}
          settled={!descend} onSelect={onSelect} dimmed={dimmed} discoveryReady={settled} reducedMotion={reducedMotion} />
        {displayName && <AttendeeNameplate
          displayName={displayName} archetype={archetype} paused={paused} reducedMotion={reducedMotion}
        />}
      </group>
      {selected && <SelectionAura color={color} reducedMotion={reducedMotion} />}
      <mesh ref={ripple} geometry={rippleGeometry} visible={false} position-y={0.025} rotation-x={-Math.PI / 2} raycast={() => undefined}>
        <meshBasicMaterial ref={rippleMaterial} color={color} transparent depthWrite={false} blending={AdditiveBlending} />
      </mesh>
      <points ref={particles} geometry={sparkGeometry} visible={false} raycast={() => undefined}>
        <pointsMaterial ref={particleMaterial} map={sparkTexture} size={0.095} color={color}
          transparent depthWrite={false} blending={AdditiveBlending} />
      </points>
    </group>
  )
}
