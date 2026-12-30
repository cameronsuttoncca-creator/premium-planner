// The file that gets pasted into Cloudflare: up to date, and it still does everything worker.js did.

import { afterEach, describe, expect, it, vi } from 'vitest'
import { savedFile, wholeService } from './build.mjs'

const AT = 'https://service.test'
const APP = 'https://cameronsuttoncca-creator.github.io'
const env = { GOOGLE_CLIENT_SECRET: 'made-up-secret', ALLOWED_EMAIL: 'test@example.com' }

describe('paste-into-cloudflare.js', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('is made from the code as it is now (if not: npm run service:build)', async () => {
    expect(savedFile() === (await wholeService())).toBe(true)
  }, 30_000)

  it('answers the planner as before, and Claude at its own addresses', async () => {
    const { default: worker } = await import('./paste-into-cloudflare.js')
    const ask = (path, init) => worker.fetch(new Request(AT + path, init), env)
    expect(await (await ask('/')).json()).toEqual({ service: 'Premium Planner sign-in', version: 8, ready: true, reminders: 'no-storage', jarvis: 'no-key', voice: 'no-voice', web: 'ready', models: ['haiku', 'sonnet'], claude: 'ready' })
    expect(await (await worker.fetch(new Request(`${AT}/`), {})).json()).toMatchObject({ ready: false, claude: 'not-set-up' })

    // The planner's own sign-in.
    const { GOOGLE_CLIENT_ID: aud } = await import('../src/lib/googleApi')
    const who = btoa(JSON.stringify({ aud, email: env.ALLOWED_EMAIL, email_verified: true }))
    vi.stubGlobal('fetch', async () => Response.json({ access_token: 'an-hour', refresh_token: 'long', expires_in: 3600, scope: 'openid', id_token: `x.${who}.x` }))
    const post = (path, body, origin = APP) => ask(path, { method: 'POST', headers: { origin }, body: JSON.stringify(body) })
    const { pass, token } = await (await post('/sign-in', { code: 'c', verifier: 'v' })).json()
    expect(token).toBe('an-hour')
    const renewed = await post('/renew', { pass })
    expect([renewed.status, renewed.headers.get('access-control-allow-origin')]).toEqual([200, APP])
    expect((await post('/renew', { pass }, 'https://evil.test')).status).toBe(403)
    expect((await post('/reminders/key', { pass })).status).toBe(503)
    expect(typeof worker.scheduled).toBe('function')

    // Claude's. The planner's pass is no key there.
    expect((await ask('/mcp', { method: 'POST', headers: { authorization: `Bearer ${pass}` } })).status).toBe(401)
    expect((await (await ask('/.well-known/oauth-protected-resource')).json()).resource).toBe(`${AT}/mcp`)
    expect((await ask('/.well-known/something-else')).status).toBe(404)
    // What's only for trying things out can't be switched on.
    const back = encodeURIComponent('http://localhost:9/cb')
    expect((await worker.fetch(new Request(`${AT}/authorize?client_id=claude&redirect_uri=${back}`), { ...env, ALLOW_THIS_COMPUTER: 'yes' })).status).toBe(400)
  })
})
