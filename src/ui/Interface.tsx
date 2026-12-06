import { useEffect, useRef, useState } from 'react'
import { toggleSoundtrackMuted } from '../audio/soundtrack'
import { playEffect } from '../audio/effects'
import type { PerfSample } from '../debug'
import { debugSink } from '../debug'
import { input } from '../input'

type Phase = 'boot' | 'intro' | 'play'

type Props = {
  phase: Phase
  portrait: boolean
  debug: boolean
  population: number
  notice: string
  inboxCount: number
  inboxOpen: boolean
  onFindSelf?: () => void
  onToggleInbox: () => void
}

export function Interface({
  phase,
  portrait,
  debug,
  population,
  notice,
  inboxCount,
  inboxOpen,
  onFindSelf,
  onToggleInbox,
}: Props) {
  const visible = phase !== 'boot'
  return (
    <>
      {visible && !portrait && <SoundToggle />}
      {visible && !portrait && <InboxButton count={inboxCount} open={inboxOpen} onToggle={onToggleInbox} />}
      {phase === 'play' && !portrait && !inboxOpen && onFindSelf && (
        <button className="find-self-icon" data-ui="find-self" type="button"
          aria-label="Find yourself" title="Find yourself" onClick={onFindSelf}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M8 4H5a1 1 0 0 0-1 1v3m12-4h3a1 1 0 0 1 1 1v3M4 16v3a1 1 0 0 0 1 1h3m12-4v3a1 1 0 0 1-1 1h-3" />
            <path className="find-self-star" d="m12 7 1.5 3 3.3.5-2.4 2.4.6 3.4-3-1.6-3 1.6.6-3.4-2.4-2.4 3.3-.5z" />
          </svg>
        </button>
      )}
      {notice && <p className="garden-notice" role="status">{notice}</p>}
      <Joystick enabled={phase === 'play' && !portrait && !inboxOpen} />
      {phase === 'play' && !portrait && <p className="hint">Drag to look</p>}
      {debug && visible && <StatsPanel population={population} />}
    </>
  )
}

function InboxButton({ count, open, onToggle }: { count: number; open: boolean; onToggle: () => void }) {
  const touchPointer = useRef<number | null>(null)
  const handledTouch = useRef(false)

  return (
    <button
      className="inbox-icon"
      data-ui="inbox"
      type="button"
      aria-label={count ? `Inbox, ${count} unread` : 'Inbox'}
      aria-expanded={open}
      onPointerDown={(event) => {
        handledTouch.current = false
        touchPointer.current = event.pointerType === 'touch' ? event.pointerId : null
      }}
      onPointerCancel={() => { touchPointer.current = null }}
      onPointerUp={(event) => {
        if (touchPointer.current !== event.pointerId) return
        touchPointer.current = null
        handledTouch.current = true
        const { left, right, top, bottom } = event.currentTarget.getBoundingClientRect()
        if (event.clientX >= left && event.clientX <= right && event.clientY >= top && event.clientY <= bottom) {
          playEffect('toggle')
        }
      }}
      onClick={(event) => {
        if (event.detail === 0 || !handledTouch.current) playEffect('toggle')
        handledTouch.current = false
        onToggle()
      }}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <rect x="3.5" y="5.5" width="17" height="13" rx="2" />
        <path d="m4.3 7 6.5 5.1a2 2 0 0 0 2.4 0L19.7 7" />
      </svg>
      {count > 0 && <span className="inbox-count">{count}</span>}
    </button>
  )
}

function SoundToggle() {
  const [muted, setMuted] = useState(false)

  return (
    <button
      className={muted ? 'sound-toggle is-muted' : 'sound-toggle'}
      type="button"
      data-ui="sound"
      aria-label={muted ? 'Unmute soundtrack' : 'Mute soundtrack'}
      aria-pressed={muted}
      onClick={() => setMuted(toggleSoundtrackMuted())}
    >
      {muted ? <SoundOffIcon /> : <SoundOnIcon />}
    </button>
  )
}

function SoundOnIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4 10v4h3.2L12 18V6L7.2 10H4z" />
      <path d="M15.2 9.2a3.6 3.6 0 0 1 0 5.6" />
      <path d="M17.4 7a6.4 6.4 0 0 1 0 10" />
    </svg>
  )
}

function SoundOffIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4 10v4h3.2L12 18V6L7.2 10H4z" />
      <path d="M16 10l4 4M20 10l-4 4" />
    </svg>
  )
}

function Joystick({ enabled }: { enabled: boolean }) {
  const baseRef = useRef<HTMLDivElement>(null)
  const knobRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const base = baseRef.current
    const knob = knobRef.current
    if (!base || !knob) return
    let active: number | null = null

    const place = (clientX: number, clientY: number) => {
      const rect = base.getBoundingClientRect()
      const cx = rect.left + rect.width / 2
      const cy = rect.top + rect.height / 2
      let dx = clientX - cx
      let dy = clientY - cy
      const max = rect.width * 0.32
      const length = Math.hypot(dx, dy)
      if (length > max && length > 0) {
        dx = (dx / length) * max
        dy = (dy / length) * max
      }
      knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`
      const used = Math.min(length, max)
      if (used / max < 0.14) {
        input.moveX = 0
        input.moveY = 0
        return
      }
      const scaled = (used / max - 0.14) / 0.86
      input.moveX = (dx / used) * scaled
      input.moveY = (-dy / used) * scaled
    }

    const end = (event: PointerEvent) => {
      if (active !== event.pointerId) return
      active = null
      input.moveX = 0
      input.moveY = 0
      knob.style.transform = 'translate(-50%, -50%)'
      if (base.hasPointerCapture(event.pointerId)) base.releasePointerCapture(event.pointerId)
    }

    const down = (event: PointerEvent) => {
      if (!enabled || active !== null) return
      active = event.pointerId
      base.setPointerCapture(event.pointerId)
      place(event.clientX, event.clientY)
    }

    const move = (event: PointerEvent) => {
      if (active !== event.pointerId) return
      place(event.clientX, event.clientY)
    }

    base.addEventListener('pointerdown', down)
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', end)
    window.addEventListener('pointercancel', end)
    return () => {
      base.removeEventListener('pointerdown', down)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', end)
      window.removeEventListener('pointercancel', end)
      input.moveX = 0
      input.moveY = 0
    }
  }, [enabled])

  return (
    <div className={enabled ? 'stick' : 'stick is-hidden'} ref={baseRef} data-ui="stick" aria-hidden={!enabled}>
      <div className="stick-knob" ref={knobRef} />
    </div>
  )
}

function StatsPanel({ population }: { population: number }) {
  const [sample, setSample] = useState<PerfSample | null>(null)

  useEffect(() => {
    debugSink.onSample = setSample
    return () => {
      debugSink.onSample = null
    }
  }, [])

  return (
    <div className="stats" data-ui="stats-panel">
      <span>{sample ? `${sample.fps.toFixed(0)} fps` : '— fps'}</span>
      <span>{sample ? `${sample.calls} draws` : '— draws'}</span>
      <span>{sample ? `${sample.triangles.toLocaleString('en-US')} tris` : '— tris'}</span>
      <span>{sample ? `dpr ${sample.dpr.toFixed(2)}  shadows ${sample.shadows ? 'on' : 'off'}` : ''}</span>
      <span>{population} attendees</span>
    </div>
  )
}
