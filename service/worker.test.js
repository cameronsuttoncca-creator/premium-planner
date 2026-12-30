// Automatic checks for the sign-in service, with a pretend Google. Run with: npm test

import { describe, expect, it } from 'vitest'
import { handle } from './worker'

const APP = 'https://planner.test'
const env = { GOOGLE_CLIENT_SECRET: 'fake-secret', ALLOWED_EMAIL: 'Test.Person@gmail.com', APP_URL: `${APP}/planner/` }
const CLIENT = '285990648395-ht62n7lcaonpmjhsh44c9k5tcfglt8iq.apps.googleusercontent.com'
const idToken = (who) => `x.${btoa(JSON.stringify({ aud: CLIENT, email: 'testperson@gmail.com', email_verified: true, ...who }))}.x`

function pretendGoogle(answer = {}, status = 200) {
  const asked = []
  const fetcher = async (url, { body }) => {
    asked.push({ url, ...Object.fromEntries(body) })
    return new Response(JSON.stringify({ access_token: 'access', expires_in: 3599, scope: 'a b', refresh_token: 'long-lasting', id_token: idToken(), ...answer }), { status })
  }
  return { asked, fetcher }
}
const post = (path, body, { headers = {}, ...options } = {}, e = env) =>
  handle(new Request(`https://service.test${path}`, { method: 'POST', headers: { origin: APP, 'content-type': 'application/json', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) }), e, options.fetcher ?? pretendGoogle().fetcher)
const read = async (res) => [res.status, await res.json()]
const code = { code: 'c', verifier: 'v' }

describe('the sign-in service', () => {
  it('swaps the code for access and a sealed pass, and the pass for more access', async () => {
    const google = pretendGoogle()
    const [status, body] = await read(await post('/sign-in', code, google))
    expect(status).toBe(200)
    expect(body).toMatchObject({ token: 'access', expiresIn: 3599, scopes: ['a', 'b'] })
    expect(JSON.stringify(body)).not.toContain('long-lasting')
    expect(google.asked[0]).toMatchObject({ grant_type: 'authorization_code', code: 'c', code_verifier: 'v', redirect_uri: `${APP}/planner/`, client_secret: 'fake-secret' })
    const [again, next] = await read(await post('/renew', { pass: body.pass }, google))
    expect([again, next]).toEqual([200, { token: 'access', expiresIn: 3599, scopes: ['a', 'b'] }])
    expect(google.asked[1]).toMatchObject({ grant_type: 'refresh_token', refresh_token: 'long-lasting' })
  })
  it('only lets the one account in', async () => {
    for (const who of [{ email: 'other@gmail.com' }, { email_verified: false }, { aud: 'another-app' }, { email: undefined }]) {
      expect(await read(await post('/sign-in', code, pretendGoogle({ id_token: idToken(who) })))).toEqual([403, { error: 'wrong-account' }])
    }
    expect((await read(await post('/sign-in', code, pretendGoogle({ id_token: undefined }))))[0]).toBe(403)
  })
  it('turns down passes that are made up, changed, from an older secret, or for an account no longer allowed', async () => {
    const { pass } = await (await post('/sign-in', code)).json()
    const changed = pass.slice(0, 30) + (pass[30] === 'A' ? 'B' : 'A') + pass.slice(31)
    for (const [p, e] of [['made-up', env], ['', env], ['é', env], [changed, env], [pass, { ...env, GOOGLE_CLIENT_SECRET: 'new' }], [pass, { ...env, ALLOWED_EMAIL: 'other@gmail.com' }]]) {
      const google = pretendGoogle()
      expect(await read(await post('/renew', { pass: p }, google, e))).toEqual([401, { error: 'signed-out' }])
      expect(google.asked).toEqual([])
    }
  })
  it('says the sign-in has ended only when Google says so', async () => {
    const { pass } = await (await post('/sign-in', code)).json()
    const renewWith = async (error, status) => read(await post('/renew', { pass }, pretendGoogle({ access_token: undefined, error }, status)))
    expect(await renewWith('invalid_grant', 400)).toEqual([401, { error: 'signed-out' }])
    expect(await renewWith('invalid_client', 401)).toEqual([500, { error: 'wrong-secret' }])
    expect(await renewWith('server_error', 503)).toEqual([502, { error: 'google-problem' }])
    expect(await read(await post('/renew', { pass }, { fetcher: () => Promise.reject(new Error('no')) }))).toEqual([502, { error: 'google-unreachable' }])
  })
  it('only answers the planner’s own page, and refuses odd requests', async () => {
    expect((await post('/renew', { pass: 'x' }, { headers: { origin: 'https://elsewhere.test' } })).status).toBe(403)
    expect((await post('/other', {})).status).toBe(404)
    expect((await post('/renew', 'not json')).status).toBe(400)
    expect((await post('/renew', 'null')).status).toBe(400)
    expect((await post('/renew', {})).status).toBe(400)
    expect((await post('/renew', { pass: 'x'.repeat(9000) })).status).toBe(413)
    const before = await handle(new Request('https://service.test/renew', { method: 'OPTIONS', headers: { origin: APP } }), env)
    expect([before.status, before.headers.get('access-control-allow-origin'), before.headers.get('access-control-allow-headers')]).toEqual([204, APP, 'content-type'])
  })
  it('says whether it is set up, without giving anything away', async () => {
    const look = async (e) => (await handle(new Request('https://service.test/'), e)).json()
    expect(await look(env)).toEqual({ service: 'Premium Planner sign-in', version: 7, ready: true, reminders: 'no-storage', jarvis: 'no-key', voice: 'no-voice', web: 'ready', models: ['haiku', 'sonnet'] })
    expect((await look({})).ready).toBe(false)
    expect((await post('/sign-in', code, {}, { APP_URL: env.APP_URL })).status).toBe(503)
  })
})
