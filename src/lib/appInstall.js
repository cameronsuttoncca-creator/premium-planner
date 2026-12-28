// Installing the app on a device, and new versions.
//
// - Starts the offline helper (public sw.js, built from src/service-worker.js) so the app
//   opens with no internet.
// - Notices when a new version has downloaded, so the app can offer a Reload button.
// - Catches Chrome's "this app can be installed" signal, so Settings can show an Install button.
//
// This runs once when the app starts (from main.jsx). React components read the current
// state with useAppInstall() in src/hooks/useAppInstall.js.

let state = {
  updateReady: false, // a new version is downloaded and waiting for Reload
  switching: false, // Reload was pressed and the new version is taking over
  canInstall: false, // the browser lets us show its install pop-up
  installed: false, // running as an installed app (from its home-screen icon)
}
const listeners = new Set()
let registration = null
let installPrompt = null
let reloading = false
const GIVE_UP_AFTER = 4000 // ms

const set = (changes) => {
  state = { ...state, ...changes }
  listeners.forEach((fn) => fn())
}

export const getState = () => state
export const subscribe = (fn) => {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

/** An iPhone or iPad. (An iPad says it is a Mac, but no Mac has a touch screen.) */
export const onApple = (nav = globalThis.navigator) => /iPhone|iPad|iPod/.test(nav?.userAgent ?? '') || (/Mac/.test(nav?.platform ?? '') && nav.maxTouchPoints > 1)

const runningInstalled = () =>
  globalThis.matchMedia?.('(display-mode: standalone)').matches || globalThis.navigator?.standalone === true

/** Watch a version that is downloading; once it's ready (and an older one is running), offer Reload. */
function watch(worker) {
  if (!worker) return
  const check = () => {
    if (worker.state === 'installed' && navigator.serviceWorker.controller) set({ updateReady: true })
  }
  check()
  worker.addEventListener('statechange', check)
}

export function startAppInstall() {
  set({ installed: runningInstalled() })

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault() // we show our own Install button in Settings instead
    installPrompt = event
    set({ canInstall: true })
  })
  window.addEventListener('appinstalled', () => {
    installPrompt = null
    set({ canInstall: false, installed: true })
  })

  // Only in the published app: while developing, files change all the time.
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return
  navigator.serviceWorker
    .register('./sw.js')
    .then((reg) => {
      registration = reg
      watch(reg.waiting)
      reg.addEventListener('updatefound', () => watch(reg.installing))
      // Look for a new version whenever you come back to the app.
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') reg.update().catch(() => {})
      })
    })
    .catch(() => {
      /* Offline use isn't available in this browser; the app works as before. */
    })
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloading) reloadOnce()
  })
}

function reloadOnce() {
  if (!reloading) return
  reloading = false
  window.location.reload()
}

/**
 * Switch to the new version (after you press Reload). Step 210: some phones never say that the new
 * version has taken over, so its own state is watched too, and after a few seconds the page reloads anyway.
 */
export function switchToNewVersion() {
  if (reloading) return
  const waiting = registration?.waiting
  if (!waiting) return window.location.reload()
  reloading = true
  set({ switching: true })
  waiting.addEventListener('statechange', () => waiting.state === 'activated' && reloadOnce())
  setTimeout(reloadOnce, GIVE_UP_AFTER)
  waiting.postMessage('use-new-version')
}

/** Show the browser's install pop-up. Returns true if you chose Install. */
export async function installApp() {
  if (!installPrompt) return false
  const prompt = installPrompt
  installPrompt = null
  set({ canInstall: false })
  await prompt.prompt()
  const { outcome } = await prompt.userChoice
  return outcome === 'accepted'
}
