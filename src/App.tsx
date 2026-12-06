import { Component, lazy, Suspense, useEffect, useLayoutEffect, useState, type ReactNode } from 'react'
import { startSoundtrack } from './audio/soundtrack'
import { eventSlugFromPath, normalizeEntryUrl } from './eventRoute'
import { ArrivalCover, Onboarding, RotationCover } from './onboarding/Onboarding'
import type { OnboardingData } from './onboarding/data'
import type { Attendee } from './experience/attendees'
import type { Archetype } from './experience/characterAssets'
import { usePortrait } from './experience/usePortrait'
import { ensureSession, currentUser } from './supabase/auth'
import { getLiveEvent, getProfile, joinEvent, loadOwnAttendance, saveProfile, type OrbitEvent } from './supabase/api'
import { supabaseConfigured } from './supabase/client'
import { Failure } from './ui/Failure'

if (typeof window !== 'undefined') normalizeEntryUrl()

let stageModule: Promise<typeof import('./experience/Stage')> | undefined

function loadStage() {
  stageModule ??= import('./experience/Stage').catch((error) => {
    stageModule = undefined
    throw error
  })
  return stageModule
}

function preloadEntry(archetype: Archetype) {
  void loadStage().then(({ preloadGarden }) => preloadGarden(archetype)).catch(() => {
    // Entry can retry the import and surface a failure through its boundary.
  })
}

const Stage = lazy(async () => {
  let timer: number | undefined
  try {
    return await Promise.race([
      loadStage(),
      new Promise<never>((_, reject) => {
        timer = window.setTimeout(() => reject(new Error('The garden code took too long to load.')), 45000)
      }),
    ])
  } finally {
    window.clearTimeout(timer)
  }
})

type Gate =
  | { status: 'loading' }
  | { status: 'missing' }
  | { status: 'failed'; message: string }
  | { status: 'onboarding'; event: OrbitEvent; seed: Partial<OnboardingData> | null }
  | { status: 'world'; event: OrbitEvent; attendee: Attendee; opensProp?: boolean }

export function App() {
  useAppViewport()
  const slug = useEventSlug()
  const [gate, setGate] = useState<Gate>({ status: 'loading' })

  useEffect(() => {
    if (!slug) return
    let cancel = false
    setGate({ status: 'loading' })
    void (async () => {
      try {
        if (!supabaseConfigured) {
          if (!cancel) setGate({ status: 'failed', message: 'Add the Supabase URL and publishable key to .env, then reload Orbit.' })
          return
        }
        const event = await getLiveEvent(slug)
        if (cancel) return
        if (!event) {
          setGate({ status: 'missing' })
          return
        }
        const user = await currentUser()
        if (cancel) return
        if (!user) {
          setGate({ status: 'onboarding', event, seed: null })
          return
        }
        const [profile, attendance] = await Promise.all([
          getProfile(user.id),
          loadOwnAttendance(event.id, user.id),
        ])
        if (cancel) return
        if (attendance) {
          setGate({ status: 'world', event, attendee: attendance })
          return
        }
        setGate({
          status: 'onboarding',
          event,
          seed: profile ? {
            fullName: profile.fullName,
            occupation: profile.occupation,
            bio: profile.bio,
            linkedIn: profile.linkedIn,
          } : null,
        })
      } catch (error) {
        console.error(error)
        if (!cancel) setGate({ status: 'failed', message: 'Orbit could not reach the garden. Check your connection and try again.' })
      }
    })()
    return () => { cancel = true }
  }, [slug])

  useEffect(() => {
    if (gate.status !== 'world') return
    try {
      startSoundtrack()
    } catch (error) {
      console.warn('Orbit soundtrack could not start', error)
    }
  }, [gate.status])

  async function enter(data: OnboardingData) {
    if (gate.status !== 'onboarding') return
    const event = gate.event
    if (data.archetype) preloadEntry(data.archetype)
    try {
      startSoundtrack()
    } catch (error) {
      console.warn('Orbit soundtrack could not start', error)
    }
    const user = await ensureSession()
    await saveProfile(user.id, data)
    const placed = await joinEvent(event.slug, data)
    const profile = await getProfile(user.id)
    setGate({
      status: 'world',
      event,
      opensProp: placed.opensProp,
      attendee: {
        id: user.id,
        archetype: placed.archetype,
        clusterId: placed.clusterId,
        spawnSlotId: placed.spawnSlotId,
        profile: {
          fullName: profile?.fullName || data.fullName,
          occupation: profile?.occupation || data.occupation,
          bio: profile?.bio ?? data.bio,
          linkedIn: profile?.linkedIn || data.linkedIn,
          offering: placed.offering,
          seeking: placed.seeking,
        },
      },
    })
  }

  const world = gate.status === 'world'
  return (
    <ErrorBoundary key={world ? 'world' : 'onboarding'} onBack={world ? () => {
      setGate({
        status: 'onboarding',
        event: gate.event,
        seed: {
          ...gate.attendee.profile,
          archetype: gate.attendee.archetype,
          offering: gate.attendee.profile?.offering ?? [],
          seeking: gate.attendee.profile?.seeking ?? [],
        },
      })
    } : undefined}>
      {!slug ? (
        <Failure message="Open an event link such as /event/hackai-2026." />
      ) : gate.status === 'loading' ? (
        <ArrivalCover />
      ) : gate.status === 'missing' ? (
        <Failure message="This event link does not open a live Orbit. Try /event/hackai-2026." />
      ) : gate.status === 'failed' ? (
        <Failure message={gate.message} />
      ) : gate.status === 'world' ? (
        <WorldEntry key={gate.event.id} attendee={gate.attendee} eventId={gate.event.id} opensProp={gate.opensProp} onBack={() => {
          setGate({
            status: 'onboarding',
            event: gate.event,
            seed: {
              ...gate.attendee.profile,
              archetype: gate.attendee.archetype,
              offering: gate.attendee.profile?.offering ?? [],
              seeking: gate.attendee.profile?.seeking ?? [],
            },
          })
        }} />
      ) : (
        <Onboarding eventSlug={gate.event.slug} savedProfile={gate.seed} onPreload={preloadEntry} onEnter={enter} />
      )}
    </ErrorBoundary>
  )
}

function useEventSlug() {
  const [slug, setSlug] = useState(() => eventSlugFromPath(window.location.pathname))
  useEffect(() => {
    const sync = () => setSlug(eventSlugFromPath(window.location.pathname))
    window.addEventListener('popstate', sync)
    return () => window.removeEventListener('popstate', sync)
  }, [])
  return slug
}

function WorldEntry({ attendee, eventId, opensProp, onBack }: {
  attendee: Attendee
  eventId: string
  opensProp?: boolean
  onBack: () => void
}) {
  const portrait = usePortrait()
  const [startedPortrait] = useState(portrait)
  return (
    <Suspense fallback={portrait || startedPortrait ? <RotationCover /> : <ArrivalCover />}>
      <Stage local={attendee} eventId={eventId} opensProp={opensProp} portrait={portrait} startedPortrait={startedPortrait} onBack={onBack} />
    </Suspense>
  )
}

function useAppViewport() {
  useLayoutEffect(() => {
    const viewport = window.visualViewport
    if (!viewport) return
    const root = document.documentElement
    const apply = () => {
      const field = document.activeElement
      const editing = (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement)
        && field.closest('.onboarding-field, .orbit-inbox')
      const occluded = Math.min(root.clientHeight, window.innerHeight) - viewport.height - viewport.offsetTop
      if (editing && occluded > 100) {
        // Keep the frame stable while the keyboard is open. Forms and Inbox
        // already reserve space for it through the keyboard inset.
        root.style.setProperty('--orbit-keyboard-inset', `${Math.round(occluded)}px`)
        return
      }
      root.style.removeProperty('--orbit-keyboard-inset')
      if (viewport.scale === 1 && viewport.width > 1 && viewport.height > 1) {
        root.style.setProperty('--orbit-viewport-width', `${Math.floor(viewport.width)}px`)
        root.style.setProperty('--orbit-viewport-height', `${Math.floor(viewport.height)}px`)
      }
    }
    apply()
    viewport.addEventListener('resize', apply)
    viewport.addEventListener('scroll', apply)
    window.addEventListener('focusin', apply)
    window.addEventListener('focusout', apply)
    window.addEventListener('resize', apply)
    window.addEventListener('orientationchange', apply)
    apply()
    return () => {
      viewport.removeEventListener('resize', apply)
      viewport.removeEventListener('scroll', apply)
      window.removeEventListener('focusin', apply)
      window.removeEventListener('focusout', apply)
      window.removeEventListener('resize', apply)
      window.removeEventListener('orientationchange', apply)
      root.style.removeProperty('--orbit-keyboard-inset')
      root.style.removeProperty('--orbit-viewport-width')
      root.style.removeProperty('--orbit-viewport-height')
    }
  }, [])
}

class ErrorBoundary extends Component<{ children: ReactNode; onBack?: () => void }, { error: Error | null }> {
  state = { error: null as Error | null }

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  componentDidCatch(error: Error) {
    console.error(error)
  }

  render() {
    if (this.state.error) return <Failure message={friendly(this.state.error)} onBack={this.props.onBack} />
    return this.props.children
  }
}

function friendly(error: Error) {
  const text = error.message || ''
  if (/webgl/i.test(text)) return 'This browser couldn’t start the 3D view.'
  if (/fetch|404|failed to load|unexpected|import|took too long/i.test(text)) return 'The garden couldn’t be loaded.'
  return 'The view stopped before it could open.'
}
