import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { COURTYARD_SCALE } from './courtyardExpansion'

type Spec = {
  x: number
  y: number
  z: number
  scale: number
  rx: number
  ry: number
  rz: number
  phase: number
  speed: number
  spin: number
}

function makeTexture(soft: boolean) {
  const canvas = document.createElement('canvas')
  canvas.width = 64
  canvas.height = 64
  const context = canvas.getContext('2d')
  if (!context) return new THREE.Texture()
  const gradient = context.createRadialGradient(32, 32, soft ? 2 : 4, 32, 32, soft ? 30 : 22)
  gradient.addColorStop(0, 'rgba(255,255,255,0.7)')
  gradient.addColorStop(0.4, 'rgba(255,255,255,0.22)')
  gradient.addColorStop(1, 'rgba(255,255,255,0)')
  context.fillStyle = gradient
  context.beginPath()
  if (soft) context.arc(32, 32, 30, 0, Math.PI * 2)
  else context.ellipse(32, 34, 14, 22, 0, 0, Math.PI * 2)
  context.fill()
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

function scatter(count: number, area: number): Spec[] {
  const specs: Spec[] = []
  for (let i = 0; i < count; i += 1) {
    specs.push({
      x: (Math.random() - 0.42) * area,
      y: Math.random() * 3.6,
      z: (Math.random() - 0.5) * (area * 0.85),
      scale: 0.7 + Math.random() * 0.8,
      rx: Math.random() * Math.PI,
      ry: Math.random() * Math.PI,
      rz: Math.random() * Math.PI,
      phase: Math.random() * Math.PI * 2,
      speed: 0.12 + Math.random() * 0.22,
      spin: 0.15 + Math.random() * 0.35,
    })
  }
  return specs
}

const PETAL_COLORS = ['#f4d2cb', '#f6e6d4', '#efe4f0', '#f7f3ea', '#e7d0d4']

type FieldProps = {
  count: number
  flyCount: number
}

export function Particles({ count, flyCount }: FieldProps) {
  const reduce = useMemo(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches, [])
  const petalTexture = useMemo(() => makeTexture(false), [])
  const glowTexture = useMemo(() => makeTexture(true), [])
  const petals = useMemo(() => scatter(count, 11 * COURTYARD_SCALE), [count])
  const flies = useMemo(() => scatter(flyCount, 9 * COURTYARD_SCALE), [flyCount])
  const petalMesh = useRef<THREE.InstancedMesh>(null)
  const flyMesh = useRef<THREE.InstancedMesh>(null)
  const dummy = useMemo(() => new THREE.Object3D(), [])

  const petalGeo = useMemo(() => new THREE.PlaneGeometry(0.13, 0.22), [])
  const flyGeo = useMemo(() => new THREE.PlaneGeometry(0.07, 0.07), [])

  const petalMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        map: petalTexture,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: true,
      }),
    [petalTexture],
  )
  const flyMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        map: glowTexture,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
        opacity: 0.4,
        color: '#ffe6b0',
      }),
    [glowTexture],
  )

  useFrame(({ clock, camera }) => {
    const time = clock.elapsedTime
    const motion = reduce ? 0.25 : 1
    writeInstances(petalMesh.current, petals, dummy, time, motion, false, camera)
    writeInstances(flyMesh.current, flies, dummy, time, motion, true, camera)
  })

  if (count === 0 && flyCount === 0) return null

  return (
    <group>
      {count > 0 && (
        <instancedMesh
          ref={petalMesh}
          args={[petalGeo, petalMat, count]}
          frustumCulled={false}
          onUpdate={(mesh) => tintPetals(mesh, count)}
        />
      )}
      {flyCount > 0 && (
        <instancedMesh ref={flyMesh} args={[flyGeo, flyMat, flyCount]} frustumCulled={false} />
      )}
    </group>
  )
}

function tintPetals(mesh: THREE.InstancedMesh, count: number) {
  const color = new THREE.Color()
  for (let index = 0; index < count; index += 1) {
    color.set(PETAL_COLORS[index % PETAL_COLORS.length])
    mesh.setColorAt(index, color)
  }
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
}

function writeInstances(
  mesh: THREE.InstancedMesh | null,
  specs: Spec[],
  dummy: THREE.Object3D,
  time: number,
  motion: number,
  fly: boolean,
  camera: THREE.Camera,
) {
  if (!mesh) return
  for (let index = 0; index < specs.length; index += 1) {
    const spec = specs[index]
    const drift = time * spec.speed * motion + spec.phase
    const y = 0.35 + ((spec.y + drift) % 3.7)
    dummy.position.set(
      spec.x + Math.sin(drift * 0.7) * 0.28,
      y,
      spec.z + Math.cos(drift * 0.55) * 0.28,
    )
    if (fly) {
      dummy.quaternion.copy(camera.quaternion)
      const pulse = 0.65 + Math.sin(time * 2.4 + spec.phase) * 0.35
      dummy.scale.setScalar(spec.scale * pulse)
    } else {
      dummy.rotation.set(spec.rx + drift * spec.spin, spec.ry + drift * 0.4, spec.rz)
      dummy.scale.setScalar(spec.scale)
    }
    dummy.updateMatrix()
    mesh.setMatrixAt(index, dummy.matrix)
  }
  mesh.instanceMatrix.needsUpdate = true
}
