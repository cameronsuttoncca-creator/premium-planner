// The app lock (Step 206): opens with the phone's fingerprint or face, or a PIN you choose.
//
// - Off until you switch it on, and for this device only: it's kept in this browser, never in your data,
//   backups or sync.
// - The fingerprint check is the browser's own (WebAuthn, the thing behind passkeys). The app never sees a
//   fingerprint; it only hears "yes, it's them".
// - The PIN is kept as a salted hash, not as the digits.
// - It hides the app from someone holding the phone. It does not encrypt what's stored.

const KEY = 'premium-planner:lock'
const SEEN_KEY = 'premium-planner:lock-seen'

export const AWAY_MS = 5 * 60 * 1000 // how long you can be away before it locks again
export const PIN_RE = /^\d{4,8}$/
const FREE_TRIES = 5 // then each wrong PIN means a wait
const ROUNDS = 210_000

const toText = (buffer) => btoa(String.fromCharCode(...new Uint8Array(buffer)))
const toBytes = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0))
const random = (n) => crypto.getRandomValues(new Uint8Array(n))

// ---------- What's kept ----------

/** The lock's settings on this device, or null when it's off (or can't be read). */
export function readLock(store = localStorage) {
  try {
    const lock = JSON.parse(store.getItem(KEY))
    return lock?.hash && lock?.salt ? lock : null
  } catch {
    return null
  }
}

/** Saves the lock; throws if this browser won't keep it (then it stays off). */
function writeLock(lock, store = localStorage) {
  store.setItem(KEY, JSON.stringify(lock))
}

export function removeLock(store = localStorage) {
  store.removeItem(KEY)
}

// ---------- The PIN ----------

async function hashPin(pin, salt, rounds) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits'])
  return toText(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: toBytes(salt), iterations: rounds }, key, 256))
}

/** How long to wait after this many wrong PINs in a row: nothing for the first 5, then 30s, 1m, 2m… up to 15m. */
export function waitAfter(tries) {
  if (tries < FREE_TRIES) return 0
  return Math.min(15 * 60_000, 30_000 * 2 ** (tries - FREE_TRIES))
}

/** Milliseconds left before another PIN can be tried. */
export const waitLeft = (lock, now) => Math.max(0, (lock?.waitUntil ?? 0) - now)

/** Checks a PIN and counts wrong ones. Returns { ok, wait } where wait is in milliseconds. */
export async function checkPin(pin, { now = Date.now(), store = localStorage } = {}) {
  const lock = readLock(store)
  if (!lock) return { ok: true, wait: 0 }
  const waiting = waitLeft(lock, now)
  if (waiting) return { ok: false, wait: waiting }
  const ok = (await hashPin(pin, lock.salt, lock.rounds)) === lock.hash
  const tries = ok ? 0 : (lock.tries ?? 0) + 1
  const wait = ok ? 0 : waitAfter(tries)
  writeLock({ ...lock, tries, waitUntil: wait ? now + wait : 0 }, store)
  return { ok, wait }
}

/** Switches the lock on with this PIN, and the fingerprint made by `addFingerprint` (or null for PIN only). */
export async function saveLock(pin, credentialId, store = localStorage) {
  if (!PIN_RE.test(pin)) throw new Error('A PIN is 4 to 8 numbers.')
  const salt = toText(random(16))
  writeLock({ salt, rounds: ROUNDS, hash: await hashPin(pin, salt, ROUNDS), credentialId, tries: 0, waitUntil: 0 }, store)
}

// ---------- The fingerprint ----------

/** True when this device can check a fingerprint, a face or its screen lock for a website. */
export async function canUseFingerprint() {
  try {
    return Boolean(window.PublicKeyCredential && (await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()))
  } catch {
    return false
  }
}

/** Asks for the fingerprint once and returns the id to check it by later. Throws when it's cancelled. */
export async function addFingerprint() {
  const made = await navigator.credentials.create({
    publicKey: {
      challenge: random(32),
      rp: { name: 'Premium Planner' },
      user: { id: random(16), name: 'Premium Planner', displayName: 'Premium Planner' },
      pubKeyCredParams: [
        { type: 'public-key', alg: -7 },
        { type: 'public-key', alg: -257 },
      ],
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' },
      timeout: 60_000,
      attestation: 'none',
    },
  })
  return toText(made.rawId)
}

/** Asks for the fingerprint. True only when the device says it checked the person, not just that they tapped. */
export async function checkFingerprint(credentialId, signal) {
  try {
    const got = await navigator.credentials.get({
      signal,
      publicKey: {
        challenge: random(32),
        allowCredentials: [{ type: 'public-key', id: toBytes(credentialId), transports: ['internal'] }],
        userVerification: 'required',
        timeout: 60_000,
      },
    })
    return Boolean(new Uint8Array(got.response.authenticatorData)[32] & 0x04)
  } catch {
    return false // cancelled, timed out, or no longer on this device
  }
}

// ---------- When it locks ----------

/** Notes that you were just here, so a reload within 5 minutes doesn't ask again. Kept for this tab only. */
export function markSeen(now = Date.now(), store = sessionStorage) {
  try {
    store.setItem(SEEN_KEY, String(now))
  } catch {
    // not kept: it just asks again
  }
}

/** Should the app be locked now, given when it was last in use? (A clock set back counts as "away".) */
export function locksNow({ now = Date.now(), store = localStorage, tab = sessionStorage } = {}) {
  if (!readLock(store)) return false
  let seen = 0
  try {
    seen = Number(tab.getItem(SEEN_KEY)) || 0
  } catch {
    // treated as not seen
  }
  return now < seen || now - seen > AWAY_MS
}
