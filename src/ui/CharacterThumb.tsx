import type { CSSProperties } from 'react'
import { assetUrl } from '../assetUrl'
import { archetypes, type Archetype } from '../experience/characterAssets'

export function CharacterThumb({ archetype, label, portrait = false }: {
  archetype: string | null
  label: string
  portrait?: boolean
}) {
  const known = archetype && Object.hasOwn(archetypes, archetype) ? archetypes[archetype as Archetype] : null
  return (
    <span
      className="character-thumb"
      style={{ '--thumb': known?.color ?? '#c6a15b' } as CSSProperties}
      role="img"
      aria-label={known?.name ?? label}
    >
      {portrait && known ? (
        <img className="orbit-network-portrait" src={assetUrl(`/characters/thumbnails/${archetype}.webp`)} alt="" />
      ) : <span className="character-thumb-figure" />}
    </span>
  )
}
