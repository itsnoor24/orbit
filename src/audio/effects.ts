type Effect = 'popup' | 'toggle'

type Sound = {
  src: string
  buffer?: AudioBuffer
  active?: AudioBufferSourceNode
  fallback?: HTMLAudioElement
}

const sounds: Record<Effect, Sound> = {
  popup: { src: '/audio/popup.wav' },
  toggle: { src: '/audio/toggle.wav' },
}

let context: AudioContext | undefined
let prepared = false

function prepareFallback(sound: Sound) {
  if (!sound.fallback) {
    sound.fallback = new Audio(sound.src)
    sound.fallback.preload = 'auto'
  }
  return sound.fallback
}

/** Decode short effects during the intro and unlock audio on the enter tap. */
export function prepareEffects() {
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
      .then((decoded) => { sound.buffer = decoded })
      .catch(() => { prepareFallback(sound) })
  }
}

export function playEffect(effect: Effect) {
  const sound = sounds[effect]
  const audio = context
  const decoded = sound.buffer
  if (!audio || !decoded || audio.state !== 'running') {
    // A mobile audio context can remain interrupted with a pending resume.
    // Play the fallback inside the tap so this activation still makes a sound.
    if (audio && audio.state !== 'running') void audio.resume().catch(() => undefined)
    playFallback(sound)
    return
  }

  sound.active?.stop()
  const source = audio.createBufferSource()
  source.buffer = decoded
  source.connect(audio.destination)
  source.onended = () => {
    source.disconnect()
    if (sound.active === source) sound.active = undefined
  }
  source.start()
  sound.active = source
}

function playFallback(sound: Sound) {
  const element = prepareFallback(sound)
  element.currentTime = 0
  void element.play().catch(() => undefined)
}
