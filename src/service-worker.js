// The offline helper ("service worker"). The browser runs it in the background.
// It keeps a copy of every file the app needs, so the app opens with no internet.
//
// When the app is built, the two lines marked "filled in when the app is built" get the
// version and the list of files. A new version downloads quietly in the background and
// then WAITS: the app shows "A new version is ready" with a Reload button, and only
// switches when you press it (so nothing changes while you're typing).
//
// Only the app's own files are handled. Google sign-in, Drive and Sheets always go
// straight to the internet. Your data isn't kept here: it stays in the browser's storage.

const VERSION = 'dev' // filled in when the app is built
const FILES = [] // filled in when the app is built

const CACHE = `premium-planner-${VERSION}`
const PREFIX = 'premium-planner-'

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)))
})

// The app sends this when you press Reload on the "new version" notice.
self.addEventListener('message', (event) => {
  if (event.data === 'use-new-version') self.skipWaiting()
})

// The new version takes over: delete the copies of older versions.
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return
  // Opening the app (any page address) → the saved app page.
  const wanted = request.mode === 'navigate' ? new URL('index.html', self.registration.scope).href : request
  event.respondWith(
    caches
      .open(CACHE)
      // ignoreVary: match by address only (servers add "Vary" headers that would otherwise get in the way).
      .then((cache) => cache.match(wanted, { ignoreVary: true }))
      .then((saved) => saved || fetch(request)),
  )
})
