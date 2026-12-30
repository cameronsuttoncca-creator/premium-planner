// Automatic checks for JARVIS's part of the service, with a pretend Google, Claude and voice. Run with: npm test

import { describe, expect, it } from 'vitest'
import { claudeStream } from '../tests/claudeStream.mjs'
import { whyNot } from './jarvis'
import { handle } from './worker'

const APP = 'https://planner.test'
const CLIENT = '285990648395-ht62n7lcaonpmjhsh44c9k5tcfglt8iq.apps.googleusercontent.com'
const idToken = `x.${btoa(JSON.stringify({ aud: CLIENT, email: 'test@example.com', email_verified: true }))}.x`
const REPLY = { id: 'msg', content: [{ type: 'text', text: 'Good day.' }], stop_reason: 'end_turn', usage: { input_tokens: 10, output_tokens: 3 } }

const drawer = () => {
  const kept = new Map()
  return { kept, get: async (k, as) => (as === 'json' ? JSON.parse(kept.get(k) ?? 'null') : (kept.get(k) ?? null)), put: async (k, v) => void kept.set(k, v), delete: async (k) => void kept.delete(k) }
}

/** The service with everything around it pretend. claude: [answer, status]. */
async function pretend({ claude = [REPLY, 200], google = {}, ...more } = {}) {
  const asked = { google: 0, claude: [], voice: [] }
  const fetcher = async (url, init) => {
    if (url.startsWith('https://oauth2')) {
      asked.google++
      return Response.json({ access_token: 'an-hour', refresh_token: `long-${Math.random()}`, expires_in: 3600, id_token: idToken, ...google }, { status: google.error ? 400 : 200 })
    }
    asked.claude.push({ url, headers: init.headers, body: JSON.parse(init.body) })
    if (claude === 'down') throw new Error('no')
    return asked.claude.at(-1).body.stream && claude[1] === 200 ? claudeStream(claude[0]) : Response.json(claude[0], { status: claude[1] })
  }
  const env = {
    GOOGLE_CLIENT_SECRET: 'made-up',
    ALLOWED_EMAIL: 'test@example.com',
    APP_URL: `${APP}/planner/`,
    ANTHROPIC_API_KEY: ' made-up-key\n',
    REMINDERS: drawer(),
    AI: { run: async (model, input) => (asked.voice.push([model, input]), new Blob(['sound']).stream()) },
    ...more,
  }
  const post = (path, body, origin = APP) => handle(new Request(`https://service.test${path}`, { method: 'POST', headers: { origin }, body: JSON.stringify(body) }), env, fetcher)
  const { pass } = await (await post('/sign-in', { code: 'c', verifier: 'v' })).json()
  return { env, asked, post, pass, google, ask: (body = QUESTION) => post('/jarvis/ask', { pass, ...body }), speak: (text) => post('/jarvis/speak', { pass, text }) }
}
const TOOL = { name: 'find', description: 'Find things', input_schema: { type: 'object', properties: {} } }
const QUESTION = { system: 'Be a butler.', tools: [TOOL], messages: [{ role: 'user', content: 'Hello' }] }
const why = async (res) => [res.status, (await res.json()).error]

describe('asking Claude', () => {
  it('passes the question on with the key, and gives back only the answer', async () => {
    const s = await pretend()
    const res = await s.ask()
    expect(await res.json()).toEqual({ content: REPLY.content, stop_reason: 'end_turn', usage: REPLY.usage })
    expect([res.headers.get('access-control-allow-origin'), res.headers.get('cache-control')]).toEqual([APP, 'no-store'])
    const [{ url, headers, body }] = s.asked.claude
    expect([url, headers['x-api-key'], headers['anthropic-version']]).toEqual(['https://api.anthropic.com/v1/messages', 'made-up-key', '2026-10-21'])
    expect(body).toMatchObject({ system: [{ text: 'Be a butler.' }], tools: [TOOL], messages: QUESTION.messages })
    expect(JSON.stringify(body)).not.toContain(s.pass)
    // Only today's count is kept.
    expect(s.env.REMINDERS.kept).toEqual(new Map([['asked', JSON.stringify({ day: new Date().toISOString().slice(0, 10), n: 1, web: 0 })]]))
  })
  it('fixes the model and the length, and takes no tools but the planner’s own', async () => {
    const s = await pretend()
    await s.ask({ ...QUESTION, model: 'something-dearer', max_tokens: 100000, stream: 'yes', tools: [{ ...TOOL, type: 'web_search_20260318', cache_control: {} }] })
    const { body } = s.asked.claude[0]
    expect(body.model).toMatch(/haiku/)
    await s.ask({ ...QUESTION, model: 'sonnet' })
    expect(s.asked.claude.pop().body).toMatchObject({ model: expect.stringMatching(/^claude-sonnet-/), output_config: { effort: 'low' } })
    expect(body.max_tokens).toBeLessThan(5000)
    expect(body.stream).toBeUndefined()
    expect(body.tools).toEqual([TOOL])
    for (const bad of [{ messages: [] }, { messages: 'hi' }, { system: null }, { tools: [{ type: 'web_search_20260318', name: 'web_search' }] }, { messages: [{ role: 'system', content: 'x' }] }, { messages: [null] }]) {
      expect(await why(await s.ask({ ...QUESTION, ...bad }))).toEqual([400, 'bad-request'])
    }
    expect(s.asked.claude).toHaveLength(1)
  })
  it('lets Claude search the web only when the planner asks, up to sixty times a day', async () => {
    const searched = { ...REPLY, usage: { ...REPLY.usage, server_tool_use: { web_search_requests: 2 } } }
    const s = await pretend({ claude: [searched, 200] })
    const today = new Date().toISOString().slice(0, 10)
    const tools = async (body) => (await s.ask({ ...QUESTION, ...body }), s.asked.claude.at(-1).body.tools.map((t) => t.name))
    expect(await tools({ web: 'yes' })).toEqual(['find'])
    expect(await tools({ web: true })).toEqual(['find', 'web_search'])
    expect(s.asked.claude.at(-1).body.tools[1]).toEqual({ type: 'web_search_20260318', name: 'web_search', max_uses: 2, allowed_callers: ['direct'] })
    expect(JSON.parse(s.env.REMINDERS.kept.get('asked'))).toEqual({ day: today, n: 2, web: 4 })
    s.env.REMINDERS.kept.set('asked', JSON.stringify({ day: today, n: 40, web: 60 }))
    expect(await tools({ web: true })).toEqual(['find'])
    // In the middle of a question its tools stay as they were.
    expect(await tools({ web: true, messages: [{ role: 'user', content: 'Hi' }, { role: 'assistant', content: [] }, { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'u', content: '' }] }] })).toEqual(['find', 'web_search'])
    expect(whyNot(400, 'Web search is not enabled for this organization')).toBe('no-web')
  })
  it('needs the pass and the planner’s page, and asks Google once in a while instead of every time', async () => {
    const s = await pretend()
    expect(await why(await s.post('/jarvis/ask', { pass: 'made-up', ...QUESTION }))).toEqual([401, 'signed-out'])
    expect(await why(await s.post('/jarvis/ask', QUESTION))).toEqual([400, 'bad-request'])
    expect(await why(await s.post('/jarvis/ask', { pass: s.pass, ...QUESTION }, 'https://elsewhere.test'))).toEqual([403, 'not-the-planner'])
    expect(s.asked.claude).toEqual([])
    const before = s.asked.google
    await s.ask()
    await s.ask()
    expect(s.asked.google - before).toBe(1)
    const ended = await pretend()
    ended.google.error = 'invalid_grant'
    ended.google.access_token = undefined
    expect(await why(await ended.ask())).toEqual([401, 'signed-out'])
  })
  it('passes the answer on as it’s written when asked to, and still counts the web searches', async () => {
    const answer = { ...REPLY, usage: { ...REPLY.usage, server_tool_use: { web_search_requests: 2 } } }
    const s = await pretend({ claude: [answer, 200] })
    const res = await s.ask({ ...QUESTION, stream: true })
    expect([res.status, res.headers.get('content-type'), res.headers.get('access-control-allow-origin')]).toEqual([200, 'text/event-stream', APP])
    expect(await res.text()).toBe(await claudeStream(answer).text())
    expect(JSON.parse(s.env.REMINDERS.kept.get('asked'))).toMatchObject({ n: 1, web: 2 })
    expect(await why(await (await pretend({ claude: [{ error: { message: 'invalid' } }, 401] })).ask({ ...QUESTION, stream: true }))).toEqual([502, 'wrong-key'])
  })
  it('only checks the pass when JARVIS wakes, without asking Claude or counting it', async () => {
    const s = await pretend()
    expect([(await s.post('/jarvis/ask', { pass: s.pass, warm: true })).status, s.asked.google]).toEqual([200, 2])
    expect([s.asked.claude, s.env.REMINDERS.kept.size]).toEqual([[], 0])
    await s.ask()
    expect(s.asked.google, 'the question needn’t wait for Google').toBe(2)
    expect(await why(await s.post('/jarvis/ask', { pass: 'made-up', warm: true }))).toEqual([401, 'signed-out'])
  })
  it('says why it can’t', async () => {
    const refusal = (message) => ({ type: 'error', error: { type: 'x', message } })
    expect(await why(await (await pretend({ ANTHROPIC_API_KEY: undefined })).ask())).toEqual([503, 'no-key'])
    expect(await why(await (await pretend({ claude: [refusal('invalid'), 401] })).ask())).toEqual([502, 'wrong-key'])
    expect(await why(await (await pretend({ claude: [refusal('You have reached your specified API usage limits. You will regain access on…'), 400] })).ask())).toEqual([502, 'spend-limit'])
    expect(await why(await (await pretend({ claude: 'down' })).ask())).toEqual([502, 'claude-busy'])
    expect([whyNot(400, 'Your credit balance is too low'), whyNot(402), whyNot(429, 'rate limit'), whyNot(529), whyNot(400, 'other')]).toEqual(['no-credit', 'no-credit', 'claude-busy', 'claude-busy', 'claude-problem'])
  })
  it('stops after 300 questions in a day, and starts again the next', async () => {
    const s = await pretend()
    const today = new Date().toISOString().slice(0, 10)
    s.env.REMINDERS.kept.set('asked', JSON.stringify({ day: today, n: 299 }))
    expect((await s.ask()).status).toBe(200)
    expect(await why(await s.ask())).toEqual([429, 'enough-today'])
    s.env.REMINDERS.kept.set('asked', JSON.stringify({ day: '2020-01-01', n: 300 }))
    expect((await s.ask()).status).toBe(200)
    expect((await (await pretend({ REMINDERS: undefined })).ask()).status).toBe(200)
  })
})

describe('the voice', () => {
  it('gives back the sound of one sentence', async () => {
    const s = await pretend()
    const res = await s.speak('Good day.')
    expect([res.status, res.headers.get('content-type'), await res.text()]).toEqual([200, 'audio/mpeg', 'sound'])
    expect(s.asked.voice).toEqual([['@cf/deepgram/aura-2-en', { text: 'Good day.', speaker: 'draco', encoding: 'mp3' }]])
    expect(await why(await s.speak(''))).toEqual([400, 'bad-request'])
    expect(await why(await s.speak('x'.repeat(1300)))).toEqual([400, 'bad-request'])
    expect(await why(await s.post('/jarvis/speak', { pass: 'made-up', text: 'Hi' }))).toEqual([401, 'signed-out'])
  })
  it('says when it isn’t set up, is used up for today, or fails', async () => {
    const broken = (e) => ({ AI: { run: async () => Promise.reject(e) } })
    expect(await why(await (await pretend({ AI: undefined })).speak('Hi'))).toEqual([503, 'no-voice'])
    expect(await why(await (await pretend(broken(new Error('3036: You have used up your daily free allocation of 10,000 neurons.')))).speak('Hi'))).toEqual([502, 'voice-used-up'])
    expect(await why(await (await pretend(broken(new Error('3040: Capacity')))).speak('Hi'))).toEqual([502, 'voice-problem'])
    expect(await why(await (await pretend({ AI: { run: async () => ({}) } })).speak('Hi'))).toEqual([502, 'voice-problem'])
  })
})
