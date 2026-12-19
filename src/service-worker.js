// Lets the app open without internet. The build fills in the file list and version (see vite.config.ts).
// Photos are not here: they live in IndexedDB.
const VERSION = '__VERSION__'
const FILES = __FILES__
const CACHE = `outfeeder-app-${VERSION}`
const HOME = new URL('./', self.registration.scope).href
const NETWORK_TIMEOUT = 4000

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(FILES.map((file) => new Request(new URL(file, HOME), { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith('outfeeder-app-') && key !== CACHE) await caches.delete(key)
    }
    await self.clients.claim()
  })())
})

// Online visits get the latest version; a missing or very slow connection gets the saved one.
async function openPage(request) {
  const { pathname } = new URL(request.url)
  const saved = await caches.match(pathname === new URL(HOME).pathname ? HOME : new URL(pathname, HOME).href)
  if (!saved) return fetch(request)
  try {
    const response = await fetch(request, { signal: AbortSignal.timeout(NETWORK_TIMEOUT) })
    return response.ok ? response : saved
  } catch {
    return saved
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET' || !request.url.startsWith(HOME)) return
  event.respondWith(request.mode === 'navigate'
    ? openPage(request)
    : caches.match(request).then((saved) => saved ?? fetch(request)))
})
