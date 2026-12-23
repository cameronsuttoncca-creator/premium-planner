// Staying signed in to Google (Step 191), through the small sign-in service in /service.
//
// Signing in leaves the app for Google's own page and comes back with a one-time code. The service
// swaps the code for an hour's access and a sealed pass; the pass gets another hour whenever it's
// needed. With no service address (index.html), or when the service can't be reached, the app uses
// the older sign-in window, which lasts about an hour.

import { GOOGLE_CLIENT_ID } from './googleApi'

export const PENDING_KEY = 'premium-planner:google-pending'
const PENDING_MS = 15 * 60_000

/** The service's address, or '' when there is none. */
export function serviceAddress(doc = globalThis.document) {
  const said = doc?.querySelector('meta[name="sign-in-service"]')?.getAttribute('content')?.trim() ?? ''
  return said.replace(/\/+$/, '')
}

/** The service turned the pass down for good: signing in again is the only way. */
export class PassEnded extends Error {}

const MESSAGES = {
  'wrong-account': 'That isn’t the Google account this planner uses. Sign in again and pick the other one.',
  'signed-out': 'Google didn’t accept that sign-in. Try again.',
  'wrong-secret': 'The sign-in service has the wrong Google secret. Check it in Cloudflare.',
  'wrong-address': 'Google doesn’t know this planner’s address yet. Add it under Authorized redirect URIs in Google Cloud.',
}

async function post(path, body) {
  let res
  try {
    res = await fetch(serviceAddress() + path, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    })
  } catch {
    throw new Error('Couldn’t reach the sign-in service. Try again in a moment.')
  }
  const answer = await res.json().catch(() => ({}))
  if (res.ok && answer.token) {
    return { token: answer.token, expiresAt: Date.now() + answer.expiresIn * 1000, scopes: answer.scopes ?? [], ...(answer.pass ? { pass: answer.pass } : {}) }
  }
  if (res.status === 401) throw new PassEnded(MESSAGES['signed-out'])
  throw new Error(MESSAGES[answer.error] ?? 'The sign-in service had a problem. Try again in a moment.')
}

/** Another hour's access. Throws PassEnded when Google has ended the sign-in. */
export const renewAccess = (pass) => post('/renew', { pass })

/** Is the service there and set up? Quick, so the older sign-in window can still open from the same tap. */
export async function serviceReady() {
  if (!serviceAddress()) return false
  try {
    const res = await fetch(`${serviceAddress()}/`, { signal: AbortSignal.timeout(3000) })
    return (await res.json()).ready === true
  } catch {
    return false
  }
}

const base64Url = (bytes) => btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')
const randomText = () => base64Url(crypto.getRandomValues(new Uint8Array(32)))
const appAddress = (win) => new URL('./', win.location.href).href.replace(/[?#].*$/, '')

/** Go to Google's sign-in page. `after` comes back with the answer, so the app knows what it was for. */
export async function leaveForGoogle(scopes, after, win = window) {
  const state = randomText()
  const verifier = randomText()
  const challenge = base64Url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))))
  win.localStorage.setItem(PENDING_KEY, JSON.stringify({ state, verifier, after, at: Date.now() }))
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth')
  url.search = new URLSearchParams({
    client_id: GOOGLE_CLIENT_ID,
    redirect_uri: appAddress(win),
    response_type: 'code',
    scope: ['openid', 'email', ...scopes].join(' '),
    access_type: 'offline', // asks for the long-lasting sign-in…
    prompt: 'consent', // …which Google only gives every time when it asks you again
    include_granted_scopes: 'true',
    state,
    code_challenge: challenge,
    code_challenge_method: 'S256',
  })
  win.location.assign(url.href)
}

/**
 * Back from Google? Returns null, or { after, code, verifier } or { after, error }. The answer is taken
 * off the address at once, so a reload or a shared link never carries it.
 */
export function takeReturn(win = window, now = Date.now()) {
  const url = new URL(win.location.href)
  const get = (k) => url.searchParams.get(k)
  if (!get('state') || !(get('code') || get('error'))) return null
  let pending = null
  try {
    pending = JSON.parse(win.localStorage.getItem(PENDING_KEY))
  } catch {
    /* treated as not ours */
  }
  win.localStorage.removeItem(PENDING_KEY)
  const [code, state, error] = [get('code'), get('state'), get('error')]
  win.history.replaceState(win.history.state, '', appAddress(win))
  // Only a sign-in this device started, and only a recent one.
  if (!pending || pending.state !== state || now - pending.at > PENDING_MS) return { after: null, error: 'That sign-in didn’t finish. Try again.' }
  if (error || !code) return { after: pending.after, error: 'Google sign-in was cancelled.' }
  return { after: pending.after, code, verifier: pending.verifier }
}

export const finishSignIn = ({ code, verifier }) => post('/sign-in', { code, verifier })
