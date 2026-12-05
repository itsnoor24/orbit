import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { AdditiveBlending, DataTexture, LinearFilter, type MeshBasicMaterial } from 'three'

function auraTexture() {
  const size = 64
  const pixels = new Uint8Array(size * size * 4).fill(255)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const radius = Math.hypot((x + 0.5) * 2 / size - 1, (y + 0.5) * 2 / size - 1)
      const ring = Math.exp(-((radius - 0.63) ** 2) / 0.013)
      const halo = Math.max(0, 1 - radius) ** 2
      pixels[(y * size + x) * 4 + 3] = 255 * (0.72 * ring + 0.26 * halo)
    }
  }
  const texture = new DataTexture(pixels, size, size)
  texture.minFilter = texture.magFilter = LinearFilter
  texture.needsUpdate = true
  return texture
}

const glow = auraTexture()

export function SelectionAura({ color, reducedMotion }: { color: string; reducedMotion: boolean }) {
  const material = useRef<MeshBasicMaterial>(null)
  const time = useRef(0)
  useFrame((_, delta) => {
    if (!material.current || reducedMotion) return
    time.current += Math.min(delta, 0.05)
    material.current.opacity = Math.min(1, time.current * 4) * (0.45 + Math.sin(time.current * 2) * 0.08)
  })
  return (
    <mesh name="selection-aura" position-y={0.035} rotation-x={-Math.PI / 2} raycast={() => undefined}>
      <planeGeometry args={[1.55, 1.55]} />
      <meshBasicMaterial ref={material} color={color} map={glow} transparent opacity={reducedMotion ? 0.45 : 0}
        depthWrite={false} blending={AdditiveBlending} />
    </mesh>
  )
}
