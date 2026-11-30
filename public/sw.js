const CACHE = 'viwallet-v3'
const OFFLINE_QUEUE = 'offline-queue'

// Pages are user-specific and change on every write, so only the offline page is precached.
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(cache => cache.add('/offline.html')).then(() => self.skipWaiting()))
})

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  )
})

self.addEventListener('message', e => {
  if (e.data?.type === 'SKIP_WAITING') {
    self.skipWaiting()
  }
})

self.addEventListener('fetch', e => {
  if (e.request.method === 'POST' && e.request.url.includes('/api/transactions')) {
    e.respondWith(
      fetch(e.request.clone()).catch(async () => {
        const body = await e.request.clone().json()
        const db = await openDB()
        await db.add(OFFLINE_QUEUE, { url: e.request.url, body, timestamp: Date.now() })
        return new Response(JSON.stringify({ queued: true }), {
          status: 202,
          headers: { 'Content-Type': 'application/json' },
        })
      })
    )
    return
  }

  if (e.request.method !== 'GET') return
  const url = new URL(e.request.url)
  if (url.origin !== self.location.origin) return

  // Hashed build assets never change: cache-first.
  if (url.pathname.startsWith('/_next/static/')) {
    e.respondWith(
      caches.match(e.request).then(cached => cached || fetch(e.request).then(res => {
        if (res.ok) {
          const copy = res.clone()
          caches.open(CACHE).then(cache => cache.put(e.request, copy))
        }
        return res
      }))
    )
    return
  }

  // API data must always be fresh.
  if (url.pathname.startsWith('/api/')) return

  // Everything else (pages, RSC payloads, icons): network-first, cache as offline fallback.
  e.respondWith(
    fetch(e.request)
      .then(res => {
        if (res.ok && e.request.mode === 'navigate') {
          const copy = res.clone()
          caches.open(CACHE).then(cache => cache.put(e.request, copy))
        }
        return res
      })
      .catch(async () => {
        const cached = await caches.match(e.request)
        if (cached) return cached
        if (e.request.mode === 'navigate') {
          const offlinePage = await caches.match('/offline.html')
          if (offlinePage) return offlinePage
        }
        return new Response('Offline', { status: 503 })
      })
  )
})

self.addEventListener('sync', e => {
  if (e.tag === 'sync-transactions') {
    e.waitUntil(syncQueued())
  }
})

async function syncQueued() {
  const db = await openDB()
  const items = await db.getAll(OFFLINE_QUEUE)
  for (const item of items) {
    try {
      await fetch(item.url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(item.body),
      })
      await db.delete(OFFLINE_QUEUE, item.id)
    } catch {}
  }
}

function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('viwallet', 1)
    req.onupgradeneeded = () => {
      req.result.createObjectStore(OFFLINE_QUEUE, { keyPath: 'id', autoIncrement: true })
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}
