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

const inScope = (file) => new URL(file, self.registration.scope).href
let repairing = false

// Is an older saved copy broken? (Its page needs a file that copy doesn't have, and the
// website no longer has it either, so the app would open to a blank screen.)
async function olderCopyIsBroken() {
  for (const key of await caches.keys()) {
    if (!key.startsWith(PREFIX) || key === CACHE) continue
    const cache = await caches.open(key)
    const page = await cache.match(inScope('index.html'), { ignoreVary: true })
    if (!page) continue
    const html = await page.text()
    for (const [, file] of html.matchAll(/(?:src|href)="(?:\.\/)?(assets\/[^"]+)"/g)) {
      if (!(await cache.match(inScope(file), { ignoreVary: true }))) return true
    }
  }
  return false
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      // cache: 'reload' = always download fresh from the website, never reuse the
      // browser's short-term copy (that could mix an old page with new files).
      .then((cache) => cache.addAll(FILES.map((file) => new Request(file, { cache: 'reload' }))))
      .then(olderCopyIsBroken)
      .then((broken) => {
        // Normally a new version waits for you to press Reload. If the running copy is
        // broken there's no Reload button to press, so take over straight away.
        if (broken) {
          repairing = true
          return self.skipWaiting()
        }
      }),
  )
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
      .then(() => self.clients.claim())
      // After repairing a broken copy, reopen the app's open windows on the new version.
      .then(() => repairing && self.clients.matchAll({ type: 'window' }))
      .then((windows) => windows && windows.forEach((w) => w.navigate(w.url).catch(() => {}))),
  )
})

// Reminders while the app is closed (Step 208). The words arrive locked; the key is kept on this device
// by reminderPhone.js. A browser insists that something is shown for every message.
const PLAIN = { title: 'Premium Planner', body: 'You have a reminder.', tag: 'reminder' }

function reminderKey() {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('premium-planner-reminders', 1)
    open.onupgradeneeded = () => open.result.createObjectStore('kept')
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const db = open.result
      const asked = db.transaction('kept').objectStore('kept').get('key')
      asked.onsuccess = () => (db.close(), resolve(asked.result))
      asked.onerror = () => (db.close(), reject(asked.error))
    }
  })
}

async function unlockNote(text) {
  const bytes = (s) => Uint8Array.from(atob(s.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0))
  const key = await crypto.subtle.importKey('raw', bytes(await reminderKey()), 'AES-GCM', false, ['decrypt'])
  const said = bytes(text)
  const open = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: said.slice(0, 12) }, key, said.slice(12))
  return JSON.parse(new TextDecoder().decode(open))
}

self.addEventListener('push', (event) => {
  const show = async () => {
    const note = await unlockNote(event.data.text()).catch(() => PLAIN)
    // The same tag replaces the earlier one, so a reminder sent twice shows (and buzzes) once.
    await self.registration.showNotification(note.title, { body: note.body, tag: note.tag, data: note.open, icon: 'icons/icon-192.png', badge: 'icons/badge.png' })
  }
  event.waitUntil(show())
})

// Tapping one opens Today (or your balances, when that's all it was about; the morning summary says it's that one, for JARVIS, and so does his word about tomorrow), in the window that's already open if there is one.
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const page = event.notification.data === 'balances' ? 'balances' : event.notification.tag.startsWith('day-') ? 'morning' : event.notification.tag.startsWith('ahead-') ? 'jarvis' : 'today'
  const open = async () => {
    const [win] = await self.clients.matchAll({ type: 'window' })
    if (!win) return self.clients.openWindow(new URL(`./?open=${page}`, self.registration.scope).href)
    win.postMessage(`open-${page}`)
    return win.focus()
  }
  event.waitUntil(open())
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return
  // The privacy page (Step 191) is a page of its own, not the app.
  if (new URL(request.url).pathname.endsWith('/privacy.html')) return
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
