import { useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import { Box3, CanvasTexture, SRGBColorSpace, type Sprite } from 'three'
import { archetypes, type Archetype } from './characterAssets'
import { WORLD_CHARACTER_SCALE } from './Npc'

const NO_RAYCAST = () => undefined
const FONT = '500 36px system-ui, sans-serif'

export function AttendeeNameplate({ displayName, archetype, paused, reducedMotion }: {
  displayName: string
  archetype: Archetype
  paused: boolean
  reducedMotion: boolean
}) {
  const sprite = useRef<Sprite>(null)
  const elapsed = useRef(0)
  const { scene } = useGLTF(archetypes[archetype].url)
  const height = useMemo(() => new Box3().setFromObject(scene).max.y * WORLD_CHARACTER_SCALE + 0.24, [scene])

  useLayoutEffect(() => {
    const label = sprite.current
    if (!label) return
    const canvas = document.createElement('canvas')
    const context = canvas.getContext('2d')
    if (!context) return
    context.font = FONT
    canvas.width = Math.min(960, Math.ceil(context.measureText(displayName).width + 44))
    canvas.height = 64
    context.fillStyle = 'rgba(21, 29, 30, 0.78)'
    context.beginPath()
    context.roundRect(0, 0, canvas.width, canvas.height, 29)
    context.fill()

    context.font = FONT
    context.fillStyle = '#fff5e6'
    context.textAlign = 'center'
    context.textBaseline = 'middle'
    context.fillText(displayName, canvas.width / 2, 33, canvas.width - 44)

    const texture = new CanvasTexture(canvas)
    texture.colorSpace = SRGBColorSpace
    label.material.map = texture
    label.material.needsUpdate = true
    label.scale.set(Math.min(2.8, 0.22 * canvas.width / canvas.height), 0.22, 1)
    label.visible = true
    return () => {
      label.visible = false
      label.material.map = null
      texture.dispose()
    }
  }, [displayName])

  useFrame((_, delta) => {
    const label = sprite.current
    if (!label || paused || reducedMotion) return
    elapsed.current += Math.min(delta, 0.05)
    label.position.y = height + Math.sin(elapsed.current * 1.7) * 0.05
  })

  return (
    <sprite ref={sprite} name="attendee-nameplate" position-y={height} visible={false} raycast={NO_RAYCAST}>
      <spriteMaterial transparent toneMapped={false} depthWrite={false} />
    </sprite>
  )
}
