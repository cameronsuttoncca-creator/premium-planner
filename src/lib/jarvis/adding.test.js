// Automatic checks for JARVIS adding everything (Step 287), with a pretend Claude and a made-up planner. Run: npm test

import { describe, expect, it } from 'vitest'
import { startsBetween } from '../calendarEvents'
import { planFor } from '../budget'
import { normalizeData } from '../storage'
import { changesBetween, makeChanges, takeBack } from './changes'
import { answer } from './commands'
import { rulesFor } from './mind'
import { NOW, conversation, pretend } from './pretend'
import { makeDesk } from './tools'

const EVERYTHING = { money: true, health: true, notes: true, calendar: true, remove: true, web: true }
const ON = { money: true }
const desk = (data = pretend(), allow = {}, more = {}) => makeDesk({ data, now: NOW, places: [], allow, readGoogle: async () => ({ events: [] }), learn: true, ...more })
const read = async (d, name, input = {}) => {
  const { text, wrong } = await d.run(name, input)
  return wrong ? { wrong: text } : JSON.parse(text)
}
const found = async (d, words) => (await read(d, 'find', { words })).found[0]
/** What the planner is after it, checked to come back as it was with one undo, and to survive being saved. */
const after = (data, change) => {
  const changes = changesBetween(data, change.make(data))
  const next = makeChanges(data, changes)
  expect(makeChanges(next, takeBack(next, changes))).toEqual(data)
  return normalizeData(JSON.parse(JSON.stringify(next)))
}
const said = (words, data, offer) => answer(words, { data, now: NOW, places: [], choices: offer.choices })
/** One thing Claude does in one answer. */
const doing = async (data, name, input, allow) => {
  const d = desk(data, allow)
  const got = await read(d, name, input)
  const { change } = d.result()
  return { got, data: change ? after(data, change) : data }
}

describe('Claude can add nearly everything', () => {
  it('and still has few enough tools', () => {
    expect(desk(pretend(), EVERYTHING).tools.length).toBeLessThanOrEqual(30)
    const names = (allow) => desk(pretend(), allow).tools.map((t) => t.name)
    expect(names({})).toEqual(expect.arrayContaining(['save_item', 'save_recipe', 'save_trip']))
    expect(names({})).not.toContain('save_money')
    expect(names(ON)).toContain('save_money')
    expect(rulesFor({ now: NOW, name: '', allow: {} })).not.toMatch(/save_money/)
    expect(rulesFor({ now: NOW, name: '', allow: ON })).toMatch(/save_money, which always waits/)
  })

  it('a project with its tasks, and changes to it', async () => {
    const start = pretend()
    const one = await doing(start, 'save_item', { kind: 'project', name: 'Paint the fence', day: '2027-04-10', steps: ['buy paint', 'Sand it'] })
    expect(one.got.saved).toBe('Added the project Paint the fence: to finish on April 10, with 2 tasks: Buy paint and Sand it')
    const [p] = one.data.projects
    expect(p).toMatchObject({ name: 'Paint the fence', targetDate: '2027-04-10' })
    expect(one.data.tasks.filter((t) => t.projectId === p.id).map((t) => [t.title, t.dueDate])).toEqual([['Buy paint', null], ['Sand it', null]])
    // More than two tasks at once are asked about first.
    const d = desk(start)
    expect(await read(d, 'save_item', { kind: 'project', name: 'Move', steps: ['a', 'b', 'c'] })).toMatchObject({ saved: false })
    expect(d.result().change).toBeNull()
    // Its id is there with nothing switched on, and a task can go in it.
    const e = desk(one.data)
    const { id } = await found(e, 'fence')
    await read(e, 'save_item', { id, done: true })
    expect(after(one.data, e.result().change).projects[0].completed).toBe(true)
    const f = await doing(one.data, 'change', { title: 'Rent a sander', day: '2027-03-04', project: 'fence', priority: 'high', steps: ['Call the shop'], notes: 'Ask for the small one' })
    expect(f.got.changed).toBe('Added Rent a sander tomorrow, in Paint the fence, high priority, with Call the shop, with a note')
    expect(f.data.tasks.at(-1)).toMatchObject({ projectId: p.id, priority: 'high', notes: 'Ask for the small one', subtasks: [{ title: 'Call the shop' }] })
    expect((await doing(one.data, 'change', { title: 'X', day: '2027-03-04', project: 'garage' })).got.wrong).toMatch(/They have: Paint the fence/)
  })

  it('books, habits, routines, important dates, the bucket list, notes and life moments', async () => {
    let data = pretend()
    const add = async (input, allow) => {
      const { got, data: next } = await doing(data, 'save_item', input, allow)
      data = next
      return got.saved ?? got.wrong
    }
    expect(await add({ kind: 'book', name: 'The Long Walk', author: 'Sam Sample', status: 'finished', rating: 4 })).toBe('Added The Long Walk to your books: by Sam Sample, finished, 4 of 5 stars')
    expect(data.books.items.at(-1)).toMatchObject({ status: 'finished', rating: 4, finishedOn: '2027-03-03' })
    expect(await add({ kind: 'habit', name: 'Read', times: 20, unit: 'pages', each: 'day' })).toBe('Added the habit Read: 20 pages a day')
    expect(await add({ kind: 'routine', name: 'Morning', steps: ['Stretch', 'coffee'], days: ['mon', 'tue', 'wed', 'thu', 'fri'], part_of_day: 'morning' })).toBe('Added the routine Morning: weekdays, in the morning, with Stretch and Coffee')
    expect(await add({ kind: 'important date', name: 'Sam’s birthday', day: '2027-05-04', yearly: true, remind_days: 7 })).toBe('Added the important date Sam’s birthday: on May 4, every year, with a reminder 7 days before')
    expect(await add({ kind: 'bucket list', name: 'See the northern lights', place: 'Norway', priority: 'high' })).toBe('Added See the northern lights to the bucket list: in Norway, high priority')
    expect(await add({ kind: 'note', about: 'The filter is size 20' })).toMatch(/^Added the note The filter is size 20/)
    expect(await add({ kind: 'life moment', name: 'Got the keys', day: '2027-03-01', category: 'Home' })).toBe('Added the life moment Got the keys: on March 1')
    expect(data).toMatchObject({ habits: expect.arrayContaining([expect.objectContaining({ name: 'Read', target: 20, unit: 'pages' })]), routines: expect.arrayContaining([expect.objectContaining({ name: 'Morning', days: [0, 1, 2, 3, 4], timeOfDay: 'morning' })]), moments: [{ kind: 'Home' }] })
    expect(data.travel.trips).toHaveLength(1) // the bucket list left the trips alone
    // What's missing or can't be is said, and nothing is made twice.
    expect(await add({ kind: 'routine', name: 'Evening' })).toMatch(/needs its steps/)
    expect(await add({ kind: 'important date', name: 'Trip' })).toMatch(/needs its day/)
    expect(await add({ kind: 'life moment', name: 'New job', day: '2027-04-01' })).toMatch(/already happened/)
    expect(await add({ kind: 'habit' })).toMatch(/needs a name/)
    expect(await add({ kind: 'habit', name: 'read' })).toMatch(/already a habit called Read/)
    expect(await add({ kind: 'recipe', name: 'X' })).toMatch(/ingredients and steps/)
    expect(await add({ kind: 'book', name: 'Y', rating: 9 })).toMatch(/from 1 to 5/)
    expect(await add({ kind: 'book', name: 'Y', finished: 1, day: 'May' })).not.toMatch(/undefined/)
  })

  it('changes only what’s given', async () => {
    const data = pretend()
    const d = desk(data)
    const before = data.habits.find((h) => h.name === 'Drink water')
    await read(d, 'save_item', { id: (await found(d, 'drink water')).id, times: 10 })
    const next = after(data, d.result().change).habits.find((h) => h.id === before.id)
    expect(next).toMatchObject({ name: 'Drink water', target: 10, period: before.period, unit: before.unit, log: before.log })
    const e = desk(data)
    expect((await read(e, 'save_item', { id: (await found(e, 'drink water')).id, times: before.target })).wrong).toMatch(/already like that/)
    expect((await read(e, 'save_item', { id: (await found(e, 'laundry')).id, name: 'X' })).wrong).toMatch(/something else/)
    expect((await read(e, 'save_trip', { id: (await found(e, 'drink water')).id, name: 'X' })).wrong).toMatch(/That is a habit/)
  })

  it('recipes, and trips with plans and packing', async () => {
    const start = pretend()
    const r = await doing(start, 'save_recipe', { name: 'Bean chili', meal: 'dinner', ingredients: ['2 cans beans', '1 onion'], steps: ['Chop', 'Simmer'], serves: '4', prep_minutes: 10, cook_minutes: 30 })
    expect(r.got.saved).toBe('Added Bean chili to your recipes: under Dinner, 2 ingredients, 2 steps, 40 minutes')
    expect(r.data.recipes.items.at(-1)).toMatchObject({ name: 'Bean chili', totalMin: 40, ingredients: ['2 cans beans', '1 onion'] })
    expect(r.data.recipes.items).toHaveLength(start.recipes.items.length + 1)
    const d = desk(r.data)
    await read(d, 'save_recipe', { id: (await found(d, 'chili')).id, cook_minutes: 50, note: 'Less salt' })
    expect(after(r.data, d.result().change).recipes.items.at(-1)).toMatchObject({ totalMin: 60, notes: 'Less salt', steps: ['Chop', 'Simmer'] })

    const t = await doing(start, 'save_trip', { name: 'Lisbon in spring', place: 'Lisbon', from: '2027-05-10', to: '2027-05-15', with: 'Pat' })
    expect(t.got.saved).toBe('Added the trip Lisbon in spring: to Lisbon, on May 10 until May 15, with Pat')
    expect(t.data.travel.trips.at(-1)).toMatchObject({ status: 'idea', companions: 'Pat' })
    const e = desk(t.data)
    const { id } = await found(e, 'Lisbon')
    expect((await read(e, 'save_trip', { id, from: '2027-05-12', plans: [{ name: 'Tram ride', day: '2027-05-13' }], to_pack: ['sunscreen'] })).saved).toBe('Changed Lisbon in spring: on May 12 until May 17, planning Tram ride, packing Sunscreen')
    const trip = after(t.data, e.result().change).travel.trips.at(-1)
    expect(trip).toMatchObject({ endDate: '2027-05-17', excursions: [{ name: 'Tram ride', day: '2027-05-13', booked: false }] })
    expect(trip.voyage.packing.map((p) => p.text)).toEqual(['Sunscreen'])
    expect((await doing(start, 'save_trip', { name: 'X', from: '2027-05-10', to: '2027-05-01' })).got.wrong).toMatch(/on or after/)
  })

  it('waits for a yes after the web, and from the third thing on', async () => {
    const data = pretend()
    const d = desk(data, { web: true })
    d.fromWeb()
    const chili = { name: 'Bean chili', ingredients: ['2 cans beans'], steps: ['Simmer'] }
    expect(await read(d, 'save_recipe', chili)).toMatchObject({ saved: false })
    await read(d, 'save_recipe', chili) // said again: still one
    const { change, offer } = d.result()
    expect(change).toBeNull()
    expect(offer.panel.rows).toEqual([['Added Bean chili to your recipes: 1 ingredient, 1 step', '']])
    const yes = said('yes', data, offer)
    expect(after(data, yes.change).recipes.items).toHaveLength(data.recipes.items.length + 1)
    expect(said('no', data, offer).change).toBeUndefined()

    const e = desk(data)
    for (const name of ['One', 'Two', 'Three', 'Four']) await read(e, 'save_item', { kind: 'book', name })
    const out = e.result()
    expect(after(data, out.change).books.items).toHaveLength(data.books.items.length + 2)
    expect(out.offer.panel.rows).toHaveLength(2)
  })
})

describe('Events that repeat', () => {
  const data = pretend()
  const club = data.calendar.events.find((e) => e.title === 'Book club')
  const days = (d, title = 'Book club') => d.calendar.events.filter((e) => e.title === title).flatMap((e) => startsBetween(e, '2027-03-01', '2027-03-31').map((day) => `${day} ${e.time}`)).sort()
  const offer = async (change, allow) => {
    const d = desk(data, allow)
    const { id } = await found(d, 'book club')
    const got = await read(d, 'propose_changes', { changes: [{ id, ...change }] })
    if (got.wrong) return got
    const yes = said('yes', data, d.result().offer)
    return { shown: got.shown[0], days: days(after(data, yes.change)) }
  }
  it('one of them is moved, or that one and all after it', async () => {
    const all = days(data)
    expect(club.repeat).toBeTruthy()
    const [first, second] = all.map((x) => x.slice(0, 10))
    expect(await offer({ occurrence: first, day: '2027-03-06', time: '20:00' })).toEqual({ shown: 'Book club tomorrow moves to Saturday at 8 PM, only that once', days: [...all.slice(1), '2027-03-06 20:00'].sort() })
    const later = await offer({ occurrence: second ?? first, from_then_on: true, time: '18:00' })
    expect(later.shown).toMatch(/^Book club is now .* at 6 PM, starting /)
    expect(later.days.map((x) => x.slice(0, 10))).toEqual(all.map((x) => x.slice(0, 10)))
    expect(later.days.at(-1)).toMatch(/18:00/)
    expect((await offer({ day: '2027-03-06' })).wrong).toMatch(/Give occurrence/)
    expect((await offer({ occurrence: '2027-03-02', time: '18:00' })).wrong).toMatch(/a day it happens on/)
  })
  it('one is left out, when deleting is on', async () => {
    const [first] = days(data).map((x) => x.slice(0, 10))
    const one = await offer({ occurrence: first, delete: true }, { remove: true })
    expect(one.shown).toMatch(/left out tomorrow, and the others stay/)
    expect(one.days).toEqual(days(data).slice(1))
  })
})

describe('Money waits for a yes', () => {
  const start = pretend()
  const money = async (items, { data = start, yes = 'yes' } = {}) => {
    const d = desk(data, ON)
    const got = await read(d, 'save_money', { items: typeof items === 'function' ? await items(d) : items })
    if (got.wrong) return got
    expect(d.result().change).toBeNull()
    const out = said(yes, data, d.result().offer)
    return { shown: got.shown, out, data: out.change ? after(data, out.change) : data }
  }
  it('bills and subscriptions, new and changed', async () => {
    const { shown, out, data } = await money([{ kind: 'bill', name: 'Water', amount: 40, day: '2027-03-05', repeat: 'monthly', autopay: true }])
    expect(shown).toEqual(['New bill Water: $40.00, monthly, next due on Friday, paid automatically'])
    expect(out.say.join(' ')).toBe('Done. New bill Water: monthly, next due on Friday, paid automatically.')
    expect(out.show.join(' ')).toContain('$40.00')
    expect(data.bills.at(-1)).toMatchObject({ name: 'Water', amount: 40, dueDate: '2027-03-05', autopay: true, repeat: { unit: 'month', interval: 1 } })
    expect((await money([{ kind: 'bill', name: 'Water', amount: 40, day: '2027-03-05', repeat: 'monthly' }], { yes: 'no' })).data).toBe(start)
    const byName = (name) => async (d) => { const all = await read(d, 'money_now'); return [...all.bills_next_30_days, ...(all.other_bills ?? [])].find((b) => b.name === name).id }
    const song = await money(async (d) => [{ kind: 'subscription', id: await byName('Song Box')(d), cancelled: true }])
    expect(song.shown[0]).toBe('The subscription Song Box: cancelled from today')
    expect(song.data.bills.find((b) => b.name === 'Song Box')).toMatchObject({ dueDate: '2027-03-23', subscription: { endedOn: '2027-03-03' } })
    const rent = await money(async (d) => [{ kind: 'bill', id: await byName('Rent')(d), amount: 1300 }])
    expect(rent.data.bills.find((b) => b.name === 'Rent')).toMatchObject({ amount: 1300, dueDate: '2027-03-05' })
    expect((await money([{ kind: 'bill', name: 'rent', amount: 1, day: '2027-03-05', repeat: 'once' }])).wrong).toMatch(/already a bill called Rent/)
    expect((await money([{ kind: 'bill', name: 'Gas', day: '2027-03-05', repeat: 'once' }])).wrong).toMatch(/never guess/)
    expect((await money([{ kind: 'bill', name: 'Gas', amount: 5, repeat: 'once' }])).wrong).toMatch(/When is it due/)
    expect((await money([{ kind: 'bill', name: 'Gas', amount: 5, day: '2027-03-05' }])).wrong).toMatch(/how often/)
  })
  it('several at once are one question: spending, income and a move', async () => {
    const { shown, data } = await money([{ kind: 'spending', name: 'Joe’s Diner', amount: 14 }, { kind: 'income', name: 'Pat', amount: 50, account: 'checking' }, { kind: 'move', amount: 200, account: 'Checking', to_account: 'savings', day: '2027-03-02' }])
    expect(shown).toEqual(['Spent at Joe’s Diner: $14.00, under Dining, from Gold Card, today', 'Money in from Pat: $50.00, under Income, into Checking, today', 'Moved from Checking to Savings: $200.00, on March 2'])
    expect(data.budget.transactions.slice(-4).map((t) => [t.type, t.amount])).toEqual([['expense', -14], ['income', 50], ['transfer', -200], ['transfer', 200]])
    expect((await money([{ kind: 'spending', name: 'X', amount: 5, account: 'Purple Card' }])).wrong).toMatch(/They have Checking/)
    expect((await money([{ kind: 'spending', name: 'X', amount: 5, day: '2027-03-09' }])).wrong).toMatch(/still ahead/)
    // Nothing of it is saved when one can't be.
    expect((await money([{ kind: 'income', name: 'Pat', amount: 50 }, { kind: 'move', amount: 5, account: 'Checking', to_account: 'Checking' }])).wrong).toMatch(/same/)
  })
  it('goals, the budget and balances', async () => {
    const goals = (d) => d.budget.moneyPlans.goals
    const made = await money([{ kind: 'goal', name: 'New bike', amount: 600, month: '2027-06', each_month: 100 }])
    expect(made.shown).toEqual(['New goal New bike: $600.00, by June, $100.00 a month'])
    expect(goals(made.data)).toHaveLength(3)
    expect(goals((await money([{ kind: 'goal', name: 'beach trip', amount: 1200 }])).data).find((g) => g.id === 'trip')).toMatchObject({ name: 'Beach trip', target: 1200, saved: 250, monthly: 100 })
    expect(goals((await money([{ kind: 'add to goal', name: 'Beach', amount: 50 }])).data).find((g) => g.id === 'trip').saved).toBe(300)
    expect((await money([{ kind: 'add to goal', name: 'Rainy Day', amount: 50 }])).wrong).toMatch(/follows the balance/)
    const planned = await money([{ kind: 'budget', name: 'groceries', amount: 500 }, { kind: 'budget', name: 'Pets', amount: 80 }])
    expect(planned.shown[0]).toMatch(/^The budget for Groceries: \$500\.00, for March .*, it was \$400\.00$/)
    const pets = planned.data.budget.categories.find((c) => c.name === 'Pets')
    expect(planFor(planned.data.budget, '2027-03')).toMatchObject({ food: 500, [pets.id]: 80 })
    const banks = await money([{ kind: 'account', name: 'checking', amount: 1200 }, { kind: 'account', name: 'Green Card', type: 'card', amount: 75 }])
    expect(banks.shown).toEqual(['The balance of Checking: $1,200.00 as of today', 'New account Green Card: card, owing $75.00'])
    expect(banks.data.budget.accounts.list.at(-1)).toMatchObject({ name: 'Green Card', group: 'cards', balance: 75 })
    const sheet = pretend()
    sheet.settings.moneySource = 'sheet'
    expect((await money([{ kind: 'goal', name: 'X', amount: 5 }], { data: sheet })).wrong).toMatch(/spreadsheet/)
  })
  it('with other changes, one yes does all of it; never beside a question the planner asks', async () => {
    const d = desk(start, ON)
    await read(d, 'save_money', { items: [{ kind: 'income', name: 'Pat', amount: 50 }] })
    await read(d, 'propose_changes', { changes: [{ title: 'Thank Pat', day: '2027-03-04' }] })
    expect((await read(d, 'planner_command', { words: 'I paid the rent' })).wrong).toMatch(/already waits/)
    const { offer } = d.result()
    expect(offer.panel.rows).toHaveLength(2)
    const next = after(start, said('yes', start, offer).change)
    expect([next.tasks.at(-1).title, next.budget.transactions.at(-1).amount]).toEqual(['Thank Pat', 50])
  })
})

describe('The same by its own rules, without Claude', () => {
  const last = (...words) => {
    const talk = conversation()
    let out
    for (const w of words) out = talk.say(w)
    return { out, data: talk.data, talk }
  }
  it('things are added at once, and undone', () => {
    expect(last('New project: paint the fence by April 10').data.projects[0]).toMatchObject({ name: 'Paint the fence', targetDate: '2027-04-10' })
    expect(last('New project', 'the garden').data.projects[0].name).toBe('The garden')
    expect(last('Add The Long Walk to my reading list').data.books.items.at(-1)).toMatchObject({ title: 'The Long Walk', status: 'want' })
    expect(last('Add see the northern lights to my bucket list').data.travel.bucket[0].title).toBe('See the northern lights')
    expect(last('New morning routine: stretch, make coffee and journal').data.routines.at(-1)).toMatchObject({ timeOfDay: 'morning', steps: [{ title: 'Stretch' }, { title: 'Make coffee' }, { title: 'Journal' }] })
    for (const words of ['Plan a trip to Lisbon from June 3 to June 10', 'plan a trip to Lisbon June 3 to 10']) expect(last(words).data.travel.trips.at(-1)).toMatchObject({ name: 'Lisbon', destination: 'Lisbon', startDate: '2027-06-03', endDate: '2027-06-10' })
    const start = pretend()
    const { data } = last('Plan a trip to Lisbon from June 3 to June 10', 'undo that')
    expect(data.travel.trips).toHaveLength(start.travel.trips.length)
    expect(last('Add a recipe for chili').out.choices[0].view).toBe('recipes')
    expect(last('New project: paint the fence', 'New project: Paint the fence').out.say[0]).toMatch(/already a project/)
  })
  it('money is shown in full and saved after a yes', () => {
    const start = pretend()
    const bill = last('New bill: water, $40, due on the 5th')
    expect(bill.data.bills).toHaveLength(start.bills.length)
    expect(bill.out.show.join(' ')).toBe('New bill Water: $40.00, monthly, next due on Friday. Shall I save it?')
    expect(bill.out.say.join(' ')).toBe('New bill Water: monthly, next due on Friday. Shall I save it?')
    expect(last('Add a bill', 'Water', '$40', 'the 5th', 'yes').data.bills.at(-1)).toMatchObject({ name: 'Water', amount: 40, dueDate: '2027-03-05' })
    expect(last('new yearly bill: car tax $80 due June 1', 'yes').data.bills.at(-1)).toMatchObject({ amount: 80, dueDate: '2027-06-01', repeat: { unit: 'year' } })
    expect(last('I got $50 from Pat', 'yes').data.budget.transactions.at(-1)).toMatchObject({ type: 'income', amount: 50, description: 'Pat' })
    expect(last('I got paid', '$900', 'yes').data.budget.transactions.at(-1)).toMatchObject({ type: 'income', amount: 900 })
    expect(last('Move $50 to savings', 'Checking').out.say[0]).toMatch(/can’t move money/)
    expect(last('add $15 to my savings', 'new money', 'Pat', 'yes').data.budget.transactions.at(-1)).toMatchObject({ type: 'income', amount: 15, account: 'Savings' })
    expect(last('I want to save $600 for a bike by June', 'yes').data.budget.moneyPlans.goals.at(-1)).toMatchObject({ name: 'Bike', target: 600, targetMonth: '2027-06' })
    expect(last('Set my dining budget to $150', 'yes', 'undo that').data.budget).toEqual(start.budget)
    expect(last('My checking balance is $1,200', 'no').data.budget).toEqual(start.budget)
  })
})
