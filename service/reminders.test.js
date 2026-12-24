// Automatic checks for reminders in the service (Step 208), with pretend storage and phones.

import { Buffer } from 'node:buffer'
import { beforeEach, describe, expect, it } from 'vitest'
import { handle, runTimer, sealForPhone } from './worker'

const APP = 'https://planner.test'
const CLIENT = '285990648395-ht62n7lcaonpmjhsh44c9k5tcfglt8iq.apps.googleusercontent.com'
const bytes = (s) => new Uint8Array(Buffer.from(s, 'base64url'))
const b64 = (b) => Buffer.from(b).toString('base64url')
const NOW = Date.UTC(2026, 11, 24, 15, 0)
const min = 60_000

function pretendStorage() {
  const kept = new Map()
  return {
    kept,
    writes: 0,
    async get(k, type) {
      const v = kept.get(k) ?? null
      return type === 'json' && v ? JSON.parse(v) : v
    },
    async put(k, v) {
      this.writes++
      kept.set(k, v)
    },
    async delete(k) {
      kept.delete(k)
    },
  }
}

async function pretendPhone(id, endpoint = `https://fcm.googleapis.com/fcm/send/${id}`) {
  const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])
  const mine = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey))
  const auth = crypto.getRandomValues(new Uint8Array(16))
  const hk = async (secret, salt, info, n) =>
    new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info: Buffer.from(info) }, await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits']), n * 8))
  return {
    info: { id, endpoint, p256dh: b64(mine), auth: b64(auth) },
    // What the browser does when a notification arrives.
    async open(body) {
      const [salt, len] = [body.slice(0, 16), body[20]]
      const [theirs, locked] = [body.slice(21, 21 + len), body.slice(21 + len)]
      const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: await crypto.subtle.importKey('raw', theirs, { name: 'ECDH', namedCurve: 'P-256' }, false, []) }, pair.privateKey, 256))
      const ikm = await hk(shared, auth, Buffer.concat([Buffer.from('WebPush: info\0'), mine, theirs]), 32)
      const key = await crypto.subtle.importKey('raw', await hk(ikm, salt, 'Content-Encoding: aes128gcm\0', 16), 'AES-GCM', false, ['decrypt'])
      const out = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: await hk(ikm, salt, 'Content-Encoding: nonce\0', 12) }, key, locked))
      return new TextDecoder().decode(out.slice(0, -1))
    },
  }
}

let env, pass, sent, answers, removed
const push = async (url, { headers, body }) => {
  if (url === 'https://oauth2.googleapis.com/token') return removed ? new Response('{"error":"invalid_grant"}', { status: 400 }) : new Response('{"access_token":"a"}')
  sent.push({ url, headers, body })
  return new Response(null, { status: answers[url]?.shift() ?? 201 })
}
const call = async (path, body) => {
  const res = await handle(new Request(`https://service.test${path}`, { method: 'POST', headers: { origin: APP }, body: JSON.stringify(body) }), env, push)
  return [res.status, await res.json()]
}
const item = (at, text = 'locked') => ({ at, keep: 1800, text })

beforeEach(async () => {
  sent = []
  answers = {}
  removed = false
  env = { GOOGLE_CLIENT_SECRET: 'fake-secret', ALLOWED_EMAIL: 'test@gmail.com', APP_URL: `${APP}/planner/`, REMINDERS: pretendStorage() }
  const id = `x.${btoa(JSON.stringify({ aud: CLIENT, email: 'test@gmail.com', email_verified: true }))}.x`
  const google = async () => new Response(JSON.stringify({ access_token: 'a', expires_in: 3600, refresh_token: 'r', id_token: id }))
  const res = await handle(new Request('https://service.test/sign-in', { method: 'POST', headers: { origin: APP }, body: JSON.stringify({ code: 'c', verifier: 'v' }) }), env, google)
  pass = (await res.json()).pass
})

describe('locking a notification', () => {
  it('matches the worked example in the standard (RFC 8291)', async () => {
    const pub = bytes('BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8')
    const jwk = { kty: 'EC', crv: 'P-256', x: b64(pub.slice(1, 33)), y: b64(pub.slice(33)), d: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw', ext: true }
    const curve = { name: 'ECDH', namedCurve: 'P-256' }
    const pair = { privateKey: await crypto.subtle.importKey('jwk', jwk, curve, false, ['deriveBits']), publicKey: await crypto.subtle.importKey('raw', pub, curve, true, []) }
    const phone = { p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' }
    expect(b64(await sealForPhone('When I grow up, I want to be a watermelon', phone, { pair, salt: bytes('DGv6ra1nlYgDCS1FRnbzlw') }))).toBe(
      'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN',
    )
  })
})

describe('reminders in the service', () => {
  it('sends what is due, once, signed and readable by that phone only', async () => {
    const phone = await pretendPhone('phone-one')
    const [, { key }] = await call('/reminders/key', { pass })
    expect((await call('/reminders/key', { pass }))[1].key).toBe(key)
    expect(await call('/reminders', { pass, phone: phone.info, items: [item(NOW, 'first'), item(NOW + 5 * min, 'second')] })).toEqual([200, { phones: 1, key }])
    await runTimer(env, NOW - min, push)
    expect(sent).toHaveLength(0)
    await runTimer(env, NOW, push)
    await runTimer(env, NOW + min, push)
    expect(sent).toHaveLength(1)
    expect(await phone.open(sent[0].body)).toBe('first')
    expect(sent[0].headers).toMatchObject({ ttl: '1800', urgency: 'high', 'content-encoding': 'aes128gcm' })
    const [, token, k] = sent[0].headers.authorization.match(/^vapid t=(.+), k=(.+)$/)
    expect(k).toBe(key)
    const [head, claims, sig] = token.split('.')
    const verify = await crypto.subtle.importKey('raw', bytes(key), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify'])
    expect(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, verify, bytes(sig), Buffer.from(`${head}.${claims}`))).toBe(true)
    expect(JSON.parse(Buffer.from(claims, 'base64url'))).toEqual({ aud: 'https://fcm.googleapis.com', exp: NOW / 1000 + 43200, sub: `${APP}/planner/` })
    await runTimer(env, NOW + 7 * min, push) // two runs were missed
    expect(sent).toHaveLength(2)
  })

  it('never sends anything over an hour late, and rarely writes when nothing is due', async () => {
    const phone = await pretendPhone('phone-one')
    await call('/reminders/key', { pass })
    await call('/reminders', { pass, phone: phone.info, items: [item(NOW)] })
    await runTimer(env, NOW + 61 * min, push)
    expect(sent).toHaveLength(0)
    const before = env.REMINDERS.writes
    for (let i = 62; i < 200; i++) await runTimer(env, NOW + i * min, push)
    expect(env.REMINDERS.writes).toBe(before)
  })

  it('a list from another device replaces the old one; without a phone nothing is kept', async () => {
    expect((await call('/reminders', { pass, items: [item(NOW)] }))[1].phones).toBe(0)
    expect(env.REMINDERS.kept.has('list')).toBe(false)
    const phone = await pretendPhone('phone-one')
    await call('/reminders/key', { pass })
    await call('/reminders', { pass, phone: phone.info, items: [item(NOW, 'done-already')] })
    expect((await call('/reminders', { pass, items: [] }))[1].phones).toBe(1)
    await runTimer(env, NOW, push)
    expect(sent).toHaveLength(0)
  })

  it('tries again once, and forgets a phone that no longer takes notifications', async () => {
    const [a, b] = [await pretendPhone('phone-one'), await pretendPhone('phone-two')]
    await call('/reminders/key', { pass })
    for (const p of [a, b]) await call('/reminders', { pass, phone: p.info, items: [item(NOW)] })
    answers = { [a.info.endpoint]: [410], [b.info.endpoint]: [500, 201] }
    await runTimer(env, NOW, push)
    expect(sent).toHaveLength(3)
    expect(Object.keys(JSON.parse(env.REMINDERS.kept.get('phones')))).toEqual(['phone-two'])
    // The same browser under a new name takes the old one's place.
    await call('/reminders', { pass, phone: { ...b.info, id: 'phone-three' }, items: [item(NOW)] })
    expect(Object.keys(JSON.parse(env.REMINDERS.kept.get('phones')))).toEqual(['phone-three'])
  })

  it('off forgets that phone; the last one, or all, takes the list with it', async () => {
    const [a, b] = [await pretendPhone('phone-one'), await pretendPhone('phone-two')]
    for (const p of [a, b]) await call('/reminders', { pass, phone: p.info, items: [item(NOW)] })
    expect(await call('/reminders/off', { pass, id: 'phone-one' })).toEqual([200, { phones: 1 }])
    expect(env.REMINDERS.kept.has('list')).toBe(true)
    expect(await call('/reminders/off', { pass, all: true })).toEqual([200, { phones: 0 }])
    expect(env.REMINDERS.kept.has('list') || env.REMINDERS.kept.has('phones')).toBe(false)
  })

  it('a test goes out at once and says whether the timer runs', async () => {
    const phone = await pretendPhone('phone-one')
    expect(await call('/reminders/test', { pass, phone: phone.info, text: 'hello' })).toEqual([200, { sent: true, timer: false }])
    expect(await phone.open(sent[0].body)).toBe('hello')
    await runTimer(env, Date.now(), push)
    expect((await call('/reminders/test', { pass, phone: phone.info, text: 'hello' }))[1].timer).toBe(true)
    answers[phone.info.endpoint] = [403]
    expect(await call('/reminders/test', { pass, phone: phone.info, text: 'hello' })).toEqual([502, { error: 'not-sent' }])
  })

  it('needs the pass, the storage, and a real notification address', async () => {
    const phone = await pretendPhone('phone-one')
    for (const path of ['/reminders/key', '/reminders', '/reminders/test', '/reminders/off']) {
      expect((await call(path, { pass: 'made-up', phone: phone.info, items: [], all: true }))[0]).toBe(401)
      expect((await call(path, {}))[0]).toBe(400)
    }
    for (const endpoint of ['https://example.com/x', 'http://fcm.googleapis.com/x', 'https://fcm.googleapis.com.example.com/x', 'https://fcm.googleapis.com:8443/x', 'nonsense', null]) {
      expect(await call('/reminders', { pass, phone: { ...phone.info, endpoint }, items: [] })).toEqual([400, { error: 'unknown-phone' }])
    }
    for (const items of [null, [{ at: 'soon', keep: 1, text: 'x' }], [{ at: 1, keep: 1, text: 'not locked!' }], Array(301).fill(item(NOW))]) expect((await call('/reminders', { pass, items }))[0]).toBe(400)
    delete env.REMINDERS
    expect(await call('/reminders/key', { pass })).toEqual([503, { error: 'no-storage' }])
    await runTimer(env, NOW, push) // nothing to do, no error
  })

  it('the status page says how far the set-up is', async () => {
    const status = async () => (await (await handle(new Request('https://service.test/'), env, push)).json()).reminders
    expect(await status()).toBe('no-timer')
    await runTimer(env, Date.now(), push)
    expect(await status()).toBe('ready')
    delete env.REMINDERS
    expect(await status()).toBe('no-storage')
  })
})

describe('a lost phone (Step 220)', () => {
  it('is stopped with the others, and can’t come back once its access at Google is removed', async () => {
    const lost = await pretendPhone('lost-phone-1')
    expect((await call('/reminders', { pass, items: [item(NOW)], phone: lost.info }))[0]).toBe(200)
    expect(await call('/reminders/off', { pass, all: true })).toEqual([200, { phones: 0 }])
    expect(env.REMINDERS.kept.has('phones') || env.REMINDERS.kept.has('list')).toBe(false)
    removed = true
    for (const [path, body] of [['/reminders', { items: [item(NOW)], phone: lost.info }], ['/reminders/key', {}], ['/reminders/test', { text: 'locked', phone: lost.info }], ['/reminders/off', { all: true }]]) {
      expect(await call(path, { pass, ...body })).toEqual([401, { error: 'signed-out' }])
    }
    expect(env.REMINDERS.kept.has('phones')).toBe(false)
    await runTimer(env, NOW, push)
    expect(sent).toEqual([])
  })
})
