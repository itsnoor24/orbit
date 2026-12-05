import { useEffect, useRef, useState } from 'react'
import { useProgress } from '@react-three/drei'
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
  showInstall: boolean
  crowd: number
  onCycleCrowd: () => void
  onContinue: () => void
  ready: boolean
  onEnter: () => void
}

export function Interface({
  phase,
  portrait,
  debug,
  showInstall,
  crowd,
  onCycleCrowd,
  onContinue,
  ready,
  onEnter,
}: Props) {
  const visible = phase !== 'boot'
  return (
    <>
      <Loader phase={phase} showInstall={showInstall} ready={ready} onEnter={onEnter} />
      {visible && !portrait && <SoundToggle />}
      {visible && !portrait && <InboxButton />}
      {visible && portrait && <PortraitPrompt onContinue={onContinue} />}
      <Joystick enabled={phase === 'play' && !portrait} />
      {phase === 'play' && !portrait && <p className="hint">Drag to look</p>}
      {visible && !portrait && (
        <button
          className={crowd > 0 ? 'crowd-toggle is-on' : 'crowd-toggle'}
          data-ui="crowd"
          type="button"
          onClick={onCycleCrowd}
          aria-pressed={crowd > 0}
        >
          {crowd > 0 ? `NPCs ${crowd}` : 'NPCs'}
        </button>
      )}
      {debug && visible && <StatsPanel crowd={crowd} />}
    </>
  )
}

function InboxButton() {
  const touchPointer = useRef<number | null>(null)
  const handledTouch = useRef(false)

  return (
    <button
      className="inbox-icon"
      data-ui="inbox"
      type="button"
      aria-label="Inbox"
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
      }}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <rect x="3.5" y="5.5" width="17" height="13" rx="2" />
        <path d="m4.3 7 6.5 5.1a2 2 0 0 0 2.4 0L19.7 7" />
      </svg>
    </button>
  )
}

function Loader({
  phase,
  showInstall,
  ready,
  onEnter,
}: {
  phase: Phase
  showInstall: boolean
  ready: boolean
  onEnter: () => void
}) {
  const { progress, active } = useProgress()
  const [mounted, setMounted] = useState(true)

  useEffect(() => {
    if (phase === 'boot') {
      setMounted(true)
      return
    }
    const timer = window.setTimeout(() => setMounted(false), 1400)
    return () => window.clearTimeout(timer)
  }, [phase])

  if (!mounted) return null
  const value = phase === 'boot' ? Math.min(100, progress) : 100
  const waiting = phase === 'boot' && !active && progress === 0
  const canEnter = phase === 'boot' && ready

  const copy = (
    <div className="loader-copy">
      <p className="eyebrow">a quiet place</p>
      <h1>Orbit</h1>
      <p className="sub">overgrown, and still</p>
      {canEnter ? (
        <span className="enter">Tap anywhere</span>
      ) : (
        <div className={waiting ? 'load-line is-waiting' : 'load-line'} aria-hidden="true">
          <span style={{ width: `${waiting ? 35 : value}%` }} />
        </div>
      )}
      {showInstall && <p className="install-note">Add to Home Screen for the full view</p>}
    </div>
  )

  return (
    <div className={phase === 'boot' ? 'loader' : 'loader is-gone'} role={canEnter ? undefined : 'status'} aria-live={canEnter ? undefined : 'polite'}>
      {copy}
      {canEnter && (
        <button className="enter-hit" type="button" data-ui="enter" onClick={onEnter}>
          Tap anywhere
        </button>
      )}
    </div>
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

function PortraitPrompt({ onContinue }: { onContinue: () => void }) {
  return (
    <div className="portrait" data-ui="portrait" role="dialog" aria-label="Rotate your phone">
      <div className="phone-turn" aria-hidden="true">
        <span />
      </div>
      <h2>Rotate your phone</h2>
      <p>Orbit opens in landscape.</p>
      <button className="portrait-continue" type="button" data-ui="continue" onClick={onContinue}>
        Continue anyway
      </button>
    </div>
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

function StatsPanel({ crowd }: { crowd: number }) {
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
      <span>{crowd > 0 ? `${crowd} npcs` : 'npcs off'}</span>
    </div>
  )
}

export function Failure({ message }: { message: string }) {
  return (
    <div className="loader failure" role="alert">
      <div className="loader-copy">
        <p className="eyebrow">orbit</p>
        <h1>Paused</h1>
        <p className="sub">{message}</p>
      </div>
    </div>
  )
}
