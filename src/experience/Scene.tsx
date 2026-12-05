import { Suspense, useEffect, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { Vector3 } from 'three'
import { debugSink, qualitySink } from '../debug'
import { CameraRig } from './CameraRig'
import { EveningSky } from './EveningSky'
import { grade } from './grade'
import { Lighting } from './Lighting'
import { Particles } from './Particles'
import { NpcSuspense } from './Npc'
import { World } from './World'
import type { WorldInfo } from './buildWorld'

type SceneProps = {
  info: WorldInfo | null
  mode: 'boot' | 'intro' | 'play'
  paused: boolean
  shadows: boolean
  shadowMap: number
  petals: number
  flies: number
  onReady: (info: WorldInfo) => void
  onComplete: () => void
  onLow: () => void
  onHigh: () => void
  onLost: () => void
  crowd: number
}

export function Scene({
  info,
  mode,
  paused,
  shadows,
  shadowMap,
  petals,
  flies,
  onReady,
  onComplete,
  onLow,
  onHigh,
  onLost,
  crowd,
}: SceneProps) {
  const introAtmosphere = useRef({ mist: 1, wind: new Vector3(1, 0, 0) })
  return (
    <>
      <color attach="background" args={[grade.clear]} />
      <fog attach="fog" args={[grade.fog, grade.fogNear, grade.fogFar]} />
      <Lighting shadows={shadows} mapSize={shadowMap} />
      <EveningSky introAtmosphere={introAtmosphere} />
      <Suspense fallback={null}>
        <World onReady={onReady} />
      </Suspense>
      {info && <NpcSuspense collider={info.collider} crowd={crowd} />}
      <Particles count={petals} flyCount={flies} />
      <CameraRig info={info} mode={mode} paused={paused} introAtmosphere={introAtmosphere} onComplete={onComplete} />
      <AdaptiveQuality enabled={mode === 'play'} onLow={onLow} onHigh={onHigh} />
      <PerfProbe />
      <ContextGuard onLost={onLost} />
    </>
  )
}

function AdaptiveQuality({
  enabled,
  onLow,
  onHigh,
}: {
  enabled: boolean
  onLow: () => void
  onHigh: () => void
}) {
  const elapsed = useRef(0)
  const slow = useRef(0)
  const fast = useRef(0)
  const cool = useRef(0)

  useFrame((_, delta) => {
    if (!enabled) {
      elapsed.current = 0
      slow.current = 0
      fast.current = 0
      return
    }
    const dt = Math.min(delta, 0.05)
    elapsed.current += dt
    if (elapsed.current < 3) return
    const fps = dt > 0 ? 1 / dt : 60
    if (fps < 30) {
      slow.current += dt
      fast.current = 0
    } else if (fps > 55) {
      fast.current += dt
      slow.current = 0
    } else {
      slow.current = 0
      fast.current = 0
    }
    cool.current = Math.max(0, cool.current - dt)
    if (cool.current > 0) return
    if (slow.current > 1.5) {
      slow.current = 0
      cool.current = 2.5
      onLow()
    } else if (fast.current > 2.5) {
      fast.current = 0
      cool.current = 2.5
      onHigh()
    }
  })

  return null
}

function PerfProbe() {
  const gl = useThree((state) => state.gl)
  const camera = useThree((state) => state.camera)
  const fps = useRef(0)
  const wait = useRef(0)

  useFrame((_, delta) => {
    const instant = delta > 0 ? 1 / delta : 0
    fps.current = fps.current === 0 ? instant : fps.current * 0.9 + instant * 0.1
    wait.current += delta
    if (wait.current < 0.25 || !debugSink.onSample) return
    wait.current = 0
    debugSink.onSample({
      fps: fps.current,
      calls: gl.info.render.calls,
      triangles: gl.info.render.triangles,
      dpr: qualitySink.dpr,
      shadows: qualitySink.shadows,
      x: camera.position.x,
      y: camera.position.y,
      z: camera.position.z,
    })
  })

  return null
}

function ContextGuard({ onLost }: { onLost: () => void }) {
  const gl = useThree((state) => state.gl)

  useEffect(() => {
    const canvas = gl.domElement
    const lost = (event: Event) => {
      event.preventDefault()
      onLost()
    }
    canvas.addEventListener('webglcontextlost', lost)
    return () => canvas.removeEventListener('webglcontextlost', lost)
  }, [gl, onLost])

  return null
}
