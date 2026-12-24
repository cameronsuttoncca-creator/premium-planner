// The parts of reminders that belong to this device (Step 208): permission, the browser's notification
// address, the key its helper uses, and talking to the service.

import { serviceAddress } from './signInService'

const DEVICE_KEY = 'premium-planner:reminders' // this device's name at the service; set while reminders are on here
const DB = 'premium-planner-reminders' // also read by service-worker.js

export const canRemind = (win = window) => Boolean(win.Notification && win.PushManager && win.navigator.serviceWorker && serviceAddress(win.document))

export const readDevice = () => {
  try {
    return localStorage.getItem(DEVICE_KEY)
  } catch {
    return null
  }
}
export const keepDevice = (id) => localStorage.setItem(DEVICE_KEY, id)
export const forgetDevice = () => localStorage.removeItem(DEVICE_KEY)

/** Puts the key where the helper can find it while the app is closed (null takes it away). */
export function keepKey(key) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(DB, 1)
    open.onupgradeneeded = () => open.result.createObjectStore('kept')
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const db = open.result
      const tx = db.transaction('kept', 'readwrite')
      if (key) tx.objectStore('kept').put(key, 'key')
      else tx.objectStore('kept').delete('key')
      tx.oncomplete = () => (db.close(), resolve())
      tx.onerror = tx.onabort = () => (db.close(), reject(tx.error))
    }
  })
}

const toBytes = (s) => Uint8Array.from(atob(s.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0))
const toText = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')

async function helper() {
  const wait = new Promise((_, no) => setTimeout(() => no(new Error('The app isn’t ready for reminders yet. Close it, open it again and try once more.')), 10_000))
  return Promise.race([navigator.serviceWorker.ready, wait])
}

/** This browser's notification address for the service with this public key (asks the browser for one if needed). */
export async function phoneAddress(id, publicKey) {
  const { pushManager } = await helper()
  let sub = await pushManager.getSubscription()
  if (sub && publicKey && sub.options?.applicationServerKey && toText(sub.options.applicationServerKey) !== publicKey) {
    await sub.unsubscribe() // made for an older key: the service couldn't use it
    sub = null
  }
  sub ??= publicKey ? await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toBytes(publicKey) }) : null
  return sub && { id, endpoint: sub.endpoint, p256dh: toText(sub.getKey('p256dh')), auth: toText(sub.getKey('auth')) }
}

/** Stops notifications to this browser, whether or not the service can be told. */
export async function dropAddress() {
  const sub = await (await helper()).pushManager.getSubscription()
  await sub?.unsubscribe()
}

const MESSAGES = {
  'not-found': 'Reminders aren’t set up in Cloudflare yet. Put the new code in first (service/SETUP.md, Reminders).',
  'no-storage': 'The storage for reminders isn’t set up in Cloudflare yet (service/SETUP.md, Reminders).',
  'signed-out': 'Sign in to Google again first, under Devices & sync.',
  'phone-gone': 'This phone’s notification address has ended. Turn reminders off and on again.',
  'not-sent': 'The notification couldn’t be sent. Try again in a moment.',
}

/** Asks the service something. Throws with words to show. */
export async function askService(path, body) {
  let res
  try {
    res = await fetch(serviceAddress() + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(15_000) })
  } catch {
    throw new Error('Couldn’t reach the reminder service. Check your internet and try again.')
  }
  const answer = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(MESSAGES[answer.error] ?? 'The reminder service had a problem. Try again in a moment.')
  return answer
}
