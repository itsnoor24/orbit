import { useLayoutEffect, useRef, type RefObject } from 'react'
import { useFrame } from '@react-three/fiber'
import { useGardenModel } from './gardenModels'
import {
  AdditiveBlending, BufferAttribute, BufferGeometry, DataTexture, LinearFilter, MathUtils, RingGeometry,
  type Group, type Mesh, type MeshBasicMaterial, type Points, type PointsMaterial,
} from 'three'
import { playArrival } from '../audio/effects'
import type { PlacedAttendee } from './attendees'
import { archetypes, characterMovement } from './characterAssets'
import { Npc } from './Npc'
import { AttendeeNameplate } from './AttendeeNameplate'
import { PlayerAura } from './PlayerAura'
import { SelectionAura } from './SelectionAura'
import { crowded, publishBody, releaseBody } from './strollBodies'

export const DESCENT_SECONDS = 1
const AFTERGLOW_SECONDS = 0.6
const REACH = 0.62
const BODY_GAP = 1.16
const WALK_SPEED = 0.36
// Each outing is a step of their own: back from the prop, to one side, or back again.
// Tangent is flipped per seat so neighbors do not set off in the same direction.
const outings = [
  [0.06, 0.55],
  [0.1, 0.2],
  [-0.08, 0.38],
] as const
const sparks = new Float32Array(Array.from({ length: 10 }, (_, index) => {
  const angle = index * Math.PI * (3 - Math.sqrt(5))
  const radius = 0.24 + (index % 4) * 0.09
  return [Math.cos(angle) * radius, 0.04 + (index % 5) * 0.052, Math.sin(angle) * radius]
}).flat())
export const sparkGeometry = new BufferGeometry().setAttribute('position', new BufferAttribute(sparks, 3))
const rippleGeometry = new RingGeometry(0.48, 0.54, 28)

/** A short step from this person's own seat. Radial is away from the prop, tangent is along it. */
function stepFromSeat(
  hx: number, hz: number, cx: number, cz: number,
  tangent: number, radial: number, minRadius: number,
) {
  const dx = hx - cx
  const dz = hz - cz
  const len = Math.hypot(dx, dz) || 1
  const rx = dx / len
  const rz = dz / len
  let x = hx + -rz * tangent + rx * radial
  let z = hz + rx * tangent + rz * radial
  const px = x - cx
  const pz = z - cz
  const fromProp = Math.hypot(px, pz)
  if (fromProp < minRadius) {
    x = cx + (px / fromProp) * minRadius
    z = cz + (pz / fromProp) * minRadius
  }
  const ox = x - hx
  const oz = z - hz
  const reach = Math.hypot(ox, oz)
  if (reach > REACH) {
    x = hx + (ox / reach) * REACH
    z = hz + (oz / reach) * REACH
  }
  return [x, z] as const
}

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
  const stroll = useRef<Group>(null)
  const pacing = useRef(false)
  const leg = useRef<'idle' | 'walk'>('idle')
  const returning = useRef(true)
  const outing = useRef(0)
  const goalX = useRef(0)
  const goalZ = useRef(0)
  const ripple = useRef<Mesh>(null)
  const rippleMaterial = useRef<MeshBasicMaterial>(null)
  const particles = useRef<Points>(null)
  const particleMaterial = useRef<PointsMaterial>(null)
  const elapsed = useRef(descend ? 0 : DESCENT_SECONDS + AFTERGLOW_SECONDS + 1)
  const landed = useRef(!descend)
  const settled = useRef(!descend)
  const { slot, archetype, prop } = attendee
  const paceClock = useRef(slot.idlePhase * 1.7)
  const idleLeft = useRef(0.7 + slot.idlePhase * 1.15)
  const seatSign = Number(slot.id.slice(slot.id.lastIndexOf('-') + 1)) % 2 === 0 ? 1 : -1
  const displayName = local ? 'You' : (attendee.profile?.fullName || '')
  const color = archetypes[archetype].color
  const landing = useGardenModel(characterMovement).animations.find((clip) => clip.name === 'Jump_Land')

  useLayoutEffect(() => {
    const pivot = stroll.current
    if (!pivot) return
    pivot.rotation.y = slot.yaw
    const [hx, , hz] = slot.position
    goalX.current = hx
    goalZ.current = hz
    if (!prop) return
    publishBody(attendee.id, hx, hz)
    return () => releaseBody(attendee.id)
  }, [attendee.id, prop, slot.position, slot.yaw])

  // Before the discovery light, so the beam uses this frame's step.
  useFrame((_, delta) => {
    const pivot = stroll.current
    if (!pivot || !prop || reducedMotion) return
    const [hx, , hz] = slot.position
    const [cx, , cz] = prop.position
    if (!landed.current) {
      publishBody(attendee.id, hx, hz)
      return
    }
    const step = paused || !active ? 0 : Math.min(delta, 0.05)
    let x = hx + pivot.position.x
    let z = hz + pivot.position.z
    let moving = false

    if (step > 0) {
      paceClock.current += step
      if (leg.current === 'idle') {
        idleLeft.current -= step
        if (idleLeft.current <= 0) {
          returning.current = !returning.current
          if (returning.current) {
            goalX.current = hx
            goalZ.current = hz
          } else {
            const scale = 0.82 + (slot.idlePhase % 1) * 0.36
            const [tangent, radial] = outings[outing.current % outings.length]
            outing.current += 1
            const next = stepFromSeat(hx, hz, cx, cz, tangent * seatSign * scale, radial * scale, prop.model.radius + 0.62)
            if (crowded(attendee.id, next[0], next[1], BODY_GAP)) {
              goalX.current = hx
              goalZ.current = hz
              returning.current = true
            } else {
              goalX.current = next[0]
              goalZ.current = next[1]
            }
          }
          leg.current = 'walk'
        }
      }
      if (leg.current === 'walk') {
        const dx = goalX.current - x
        const dz = goalZ.current - z
        const dist = Math.hypot(dx, dz)
        if (dist < 0.045) {
          x = goalX.current
          z = goalZ.current
          leg.current = 'idle'
          const pause = returning.current ? 3.6 : 2.2
          const spread = returning.current ? 2.1 : 1.3
          idleLeft.current = pause + ((slot.idlePhase * 1.7 + outing.current) % 1) * spread
        } else {
          const speed = WALK_SPEED + (slot.idlePhase % 1) * 0.08
          const move = Math.min(speed * step, dist)
          const nx = x + (dx / dist) * move
          const nz = z + (dz / dist) * move
          if (crowded(attendee.id, nx, nz, BODY_GAP)) {
            leg.current = 'idle'
            returning.current = false
            idleLeft.current = 1.5 + (slot.idlePhase % 1) * 1.2
          } else {
            x = nx
            z = nz
            moving = true
          }
        }
      }
    }

    pacing.current = moving
    publishBody(attendee.id, x, z)
    pivot.position.set(x - hx, 0, z - hz)
    if (step > 0) {
      const look = moving ? 0 : Math.sin(paceClock.current * 0.52 + slot.idlePhase * 2) * 0.38
      const face = moving
        ? Math.atan2(goalX.current - x, goalZ.current - z)
        : Math.atan2(cx - x, cz - z) + look
      const turn = Math.atan2(Math.sin(face - pivot.rotation.y), Math.cos(face - pivot.rotation.y))
      pivot.rotation.y += turn * (1 - Math.exp(-6 * step))
    }
  }, -1)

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
        <group ref={stroll}>
          <Npc archetype={archetype} position={[0, 0, 0]} anchor={slot.position} yaw={0}
            phase={slot.idlePhase} landed={landed} landingClip={landing} mobile={mobile} local={local}
            settled={!descend} pace={prop && !reducedMotion ? pacing : undefined} onSelect={onSelect}
            dimmed={dimmed} discoveryReady={settled} reducedMotion={reducedMotion} />
          {displayName && <AttendeeNameplate
            displayName={displayName} archetype={archetype} local={local} paused={paused} reducedMotion={reducedMotion}
          />}
          {local && <PlayerAura landed={landed} paused={paused} reducedMotion={reducedMotion} />}
        </group>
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
