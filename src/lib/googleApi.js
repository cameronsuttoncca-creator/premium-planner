// Signing in with Google (Google Identity Services) and calling Google's APIs.
// One sign-in covers both features that use Google:
//   - Sync across devices: "drive.appdata" (only the app's own hidden Drive folder)
//   - Live budget from your spreadsheet: "spreadsheets.readonly" (read-only; can't change anything)
//   - Financial Calendar: "calendar.readonly" (Step 54; read-only; can't change anything)
//   - Itineraries in Drive: "drive.file" (Step 87; only files this app creates). Asked for only
//     the first time you press Save to Drive, not at every sign-in.

// The app's public sign-in ID from Google Cloud (not a secret).
export const GOOGLE_CLIENT_ID = '285990648395-ht62n7lcaonpmjhsh44c9k5tcfglt8iq.apps.googleusercontent.com'
export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.appdata'
export const SHEETS_SCOPE = 'https://www.googleapis.com/auth/spreadsheets.readonly'
export const CALENDAR_SCOPE = 'https://www.googleapis.com/auth/calendar.readonly'
export const FILE_SCOPE = 'https://www.googleapis.com/auth/drive.file'
export const SCOPES = [DRIVE_SCOPE, SHEETS_SCOPE, CALENDAR_SCOPE]
const GSI_URL = 'https://accounts.google.com/gsi/client'
export const AUTH_KEY = 'premium-planner:google'

/** Thrown when Google says the sign-in has expired or lacks a permission (sign in again). */
export class SignInNeeded extends Error {}

let gsiPromise = null
function loadGoogleScript() {
  if (globalThis.google?.accounts?.oauth2) return Promise.resolve()
  if (!gsiPromise) {
    gsiPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script')
      s.src = GSI_URL
      s.async = true
      s.onload = () => resolve()
      s.onerror = () => {
        gsiPromise = null
        reject(new Error('Could not reach Google. Check your internet connection.'))
      }
      document.head.appendChild(s)
    })
  }
  return gsiPromise
}

/**
 * Open Google's sign-in window (must be started by a click).
 * Resolves to { token, expiresAt, scopes }.
 */
export async function signIn(extraScopes = [], scopes = SCOPES) {
  await loadGoogleScript()
  return new Promise((resolve, reject) => {
    const client = globalThis.google.accounts.oauth2.initTokenClient({
      client_id: GOOGLE_CLIENT_ID,
      scope: [...scopes, ...extraScopes].join(' '),
      include_granted_scopes: true,
      callback: (r) => {
        if (r.error || !r.access_token) return reject(new Error('Google sign-in was cancelled or failed.'))
        resolve({
          token: r.access_token,
          expiresAt: Date.now() + Number(r.expires_in ?? 3600) * 1000,
          scopes: String(r.scope ?? '').split(' ').filter(Boolean),
        })
      },
      error_callback: () => reject(new Error('Google sign-in was cancelled or failed.')),
    })
    client.requestAccessToken({ prompt: '' })
  })
}

/** Let go of the sign-in (best effort). */
export async function signOut(token) {
  try {
    await loadGoogleScript()
    globalThis.google.accounts.oauth2.revoke(token, () => {})
  } catch {
    /* already gone, or offline: nothing else to do */
  }
}

/** Call a Google API with the sign-in. 401 (expired) and 403 (missing permission) mean "sign in again". */
export async function call(token, url, options = {}) {
  const res = await fetch(url, { ...options, headers: { ...options.headers, Authorization: `Bearer ${token}` } })
  if (res.status === 401) throw new SignInNeeded('Sign in with Google again.')
  if (res.status === 403) {
    // Google's code for "this sign-in doesn't include that permission yet".
    const text = await res.text()
    if (/SCOPE_INSUFFICIENT|insufficientPermissions/.test(text)) {
      throw new SignInNeeded('Sign in with Google again to allow the new permission.')
    }
    // This Google service isn't switched on in the app's Google Cloud project yet.
    if (/accessNotConfigured|SERVICE_DISABLED|has not been used in project/.test(text)) {
      throw Object.assign(new Error('This Google service is switched off in your Google Cloud project.'), { status: 403, apiOff: true })
    }
    throw Object.assign(new Error('Google says you don’t have access to this.'), { status: 403 })
  }
  if (!res.ok) throw Object.assign(new Error(`Google said "${res.status} ${res.statusText}".`), { status: res.status })
  return res
}

// ---------- The sign-in remembered on this device (lasts about an hour) ----------

export function loadAuth(storage = globalThis.localStorage) {
  try {
    const raw = JSON.parse(storage.getItem(AUTH_KEY) ?? 'null')
    if (raw && (typeof raw.token === 'string' || typeof raw.pass === 'string')) {
      return { token: raw.token ?? null, expiresAt: Number(raw.expiresAt) || 0, scopes: Array.isArray(raw.scopes) ? raw.scopes : [], ...(typeof raw.pass === 'string' ? { pass: raw.pass } : {}) }
    }
    // Before Step 14 the sign-in was kept with the sync settings (Drive permission only).
    const old = JSON.parse(storage.getItem('premium-planner:sync') ?? 'null')
    if (old && typeof old.token === 'string') return { token: old.token, expiresAt: Number(old.tokenExpiresAt) || 0, scopes: [DRIVE_SCOPE] }
  } catch {
    /* fall through */
  }
  return { token: null, expiresAt: 0, scopes: [] }
}

export function saveAuth(auth, storage = globalThis.localStorage) {
  try {
    storage.setItem(AUTH_KEY, JSON.stringify(auth))
  } catch {
    /* not critical: you'd just be asked to sign in again */
  }
}

/** The sign-in, if it's still good (with a minute to spare) and includes `scope`. */
export const usableToken = (auth, scope, now = Date.now()) =>
  auth.token && auth.expiresAt - 60_000 > now && auth.scopes.includes(scope) ? auth.token : null
