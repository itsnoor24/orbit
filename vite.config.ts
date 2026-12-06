import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { fingerprintAssets } from './scripts/fingerprint-assets.mjs'

function manifestType() {
  const apply = (req: { url?: string }, res: { setHeader: (name: string, value: string) => void }, next: () => void) => {
    if (req.url?.split('?')[0] === '/manifest.webmanifest') {
      res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8')
    }
    next()
  }
  return {
    name: 'orbit-manifest-type',
    configureServer(server: { middlewares: { use: (fn: typeof apply) => void } }) {
      server.middlewares.use(apply)
    },
    configurePreviewServer(server: { middlewares: { use: (fn: typeof apply) => void } }) {
      server.middlewares.use(apply)
    },
  }
}

export default defineConfig({
  plugins: [react(), manifestType(), fingerprintAssets()],
  server: {
    host: true,
    port: 5173,
  },
  preview: {
    host: true,
    port: 5173,
  },
  build: {
    target: 'es2022',
  },
})
