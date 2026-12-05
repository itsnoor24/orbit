import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { COURTYARD_SCALE } from './courtyardExpansion'
import { grade } from './grade'

type Props = {
  shadows: boolean
  mapSize: number
}

export function Lighting({ shadows, mapSize }: Props) {
  const light = useRef<THREE.DirectionalLight>(null)
  const target = useMemo(() => new THREE.Object3D(), [])
  const scene = useThree((state) => state.scene)

  useEffect(() => {
    scene.add(target)
    return () => {
      scene.remove(target)
    }
  }, [scene, target])

  useFrame(({ camera }) => {
    const sun = light.current
    if (!sun) return
    const [sx, sy, sz] = grade.sunDir
    target.position.set(camera.position.x, 0.6, camera.position.z)
    target.updateMatrixWorld()
    sun.position.set(camera.position.x + sx, sy, camera.position.z + sz)
    sun.target = target
    if (!shadows) return
    const extent = (mapSize >= 1024 ? 8 : 9.5) * (1 + (COURTYARD_SCALE - 1) * 0.35)
    const shadowCamera = sun.shadow.camera
    shadowCamera.left = -extent
    shadowCamera.right = extent
    shadowCamera.top = extent
    shadowCamera.bottom = -extent
    shadowCamera.near = 0.5
    shadowCamera.far = 40
    shadowCamera.updateProjectionMatrix()
  })

  return (
    <>
      <hemisphereLight color={grade.hemiSky} groundColor={grade.hemiGround} intensity={grade.hemiIntensity} />
      <ambientLight color={grade.ambientColor} intensity={grade.ambient} />
      <directionalLight
        ref={light}
        castShadow={shadows}
        color={grade.sun}
        intensity={grade.sunIntensity}
        position={[2.6, 4.8, 14]}
        shadow-mapSize-width={mapSize}
        shadow-mapSize-height={mapSize}
        shadow-bias={-0.00022}
        shadow-normalBias={0.045}
      />
      <directionalLight position={[-6, 5.5, -8]} color={grade.fill} intensity={grade.fillIntensity} />
    </>
  )
}
