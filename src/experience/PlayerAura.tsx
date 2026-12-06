import { useRef, type RefObject } from 'react'
import { useFrame } from '@react-three/fiber'
import {
  BufferAttribute, BufferGeometry, LinearMipmapLinearFilter, type Group, type Mesh, type MeshBasicMaterial, type Points,
} from 'three'
import { glowTexture } from './glowTexture'

const NO_RAYCAST = () => undefined
const ringTexture = glowTexture((x, y) => {
  const edge = Math.hypot(x, y) - 0.79
  return 0.85 * Math.exp(-((edge / 0.031) ** 2)) + 0.20 * Math.exp(-((edge / 0.078) ** 2))
}, 128)
ringTexture.generateMipmaps = true
ringTexture.minFilter = LinearMipmapLinearFilter
const moteTexture = glowTexture((x, y) => Math.max(0, 1 - x * x - y * y) ** 2, 32)
const motePositions = new Float32Array(Array.from({ length: 7 }, (_, index) => {
  const angle = index * Math.PI * (3 - Math.sqrt(5))
  const radius = 0.39 + (index % 3) * 0.085
  return [Math.cos(angle) * radius, 0.18 + index * 0.15, Math.sin(angle) * radius]
}).flat())
const moteGeometry = new BufferGeometry().setAttribute('position', new BufferAttribute(motePositions, 3))

export function PlayerAura({ landed, paused, reducedMotion }: {
  landed: RefObject<boolean>
  paused: boolean
  reducedMotion: boolean
}) {
  const aura = useRef<Group>(null)
  const ring = useRef<Mesh<BufferGeometry, MeshBasicMaterial>>(null)
  const motes = useRef<Points>(null)
  const elapsed = useRef(0)

  useFrame((_, delta) => {
    if (aura.current) aura.current.visible = landed.current
    if (!landed.current || paused || reducedMotion || !ring.current || !motes.current) return
    elapsed.current += Math.min(delta, 0.05)
    const time = elapsed.current
    const breath = Math.sin(time * 1.55)
    ring.current.scale.setScalar(1 + 0.03 * breath)
    ring.current.material.opacity = 0.77 + 0.08 * breath
    motes.current.rotation.y = time * 0.23
    motes.current.position.y = 0.045 * Math.sin(time * 1.05)
  })

  return (
    <group ref={aura} name="player-aura" visible={false}>
      <mesh ref={ring} name="player-ring" position-y={0.032} rotation-x={-Math.PI / 2} raycast={NO_RAYCAST}>
        <planeGeometry args={[1.42, 1.42]} />
        <meshBasicMaterial map={ringTexture} color="#ffe4b9" opacity={0.77} transparent
          depthWrite={false} toneMapped={false} fog={false} />
      </mesh>
      <points ref={motes} name="player-motes" geometry={moteGeometry} raycast={NO_RAYCAST}>
        <pointsMaterial map={moteTexture} size={0.12} color="#ffdfa6" opacity={0.68} transparent
          depthWrite={false} toneMapped={false} fog={false} />
      </points>
    </group>
  )
}
