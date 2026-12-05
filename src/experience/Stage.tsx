import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useThree } from '@react-three/fiber'
import { useProgress } from '@react-three/drei'
import * as THREE from 'three'
import { qualitySink } from '../debug'
import { useControls } from '../useControls'
import { ArrivalCover, RotationCover } from '../onboarding/Onboarding'
import type { Archetype } from './characterAssets'
import { Interface } from '../ui/Interface'
import { Failure } from '../ui/Failure'
import { AttendeeProfile } from '../ui/AttendeeProfile'
import { playEffect } from '../audio/effects'
import { Scene } from './Scene'
import { preloadCharacters } from './Npc'
import { preloadWorld } from './World'
import { grade } from './grade'
import type { WorldInfo } from './buildWorld'
import { assignAttendees, type Attendee, type PlacedAttendee } from './attendees'
import { buildClusters } from './spawnSlots'
import { initialMockAttendees, mockAttendee, mockPopulation } from './mockAttendees'
import { useMockConnections } from './useMockConnections'

type Phase = 'boot' | 'intro' | 'play'

type Profile = {
  mobile: boolean
  fov: number
  antialias: boolean
  maxDpr: number
  dpr: number
  shadowMap: number
  petals: number
  flies: number
}

function readProfile(): Profile {
  const coarse = window.matchMedia('(pointer: coarse)').matches
  const mobile = coarse || /iPhone|iPad|Android/i.test(navigator.userAgent)
  const pixelRatio = window.devicePixelRatio || 1
  const shortSide = Math.min(window.screen.width, window.screen.height)
  return {
    mobile,
    fov: mobile ? (shortSide < 700 ? 68 : 58) : 54,
    antialias: !mobile,
    maxDpr: Math.min(pixelRatio, mobile ? 1.5 : 1.75),
    dpr: Math.min(pixelRatio, mobile ? (pixelRatio >= 3 ? 1.25 : 1.15) : 1.5),
    shadowMap: mobile ? 512 : 1024,
    petals: mobile ? 36 : 56,
    flies: mobile ? 10 : 16,
  }
}

export default function Stage({ local, portrait, startedPortrait, onBack }: {
  local: Attendee; portrait: boolean; startedPortrait: boolean; onBack: () => void
}) {
  const profile = useMemo(readProfile, [])
  const [launch, setLaunch] = useState(!portrait)
  const [cover, setCover] = useState(true)
  const [hasRotationCover, setHasRotationCover] = useState(startedPortrait || portrait)
  const [charactersReady, setCharactersReady] = useState(false)
  const [info, setInfo] = useState<WorldInfo | null>(null)
  const [phase, setPhase] = useState<Phase>('boot')
  const [failure, setFailure] = useState('')
  const { progress, active } = useProgress()

  useEffect(() => {
    preloadWorld()
    preloadCharacters()
  }, [])

  useLayoutEffect(() => {
    if (portrait) setHasRotationCover(true)
  }, [portrait])
  useEffect(() => {
    if (!launch || (info && charactersReady)) return
    const timer = window.setTimeout(() => setFailure('The garden took too long to load. Check your connection and try again.'), 45000)
    return () => window.clearTimeout(timer)
  }, [launch, info, charactersReady])
  const [debug, setDebug] = useState(false)
  const [mockAttendees, setMockAttendees] = useState(initialMockAttendees)
  const [attendees, setAttendees] = useState<PlacedAttendee[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const selected = attendees.find((attendee) => attendee.id === selectedId)
  const connections = useMockConnections(local.id)
  const nextMockId = useRef(0)
  const clusters = useMemo(() => info && buildClusters(info.collider), [info])
  useLayoutEffect(() => {
    if (clusters) setAttendees((previous) => assignAttendees(clusters, [local, ...mockAttendees], previous))
  }, [clusters, local, mockAttendees])
  const [dpr, setDpr] = useState(profile.dpr)
  const [shadows, setShadows] = useState(true)

  useEffect(() => {
    qualitySink.dpr = dpr
    qualitySink.shadows = shadows
  }, [dpr, shadows])

  const onReady = useCallback((next: WorldInfo) => setInfo(next), [])
  const onCharactersReady = useCallback(() => setCharactersReady(true), [])
  useEffect(() => {
    if (!portrait) setLaunch(true)
  }, [portrait])

  useEffect(() => {
    if (info && charactersReady && !portrait && phase === 'boot') setPhase('intro')
  }, [info, charactersReady, portrait, phase])

  useEffect(() => {
    if (phase === 'boot') return
    const timer = window.setTimeout(() => setCover(false), 1100)
    return () => window.clearTimeout(timer)
  }, [phase])

  const onComplete = useCallback(() => setPhase('play'), [])
  const onLost = useCallback(() => setFailure('The 3D view was interrupted.'), [])
  const onToggleDebug = useCallback(() => setDebug((open) => !open), [])
  const onSpawn = (id: Archetype) => {
    const index = ++nextMockId.current
    const attendee = mockAttendee('mock-' + index, id, index)
    setMockAttendees((current) => [...current, attendee])
  }
  const onPopulation = (total: number) => setMockAttendees((current) => mockPopulation(total, local, current))

  const onLow = useCallback(() => {
    setDpr((value) => {
      const floor = profile.mobile ? 0.9 : 1
      const next = Math.max(floor, Math.round((value - 0.12) * 100) / 100)
      if (next === value) setShadows(false)
      return next
    })
  }, [profile.mobile])
  const onHigh = useCallback(() => {
    setShadows(true)
    setDpr((value) => Math.min(profile.maxDpr, Math.round((value + 0.08) * 100) / 100))
  }, [profile.maxDpr])

  const canSelect = useControls({
    look: phase === 'play' && !portrait && !selected,
    onToggleDebug,
  })
  const onSelect = (id: string) => {
    if (!canSelect() || !attendees.some((attendee) => attendee.id === id)) return
    playEffect('popup')
    setSelectedId(id)
  }

  if (failure) return <Failure message={failure} onBack={onBack} />

  const rotationVisible = portrait || (hasRotationCover && phase === 'boot')

  return (
    <div className="stage">
      {launch && <>
        <Canvas
          fallback={<Failure message="This browser couldn’t start the 3D view." onBack={onBack} />}
          className="webgl"
          style={{ position: 'absolute' }}
          dpr={dpr}
          shadows={shadows ? 'soft' : false}
          resize={{ scroll: true, debounce: 0 }}
          camera={{ fov: profile.fov, near: 0.08, far: 120, position: [0, 7.5, -6] }}
          gl={{
            antialias: profile.antialias,
            alpha: false,
            stencil: false,
            depth: true,
            powerPreference: 'default',
            failIfMajorPerformanceCaveat: false,
          }}
          onCreated={({ gl }) => {
            gl.toneMapping = THREE.AgXToneMapping
            gl.toneMappingExposure = grade.exposure
            gl.outputColorSpace = THREE.SRGBColorSpace
            gl.setClearColor(grade.clear)
            gl.debug.checkShaderErrors = false
          }}
        >
          <CameraFov fov={profile.fov} />
          <FitViewport />
          <Scene
            info={info}
            attendees={attendees}
            cameraPosition={clusters?.get(local.archetype)?.cameraPosition}
            mobile={profile.mobile}
            mode={phase}
            paused={portrait}
            shadows={shadows}
            shadowMap={profile.shadowMap}
            petals={profile.petals}
            flies={profile.flies}
            onReady={onReady}
            onCharactersReady={onCharactersReady}
            onComplete={onComplete}
            onLow={onLow}
            onHigh={onHigh}
            onLost={onLost}
            selected={selected}
            onSelect={onSelect}
          />
        </Canvas>
        <div className="vignette" />
        <div hidden={!!selected && !portrait}>
          <Interface
            phase={phase}
            portrait={portrait}
            debug={debug}
            population={attendees.length}
            waiting={mockAttendees.length + 1 - attendees.length}
            onSpawn={onSpawn}
            onPopulation={onPopulation}
          />
        </div>
        {selected && !portrait && <AttendeeProfile key={selected.id} attendee={selected} own={selected.id === local.id}
          status={connections.statusFor(selected.id)} onMeet={() => connections.markMet(selected.id)}
          onClose={() => setSelectedId(null)} />}
      </>}
      {cover && !hasRotationCover && !portrait && <ArrivalCover progress={active ? progress : undefined} leaving={phase !== 'boot'} />}
      {(hasRotationCover || portrait) && <RotationCover leaving={!rotationVisible} />}
    </div>
  )
}

function CameraFov({ fov }: { fov: number }) {
  const camera = useThree((state) => state.camera)
  useLayoutEffect(() => {
    if (!(camera instanceof THREE.PerspectiveCamera) || camera.fov === fov) return
    camera.fov = fov
    camera.updateProjectionMatrix()
  }, [camera, fov])
  return null
}

function FitViewport() {
  const setSize = useThree((state) => state.setSize)
  const gl = useThree((state) => state.gl)

  useEffect(() => {
    const apply = () => {
      const parent = gl.domElement.parentElement
      if (!parent) return
      const width = parent.clientWidth
      const height = parent.clientHeight
      if (width < 2 || height < 2) return
      setSize(width, height)
    }
    apply()
    const viewport = window.visualViewport
    viewport?.addEventListener('resize', apply)
    viewport?.addEventListener('scroll', apply)
    window.addEventListener('resize', apply)
    window.addEventListener('orientationchange', apply)
    const observer = new ResizeObserver(apply)
    if (gl.domElement.parentElement) observer.observe(gl.domElement.parentElement)
    return () => {
      viewport?.removeEventListener('resize', apply)
      viewport?.removeEventListener('scroll', apply)
      window.removeEventListener('resize', apply)
      window.removeEventListener('orientationchange', apply)
      observer.disconnect()
    }
  }, [gl, setSize])

  return null
}
