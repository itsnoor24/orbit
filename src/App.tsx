import { Component, lazy, Suspense, useEffect, useState, type ReactNode } from 'react'
import { startSoundtrack } from './audio/soundtrack'
import { ArrivalCover, Onboarding, RotationCover } from './onboarding/Onboarding'
import { LOCAL_ATTENDEE_ID, type Attendee } from './experience/attendees'
import { usePortrait } from './experience/usePortrait'
import { Failure } from './ui/Failure'

const Stage = lazy(async () => {
  let timer: number | undefined
  try {
    return await Promise.race([
      import('./experience/Stage'),
      new Promise<never>((_, reject) => {
        timer = window.setTimeout(() => reject(new Error('The garden code took too long to load.')), 45000)
      }),
    ])
  } finally {
    window.clearTimeout(timer)
  }
})

export function App() {
  useKeyboardInset()
  const [attendee, setAttendee] = useState<Attendee | null>(null)
  const back = () => setAttendee(null)
  return (
    <ErrorBoundary key={attendee ? 'world' : 'onboarding'} onBack={attendee ? back : undefined}>
      {attendee ? (
        <WorldEntry attendee={attendee} onBack={back} />
      ) : <Onboarding onEnter={(data) => {
        if (!data.archetype) return
        const { archetype, ...profile } = data
        setAttendee({ id: LOCAL_ATTENDEE_ID, archetype, profile })
        try {
          startSoundtrack()
        } catch (error) {
          console.warn('Orbit soundtrack could not start', error)
        }
      }} />}
    </ErrorBoundary>
  )
}

function WorldEntry({ attendee, onBack }: { attendee: Attendee; onBack: () => void }) {
  const portrait = usePortrait()
  const [startedPortrait] = useState(portrait)
  return (
    <Suspense fallback={portrait || startedPortrait ? <RotationCover /> : <ArrivalCover />}>
      <Stage local={attendee} portrait={portrait} startedPortrait={startedPortrait} onBack={onBack} />
    </Suspense>
  )
}

function useKeyboardInset() {
  useEffect(() => {
    const viewport = window.visualViewport
    if (!viewport) return
    const root = document.documentElement
    const apply = () => {
      const field = document.activeElement
      const editing = (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) && field.closest('.onboarding-field')
      const occluded = root.clientHeight - viewport.height - viewport.offsetTop
      // Keep the display full-bleed. Only make extra scroll space for a keyboard covering the form.
      if (editing && occluded > 100) root.style.setProperty('--orbit-keyboard-inset', `${occluded}px`)
      else root.style.removeProperty('--orbit-keyboard-inset')
    }
    viewport.addEventListener('resize', apply)
    viewport.addEventListener('scroll', apply)
    window.addEventListener('focusin', apply)
    window.addEventListener('focusout', apply)
    apply()
    return () => {
      viewport.removeEventListener('resize', apply)
      viewport.removeEventListener('scroll', apply)
      window.removeEventListener('focusin', apply)
      window.removeEventListener('focusout', apply)
      root.style.removeProperty('--orbit-keyboard-inset')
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
