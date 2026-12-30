// Automatic checks for speaking first and for JARVIS's character (Step 283).

import { describe, expect, it } from 'vitest'
import { createBill } from '../bills'
import { createEvent, emptyCalendar } from '../calendarEvents'
import { addDays } from '../dates'
import { createHabit, logHabit } from '../habits'
import { planReminders } from '../reminders'
import { createTask } from '../tasks'
import { createTrip } from '../travel'
import { WITS, characterFor, flavour, hello, speakUp, takingTurns } from './character'
import { answer } from './commands'
import { retell, route, rulesFor } from './mind'
import { headsUp, linesFor, markTold, readTold, untold } from './nudges'
import { NOW, TODAY } from './pretend'
import { cleanPrefs } from './prefs'

const at = (n) => addDays(TODAY, n)
const clock = (t) => new Date(`${TODAY}T${t}:00`)
const event = (title, day, time, endTime = null) => createEvent({ title, date: day, time, endTime }, NOW)
const task = (title, more) => createTask({ title, dueDate: TODAY, ...more }, NOW)
const bill = (name, dueDate, more) => ({ ...createBill({ name, amount: 1200, dueDate, type: 'bill', ...more }, NOW), id: name })
const make = ({ events = [], ...more }) => ({ tasks: [], calendar: { ...emptyCalendar(), events }, bills: [], dates: [], habits: [], travel: { trips: [] }, health: { entries: [] }, settings: {}, ...more })
const says = (data, now = NOW, parts) => headsUp(make(data), now, parts).map((i) => i.show)
const night = (date, wake) => ({ date, bedtime: '01:00', wake })

describe('what’s worth bringing up', () => {
  it('nothing, on an ordinary day', () => {
    expect(says({ events: [event('Lunch', TODAY, '12:00', '13:00'), event('Class', TODAY, '13:00', '14:00')], tasks: [task('Laundry'), task('Old one', { dueDate: at(-1) })], bills: [bill('Water', at(1), { autopay: true }), bill('Phone', at(2))], health: { entries: [night(TODAY, '06:00')] } })).toEqual([])
  })
  it('two things at once, today only while it’s still ahead', () => {
    const events = [event('Dentist', TODAY, '15:00', '16:00'), event('Call', TODAY, '15:30', '16:00')]
    expect(says({ events })).toEqual(['Call at 3:30 PM today starts before Dentist ends.'])
    expect(says({ events }, clock('15:45'))).toEqual([])
    expect(says({ events: [event('Dinner', at(1), '18:00'), event('Gym', at(1), '18:00')] })).toEqual(['You have two things at 6 PM tomorrow: Dinner and Gym.'])
  })
  it('bills, without their name out loud', () => {
    const data = make({ bills: [bill('Rent', at(1)), bill('Gas', TODAY), bill('Loan', at(-4)), bill('Water', TODAY, { autopay: true })] })
    expect(headsUp(data, NOW).map((i) => [i.show, i.say])).toEqual([['Loan is overdue.', 'One bill is overdue.'], ['Gas is due today.', 'A bill is due today.'], ['Rent is due tomorrow.', 'A bill is due tomorrow.']])
    expect(headsUp(data, NOW, ['tasks'])).toEqual([])
    expect(JSON.stringify(headsUp(data, NOW))).not.toContain('1200')
  })
  it('an event about to start, late tasks, an early start, a trip, and a day that’s done', () => {
    const events = [event('Haircut', TODAY, '10:15')]
    expect(says({ events })).toEqual(['Haircut is in 15 minutes, at 10:15 AM.'])
    expect(says({ events }, clock('09:30'))).toEqual([])
    expect(says({ tasks: [task('A', { dueDate: at(-1) }), task('B', { dueDate: at(-9) }), task('C', { dueDate: at(-2) })] })).toEqual(['3 tasks are late, the oldest being B.'])
    expect(says({ events: [event('Flight', at(1), '05:30')] })).toEqual([])
    expect(says({ events: [event('Flight', at(1), '05:30')] }, clock('19:00'))).toEqual(['Tomorrow starts early: Flight at 5:30 AM.'])
    expect(says({ travel: { trips: [createTrip({ name: 'Beach', startDate: at(2), endDate: at(5), status: 'booked' }, NOW)] } })).toEqual(['Beach starts in 2 days.'])
    const done = (t) => ({ ...task(t), completed: true, completedAt: NOW.toISOString() })
    expect(says({ tasks: [done('A'), done('B'), done('C')] })).toEqual(['Everything on today’s list is done.'])
  })
  it('three short nights in a row, privately', () => {
    const entries = [night(TODAY, '06:00'), night(at(-1), '06:30'), night(at(-2), '05:00')]
    const [found] = headsUp(make({ health: { entries } }), NOW)
    expect([found.show, found.say]).toEqual(['You have slept under 6 hours 3 nights running.', 'You could do with some rest.'])
    expect(says({ health: { entries: [night(TODAY, '08:00'), ...entries.slice(1)] } })).toEqual([])
    expect(says({ health: { entries: entries.slice(0, 2) } })).toEqual([])
  })
  it('a habit about to lapse, in the evening', () => {
    let habit = createHabit({ name: 'Stretch', target: 1, period: 'day' }, new Date(`${at(-10)}T08:00:00`))
    for (let n = 6; n > 0; n--) habit = logHabit(habit, at(-n), 1, at(-n))
    expect(says({ habits: [habit] }, clock('20:00'))).toEqual(['Stretch is still open today, after 6 days in a row.'])
    expect(says({ habits: [habit] })).toEqual([])
  })
  it('each thing once, until it’s time again', () => {
    const kept = new Map()
    const drawer = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) }
    const items = headsUp(make({ bills: [bill('Loan', at(-4)), bill('Gas', TODAY)] }), NOW)
    markTold(items, TODAY, drawer)
    expect(untold(items, readTold(drawer), TODAY)).toEqual([])
    expect(untold(items, readTold(drawer), at(3)).map((i) => i.kind)).toEqual(['owed', 'bill'])
    expect(readTold({ getItem: () => 'broken{' })).toEqual({})
  })
  it('is there when it’s asked for', () => {
    const ask = (said, data) => answer(said, { data: make(data), now: NOW, places: [], name: '' })
    for (const q of ['What should I know?', 'Is there anything I should know today?', 'heads up', 'anything important?']) expect([q, ask(q, {}).id]).toEqual([q, 'heads-up'])
    expect(ask('What should I know?', { bills: [bill('Rent', at(1))] })).toMatchObject({ show: ['Rent is due tomorrow.'], choices: [{ view: 'bills' }] })
    expect(ask('What should I know?', {}).show).toEqual(['Nothing that needs you.', 'All is quiet.'])
    expect(ask('what should I know for the test', {}).id).not.toBe('heads-up')
  })
  it('tells Claude nothing of it that it isn’t allowed to know', () => {
    const data = { ...make({ bills: [bill('Rent', at(1))], health: { entries: [0, -1, -2].map((n) => night(at(n), '06:00')) }, events: [event('Haircut', TODAY, '10:15')] }), airforce: null }
    const ctx = { data, now: NOW, places: [], name: '', parts: ['tasks', 'money', 'airforce'] }
    const heard = (allow) => retell('What should I know?', ctx, allow, route('What should I know?', ctx, allow))
    expect(route('What should I know?', ctx, {}).out.show).toHaveLength(3)
    expect(heard({})).toBe('Haircut is in 15 minutes, at 10:15 AM.')
    expect(heard({ money: true, health: true })).toMatch(/Rent.*slept/)
  })
  it('goes to the phone the evening before, only when there’s something', () => {
    const prefs = { evening: true, morning: false, tasks: false }
    const data = make({ bills: [bill('Rent', at(3))], events: [event('Gym', at(1), '05:30')] })
    const list = planReminders(data, prefs, NOW)
    expect(list.map((i) => [new Date(i.at).getHours(), i.note.title, i.note.open])).toEqual([[19, 'JARVIS: An early start: Gym at 5:30 AM', 'jarvis'], [19, 'JARVIS: Rent is due tomorrow', 'jarvis']])
    expect(JSON.stringify(planReminders(data, { ...prefs, hide: true }, NOW))).not.toMatch(/Rent|Gym/)
    expect(planReminders(data, { ...prefs, evening: false }, NOW)).toEqual([])
    expect(linesFor(make({}), at(1), TODAY)).toEqual([])
  })
})

describe('character', () => {
  const out = (show, more) => ({ id: 'x', show, say: show, ...more })
  it('changes the manner and never the facts', () => {
    const turn = takingTurns()
    const said = [1, 2, 3].map(() => flavour(out(['Done, Sir.', 'Dentist is on Friday at 3 PM.']), 'dry', turn).show)
    expect(new Set(said.map((s) => s[0])).size).toBe(3)
    expect(said.every((s) => s[1] === 'Dentist is on Friday at 3 PM.' && s.length === 2)).toBe(true)
    expect(said[0][0]).toBe('Done, Sir.')
    const plain = out(['Done, Sir.', 'Your day is clear.'])
    expect(flavour(plain, 'proper', turn)).toBe(plain)
  })
  it('jokes every other time, never after a question or in a briefing', () => {
    const turn = takingTurns()
    const clear = () => flavour(out(['Your day is clear.']), 'dry', turn).show.length
    expect([clear(), clear(), clear()]).toEqual([2, 1, 2])
    expect(flavour(out(['Your day is clear.', 'Shall I fill it?']), 'dry', takingTurns()).show).toHaveLength(2)
    expect(flavour(out(['Your day is clear.'], { about: [null] }), 'dry', takingTurns()).show).toHaveLength(1)
  })
  it('has something to say for each setting', () => {
    const items = headsUp(make({ bills: [bill('Rent', at(1))] }), NOW)
    for (const { id } of WITS) expect(speakUp(items, id, 'Sir', takingTurns()).show).toContain('Rent is due tomorrow.')
    expect(speakUp(items, 'proper', '', takingTurns()).show).toEqual(['A word.', 'Rent is due tomorrow.'])
    expect(speakUp(headsUp(make({ bills: [bill('Loan', at(-4))] }), NOW), 'cheeky', '', takingTurns()).show.at(-1)).toBe('Loan is overdue.') // no jokes about money that's late
    expect([hello('proper', NOW, 'Sir'), hello('dry', NOW, 'Sir', takingTurns())]).toEqual(['', 'Good morning, Sir. The day awaits, and so do I.'])
  })
  it('is told to Claude, with where it ends', () => {
    const rules = (wit) => rulesFor({ now: NOW, name: 'Sir', allow: {}, memory: [], wit })
    expect(rules('proper')).not.toContain('Who you are')
    for (const wit of ['dry', 'cheeky']) expect(rules(wit)).toMatch(/Who you are[^]*never touches bad news/)
    expect(characterFor('nonsense')).toBe('')
  })
  it('is set by saying so', () => {
    const set = (said) => answer(said, { data: make({}), now: NOW, places: [], name: '' }).set
    expect(['Be more cheeky', 'be serious', 'tone it down', 'loosen up a bit', 'Stop interrupting me', 'speak up when something matters', 'no more jokes'].map(set)).toEqual([{ wit: 'cheeky' }, { wit: 'proper' }, { wit: 'dry' }, { wit: 'cheeky' }, { nudge: 'off' }, { nudge: 'aloud' }, { wit: 'proper' }])
    expect([cleanPrefs(null), cleanPrefs({ wit: 'x', nudge: 'y' })].map((p) => [p.wit, p.nudge])).toEqual([['dry', 'aloud'], ['dry', 'aloud']])
  })
})
