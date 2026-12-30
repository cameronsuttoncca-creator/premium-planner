// The Planner, Air Force and Life commands (Step 270): how phrases are understood, what they change, and undo.

import { describe, expect, it } from 'vitest'
import { changesBetween, makeChanges, takeBack } from './changes'
import { COMMANDS } from './commands'
import { NOW, TODAY, conversation, inPort, pretend } from './pretend'

const DAY = { today: TODAY, thu: '2027-03-04', fri: '2027-03-05', mon: '2027-03-08', tue: '2027-03-09' }
const said = (text, data) => conversation(data).say(text)
/** Say it all, one after the other: the last answer, and the planner after it. */
const talk = (lines, data) => {
  const t = conversation(data)
  const answers = lines.map((l) => t.say(l))
  return { out: answers.at(-1), answers, data: t.data, t }
}
const newest = (list) => list.at(-1)
const byId = (list, id) => list.find((x) => x.id === id)

describe('Understanding (Step 270)', () => {
  it('every example of every command is that command’s own', () => {
    for (const c of COMMANDS) {
      expect(typeof c.changes).toBe('boolean')
      for (const e of c.examples) {
        const lead = { 'Make it 7': ['Add gym at 6'], 'I got the milk': ['we need milk'] }[e] ?? []
        const { out } = talk([...lead, e])
        expect([e, out.id]).toEqual([e, c.id])
        if (out.change) expect([e, c.changes]).toEqual([e, true])
      }
    }
  })

  it.each([
    ['Remind me to call the bank tomorrow', 'add'],
    ['put stamps on my to-do list', 'add'],
    ['add dinner with Pat at 7', 'add'],
    ['add milk to my grocery list', 'grocery-add'],
    ['remember that Pat likes tea', 'add-note'],
    ['remember to buy milk', 'add'],
    ['laundry is done', 'finish'],
    ['I called the bank', 'finish'],
    ['mark laundry done', 'finish'],
    ['reschedule the dentist to Monday', 'move'],
    ['what is overdue?', 'late'],
    ['what do I have on Friday', 'day'],
    ['what’s my schedule for Friday', 'day'],
    ['what does Friday look like', 'day'],
    ['what’s for dinner on Friday', 'meal'],
    ['what’s on today', 'next'],
    ['what’s next', 'next'],
    ['what’s next to study', 'study'],
    ['what do I need to do today', 'next'],
    ['when is Pat’s birthday', 'when-is'],
    ['am I free tomorrow at noon', 'free'],
    ['when is my cruise', 'trip'],
    ['I finished the reading', 'finish'],
    ['how did I sleep', 'health'],
    ['how did I do today', 'evening'],
    ['open the job matcher', 'open'],
    ['open recipes', 'open'],
    ['show me my bills', 'open'],
    ['where is my passport', 'search'],
    ['hello', 'hello'],
    ['tell me a joke', null],
  ])('"%s" is %s', (text, id) => expect(said(text).id).toBe(id))
})

describe('Adding', () => {
  it('a task, with its day, time, length and repeat', () => {
    expect(newest(talk(['Add dentist Tuesday at 3']).data.tasks)).toMatchObject({ title: 'Dentist', dueDate: DAY.tue, time: '15:00', category: 'Personal' })
    expect(newest(talk(['remind me tomorrow at 9 to buy stamps']).data.tasks)).toMatchObject({ title: 'Buy stamps', dueDate: DAY.thu, time: '09:00' })
    expect(newest(talk(['add gym at 6 for 90 minutes']).data.tasks)).toMatchObject({ dueDate: TODAY, time: '18:00', duration: 90 })
    expect(newest(talk(['add trash every Monday']).data.tasks)).toMatchObject({ title: 'Trash', dueDate: DAY.mon, repeat: { unit: 'week', interval: 1 } })
    expect(newest(talk(['add 5 pm gym']).data.tasks)).toMatchObject({ title: 'Gym', time: '17:00' })
    expect(newest(talk(['add to my list', 'Buy stamps']).data.tasks).title).toBe('Buy stamps')
    expect(said('Add dentist Tuesday at 3').say).toEqual(['Dentist is on your list for Tuesday at 3 PM.'])
  })

  it('an event, when it says so', () => {
    expect(newest(talk(['Schedule lunch with Sam Friday at noon']).data.calendar.events)).toMatchObject({ title: 'Lunch with Sam', date: DAY.fri, time: '12:00' })
    expect(newest(talk(['add a meeting with Jo from 2 to 3:30 tomorrow']).data.calendar.events)).toMatchObject({ title: 'Meeting with Jo', date: DAY.thu, time: '14:00', endTime: '15:30' })
    expect(newest(talk(['add meeting notes']).data.tasks).title).toBe('Meeting notes')
    expect(newest(talk(['schedule a haircut Friday'], pretend({ calendar: null })).data.calendar.events).title).toBe('Haircut')
  })

  it('asks for what is missing, once, and "never mind" drops it', () => {
    const { answers, data } = talk(['schedule a haircut', 'Friday at 2'])
    expect(answers[0].say).toEqual(['What day is Haircut?'])
    expect(newest(data.calendar.events)).toMatchObject({ title: 'Haircut', date: DAY.fri, time: '14:00' })
    expect(newest(talk(['add a task', 'Buy stamps']).data.tasks).title).toBe('Buy stamps')
    const start = pretend()
    expect(talk(['add a task', 'never mind'], start).data).toBe(start)
    // Something else said instead of an answer is that, not the answer.
    expect(talk(['schedule a haircut', 'what’s next']).out.id).toBe('next')
  })

  it('asks which day when "next Friday" could be two', () => {
    const { answers, data } = talk(['add oil change next Friday', 'the one after'])
    expect(answers[0].choices.map((c) => c.label)).toEqual(['Friday, March 5', 'Friday, March 12'])
    expect(newest(data.tasks).dueDate).toBe('2027-03-12')
  })

  it('notes, dates and habits', () => {
    expect(newest(talk(['note that the filter is size 20']).data.notes).body).toBe('The filter is size 20')
    expect(newest(talk(['take a note', 'Pat likes tea']).data.notes).body).toBe('Pat likes tea')
    expect(newest(talk(['Mom’s birthday is on June 12']).data.dates)).toMatchObject({ title: "Mom's birthday", date: '2027-06-12', yearly: true, category: 'Birthday' })
    expect(newest(talk(['add an important date passport renewal', 'March 9 2028']).data.dates)).toMatchObject({ title: 'Passport renewal', date: '2028-03-09', yearly: false })
    expect(newest(talk(['new habit run 3 times a week']).data.habits)).toMatchObject({ name: 'Run', target: 3, period: 'week' })
  })

  it('money isn’t saved yet, and nothing is made of it by mistake', () => {
    const start = pretend()
    for (const text of ['I spent 20 dollars on lunch', 'add $20 for gas', 'add an expense of $5', 'add a bill']) {
      const { out, data } = talk([text], start)
      expect([text, out.id, data === start]).toEqual([text, 'money-later', true])
    }
    expect(talk(['I paid the rent'], start)).toMatchObject({ out: { choices: [{ view: 'bills' }] }, data: start })
    // An amount in a name is shown, never said.
    expect(talk(['add pay Sam $40 on Friday'], start).out.say[0]).toBe('Pay Sam an amount is on your list for Friday.')
  })
})

describe('"Make it 7": what was said before', () => {
  it('changes what was just added, moved or asked about', () => {
    expect(newest(talk(['add gym at 6', 'make it 7']).data.tasks)).toMatchObject({ dueDate: TODAY, time: '19:00' })
    expect(newest(talk(['add gym at six', 'make it seven']).data.tasks)).toMatchObject({ title: 'Gym', time: '19:00' })
    expect(newest(talk(['add gym at 6', 'make that Thursday']).data.tasks)).toMatchObject({ dueDate: DAY.thu, time: '18:00' })
    expect(newest(talk(['add gym at 6', 'make it an hour later']).data.tasks).time).toBe('19:00')
    expect(byId(talk(['when is the dentist', 'move it to Monday', 'make it 5']).data.calendar.events, 'Dentist')).toMatchObject({ date: DAY.mon, time: '17:00', endTime: '18:00' })
    expect(newest(talk(['add buy stamps', 'mark it done']).data.tasks).completed).toBe(true)
    expect(said('move it to Monday').say).toEqual(['What would you like me to move?'])
  })
})

describe('Moving', () => {
  it('tasks, and events with their length', () => {
    expect(byId(talk(['move the dentist to Monday']).data.calendar.events, 'Dentist')).toMatchObject({ date: DAY.mon, time: '15:00', endTime: '16:00' })
    expect(byId(talk(['move the dentist to Monday at 10']).data.calendar.events, 'Dentist')).toMatchObject({ date: DAY.mon, time: '10:00', endTime: '11:00' })
    expect(byId(talk(['push the dentist back a day']).data.calendar.events, 'Dentist').date).toBe('2027-03-06')
    expect(byId(talk(['move the tags to June 1']).data.dates, 'tags').date).toBe('2027-06-01')
    expect(byId(talk(['push gym by an hour']).data.tasks, 'Gym').time).toBe('19:00')
    expect(byId(talk(['move the dentist', 'Monday at 2']).data.calendar.events, 'Dentist')).toMatchObject({ date: DAY.mon, time: '14:00' })
  })

  it('asks which one when there are several', () => {
    for (const reply of ['the second one', 'Alex', 'Lunch with Alex, on Monday at 12 PM']) expect([reply, byId(talk(['move lunch to Tuesday', reply]).data.calendar.events, 'Lunch with Alex').date]).toEqual([reply, DAY.tue])
  })

  it('leaves repeating events and birthdays, and asks before moving a repeating task or several', () => {
    const start = pretend()
    for (const text of ['move book club to Friday', 'move Pat’s birthday to June 1', 'move the unicorn to Friday']) expect([text, talk([text], start).data === start]).toEqual([text, true])
    expect(talk(['move water the plants to Friday'], start).data).toBe(start)
    expect(byId(talk(['move water the plants to Friday', 'yes']).data.tasks, 'Water the plants').dueDate).toBe(DAY.fri)
    expect(talk(['move everything to tomorrow'], start).data).toBe(start)
    expect(talk(['move everything to tomorrow', 'no'], start).data).toBe(start)
    expect(talk(['move everything to tomorrow', 'yes']).data.tasks.map((t) => t.dueDate)).toEqual([DAY.thu, DAY.thu, DAY.thu, DAY.fri, TODAY, DAY.thu])
  })
})

describe('Finishing', () => {
  it('tasks, with the next one of a repeating task', () => {
    expect(byId(talk(['I finished the laundry']).data.tasks, 'Laundry').completed).toBe(true)
    const { out, data } = talk(['I watered the plants'])
    expect(out.say).toEqual(['Done.', 'Water the plants is ticked off.', 'The next one is on March 10.'])
    expect(data.tasks).toHaveLength(7)
  })

  it('habits by their count, books, and what’s already done', () => {
    const { answers, data } = talk(['I drank water', 'log drink water'])
    expect(answers.map((a) => a.say[0])).toEqual(['Drink water: that makes 1 of 8.', 'Drink water: that makes 2 of 8.'])
    expect(byId(data.habits, 'water').log).toEqual({ [TODAY]: 2 })
    expect(talk(['I did my stretches', 'I did my stretches']).out.say).toEqual(['Stretch is already ticked off.'])
    expect(byId(talk(['I finished Dune']).data.books.items, 'dune')).toMatchObject({ status: 'finished', progress: 100, finishedOn: TODAY })
    expect(talk(['I finished the unicorn']).out).toMatchObject({ say: ['I can’t find “the unicorn”.'], lookUp: 'the unicorn' })
  })

  it('never deletes', () => {
    const start = pretend()
    for (const text of ['delete the dentist', 'remove laundry', 'cancel the gym']) expect(talk([text], start)).toMatchObject({ out: { id: 'delete' }, data: start })
  })
})

describe('Asking about days', () => {
  it('a day, and a week', () => {
    const { say, panel } = said('What’s on tomorrow?')
    expect(say).toEqual(['Tomorrow you have 3 things, starting with Lunch with Pat at 12 PM.', 'Then Book club at 7 PM.', 'At any time: Call the bank.'])
    expect(panel.rows.map(([x]) => x)).toEqual(['Lunch with Pat', 'Book club', 'Call the bank'])
    expect(said('what do I have on Friday').say.at(-1)).toBe('Rent is due.')
    expect(said('what about Friday').say[0]).toBe('On Friday you have 2 things, starting with Dentist at 3 PM.')
    expect(said('what do I have next week').say[0]).toBe('You have 3 things next week.')
  })

  it('when you’re free', () => {
    expect(said('When am I free Thursday?').say).toEqual(['You are free tomorrow until 12 PM, from 1 PM to 7 PM and from 8 PM on.'])
    expect(said('am I free tomorrow at noon').say[0]).toBe('No, you have Lunch with Pat at 12 PM.')
    expect(said('am I free tomorrow at 2').say[0]).toBe('Yes, you are free tomorrow at 2 PM.')
    expect(said('when am I free this week').say[0]).toBe('This week, nothing has a time on Saturday.')
  })

  it('what’s late, with an offer to move it', () => {
    const { answers, data } = talk(['what’s late', 'yes'])
    expect(answers[0].say).toEqual(['Return the drill is late.', 'Shall I move it to today?'])
    expect(byId(data.tasks, 'Return the drill').dueDate).toBe(TODAY)
    expect(said('what’s late', pretend({ tasks: [] })).say).toEqual(['Nothing is late.'])
  })
})

describe('Air Force', () => {
  it('what to study, and ticking it off', () => {
    expect(said('What am I studying today?').say[0]).toBe('Today is Chapter 1 (read) and Chapter 2 (read), about 1 hour and 20 minutes.')
    expect(talk(['I finished chapter 1']).data.airforce.items.ch01.done).toBe(TODAY)
    const { out, data } = talk(['I read chapter 4'])
    expect(Object.keys(data.airforce.items.ch04.steps)).toEqual(['read1', 'read2'])
    expect(out.say[1]).toMatch(/^Next in chapter 4: read your study notes/)
    expect(said('what am I studying today', pretend({ airforce: null })).say[0]).toBe('Your Air Force plan isn’t set up yet.')
  })

  it('a chapter with questions needs its score', () => {
    const { answers, data } = talk(['I finished chapter 5', '12 of 15', '40'])
    expect(answers[0].change).toBeUndefined()
    expect(answers[1].say[0]).toBe('Chapter 5: Paragraph Comprehension has 45 questions.')
    expect(answers[2].say[0]).toBe('40 of 45, which is 89 percent.')
    expect(data.airforce.items.ch05).toMatchObject({ done: TODAY, right: 40, total: 45 })
    expect(talk(['I got 20 out of 45 on chapter 5']).out.say[1]).toMatch(/under 80 percent/)
    expect(talk(['I got 50 right on chapter 5']).data.airforce.items.ch05).toBeUndefined()
  })

  it('today’s workout: opened, and done by how it felt', () => {
    const tomorrow = () => conversation(pretend(), { now: new Date('2027-03-04T10:00:00') })
    expect(tomorrow().say('Open today’s workout')).toMatchObject({ go: 'airforce:workout' })
    const t = tomorrow()
    expect(t.say('I did my workout').choices.map((c) => c.label)).toEqual(['Easy', 'Good', 'Too hard'])
    t.say('it was good')
    expect(t.data.airforce.workouts[DAY.thu]).toMatchObject({ kind: 'main', week: 1, felt: 'good' })
    expect(t.say('I did my workout').say).toEqual(['Today’s workout is already in your plan as done.'])
    // With none planned it goes in the health log.
    expect(talk(['I did my workout']).data.health.entries[0]).toMatchObject({ date: TODAY, workoutDone: true })
  })

  it('jobs', () => {
    const { answers, data } = talk(['my electronics score is 62', 'my general score is 55', 'what jobs can I get', 'what do I need for cybersecurity'])
    expect(data.airforce.jobs.scores).toEqual({ E: 62, G: 55 })
    expect(answers[2].say[0]).toBe('Your scores meet the minimums for 34 of 110 jobs.')
    expect(answers[3].say).toEqual(['Cybersecurity needs Electronics 60; or Electronics 55, plus Cyber Test 60.', 'Your scores meet that.'])
    expect(said('can I be a firefighter').say[0]).toBe('Fire Protection needs General 57.')
    expect(said('open the job matcher').go).toBe('airforce:jobs')
    expect(said('when is my ASVAB').say[0]).toBe('Your ASVAB is on July 1, in 120 days.')
  })
})

describe('Life', () => {
  it('dinner: what it is, and planning it', () => {
    expect(said('What’s for dinner?').say).toEqual(['Dinner tonight is Lasagna.', 'It takes 1 hour and 15 minutes.'])
    expect(talk(['plan tacos for dinner Friday']).data.recipes.plan.fri.dinner.recipeId).toBe('tacos')
    const start = pretend()
    expect(talk(['set dinner tomorrow to pizza'], start)).toMatchObject({ out: { say: ['Dinner tomorrow is already Leftovers.', 'Shall I make it Pizza?'] }, data: start })
    expect(talk(['set dinner tomorrow to pizza', 'yes']).data.recipes.plan.thu.dinner.text).toBe('Pizza')
  })

  it('reads a recipe step by step, and keeps its place', () => {
    const { answers } = talk(['read me the lasagna recipe', 'next', 'what time is it', 'next', 'back', 'repeat', 'step 3', 'next', 'next'])
    expect(answers.map((a) => a.say[0])).toEqual(['Lasagna: 3 ingredients and 3 steps, about 1 hour and 15 minutes.', 'Step 1 of 3.', 'It is 10:00 AM.', 'Step 2 of 3.', 'Step 1 of 3.', 'Step 1 of 3.', 'Step 3 of 3.', 'That was the last step of Lasagna.', 'Next is Gym, at 6 PM.'])
  })

  it('groceries', () => {
    const list = (lines) => talk(lines).data.recipes.grocery.map((g) => [g.text, g.done])
    expect(list(['add milk and eggs to my grocery list', 'I got the milk', 'add eggs to the grocery list'])).toEqual([['Milk', true], ['Eggs', false]])
    expect(list(['we need mac and cheese, bread and butter'])).toEqual([['Mac and cheese', false], ['Bread', false], ['Butter', false]])
    expect(list(['add the lasagna ingredients to my grocery list'])).toHaveLength(3)
    expect(newest(talk(['we need milk'], pretend({ recipes: undefined })).data.recipes.grocery).text).toBe('Milk')
  })

  it('only shopping goes on the grocery list', () => {
    const start = pretend()
    for (const text of ['I need a haircut', 'we need to talk', 'I need help']) expect([text, talk([text], start).data === start]).toEqual([text, true])
  })

  it('the health log, keeping what else is there', () => {
    const { data } = talk(['I slept from 11 to 6:30', 'I ran 2 miles in 19:40', 'I did 40 push-ups', 'my energy is 7', 'I weigh 180'])
    expect(data.health.entries).toHaveLength(1)
    expect(data.health.entries[0]).toMatchObject({ bedtime: '23:00', wake: '06:30', runMiles: 2, runSeconds: 1180, pushups: 40, energy: 7, weight: 180 })
    expect(talk(['I slept 7 hours', 'at 6:30']).data.health.entries[0]).toMatchObject({ bedtime: '23:30', wake: '06:30' })
    expect(talk(['I slept from 11 to 6:30', 'how did I sleep']).out.say[0]).toBe('You slept 7 hours and 30 minutes.')
  })

  it('books', () => {
    expect(byId(talk(['I’m on page 120 of 300']).data.books.items, 'dune').progress).toBe(40)
    expect(byId(talk(['I’m on page 120', '300']).data.books.items, 'dune').progress).toBe(40)
    expect(talk(['I read today']).data.books.days).toEqual([TODAY])
  })

  it('trips, and when you’re due aboard by the ship’s clock', () => {
    expect(said('When is my next trip?').say).toEqual(['Sample Cruise is on April 12, in 40 days.', 'It lasts 8 days.'])
    expect(said('When do I need to be back aboard?').say[0]).toBe('You are on dry land today.')
    expect(said('When do I need to be back aboard?', inPort()).say).toEqual(['You have 6 hours and 30 minutes. Be aboard by 4:30 PM, ship’s time.', 'By the ship’s clock it is 10:00 AM.'])
    expect(said('What’s the port plan?', inPort()).say).toEqual(['Today is Nassau, arriving at 8:00 AM.', 'The plan: Snorkeling at 11:00 AM.', 'Be aboard by 4:30 PM, ship’s time.'])
    expect(said('what’s the port tomorrow', inPort()).say).toEqual(['Thursday, March 4 is a day at sea.'])
    const late = conversation(inPort(), { now: new Date('2027-03-03T16:45:00') })
    expect(late.say('how long until I’m due aboard').say[0]).toBe('You were due aboard at 4:30 PM, ship’s time.')
  })
})

describe('Undo', () => {
  const CHANGES = [
    ['Add dentist Tuesday at 3'], ['Schedule lunch with Sam Friday at noon'], ['note that it works'], ['Mom’s birthday is on June 12'], ['new habit: stretch every day'],
    ['move the dentist to Monday'], ['move the drill to Friday'], ['move the tags to June 1'], ['move water the plants to Friday', 'yes'], ['move everything to tomorrow', 'yes'], ['what’s late', 'yes'],
    ['I finished the laundry'], ['I watered the plants'], ['I did my stretches'], ['I finished Dune'], ['I finished the tags'],
    ['I finished chapter 1'], ['I read chapter 4'], ['I got 40 of 45 on chapter 5'], ['my electronics score is 62'], ['I did my workout'],
    ['plan tacos for dinner Friday'], ['set dinner tomorrow to pizza', 'yes'], ['we need milk and eggs'], ['add the lasagna ingredients to my grocery list'],
    ['I slept from 11 to 6:30'], ['I ran 2 miles in 19:40'], ['I’m on page 120 of 300'], ['I read today'],
  ]
  it.each(CHANGES)('"%s": says what changed, loses nothing, and goes back exactly', (...lines) => {
    const start = pretend()
    const { t, out } = talk(lines, start)
    expect(out.change).toBeTruthy()
    expect(out.say.join(' ').length).toBeGreaterThan(5)
    expect(t.data).not.toEqual(start)
    for (const list of ['tasks', 'notes', 'dates', 'habits']) expect(t.data[list].length).toBeGreaterThanOrEqual(start[list].length)
    expect(t.data.calendar.events.length).toBeGreaterThanOrEqual(start.calendar.events.length)
    expect(t.data.bills).toBe(start.bills)
    expect(t.say('undo that').say[0]).toBe('As you were.')
    expect(t.data).toEqual(start)
  })

  it('one after the other, and only what is still as it was left', () => {
    const { t } = talk(['add gym at 6', 'make it 7', 'I finished the laundry'])
    t.data = { ...t.data, tasks: t.data.tasks.map((x) => (x.id === 'Laundry' ? { ...x, title: 'Laundry and ironing' } : x)) }
    expect(t.say('undo that').say[1]).toBe('Gym is back today at 6 PM.')
    expect(byId(t.data.tasks, 'Laundry').completed).toBe(true)
    expect(t.say('undo that').say[1]).toBe('Gym is off your list.')
    expect(t.say('undo that').say[0]).toBe('There is nothing of mine to undo.')
  })

  it('says so when some of it was changed since', () => {
    const { t } = talk(['move everything to tomorrow', 'yes'])
    t.data = { ...t.data, tasks: t.data.tasks.map((x) => (x.id === 'Laundry' ? { ...x, dueDate: DAY.tue } : x)) }
    expect(t.say('undo that').say.at(-1)).toBe('Some of it was changed since, so I left that alone.')
    expect([byId(t.data.tasks, 'Laundry').dueDate, byId(t.data.tasks, 'Gym').dueDate]).toEqual([DAY.tue, TODAY])
  })

  it('a change made on another device meanwhile stays', () => {
    const before = pretend()
    const after = { ...before, notes: [{ id: 'n', body: 'new' }], recipes: { ...before.recipes, grocery: [{ id: 'g', text: 'Milk' }] } }
    const changes = changesBetween(before, after)
    expect(changes.map((c) => c.path)).toEqual([['notes', '#n'], ['recipes', 'grocery', '#g']])
    const elsewhere = { ...before, notes: [{ id: 'm', body: 'other' }] }
    const made = makeChanges(elsewhere, changes)
    expect(made.notes.map((n) => n.id)).toEqual(['m', 'n'])
    expect(makeChanges(made, takeBack(made, changes)).notes).toEqual(elsewhere.notes)
  })
})

it('the made-up planner is on a Wednesday', () => expect([NOW.getDay(), TODAY]).toEqual([3, '2027-03-03']))
