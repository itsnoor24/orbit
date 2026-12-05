import { Howl, Howler } from 'howler'

const SRC = '/audio/first_light_particles.wav'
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

let track: Howl | null = phone ? null : createTrack(false)
let media: HTMLAudioElement | null = null
let started = false
let muted = false
let phonePlayPending = false
let phoneHasPlayed = false

function createTrack(html5: boolean) {
  const sound = new Howl({
    src: [SRC],
    format: ['wav'],
    html5,
    loop: true,
    preload: true,
    volume: 0,
  })
  sound.once('loaderror', () => {
    if (!html5) {
      sound.unload()
      track = createTrack(true)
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
  let stalledChecks = 0
  window.setInterval(() => {
    const time = node.currentTime
    const stalled = phoneHasPlayed && !phonePlayPending && !muted && !document.hidden &&
      !node.paused && !node.ended && time === lastTime
    if (time !== lastTime) recoveryAttempted = false
    lastTime = time
    stalledChecks = stalled ? stalledChecks + 1 : 0
    if (stalledChecks === 2 && !recoveryAttempted) {
      // Some mobile interruptions freeze the clock without firing a pause event.
      recoveryAttempted = true
      node.pause()
      resumePhoneSoundtrack()
    }
  }, 3000)
}

/** Call from the enter tap. A second call does not restart playback. */
export function startSoundtrack() {
  if (started) return
  started = true

  if (phone) {
    const node = phoneMedia()
    node.muted = muted
    // iOS only accepts play() inside this tap. Howler waits until the whole
    // file can play through, which is after the gesture has expired.
    node.volume = 0.12
    watchPhoneSoundtrack(node)
    playPhoneMedia(node)
    window.addEventListener('click', resumePhoneSoundtrack, true)
    window.addEventListener('touchend', resumePhoneSoundtrack, true)
    window.addEventListener('pageshow', resumePhoneSoundtrack)
    document.addEventListener('visibilitychange', resumePhoneSoundtrack)
    return
  }

  if (!track) return
  const ctx = Howler.ctx
  if (ctx && ctx.state !== 'running') {
    void ctx.resume()
    // Howler otherwise waits for the resume promise, which leaves the
    // user-gesture window and iOS refuses to start the buffer.
    ;(Howler as { state?: string }).state = 'running'
  }
  track.mute(false)
  track.volume(0.001)
  track.play()
  // A ramp that begins at absolute zero is ignored on Safari.
  track.fade(0.001, VOLUME, FADE_MS)
}

export function toggleSoundtrackMuted() {
  muted = !muted
  if (media) media.muted = muted
  if (!muted) resumePhoneSoundtrack()
  track?.mute(muted)
  return muted
}
