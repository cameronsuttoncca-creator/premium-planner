// Automatic checks for the planner connector, with a made-up planner and a pretend Google. Run with: npm test

import { beforeEach, describe, expect, it } from 'vitest'
import { normalizeData } from '../src/lib/storage'
import { mergeData } from '../src/lib/syncMerge'
import { madeUpPlanner, PRIVATE } from './madeUp'
import { applyNote, applyNotes, makeWindow } from '../src/lib/claudeNotes'
import { handle } from './server'
import { runTool, todayIn, TOOLS } from './tools'

const NOW = new Date('2027-03-03T18:00:00Z') // a Wednesday, noon in Chicago
const ZONE = 'America/Chicago'
const TODAY = '2027-03-03'

let planner, notes, now, made
const store = {
  readWindow: async () => structuredClone(makeWindow(planner, { today: todayIn(ZONE, now), zone: ZONE, now })),
  readNotes: async () => structuredClone(notes),
  addNote: async (n) => void notes.push(structuredClone(n)),
}
const call = (name, given = {}) => runTool(name, given, store, { now, newId: () => `change-${++made}` })
/** What the planner does when it's opened: makes the changes, saves, and clears the notes. */
function openPlanner() {
  const next = applyNotes(planner, notes)
  planner = { ...normalizeData(JSON.parse(JSON.stringify(next))), fromClaude: next.fromClaude }
  notes = []
}
const task = (id) => planner.tasks.find((t) => t.id === id)
const event = (id) => planner.calendar.events.find((e) => e.id === id)

beforeEach(() => {
  now = NOW
  made = 0
  notes = []
  planner = madeUpPlanner(TODAY, new Date('2027-03-01T12:00:00Z'))
  planner = { ...normalizeData(planner), fromClaude: [] }
})

describe('what Claude can do', () => {
  it('sees days, late tasks and what today is', async () => {
    const said = await call('look_at_days', { from: TODAY, to: '2027-03-07' })
    expect(said).toContain('Today is Wednesday, March 3, 2027.')
    expect(said).toMatch(/Late:\n- \[to do\] Return library books \{t-library\} was due Monday, March 1/)
    expect(said).toContain('- [to do] Read two chapters of the lighthouse book, 7:00 PM for 40m {t-read}')
    expect(said).toContain('- [calendar] Pottery class, 6:00 PM to 8:00 PM (repeats) {e-pottery}')
    expect(said).toContain('Friday, March 5, 2027:\n- nothing')
  })
  it('adds the dentist and moves the reading, without touching the planner itself', async () => {
    const before = structuredClone(planner)
    expect(await call('add_calendar_item', { title: 'Dentist', date: '2027-03-09', weekday: 'Tuesday', time: '15:00' })).toContain('Added "Dentist" to the calendar for Tuesday, March 9, 2027 at 3:00 PM.')
    expect(await call('move', { id: 't-read', date: '2027-03-10', weekday: 'Wednesday' })).toContain('to Wednesday, March 10, 2027 at 7:00 PM')
    expect(planner).toEqual(before)
    // Claude already sees both.
    expect(await call('look_at_days', { from: '2027-03-09', to: '2027-03-10' })).toMatch(/Dentist, 3:00 PM[\s\S]*Read two chapters[\s\S]*2 changes are waiting/)
    openPlanner()
    expect(event('claude-change-1')).toMatchObject({ title: 'Dentist', date: '2027-03-09', time: '15:00' })
    expect(task('t-read')).toMatchObject({ dueDate: '2027-03-10', time: '19:00', notes: `${PRIVATE} task note` })
    expect(planner.tasks).toHaveLength(before.tasks.length)
  })
  it('finishes a repeating task on your day, not the connector’s, and keeps its steps for next time', async () => {
    now = new Date('2027-03-04T03:30:00Z') // still Wednesday evening in Chicago
    await call('finish_task', { id: 't-plants' })
    openPlanner()
    expect(task('t-plants')).toMatchObject({ completed: true, closedOn: TODAY })
    expect(task(task('t-plants').nextTaskId)).toMatchObject({ dueDate: '2027-03-10', completed: false, notes: `${PRIVATE} task note`, subtasks: [{ done: false }] })
  })
  it('moves an appointment with its length', async () => {
    await call('move', { id: 'e-sam', date: '2027-03-08', weekday: 'Monday', time: '11:00' })
    openPlanner()
    expect(event('e-sam')).toMatchObject({ date: '2027-03-08', time: '11:00', endTime: '12:00' })
  })
  it('doesn’t add the same thing twice', async () => {
    const dentist = { title: 'Dentist', date: '2027-03-09', weekday: 'Tuesday', time: '15:00' }
    await call('add_calendar_item', dentist)
    expect(await call('add_calendar_item', { ...dentist, title: 'dentist ' })).toContain('already on the calendar')
    expect(notes).toHaveLength(1)
  })
})

describe('undoing', () => {
  it('undoes each kind of change, before and after the planner has made it', async () => {
    const changes = [
      ['add_task', { title: 'Buy stamps', date: '2027-03-05', weekday: 'Friday' }],
      ['add_calendar_item', { title: 'Dentist', date: '2027-03-09', weekday: 'Tuesday' }],
      ['move', { id: 't-photos', date: '2027-03-06', weekday: 'Saturday' }],
      ['move', { id: 'e-sam', date: '2027-03-08', weekday: 'Monday' }],
      ['finish_task', { id: 't-plants' }],
    ]
    const before = structuredClone(planner)
    for (const pickedUp of [false, true]) {
      for (const [name, given] of changes) {
        await call(name, given)
        const change = `change-${made}`
        if (pickedUp) {
          openPlanner()
          expect({ ...planner, fromClaude: [] }).not.toEqual(before)
        }
        await call('undo_change', { change })
        openPlanner()
        expect({ ...planner, fromClaude: [] }, `${name}, ${pickedUp}`).toEqual(before)
        expect(await call('recent_changes')).toMatch(new RegExp(`\\(undone\\) \\{${change}\\}`))
        expect(await call('undo_change', { change })).toBe('That was already undone.')
      }
    }
  })
  it('won’t undo over something you changed since', async () => {
    await call('move', { id: 't-read', date: '2027-03-10', weekday: 'Wednesday' })
    openPlanner()
    planner.tasks = planner.tasks.map((t) => (t.id === 't-read' ? { ...t, title: 'Read three chapters' } : t))
    await call('undo_change', { change: 'change-1' })
    openPlanner()
    expect(task('t-read')).toMatchObject({ title: 'Read three chapters', dueDate: '2027-03-10' })
    expect(planner.fromClaude.at(-1)).toMatchObject({ state: 'refused', why: expect.stringContaining('changed since') })
  })
})

describe('keeping the planner safe', () => {
  it('never shares anything but tasks and calendar items', async () => {
    expect(JSON.stringify(planner)).toContain(PRIVATE)
    const window = await store.readWindow()
    expect(Object.keys(window).sort()).toEqual(['calendar', 'fromClaude', 'madeAt', 'tasks', 'zone'])
    expect(JSON.stringify(window)).not.toMatch(new RegExp(`${PRIVATE}|Payday|1,234|amount`))
  })
  it('catches a wrong day of the week, past days and dates that don’t exist', async () => {
    const add = (date, weekday) => call('add_task', { title: 'X', date, weekday })
    await expect(add('2027-03-09', 'Wednesday')).rejects.toThrow('2027-03-09 is a Tuesday, not a Wednesday')
    await expect(add('2027-03-02', 'Tuesday')).rejects.toThrow('already passed')
    await expect(add('2027-02-30', 'Tuesday')).rejects.toThrow('isn\'t a real date')
    await expect(add('2029-03-06', 'Tuesday')).rejects.toThrow('more than a year')
    expect(notes).toEqual([])
  })
  it('refuses anything that isn’t exactly what a tool takes', async () => {
    for (const [name, given] of [
      ['add_task', { title: 'X' }],
      ['add_task', { title: '   ', date: '2027-03-09', weekday: 'Tuesday' }],
      ['add_task', { title: 'X'.repeat(201), date: '2027-03-09', weekday: 'Tuesday' }],
      ['add_task', { title: { a: 1 }, date: '2027-03-09', weekday: 'Tuesday' }],
      ['add_task', { title: 'X', date: '2027-03-09', weekday: 'Tuesday', completed: 'yes' }],
      ['add_calendar_item', { title: 'X', date: '2027-03-09', weekday: 'Tuesday', end_time: '10:00' }],
      ['move', { id: 'nothing', date: '2027-03-09', weekday: 'Tuesday' }],
      ['move', { id: 'e-pottery', date: '2027-03-09', weekday: 'Tuesday' }],
      ['finish_task', { id: 'e-sam' }],
      ['look_at_days', { from: '2027-03-01', to: '2027-05-01' }],
      ['undo_change', { change: 'nothing' }],
    ]) await expect(call(name, given), JSON.stringify(given)).rejects.toThrow()
    expect(notes).toEqual([])
  })
  it('stops when too many changes are waiting', async () => {
    for (let i = 0; i < 40; i++) await call('add_task', { title: `Task ${i}`, date: '2027-03-09', weekday: 'Tuesday' })
    await expect(call('add_task', { title: 'One more', date: '2027-03-09', weekday: 'Tuesday' })).rejects.toThrow('Too many')
  })
  it('makes a note once, on one device or two', async () => {
    await call('add_task', { title: 'Buy stamps', date: '2027-03-05', weekday: 'Friday' })
    await call('finish_task', { id: 't-plants' })
    const once = applyNotes(planner, notes)
    expect(applyNotes(once, notes)).toEqual(once)
    // Two devices opened together, each making the changes before hearing from the other.
    const { data } = mergeData(planner, applyNotes(planner, notes), applyNotes(planner, notes))
    expect(data.tasks.filter((t) => t.title === 'Buy stamps')).toHaveLength(1)
    expect(data.tasks.filter((t) => t.title === 'Water the plants')).toHaveLength(2)
  })
  it('keeps what you did on another device in the meantime', async () => {
    await call('move', { id: 't-read', date: '2027-03-10', weekday: 'Wednesday' })
    await call('finish_task', { id: 't-library' })
    planner.tasks = planner.tasks.filter((t) => t.id !== 't-library').map((t) => (t.id === 't-read' ? { ...t, title: 'Read three chapters' } : t))
    openPlanner()
    expect(task('t-read')).toMatchObject({ title: 'Read three chapters', dueDate: '2027-03-10' })
    expect(await call('recent_changes')).toContain('Finished "Return library books" (not made: it is no longer in the planner)')
  })
  it('ignores a kind of change it doesn’t know', () => {
    const next = applyNote(planner, { id: 'x', at: NOW.toISOString(), do: 'constructor', what: 'Something else' })
    expect(next.tasks).toBe(planner.tasks)
    expect(next.fromClaude[0].state).toBe('refused')
  })
  it('has no tool that deletes, and says which ones only look', () => {
    expect(Object.keys(TOOLS)).toEqual(['look_at_days', 'find', 'add_task', 'add_calendar_item', 'move', 'finish_task', 'recent_changes', 'undo_change'])
    expect(Object.entries(TOOLS).filter(([, t]) => t.annotations.readOnlyHint).map(([n]) => n)).toEqual(['look_at_days', 'find', 'recent_changes'])
  })
})

// ---------- The door ----------

const AT = 'https://connector.test'
const CALLBACK = 'https://claude.ai/api/mcp/auth_callback'
const env = { GOOGLE_CLIENT_ID: 'made-up-client', GOOGLE_CLIENT_SECRET: 'made-up-google-secret', ALLOWED_EMAIL: 'Test.Person@gmail.com' }
const VERIFIER = 'v'.repeat(50)
const toBase64 = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')
const challenge = async () => toBase64(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(VERIFIER)))

let google
const options = {
  clock: () => now.getTime(),
  storeFor: async () => store,
  fetcher: async (_, { body }) => {
    google.asked.push(Object.fromEntries(body))
    if (google.error) return new Response(JSON.stringify({ error: google.error }), { status: 401 })
    if (google.removed) return new Response('{"error":"invalid_grant"}', { status: 400 })
    const who = { aud: env.GOOGLE_CLIENT_ID, email: google.email, email_verified: true }
    return new Response(JSON.stringify({ access_token: 'google-access', refresh_token: 'google-long-lasting', scope: google.scope, id_token: `x.${btoa(JSON.stringify(who))}.x` }))
  },
}
const send = (path, init) => handle(new Request(AT + path, init), env, options)
const form = (path, fields, headers = {}) => send(path, { method: 'POST', body: new URLSearchParams(fields), headers })
const ask = async (more = {}) => send(`/authorize?${new URLSearchParams({ client_id: 'claude', redirect_uri: CALLBACK, response_type: 'code', code_challenge: await challenge(), code_challenge_method: 'S256', state: 'from-claude', resource: `${AT}/mcp`, ...more })}`)
const cookieOf = (res) => res.headers.get('set-cookie').split(';')[0]
async function getCode() {
  const res = await ask()
  const cookie = cookieOf(res)
  const ticket = (await res.text()).match(/name="ticket" value="([\w-]+)"/)[1]
  const toGoogle = new URL((await form('/authorize', { ticket }, { cookie })).headers.get('location'))
  const back = await send(`/google?${new URLSearchParams({ code: 'from-google', state: toGoogle.searchParams.get('state') })}`, { headers: { cookie } })
  return { back, toGoogle, cookie, ticket }
}
const swap = (code, more = {}) => form('/token', { grant_type: 'authorization_code', code, code_verifier: VERIFIER, redirect_uri: CALLBACK, ...more })
async function signIn() {
  const { back } = await getCode()
  return (await swap(new URL(back.headers.get('location')).searchParams.get('code'))).json()
}
const claude = (key, method, params, headers = {}) => send('/mcp', { method: 'POST', headers: { authorization: `Bearer ${key}`, ...headers }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) })

describe('the door', () => {
  beforeEach(() => (google = { asked: [], email: 'testperson@gmail.com', removed: false, scope: 'openid https://www.googleapis.com/auth/drive.appdata' }))

  it('lets you in through Google and gives Claude a key it can’t read', async () => {
    const { back, toGoogle } = await getCode()
    expect(toGoogle.origin).toBe('https://accounts.google.com')
    expect(toGoogle.searchParams.get('scope')).toBe('openid email https://www.googleapis.com/auth/drive.appdata')
    const to = new URL(back.headers.get('location'))
    expect(to.origin + to.pathname).toBe(CALLBACK)
    expect(to.searchParams.get('state')).toBe('from-claude')
    const keys = await (await swap(to.searchParams.get('code'))).json()
    expect(keys).toMatchObject({ token_type: 'Bearer', expires_in: 3600 })
    expect(atob(keys.access_token.replaceAll('-', '+').replaceAll('_', '/'))).not.toContain('google')
    const res = await (await claude(keys.access_token, 'tools/call', { name: 'look_at_days', arguments: {} })).json()
    expect(res.result.content[0].text).toContain('Today is Wednesday, March 3, 2027.')
  })
  it('lets the browser go to Google and back to Claude, and nowhere else', async () => {
    const res = await ask()
    expect(res.headers.get('content-security-policy')).toContain("form-action 'self' https://accounts.google.com https://claude.ai;")
    expect(await res.text()).toContain('Let Claude use your planner?')
  })
  it('turns away everyone without a key, before saying anything', async () => {
    for (const key of ['', 'made-up', 'A'.repeat(200)]) {
      const res = await claude(key, 'tools/list')
      expect(res.status).toBe(401)
      expect(res.headers.get('www-authenticate')).toContain(`resource_metadata="${AT}/.well-known/oauth-protected-resource"`)
    }
    const keys = await signIn()
    expect((await claude(keys.refresh_token, 'tools/list')).status).toBe(401) // the wrong kind of key
    now = new Date(NOW.getTime() + 3601_000)
    expect((await claude(keys.access_token, 'tools/list')).status).toBe(401) // too old
    const again = await (await form('/token', { grant_type: 'refresh_token', refresh_token: keys.refresh_token })).json()
    expect((await claude(again.access_token, 'tools/list')).status).toBe(200)
  })
  it('only lets your Google account in', async () => {
    google.email = 'someone.else@gmail.com'
    const { back } = await getCode()
    expect(back.status).toBe(400)
    expect(await back.text()).toContain('isn’t the Google account')
  })
  it('says what went wrong at Google in words you can act on', async () => {
    google.scope = 'openid email'
    expect(await (await getCode()).back.text()).toContain('leave that box ticked')
    google.error = 'invalid_client'
    expect(await (await getCode()).back.text()).toContain('GOOGLE_CLIENT_SECRET')
  })
  it('stops at once when you remove its access at Google', async () => {
    const { access_token: key } = await signIn()
    google.removed = true
    expect((await claude(key, 'tools/call', { name: 'look_at_days', arguments: {} })).status).toBe(401)
  })
  it('only hands the code to Claude, once it proves it asked', async () => {
    for (const more of [{ redirect_uri: 'https://evil.test/cb' }, { redirect_uri: `${CALLBACK}.evil.test` }, { redirect_uri: 'http://localhost:9/cb' }, { client_id: 'x' }, { code_challenge_method: 'plain' }, { resource: 'https://other.test/mcp' }]) expect((await ask(more)).status, JSON.stringify(more)).toBe(400)
    const code = new URL((await getCode()).back.headers.get('location')).searchParams.get('code')
    expect((await swap(code, { code_verifier: 'w'.repeat(50) })).status).toBe(400)
    now = new Date(NOW.getTime() + 121_000)
    expect((await swap(code)).status).toBe(400)
    expect((await send('/register', { method: 'POST', body: JSON.stringify({ redirect_uris: ['https://evil.test/cb'] }) })).status).toBe(400)
  })
  it('can’t be made to skip the page that asks you', async () => {
    const { ticket } = await getCode()
    expect((await form('/authorize', { ticket })).status).toBe(400)
    expect((await send(`/google?code=c&state=${ticket}`, { headers: { cookie: '__Host-planner-connector=another' } })).status).toBe(400)
  })
  it('passes on refusals in words, and never the inside of a fault', async () => {
    const { access_token: key } = await signIn()
    const callAsClaude = async (name, args) => (await (await claude(key, 'tools/call', { name, arguments: args })).json())
    expect((await callAsClaude('add_task', { title: 'X', date: '2027-03-09', weekday: 'Monday' })).result).toMatchObject({ isError: true, content: [{ text: expect.stringContaining('is a Tuesday') }] })
    expect((await callAsClaude('__proto__', {})).error.code).toBe(-32602)
    const read = store.readWindow
    store.readWindow = async () => { throw new Error('secret inside') }
    const broken = JSON.stringify(await callAsClaude('find', { words: 'dentist' }))
    store.readWindow = read
    expect(broken).toContain('couldn’t be reached')
    expect(broken).not.toContain('secret inside')
  })
  it('does nothing until it’s set up, and refuses other websites', async () => {
    expect((await handle(new Request(`${AT}/mcp`, { method: 'POST' }), {}, options)).status).toBe(503)
    expect((await handle(new Request(`${AT.replace('https', 'http')}/mcp`, { method: 'POST' }), env, options)).status).toBe(403)
    const { access_token: key } = await signIn()
    expect((await claude(key, 'tools/list', {}, { origin: 'https://evil.test' })).status).toBe(403)
  })
})
