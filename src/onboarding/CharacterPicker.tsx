import { Component, lazy, Suspense, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react'
import { archetypeIds, archetypes, type Archetype } from '../experience/characterAssets'

const CharacterPreview = lazy(() => import('./CharacterPreview'))

export function CharacterPicker({ selected, onChange }: { selected: Archetype | null; onChange: (id: Archetype) => void }) {
  const [value, setValue] = useState(selected ?? archetypeIds[0])
  const [sparkle, setSparkle] = useState(0)
  const hitTest = useRef<((x: number, y: number) => boolean) | null>(null)
  const previewFailed = useRef(false)
  const isSelected = selected === value
  const index = archetypeIds.indexOf(value)
  const { name, tagline, roles, color } = archetypes[value]
  const gesture = useRef<{ id: number; x: number; y: number; moved: boolean } | null>(null)
  const portrait = useRef<HTMLDivElement>(null)
  const previous = useRef(value)
  const [direction, setDirection] = useState(1)

  useLayoutEffect(() => {
    if (previous.current === value) return
    previous.current = value
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const animation = portrait.current?.animate([
      { opacity: 0, transform: `translateX(${direction * 28}px)` },
      { opacity: 1, transform: 'translateX(0)' },
    ], { duration: 360, easing: 'cubic-bezier(.22,.7,.3,1)' })
    return () => animation?.cancel()
  }, [value, direction])

  function browse(next: number, movement: number) {
    const id = archetypeIds[(next + archetypeIds.length) % archetypeIds.length]
    if (id === value) return
    setSparkle(0)
    setDirection(movement)
    setValue(id)
  }

  function startSwipe(event: PointerEvent<HTMLDivElement>) {
    if (!event.isPrimary || event.button !== 0) return
    gesture.current = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  function chooseCharacter() {
    if (isSelected) return
    setSparkle((count) => count + 1)
    onChange(value)
  }

  function trackMovement(event: PointerEvent<HTMLDivElement>) {
    const start = gesture.current
    if (start?.id === event.pointerId && Math.hypot(event.clientX - start.x, event.clientY - start.y) > 10) {
      start.moved = true
    }
  }

  function finishSwipe(event: PointerEvent<HTMLDivElement>) {
    const start = gesture.current
    if (start?.id !== event.pointerId) return
    gesture.current = null
    const dx = event.clientX - start.x
    const dy = event.clientY - start.y
    if (Math.abs(dx) >= 36 && Math.abs(dx) > Math.abs(dy) * 1.3) {
      const movement = dx < 0 ? 1 : -1
      browse(index + movement, movement)
    } else if (!start.moved && Math.hypot(dx, dy) <= 10 &&
      (previewFailed.current || hitTest.current?.(event.clientX, event.clientY))) {
      chooseCharacter()
    }
  }

  return (
    <section
      className={`character-picker${isSelected ? ' is-selected' : ''}`}
      aria-label="Archetypes"
      aria-roledescription="carousel"
      style={{ '--accent': color, '--slide-in': `${direction * 16}px` } as CSSProperties}
      onKeyDown={(event) => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
        event.preventDefault()
        const movement = event.key === 'ArrowLeft' ? -1 : 1
        browse(index + movement, movement)
      }}
    >
      <div className="character-stage">
        <div
          className="character-swipe"
          role="button"
          tabIndex={0}
          aria-label={`Select ${name}`}
          aria-pressed={isSelected}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' && event.key !== ' ') return
            event.preventDefault()
            chooseCharacter()
          }}
          onPointerMove={trackMovement}
          onPointerDown={startSwipe}
          onPointerUp={finishSwipe}
          onLostPointerCapture={() => { gesture.current = null }}
        >
          <div className="character-glow" aria-hidden="true" />
          <div className="character-halo" aria-hidden="true" />
          {isSelected && sparkle > 0 && <span key={sparkle} className="character-sparkle" aria-hidden="true" />}
          <div ref={portrait} className="character-portrait" aria-hidden="true">
            <PreviewBoundary onFailure={() => { previewFailed.current = true }}>
              <Suspense fallback={null}>
                <CharacterPreview value={value} hitTest={hitTest} />
              </Suspense>
            </PreviewBoundary>
          </div>
        </div>
        <button type="button" className="character-arrow character-previous" aria-label="Previous character" onClick={() => browse(index - 1, -1)}>
          <span aria-hidden="true">‹</span>
        </button>
        <button type="button" className="character-arrow character-next" aria-label="Next character" onClick={() => browse(index + 1, 1)}>
          <span aria-hidden="true">›</span>
        </button>
      </div>
      <div className="character-caption" aria-live="polite" aria-atomic="true">
        <div key={value} className="character-caption-copy">
          <h2>
            {name}
            {isSelected && <span className="character-selected">
              <span aria-hidden="true">✓</span><span className="onboarding-sr-only">Selected</span>
            </span>}
          </h2>
          <p>{tagline}</p>
          <ul className="character-roles" aria-label="Example professional roles" role="list">
            {roles.map((role) => <li key={role}>{role}</li>)}
          </ul>
        </div>
      </div>
      <div className="character-pagination" role="group" aria-label="Browse characters">
        {archetypeIds.map((id, position) => (
          <button
            type="button"
            key={id}
            aria-label={archetypes[id].name}
            aria-current={id === value ? 'true' : undefined}
            onClick={() => browse(position, Math.sign(position - index))}
          />
        ))}
      </div>
    </section>
  )
}

class PreviewBoundary extends Component<{ children: ReactNode; onFailure: () => void }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  componentDidCatch() { this.props.onFailure() }
  render() {
    if (this.state.failed) return <p className="character-preview-unavailable">3D preview unavailable</p>
    return this.props.children
  }
}
