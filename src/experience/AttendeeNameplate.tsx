import { useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { useGardenModel } from './gardenModels'
import { Box3, CanvasTexture, MathUtils, SRGBColorSpace, Vector3, type Group, type Sprite } from 'three'
import { archetypes, type Archetype } from './characterAssets'
import { WORLD_CHARACTER_SCALE } from './Npc'

const NO_RAYCAST = () => undefined
const FONT = '500 36px system-ui, sans-serif'
const worldPosition = new Vector3()

function drawPlayerStar() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const context = canvas.getContext('2d')
  if (!context) return

  const glow = context.createRadialGradient(64, 64, 15, 64, 64, 63)
  glow.addColorStop(0, '#ffdda291')
  glow.addColorStop(0.5, '#ffd58636')
  glow.addColorStop(1, '#ffd58600')
  context.fillStyle = glow
  context.fillRect(0, 0, 128, 128)

  const gold = context.createLinearGradient(38, 24, 90, 104)
  gold.addColorStop(0, '#fff7db')
  gold.addColorStop(0.5, '#ffe4a5')
  gold.addColorStop(1, '#e9ad54')
  context.beginPath()
  for (let point = 0; point < 10; point++) {
    const angle = point * Math.PI / 5 - Math.PI / 2
    const radius = point % 2 === 0 ? 46 : 21
    context.lineTo(64 + radius * Math.cos(angle), 64 + radius * Math.sin(angle))
  }
  context.closePath()
  context.fillStyle = gold
  context.fill()
  context.strokeStyle = '#815428'
  context.lineWidth = 3
  context.lineJoin = 'round'
  context.stroke()

  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  return texture
}

export function AttendeeNameplate({ displayName, archetype, local, paused, reducedMotion }: {
  displayName: string
  archetype: Archetype
  local: boolean
  paused: boolean
  reducedMotion: boolean
}) {
  const anchor = useRef<Group>(null)
  const sprite = useRef<Sprite>(null)
  const star = useRef<Sprite>(null)
  const elapsed = useRef(0)
  const { scene } = useGardenModel(archetypes[archetype].url)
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

  useLayoutEffect(() => {
    const marker = star.current
    if (!marker) return
    const texture = drawPlayerStar()
    if (!texture) return
    marker.material.map = texture
    marker.material.needsUpdate = true
    marker.visible = true
    return () => {
      marker.visible = false
      marker.material.map = null
      texture.dispose()
    }
  }, [local])

  useFrame(({ camera }, delta) => {
    const group = anchor.current
    if (!group || paused) return
    if (!reducedMotion) {
      elapsed.current += Math.min(delta, 0.05)
      group.position.y = height + Math.sin(elapsed.current * 1.7) * 0.05
    }
    if (star.current) {
      const distance = group.getWorldPosition(worldPosition).distanceTo(camera.position)
      const size = MathUtils.clamp(distance * 0.034, 0.4, 1)
      star.current.scale.set(size, size, 1)
      star.current.position.y = 0.17 + size * 0.3 + Math.sin(elapsed.current * 1.35) * 0.027
    }
  })

  return (
    <group ref={anchor} position-y={height}>
      <sprite ref={sprite} name="attendee-nameplate" visible={false} raycast={NO_RAYCAST}>
        <spriteMaterial transparent toneMapped={false} depthWrite={false} />
      </sprite>
      {local && <sprite ref={star} name="player-star" position-y={0.29} scale={[0.4, 0.4, 1]}
        visible={false} raycast={NO_RAYCAST}>
        <spriteMaterial transparent toneMapped={false} depthWrite={false} fog={false} />
      </sprite>}
    </group>
  )
}
