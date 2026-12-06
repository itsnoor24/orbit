import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useThree } from '@react-three/fiber'
import { useProgress } from '@react-three/drei'
import * as THREE from 'three'
import { qualitySink } from '../debug'
import { useControls } from '../useControls'
import { ArrivalCover, RotationCover } from '../onboarding/Onboarding'
import { Interface } from '../ui/Interface'
import { Inbox, type InboxTab } from '../ui/Inbox'
import { Failure } from '../ui/Failure'
import { AttendeeProfile } from '../ui/AttendeeProfile'
import { PermittedProfile } from '../ui/PermittedProfile'
import { Discover } from '../ui/Discover'
import { playEffect, prepareEffects } from '../audio/effects'
import { Scene } from './Scene'
import { preloadCharacters } from './Npc'
import { preloadWorld } from './World'
import { gardenClusters } from './gardenLayout'
import { preloadGardenModel } from './gardenModels'
import { grade } from './grade'
import type { WorldInfo } from './buildWorld'
import { placeAttendees, type Attendee } from './attendees'
import { archetypes, type Archetype } from './characterAssets'
import { useConnections } from './useConnections'
import { useDirectMessages } from './useDirectMessages'
import { useOrbitInbox } from './useOrbitInbox'
import { useEventRoster } from './useEventRoster'
import { findDiscoveryMatches, type DiscoveryFilter } from './discovery'

type Phase = 'boot' | 'intro' | 'play'

const orbitReadKinds = ['recommendation', 'introduction_accepted', 'introduction_declined'] as const
const requestReadKinds = ['introduction_ask', 'introduction_forward'] as const

export function preloadGarden(archetype: Archetype) {
  preloadWorld()
  preloadCharacters([archetype])
  const prop = gardenClusters.get(archetype)?.props[0]
  if (prop) preloadGardenModel(prop.model.url)
}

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

export default function Stage({ local, eventId, opensProp = false, portrait, startedPortrait, onBack }: {
  local: Attendee
  eventId: string
  opensProp?: boolean
  portrait: boolean
  startedPortrait: boolean
  onBack: () => void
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
    prepareEffects()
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
  const [inboxOpen, setInboxOpen] = useState(false)
  const [socialReady, setSocialReady] = useState(false)
  const [inboxTab, setInboxTab] = useState<InboxTab>('messages')
  const [meeting, setMeeting] = useState(false)
  const [meetError, setMeetError] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [remoteProfileId, setRemoteProfileId] = useState<string | null>(null)
  const [filters, setFilters] = useState<ReadonlySet<DiscoveryFilter>>(() => new Set())
  const roster = useEventRoster(eventId, local)
  const connections = useConnections(local.id, eventId, socialReady)
  const direct = useDirectMessages(local.id, eventId, socialReady)
  const readKinds = !inboxOpen || direct.activeId
    ? null
    : inboxTab === 'orbit'
      ? orbitReadKinds
      : inboxTab === 'requests'
        ? requestReadKinds
        : null
  const orbit = useOrbitInbox(local.id, eventId, readKinds, socialReady)
  const inboxWasOpen = useRef(false)
  useEffect(() => {
    if (inboxWasOpen.current && !inboxOpen) direct.close()
    inboxWasOpen.current = inboxOpen
  }, [direct.close, inboxOpen])
  const attendees = useMemo(() => placeAttendees(gardenClusters, roster.people), [roster.people])
  const matches = useMemo(() => findDiscoveryMatches(roster.people, local.id, filters), [roster.people, local.id, filters])
  const localAttendee = attendees.find((attendee) => attendee.id === local.id)
  const localProp = localAttendee?.prop
  const localPropUrl = localProp?.model.url
  useEffect(() => {
    if (localPropUrl) preloadGardenModel(localPropUrl)
  }, [localPropUrl])

  useEffect(() => {
    if (phase !== 'play' || socialReady) return
    // Let the first playable frame paint before fetching social data.
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => setSocialReady(true))
    })
    return () => cancelAnimationFrame(frame)
  }, [phase, socialReady])
  const findSelfRequest = useRef(false)
  const selected = attendees.find((attendee) => attendee.id === selectedId)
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
    setInboxOpen(false)
    setMeetError('')
    setSelectedId(id)
  }
  const onViewProfile = (userId: string) => {
    if (attendees.some((attendee) => attendee.id === userId)) {
      playEffect('popup')
      setInboxOpen(false)
      setRemoteProfileId(null)
      setMeetError('')
      setSelectedId(userId)
      return
    }
    setRemoteProfileId(userId)
  }
  const onMeet = async () => {
    if (!selected || meeting) return
    setMeeting(true)
    setMeetError('')
    try {
      await connections.meet(selected.id)
    } catch (error) {
      setMeetError(error instanceof Error ? error.message : 'Orbit could not send that request.')
    } finally {
      setMeeting(false)
    }
  }

  if (failure) return <Failure message={failure} onBack={onBack} />

  const rotationVisible = !inboxOpen && (portrait || (hasRotationCover && phase === 'boot'))

  return (
    <div className="stage" data-attendees={attendees.length}>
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
            attendees={info ? attendees : []}
            localId={local.id}
            opensProp={opensProp}
            arrivingIds={roster.dropping}
            discoveryActive={filters.size > 0}
            discoveryMatches={matches}
            findSelfRequest={findSelfRequest}
            cameraPosition={localProp?.cameraPosition ?? gardenClusters.get(local.clusterId)?.cameraPosition}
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
          {phase === 'play' && !portrait && <Discover
            filters={filters}
            matches={matches}
            people={roster.people}
            localId={local.id}
            population={roster.people.length - 1}
            onOpen={onViewProfile}
            onToggle={(filter) => setFilters((current) => {
              const next = new Set(current)
              if (!next.delete(filter)) next.add(filter)
              return next
            })}
            onClear={() => setFilters(new Set())}
          />}
          <Interface
            phase={phase}
            portrait={portrait}
            debug={debug}
            population={attendees.length}
            notice={roster.notice}
            inboxCount={connections.incoming.length + orbit.unread + direct.unread}
            inboxOpen={inboxOpen}
            onFindSelf={localAttendee && !remoteProfileId ? () => { findSelfRequest.current = true } : undefined}
            onToggleInbox={() => {
              setSelectedId(null)
              setSocialReady(true)
              setInboxOpen((open) => !open)
            }}
          />
        </div>
        {inboxOpen && <Inbox
          tab={inboxTab}
          onTab={setInboxTab}
          requests={connections.incoming}
          messages={orbit.messages}
          introductions={orbit.introductions}
          conversations={direct.conversations}
          localId={local.id}
          roster={roster.people}
          connectionStatusFor={connections.statusFor}
          threadOpen={direct.opening || direct.activeId !== null}
          peer={direct.peer}
          threadMessages={direct.messages}
          threadLoading={direct.opening || direct.threadLoading}
          sending={direct.sending}
          directError={direct.error}
          directUnread={direct.unread}
          onOpenConversation={direct.openExisting}
          onBack={direct.close}
          onSend={direct.send}
          onClose={() => setInboxOpen(false)}
          onRespond={async (id, decision) => {
            await connections.respond(id, decision)
          }}
          onRequestIntroduction={orbit.requestIntroduction}
          onRespondIntroduction={orbit.respondToIntroduction}
          onViewProfile={onViewProfile}
        />}
        {remoteProfileId && <PermittedProfile key={remoteProfileId} userId={remoteProfileId} onClose={() => setRemoteProfileId(null)} />}
        {selected && !portrait && <AttendeeProfile key={selected.id} attendee={selected} own={selected.id === local.id}
          status={connections.statusFor(selected.id)}
          metHere={connections.metAtEvent(selected.id)}
          busy={meeting}
          error={meetError}
          onMeet={() => { void onMeet() }}
          onMessage={selected.id === local.id ? undefined : () => {
            const person = selected
            setMeetError('')
            setSelectedId(null)
            setInboxTab('messages')
            setInboxOpen(true)
            void direct.openWith({
              id: person.id,
              name: person.profile?.fullName || archetypes[person.archetype].name,
              archetype: person.archetype,
            })
          }}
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
  const get = useThree((state) => state.get)
  const gl = useThree((state) => state.gl)

  useLayoutEffect(() => {
    const parent = gl.domElement.parentElement
    if (!parent) return
    const apply = () => {
      const width = parent.clientWidth
      const height = parent.clientHeight
      if (width < 2 || height < 2) return
      const { size } = get()
      if (size.width === width && size.height === height) return
      setSize(width, height)
    }
    apply()
    const observer = new ResizeObserver(apply)
    observer.observe(parent)
    return () => observer.disconnect()
  }, [get, gl, setSize])

  return null
}
