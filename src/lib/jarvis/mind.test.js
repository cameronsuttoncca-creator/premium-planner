// Automatic checks for JARVIS talking freely (Step 274), with a pretend Claude and a made-up planner. Run: npm test

import { describe, expect, it, vi } from 'vitest'
import { normalizeData } from '../storage'
import { changesBetween, makeChanges, takeBack } from './changes'
import { answer } from './commands'
import { costOf } from './cloud'
import { wordStarts } from './draco'
import { forget, normalizeMemory, remember } from './memory'
import { NoAnswer, historyFor, retell, route, rulesFor, sentencesOf, think } from './mind'
import { NOW, pretend } from './pretend'
import { makeDesk, seen } from './tools'

const OFF = { money: false, health: false }
const ON = { money: true, health: true }
const PLACES = [{ view: 'budget', label: 'Budget' }]
const desk = (data = pretend(), more = {}) => makeDesk({ data, now: NOW, places: PLACES, allow: OFF, ...more })
const read = (d, name, input = {}) => {
  const { text, wrong } = d.run(name, input)
  return wrong ? { wrong: text } : JSON.parse(text)
}
const idOf = (d, words) => read(d, 'find', { words }).found[0].id
const applied = (data, change) => makeChanges(data, changesBetween(data, change.make(data)))
const task = (data, title) => data.tasks.find((t) => t.title === title)
const event = (data, title) => data.calendar.events.find((e) => e.title === title)

describe('what Claude may know', () => {
  it('leaves out money, health, notes and the journal until they’re switched on', () => {
    const data = pretend({ notes: [{ id: 'n', title: 'Secret note', body: 'x' }], moments: [{ id: 'm', title: 'Secret moment' }] })
    const all = JSON.stringify(seen(data, OFF))
    for (const word of ['Secret', 'Pay Pat', 'Electric', 'Blue Card', 'Joe’s Diner', 'Paycheck']) expect(all).not.toContain(word)
    expect(seen(data, OFF).health).toBeNull()
    expect(JSON.stringify(seen(data, ON))).toContain('Electric')
    expect(JSON.stringify(seen(data, ON))).not.toContain('Secret')
  })
  it('gives days, with what’s late, habits, meals and study, and nothing about money', () => {
    const d = desk()
    const r = read(d, 'look_at_days', { from: '2027-03-03', to: '2027-03-05' })
    expect(r.days.map((x) => x.weekday)).toEqual(['Wednesday', 'Thursday', 'Friday'])
    expect(r.days[0].plans.map((p) => p.title)).toEqual(expect.arrayContaining(['Laundry', 'Gym']))
    expect(r.days[0].meals).toEqual({ dinner: 'Lasagna' })
    expect(r.days[0].study.length).toBeGreaterThan(0)
    expect(r.days[1].plans.find((p) => p.title === 'Book club')).toMatchObject({ kind: 'event', time: '7 PM' })
    expect(r.days[2].plans.find((p) => p.title === 'Dentist')).toMatchObject({ time: '3 PM', until: '4 PM' })
    expect(r.late.map((t) => t.title)).toEqual(['Return the drill'])
    expect(r.habits_today.map((h) => h.habit)).toEqual(['Drink water', 'Stretch'])
    expect(JSON.stringify(r)).not.toMatch(/Pay Pat|Workout/)
    expect(JSON.stringify(read(desk(pretend(), { allow: ON }), 'look_at_days', { from: '2027-03-05' }))).toContain('Pay Pat')
    expect(read(d, 'look_at_days', { from: '2027-03-03', to: '2027-05-01' }).days).toHaveLength(14)
    expect(read(d, 'look_at_days', { from: 'Friday' }).wrong).toMatch(/2027-03-05/)
  })
  it('finds things by name, and says when there’s nothing', () => {
    const d = desk()
    expect(read(d, 'find', { words: 'dentist' }).found[0]).toMatchObject({ kind: 'event', day: '2027-03-05', weekday: 'Friday' })
    expect(read(d, 'find', { words: 'lasagna' }).found[0]).toMatchObject({ recipe: 'Lasagna', ingredients: ['1 jar tomato sauce', '1 lb ground beef', '12 noodles'] })
    expect(read(d, 'find', { words: 'Pat $40' }).found.map((f) => f.title)).not.toContain('Pay Pat $40')
    expect(read(d, 'find', { words: 'my recipes' }).all).toEqual(['Lasagna', 'Fish Tacos'])
    expect(read(d, 'find', { words: 'zebra' })).toEqual({ found: [], note: 'Nothing by that name.' })
  })
  it('has no command about money or health in its tools until they’re on', () => {
    const words = (allow) => desk(pretend(), { allow }).tools.find((t) => t.name === 'planner_command').description
    expect(words(OFF)).not.toMatch(/budget|bill|spent|payday|slept|workout/i)
    expect(words(ON)).toMatch(/bill/i)
    expect(words(ON)).toMatch(/slept/i)
    expect(read(desk(), 'planner_command', { words: 'What bills are coming up?' }).wrong).toMatch(/Money is switched off/)
    expect(read(desk(), 'planner_command', { words: 'I worked out' }).wrong).toBeTruthy()
    expect(read(desk(pretend(), { allow: ON }), 'planner_command', { words: 'When is the rent due?' }).answer).toMatch(/Rent/)
  })
})

describe('what Claude may change', () => {
  it('works on a copy: nothing happens until the end, and one undo takes all of it back', () => {
    const data = pretend()
    const d = desk(data)
    const moved = read(d, 'change', { id: idOf(d, 'dentist'), time: '13:00' })
    expect(moved.changed).toMatch(/Dentist is now .*1 PM/)
    expect(read(d, 'change', { title: 'Buy stamps', day: '2027-03-04', time: '12:30', minutes: 30 }).overlaps).toEqual(['Lunch with Pat, 12 PM to 1 PM'])
    expect(event(data, 'Dentist').time).toBe('15:00')
    const { change, did } = d.result()
    expect(did).toHaveLength(2)
    const changes = changesBetween(data, change.make(data))
    const after = makeChanges(data, changes)
    expect(event(after, 'Dentist')).toMatchObject({ time: '13:00', endTime: '14:00', date: '2027-03-05' })
    expect(task(after, 'Buy stamps')).toMatchObject({ dueDate: '2027-03-04', time: '12:30', duration: 30 })
    expect(makeChanges(after, takeBack(after, changes))).toEqual(data)
  })
  it('makes two changes at most by itself; more are offered, and only happen after a yes', () => {
    const data = pretend()
    const d = desk(data)
    const ids = ['Laundry', 'Gym', 'Call the bank'].map((t) => idOf(d, t))
    read(d, 'change', { id: ids[0], day: '2027-03-04' })
    read(d, 'change', { id: ids[1], day: '2027-03-04' })
    expect(read(d, 'change', { id: ids[2], day: '2027-03-06' }).wrong).toMatch(/propose_changes/)
    const other = desk(data)
    const again = ['Laundry', 'Gym', 'Call the bank'].map((t) => idOf(other, t))
    expect(read(other, 'propose_changes', { changes: again.map((id) => ({ id, day: '2027-03-06' })) })).toMatchObject({ changed: false })
    const { change, offer } = other.result()
    expect(change).toBeNull()
    expect(offer.panel.rows).toHaveLength(3)
    const yes = answer('yes please', { data, now: NOW, places: [], choices: offer.choices })
    const after = applied(data, yes.change)
    expect(again.length && ['Laundry', 'Gym', 'Call the bank'].map((t) => task(after, t).dueDate)).toEqual(['2027-03-06', '2027-03-06', '2027-03-06'])
    expect(answer('no', { data, now: NOW, places: [], choices: offer.choices }).change).toBeUndefined()
  })
  it('asks before it moves something that repeats, and says what else it can’t do', () => {
    const d = desk()
    expect(read(d, 'change', { id: idOf(d, 'water the plants'), day: '2027-03-04' }).wrong).toMatch(/repeats/)
    expect(read(d, 'change', { id: idOf(d, 'book club'), day: '2027-03-05' }).wrong).toMatch(/calendar page/)
    expect(read(d, 'change', { id: 't99', day: '2027-03-05' }).wrong).toMatch(/Look it up/)
    expect(read(d, 'change', { title: 'X', day: '2027-03-01' }).wrong).toMatch(/gone by/)
    expect(read(d, 'change', { title: 'X', day: '2027-03-05', time: '3pm' }).wrong).toMatch(/24-hour/)
    expect(read(d, 'delete_everything').wrong).toMatch(/no such tool/i)
    expect(read(d, 'find').wrong).toMatch(/missing/)
    expect(d.result()).toMatchObject({ change: null, did: [] })
  })
  it('finishes tasks, logs habits, keeps the groceries and what to remember', () => {
    const data = pretend()
    const one = desk(data)
    read(one, 'change', { id: idOf(one, 'laundry'), done: true })
    expect(read(one, 'log_habit', { habit: 'water', amount: 2 })).toMatchObject({ done: 2, target: 8 })
    const after = applied(data, one.result().change)
    expect(task(after, 'Laundry').completed).toBe(true)
    const two = desk(after)
    expect(read(two, 'groceries', { add: ['eggs', 'milk', 'Eggs'] }).to_buy).toEqual(['Eggs', 'Milk'])
    read(two, 'remember', { fact: 'Hates early mornings' })
    const last = applied(after, two.result().change)
    expect(last.jarvisMemory.map((m) => m.text)).toEqual(['Hates early mornings'])
    const three = desk(last)
    expect(read(three, 'groceries', { got: ['milk'] })).toMatchObject({ ticked_off: ['Milk'], to_buy: ['Eggs'] })
    read(three, 'forget', { fact: 'early mornings' })
    expect(applied(last, three.result().change).jarvisMemory).toBeUndefined()
  })
  it('uses the planner’s own commands, and passes on what they ask', () => {
    const data = pretend()
    const d = desk(data)
    expect(read(d, 'planner_command', { words: 'When am I free Thursday?' }).answer).toBeTruthy()
    expect(read(d, 'planner_command', { words: 'flibber the wotsit' }).wrong).toMatch(/doesn’t understand/)
    const ask = read(d, 'planner_command', { words: 'Plan fish tacos for lunch today' })
    expect(ask).toMatchObject({ changed: true })
    expect(applied(data, d.result().change).recipes.plan.wed.lunch.recipeId).toBe('tacos')
    const other = desk(data)
    expect(read(other, 'planner_command', { words: 'Plan fish tacos for dinner tonight' }).buttons_shown.length).toBeGreaterThan(1)
    expect(other.result()).toMatchObject({ change: null, offer: { choices: expect.any(Array) } })
  })
  it('undoes on its own, and doesn’t tell what it wasn’t told', () => {
    const last = { back: 'Rent is unpaid again.', hidden: true }
    const d = desk(pretend(), { last })
    expect(JSON.stringify(read(d, 'undo_last'))).not.toContain('Rent')
    expect(d.result().undo).toBe(true)
    expect(read(desk(), 'undo_last').wrong).toBeTruthy()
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
    expect(costOf(undefined)).toBe(0)
    const starts = wordStarts('Good day, Sir.')
    expect(starts[0]).toBe(0)
    expect(starts[1]).toBeLessThan(starts[2])
    expect(starts[2]).toBeLessThan(1)
  })
})
