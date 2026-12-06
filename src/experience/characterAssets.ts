export const CHARACTER_PACK = '/characters/KayKit_Adventurers_2.0_FREE'

/** KayKit adventurers. Each file keeps its own texture and the shared medium rig. */
export const characters = {
  mage: `${CHARACTER_PACK}/Characters/gltf/Mage.glb`,
  knight: `${CHARACTER_PACK}/Characters/gltf/Knight.glb`,
  // The unhooded Rogue with only its two green clothing swatches recolored.
  royalBlueRogue: `${CHARACTER_PACK}/Characters/gltf/Rogue_RoyalBlue.glb`,
  hooded: `${CHARACTER_PACK}/Characters/gltf/Rogue_Hooded.glb`,
} as const

/** Idle, emotes and the other clips these rigs can play. */
export const characterRig = `${CHARACTER_PACK}/Animations/gltf/Rig_Medium/Rig_Medium_General.glb`

export const characterMovement = `${CHARACTER_PACK}/Animations/gltf/Rig_Medium/Rig_Medium_MovementBasic.glb`

export const archetypes = {
  builder: {
    name: 'The Builder', tagline: 'I turn ideas into reality.',
    roles: ['Engineers', 'Founders', 'Developers', 'Product Managers', 'Entrepreneurs'],
    color: '#e7a2a8', url: characters.knight, idle: 'Idle_B',
  },
  artist: {
    name: 'The Artist', tagline: 'I bring imagination to life.',
    roles: ['Designers', 'Artists', 'Writers', 'Content Creators', 'Creative Directors'],
    color: '#ecaed8', url: characters.mage, idle: 'Idle_A',
  },
  explorer: {
    name: 'The Explorer', tagline: 'I discover new ideas and possibilities.',
    roles: ['Researchers', 'Students', 'Scientists', 'Career Changers'],
    color: '#a7ddd1', url: characters.hooded, idle: 'Idle_A',
  },
  connector: {
    name: 'The Connector', tagline: 'I connect people with opportunities.',
    roles: ['Investors', 'Recruiters', 'Mentors', 'Community Builders'],
    color: '#a7c5f4', url: characters.royalBlueRogue, idle: 'Idle_B',
  },
} as const

export type Archetype = keyof typeof archetypes
export const archetypeIds = Object.keys(archetypes) as Archetype[]

/** The prop each adventurer is authored to hold. Parent these to the hand slots. */
export const heldGear: Record<Archetype, { right: string; left?: string }> = {
  builder: {
    right: `${CHARACTER_PACK}/Assets/gltf/sword_1handed.gltf`,
    left: `${CHARACTER_PACK}/Assets/gltf/shield_round.gltf`,
  },
  artist: { right: `${CHARACTER_PACK}/Assets/gltf/staff.gltf` },
  explorer: { right: `${CHARACTER_PACK}/Assets/gltf/dagger.gltf` },
  connector: { right: `${CHARACTER_PACK}/Assets/gltf/dagger.gltf` },
}
