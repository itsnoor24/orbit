import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { Texture } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { createServer } from 'vite'

const worldFile = new URL('../public/models/world.glb', import.meta.url)
const layoutFile = new URL('../src/experience/gardenLayout.json', import.meta.url)
const server = await createServer({
  configFile: false,
  cacheDir: 'node_modules/.vite-layout',
  optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, ws: false, watch: null },
})

try {
  const { buildWorld } = await server.ssrLoadModule('/src/experience/buildWorld.ts')
  const { buildClusters, CLUSTER_SLOT_CAPACITY } = await server.ssrLoadModule('/src/experience/spawnSlots.ts')
  const loader = new GLTFLoader()
  // Keep separate texture and material identities for batching while omitting pixel data.
  // Courtyard texture edits skip images with no pixel data. The collider uses geometry only.
  loader.register(() => ({
    name: 'orbit-layout-textures',
    loadTexture: () => Promise.resolve(new Texture()),
  }))
  const data = await readFile(worldFile)
  const { scene } = await loader.parseAsync(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength), '')
  const clusters = buildClusters(buildWorld(scene).info.collider)
  const layout = [...clusters.values()].map(({ props, ...cluster }) => ({
    ...cluster,
    model: props[0].model,
    props: props.map(({ model, ...prop }) => {
      assert.strictEqual(model, props[0].model)
      return prop
    }),
  }))
  for (const cluster of layout) {
    const ids = [...cluster.slots, ...cluster.props.flatMap(({ slots }) => slots)].map(({ id }) => id)
    assert.deepEqual(ids, Array.from({ length: CLUSTER_SLOT_CAPACITY * 2 }, (_, index) => `${cluster.id}-${index + 1}`))
  }
  const json = JSON.stringify(layout, null, 2) + '\n'
  const previous = await readFile(layoutFile, 'utf8').catch((error) => {
    if (error.code !== 'ENOENT') throw error
    return null
  })
  if (process.argv.includes('--check')) {
    assert.deepEqual(JSON.parse(previous ?? 'null'), layout, 'Run npm run generate:layout to refresh the garden layout.')
  } else if (json !== previous) {
    await writeFile(layoutFile, json)
  }
  console.log(`Garden layout verified for ${clusters.size * CLUSTER_SLOT_CAPACITY * 2} slots and ${layout.reduce((count, { props }) => count + props.length, 0)} gathering props.`)
} finally {
  await server.close()
}
