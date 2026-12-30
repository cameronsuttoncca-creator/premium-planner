// Reminders while the app is closed (Step 208). Run with: npm test

import { Buffer } from 'node:buffer'
import { describe, expect, it } from 'vitest'
import { createTask } from './tasks'
import { lockNote, newReminders, normalizeReminders, planReminders } from './reminders'
import { SCHEMA_VERSION, emptyData, normalizeData } from './storage'
import { REMINDER_PAGES, takeOpen } from './launch'

const now = new Date(2026, 11, 24, 7, 0) // Thu, Dec 24, 7:00 AM
const prefs = { ...newReminders(), morningAt: '07:30' }
const made = new Date(2026, 11, 20)
const task = (title, dueDate, more = {}) => ({ ...createTask({ title, dueDate, ...more }, made), ...(more.id ? { id: more.id } : {}) })
const at = (d, h, m) => new Date(2026, 11, d, h, m).getTime()
const plan = (data, p = prefs, when = now) => planReminders({ tasks: [], bills: [], dates: [], ...data }, p, when)
const mornings = (list) => list.filter((i) => i.note.tag.startsWith('day-'))

describe('the morning summary', () => {
  it('says tasks, bills and dates for that morning, and skips days with nothing', () => {
    const list = plan({
      tasks: [task('A', '2026-12-24'), task('B', '2026-12-24'), task('Old', '2026-12-22'), { ...task('W', '2026-12-24'), status: 'waiting' }],
      bills: [{ id: 'b', name: 'Electric', amount: 90, dueDate: '2026-12-24', payments: [] }],
      dates: [{ id: 'd', title: 'Birthday', date: '2026-12-31', remindDays: 14, done: false }],
    })
    expect(list[0]).toEqual({ at: at(24, 7, 30), keep: 21600, note: { title: '2 tasks today, 1 late', body: 'Electric due · Birthday in 7 days', tag: 'day-2026-12-24' } })
  })
  it('later mornings count what would still be open by then', () => {
    const [today, next] = plan({ tasks: [task('A', '2026-12-24'), task('B', '2026-12-25')] })
    expect([today.note.title, next.note.title]).toEqual(['1 task today', '1 task today, 1 late'])
    const bills = [{ id: 'b', name: 'Rent', amount: 9, dueDate: '2026-12-24', payments: [] }]
    expect(mornings(plan({ bills })).slice(0, 2).map((i) => i.note.title)).toEqual(['Rent due', 'Rent is late'])
    expect(mornings(plan({ bills: [{ ...bills[0], autopay: true }] })).map((i) => i.note.title)).toEqual(['Rent due'])
  })
  it('mentions a date when its reminder starts, then 7, 3 and 1 days before, and on the day', () => {
    const list = plan({ dates: [{ id: 'd', title: 'Exam', date: '2027-01-05', remindDays: 10, done: false }] })
    expect(list.map((i) => i.note.title)).toEqual(['Exam in 10 days', 'Exam in 7 days', 'Exam in 3 days', 'Exam is tomorrow', 'Exam is today'])
  })
  it('stops after its time has passed, and when switched off', () => {
    const tasks = [task('A', '2026-12-24')]
    expect(mornings(plan({ tasks }, prefs, new Date(2026, 11, 24, 7, 33)))[0].at).toBe(at(24, 7, 30)) // moments ago: kept
    expect(mornings(plan({ tasks }, prefs, new Date(2026, 11, 24, 8, 0)))[0].at).toBe(at(25, 7, 30))
    expect(plan({ tasks }, { ...prefs, morning: false })).toEqual([])
  })
})

describe('balances in the morning summary (Step 222)', () => {
  const money = (updatedOn, more = {}) => ({ settings: { moneySource: 'app' }, budget: { accounts: { list: [{ id: 'a', name: 'Checking', updatedOn, ...more }] } } })
  it('come the first morning past 30 days, then weekly', () => {
    const list = plan(money('2026-12-01'))
    expect(list.map((i) => i.note)).toEqual([
      { title: 'Balances need updating', body: 'Last done 31 days ago', tag: 'day-2027-01-01', open: 'balances' },
      { title: 'Balances need updating', body: 'Last done 38 days ago', tag: 'day-2027-01-08', open: 'balances' },
    ])
  })
  it('go last when there is more to say, and then it opens Today', () => {
    const [first] = plan({ ...money('2026-11-23'), tasks: [task('A', '2026-12-24')] })
    expect(first.note).toEqual({ title: '1 task today', body: 'Balances need updating', tag: 'day-2026-12-24' })
  })
  it('come on Mondays when there is no date to count from', () => {
    const tags = ['day-2026-12-28', 'day-2027-01-04', 'day-2027-01-11']
    for (const more of [{}, { daysSince: 40 }]) expect(plan(money(null, more)).map((i) => i.note.tag)).toEqual(tags)
  })
  it('stay out when switched off, closed, hidden from the words, or kept in the spreadsheet', () => {
    expect(plan(money('2026-11-01'), { ...prefs, balances: false })).toEqual([])
    expect(plan(money('2026-11-01', { closed: true }))).toEqual([])
    expect(plan({ ...money('2026-11-01'), settings: { moneySource: 'sheet' } })).toEqual([])
    expect(JSON.stringify(plan(money('2026-11-01'), { ...prefs, hide: true }).map((i) => [i.note.title, i.note.body]))).not.toMatch(/alance/)
  })
})

describe('timed tasks', () => {
  const off = { ...prefs, morning: false }
  it('come 10 minutes before, repeats included, until done', () => {
    const daily = task('Stand-up', '2026-12-24', { time: '10:00', duration: 15, repeat: { unit: 'day', interval: 1 } })
    const list = plan({ tasks: [daily, task('No time', '2026-12-24')] }, off)
    expect(list).toHaveLength(21)
    expect(list[0]).toMatchObject({ at: at(24, 9, 50), keep: 1800, note: { title: 'Stand-up', body: 'At 10:00 AM · 15m' } })
    expect(list[1].at).toBe(at(25, 9, 50))
    expect(plan({ tasks: [{ ...daily, repeat: null, completed: true, status: 'completed', completedAt: now.toISOString() }] }, off)).toEqual([])
    expect(plan({ tasks: [daily] }, { ...off, tasks: false })).toEqual([])
  })
  it('one added with under 10 minutes to go stays quiet', () => {
    const late = createTask({ title: 'Soon', dueDate: '2026-12-24', time: '07:08' }, now)
    expect(plan({ tasks: [late] }, off)).toEqual([])
    expect(plan({ tasks: [{ ...late, createdAt: made.toISOString(), updatedAt: made.toISOString() }] }, off)).toHaveLength(1)
  })
  it('just after midnight goes out the evening before', () => {
    expect(plan({ tasks: [task('Early', '2026-12-25', { time: '00:05' })] }, off)[0].at).toBe(at(24, 23, 55))
  })
})

describe('hiding, locking and saving', () => {
  it('hidden reminders give nothing away', () => {
    const said = JSON.stringify(plan({ tasks: [task('Secret', '2026-12-24', { time: '10:00' })], bills: [{ id: 'b', name: 'Clinic', amount: 9, dueDate: '2026-12-24', payments: [] }] }, { ...prefs, hide: true }).map((i) => [i.note.title, i.note.body]))
    expect(said).not.toMatch(/Secret|Clinic|10:00/)
  })
  it('locks the words, differently each time', async () => {
    const note = { title: 'Dentist', body: '', tag: 't' }
    const [a, b] = [await lockNote(note, prefs.key), await lockNote(note, prefs.key)]
    expect(a).toMatch(/^[\w-]+$/)
    expect(a).not.toBe(b)
    expect(Buffer.from(a, 'base64url').toString()).not.toContain('Dentist')
  })
  it('choices are kept in the data; damaged ones count as never turned on', () => {
    expect(emptyData().settings.reminders).toBe(null)
    expect(normalizeData({ version: SCHEMA_VERSION, tasks: [], settings: { reminders: prefs } }).settings.reminders).toEqual(prefs)
    for (const bad of [undefined, 'x', {}, { key: 'short' }]) expect(normalizeReminders(bad)).toBe(null)
    expect(normalizeReminders({ key: prefs.key, morningAt: '99:99' })).toEqual({ ...prefs, morningAt: '07:30' })
  })
  it('a tapped reminder opens its page once', () => {
    const win = { location: { href: 'https://a.test/?open=today' }, history: { state: null, replaceState: (_s, _t, to) => (win.location.href = to) } }
    expect([takeOpen(win), win.location.href, takeOpen(win)]).toEqual(['today', 'https://a.test/', null])
    win.location.href = 'https://a.test/?open=balances'
    expect(takeOpen(win)).toBe('balances')
    win.location.href = 'https://a.test/?open=morning'
    expect(takeOpen(win)).toBe('morning')
    expect(REMINDER_PAGES).toEqual({ today: 'today', balances: 'networth', morning: 'today', jarvis: 'today' })
    win.location.href = 'https://a.test/?open=constructor'
    expect(takeOpen(win)).toBe(null)
  })
})
