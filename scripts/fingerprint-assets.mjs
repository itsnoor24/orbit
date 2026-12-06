import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { posix } from 'node:path'
import { fileURLToPath } from 'node:url'

const pack = '/characters/KayKit_Adventurers_2.0_FREE'
const assets = [
  ...['world', 'campfire', 'easel', 'workbench', 'telescope'].map((name) => `/models/${name}.glb`),
  ...['Mage', 'Knight', 'Rogue_RoyalBlue', 'Rogue_Hooded'].map((name) => `${pack}/Characters/gltf/${name}.glb`),
  ...['General', 'MovementBasic'].map((name) => `${pack}/Animations/gltf/Rig_Medium/Rig_Medium_${name}.glb`),
  ...['dagger', 'shield_round', 'staff', 'sword_1handed'].map((name) => `${pack}/Assets/gltf/${name}.gltf`),
  ...['artist', 'builder', 'connector', 'explorer'].map((name) => `/characters/thumbnails/${name}.webp`),
  ...['first_light_particles.mp3', 'notification.mp3', 'popup.wav', 'toggle.wav'].map((name) => `/audio/${name}`),
]

/** @returns {import('vite').Plugin} */
export function fingerprintAssets() {
  const id = '\0virtual:orbit-assets'
  const urls = new Map()
  let production = false

  return {
    name: 'orbit-fingerprint-assets',
    configResolved(config) {
      production = config.command === 'build'
    },
    buildStart() {
      if (!production) return
      const emit = (path) => {
        const existing = urls.get(path)
        if (existing) return existing
        const file = new URL(`../public${path}`, import.meta.url)
        this.addWatchFile(fileURLToPath(file))
        let source = readFileSync(file)
        const ext = posix.extname(path)
        if (ext === '.gltf') {
          const gltf = JSON.parse(source.toString())
          for (const item of [...gltf.buffers, ...(gltf.images ?? [])]) {
            if (item.uri && !item.uri.startsWith('data:')) {
              const dependency = posix.join(posix.dirname(path), item.uri)
              item.uri = posix.basename(emit(dependency))
            }
          }
          source = Buffer.from(JSON.stringify(gltf))
        }
        const hash = createHash('sha256').update(source).digest('hex').slice(0, 16)
        const fileName = `assets/${posix.basename(path, ext)}-${hash}${ext}`
        this.emitFile({ type: 'asset', fileName, source })
        const url = `/${fileName}`
        urls.set(path, url)
        return url
      }
      urls.clear()
      assets.forEach(emit)
    },
    resolveId(source) {
      if (source === 'virtual:orbit-assets') return id
    },
    load(source) {
      if (source === id) return `export default ${JSON.stringify(Object.fromEntries(urls))}`
    },
  }
}
