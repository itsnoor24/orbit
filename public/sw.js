const CACHE = 'orbit-v2'

self.addEventListener('install', (event) => {
  self.skipWaiting()
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(['/', '/manifest.webmanifest', '/favicon.svg'])),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith('orbit-v') && key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  const url = new URL(request.url)
  // Safari streams media with byte ranges. Let the browser handle those responses directly.
  if (request.method !== 'GET' || request.headers.has('range') || url.origin !== self.location.origin) return
  const immutable = url.pathname.startsWith('/assets/')
  const send = async () => {
    const cache = await caches.open(CACHE).catch(() => null)
    if (immutable && cache) {
      const cached = await cache.match(request).catch(() => undefined)
      if (cached) return cached
    }
    try {
      const response = await fetch(request)
      if (cache && response.ok && (!immutable || !response.headers.get('content-type')?.includes('text/html'))) {
        event.waitUntil(cache.put(request, response.clone()).catch(() => {}))
      }
      return response
    } catch (error) {
      const cached = await cache?.match(request)
      if (cached) return cached
      throw error
    }
  }
  event.respondWith(send())
})
