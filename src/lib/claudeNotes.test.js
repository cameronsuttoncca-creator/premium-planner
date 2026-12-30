// Letting Claude use the planner: what goes out, what comes in, two devices, and undoing. What the tools do
// with it is checked in connector/connector.test.js.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { driveStore } from '../../connector/driveStore'
import { madeUpPlanner } from '../../connector/madeUp'
import { runTool } from '../../connector/tools'
import { deleteFiles, listClaudeFiles, readNotes, readWindow, writeWindow } from './claudeDrive'
import { applyNotes, claudeChanges, makeWindow, normalizeFromClaude, readNote, undoFromClaude } from './claudeNotes'
import { emptyData, normalizeData } from './storage'
import { mergeData } from './syncMerge'

const TODAY = '2027-03-03'
const AT = '2027-03-03T18:00:00.000Z'
const saved = (d) => normalizeData(JSON.parse(JSON.stringify(d)))
const planner = () => saved(madeUpPlanner(TODAY, new Date('2027-03-01T12:00:00Z')))
const note = (id, more, at = AT) => ({ id, at, day: TODAY, what: `Change ${id}`, ...more })
const stamps = note('a1', { do: 'add-task', title: 'Buy stamps', date: '2027-03-05' })
const plants = note('a2', { do: 'finish', item: 't-plants' })
const undo = (d, id) => undoFromClaude(d, id, { id: `undo-${id}`, day: TODAY, now: new Date('2027-03-04T12:00:00Z') })

describe('what is saved', () => {
  it('is nothing at all until it’s used', () => {
    const fresh = saved(emptyData())
    expect(fresh).not.toHaveProperty('fromClaude')
    expect(fresh.settings).not.toHaveProperty('claude')
    expect(saved({ ...fresh, settings: { ...fresh.settings, claude: { on: 'yes', extra: 1 } } }).settings.claude).toEqual({ on: false })
  })
  it('stays the same through saving, so a change can still be undone after', () => {
    const before = planner()
    const after = saved(applyNotes(before, [stamps, plants]))
    expect(saved(after)).toEqual(after)
    const back = undo(saved(undo(after, 'a1').data), 'a2')
    expect(back.why).toBe(null)
    const { fromClaude, ...rest } = back.data
    expect(rest).toEqual(before)
    expect(claudeChanges({ fromClaude }).map((c) => c.state)).toEqual(['undone', 'undone'])
  })
  it('drops what can’t be read', () => {
    expect(normalizeFromClaude('x')).toBe(null)
    expect(normalizeFromClaude([null, { id: 'a b', at: AT, what: 'x', state: 'done' }, { id: 'c', at: AT, what: 'x', state: 'odd' }])).toBe(null)
    expect(normalizeFromClaude([{ id: 'c', at: AT, what: 'x', state: 'done', undo: { tasks: [{ id: 'q', before: { bad: 1 }, after: null }], events: 5 } }])[0].undo).toEqual({ tasks: [{ id: 'q', before: null, after: null }], events: [] })
  })
  it('remembers the latest 50, and never makes an old one again', () => {
    const many = Array.from({ length: 60 }, (_, i) => note(`n${i}`, { do: 'add-task', title: `Task ${i}`, date: '2027-03-05' }, new Date(Date.parse(AT) + i * 1000).toISOString()))
    const d = applyNotes(planner(), many)
    expect(d.fromClaude).toHaveLength(50)
    expect(applyNotes(d, many)).toBe(d)
  })
})

describe('trips', () => {
  const trip = (id, more) => ({ id, name: `Trip ${id}`, status: 'booked', budget: 999, destination: 'SECRET', stay: 'SECRET', notes: 'SECRET', createdAt: AT, updatedAt: AT, ...more })
  const withTrips = () => {
    const d = planner()
    return saved({ ...d, travel: { ...d.travel, trips: [
      trip('cruise', { name: 'Lighthouse cruise', startDate: '2027-04-10', endDate: '2027-04-14' }),
      trip('day', { name: 'Day at the lake', startDate: '2027-04-20' }),
      trip('maybe', { name: 'Mountains', status: 'idea', startDate: '2027-05-01', endDate: '2027-05-03' }),
      trip('money', { name: 'Under $500 weekend', startDate: '2027-06-01', endDate: '2027-06-02' }),
      trip('off', { status: 'cancelled', startDate: '2027-04-10' }),
      trip('undated', {}),
      trip('old', { status: 'completed', startDate: '2026-04-10', endDate: '2026-04-12' }),
    ] } })
  }
  it('are shown by name and dates only, on every day of the trip', async () => {
    const d = withTrips()
    const w = makeWindow(d, { today: TODAY, zone: 'America/Chicago' })
    const { events } = w.calendar
    expect(events.filter((e) => e.id.startsWith('trip-'))).toEqual([
      { id: 'trip-cruise', title: 'Trip: Lighthouse cruise', date: '2027-04-10', endDate: '2027-04-14' },
      { id: 'trip-day', title: 'Trip: Day at the lake', date: '2027-04-20', endDate: '2027-04-20' },
      { id: 'trip-maybe', title: 'Trip idea: Mountains', date: '2027-05-01', endDate: '2027-05-03' },
      { id: 'trip-money', title: 'Trip', date: '2027-06-01', endDate: '2027-06-02' },
    ])
    expect(JSON.stringify(w)).not.toMatch(/SECRET|999|500/)
    const store = { readWindow: async () => w, readNotes: async () => [], addNote: async () => { throw new Error('nothing should be asked') } }
    const call = (name, given) => runTool(name, given, store, { now: new Date(AT) })
    expect((await call('look_at_days', { from: '2027-04-09', to: '2027-04-15' })).match(/Trip: Lighthouse cruise/g)).toHaveLength(5)
    expect(await call('find', { words: 'cruise' })).toContain('Trip: Lighthouse cruise')
    for (const id of ['trip-cruise', 'trip-day']) await expect(call('move', { id, date: '2027-04-30', weekday: 'Friday' })).rejects.toThrow('only be moved in the planner itself')
  })
  it('can’t be changed by a note, whatever it says', () => {
    const d = withTrips()
    const next = applyNotes(d, [note('t1', { do: 'move', item: 'trip-cruise', date: '2027-04-30' })])
    expect(next.travel).toBe(d.travel)
    expect(next.fromClaude[0].state).toBe('refused')
  })
})

describe('money', () => {
  it('stays out of the window: Finance tasks, amounts in titles, and what the planner calls money', () => {
    const task = (title, category = 'personal') => ({ id: title, title, category, dueDate: '2027-03-05', createdAt: AT, updatedAt: AT })
    const event = (title) => ({ id: title, title, date: '2027-03-05', createdAt: AT, updatedAt: AT })
    const kept = ['Run 5.5 miles', 'Read chapter 12', 'Version 1.25.3']
    const left = ['Send Sam $20', 'Return the 12.50 mug', 'Put 40 dollars aside', 'Swap € 15', 'Payday']
    const d = saved({ ...planner(), tasks: [...[...kept, ...left].map((t) => task(t)), task('Call the bank', 'finance')], calendar: { categories: [], events: [...kept, ...left].map(event) } })
    const w = makeWindow(d, { today: TODAY, zone: 'America/Chicago' })
    expect(w.tasks.map((t) => t.title)).toEqual(kept)
    expect(w.calendar.events.map((e) => e.title)).toEqual(kept)
  })
})

describe('two devices', () => {
  it('make the same change into exactly the same thing', () => {
    const base = planner()
    const [a, b] = [saved(applyNotes(base, [stamps, plants])), saved(applyNotes(structuredClone(base), [stamps, plants]))]
    expect(a).toEqual(b)
    const { data, clashes } = mergeData(base, a, b)
    expect(data).toEqual(a)
    expect(clashes).toBe(0)
  })
  it('keep an undo made on one while the other changed something else', () => {
    const base = saved(applyNotes(planner(), [stamps, plants]))
    const a = saved(undo(base, 'a2').data)
    const b = saved({ ...base, tasks: base.tasks.map((t) => (t.id === 't-oil' ? { ...t, title: 'Book the oil change', updatedAt: '2027-03-04T13:00:00.000Z' } : t)) })
    const { data } = mergeData(base, a, b)
    expect(data.tasks.find((t) => t.id === 't-plants').completed).toBe(false)
    expect(data.tasks.filter((t) => t.title === 'Water the plants')).toHaveLength(1)
    expect(data.tasks.find((t) => t.id === 't-oil').title).toBe('Book the oil change')
    expect(data.fromClaude.find((c) => c.id === 'a2').state).toBe('undone')
    // Undoing the other one still works after the two were combined.
    expect(undo(saved(data), 'a1').why).toBe(null)
  })
})

describe('undoing in the planner', () => {
  it('says why when it can’t, and changes nothing', () => {
    const d = saved(applyNotes(planner(), [stamps]))
    const edited = { ...d, tasks: d.tasks.map((t) => (t.title === 'Buy stamps' ? { ...t, title: 'Buy two stamps' } : t)) }
    expect(undo(edited, 'a1')).toEqual({ data: edited, why: expect.stringContaining('changed since') })
    expect(undo(d, 'nothing').why).toContain('too old')
  })
})

describe('reading a note', () => {
  it('takes a good one and only what it needs from it', () => {
    expect(readNote(JSON.stringify({ ...stamps, extra: 'x', time: null }), 'a1', AT)).toEqual(stamps)
  })
  it('turns anything else into a note that changes nothing', () => {
    const d = planner()
    for (const text of ['', 'null', '{}', '[]', JSON.stringify({ ...stamps, id: 'other' }), JSON.stringify({ ...stamps, date: '2027-02-30' }), JSON.stringify({ ...stamps, title: ' ' }), JSON.stringify({ ...stamps, time: '25:00' }), JSON.stringify({ ...stamps, do: 'delete' }), JSON.stringify({ ...stamps, do: 'toString' })]) {
      const next = applyNotes(d, [readNote(text, 'a1', AT)])
      expect(next.tasks, text).toBe(d.tasks)
      expect(next.fromClaude, text).toMatchObject([{ id: 'a1', state: 'refused' }])
    }
  })
})

describe('the files in Drive', () => {
  let files, asked
  beforeEach(() => {
    files = [{ id: 'main', name: 'premium-planner-data.json', content: 'the whole planner', createdTime: AT }]
    asked = []
    vi.stubGlobal('fetch', async (url, { method = 'GET', body, headers }) => {
      const at = new URL(url)
      const id = at.pathname.match(/\/files\/([^/]+)$/)?.[1]
      asked.push(`${method} ${id ?? 'list'}`)
      expect(headers.Authorization).toBe('Bearer token')
      if (method === 'POST') {
        const [, meta, content] = body.split(/--premium-planner-[\w-]+/).map((part) => part.split('\r\n\r\n').slice(1).join('\r\n\r\n').trim())
        expect(JSON.parse(meta).parents).toEqual(['appDataFolder'])
        files.push({ id: `f${files.length}`, name: JSON.parse(meta).name, content, createdTime: AT })
        return Response.json({ id: 'x' })
      }
      if (!id) return Response.json({ files: files.map(({ id: of, name, createdTime }) => ({ id: of, name, createdTime })) })
      const file = files.find((f) => f.id === id)
      if (!file) return new Response('', { status: 404 })
      if (method === 'DELETE') files = files.filter((f) => f !== file)
      if (method === 'PATCH') file.content = body
      return method === 'DELETE' ? new Response(null, { status: 204 }) : new Response(method === 'GET' ? file.content : '{}')
    })
  })
  afterEach(() => vi.unstubAllGlobals())

  it('carry the window to the connector and its notes back, and never open the planner’s own copy', async () => {
    const window = makeWindow(planner(), { today: TODAY, zone: 'America/Chicago' })
    expect(await driveStore('token').readWindow()).toBe(null)
    await writeWindow('token', await listClaudeFiles('token'), JSON.stringify(window))
    const store = driveStore('token')
    expect(await store.readWindow()).toEqual(JSON.parse(JSON.stringify(window)))
    await store.addNote(stamps)
    const list = await listClaudeFiles('token')
    expect(await readNotes('token', list.notes)).toEqual([stamps])
    expect(await driveStore('token').readNotes()).toEqual([stamps])
    // Another device was quicker.
    await deleteFiles('token', [list.notes[0].file])
    expect(await readNotes('token', list.notes)).toEqual([])
    await deleteFiles('token', [list.notes[0].file, ...list.windows])
    expect(await readWindow('token', list)).toBe(null)
    expect(files.map((f) => f.id)).toEqual(['main'])
    expect(asked.join()).not.toContain('main')
  })
  it('keep one window when two devices made one each', async () => {
    const none = await listClaudeFiles('token')
    await writeWindow('token', none, 'one')
    await writeWindow('token', none, 'two')
    await writeWindow('token', await listClaudeFiles('token'), 'three')
    expect(files.filter((f) => f.name === 'claude-window.json').map((f) => f.content)).toEqual(['three'])
  })
})
