/**
 * Single source of truth for the app frame on mobile browsers.
 *
 * The app frame (#root) is sized from the visual viewport while the keyboard
 * is closed, which works around iOS leaving stale layout sizes after rotation.
 * When the on-screen keyboard opens, the visual viewport shrinks and iOS pans
 * it (offsetTop) over the layout viewport. Those changes must not resize the
 * frame: the 3D stage and onboarding background stay put, and only the
 * scrolling UI is fitted to the visible area through CSS variables:
 *
 *   --orbit-viewport-width/height  frame size (keyboard closed size)
 *   --orbit-visible-top/height     visible region in #root coordinates
 *   --orbit-keyboard-inset         part of the frame hidden below the visible region
 *   html[data-orbit-keyboard]      present while the keyboard is open
 *
 * A width change is treated as rotation/resize; a large height loss at the
 * same width while a text field is focused is treated as the keyboard.
 */

export const viewportChange = 'orbit:viewport'

type Frame = { width: number; height: number; keyboard: boolean }

const frame: Frame = { width: 0, height: 0, keyboard: false }
const keyboardThreshold = 120
const settleDelay = 450
const revealMargin = 16
const nonText = new Set(['button', 'checkbox', 'color', 'file', 'hidden', 'image', 'radio', 'range', 'reset', 'submit'])

const touch = typeof window !== 'undefined'
  && (navigator.maxTouchPoints > 0 || window.matchMedia('(pointer: coarse)').matches)

let holdUntil = 0
let settleTimer: number | undefined
let revealFrame: number | undefined
let lastVisible = ''

/** Frame size excluding the keyboard; stable while the keyboard is open. */
export function appFrame(): Readonly<Frame> {
  return frame
}

function editable(node: Element | null): node is HTMLElement {
  if (node instanceof HTMLInputElement) return !nonText.has(node.type)
  return node instanceof HTMLTextAreaElement || node instanceof HTMLSelectElement
    || (node instanceof HTMLElement && node.isContentEditable)
}

const standalone = typeof window !== 'undefined' && (
  window.matchMedia('(display-mode: standalone)').matches
  || (navigator as Navigator & { standalone?: boolean }).standalone === true
)

/**
 * A home-screen app on iPhone always fills the whole screen, but iOS can
 * report a visual/layout viewport that stops short by the status bar height
 * (the black-translucent bar overlays the page). Use the screen size for the
 * current orientation instead, when the width confirms it is full screen.
 */
function standaloneHeight(width: number) {
  if (!standalone || !touch) return undefined
  const { width: a, height: b } = screen
  if (Math.abs(width - a) <= 2) return b
  if (Math.abs(width - b) <= 2) return a
  return undefined
}

/** Full frame height while the keyboard is closed. */
function fullHeight(width: number, height: number) {
  return Math.max(height, standaloneHeight(width) ?? 0)
}

function apply() {
  const viewport = window.visualViewport
  if (!viewport) return
  // Pinch zoom makes the visual viewport meaningless for layout; leave everything as is.
  if (Math.abs(viewport.scale - 1) > 0.01) return

  const html = document.documentElement
  const width = Math.floor(viewport.width)
  const height = Math.floor(viewport.height)
  if (width < 2 || height < 2) return
  const full = fullHeight(width, height)

  // Only touch devices have an on-screen keyboard; on desktop a shorter window is a real resize.
  const focused = touch && editable(document.activeElement)
  const wasKeyboard = frame.keyboard
  const previous = { width: frame.width, height: frame.height }

  if (!frame.width || Math.abs(width - frame.width) > 1) {
    // Rotation or a real resize. If typing, the visual height excludes the
    // keyboard, so take the full height from the layout viewport instead.
    frame.width = width
    frame.height = focused ? Math.max(html.clientHeight, standaloneHeight(width) ?? 0) : full
    holdUntil = 0
  } else if (frame.height - height > keyboardThreshold) {
    if (focused) {
      // Focus moved to another field; the keyboard is still up, so cancel any pending close.
      holdUntil = 0
      window.clearTimeout(settleTimer)
      // Interim events during a rotation can carry the old orientation's
      // height; the layout viewport is the upper bound while typing.
      const cap = Math.max(html.clientHeight, standaloneHeight(width) ?? 0)
      if (frame.height > cap) frame.height = cap
    } else {
      // Focus left while the keyboard is still on screen (switching fields or
      // the keyboard is animating closed). Hold briefly before accepting a
      // genuinely shorter viewport, so the frame never collapses mid-transition.
      const now = performance.now()
      if (!holdUntil) holdUntil = now + settleDelay
      if (now >= holdUntil) {
        frame.height = full
        holdUntil = 0
      } else {
        window.clearTimeout(settleTimer)
        settleTimer = window.setTimeout(apply, holdUntil - now + 20)
      }
    }
  } else {
    frame.height = full
    holdUntil = 0
  }

  const lost = frame.height - height > keyboardThreshold
  frame.keyboard = lost && (focused || (wasKeyboard && holdUntil > 0))

  if (frame.width !== previous.width) html.style.setProperty('--orbit-viewport-width', `${frame.width}px`)
  if (frame.height !== previous.height) html.style.setProperty('--orbit-viewport-height', `${frame.height}px`)

  if (frame.keyboard) {
    // iOS may scroll the document as well as panning the visual viewport, and
    // offsetTop is then ambiguous. Undo the document scroll so the frame sits
    // at the layout viewport origin and offsetTop alone locates the visible region.
    if (window.scrollX || window.scrollY) window.scrollTo(0, 0)
    // Only the bottom edge is fitted: scrollers end where the keyboard begins
    // and keep their top at the frame origin. iOS can report an offsetTop pan it
    // has not (or no longer) applied, so nothing is ever moved down by it.
    const box = (document.getElementById('root') ?? html).getBoundingClientRect()
    const top = Math.min(Math.max(0, Math.round(viewport.offsetTop)), Math.max(0, Math.round(box.height - height)))
    html.style.setProperty('--orbit-keyboard-inset', `${Math.max(0, Math.round(box.height - top - height))}px`)
    html.dataset.orbitKeyboard = ''
    const visible = `${top}:${height}`
    if (!wasKeyboard || visible !== lastVisible) scheduleReveal()
    lastVisible = visible
  } else if (wasKeyboard) {
    delete html.dataset.orbitKeyboard
    html.style.removeProperty('--orbit-keyboard-inset')
    lastVisible = ''
    // iOS can leave the document scrolled after the keyboard closes even with overflow hidden.
    if (window.scrollX || window.scrollY) window.scrollTo(0, 0)
  }

  if (frame.keyboard !== wasKeyboard || frame.width !== previous.width || frame.height !== previous.height) {
    window.dispatchEvent(new Event(viewportChange))
  }
}

function scheduleReveal() {
  // Reading layout here forces the fitted scroller to lay out, so reveal now
  // and once more next frame in case the focused field's layout is still settling.
  revealFocused()
  if (revealFrame !== undefined) window.cancelAnimationFrame(revealFrame)
  revealFrame = window.requestAnimationFrame(() => {
    revealFrame = undefined
    revealFocused()
  })
}

/** Scroll the onboarding scroller so the whole focused field (label, control, counter) is visible. */
function revealFocused() {
  const viewport = window.visualViewport
  const field = document.activeElement
  if (!viewport || !frame.keyboard || !editable(field)) return
  const scroller = field.closest<HTMLElement>('.onboarding-scroll')
  if (!scroller) return
  const target = field.closest<HTMLElement>('.onboarding-field') ?? field
  const box = target.getBoundingClientRect()
  const view = scroller.getBoundingClientRect()
  const shell = scroller.firstElementChild
  // The shell's top padding already resolves the status-bar safe area.
  const inset = shell ? parseFloat(getComputedStyle(shell).paddingTop) || 0 : 0
  const top = Math.max(view.top, viewport.offsetTop) + Math.max(revealMargin, inset)
  const bottom = Math.min(view.bottom, viewport.offsetTop + viewport.height) - revealMargin
  let delta = 0
  if (box.top < top || box.height > bottom - top) delta = box.top - top
  else if (box.bottom > bottom) delta = box.bottom - bottom
  if (Math.abs(delta) >= 1) scroller.scrollTop += delta
}

function refreshAfterRotation() {
  apply()
  for (const delay of [60, 180, 450, 900]) window.setTimeout(apply, delay)
}

function start() {
  const viewport = window.visualViewport
  if (!viewport) return
  // Registered at import time so every other viewport listener sees a fresh frame.
  viewport.addEventListener('resize', apply)
  viewport.addEventListener('scroll', apply)
  window.addEventListener('resize', apply)
  // iOS scrolls the document to reveal a focused field even with overflow hidden,
  // lifting the whole app under the status bar. Keep it pinned; the onboarding
  // scroller reveals the field instead.
  window.addEventListener('scroll', () => {
    if (frame.keyboard && (window.scrollX || window.scrollY)) apply()
  }, { passive: true })
  window.addEventListener('orientationchange', refreshAfterRotation)
  screen.orientation?.addEventListener?.('change', refreshAfterRotation)
  window.addEventListener('focusin', () => {
    apply()
    if (frame.keyboard) scheduleReveal()
  })
  // Defer so focus has settled on the next field before deciding the keyboard closed.
  window.addEventListener('focusout', () => window.setTimeout(apply, 0))
  apply()
}

if (typeof window !== 'undefined') start()
