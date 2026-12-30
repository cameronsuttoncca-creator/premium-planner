// The planner's own small service. Runs on Cloudflare Workers, not in the app. Set-up steps: SETUP.md.
// What gets pasted there is paste-into-cloudflare.js: this file with the connector for Claude added to it.
//
// 1. Staying signed in (Step 191). Google only gives a long-lasting sign-in to an app with a service
//    that can keep a secret.
//      POST /sign-in  after you sign in with Google: hands back an hour's access and a sealed "pass"
//      POST /renew    hands back another hour's access in exchange for the pass
//    Nothing about this is stored or logged. The pass is Google's long-lasting sign-in, locked (AES-GCM)
//    with a key made from the Google secret, so the device holding it can't read it.
//
// 2. Reminders while the app is closed (Step 208). All of these need the pass too.
//      POST /reminders/key   the public key a phone needs before it can get notifications
//      POST /reminders       the list of what to send and when, and (from a phone) where to send it
//      POST /reminders/test  sends one notification now
//      POST /reminders/off   forgets one phone, or all of them and the list
//    Each of these first asks Google whether the pass still counts (Step 220), so a lost phone whose access
//    you removed can't put itself back on the list.
//    A timer runs every minute and sends what's due. It stores times, each phone's notification address,
//    and the wording locked with a key only your devices have, so it can't read what a reminder says.
//
// 3. JARVIS talking freely, and its Draco voice (Step 274): POST /jarvis/ask and /jarvis/speak, in jarvis.js.
//
// Settings in Cloudflare (Secrets, never in this file):
//   GOOGLE_CLIENT_SECRET  from Google Cloud. Replacing it makes every pass stop working.
//   ALLOWED_EMAIL         the only Google account that may sign in
// For reminders: a KV namespace bound as REMINDERS, and a Cron Trigger of "* * * * *".
// For JARVIS: see jarvis.js.

import { ask, jarvisStatus, speak } from './jarvis.js'

const CLIENT_ID = '285990648395-ht62n7lcaonpmjhsh44c9k5tcfglt8iq.apps.googleusercontent.com'
const APP_URL = 'https://cameronsuttoncca-creator.github.io/premium-planner/'
const GOOGLE = 'https://oauth2.googleapis.com/token'
const VERSION = 6 // shown on the status page, to see which code is in place
const MAX_BODY = 8000
const MAX_LIST_BODY = 400_000 // the list of reminders
const MAX_QUESTION = 1_000_000 // what JARVIS asks Claude, with what it looked up, web pages included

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

// ---------- Reminders (Step 208) ----------

const MAX_ITEMS = 300
const MAX_DEVICES = 10
const CATCH_UP_MS = 60 * 60_000 // a run that was missed is made up for, but nothing older than this is sent
const PULSE_MS = 12 * 60 * 60_000 // how often the timer notes it is alive when there's nothing to send
// The only places a notification is ever sent: the browser makers' own services.
const PUSH_HOSTS = /^(fcm\.googleapis\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)*notify\.windows\.com)$/

const joined = (...parts) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let at = 0
  for (const p of parts) {
    out.set(p, at)
    at += p.length
  }
  return out
}
const EC = { name: 'ECDH', namedCurve: 'P-256' }
const SIGN = { name: 'ECDSA', namedCurve: 'P-256' }

async function hkdf(secret, salt, info, length) {
  const key = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits'])
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, length * 8))
}

/** Locks a notification for one phone, the way browsers expect it (RFC 8291). `fixed` is for the tests. */
export async function sealForPhone(message, { p256dh, auth }, fixed = {}) {
  const theirs = fromBase64(p256dh)
  const salt = fixed.salt ?? crypto.getRandomValues(new Uint8Array(16))
  const pair = fixed.pair ?? (await crypto.subtle.generateKey(EC, true, ['deriveBits']))
  const ours = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey))
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: await crypto.subtle.importKey('raw', theirs, EC, false, []) }, pair.privateKey, 256))
  const secret = await hkdf(shared, fromBase64(auth), joined(text.encode('WebPush: info\0'), theirs, ours), 32)
  const key = await crypto.subtle.importKey('raw', await hkdf(secret, salt, text.encode('Content-Encoding: aes128gcm\0'), 16), 'AES-GCM', false, ['encrypt'])
  const iv = await hkdf(secret, salt, text.encode('Content-Encoding: nonce\0'), 12)
  const locked = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, joined(text.encode(message), [2])))
  return joined(salt, [0, 0, 16, 0], [ours.length], ours, locked)
}

/** This service's own key pair, made the first time it's needed. Phones only accept notifications signed with it. */
async function ownKeys(kv, make = false) {
  const saved = await kv.get('keys', 'json')
  if (saved || !make) return saved
  const pair = await crypto.subtle.generateKey(SIGN, true, ['sign', 'verify'])
  const keys = { public: toBase64(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey))), private: await crypto.subtle.exportKey('jwk', pair.privateKey) }
  await kv.put('keys', JSON.stringify(keys))
  return keys
}

async function signature(endpoint, keys, env, now) {
  const part = (value) => toBase64(text.encode(JSON.stringify(value)))
  const said = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: env.APP_URL ?? APP_URL })}`
  const key = await crypto.subtle.importKey('jwk', keys.private, SIGN, false, ['sign'])
  const signed = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, text.encode(said))
  return `vapid t=${said}.${toBase64(new Uint8Array(signed))}, k=${keys.public}`
}

/** Sends one notification. 'sent', 'gone' (this phone no longer takes them) or 'failed'. */
async function send(phone, item, keys, env, fetcher, now) {
  try {
    const request = {
      method: 'POST',
      headers: {
        authorization: await signature(phone.endpoint, keys, env, now),
        'content-encoding': 'aes128gcm',
        'content-type': 'application/octet-stream',
        ttl: String(item.keep),
        urgency: 'high', // otherwise a resting phone may hold it back for hours
      },
      body: await sealForPhone(item.text, phone),
    }
    for (let go = 0; go < 2; go++) {
      const res = await fetcher(phone.endpoint, request).catch(() => null)
      if (res?.ok) return 'sent'
      if (res && [404, 410].includes(res.status)) return 'gone'
      if (res && res.status < 500 && res.status !== 429) return 'failed'
    }
  } catch {
    // a damaged address or key
  }
  return 'failed'
}

// Google is asked again whether a pass still counts after this long. JARVIS asks several times in one conversation,
// and shouldn't wait for Google each time.
const REMEMBER_MS = 5 * 60_000
const known = new Map() // passes that counted, and until when that's believed. Only in memory.

async function letIn(pass, env, fetcher) {
  if (known.get(pass) > Date.now()) return
  await renew({ pass }, env, fetcher)
  if (known.size > 20) known.clear()
  known.set(pass, Date.now() + REMEMBER_MS)
}
const forJarvis = (action) => (asked, env, fetcher) => action(asked, env, fetcher, { Refused, letIn: (pass) => letIn(pass, env, fetcher) })

async function owner(pass, env, fetcher) {
  if (!env.REMINDERS) throw new Refused(503, 'no-storage')
  await renew({ pass }, env, fetcher) // refused once you've removed the planner's access at Google
  return env.REMINDERS
}

const phonesIn = async (kv) => (await kv.get('phones', 'json')) ?? {}
const isId = (id) => typeof id === 'string' && /^[\w-]{8,64}$/.test(id)

function readPhone(phone) {
  if (!isId(phone?.id)) throw new Refused(400, 'bad-request')
  let host = ''
  try {
    const url = new URL(phone.endpoint)
    host = url.protocol === 'https:' && !url.port ? url.hostname : ''
  } catch {
    /* refused below */
  }
  if (!PUSH_HOSTS.test(host) || phone.endpoint.length > 1000) throw new Refused(400, 'unknown-phone')
  if (![phone.p256dh, phone.auth].every((k) => typeof k === 'string' && /^[\w-]{16,120}$/.test(k))) throw new Refused(400, 'bad-request')
  return { endpoint: phone.endpoint, p256dh: phone.p256dh, auth: phone.auth }
}

async function remindersKey({ pass }, env, fetcher) {
  return { key: (await ownKeys(await owner(pass, env, fetcher), true)).public }
}

async function saveReminders({ pass, items, phone }, env, fetcher) {
  const kv = await owner(pass, env, fetcher)
  if (!Array.isArray(items) || items.length > MAX_ITEMS) throw new Refused(400, 'bad-request')
  const list = items.map((i) => {
    const fine = Number.isSafeInteger(i?.at) && Number.isSafeInteger(i.keep) && i.keep >= 0 && i.keep <= 86400 && typeof i.text === 'string' && /^[\w-]{1,3500}$/.test(i.text)
    if (!fine) throw new Refused(400, 'bad-request')
    return { at: i.at, keep: i.keep, text: i.text }
  })
  const phones = await phonesIn(kv)
  if (phone) {
    const mine = readPhone(phone)
    if (JSON.stringify(phones[phone.id]) !== JSON.stringify(mine)) {
      // The same browser under a new name (its settings were cleared) must not get everything twice.
      for (const [id, p] of Object.entries(phones)) if (p.endpoint === mine.endpoint) delete phones[id]
      phones[phone.id] = mine
      if (Object.keys(phones).length > MAX_DEVICES) throw new Refused(400, 'too-many')
      await kv.put('phones', JSON.stringify(phones))
    }
  }
  const count = Object.keys(phones).length
  if (count) await kv.put('list', JSON.stringify(list)) // with nowhere to send them, nothing is kept
  return { phones: count, key: (await ownKeys(kv))?.public ?? null }
}

async function testReminder({ pass, phone, text: said }, env, fetcher) {
  const kv = await owner(pass, env, fetcher)
  if (typeof said !== 'string' || !/^[\w-]{1,3500}$/.test(said)) throw new Refused(400, 'bad-request')
  const result = await send(readPhone(phone), { text: said, keep: 600 }, await ownKeys(kv, true), env, fetcher, Date.now())
  if (result !== 'sent') throw new Refused(502, result === 'gone' ? 'phone-gone' : 'not-sent')
  return { sent: true, timer: await timerRuns(kv) }
}

async function remindersOff({ pass, id, all }, env, fetcher) {
  const kv = await owner(pass, env, fetcher)
  const phones = await phonesIn(kv)
  if (!all) {
    if (!isId(id)) throw new Refused(400, 'bad-request')
    delete phones[id]
  }
  const left = all ? 0 : Object.keys(phones).length
  if (left) await kv.put('phones', JSON.stringify(phones))
  else await Promise.all([kv.delete('phones'), kv.delete('list')])
  return { phones: left }
}

const timerRuns = async (kv, now = Date.now()) => now - (Number(await kv.get('last')) || 0) < 2 * PULSE_MS

/** The timer: sends everything that came due since the last send. */
export async function runTimer(env, now = Date.now(), fetcher = fetch) {
  const kv = env.REMINDERS
  if (!kv) return
  const last = Number(await kv.get('last')) || 0
  const list = (await kv.get('list', 'json')) ?? []
  const due = list.filter((i) => i.at <= now && i.at > Math.max(last, now - CATCH_UP_MS))
  // Noted before sending: a run that breaks off halfway must not send everything again a minute later.
  if (due.length || now - last > PULSE_MS) await kv.put('last', String(now))
  if (!due.length) return
  const [phones, keys] = await Promise.all([phonesIn(kv), ownKeys(kv)])
  if (!keys) return
  const gone = new Set()
  await Promise.all(Object.entries(phones).flatMap(([id, phone]) => due.map(async (item) => (await send(phone, item, keys, env, fetcher, now)) === 'gone' && gone.add(id))))
  if (!gone.size) return
  const left = Object.fromEntries(Object.entries(await phonesIn(kv)).filter(([id]) => !gone.has(id)))
  if (Object.keys(left).length) await kv.put('phones', JSON.stringify(left))
  else await Promise.all([kv.delete('phones'), kv.delete('list')])
}

/** For the status page: 'ready', 'no-storage' or 'no-timer'. */
async function remindersStatus(env) {
  if (!env.REMINDERS) return 'no-storage'
  return (await timerRuns(env.REMINDERS)) ? 'ready' : 'no-timer'
}

const ACTIONS = { '/sign-in': signIn, '/renew': renew, '/reminders/key': remindersKey, '/reminders': saveReminders, '/reminders/test': testReminder, '/reminders/off': remindersOff, '/jarvis/ask': forJarvis(ask), '/jarvis/speak': forJarvis(speak) }
const MOST = { '/reminders': MAX_LIST_BODY, '/jarvis/ask': MAX_QUESTION }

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
    if (request.method === 'GET' && pathname === '/') return reply(200, { service: 'Premium Planner sign-in', version: VERSION, ready, reminders: await remindersStatus(env), ...jarvisStatus(env) })
    // Everything else only answers the planner's own page.
    if (request.headers.get('origin') !== appOrigin) throw new Refused(403, 'not-the-planner')
    if (request.method === 'OPTIONS') return reply(204, null)
    const action = Object.hasOwn(ACTIONS, pathname) ? ACTIONS[pathname] : null
    if (request.method !== 'POST' || !action) throw new Refused(404, 'not-found')
    if (!ready) throw new Refused(503, 'not-set-up')
    const most = MOST[pathname] ?? MAX_BODY
    if (Number(request.headers.get('content-length')) > most) throw new Refused(413, 'too-big')
    const body = await request.text()
    if (body.length > most) throw new Refused(413, 'too-big')
    let asked
    try {
      asked = JSON.parse(body)
    } catch {
      asked = null
    }
    if (!asked || typeof asked !== 'object') throw new Refused(400, 'bad-request')
    const answer = await action(asked, env, fetcher)
    if (answer instanceof Response) return new Response(answer.body, { headers: { ...headers, 'content-type': answer.headers.get('content-type') } })
    if (answer instanceof ReadableStream) return new Response(answer, { headers: { ...headers, 'content-type': 'audio/mpeg' } })
    return reply(200, answer)
  } catch (e) {
    return e instanceof Refused ? reply(e.status, { error: e.message }) : reply(500, { error: 'problem' })
  }
}

export default {
  fetch: (request, env) => handle(request, env),
  scheduled: (event, env, ctx) => ctx.waitUntil(runTimer(env, event.scheduledTime)),
}
