import { Howl, Howler } from 'howler'
import { assetUrl } from '../assetUrl'

const SRC = assetUrl('/audio/first_light_particles.mp3')
const VOLUME = 0.3
const FADE_MS = 5600

// Howler's own unlock reloads the whole engine on the first tap when the
// device sample rate is not 44.1kHz, which would drop a track that is already
// decoded. Resume the context ourselves inside the enter gesture instead.
Howler.autoUnlock = false
Howler.autoSuspend = false

/** Phones stream from a media element. Decoding this file in Web Audio blows the tab. */
const phone =
  typeof navigator !== 'undefined' &&
  (/iPhone|iPad|Android/i.test(navigator.userAgent) ||
    (typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches))

let desired = false
let muted = false
let gesturesArmed = false
let desktopLaunching = false
let desktopFaded = false
let fadeStartedAt = 0
let track: Howl | null = phone ? null : createTrack(false)
let media: HTMLAudioElement | null = null
let phoneWatching = false
let phonePlayPending = false
let phoneHasPlayed = false

function createTrack(html5: boolean) {
  const sound = new Howl({
    src: [SRC],
    format: ['mp3'],
    html5,
    loop: true,
    preload: true,
    volume: 0,
  })
  sound.once('loaderror', () => {
    if (!html5) {
      sound.unload()
      desktopLaunching = false
      desktopFaded = false
      fadeStartedAt = 0
      track = createTrack(true)
      if (desired && !muted) resumeDesktopSoundtrack()
    }
  })
  if (html5) armNativeLoop(sound)
  return sound
}

/** Let the audio element loop itself so the fallback does not stop and restart. */
function armNativeLoop(sound: Howl) {
  sound.on('play', () => {
    const nodes = (sound as Howl & { _sounds?: Array<{ _node?: unknown }> })._sounds ?? []
    for (const entry of nodes) {
      if (entry._node instanceof HTMLAudioElement) entry._node.loop = true
    }
  })
}

function phoneMedia() {
  if (!media) {
    media = new Audio(SRC)
    // Leave the file alone until the tap. Preloading it fights the garden
    // download and can keep the title screen from ever becoming tappable.
    media.preload = 'none'
    media.loop = true
  }
  return media
}

function fadeMedia(node: HTMLAudioElement, from: number, to: number, ms: number) {
  const start = performance.now()
  node.volume = from
  const step = (now: number) => {
    const t = Math.min(1, (now - start) / ms)
    node.volume = from + (to - from) * t
    if (t < 1) requestAnimationFrame(step)
  }
  requestAnimationFrame(step)
}

function playPhoneMedia(node: HTMLAudioElement) {
  if (phonePlayPending || (!node.paused && !node.ended && !node.error)) return
  if (node.error) node.load()
  if (node.ended) node.currentTime = 0
  phonePlayPending = true
  node.play().then(() => {
    if (phoneHasPlayed) return
    phoneHasPlayed = true
    fadeMedia(node, 0.12, VOLUME, FADE_MS)
  }).catch(() => {
    // Keep the element available for the next eligible tap or page return.
  }).finally(() => {
    phonePlayPending = false
  })
}

function resumePhoneSoundtrack() {
  if (media && !muted && !document.hidden) playPhoneMedia(media)
}

function watchPhoneSoundtrack(node: HTMLAudioElement) {
  let recoveryAttempted = false
  const recover = () => {
    if (recoveryAttempted || muted || document.hidden) return
    recoveryAttempted = true
    window.setTimeout(resumePhoneSoundtrack, 250)
  }
  node.addEventListener('pause', recover)
  node.addEventListener('ended', recover)
  node.addEventListener('error', recover)

  let lastTime = node.currentTime
  let moved = false
  let stalledChecks = 0
  window.setInterval(() => {
    const time = node.currentTime
    if (time !== lastTime) {
      moved = true
      recoveryAttempted = false
      stalledChecks = 0
      lastTime = time
      return
    }
    lastTime = time
    // Playback can sit at the same timestamp while it buffers. Pausing
    // that and calling play() again is outside the tap, so the browser
    // refuses and the soundtrack never comes back.
    const waiting = node.readyState < HTMLMediaElement.HAVE_FUTURE_DATA
    const stalled = moved && phoneHasPlayed && !phonePlayPending && !muted && !document.hidden &&
      !waiting && !node.paused && !node.ended
    stalledChecks = stalled ? stalledChecks + 1 : 0
    if (stalledChecks === 2 && !recoveryAttempted) {
      // Some mobile interruptions freeze the clock without firing a pause event.
      recoveryAttempted = true
      node.pause()
      resumePhoneSoundtrack()
    }
  }, 3000)
}

function armPlaybackGestures() {
  if (gesturesArmed || typeof window === 'undefined') return
  gesturesArmed = true
  const retry = () => {
    if (!desired || muted || document.hidden) return
    if (phone) resumePhoneSoundtrack()
    else resumeDesktopSoundtrack()
  }
  // Capture phase so a drag on the garden counts even if the canvas stops the event.
  window.addEventListener('pointerdown', retry, true)
  window.addEventListener('keydown', retry, true)
  window.addEventListener('touchend', retry, true)
  window.addEventListener('pageshow', retry)
  document.addEventListener('visibilitychange', retry)
}

function startPhoneSoundtrack() {
  const node = phoneMedia()
  node.muted = muted
  if (!phoneWatching) {
    phoneWatching = true
    // iOS only accepts play() inside the tap. Howler waits until the whole
    // file can play through, which is after the gesture has expired.
    node.volume = 0.12
    watchPhoneSoundtrack(node)
  }
  playPhoneMedia(node)
}

function resumeDesktopSoundtrack() {
  if (!track || muted || document.hidden) return
  const ctx = Howler.ctx
  if (ctx && ctx.state !== 'running') {
    void ctx.resume().then(() => {
      if (ctx.state === 'running') (Howler as { state?: string }).state = 'running'
    }).catch(() => undefined)
    // Howler otherwise waits for the resume promise, which leaves the
    // user-gesture window and iOS refuses to start the buffer.
    ;(Howler as { state?: string }).state = 'running'
  }
  if (track.playing() || desktopLaunching) {
    // A fade scheduled while the context was suspended never moves the gain.
    // If the ramp should already have finished, bring the track up now.
    if (fadeStartedAt && performance.now() - fadeStartedAt > FADE_MS + 400 && track.volume() < VOLUME * 0.5) {
      track.volume(VOLUME)
    }
    return
  }
  desktopLaunching = true
  try {
    track.mute(muted)
    const from = desktopFaded ? VOLUME : 0.001
    track.volume(from)
    const id = track.play()
    if (id == null) {
      desktopLaunching = false
      return
    }
    if (!desktopFaded) {
      desktopFaded = true
      fadeStartedAt = performance.now()
      // A ramp that begins at absolute zero is ignored on Safari.
      track.fade(0.001, VOLUME, FADE_MS)
    }
  } catch {
    desktopLaunching = false
    desktopFaded = false
    fadeStartedAt = 0
    return
  }
  const release = () => { desktopLaunching = false }
  track.once('play', release)
  track.once('playerror', () => {
    desktopLaunching = false
    desktopFaded = false
    fadeStartedAt = 0
  })
}

/** Call from the enter tap. A later call does not restart playback. */
export function startSoundtrack() {
  desired = true
  armPlaybackGestures()
  if (phone) {
    startPhoneSoundtrack()
    return
  }
  resumeDesktopSoundtrack()
}

export function toggleSoundtrackMuted() {
  muted = !muted
  if (media) media.muted = muted
  track?.mute(muted)
  if (!muted && desired) {
    if (phone) resumePhoneSoundtrack()
    else resumeDesktopSoundtrack()
  }
  return muted
}
