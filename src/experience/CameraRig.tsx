import { useCallback, useEffect, useMemo, useRef, type RefObject } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import gsap from 'gsap'
import { input, movementAxes } from '../input'
import {
  EYE_HEIGHT,
  INTRO_FLIGHT_SECONDS,
  INTRO_HOLD,
  INTRO_SECONDS,
  INTRO_START_SECONDS,
  PITCH_MAX,
  PITCH_MIN,
  STEP_HEIGHT,
  WALK_SPEED,
  WORLD_LIMIT,
} from './constants'
import type { WorldInfo } from './buildWorld'
import type { IntroAtmosphere } from './EveningSky'
import { grade } from './grade'
import type { GroundPosition } from './spawnSlots'
import { DESCENT_SECONDS } from './AttendeeArrival'
import { bodyAt } from './strollBodies'

const INTRO_START_PROGRESS = INTRO_START_SECONDS / INTRO_SECONDS

type Props = {
  info: WorldInfo | null
  mode: 'boot' | 'intro' | 'play'
  paused: boolean
  introAtmosphere: RefObject<IntroAtmosphere>
  target: GroundPosition | undefined
  /** Attendee whose profile is open; the camera turns to them if they are out of view. */
  face?: GroundPosition
  localId: string
  findSelfRequest: RefObject<boolean>
  reducedMotion: boolean
  playerLanded: boolean
  onArrival: () => void
  onComplete: () => void
}

export function CameraRig({
  info, mode, paused, introAtmosphere, target, face, localId, findSelfRequest, reducedMotion, playerLanded, onArrival, onComplete,
}: Props) {
  const camera = useThree((state) => state.camera)
  const scene = useThree((state) => state.scene)
  const proxy = useRef({ t: INTRO_START_PROGRESS })
  const tweenRef = useRef<gsap.core.Tween | null>(null)
  const finished = useRef(false)
  const arriving = useRef(false)
  const pausedRef = useRef(paused)
  const handed = useRef(false)
  const yaw = useRef(0)
  const pitch = useRef(0)
  const targetYaw = useRef(0)
  const targetPitch = useRef(0)
  const focusTime = useRef(0)
  const velocity = useRef(new THREE.Vector3())
  const feet = useRef(new THREE.Vector3())
  const forward = useMemo(() => new THREE.Vector3(), [])
  const right = useMemo(() => new THREE.Vector3(), [])
  const look = useMemo(() => new THREE.Vector3(), [])
  const euler = useMemo(() => new THREE.Euler(0, 0, 0, 'YXZ'), [])
  const quat = useMemo(() => new THREE.Quaternion(), [])
  const facePoint = useMemo(() => new THREE.Vector3(), [])
  const lastFace = useRef<GroundPosition | undefined>(undefined)
  const turning = useRef(false)

  pausedRef.current = paused

  const applyIntro = useCallback(
    (t: number) => {
      if (!info) return
      const elapsed = t * INTRO_SECONDS
      const flight = Math.min(1, elapsed / INTRO_FLIGHT_SECONDS)
      const descent = Math.max(0, (elapsed - INTRO_FLIGHT_SECONDS) / (INTRO_SECONDS - INTRO_FLIGHT_SECONDS))
      if (flight < 1) info.introFlight.getPoint(flight, camera.position)
      else info.introDescent.getPoint(descent, camera.position)

      info.introFlight.getTangent(flight, look)
      introAtmosphere.current.wind.copy(look)
      const heading = Math.atan2(look.z, look.x)
      // Use the descent's entry direction so the stair approach is independent of the landing spot.
      look.subVectors(info.introDescent.v1, info.introDescent.v0)
      const stairsHeading = Math.atan2(look.z, look.x)
      const turn = Math.atan2(Math.sin(stairsHeading - heading), Math.cos(stairsHeading - heading))
      const reveal = THREE.MathUtils.smoothstep(flight, INTRO_START_SECONDS / INTRO_FLIGHT_SECONDS, 0.9)
      const yaw = heading + turn * reveal
      const bank = THREE.MathUtils.smoothstep(flight, 0.08, 0.32) * (1 - THREE.MathUtils.smoothstep(flight, 0.4, 0.78))
      const noseDown = THREE.MathUtils.smoothstep(flight, 0.26, 0.72)
      const slope = THREE.MathUtils.lerp(0.08, -0.32, noseDown) + 0.24 * THREE.MathUtils.smoothstep(descent, 0.45, 1)
      look.set(Math.cos(yaw), slope, Math.sin(yaw))
      look.add(camera.position)
      if (target) {
        const framing = THREE.MathUtils.smoothstep(descent, 0.45, 0.96)
        const distance = Math.hypot(target[0] - camera.position.x, target[2] - camera.position.z)
        if (distance > 0.01) {
          look.x = THREE.MathUtils.lerp(look.x, camera.position.x + (target[0] - camera.position.x) / distance, framing)
          look.y = THREE.MathUtils.lerp(look.y, camera.position.y + (target[1] + 0.72 - camera.position.y) / distance, framing)
          look.z = THREE.MathUtils.lerp(look.z, camera.position.z + (target[2] - camera.position.z) / distance, framing)
        }
      }
      camera.up.set(0, 1, 0)
      camera.lookAt(look)
      camera.rotateZ(-bank * 0.25)
      const clearing = THREE.MathUtils.smoothstep(flight, 0.28, 0.93)
      introAtmosphere.current.mist = 1 - clearing
      if (scene.fog instanceof THREE.Fog) {
        scene.fog.near = grade.fogNear + 18 * clearing * (1 - descent)
        scene.fog.far = grade.fogFar + (17 + 18 * clearing) * (1 - descent)
      }
    },
    [camera, info, introAtmosphere, look, scene, target],
  )

  const finish = useCallback(() => {
    if (finished.current) return
    finished.current = true
    onComplete()
  }, [onComplete])

  const placed = useRef(false)

  useEffect(() => {
    if (!info || placed.current || mode === 'play') return
    placed.current = true
    applyIntro(INTRO_START_PROGRESS)
    camera.rotation.order = 'YXZ'
  }, [applyIntro, camera, info, mode])

  useEffect(() => {
    if (mode !== 'intro' || !info) return
    finished.current = false
    arriving.current = false
    handed.current = false
    proxy.current.t = INTRO_START_PROGRESS
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const tween = gsap.to(proxy.current, {
      t: 1,
      duration: reduce ? 0.01 : INTRO_SECONDS - INTRO_START_SECONDS,
      delay: reduce ? 0 : INTRO_HOLD,
      ease: 'none',
    })
    tweenRef.current = tween
    if (pausedRef.current) tween.pause()
    return () => {
      tween.kill()
      tweenRef.current = null
    }
  }, [mode, info])

  useEffect(() => {
    const tween = tweenRef.current
    if (!tween) return
    if (paused) tween.pause()
    else tween.resume()
  }, [paused])

  useFrame((_, delta) => {
    if (!info) return
    if (face !== lastFace.current) {
      lastFace.current = face
      turning.current = false
      if (face && handed.current && mode === 'play') {
        // Only turn when the person is off screen, e.g. opened from Discover rather than clicked.
        facePoint.set(face[0], face[1] + 0.65, face[2]).project(camera)
        turning.current = facePoint.z > 1 || Math.abs(facePoint.x) > 0.55 || Math.abs(facePoint.y) > 0.8
      }
    }
    if (face && turning.current && handed.current && mode === 'play') {
      const dx = face[0] - camera.position.x
      const dz = face[2] - camera.position.z
      const distance = Math.hypot(dx, dz)
      if (distance > 0.01) targetYaw.current = Math.atan2(-dx, -dz)
      targetPitch.current = THREE.MathUtils.clamp(
        Math.atan2(face[1] + 0.65 - camera.position.y, distance), PITCH_MIN, PITCH_MAX,
      )
      const dt = Math.min(delta, 0.05)
      yaw.current = reducedMotion ? targetYaw.current : dampAngle(yaw.current, targetYaw.current, 6, dt)
      pitch.current = reducedMotion ? targetPitch.current : THREE.MathUtils.damp(pitch.current, targetPitch.current, 6, dt)
      euler.set(pitch.current, yaw.current, 0, 'YXZ')
      camera.quaternion.setFromEuler(euler)
      focusTime.current = 0
      velocity.current.set(0, 0, 0)
      input.lookX = 0
      input.lookY = 0
      return
    }
    if (paused) {
      findSelfRequest.current = false
      if (focusTime.current > 0) {
        focusTime.current = 0
        targetYaw.current = yaw.current
        targetPitch.current = pitch.current
      }
      velocity.current.set(0, 0, 0)
      input.lookX = 0
      input.lookY = 0
      return
    }
    const dt = Math.min(delta, 0.05)

    if (mode === 'intro' || mode === 'boot') {
      if (mode === 'intro') {
        const t = proxy.current.t
        applyIntro(t >= 0.999 ? 1 : t)
        if (!arriving.current && t >= 1 - (DESCENT_SECONDS + 0.15) / INTRO_SECONDS) {
          arriving.current = true
          onArrival()
        }
      }
      handed.current = false
      if (mode === 'intro' && proxy.current.t >= 0.999 && playerLanded) finish()
      return
    }

    if (!handed.current) {
      euler.setFromQuaternion(camera.quaternion, 'YXZ')
      yaw.current = euler.y
      pitch.current = euler.x
      targetYaw.current = euler.y
      targetPitch.current = THREE.MathUtils.clamp(euler.x, PITCH_MIN, PITCH_MAX)
      feet.current.set(camera.position.x, camera.position.y - EYE_HEIGHT, camera.position.z)
      const grounded = info.collider.probeGround(feet.current.x, feet.current.z, feet.current.y, 2.4, 2.2)
      if (grounded !== null) {
        feet.current.y = grounded
        camera.position.y = grounded + EYE_HEIGHT
      }
      input.lookX = 0
      input.lookY = 0
      velocity.current.set(0, 0, 0)
      handed.current = true
    }

    if (findSelfRequest.current) {
      findSelfRequest.current = false
      focusTime.current = 0.85
    }
    if (focusTime.current > 0 && (input.lookX || input.lookY)) {
      focusTime.current = 0
      targetYaw.current = yaw.current
      targetPitch.current = pitch.current
    }
    const focusing = focusTime.current > 0 && target !== undefined
    if (focusing) {
      const body = bodyAt(localId)
      const dx = (body?.x ?? target[0]) - camera.position.x
      const dz = (body?.z ?? target[2]) - camera.position.z
      const distance = Math.hypot(dx, dz)
      if (distance > 0.01) targetYaw.current = Math.atan2(-dx, -dz)
      targetPitch.current = THREE.MathUtils.clamp(
        Math.atan2(target[1] + 0.88 - camera.position.y, distance), PITCH_MIN, PITCH_MAX,
      )
      focusTime.current = reducedMotion ? 0 : Math.max(0, focusTime.current - dt)
    } else {
      targetYaw.current -= input.lookX
      targetPitch.current = THREE.MathUtils.clamp(targetPitch.current + input.lookY, PITCH_MIN, PITCH_MAX)
    }
    input.lookX = 0
    input.lookY = 0

    const damping = focusing ? 7 : 22
    yaw.current = focusing && reducedMotion ? targetYaw.current : dampAngle(yaw.current, targetYaw.current, damping, dt)
    pitch.current = focusing && reducedMotion
      ? targetPitch.current
      : THREE.MathUtils.damp(pitch.current, targetPitch.current, damping, dt)

    euler.set(0, yaw.current, 0, 'YXZ')
    quat.setFromEuler(euler)
    forward.set(0, 0, -1).applyQuaternion(quat)
    right.set(1, 0, 0).applyQuaternion(quat)

    const axes = movementAxes()
    const wishX = (right.x * axes.x + forward.x * axes.y) * WALK_SPEED
    const wishZ = (right.z * axes.x + forward.z * axes.y) * WALK_SPEED
    const moving = axes.x !== 0 || axes.y !== 0
    const blend = 1 - Math.exp(-(moving ? 4.4 : 6.6) * dt)
    const velocityNow = velocity.current
    velocityNow.x += (wishX - velocityNow.x) * blend
    velocityNow.z += (wishZ - velocityNow.z) * blend

    let nextX = feet.current.x + velocityNow.x * dt
    let nextZ = feet.current.z + velocityNow.z * dt
    const feetY = feet.current.y
    const inside =
      nextX >= WORLD_LIMIT.minX &&
      nextX <= info.maxWalkX &&
      nextZ >= WORLD_LIMIT.minZ &&
      nextZ <= WORLD_LIMIT.maxZ
    if (!inside || info.collider.blocked(feet.current.x, feet.current.z, nextX, nextZ, feetY)) {
      const slide = slideStep(info, feet.current.x, feet.current.z, nextX, nextZ, feetY)
      nextX = slide.x
      nextZ = slide.z
      if (slide.stopped) {
        velocityNow.x = 0
        velocityNow.z = 0
      }
    }

    const ground = info.collider.probeGround(nextX, nextZ, feetY)
    const rise = ground === null ? Infinity : ground - feetY
    const drop = ground === null ? Infinity : feetY - ground
    if (ground === null || rise > STEP_HEIGHT || drop > 0.95) {
      velocityNow.x = 0
      velocityNow.z = 0
    } else {
      feet.current.x = nextX
      feet.current.z = nextZ
      feet.current.y = THREE.MathUtils.damp(feetY, ground, 16, dt)
    }

    camera.position.set(feet.current.x, feet.current.y + EYE_HEIGHT, feet.current.z)
    euler.set(pitch.current, yaw.current, 0, 'YXZ')
    camera.quaternion.setFromEuler(euler)
  })

  return null
}

function slideStep(
  info: WorldInfo,
  x: number,
  z: number,
  nextX: number,
  nextZ: number,
  feetY: number,
) {
  const xOk =
    nextX >= WORLD_LIMIT.minX &&
    nextX <= info.maxWalkX &&
    !info.collider.blocked(x, z, nextX, z, feetY)
  const zOk =
    nextZ >= WORLD_LIMIT.minZ &&
    nextZ <= WORLD_LIMIT.maxZ &&
    !info.collider.blocked(x, z, x, nextZ, feetY)
  if (xOk && !zOk) return { x: nextX, z, stopped: false }
  if (zOk && !xOk) return { x, z: nextZ, stopped: false }
  if (xOk && zOk) {
    if (Math.abs(nextX - x) >= Math.abs(nextZ - z)) return { x: nextX, z, stopped: false }
    return { x, z: nextZ, stopped: false }
  }
  return { x, z, stopped: true }
}

function dampAngle(current: number, target: number, lambda: number, dt: number) {
  const diff = Math.atan2(Math.sin(target - current), Math.cos(target - current))
  return current + diff * (1 - Math.exp(-lambda * dt))
}
