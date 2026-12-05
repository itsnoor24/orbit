import { Suspense, useLayoutEffect, useRef, type RefObject } from 'react'
import { Canvas, useThree } from '@react-three/fiber'
import { Raycaster, Vector2, type Group, type OrthographicCamera } from 'three'
import { Npc } from '../experience/Npc'
import type { Archetype } from '../experience/characterAssets'

type HitTest = RefObject<((x: number, y: number) => boolean) | null>

export default function CharacterPreview({ value, hitTest }: { value: Archetype; hitTest: HitTest }) {
  return (
    <Canvas
      className="character-canvas"
      orthographic
      camera={{ position: [0, 0, 6], near: 0.1, far: 25 }}
      dpr={[1, 1.5]}
      gl={{ alpha: true, antialias: true, powerPreference: 'low-power' }}
      frameloop={window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'demand' : 'always'}
    >
      <FrameCharacter />
      <ambientLight intensity={1.9} />
      <directionalLight position={[2, 5, 3]} intensity={2.1} color="#fff1e6" />
      <directionalLight position={[-4, 3, -3]} intensity={1.5} color="#c4afff" />
      <Suspense fallback={null}>
        <CharacterModel key={value} value={value} hitTest={hitTest} />
      </Suspense>
    </Canvas>
  )
}

function CharacterModel({ value, hitTest }: { value: Archetype; hitTest: HitTest }) {
  const model = useRef<Group>(null)
  const { camera, gl } = useThree()

  useLayoutEffect(() => {
    const ray = new Raycaster()
    const point = new Vector2()
    hitTest.current = (x, y) => {
      if (!model.current) return false
      const bounds = gl.domElement.getBoundingClientRect()
      if (!bounds.width || !bounds.height) return false
      point.set((x - bounds.left) / bounds.width * 2 - 1, 1 - (y - bounds.top) / bounds.height * 2)
      ray.setFromCamera(point, camera)
      return ray.intersectObject(model.current, true).length > 0
    }
    return () => { hitTest.current = null }
  }, [camera, gl, hitTest])

  return (
    <group ref={model}>
      <Npc interactive={false} archetype={value} position={[0, -1.35, 0]} scale={1} yaw={0.22} />
    </group>
  )
}

function FrameCharacter() {
  const { camera, size, invalidate } = useThree()
  useLayoutEffect(() => {
    const view = camera as OrthographicCamera
    view.zoom = Math.min(size.height / 3.25, size.width / 2.8)
    view.updateProjectionMatrix()
    invalidate()
  }, [camera, size, invalidate])
  return null
}

