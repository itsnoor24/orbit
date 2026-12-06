import { useLayoutEffect } from 'react'
import { useThree } from '@react-three/fiber'
import { preloadGardenModel, useGardenModel } from './gardenModels'
import * as THREE from 'three'
import { WORLD_URL } from './constants'
import { buildWorld, type WorldInfo } from './buildWorld'

type Props = {
  onReady: (info: WorldInfo) => void
}

export function World({ onReady }: Props) {
  const gltf = useGardenModel(WORLD_URL)
  const built = buildWorld(gltf.scene)
  const gl = useThree((state) => state.gl)

  useLayoutEffect(() => {
    const anisotropy = Math.min(4, gl.capabilities.getMaxAnisotropy())
    built.root.traverse((object) => {
      const mesh = object as THREE.Mesh
      if (!mesh.isMesh) return
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
      for (const material of materials) {
        const standard = material as THREE.MeshStandardMaterial
        for (const key of ['map', 'normalMap', 'emissiveMap'] as const) {
          const texture = standard[key]
          if (!texture) continue
          texture.anisotropy = anisotropy
          texture.needsUpdate = true
        }
      }
    })
    onReady(built.info)
  }, [built, gl, onReady])

  return <primitive object={built.root} dispose={null} />
}

export function preloadWorld() {
  preloadGardenModel(WORLD_URL)
}
