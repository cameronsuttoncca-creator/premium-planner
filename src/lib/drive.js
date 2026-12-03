// Talking to Google: signing in (Google Identity Services) and reading/writing the
// one data file in your Drive's hidden app folder. Only the "drive.appdata" permission
// is asked for, so the app can't see any of your other Drive files.

import { SYNC_FILE_NAME } from './sync'

// The app's public sign-in ID from Google Cloud (not a secret).
export const GOOGLE_CLIENT_ID = '285990648395-ht62n7lcaonpmjhsh44c9k5tcfglt8iq.apps.googleusercontent.com'
export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.appdata'
const GSI_URL = 'https://accounts.google.com/gsi/client'
const API = 'https://www.googleapis.com/drive/v3/files'
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files'

/** Thrown when Google says the sign-in has expired (the person needs to sign in again). */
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
 * Resolves to { token, expiresAt }.
 */
export async function signIn() {
  await loadGoogleScript()
  return new Promise((resolve, reject) => {
    const client = globalThis.google.accounts.oauth2.initTokenClient({
      client_id: GOOGLE_CLIENT_ID,
      scope: DRIVE_SCOPE,
      callback: (r) => {
        if (r.error || !r.access_token) reject(new Error('Google sign-in was cancelled or failed.'))
        else resolve({ token: r.access_token, expiresAt: Date.now() + Number(r.expires_in ?? 3600) * 1000 })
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

async function call(token, url, options = {}) {
  const res = await fetch(url, { ...options, headers: { ...options.headers, Authorization: `Bearer ${token}` } })
  if (res.status === 401) throw new SignInNeeded('Sign in again to keep syncing.')
  if (!res.ok) throw new Error(`Google Drive said "${res.status} ${res.statusText}".`)
  return res
}

/** The data file's info ({ id, modifiedTime }), or null if there isn't one yet. */
export async function findFile(token) {
  const q = encodeURIComponent(`name='${SYNC_FILE_NAME}' and trashed=false`)
  const res = await call(token, `${API}?spaces=appDataFolder&q=${q}&fields=files(id,modifiedTime)&orderBy=modifiedTime desc`)
  const { files } = await res.json()
  return files?.[0] ?? null
}

/** The data file's contents (text). */
export async function readFile(token, id) {
  const res = await call(token, `${API}/${id}?alt=media`)
  return res.text()
}

/** Write the data file (creating it the first time). Returns { id, modifiedTime }. */
export async function writeFile(token, id, text) {
  let fileId = id
  if (!fileId) {
    const res = await call(token, `${API}?fields=id`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: SYNC_FILE_NAME, parents: ['appDataFolder'], mimeType: 'application/json' }),
    })
    fileId = (await res.json()).id
  }
  const res = await call(token, `${UPLOAD}/${fileId}?uploadType=media&fields=id,modifiedTime`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: text,
  })
  return res.json()
}
