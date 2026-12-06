import { useGLTF } from '@react-three/drei'
import { assetUrl } from '../assetUrl'

// Preloads, the picker and world consumers must use the same single-URL loader key.
export function useGardenModel(path: string) {
  return useGLTF(assetUrl(path))
}

export function preloadGardenModel(path: string) {
  useGLTF.preload(assetUrl(path))
}
