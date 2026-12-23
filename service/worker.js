// The sign-in service (Step 191). Runs on Cloudflare Workers, not in the app. Set-up steps: SETUP.md.
//
// Google only gives a long-lasting sign-in to an app with a service that can keep a secret. This is
// that service, and it does two things:
//   POST /sign-in  after you sign in with Google: hands back an hour's access and a sealed "pass"
//   POST /renew    hands back another hour's access in exchange for the pass
//
// It stores and logs nothing. The pass is Google's long-lasting sign-in, locked (AES-GCM) with a key
// made from the Google secret, so the device holding it can't read it. Your planner's data never comes
// here: the app still talks to Google directly.
//
// Settings in Cloudflare (Secrets, never in this file):
//   GOOGLE_CLIENT_SECRET  from Google Cloud. Replacing it makes every pass stop working.
//   ALLOWED_EMAIL         the only Google account that may sign in

const CLIENT_ID = '285990648395-ht62n7lcaonpmjhsh44c9k5tcfglt8iq.apps.googleusercontent.com'
const APP_URL = 'https://cameronsuttoncca-creator.github.io/premium-planner/'
const GOOGLE = 'https://oauth2.googleapis.com/token'
const MAX_BODY = 8000

const text = new TextEncoder()
const toBase64 = (bytes) => btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')
const fromBase64 = (s) => Uint8Array.from(atob(s.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0))

/** A refusal the app understands. */
class Refused extends Error {
  constructor(status, code) {
    super(code)
    this.status = status
  }
}

async function sealingKey(secret) {
  const raw = await crypto.subtle.importKey('raw', text.encode(secret), 'HKDF', false, ['deriveKey'])
  return crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: text.encode('premium-planner pass v1') },
    raw,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}

async function seal(value, secret) {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const locked = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await sealingKey(secret), text.encode(JSON.stringify(value)))
  return toBase64(new Uint8Array([...iv, ...new Uint8Array(locked)]))
}

async function unseal(pass, secret) {
  try {
    const bytes = fromBase64(pass)
    const open = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.slice(0, 12) }, await sealingKey(secret), bytes.slice(12))
    return JSON.parse(new TextDecoder().decode(open))
  } catch {
    throw new Refused(401, 'signed-out') // made up, damaged, or locked with an older secret
  }
}

/** Google ignores dots in Gmail addresses, so they don't count here either. */
function sameAccount(email) {
  const [name, domain = ''] = String(email ?? '').trim().toLowerCase().split('@')
  return `${domain === 'gmail.com' ? name.replaceAll('.', '') : name}@${domain}`
}
const allowed = (email, env) => Boolean(email) && sameAccount(email) === sameAccount(env.ALLOWED_EMAIL)

async function askGoogle(fields, env, fetcher) {
  let res
  try {
    res = await fetcher(GOOGLE, {
      method: 'POST',
      body: new URLSearchParams({ client_id: CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET, ...fields }),
    })
  } catch {
    throw new Refused(502, 'google-unreachable')
  }
  const answer = await res.json().catch(() => ({}))
  if (res.ok && answer.access_token) return answer
  // Only this answer means the sign-in itself has ended. Anything else is worth trying again later.
  if (answer.error === 'invalid_grant') throw new Refused(401, 'signed-out')
  if (answer.error === 'invalid_client') throw new Refused(500, 'wrong-secret')
  if (answer.error === 'redirect_uri_mismatch') throw new Refused(500, 'wrong-address')
  throw new Refused(502, 'google-problem')
}

const access = (answer) => ({ token: answer.access_token, expiresIn: Number(answer.expires_in) || 3600, scopes: String(answer.scope ?? '').split(' ').filter(Boolean) })

async function signIn({ code, verifier }, env, fetcher) {
  if (typeof code !== 'string' || typeof verifier !== 'string') throw new Refused(400, 'bad-request')
  const answer = await askGoogle({ grant_type: 'authorization_code', code, code_verifier: verifier, redirect_uri: env.APP_URL ?? APP_URL }, env, fetcher)
  // Who signed in. This comes straight from Google over a secure connection, so it can be trusted as it is.
  let who = {}
  try {
    who = JSON.parse(new TextDecoder().decode(fromBase64(answer.id_token.split('.')[1])))
  } catch {
    /* not said: refused below */
  }
  if (who.aud !== CLIENT_ID || who.email_verified !== true || !allowed(who.email, env)) throw new Refused(403, 'wrong-account')
  const pass = answer.refresh_token ? await seal({ refresh: answer.refresh_token, email: who.email }, env.GOOGLE_CLIENT_SECRET) : null
  return { ...access(answer), pass }
}

async function renew({ pass }, env, fetcher) {
  if (typeof pass !== 'string') throw new Refused(400, 'bad-request')
  const { refresh, email } = await unseal(pass, env.GOOGLE_CLIENT_SECRET)
  if (!allowed(email, env)) throw new Refused(401, 'signed-out')
  return access(await askGoogle({ grant_type: 'refresh_token', refresh_token: refresh }, env, fetcher))
}

export async function handle(request, env, fetcher = fetch) {
  const appOrigin = new URL(env.APP_URL ?? APP_URL).origin
  const headers = {
    'access-control-allow-origin': appOrigin,
    'access-control-allow-headers': 'content-type',
    'access-control-allow-methods': 'GET, POST',
    'access-control-max-age': '86400',
    vary: 'Origin',
    'cache-control': 'no-store',
    'content-type': 'application/json',
    'x-content-type-options': 'nosniff',
  }
  const reply = (status, body) => new Response(body === null ? null : JSON.stringify(body), { status, headers })
  try {
    const { pathname } = new URL(request.url)
    const ready = Boolean(env.GOOGLE_CLIENT_SECRET && env.ALLOWED_EMAIL)
    // Open this address in a browser to see whether the set-up is finished.
    if (request.method === 'GET' && pathname === '/') return reply(200, { service: 'Premium Planner sign-in', ready })
    // Everything else only answers the planner's own page.
    if (request.headers.get('origin') !== appOrigin) throw new Refused(403, 'not-the-planner')
    if (request.method === 'OPTIONS') return reply(204, null)
    const action = { '/sign-in': signIn, '/renew': renew }[pathname]
    if (request.method !== 'POST' || !action) throw new Refused(404, 'not-found')
    if (!ready) throw new Refused(503, 'not-set-up')
    if (Number(request.headers.get('content-length')) > MAX_BODY) throw new Refused(413, 'too-big')
    const body = await request.text()
    if (body.length > MAX_BODY) throw new Refused(413, 'too-big')
    let asked
    try {
      asked = JSON.parse(body)
    } catch {
      asked = null
    }
    if (!asked || typeof asked !== 'object') throw new Refused(400, 'bad-request')
    return reply(200, await action(asked, env, fetcher))
  } catch (e) {
    return e instanceof Refused ? reply(e.status, { error: e.message }) : reply(500, { error: 'problem' })
  }
}

export default { fetch: (request, env) => handle(request, env) }
