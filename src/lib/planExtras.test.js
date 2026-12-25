import { describe, expect, it } from 'vitest'
import { agendaList, moneyByDay, tripDates, googleItems, isMoneyEvent, isMoneyCalendar, isMoneyTask, moneyTasksByDay } from './planExtras'
import { countdownGroups } from './upcoming'

const TODAY = '2026-12-23' // a Wednesday
const bills = [
  { id: 'r', name: 'Rent', dueDate: '2026-12-28', amount: 950, repeat: { unit: 'month', interval: 1 }, payments: [{ paidOn: '2026-11-28', amount: 940 }] },
  { id: 'p', name: 'Power', dueDate: '2026-12-18', amount: 60, payments: [] },
  { id: 'a', name: 'Phone', dueDate: '2026-12-24', amount: 40, autopay: true, payments: [] },
  { id: 'x', name: 'Finished', dueDate: '2026-12-24', amount: 5, done: true, payments: [] },
]
const paychecks = {
  months: {
    '2026-12': {
      checks: [
        { id: 'c1', name: 'Paycheck 1', date: '2026-12-11', projected: 1400, actual: 1450 },
        { id: 'c2', name: 'Paycheck 2', date: '2026-12-18', projected: 1400, actual: 0 },
        { id: 'c3', name: 'Paycheck 3', date: '2026-12-25', projected: 1400, actual: 0 },
      ],
    },
  },
}
const travel = {
  trips: [
    { id: 't', name: 'Cabin', destination: 'Hood', startDate: '2026-12-30', endDate: '2027-01-02', status: 'booked' },
    { id: 'no', name: 'Off', startDate: '2026-12-29', endDate: null, status: 'cancelled' },
    { id: 'un', name: 'Someday', startDate: null, endDate: null, status: 'idea' },
  ],
}

describe('bills and paydays by day', () => {
  it('puts due, late, repeating and paid bills on their days across months', () => {
    const map = moneyByDay({ bills }, '2026-11-23', '2027-01-31', TODAY)
    expect(Object.keys(map).sort()).toEqual(['2026-11-28', '2026-12-18', '2026-12-24', '2026-12-28', '2027-01-28'])
    expect(map['2026-11-28']).toMatchObject([{ kind: 'bill', title: 'Rent', amount: 940, paid: true, late: false }])
    expect(map['2026-12-18']).toMatchObject([{ title: 'Power', paid: false, late: true }])
    expect(map['2026-12-24']).toMatchObject([{ title: 'Phone', autopay: true, late: false }])
    expect(map['2027-01-28']).toMatchObject([{ title: 'Rent', amount: 950 }])
  })

  it('shows what came in, and paychecks still to come; a missed one is left out', () => {
    const map = moneyByDay({ paychecks }, '2026-12-01', '2026-12-31', TODAY)
    expect(map).toEqual({
      '2026-12-11': [{ kind: 'payday', id: 'pay-c1@2026-12-11', title: 'Paycheck 1', amount: 1450, planned: false }],
      '2026-12-25': [{ kind: 'payday', id: 'pay-c3@2026-12-25', title: 'Paycheck 3', amount: 1400, planned: true }],
    })
  })

  it('stays inside the days asked for, and is empty with no money data', () => {
    expect(Object.keys(moneyByDay({ bills, paychecks }, '2026-12-24', '2026-12-25', TODAY))).toHaveLength(2)
    expect(moneyByDay({}, '2026-12-01', '2026-12-31', TODAY)).toEqual({})
    expect(moneyByDay({ bills: [], paychecks: { months: {} } }, '2026-12-01', '2026-12-31', TODAY)).toEqual({})
  })
})

describe('trips on the calendar', () => {
  it('keeps trips with dates, not cancelled ones', () => {
    expect(tripDates(travel)).toEqual([{ id: 'trip-t', kind: 'trip', title: 'Cabin', category: 'Hood', date: '2026-12-30', endDate: '2027-01-02' }])
    expect(tripDates(null)).toEqual([])
  })
})

describe('the Agenda list', () => {
  const tasks = [
    { id: '1', title: 'Call', dueDate: '2026-12-24' },
    { id: '2', title: 'Far', dueDate: '2027-06-01' },
  ]
  const dates = [{ id: 'd', title: 'Christmas', date: '2026-12-25' }]
  const input = { bills, paychecks, dates, travel }
  const shape = (list) => list.map((g) => [g.id, g.tasks.length, g.days.map((d) => `${d.key}: ${[...d.tasks, ...d.extras].map((x) => x.title).join(', ')}`)])

  it('puts everything on its day, a trip once, and only the next 30 days of what is not a task', () => {
    expect(shape(agendaList(countdownGroups(tasks, TODAY), input, TODAY))).toEqual([
      ['week', 1, ['2026-12-24: Call, Phone', '2026-12-25: Christmas, Paycheck 3']],
      ['next', 0, ['2026-12-28: Rent', '2026-12-30: Cabin']],
      ['later', 1, ['2027-06-01: Far']],
    ])
  })

  it('leaves out hidden kinds, and the groups they leave empty', () => {
    expect(shape(agendaList(countdownGroups(tasks, TODAY), input, TODAY, new Set(['task', 'bill', 'trip', 'date'])))).toEqual([['week', 0, ['2026-12-25: Paycheck 3']]])
    expect(agendaList([], {}, TODAY)).toEqual([])
  })
})

describe('Google events on the Calendar (Step 219)', () => {
  it("take their calendar's name and colour, and all-day ones have no time", () => {
    const byDay = {
      '2026-12-09': [
        { id: 'a', calendarId: 'work', title: 'Meeting', allDay: false, time: '8am' },
        { id: 'b', calendarId: 'gone', title: 'Holiday', allDay: true, time: null },
      ],
    }
    const items = googleItems(byDay, [{ id: 'work', name: 'Work', color: '#123456' }])['2026-12-09']
    expect(items[0]).toMatchObject({ kind: 'event', title: 'Meeting', time: '8am', category: 'Work', color: '#123456' })
    expect(items[1]).toMatchObject({ time: null, category: null, color: null })
  })
})

describe('isMoneyEvent (Step 223)', () => {
  it('knows money events by their names', () => {
    for (const t of ['Test Card Statement Closes', 'Test Power statement posts', 'Test Card autopay', 'Payment due', 'Payday', 'Rent due']) expect(isMoneyEvent(t), t).toBe(true)
    for (const t of ['Test dentist', 'Project due', 'Library card pickup', 'Write personal statement', '', null]) expect(isMoneyEvent(t), String(t)).toBe(false)
  })
  it('and by the calendar they are on, whatever their title (Step 224)', () => {
    for (const n of ['Credit Card Due Dates', 'Bills/Subscriptions Due Dates', 'Paycheck', 'Finances']) expect(isMoneyCalendar(n), n).toBe(true)
    for (const n of ['Other', 'Work', 'Bill’s shifts', 'Project due dates', 'Birthdays', '', null]) expect(isMoneyCalendar(n), String(n)).toBe(false)
    const byDay = { '2026-12-09': [{ id: 'a', calendarId: 'c', title: 'Test Card', allDay: true }, { id: 'b', calendarId: 'w', title: 'Test Card', allDay: true }] }
    const items = googleItems(byDay, [{ id: 'c', name: 'Credit Card Due Dates' }, { id: 'w', name: 'Work' }])['2026-12-09']
    expect(items.map((x) => x.money)).toEqual([true, false])
  })
})

describe('isMoneyTask (Step 231)', () => {
  it('knows a task about money by its name or the Finance category', () => {
    for (const title of ['Log monthly interest payments on planner', 'Pay rent', 'Test Card payment', 'Review the budget', 'File taxes', 'Call about the credit card'])
      expect(isMoneyTask({ title, category: 'personal' }), title).toBe(true)
    expect(isMoneyTask({ title: 'Update the sheet', category: 'finance' })).toBe(true)
    for (const title of ['Pay attention to the mailbox', 'Pay a visit to Grandma', 'Places of interest', 'Buy groceries', 'Write personal statement', 'Repay a favor', ''])
      expect(isMoneyTask({ title, category: 'personal' }), title).toBe(false)
  })
})

describe('moneyTasksByDay (Step 233)', () => {
  const task = (id, title, f) => ({ id, title, category: 'personal', status: 'todo', completed: false, priority: 'medium', dueDate: '2026-12-24', ...f })
  const categories = new Map([['finance', { label: 'Finance' }], ['mine', { label: 'Test bills' }], ['personal', { label: 'Personal' }]])
  it('has every money task on its day: Finance, a category named for money, a money name; done, late and repeating ones too', () => {
    const tasks = [
      task('a', 'Update the sheet', { category: 'finance', time: '09:00' }),
      task('b', 'Call the office', { category: 'mine' }),
      task('c', 'Pay rent', { completed: true, status: 'done' }),
      task('d', 'Water plants'),
      task('e', 'Check savings', { category: 'finance', dueDate: '2026-12-20' }),
      task('f', 'Move savings', { category: 'finance', dueDate: '2026-12-28', repeat: { unit: 'week', interval: 1, anchorDay: null } }),
    ]
    const map = moneyTasksByDay(tasks, categories, '2026-12-01', '2027-01-10', TODAY)
    expect(map['2026-12-24'].map((t) => t.id).sort()).toEqual(['a', 'b', 'c'])
    expect(map['2026-12-24'].at(-1)).toMatchObject({ id: 'c', done: true })
    expect(map['2026-12-20'][0]).toMatchObject({ id: 'e', late: true })
    expect(map['2026-12-28'][0].preview).toBe(false)
    expect(map['2027-01-04'][0]).toMatchObject({ preview: true, done: false })
    // Exactly what No money leaves out.
    const left = tasks.filter((t) => !isMoneyTask(t, categories.get(t.category).label)).map((t) => t.id)
    expect(left).toEqual(['d'])
  })
})
