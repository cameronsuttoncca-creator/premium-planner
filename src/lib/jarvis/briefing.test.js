import { describe, expect, it } from 'vitest'
import { newAirforce } from '../airforce'
import { createHabit } from '../habits'
import { moveTasks, undoable } from '../planner'
import { eveningWrapUp, morningBriefing, movedWords, studyWords } from './briefing'
import { answer } from './commands'
import { DEFAULTS, cleanPrefs } from './prefs'

const TODAY = '2027-03-03' // a Wednesday
const TOMORROW = '2027-03-04'
const MORNING = new Date(2027, 2, 3, 7, 30)
const EVENING = new Date(2027, 2, 3, 20, 0)
const ALL = DEFAULTS.parts
const task = (title, more = {}) => ({ id: title, title, dueDate: TODAY, time: null, duration: null, completed: false, status: 'todo', priority: 'medium', repeat: null, ...more })
const event = (title, more = {}) => ({ id: title, title, date: TODAY, endDate: null, time: null, endTime: null, category: 'c', repeat: null, skip: [], ...more })
const bill = (name, more = {}) => ({ id: name, name, dueDate: TODAY, amount: 1200, repeat: null, autopay: false, done: false, payments: [], ...more })
const habit = (name, more = {}) => ({ ...createHabit({ name, period: 'day', target: 1 }), ...more })
const planner = ({ events = [], ...more } = {}) => ({ tasks: [], calendar: { events, categories: [{ id: 'c', name: 'Made up', color: '#000000' }] }, dates: [], bills: [], habits: [], routines: [], airforce: null, travel: { trips: [] }, ...more })
const morning = (more, parts = ALL, now = MORNING) => morningBriefing(planner(more), now, parts)
const evening = (more, parts = ALL, now = EVENING) => eveningWrapUp(planner(more), now, parts)
const group = (out, id) => out.panel?.groups.find((g) => g.id === id)?.rows

describe('The morning briefing (Step 269)', () => {
  it('leads with what’s late, then the day, money, dates and habits, and points at the list as it goes', () => {
    const out = morning({
      tasks: [task('Return library books', { dueDate: '2027-03-01' }), task('Call the vet', { time: '16:30' }), task('Water the plants'), task('Parcel', { status: 'waiting' })],
      events: [event('Dentist', { time: '09:00' }), event('Blue card payment due'), event('Book club')],
      bills: [bill('Rent'), bill('Internet', { dueDate: TOMORROW, amount: 50, autopay: true }), bill('Next month', { dueDate: '2027-04-01' })],
      habits: [habit('Read'), habit('Stretch', { log: { [TODAY]: 1 } })],
      dates: [{ id: 'd', title: 'Pat’s birthday', date: '2027-03-06', remindDays: 14, done: false }],
      travel: { trips: [{ id: 't', name: 'Lighthouse cruise', status: 'booked', startDate: '2027-03-23', endDate: '2027-03-28' }] },
    })
    expect(out.say).toEqual([
      'Good morning.',
      'It is Wednesday, March 3.',
      'Return library books is late.',
      'You have 4 things today, starting with Dentist at 9 AM.',
      'At any time: Book club and Water the plants.',
      'Rent is due today.',
      'Internet is due tomorrow.',
      'On your money calendar today: Blue card payment due.',
      'Pat’s birthday is in 3 days.',
      'Lighthouse cruise is in 20 days.',
      'Habits for today: Read.',
    ])
    expect(out.about).toEqual([null, null, 'late', 'today', 'today', 'money', 'money', 'money', 'dates', 'dates', 'habits'])
    expect(group(out, 'late')).toEqual([['Return library books', 'since Mar 1']])
    expect(group(out, 'today')).toEqual([['Dentist', '9:00 AM'], ['Call the vet', '4:30 PM'], ['Book club', ''], ['Water the plants', '']])
    expect(group(out, 'money')).toEqual([['Rent', 'today · $1,200.00'], ['Internet', 'tomorrow · $50.00 · autopay'], ['Blue card payment due', 'today']])
    for (const id of out.about.filter(Boolean)) expect(group(out, id)).toBeTruthy()
  })

  it('is short when there is little to say, and skips what is empty', () => {
    expect(morning({})).toEqual({ say: ['Good morning.', 'It is Wednesday, March 3.', 'Nothing is planned for today.'], about: [null, null, 'today'], panel: null })
    expect(morning({ events: [event('Dentist', { time: '09:00' })] }).say.at(-1)).toBe('Today you have Dentist at 9 AM.')
    expect(morning({ tasks: [task('Laundry')] }).say.at(-1)).toBe('Today you have Laundry.')
    expect(morning({ events: [event('Dentist', { time: '09:00' })] }, ALL, new Date(2027, 2, 3, 13, 0)).say).toEqual(['Good afternoon.', 'It is Wednesday, March 3.', 'Nothing is planned for today.'])
  })

  it('tells only the parts you chose', () => {
    const data = { tasks: [task('Laundry')], bills: [bill('Rent')], habits: [habit('Read')] }
    expect(morning(data, ['money']).say.slice(2)).toEqual(['Rent is due today.'])
    expect(morning(data, ['habits', 'tasks']).panel.groups.map((g) => g.id)).toEqual(['today', 'habits'])
    expect(morning(data, []).say).toHaveLength(2)
    expect(cleanPrefs({ parts: ['dates', 'gossip', 'money'] }).parts).toEqual(['money', 'dates'])
  })

  it('never says an amount', () => {
    const out = morning({ tasks: [task('Send Pat $1,250')], bills: [bill('Rent')], paychecks: { months: { '2027-03': { checks: [{ id: 'c', name: 'Pay', date: '2027-03-05', projected: 900, actual: 0, lines: [] }] } } } })
    expect(out.say.join(' ')).not.toMatch(/\$|1,?2[05]0|900/)
    expect(out.say).toContain('Payday is on Friday.')
    expect(group(out, 'money').at(-1)).toEqual(['Payday', 'in 2 days · $900.00'])
  })

  it('late bills are told, but not ones that pay themselves; a payday on the calendar isn’t a bill', () => {
    const out = morning({ bills: [bill('Water', { dueDate: '2027-02-27' }), bill('Phone', { dueDate: '2027-02-27', autopay: true })], events: [event('Payday', { date: TOMORROW })] })
    expect(out.say.slice(3)).toEqual(['Water is overdue.', 'Payday is tomorrow.'])
  })

  it('stays under 45 seconds however full the day is, and says there is more', () => {
    const long = 'A made-up task with a really long name that goes on and on for quite some time, as they do'
    const many = (n, make) => Array.from({ length: n }, (_, i) => make(i))
    const out = morning({
      tasks: [...many(6, (i) => task(`${long} ${i}`, { dueDate: '2027-03-01' })), ...many(9, (i) => task(`${long} today ${i}`)), task(`${long} later`, { time: '18:00' })],
      bills: many(5, (i) => bill(`${long} bill ${i}`)),
      habits: many(8, (i) => habit(`Habit ${i}`)),
      dates: many(4, (i) => ({ id: `d${i}`, title: `${long} date ${i}`, date: '2027-03-06', remindDays: 14, done: false })),
      airforce: { ...newAirforce(), start: TODAY },
    })
    expect(out.say.join(' ').split(/\s+/).length).toBeLessThan(115)
    expect(out.say.at(-1)).toBe('The rest is on the list.')
    expect(out.about).toHaveLength(out.say.length)
    expect(group(out, 'habits')).toHaveLength(8)
  })

  it('says today’s study and workout in words, and a workout from the Health page when there is no plan', () => {
    const out = morning({ airforce: { ...newAirforce(), start: TODAY } })
    const line = out.say.find((s) => s.startsWith('For training'))
    expect(line).toMatch(/^For training: Chapter \d+/)
    expect(line).not.toMatch(/Ch \d|\+/)
    expect(['Ch 5: read, notes, problems', 'Ch 29–30: read', 'Workout: run + strength', 'Workout: lighter day', 'Fitness check'].map(studyWords)).toEqual(['Chapter 5 (read, notes and problems)', 'Chapters 29 to 30 (read)', 'the run and strength workout', 'the lighter workout', 'Fitness check'])
    const days = Array.from({ length: 7 }, (_, i) => ({ title: i === 2 ? 'Legs' : 'Rest', run: '', exercises: i === 2 ? ['Squats'] : [] }))
    expect(morning({ health: { workout: { enabled: true, days } } }).say.at(-1)).toBe('For training: the legs workout.')
  })
})

describe('The evening wrap-up (Step 269)', () => {
  const done = (title) => task(title, { completed: true, completedAt: new Date(2027, 2, 3, 12, 0).toISOString() })

  it('what got done, what didn’t, tomorrow’s first thing, and an offer to move the rest', () => {
    const out = evening({
      tasks: [done('Call the vet'), task('Laundry'), task('Old form', { dueDate: '2027-02-20' }), task('Gym', { dueDate: TOMORROW, time: '10:00' })],
      events: [event('Haircut', { date: TOMORROW, time: '08:30' })],
      habits: [habit('Read'), habit('Stretch', { log: { [TODAY]: 1 } })],
    })
    expect(out.say).toEqual(['Good evening.', 'You finished Call the vet today.', 'Habits still open: Read.', 'Tomorrow starts with Haircut at 8:30 AM.', '2 tasks are left: Old form and Laundry.', 'Shall I move them to tomorrow?'])
    expect(out.offer).toEqual([
      { id: 'Old form', title: 'Old form', from: '2027-02-20', to: TOMORROW },
      { id: 'Laundry', title: 'Laundry', from: TODAY, to: TOMORROW },
    ])
    expect(group(out, 'done')).toEqual([['Call the vet', '✓']])
  })

  it('leaves alone what repeats, what waits, and what is still to come tonight', () => {
    const repeat = { unit: 'week', interval: 1 }
    const out = evening({ tasks: [task('Water the plants', { repeat }), task('Laundry'), task('Parcel', { status: 'waiting' }), task('Film', { time: '21:00' })] })
    expect(out.say.slice(-3)).toEqual(['Still to come tonight: Film at 9 PM.', '2 tasks are left: Water the plants and Laundry.', 'Shall I move Laundry to tomorrow?'])
    expect(out.offer.map((m) => m.id)).toEqual(['Laundry'])
    const only = evening({ tasks: [task('Water the plants', { repeat: { unit: 'day', interval: 1 } })] })
    expect(only.offer).toBeUndefined()
    expect(only.say.at(-1)).toBe('1 task is left: Water the plants.')
    expect(evening({ tasks: [task('Laundry')] }).say.at(-1)).toBe('Shall I move it to tomorrow?')
  })

  it('a clear evening', () => {
    expect(evening({ tasks: [done('Laundry')] }).say).toEqual(['Good evening.', 'You finished Laundry today.', 'Tomorrow has no tasks or events yet.', 'Nothing is left. A tidy finish.'])
    expect(evening({ habits: [habit('Read', { log: { [TODAY]: 1 } })] }, ['habits']).say).toEqual(['Good evening.', 'Your habits are all done.'])
  })
})

describe('Asking for them, and moving what is left', () => {
  const data = planner({ tasks: [task('Laundry'), task('Old form', { dueDate: '2027-02-20' })] })
  const ask = (text, more = {}) => answer(text, { data, now: EVENING, places: [], name: 'Sir', parts: ALL, offer: null, last: null, ...more })

  it.each([
    ['Good morning, Jarvis', 'morning'],
    ['Good afternoon', 'morning'],
    ['give me my morning briefing', 'morning'],
    ['brief me', 'morning'],
    ['What does my day look like?', 'morning'],
    ['Wrap up my day', 'evening'],
    ['good evening', 'evening'],
    ['let’s wrap up', 'evening'],
    ['evening wrap-up', 'evening'],
    ['How did I do today?', 'evening'],
    ['what did I get done today', 'evening'],
    ['Undo that', 'undo'],
    ['good night', 'close'],
    ['what’s next', 'next'],
  ])('"%s" is %s', (text, id) => expect(ask(text).id).toBe(id))

  it('greets you by what it calls you', () => {
    expect(ask('good morning').say[0]).toBe('Good evening, Sir.')
    expect(ask('wrap up').say[0]).toBe('Good evening, Sir.')
  })

  it('only moves them on a yes right after the question', () => {
    const { offer } = ask('wrap up my day')
    for (const yes of ['yes', 'Yes please', 'sure', 'go ahead', 'do it', 'Yes, move them', 'move them to tomorrow', 'okay']) expect([yes, ask(yes, { offer }).change?.moves]).toEqual([yes, offer])
    for (const no of ['no', 'No thanks', 'leave them', 'No, leave them', 'not now']) expect([no, ask(no, { offer }).id]).toEqual([no, 'decline'])
    for (const other of ['yes', 'move them']) expect(ask(other).change).toBeUndefined()
    expect(ask('what’s next', { offer }).change).toBeUndefined()
  })

  it('moves them, and "undo that" puts every one back where it was', () => {
    const { offer } = ask('wrap up my day')
    const { change, say } = ask('yes', { offer })
    expect(say).toEqual(['Done, Sir.', 'Old form and Laundry are on tomorrow’s list.'])
    const moved = moveTasks(data.tasks, change.moves)
    expect(moved.map((t) => t.dueDate)).toEqual([TOMORROW, TOMORROW])
    const back = ask('undo that', { last: undoable(moved, change.moves) })
    expect(back.say).toEqual(['As you were, Sir.', 'Old form and Laundry are back where they were.'])
    expect(moveTasks(moved, back.undo.map((m) => ({ id: m.id, from: m.to, to: m.from }))).map((t) => t.dueDate)).toEqual([TODAY, '2027-02-20'])
    expect(ask('undo that')).toMatchObject({ say: ['There is nothing of mine to undo, Sir.'] })
  })

  it('undo leaves alone what you changed since', () => {
    const moves = [{ id: 'Laundry', title: 'Laundry', from: TODAY, to: TOMORROW }, { id: 'Old form', title: 'Old form', from: '2027-02-20', to: TOMORROW }]
    const since = moveTasks(data.tasks, moves).map((t) => (t.id === 'Laundry' ? { ...t, dueDate: '2027-03-09' } : t))
    expect(undoable(since, moves).map((m) => m.id)).toEqual(['Old form'])
    expect(movedWords(undoable(since, moves)).back[1]).toBe('Old form is back where it was.')
    expect(moveTasks(since, [{ id: 'Laundry', from: TOMORROW, to: TODAY }])).toEqual(since)
    expect(undoable([], moves)).toEqual([])
  })
})
