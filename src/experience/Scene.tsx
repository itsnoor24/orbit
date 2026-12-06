import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { useGardenModel } from './gardenModels'
import { useFrame, useThree } from '@react-three/fiber'
import { MathUtils, PerspectiveCamera, Vector3 } from 'three'
import { debugSink, qualitySink } from '../debug'
import { CameraRig } from './CameraRig'
import { EveningSky } from './EveningSky'
import { grade } from './grade'
import { Lighting } from './Lighting'
import { Particles } from './Particles'
import { AttendeeArrival } from './AttendeeArrival'
import { DiscoveryGlow } from './DiscoveryGlow'
import { PropArrival } from './PropArrival'
import type { PropCluster } from './propClusters'
import { type PlacedAttendee } from './attendees'
import type { GroundPosition } from './spawnSlots'
import { World } from './World'
import { arrivalFor, type WorldInfo } from './buildWorld'
import { archetypeIds, archetypes, characterRig, characterMovement } from './characterAssets'

type SceneProps = {
  info: WorldInfo | null
  attendees: PlacedAttendee[]
  localId: string
  opensProp: boolean
  arrivingIds: ReadonlySet<string>
  discoveryActive: boolean
  discoveryMatches: ReadonlySet<string>
  findSelfRequest: RefObject<boolean>
  cameraPosition: GroundPosition | undefined
  mobile: boolean
  mode: 'boot' | 'intro' | 'play'
  paused: boolean
  shadows: boolean
  shadowMap: number
  petals: number
  flies: number
  onReady: (info: WorldInfo) => void
  onCharactersReady: () => void
  onComplete: () => void
  onLow: () => void
  onHigh: () => void
  onLost: () => void
  selected: PlacedAttendee | undefined
  onSelect: (id: string) => void
}

export function Scene({
  info,
  attendees,
  localId,
  opensProp,
  arrivingIds,
  discoveryActive,
  discoveryMatches,
  findSelfRequest,
  cameraPosition,
  mobile,
  mode,
  paused,
  shadows,
  shadowMap,
  petals,
  flies,
  onReady,
  onCharactersReady,
  onComplete,
  onLow,
  onHigh,
  onLost,
  selected,
  onSelect,
}: SceneProps) {
  const arrival = useMemo(() => info && cameraPosition ? arrivalFor(info, cameraPosition) : null, [info, cameraPosition])
  const [arriving, setArriving] = useState(false)
  const [playerLanded, setPlayerLanded] = useState(false)
  const [reducedMotion] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const local = attendees.find((attendee) => attendee.id === localId)
  const discoveryReady = useMemo(() => new Map<string, RefObject<boolean>>(), [])
  const introAtmosphere = useRef({ mist: 1, wind: new Vector3(1, 0, 0) })
  const gatherings = new Map<PropCluster, PlacedAttendee[]>()
  for (const attendee of attendees) {
    if (!attendee.prop) continue
    const visitors = gatherings.get(attendee.prop)
    if (visitors) visitors.push(attendee)
    else gatherings.set(attendee.prop, [attendee])
  }

  function renderAttendee(attendee: PlacedAttendee, propReady = true) {
    const own = attendee.id === localId
    const active = propReady && (own ? arriving : mode === 'play')
    return <AttendeeArrival
      key={attendee.id}
      attendee={attendee}
      descend={own || arrivingIds.has(attendee.id)}
      active={active}
      paused={paused}
      mobile={mobile}
      local={own}
      reducedMotion={reducedMotion}
      selected={!paused && attendee.id === selected?.id}
      discoveryReady={discoveryReady}
      dimmed={!own && discoveryActive && !discoveryMatches.has(attendee.id)}
      onSelect={active && mode === 'play' && !paused && !selected ? () => onSelect(attendee.id) : undefined}
      onLand={own ? () => setPlayerLanded(true) : undefined}
    />
  }

  return (
    <>
      <color attach="background" args={[grade.clear]} />
      <fog attach="fog" args={[grade.fog, grade.fogNear, grade.fogFar]} />
      <Lighting shadows={shadows} mapSize={shadowMap} />
      <EveningSky introAtmosphere={introAtmosphere} />
      <Suspense fallback={null}>
        <World onReady={onReady} />
      </Suspense>
      {local && <Suspense fallback={null}>
        <CharactersReady onReady={onCharactersReady} />
        <DiscoveryGlow attendees={attendees} matches={discoveryMatches} ready={discoveryReady}
          paused={paused} reducedMotion={reducedMotion} />
        {attendees.filter(({ prop }) => !prop).map((attendee) => renderAttendee(attendee))}
        {[...gatherings].map(([prop, visitors]) => {
          const own = visitors.some(({ id }) => id === localId)
          const animate = visitors.every(({ id }) => id === localId ? opensProp : arrivingIds.has(id))
          return <Suspense key={prop.id} fallback={null}>
            <PropArrival prop={prop} animate={animate} active={own ? arriving : mode === 'play'}
              paused={paused} reducedMotion={reducedMotion} mobile={mobile}>
              {(ready) => visitors.map((attendee) => renderAttendee(attendee, ready))}
            </PropArrival>
          </Suspense>
        })}
      </Suspense>}
      <Particles count={petals} flyCount={flies} />
      <CameraRig info={arrival} target={local?.slot.position} face={paused ? undefined : selected?.slot.position} localId={localId} findSelfRequest={findSelfRequest}
        reducedMotion={reducedMotion} playerLanded={playerLanded} mode={mode} paused={paused || !!selected}
        introAtmosphere={introAtmosphere} onArrival={() => setArriving(true)} onComplete={onComplete} />
      <ProfileFraming selected={paused ? undefined : selected} reducedMotion={reducedMotion} />
      <AdaptiveQuality enabled={mode === 'play' && !paused} onLow={onLow} onHigh={onHigh} />
      <PerfProbe />
      <ContextGuard onLost={onLost} />
    </>
  )
}

/** Leave room for the profile while the camera stays at the same position and orientation. */
function ProfileFraming({ selected, reducedMotion }: { selected?: PlacedAttendee; reducedMotion: boolean }) {
  const point = useMemo(() => new Vector3(), [])
  useFrame(({ camera }, delta) => {
    if (!(camera instanceof PerspectiveCamera) || (!selected && !camera.filmOffset)) return
    const projection = camera.projectionMatrix.elements
    let target = 0
    if (selected) {
      const [x, y, z] = selected.slot.position
      point.set(x, y + 0.65, z).project(camera)
      // Behind the camera or far off to the side, a large lens shift skews the whole view.
      // Cap the shift; the camera rig turns to face off-screen attendees instead.
      const naturalX = point.z > 1 ? 0 : MathUtils.clamp(point.x + projection[8], -1, 0.3)
      target = Math.max(0, naturalX + 0.14) * camera.getFilmWidth() / projection[0]
    }
    const next = reducedMotion ? target : MathUtils.damp(camera.filmOffset, target, 9, delta)
    camera.filmOffset = Math.abs(next - target) < 0.005 ? target : next
    camera.updateProjectionMatrix()
  })
  return null
}

const characterUrls = [characterRig, characterMovement, ...archetypeIds.map((id) => archetypes[id].url)]

function CharactersReady({ onReady }: { onReady: () => void }) {
  useLayoutEffect(onReady, [onReady])
  return characterUrls.map((url) => <CharacterAsset key={url} url={url} />)
}

function CharacterAsset({ url }: { url: string }) {
  useGardenModel(url)
  return null
}

function AdaptiveQuality({
  enabled,
  onLow,
  onHigh,
}: {
  enabled: boolean
  onLow: () => void
  onHigh: () => void
}) {
  const elapsed = useRef(0)
  const slow = useRef(0)
  const fast = useRef(0)
  const cool = useRef(0)

  useFrame((_, delta) => {
    if (!enabled) {
      elapsed.current = 0
      slow.current = 0
      fast.current = 0
      return
    }
    const dt = Math.min(delta, 0.05)
    elapsed.current += dt
    if (elapsed.current < 3) return
    const fps = dt > 0 ? 1 / dt : 60
    if (fps < 30) {
      slow.current += dt
      fast.current = 0
    } else if (fps > 55) {
      fast.current += dt
      slow.current = 0
    } else {
      slow.current = 0
      fast.current = 0
    }
    cool.current = Math.max(0, cool.current - dt)
    if (cool.current > 0) return
    if (slow.current > 1.5) {
      slow.current = 0
      cool.current = 2.5
      onLow()
    } else if (fast.current > 2.5) {
      fast.current = 0
      cool.current = 2.5
      onHigh()
    }
  })

  return null
}

function PerfProbe() {
  const gl = useThree((state) => state.gl)
  const camera = useThree((state) => state.camera)
  const fps = useRef(0)
  const wait = useRef(0)

  useFrame((_, delta) => {
    const instant = delta > 0 ? 1 / delta : 0
    fps.current = fps.current === 0 ? instant : fps.current * 0.9 + instant * 0.1
    wait.current += delta
    if (wait.current < 0.25 || !debugSink.onSample) return
    wait.current = 0
    debugSink.onSample({
      fps: fps.current,
      calls: gl.info.render.calls,
      triangles: gl.info.render.triangles,
      dpr: qualitySink.dpr,
      shadows: qualitySink.shadows,
      x: camera.position.x,
      y: camera.position.y,
      z: camera.position.z,
    })
  })

  return null
}

function ContextGuard({ onLost }: { onLost: () => void }) {
  const gl = useThree((state) => state.gl)

  useEffect(() => {
    const canvas = gl.domElement
    const lost = (event: Event) => {
      event.preventDefault()
      onLost()
    }
    canvas.addEventListener('webglcontextlost', lost)
    return () => canvas.removeEventListener('webglcontextlost', lost)
  }, [gl, onLost])

  return null
}
