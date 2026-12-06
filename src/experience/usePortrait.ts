import { useEffect, useState } from 'react'
import { appFrame, viewportChange } from '../viewport'

export function usePortrait() {
  const [active, setActive] = useState(phoneIsPortrait)

  useEffect(() => {
    const timers = new Set<number>()

    const update = () => {
      setActive(phoneIsPortrait())
    }

    const refresh = () => {
      timers.forEach((id) => window.clearTimeout(id))
      timers.clear()
      update()
      for (const delay of [60, 180, 450, 900]) {
        timers.add(window.setTimeout(update, delay))
      }
    }

    refresh()
    window.addEventListener('resize', update)
    window.addEventListener('orientationchange', refresh)
    window.addEventListener(viewportChange, update)
    const media = window.matchMedia('(orientation: portrait)')
    if (media.addEventListener) media.addEventListener('change', refresh)
    else media.addListener(refresh)
    screen.orientation?.addEventListener?.('change', refresh)

    return () => {
      window.removeEventListener('resize', update)
      window.removeEventListener('orientationchange', refresh)
      window.removeEventListener(viewportChange, update)
      if (media.removeEventListener) media.removeEventListener('change', refresh)
      else media.removeListener(refresh)
      screen.orientation?.removeEventListener?.('change', refresh)
      timers.forEach((id) => window.clearTimeout(id))
    }
  }, [])

  return active
}

/** iOS often leaves innerWidth/innerHeight in the portrait ratio after a rotation. */
function phoneIsPortrait() {
  const mobile = /iPhone|iPad|Android/i.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) ||
    (navigator.maxTouchPoints > 0 && window.matchMedia('(pointer: coarse)').matches)
  if (!mobile) return false

  // The app frame ignores the on-screen keyboard; the raw visual viewport
  // would read a portrait phone with the keyboard open as landscape.
  const frame = appFrame()
  const viewport = frame.width && frame.height ? frame : window.visualViewport
  if (viewport) {
    if (viewport.width > viewport.height + 24) return false
    if (viewport.height > viewport.width + 24) return true
  }

  const angle = (window as Window & { orientation?: number }).orientation
  if (angle === 90 || angle === -90) return false
  if (angle === 0 || angle === 180) return true

  return window.matchMedia('(orientation: portrait)').matches
}
