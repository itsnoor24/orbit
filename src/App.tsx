import { Component, useCallback, useEffect, useLayoutEffect, useMemo, useState, type ReactNode } from 'react'
import { Canvas, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { qualitySink } from './debug'
import { Scene } from './experience/Scene'
import { grade } from './experience/grade'
import type { WorldInfo } from './experience/buildWorld'
import { useControls } from './useControls'
import { startSoundtrack } from './audio/soundtrack'
import { prepareEffects } from './audio/effects'
import { Failure, Interface } from './ui/Interface'

type Phase = 'boot' | 'intro' | 'play'

type Profile = {
  mobile: boolean
  fov: number
  antialias: boolean
  maxDpr: number
  dpr: number
  shadowMap: number
  petals: number
  flies: number
}

function readProfile(): Profile {
  const coarse = window.matchMedia('(pointer: coarse)').matches
  const mobile = coarse || /iPhone|iPad|Android/i.test(navigator.userAgent)
  const pixelRatio = window.devicePixelRatio || 1
  const shortSide = Math.min(window.screen.width, window.screen.height)
  return {
    mobile,
    fov: mobile ? (shortSide < 700 ? 68 : 58) : 54,
    antialias: !mobile,
    maxDpr: Math.min(pixelRatio, mobile ? 1.5 : 1.75),
    dpr: Math.min(pixelRatio, mobile ? (pixelRatio >= 3 ? 1.25 : 1.15) : 1.5),
    shadowMap: mobile ? 512 : 1024,
    petals: mobile ? 36 : 56,
    flies: mobile ? 10 : 16,
  }
}

function installedApp() {
  const nav = navigator as Navigator & { standalone?: boolean }
  return window.matchMedia('(display-mode: standalone)').matches || nav.standalone === true
}

export function App() {
  return (
    <ErrorBoundary>
      <Stage />
    </ErrorBoundary>
  )
}

function Stage() {
  const profile = useMemo(readProfile, [])
  const showInstall = profile.mobile && !installedApp()
  const { portrait, dismissPortrait } = usePortrait()
  useStageFrame()
  const [info, setInfo] = useState<WorldInfo | null>(null)
  const [phase, setPhase] = useState<Phase>('boot')
  const [lost, setLost] = useState(false)
  const [debug, setDebug] = useState(false)
  const [crowd, setCrowd] = useState(0)
  const [dpr, setDpr] = useState(profile.dpr)
  const [shadows, setShadows] = useState(true)

  useEffect(() => {
    qualitySink.dpr = dpr
    qualitySink.shadows = shadows
  }, [dpr, shadows])

  const onReady = useCallback((next: WorldInfo) => setInfo(next), [])
  const enter = useCallback(() => {
    if (!info || phase !== 'boot') return
    startSoundtrack()
    prepareEffects()
    setPhase('intro')
  }, [info, phase])
  const onComplete = useCallback(() => setPhase('play'), [])
  const onLost = useCallback(() => setLost(true), [])
  const onToggleDebug = useCallback(() => setDebug((open) => !open), [])
  const onCycleCrowd = useCallback(() => {
    setCrowd((count) => (count === 0 ? 25 : count === 25 ? 50 : count === 50 ? 100 : 0))
  }, [])

  const onLow = useCallback(() => {
    setDpr((value) => {
      const floor = profile.mobile ? 0.9 : 1
      const next = Math.max(floor, Math.round((value - 0.12) * 100) / 100)
      if (next === value) setShadows(false)
      return next
    })
  }, [profile.mobile])
  const onHigh = useCallback(() => {
    setShadows(true)
    setDpr((value) => Math.min(profile.maxDpr, Math.round((value + 0.08) * 100) / 100))
  }, [profile.maxDpr])

  useControls({
    look: phase === 'play' && !portrait,
    onToggleDebug,
  })

  return (
    <div className="stage">
      <Canvas
        className="webgl"
        dpr={dpr}
        shadows={shadows ? 'soft' : false}
        resize={{ scroll: true, debounce: 0 }}
        camera={{ fov: profile.fov, near: 0.08, far: 120, position: [0, 7.5, -6] }}
        gl={{
          antialias: profile.antialias,
          alpha: false,
          stencil: false,
          depth: true,
          powerPreference: 'default',
          failIfMajorPerformanceCaveat: false,
        }}
        onCreated={({ gl }) => {
          gl.toneMapping = THREE.AgXToneMapping
          gl.toneMappingExposure = grade.exposure
          gl.outputColorSpace = THREE.SRGBColorSpace
          gl.setClearColor(grade.clear)
          gl.debug.checkShaderErrors = false
        }}
      >
        <CameraFov fov={profile.fov} />
        <FitViewport />
        <Scene
          info={info}
          mode={phase}
          paused={portrait}
          shadows={shadows}
          shadowMap={profile.shadowMap}
          petals={profile.petals}
          flies={profile.flies}
          onReady={onReady}
          onComplete={onComplete}
          onLow={onLow}
          onHigh={onHigh}
          onLost={onLost}
          crowd={crowd}
        />
      </Canvas>
      <div className="vignette" />
      <Interface
        phase={phase}
        portrait={portrait}
        debug={debug}
        crowd={crowd}
        onCycleCrowd={onCycleCrowd}
        onContinue={dismissPortrait}
        showInstall={showInstall}
        ready={Boolean(info)}
        onEnter={enter}
      />
      {lost && <Failure message="The 3D view was interrupted. Reload the page to step back into the garden." />}
    </div>
  )
}

function useStageFrame() {
  useEffect(() => {
    const root = document.documentElement
    const apply = () => {
      const viewport = window.visualViewport
      if (!viewport) return
      root.style.setProperty('--app-x', `${viewport.offsetLeft}px`)
      root.style.setProperty('--app-y', `${viewport.offsetTop}px`)
      root.style.setProperty('--app-w', `${viewport.width}px`)
      root.style.setProperty('--app-h', `${viewport.height}px`)
    }
    apply()
    const viewport = window.visualViewport
    viewport?.addEventListener('resize', apply)
    viewport?.addEventListener('scroll', apply)
    window.addEventListener('resize', apply)
    window.addEventListener('orientationchange', apply)
    return () => {
      viewport?.removeEventListener('resize', apply)
      viewport?.removeEventListener('scroll', apply)
      window.removeEventListener('resize', apply)
      window.removeEventListener('orientationchange', apply)
    }
  }, [])
}

function CameraFov({ fov }: { fov: number }) {
  const camera = useThree((state) => state.camera)
  useLayoutEffect(() => {
    if (!(camera instanceof THREE.PerspectiveCamera) || camera.fov === fov) return
    camera.fov = fov
    camera.updateProjectionMatrix()
  }, [camera, fov])
  return null
}

function FitViewport() {
  const setSize = useThree((state) => state.setSize)
  const gl = useThree((state) => state.gl)

  useEffect(() => {
    const apply = () => {
      const parent = gl.domElement.parentElement
      if (!parent) return
      const width = parent.clientWidth
      const height = parent.clientHeight
      if (width < 2 || height < 2) return
      setSize(width, height)
    }
    apply()
    const viewport = window.visualViewport
    viewport?.addEventListener('resize', apply)
    viewport?.addEventListener('scroll', apply)
    window.addEventListener('resize', apply)
    window.addEventListener('orientationchange', apply)
    const observer = new ResizeObserver(apply)
    if (gl.domElement.parentElement) observer.observe(gl.domElement.parentElement)
    return () => {
      viewport?.removeEventListener('resize', apply)
      viewport?.removeEventListener('scroll', apply)
      window.removeEventListener('resize', apply)
      window.removeEventListener('orientationchange', apply)
      observer.disconnect()
    }
  }, [gl, setSize])

  return null
}

function usePortrait() {
  const [active, setActive] = useState(false)
  const [dismissed, setDismissed] = useState(false)

  useEffect(() => {
    const timers = new Set<number>()

    const update = () => {
      const next = phoneIsPortrait()
      setActive(next)
      if (!next) setDismissed(false)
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
    window.visualViewport?.addEventListener('resize', update)
    const media = window.matchMedia('(orientation: portrait)')
    media.addEventListener('change', refresh)
    screen.orientation?.addEventListener('change', refresh)

    return () => {
      window.removeEventListener('resize', update)
      window.removeEventListener('orientationchange', refresh)
      window.visualViewport?.removeEventListener('resize', update)
      media.removeEventListener('change', refresh)
      screen.orientation?.removeEventListener('change', refresh)
      timers.forEach((id) => window.clearTimeout(id))
    }
  }, [])

  return {
    portrait: active && !dismissed,
    dismissPortrait: () => setDismissed(true),
  }
}

/** iOS often leaves innerWidth/innerHeight in the portrait ratio after a rotation. */
function phoneIsPortrait() {
  const touch = navigator.maxTouchPoints > 0 || window.matchMedia('(pointer: coarse)').matches
  if (!touch) return false

  const viewport = window.visualViewport
  if (viewport) {
    if (viewport.width > viewport.height + 24) return false
    if (viewport.height > viewport.width + 24) return true
  }

  const angle = (window as Window & { orientation?: number }).orientation
  if (angle === 90 || angle === -90) return false
  if (angle === 0 || angle === 180) return true

  return window.matchMedia('(orientation: portrait)').matches
}

class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null }

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  componentDidCatch(error: Error) {
    console.error(error)
  }

  render() {
    if (this.state.error) return <Failure message={friendly(this.state.error)} />
    return this.props.children
  }
}

function friendly(error: Error) {
  const text = error.message || ''
  if (/webgl/i.test(text)) return 'This browser couldn’t start the 3D view.'
  if (/fetch|404|failed to load|unexpected/i.test(text)) return 'The garden couldn’t be loaded.'
  return 'The view stopped before it could open.'
}
