// Automatic checks for the Dashboard. Run with: npm test

import { describe, expect, it } from 'vitest'
import { agendaAhead, clockKey, completedPerDay, streak, upNext, waitingTasks, weekSummary } from './dashboard'
import { createTask } from './tasks'

const TODAY = '2026-12-03' // Thursday
const task = (o) => ({ ...createTask({ title: o.title ?? o.id, ...o }), ...o })
const doneOn = (id, key) => task({ id, completed: true, completedAt: new Date(`${key}T12:00:00`).toISOString() })

describe('up next', () => {
  const tasks = [
    task({ id: 'early', dueDate: TODAY, time: '07:00', duration: 60 }),
    task({ id: 'noon', dueDate: TODAY, time: '12:00' }),
    task({ id: 'evening', dueDate: TODAY, time: '19:30', duration: 30 }),
    task({ id: 'waiting', dueDate: TODAY, time: '08:00', status: 'waiting' }),
    task({ id: 'tomorrow', dueDate: '2026-12-04', time: '06:00' }),
  ]
  it('shows the next task that has not started', () => {
    expect(upNext(tasks, TODAY, '09:00')).toMatchObject({ task: { id: 'noon' }, now: false })
    expect(upNext(tasks, TODAY, '06:00').task.id).toBe('early')
  })
  it('shows a task that is happening right now', () => {
    expect(upNext(tasks, TODAY, '07:30')).toMatchObject({ task: { id: 'early' }, now: true })
  })
  it('returns nothing when the day is over, and skips Waiting tasks', () => {
    expect(upNext(tasks, TODAY, '20:15')).toBeNull()
    expect(upNext(tasks, TODAY, '07:59').task.id).toBe('early')
  })
  it('formats the clock', () => {
    expect(clockKey(new Date(2026, 11, 3, 9, 5))).toBe('09:05')
  })
})

describe('this week', () => {
  it('counts open, done and planned per day, including repeat previews', () => {
    const tasks = [
      task({ id: 'a', dueDate: TODAY, duration: 30 }),
      task({ id: 'b', dueDate: TODAY, completed: true, completedAt: 'x', duration: 60 }),
      task({ id: 'r', dueDate: '2026-12-01', repeat: { unit: 'day', interval: 2 }, duration: 15 }),
    ]
    const week = weekSummary(tasks, TODAY)
    expect(week.map((d) => d.key)[0]).toBe('2026-11-30')
    const thu = week.find((d) => d.key === TODAY)
    // the every-2-days task is real on Tue (overdue) and previews on Thu and Sat
    expect(thu).toMatchObject({ open: 2, done: 1, planned: 105 })
    expect(week.find((d) => d.key === '2026-12-05')).toMatchObject({ open: 1, planned: 15 })
  })
})

describe('waiting', () => {
  it('lists waiting tasks by date, undated last', () => {
    const tasks = [
      task({ id: 'nodate', status: 'waiting' }),
      task({ id: 'later', status: 'waiting', dueDate: '2026-12-10' }),
      task({ id: 'soon', status: 'waiting', dueDate: '2026-12-02' }),
      task({ id: 'normal', dueDate: TODAY }),
    ]
    expect(waitingTasks(tasks).map((t) => t.id)).toEqual(['soon', 'later', 'nodate'])
  })
})

describe('stats', () => {
  const tasks = [doneOn('a', TODAY), doneOn('b', TODAY), doneOn('c', '2026-12-02'), doneOn('d', '2026-12-01'), doneOn('e', '2026-11-28')]
  it('counts completions for each of the last 14 days', () => {
    const days = completedPerDay(tasks, TODAY)
    expect(days).toHaveLength(14)
    expect(days[0].key).toBe('2026-11-20')
    expect(days.at(-1)).toEqual({ key: TODAY, count: 2 })
    expect(days.find((d) => d.key === '2026-11-28').count).toBe(1)
  })
  it('streak counts days in a row, and today doesn\'t break it yet', () => {
    expect(streak(tasks, TODAY)).toBe(3)
    expect(streak(tasks.filter((t) => !['a', 'b'].includes(t.id)), TODAY)).toBe(2) // nothing done yet today
    expect(streak([], TODAY)).toBe(0)
  })
})

describe('agenda ahead (Step 51; made-up items)', () => {
  const routine = (o) => ({ id: 'r1', name: 'Daily chores', days: [0, 1, 2, 3, 4, 5, 6], steps: [{ id: 's1', title: 'Make bed' }, { id: 's2', title: 'Dishes' }], checks: {}, ...o })
  const bills = [
    { id: 'b1', name: 'Phone', amount: 40, dueDate: '2026-12-05', done: false, payments: [] },
    { id: 'b2', name: 'Auto rent', amount: 900, dueDate: '2026-12-04', done: false, autopay: true, payments: [] },
    { id: 'b3', name: 'Far bill', amount: 9, dueDate: '2026-12-20', done: false, payments: [] },
  ]
  it('overdue first, then by day; routines, dates, bills not on autopay and tasks; trip last', () => {
    const tasks = [
      task({ id: 'late', dueDate: '2026-12-01' }),
      task({ id: 'today', dueDate: TODAY }),
      task({ id: 'sat', dueDate: '2026-12-05' }),
      task({ id: 'wait', dueDate: TODAY, status: 'waiting' }),
      task({ id: 'next-week', dueDate: '2026-12-15' }),
    ]
    const dates = [{ id: 'd1', title: 'Friend birthday', date: '2026-12-04', done: false }]
    const trip = { id: 't1', name: 'Test cruise', startDate: '2027-01-20' }
    const items = agendaAhead({ tasks, routines: [routine()], dates, bills, trip }, TODAY, { limit: 10 })
    expect(items.map((i) => [i.kind, i.id.split('@')[0]])).toEqual([
      ['task', 'late'],
      ['routine', 'r1'],
      ['task', 'today'],
      ['date', 'd1'],
      ['bill', 'b1'],
      ['task', 'sat'],
      ['trip', 't1'],
    ])
    expect(items[0].overdue).toBe(true)
    expect(items[1].steps).toEqual(['Make bed', 'Dishes'])
    expect(items.some((i) => 'rank' in i)).toBe(false)
  })
  it('keeps to the limit (the trip keeps its place) and skips a finished routine', () => {
    const tasks = ['a', 'b', 'c', 'd', 'e'].map((id) => task({ id, dueDate: TODAY }))
    const done = routine({ checks: { [TODAY]: ['s1', 's2'] } })
    const items = agendaAhead({ tasks, routines: [done], trip: { id: 't1', name: 'Trip', startDate: '2027-01-20' } }, TODAY)
    expect(items).toHaveLength(5)
    expect(items.at(-1).kind).toBe('trip')
    expect(items.some((i) => i.kind === 'routine')).toBe(false)
    expect(agendaAhead({ tasks: [] }, TODAY)).toEqual([])
  })
})

describe('agenda: a date with an end date (version 15)', () => {
  it('is listed once, on its first day in view', () => {
    const trip = { id: 'd1', title: 'Lake trip', date: '2026-12-01', endDate: '2026-12-20', yearly: false, done: false, remindDays: 14 }
    const items = agendaAhead({ tasks: [], dates: [trip] }, '2026-12-05')
    expect(items.map((i) => [i.title, i.when])).toEqual([['Lake trip', '2026-12-05']])
  })
})
