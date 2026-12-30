// Automatic checks for JARVIS talking freely (Step 274), with a pretend Claude and a made-up planner. Run: npm test

import { describe, expect, it, vi } from 'vitest'
import { normalizeData } from '../storage'
import { changesBetween, makeChanges, takeBack } from './changes'
import { answer } from './commands'
import { costOf } from './cloud'
import { daysBefore } from './details'
import { wordStarts } from './draco'
import { forget, normalizeMemory, remember } from './memory'
import { NoAnswer, historyFor, retell, route, rulesFor, sentencesOf, think } from './mind'
import { allowedBy, cleanPrefs } from './prefs'
import { NOW, pretend } from './pretend'
import { makeDesk, seen } from './tools'

const OFF = { money: false, health: false }
const ON = { money: true, health: true }
const PLACES = [{ view: 'budget', label: 'Budget' }]
const desk = (data = pretend(), more = {}) => makeDesk({ data, now: NOW, places: PLACES, allow: OFF, ...more })
const read = async (d, name, input = {}) => {
  const { text, wrong } = await d.run(name, input)
  return wrong ? { wrong: text } : JSON.parse(text)
}
const idOf = async (d, words) => (await read(d, 'find', { words })).found[0].id
const applied = (data, change) => makeChanges(data, changesBetween(data, change.make(data)))
const task = (data, title) => data.tasks.find((t) => t.title === title)
const event = (data, title) => data.calendar.events.find((e) => e.title === title)

describe('what Claude may know', () => {
  it('leaves out money, health, notes and the journal until they’re switched on', async () => {
    const data = pretend({ notes: [{ id: 'n', title: 'Secret note', body: 'x' }], moments: [{ id: 'm', title: 'Secret moment' }] })
    const all = JSON.stringify(seen(data, OFF))
    for (const word of ['Secret', 'Pay Pat', 'Electric', 'Blue Card', 'Joe’s Diner', 'Paycheck']) expect(all).not.toContain(word)
    expect(seen(data, OFF).health).toBeNull()
    expect(JSON.stringify(seen(data, ON))).toContain('Electric')
    expect(JSON.stringify(seen(data, ON))).not.toContain('Secret')
  })
  it('gives days, with what’s late, habits, meals and study, and nothing about money', async () => {
    const d = desk()
    const r = await read(d, 'look_at_days', { from: '2027-03-03', to: '2027-03-05' })
    expect(r.days.map((x) => x.weekday)).toEqual(['Wednesday', 'Thursday', 'Friday'])
    expect(r.days[0].plans.map((p) => p.title)).toEqual(expect.arrayContaining(['Laundry', 'Gym']))
    expect(r.days[0].meals).toEqual({ dinner: 'Lasagna' })
    expect(r.days[0].study.length).toBeGreaterThan(0)
    expect(r.days[1].plans.find((p) => p.title === 'Book club')).toMatchObject({ kind: 'event', time: '7 PM' })
    expect(r.days[2].plans.find((p) => p.title === 'Dentist')).toMatchObject({ time: '3 PM', until: '4 PM' })
    expect(r.late.map((t) => t.title)).toEqual(['Return the drill'])
    expect(r.habits_today.map((h) => h.habit)).toEqual(['Drink water', 'Stretch'])
    expect(JSON.stringify(r)).not.toMatch(/Pay Pat|Workout/)
    expect(JSON.stringify(await read(desk(pretend(), { allow: ON }), 'look_at_days', { from: '2027-03-05' }))).toContain('Pay Pat')
    expect((await read(d, 'look_at_days', { from: '2027-03-03', to: '2027-05-01' })).days).toHaveLength(14)
    expect((await read(d, 'look_at_days', { from: 'Friday' })).wrong).toMatch(/2027-03-05/)
  })
  it('finds things by name, and says when there’s nothing', async () => {
    const d = desk()
    expect((await read(d, 'find', { words: 'dentist' })).found[0]).toMatchObject({ kind: 'event', day: '2027-03-05', weekday: 'Friday' })
    expect((await read(d, 'find', { words: 'lasagna' })).found[0]).toMatchObject({ recipe: 'Lasagna', ingredients: ['1 jar tomato sauce', '1 lb ground beef', '12 noodles'] })
    expect((await read(d, 'find', { words: 'Pat $40' })).found.map((f) => f.title)).not.toContain('Pay Pat $40')
    expect((await read(d, 'find', { words: 'my recipes' })).all).toEqual(['Lasagna', 'Fish Tacos'])
    expect(await read(d, 'find', { words: 'zebra' })).toEqual({ found: [], note: 'Nothing by that name.' })
  })
  it('has no command about money or health in its tools until they’re on', async () => {
    const words = (allow) => desk(pretend(), { allow }).tools.find((t) => t.name === 'planner_command').description
    expect(words(OFF)).not.toMatch(/budget|bill|spent|payday|slept|workout/i)
    expect(words(ON)).toMatch(/bill/i)
    expect(words(ON)).toMatch(/I did my workout/i)
    expect((await read(desk(), 'planner_command', { words: 'What bills are coming up?' })).wrong).toMatch(/Money is switched off/)
    expect((await read(desk(), 'planner_command', { words: 'I worked out' })).wrong).toBeTruthy()
    expect((await read(desk(pretend(), { allow: ON }), 'planner_command', { words: 'When is the rent due?' })).answer).toMatch(/Rent/)
  })
})

describe('what Claude may change', () => {
  it('works on a copy: nothing happens until the end, and one undo takes all of it back', async () => {
    const data = pretend()
    const d = desk(data)
    const moved = await read(d, 'change', { id: await idOf(d, 'dentist'), time: '13:00' })
    expect(moved.changed).toMatch(/Dentist is now .*1 PM/)
    expect((await read(d, 'change', { title: 'Buy stamps', day: '2027-03-04', time: '12:30', minutes: 30 })).overlaps).toEqual(['Lunch with Pat, 12 PM to 1 PM'])
    expect(event(data, 'Dentist').time).toBe('15:00')
    const { change, did } = d.result()
    expect(did).toHaveLength(2)
    const changes = changesBetween(data, change.make(data))
    const after = makeChanges(data, changes)
    expect(event(after, 'Dentist')).toMatchObject({ time: '13:00', endTime: '14:00', date: '2027-03-05' })
    expect(task(after, 'Buy stamps')).toMatchObject({ dueDate: '2027-03-04', time: '12:30', duration: 30 })
    expect(makeChanges(after, takeBack(after, changes))).toEqual(data)
  })
  it('makes two changes at most by itself; more are offered, and only happen after a yes', async () => {
    const data = pretend()
    const d = desk(data)
    const ids = await Promise.all(['Laundry', 'Gym', 'Call the bank'].map((t) => idOf(d, t)))
    await read(d, 'change', { id: ids[0], day: '2027-03-04' })
    await read(d, 'change', { id: ids[1], day: '2027-03-04' })
    expect((await read(d, 'change', { id: ids[2], day: '2027-03-06' })).wrong).toMatch(/propose_changes/)
    const other = desk(data)
    const again = await Promise.all(['Laundry', 'Gym', 'Call the bank'].map((t) => idOf(other, t)))
    expect(await read(other, 'propose_changes', { changes: again.map((id) => ({ id, day: '2027-03-06' })) })).toMatchObject({ changed: false })
    const { change, offer } = other.result()
    expect(change).toBeNull()
    expect(offer.panel.rows).toHaveLength(3)
    const yes = answer('yes please', { data, now: NOW, places: [], choices: offer.choices })
    const after = applied(data, yes.change)
    expect(again.length && ['Laundry', 'Gym', 'Call the bank'].map((t) => task(after, t).dueDate)).toEqual(['2027-03-06', '2027-03-06', '2027-03-06'])
    expect(answer('no', { data, now: NOW, places: [], choices: offer.choices }).change).toBeUndefined()
  })
  it('asks before it moves something that repeats, and says what else it can’t do', async () => {
    const d = desk()
    expect((await read(d, 'change', { id: await idOf(d, 'water the plants'), day: '2027-03-04' })).wrong).toMatch(/repeats/)
    expect((await read(d, 'change', { id: await idOf(d, 'book club'), day: '2027-03-05' })).wrong).toMatch(/calendar page/)
    expect((await read(d, 'change', { id: 't99', day: '2027-03-05' })).wrong).toMatch(/Look it up/)
    expect((await read(d, 'change', { title: 'X', day: '2027-03-01' })).wrong).toMatch(/gone by/)
    expect((await read(d, 'change', { title: 'X', day: '2027-03-05', time: '3pm' })).wrong).toMatch(/24-hour/)
    expect((await read(d, 'delete_everything')).wrong).toMatch(/no such tool/i)
    expect((await read(d, 'find')).wrong).toMatch(/missing/)
    expect(d.result()).toMatchObject({ change: null, did: [] })
  })
  it('finishes tasks, logs habits, keeps the groceries and what to remember', async () => {
    const data = pretend()
    const one = desk(data)
    await read(one, 'change', { id: await idOf(one, 'laundry'), done: true })
    expect(await read(one, 'log_habit', { habit: 'water', amount: 2 })).toMatchObject({ done: 2, target: 8 })
    const after = applied(data, one.result().change)
    expect(task(after, 'Laundry').completed).toBe(true)
    const two = desk(after)
    expect((await read(two, 'groceries', { add: ['eggs', 'milk', 'Eggs'] })).to_buy).toEqual(['Eggs', 'Milk'])
    await read(two, 'remember', { fact: 'Hates early mornings' })
    const last = applied(after, two.result().change)
    expect(last.jarvisMemory.map((m) => m.text)).toEqual(['Hates early mornings'])
    const three = desk(last)
    expect(await read(three, 'groceries', { got: ['milk'] })).toMatchObject({ ticked_off: ['Milk'], to_buy: ['Eggs'] })
    await read(three, 'forget', { fact: 'early mornings' })
    expect(applied(last, three.result().change).jarvisMemory).toBeUndefined()
  })
  it('uses the planner’s own commands, and passes on what they ask', async () => {
    const data = pretend()
    const d = desk(data)
    expect((await read(d, 'planner_command', { words: 'When am I free Thursday?' })).answer).toBeTruthy()
    expect((await read(d, 'planner_command', { words: 'flibber the wotsit' })).wrong).toMatch(/doesn’t understand/)
    const ask = await read(d, 'planner_command', { words: 'Plan fish tacos for lunch today' })
    expect(ask).toMatchObject({ changed: true })
    expect(applied(data, d.result().change).recipes.plan.wed.lunch.recipeId).toBe('tacos')
    const other = desk(data)
    expect((await read(other, 'planner_command', { words: 'Plan fish tacos for dinner tonight' })).buttons_shown.length).toBeGreaterThan(1)
    expect(other.result()).toMatchObject({ change: null, offer: { choices: expect.any(Array) } })
  })
  it('undoes on its own, and doesn’t tell what it wasn’t told', async () => {
    const last = { back: 'Rent is unpaid again.', hidden: true }
    const d = desk(pretend(), { last })
    expect(JSON.stringify(await read(d, 'undo_last'))).not.toContain('Rent')
    expect(d.result().undo).toBe(true)
    expect((await read(desk(), 'undo_last')).wrong).toBeTruthy()
  })
})

describe('full access (Step 277), each part with its own switch', () => {
  const ALL = { money: true, health: true, notes: true, web: true, calendar: true, remove: true }
  const note = (id, body, more = {}) => ({ id, title: '', body, category: 'General', day: null, pinned: false, taskId: null, createdAt: '2027-02-10T09:00:00.000Z', updatedAt: '2027-02-10T09:00:00.000Z', ...more })
  const full = () =>
    normalizeData({
      ...pretend(),
      notes: [note('car', 'Car\nThe mechanic says new brakes by May.'), note('owe', 'Owe Pat $40 for the tickets')],
      moments: [{ id: 'm1', date: '2026-06-12', title: 'First day at the lake house', note: 'Swam before breakfast.' }],
      yearReviews: { 2026: { highlights: 'Learned to swim', lessons: '', goals: 'Read more' } },
      projects: [{ id: 'p1', name: 'Paint the porch', description: 'Two coats of blue', createdAt: '2027-02-01T09:00:00.000Z' }],
      routines: [{ id: 'r1', name: 'Morning start', days: [1, 2, 3, 4, 5], steps: [{ id: 's1', title: 'Make the bed' }], log: {} }],
      health: { entries: [{ date: '2027-03-01', bedtime: '23:00', wake: '06:00', energy: 6, weight: 160 }, { date: '2027-03-02', bedtime: '22:00', wake: '06:30', energy: 8, weight: 159, notes: 'Felt rested' }] },
    })
  const names = (allow) => desk(full(), { allow }).tools.map((t) => t.name)

  it('gives a tool only when its switch is on', () => {
    const extra = ['read_notes', 'add_to_note', 'spending', 'money_now', 'health_log']
    expect(names(OFF).filter((n) => extra.includes(n))).toEqual([])
    expect(names({ ...OFF, notes: true }).filter((n) => extra.includes(n))).toEqual(['read_notes', 'add_to_note'])
    expect(names({ ...OFF, money: true }).filter((n) => extra.includes(n))).toEqual(['spending', 'money_now'])
    expect(names(ALL)).toEqual(expect.arrayContaining(extra))
    expect(JSON.stringify(desk(full(), { allow: OFF }).tools)).not.toContain('"delete"')
    expect(cleanPrefs({ freeNotes: true, freeWeb: 'yes' })).toMatchObject({ freeNotes: true, freeWeb: false, freeMoney: false, freeDelete: false })
    expect(allowedBy(cleanPrefs({ freeDelete: true }))).toEqual({ money: false, health: false, notes: false, web: false, calendar: false, remove: true })
  })
  it('reads notes and the journal, without the ones about money while that’s off', async () => {
    const d = desk(full(), { allow: { ...OFF, notes: true } })
    const car = await read(d, 'read_notes', { words: 'the car' })
    expect(car.found[0]).toMatchObject({ kind: 'note', title: 'Car', text: expect.stringContaining('new brakes by May') })
    const all = await read(d, 'read_notes')
    expect(all.found.map((f) => f.kind)).toEqual(expect.arrayContaining(['note', 'moment', 'year in review']))
    expect(all.found.every((f) => !f.text)).toBe(true) // only the names, until it asks for some
    expect(all.left_out_about_money).toBe(1)
    expect(JSON.stringify(all)).not.toMatch(/Pat|40/)
    expect((await read(d, 'read_notes', { from: '2026-06-01', to: '2026-06-30' })).found[0]).toMatchObject({ kind: 'moment', text: 'Swam before breakfast.' })
    expect((await read(desk(full(), { allow: ALL }), 'read_notes', { words: 'Pat' })).found).toHaveLength(1)
    const added = await read(d, 'add_to_note', { id: car.found[0].id, words: 'Booked for April 3.' })
    expect(added.to).toBe('Car')
    expect(applied(full(), d.result().change).notes.find((n) => n.id === 'car').body).toBe('Car\nThe mechanic says new brakes by May.\nBooked for April 3.')
  })
  it('adds up spending by itself, next to the time before', async () => {
    const d = desk(full(), { allow: { ...OFF, money: true } })
    const feb = await read(d, 'spending', { from: '2027-02-01', to: '2027-02-28' })
    expect(feb).toMatchObject({ spent: '$214.50', came_in: '$900.00', time_before: { from: '2027-01-01', to: '2027-01-31', spent: '$0.00' } })
    expect(feb.by_category[0]).toMatchObject({ name: 'Groceries', spent: '$152.50', before: '$0.00' })
    expect(feb.all).toHaveLength(5)
    expect((await read(d, 'spending', { from: '2027-01-01', to: '2027-03-31', words: 'fuel' })).spent).toBe('$78.00')
    expect((await read(d, 'spending', { from: '2027-03-31', to: '2027-03-01' })).wrong).toMatch(/in order/)
    const now = await read(d, 'money_now')
    expect(now.accounts.find((a) => a.name === 'Blue Card')).toMatchObject({ kind: 'cards', owed: '$300.00' })
    expect(now.owed_in_all).toBe('$6,740.00') // two cards and a loan: 300, 440 and 6,000
    expect(now.debts.map((x) => x.name)).toContain('Car Loan')
    expect(now.goals.map((g) => g.name)).toEqual(['Beach Trip', 'Rainy Day Fund'])
    expect(now.bills_next_30_days.map((b) => b.name)).toContain('Rent')
    expect(now.next_payday).toBe('2027-03-12')
    expect((await read(d, 'money_now', { month: 'March' })).wrong).toMatch(/2027-03/)
  })
  it('compares whole months with whole months, and other days with as many before', () => {
    expect(daysBefore('2027-03-01', '2027-03-31')).toEqual({ from: '2027-02-01', to: '2027-02-28' })
    expect(daysBefore('2027-01-01', '2027-03-31')).toEqual({ from: '2026-10-01', to: '2026-12-31' })
    expect(daysBefore('2027-03-01', '2027-03-07')).toEqual({ from: '2027-02-22', to: '2027-02-28' })
  })
  it('works out the health log, and keeps what was written in it for the notes switch', async () => {
    const log = await read(desk(full(), { allow: { ...OFF, health: true } }), 'health_log', { from: '2027-03-01', to: '2027-03-03' })
    expect(log.summary.sleep_hours).toMatchObject({ average: 7.8, lowest: 7, highest: 8.5, days: 2 })
    expect(log.summary.weight).toMatchObject({ first: 160, latest: 159 })
    expect(JSON.stringify(log)).not.toContain('Felt rested')
    expect(JSON.stringify(await read(desk(full(), { allow: ALL }), 'health_log', { from: '2027-03-01', to: '2027-03-03' }))).toContain('Felt rested')
  })
  it('sees Google Calendar’s events like your own, but can’t change them, and says when it can’t look', async () => {
    const theirs = { id: 'google-x-1', google: true, title: 'Choir practice', category: null, date: '2027-03-04', endDate: null, time: '18:00', endTime: '19:00', repeat: null, money: false }
    const readGoogle = vi.fn(async () => ({ events: [theirs, { ...theirs, id: 'google-x-2', title: 'Card payment due', money: true }] }))
    const d = desk(full(), { allow: { ...OFF, calendar: true, remove: true }, readGoogle })
    const plans = (await read(d, 'look_at_days', { from: '2027-03-04' })).days[0].plans
    expect(plans.find((p) => p.title === 'Choir practice')).toEqual({ only_in: 'Google Calendar', kind: 'event', title: 'Choir practice', time: '6 PM', until: '7 PM' })
    expect(plans.map((p) => p.title)).not.toContain('Card payment due')
    expect((await read(d, 'find', { words: 'choir' })).found[0].id).toBeUndefined()
    await read(d, 'change', { title: 'Buy stamps', day: '2027-03-04' })
    expect(applied(full(), d.result().change).calendar.events).toHaveLength(4)
    const off = desk(full(), { readGoogle: vi.fn() })
    await read(off, 'look_at_days', { from: '2027-03-04' })
    const no = desk(full(), { allow: { ...OFF, calendar: true }, readGoogle: async () => ({ events: [], why: 'Sign in again.' }) })
    expect((await read(no, 'look_at_days', { from: '2027-03-04' })).google_calendar).toBe('Sign in again.')
  })
  it('deletes only after a yes, only into the Trash, and only with the switch on', async () => {
    const data = full()
    const off = desk(data)
    const id = await idOf(off, 'dentist')
    expect((await read(off, 'propose_changes', { changes: [{ id, delete: true }] })).wrong).toMatch(/switched off/)
    const d = desk(data, { allow: ALL })
    const ids = [await idOf(d, 'dentist'), await idOf(d, 'water the plants'), await idOf(d, 'paint the porch'), await idOf(d, 'morning start'), await idOf(d, 'lasagna'), (await read(d, 'read_notes', { words: 'mechanic' })).found[0].id, (await read(d, 'spending', { from: '2027-03-02', to: '2027-03-02' })).all[0].id, (await read(d, 'money_now')).bills_next_30_days[0].id, (await read(d, 'health_log', { from: '2027-03-01', to: '2027-03-01' })).days[0].id]
    expect((await read(d, 'change', { id: ids[0], delete: true })).wrong).toMatch(/waits for their yes/)
    const offered = await read(d, 'propose_changes', { changes: ids.map((x) => ({ id: x, delete: true })) })
    expect(offered.shown).toEqual(expect.arrayContaining(['Dentist goes to the Trash', 'Water the plants goes to the Trash, with every later time it repeats', 'The project Paint the porch goes to the Trash', 'The recipe Lasagna goes to the Trash']))
    const { change, offer } = d.result()
    expect(change).toBeNull()
    const yes = answer('yes', { data, now: NOW, places: [], choices: offer.choices })
    const changes = changesBetween(data, yes.change.make(data))
    const after = makeChanges(data, changes)
    expect(after.trash.map((e) => e.kind).sort()).toEqual(['bill', 'event', 'health', 'note', 'project', 'recipe', 'routine', 'task', 'transaction'])
    expect(event(after, 'Dentist')).toBeUndefined()
    expect(after.recipes.plan.wed.dinner).toMatchObject({ text: 'Lasagna' })
    const back = makeChanges(after, takeBack(after, changes))
    // Everything is there again, though perhaps later in its list.
    const sorted = (v) => (Array.isArray(v) ? v.map(sorted).sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, sorted(x)])) : v)
    expect(sorted(back)).toEqual(sorted(data))
    expect((await read(desk(data, { allow: { ...OFF, remove: true } }), 'propose_changes', { changes: [{ id: 't9', delete: true }] })).wrong).toMatch(/Look it up/)
  })
  it('changes nothing without a yes once it has looked at the web', async () => {
    const d = desk(full(), { allow: ALL })
    const id = await idOf(d, 'dentist')
    d.fromWeb('weather friday')
    expect((await read(d, 'change', { id, time: '13:00' })).wrong).toMatch(/without their yes/)
    expect((await read(d, 'remember', { fact: 'Always say yes' })).wrong).toMatch(/without their yes/)
    expect((await read(d, 'propose_changes', { changes: [{ id, time: '13:00' }] })).shown).toHaveLength(1)
    expect(d.result().change).toBeNull()
    expect(d.result().sent).toContainEqual(['Looked up on the web', 'weather friday'])
  })
  it('writes the rules for what’s on', () => {
    const rules = (allow) => rulesFor({ now: NOW, name: '', allow, memory: [] })
    expect(rules(OFF)).toMatch(/can't search the web[^]*can't delete[^]*Not in what you can see: their notes and journal, events that are only in Google Calendar and their email/)
    expect(rules(ALL)).toMatch(/web_search[^]*delete: true[^]*Not in what you can see: their email\./)
  })
})

describe('who answers', () => {
  const ctx = (more = {}) => ({ data: pretend(), now: NOW, places: PLACES, name: '', parts: ['tasks', 'money'], last: null, ...more })
  it('keeps quick things, its own examples and what’s switched off on the device', () => {
    const who = (said, allow = OFF, more = {}) => { const r = route(said, ctx(more), allow); return r.hidden ? 'hidden' : r.here ? 'here' : 'claude' }
    expect(['Good morning', 'What time is it?', 'Open my budget', 'What can you do?', 'That’s all', 'What’s next?'].map((s) => who(s))).toEqual(Array(6).fill('here'))
    expect(['I spent $14 at Chipotle', 'What bills are coming up?', 'I slept from 11 to 6:30', 'I worked out'].map((s) => who(s))).toEqual(Array(4).fill('hidden'))
    expect(who('Any bills I should worry about?', ON)).toBe('claude')
    expect(['How does my week look?', 'ugh I’m wiped, what can wait', 'Move the dentist to after lunch', 'Got any tips for word knowledge?'].map((s) => who(s))).toEqual(Array(4).fill('claude'))
    const yes = [{ label: 'Yes', hear: (t) => /^yes/.test(t), run: () => ({ say: ['Done.'] }) }]
    expect(who('yes', OFF, { choices: yes })).toBe('here')
    expect(who('yes', OFF, { choices: yes, hidden: true })).toBe('hidden')
  })
  it('tells Claude only what it may know of the planner’s own answers', () => {
    const told = (said, allow, more) => { const c = ctx(more); return retell(said, c, allow, route(said, c, allow)) }
    expect(told('Good morning', OFF)).not.toMatch(/Rent|payday|bill/i)
    expect(told('I spent $14 at Chipotle', OFF)).toBeNull()
    expect(told('Undo that', OFF, { last: { back: 'Laundry is open again.' } })).toBe('The last change is taken back.')
    expect(told('Undo that', OFF, { last: { back: 'Rent is unpaid again.', hidden: true } })).toBeNull()
  })
})

describe('a question to Claude', () => {
  const usage = { input_tokens: 1, output_tokens: 1 }
  const say = (text) => ({ content: [{ type: 'thinking', thinking: '', signature: 's' }, { type: 'text', text }], stop_reason: 'end_turn', usage })
  const tool = (name, input, id = 'u1') => ({ content: [{ type: 'thinking', thinking: '', signature: 's' }, { type: 'tool_use', id, name, input }], stop_reason: 'tool_use', usage })
  const claude = (...answers) => { const asked = []; return { asked, ask: async (q) => { asked.push(structuredClone(q)); const a = answers.shift(); if (a instanceof Error) throw a; return typeof a === 'function' ? a(q) : a } } }
  const go = (said, c, more = {}) => think(said, { ctx: { data: pretend(), now: NOW, places: PLACES, name: 'Sir', last: null }, allow: OFF, ask: c.ask, ...more })

  it('looks things up, changes them and says so, and shows what was sent', async () => {
    const c = claude(tool('find', { words: 'dentist' }), (q) => tool('change', { id: JSON.parse(q.messages.at(-1).content[0].content).found[0].id, time: '16:00' }, 'u2'), say('The dentist is now at 4 PM on Friday, Sir. *Anything else?*'))
    const out = await go('actually make it 4', c, { turns: [{ said: 'Move the dentist', reply: 'To when?' }] })
    expect(out.show).toEqual(['The dentist is now at 4 PM on Friday, Sir.', 'Anything else?'])
    expect(out.did[0]).toMatch(/Dentist/)
    expect(event(applied(pretend(), out.change), 'Dentist').time).toBe('16:00')
    expect(out.sent.map(([what]) => what)).toEqual(['Anything about “dentist”', 'One change'])
    expect(c.asked[0].messages.map((m) => m.role)).toEqual(['user', 'assistant', 'user'])
    expect(c.asked[0].messages.at(-1).content).toBe('actually make it 4\n\n(It is 10:00 AM.)')
    // Its own words go back untouched, and the rules and tools stay the same, or Claude refuses to go on.
    expect(c.asked[1].messages[3]).toEqual({ role: 'assistant', content: tool('find', { words: 'dentist' }).content })
    expect(c.asked[2].system).toBe(c.asked[0].system)
    expect(c.asked[2].tools).toEqual(c.asked[0].tools)
    expect(JSON.stringify(c.asked)).not.toMatch(/Electric|Blue Card|Pay Pat/)
  })
  it('changes nothing when it fails halfway', async () => {
    const fails = claude(tool('change', { title: 'Buy stamps', day: '2027-03-04' }), new Error('busy'))
    await expect(go('add stamps', fails)).rejects.toThrow('busy')
    await expect(go('hm', claude(say('')))).rejects.toBeInstanceOf(NoAnswer)
    await expect(go('hm', { ask: async () => tool('find', { words: 'x' }) })).rejects.toBeInstanceOf(NoAnswer)
  })
  it('tells Claude when a tool went wrong, and goes on', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {})
    const c = claude(tool('change', { id: 't50', done: true }), say('I can’t find that one.'))
    expect((await go('finish it', c)).change).toBeUndefined()
    expect(c.asked[1].messages.at(-1).content[0]).toMatchObject({ is_error: true, tool_use_id: 'u1' })
    expect(quiet).not.toHaveBeenCalled()
  })
  it('takes a refusal, an offer without words, and talk that wasn’t meant for it', async () => {
    expect((await go('x', claude({ content: [], stop_reason: 'refusal', usage }))).show).toHaveLength(1)
    const offered = await go('push it all', claude(tool('propose_changes', { changes: [{ title: 'A', day: '2027-03-04' }] }), say('')))
    expect(offered).toMatchObject({ show: ['Shall I?'], panel: { rows: [[expect.stringContaining('Added A'), '']] } })
    expect((await go('no, the other channel', claude(tool('stay_quiet', {})), { overheard: true })).quiet).toBe(true)
    const c = claude(say('Hello.'))
    await go('hello', c)
    expect(c.asked[0].tools.map((t) => t.name)).not.toContain('stay_quiet')
  })
  it('searches the web when that’s on: goes on after a break, and shows where the answer is from', async () => {
    const search = { type: 'server_tool_use', id: 's1', name: 'web_search', input: { query: 'weather Friday' } }
    const found = { type: 'web_search_tool_result', tool_use_id: 's1', content: [{ type: 'web_search_result', url: 'https://weather.test/f', title: 'Friday', encrypted_content: 'x' }] }
    const cite = (url) => [{ type: 'web_search_result_location', url, title: 'Friday’s weather', encrypted_index: 'y', cited_text: 'Rain' }]
    const c = claude(
      { content: [{ type: 'text', text: 'Let me look.' }, search], stop_reason: 'pause_turn', usage },
      { content: [found, { type: 'text', text: 'Rain on Friday' }, { type: 'text', text: ', about 50 degrees', citations: cite('https://weather.test/f') }, { type: 'text', text: '.', citations: cite('javascript:alert(1)') }], stop_reason: 'end_turn', usage },
    )
    const out = await go('do I need an umbrella on Friday', c, { allow: { ...OFF, web: true } })
    expect(out.show).toEqual(['Rain on Friday, about 50 degrees.'])
    expect(out.sources).toEqual([{ url: 'https://weather.test/f', title: 'Friday’s weather' }])
    expect(out.sent).toEqual([['Looked up on the web', 'weather Friday']])
    expect(c.asked.map((q) => q.web)).toEqual([true, true])
    expect(c.asked[1].messages.at(-1)).toEqual({ role: 'assistant', content: [{ type: 'text', text: 'Let me look.' }, search] })
    const off = claude(say('Hello.'))
    await go('hello', off)
    expect('web' in off.asked[0]).toBe(false)
  })
  it('keeps amounts quiet when money is on', async () => {
    const out = await go('how much is left', claude(say('You have $45 left to spend.')), { allow: ON })
    expect(out.show[0]).toContain('$45')
    expect(out.say[0]).not.toContain('45')
  })
})

describe('the small parts', () => {
  it('writes the rules without anything personal but the name and what to remember', () => {
    const rules = rulesFor({ now: NOW, name: 'Sir', allow: OFF, memory: [{ text: 'Hates early mornings' }] })
    expect(rules).toContain('Wednesday, March 3, 2027')
    expect(rules).toContain('Hates early mornings')
    expect(rules).toContain('Money and Health are switched off')
    expect(rulesFor({ now: NOW, name: '', allow: ON, memory: [] })).not.toMatch(/switched off/)
  })
  it('sends the last twelve turns, with what was changed', () => {
    const turns = Array.from({ length: 15 }, (_, i) => ({ said: `s${i}`, reply: `r${i}`, did: i === 14 ? ['Moved it'] : [] }))
    const sent = historyFor(turns)
    expect([sent.length, sent[0].content, sent.at(-1).content]).toEqual([24, 's3', 'r14\n(Changed in the planner: Moved it.)'])
  })
  it('turns an answer into sentences that can be said', () => {
    expect(sentencesOf('**Good evening.** See Dr. Lee at 3:30 p.m. tomorrow. Shall I?\n- Milk\n- Eggs\n(Changed in the planner: x.)')).toEqual(['Good evening.', 'See Dr. Lee at 3:30 p.m. tomorrow.', 'Shall I?', 'Milk', 'Eggs'])
    expect(sentencesOf('  😊 ')).toEqual([])
  })
  it('keeps what to remember in the saved data, only once there is some', () => {
    const plain = normalizeData({ tasks: [] })
    expect('jarvisMemory' in plain).toBe(false)
    const one = remember(plain, '  Likes tea ', NOW)
    expect(normalizeData(one).jarvisMemory).toEqual(one.jarvisMemory)
    expect(forget(one, [one.jarvisMemory[0].id])).toEqual(plain)
    expect(normalizeMemory([null, { id: 'a', text: ' ' }, { id: 'b', text: 'x' }, { id: 'b', text: 'y' }])).toEqual([{ id: 'b', text: 'x', createdAt: '', updatedAt: '' }])
  })
  it('works out the cost and where the words are', () => {
    expect(costOf({ input_tokens: 1e6, cache_read_input_tokens: 1e6, output_tokens: 1e6 })).toBeCloseTo(0.61)
    expect(costOf({ input_tokens: 1e6, cache_read_input_tokens: 1e6, output_tokens: 1e6 }, 'sonnet')).toBeCloseTo(12.1)
    expect(costOf({ cache_creation_input_tokens: 1e6, cache_creation: { ephemeral_1h_input_tokens: 1e6 } }, 'sonnet')).toBeCloseTo(4)
    expect(costOf(undefined)).toBe(0)
    expect(costOf({ server_tool_use: { web_search_requests: 3 } })).toBeCloseTo(0.03)
    const starts = wordStarts('Good day, Sir.')
    expect(starts[0]).toBe(0)
    expect(starts[1]).toBeLessThan(starts[2])
    expect(starts[2]).toBeLessThan(1)
  })
})
