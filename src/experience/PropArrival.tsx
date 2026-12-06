import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useGardenModel } from './gardenModels'
import { useFrame } from '@react-three/fiber'
import { AdditiveBlending, MathUtils, type Material, type Mesh, type Points, type PointsMaterial } from 'three'
import { sparkGeometry, sparkTexture } from './AttendeeArrival'
import type { PropCluster } from './propClusters'

const FADE_SECONDS = 0.65

export function PropArrival({ prop, animate, active, paused, reducedMotion, mobile, children }: {
  prop: PropCluster
  animate: boolean
  active: boolean
  paused: boolean
  reducedMotion: boolean
  mobile: boolean
  children: (ready: boolean) => ReactNode
}) {
  const { scene } = useGardenModel(prop.model.url)
  const model = useMemo(() => scene.clone(true), [scene])
  const [complete, setComplete] = useState(!animate || reducedMotion)
  const elapsed = useRef(0)
  const particles = useRef<Points>(null)
  const particleMaterial = useRef<PointsMaterial>(null)
  const fadeMaterials = useRef<Material[]>([])

  useLayoutEffect(() => {
    const restore: Array<() => void> = []
    model.traverse((object) => {
      const mesh = object as Mesh
      if (!mesh.isMesh) return
      mesh.castShadow = !mobile && complete
      mesh.receiveShadow = true
      if (complete) return
      const original = mesh.material
      const fades = (Array.isArray(original) ? original : [original]).map((material) => {
        const fade = material.clone()
        fade.transparent = true
        fade.depthWrite = false
        fade.opacity = 0
        return fade
      })
      mesh.material = Array.isArray(original) ? fades : fades[0]
      fadeMaterials.current.push(...fades)
      restore.push(() => {
        mesh.material = original
        for (const fade of fades) fade.dispose()
      })
    })
    return () => {
      for (const reset of restore) reset()
      fadeMaterials.current = []
    }
  }, [model, complete, mobile])

  useFrame((_, delta) => {
    if (complete || !active || paused) return
    elapsed.current += Math.min(delta, 0.1)
    const t = reducedMotion ? 1 : Math.min(1, elapsed.current / FADE_SECONDS)
    const opacity = MathUtils.smoothstep(t, 0, 1)
    for (const material of fadeMaterials.current) material.opacity = opacity
    if (particles.current && particleMaterial.current) {
      particles.current.position.y = 0.15 + t * 0.9
      particles.current.scale.setScalar(0.85 + t * 0.4)
      particleMaterial.current.opacity = Math.sin(t * Math.PI) * 0.48
    }
    if (t === 1) setComplete(true)
  }, -1)

  return (
    <>
      <group name={`gathering-${prop.id}`} position={prop.position} rotation-y={prop.yaw}>
        <primitive object={model} scale={prop.model.scale} dispose={null} />
        {!complete && <points ref={particles} geometry={sparkGeometry} raycast={() => undefined}>
          <pointsMaterial ref={particleMaterial} map={sparkTexture} size={0.11} color={prop.model.color}
            opacity={0} transparent depthWrite={false} blending={AdditiveBlending} />
        </points>}
      </group>
      {children(complete)}
    </>
  )
}
