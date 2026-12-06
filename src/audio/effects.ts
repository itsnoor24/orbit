import { assetUrl } from '../assetUrl'

type Effect = 'popup' | 'toggle' | 'notification'

type Sound = {
  src: string
  buffer?: AudioBuffer
  active?: AudioBufferSourceNode
  fallback?: HTMLAudioElement
  pending?: boolean
}

const sounds: Record<Effect, Sound> = {
  popup: { src: assetUrl('/audio/popup.wav') },
  toggle: { src: assetUrl('/audio/toggle.wav') },
  notification: { src: assetUrl('/audio/notification.mp3') },
}

let context: AudioContext | undefined
let prepared = false
let unlockArmed = false

function armUnlock() {
  if (unlockArmed || typeof window === 'undefined') return
  unlockArmed = true
  const unlock = () => {
    if (context && context.state !== 'running') void context.resume().catch(() => undefined)
  }
  window.addEventListener('pointerdown', unlock, true)
  window.addEventListener('keydown', unlock, true)
  window.addEventListener('touchend', unlock, true)
}

function prepareFallback(sound: Sound) {
  if (!sound.fallback) {
    sound.fallback = new Audio(sound.src)
    sound.fallback.preload = 'auto'
  }
  return sound.fallback
}

/** Decode short effects during the intro and unlock audio on the enter tap. */
export function prepareEffects() {
  armUnlock()
  if (prepared) return
  prepared = true
  prepareFallback(sounds.toggle)
  try {
    context = new AudioContext()
  } catch {
    Object.values(sounds).forEach(prepareFallback)
    return
  }

  const audio = context
  void audio.resume().catch(() => undefined)
  for (const sound of Object.values(sounds)) {
    void fetch(sound.src)
      .then((response) => {
        if (!response.ok) throw new Error('Could not load the sound effect')
        return response.arrayBuffer()
      })
      .then((bytes) => audio.decodeAudioData(bytes))
      .then((decoded) => {
        sound.buffer = decoded
        if (sound.pending && context?.state === 'running') {
          sound.pending = false
          startBuffer(sound, context)
        }
      })
      .catch(() => {
        prepareFallback(sound)
        if (sound.pending) {
          sound.pending = false
          playFallback(sound)
        }
      })
  }
}

function startBuffer(sound: Sound, audio: AudioContext) {
  const decoded = sound.buffer
  if (!decoded) return false
  try { sound.active?.stop() } catch { /* The previous chime already finished. */ }
  const source = audio.createBufferSource()
  source.buffer = decoded
  source.connect(audio.destination)
  source.onended = () => {
    source.disconnect()
    if (sound.active === source) sound.active = undefined
  }
  source.start()
  sound.active = source
  return true
}

export function playEffect(effect: Effect) {
  const sound = sounds[effect]
  const audio = context
  if (audio?.state === 'running' && startBuffer(sound, audio)) return

  // A message can arrive long after the tap that unlocked audio. Resume the
  // existing context and play the decoded chime once it is running again.
  if (effect === 'notification' && audio) {
    const play = () => {
      if (audio.state === 'running' && startBuffer(sound, audio)) return
      if (!sound.buffer) sound.pending = true
      else playFallback(sound)
    }
    if (audio.state === 'running') play()
    else void audio.resume().then(play).catch(() => playFallback(sound))
    return
  }

  // A mobile audio context can remain interrupted with a pending resume.
  // Play the fallback inside the tap so this activation still makes a sound.
  if (audio && audio.state !== 'running') void audio.resume().catch(() => undefined)
  playFallback(sound)
}

function playFallback(sound: Sound) {
  const element = prepareFallback(sound)
  element.currentTime = 0
  void element.play().catch(() => undefined)
}

// One quiet chime for a group landing together, using the existing unlocked context.
let lastArrival = -Infinity

export function playArrival() {
  const audio = context
  if (audio?.state !== 'running' || audio.currentTime - lastArrival < 0.25) return
  const start = audio.currentTime
  lastArrival = start
  for (const [frequency, offset, volume] of [[523.25, 0, 0.025], [783.99, 0.045, 0.012], [1046.5, 0.085, 0.008]]) {
    const tone = audio.createOscillator()
    const gain = audio.createGain()
    const at = start + offset
    tone.frequency.value = frequency
    gain.gain.setValueAtTime(0.0001, at)
    gain.gain.exponentialRampToValueAtTime(volume, at + 0.035)
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.48)
    tone.connect(gain).connect(audio.destination)
    tone.onended = () => { tone.disconnect(); gain.disconnect() }
    tone.start(at)
    tone.stop(at + 0.5)
  }
}
