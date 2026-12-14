// Automatic checks for the Planner & Life Dashboard (Step 67). Run with: npm test

import { describe, expect, it } from 'vitest'
import { datesPanel, habitsPanel, healthPanel, heroFacts, heroLine, phoneBandLine, phoneComingUp, projectsPanel, readingLine, tasksPanel, travelPanel } from './lifeDash'
import { createTask } from './tasks'
import { createHabit } from './habits'
import { normalizeRoutine } from './routines'
import { normalizeHealth } from './health'
import { normalizeTravel } from './travel'

const TODAY = '2026-12-10' // Thursday
const task = (o) => ({ ...createTask({ title: o.title ?? o.id, ...o }), ...o })
const habit = (o, log = {}) => ({ ...createHabit({ name: o.name, target: o.target, period: o.period }, new Date('2026-01-01T12:00:00')), id: o.name, log })

describe('the Tasks panel', () => {
  it('counts what is left and done today, and lists overdue tasks first', () => {
    const tasks = [
      task({ id: 'late', dueDate: '2026-12-09' }),
      task({ id: 'b', dueDate: TODAY, time: '17:00' }),
      task({ id: 'a', dueDate: TODAY, time: '10:30' }),
      task({ id: 'c', dueDate: TODAY }),
      task({ id: 'done', dueDate: TODAY, completed: true, completedAt: new Date(`${TODAY}T09:00:00`).toISOString() }),
      task({ id: 'wait', dueDate: TODAY, status: 'waiting' }),
      task({ id: 'later', dueDate: '2026-12-11' }),
    ]
    const p = tasksPanel(tasks, TODAY)
    expect(p).toMatchObject({ left: 4, done: 1, overdue: 1, total: 5, pct: 20 })
    expect(p.next.map((n) => [n.task.id, n.late])).toEqual([
      ['late', true],
      ['a', false],
      ['b', false],
    ])
  })
  it('is empty with nothing due', () => {
    expect(tasksPanel([], TODAY)).toMatchObject({ left: 0, total: 0, pct: 0, next: [] })
  })
})

describe('the Habits panel', () => {
  it('counts habits on target this period and finds the best streak', () => {
    const water = habit({ name: 'Water', target: 8, period: 'day' }, { [TODAY]: 8, '2026-12-09': 8, '2026-12-08': 8 })
    const read = habit({ name: 'Read', target: 1, period: 'day' }, { '2026-12-09': 1 })
    const gym = habit({ name: 'Gym', target: 3, period: 'week' }, { '2026-12-08': 1 })
    const old = { ...habit({ name: 'Old', target: 1, period: 'day' }), archived: true }
    const p = habitsPanel([water, read, gym, old], TODAY)
    expect(p).toMatchObject({ met: 1, total: 3, pct: 33, best: '3 days', more: 0 })
    expect(p.rows.map((r) => [r.habit.name, r.done, r.target])).toEqual([
      ['Water', 8, 8],
      ['Read', 0, 1],
      ['Gym', 1, 3],
    ])
  })
  it('shows at most four and says how many more', () => {
    const many = ['A', 'B', 'C', 'D', 'E', 'F'].map((name) => habit({ name, target: 1, period: 'day' }))
    expect(habitsPanel(many, TODAY)).toMatchObject({ total: 6, more: 2, best: null })
  })
})

describe('the Health panel', () => {
  it('reads last night, the week of sleep, the latest energy, weight and the workout', () => {
    const days = Array.from({ length: 7 }, () => ({ title: '', run: '', exercises: [] }))
    days[3] = { title: 'Upper body', run: '', exercises: ['Push-ups – 3×12'] } // Thursday
    const health = normalizeHealth({
      entries: [
        { date: TODAY, bedtime: '23:20', wake: '06:30', energy: null, weight: 172.4 },
        { date: '2026-12-09', bedtime: '23:00', wake: '06:00', energy: 4 },
        { date: '2026-12-01', energy: 2 },
      ],
      workout: { enabled: true, days },
    })
    const p = healthPanel(health, TODAY)
    expect(p).toMatchObject({ empty: false, lastNight: 7.17, energy: 4, weight: 172.4, workout: { title: 'Upper body', done: false } })
    expect(p.nights).toHaveLength(7)
    expect(p.nights.at(-1)).toEqual({ key: TODAY, value: 7.17 })
  })
  it('has no workout when the plan is off, and says when nothing is logged', () => {
    expect(healthPanel(normalizeHealth({}), TODAY)).toMatchObject({ empty: true, lastNight: null, workout: null, energy: null })
    expect(healthPanel(null, TODAY)).toBeNull()
  })
})

describe('the Important dates panel', () => {
  it('shows the next date, two more, and what is waiting on others', () => {
    const d = (id, date, extra = {}) => ({ id, title: id, date, category: 'Event', remindDays: 14, yearly: false, done: false, ...extra })
    const dates = [d('Car', '2027-01-15'), d('Lake trip', '2026-12-18', { endDate: '2026-12-22' }), d('Birthday', '2026-12-27'), d('Later', '2027-03-01'), d('Dentist', '2026-12-08'), d('Old', '2026-11-01', { done: true })]
    const tasks = [task({ id: 'w1', status: 'waiting', dueDate: '2026-12-20' }), task({ id: 'w2', status: 'waiting' })]
    const p = datesPanel(dates, tasks, TODAY)
    expect(p.next).toMatchObject({ item: { id: 'Lake trip' }, days: 8 })
    expect(p.more.map((m) => m.item.id)).toEqual(['Birthday', 'Car'])
    expect(p).toMatchObject({ passed: 1, waiting: 2, waitingFirst: { id: 'w1' } })
  })
  it('is empty with no dates', () => {
    expect(datesPanel([], [], TODAY)).toMatchObject({ next: null, more: [], passed: 0, waiting: 0 })
  })
})

describe('the Travel panel', () => {
  it('finds the next trip with its countdown, budget and planned costs', () => {
    const travel = normalizeTravel({
      trips: [
        { id: 't1', name: 'Lake trip', destination: 'Lake Tahoe', startDate: '2026-12-18', endDate: '2026-12-22', status: 'booked', budget: 850, costs: [{ category: 'Cabin', amount: 500 }, { category: 'Food', amount: 120 }], nextStep: 'Book the ski rental' },
        { id: 't0', name: 'Past', startDate: '2026-11-01', endDate: '2026-11-03', status: 'completed' },
      ],
      bucket: [{ id: 'b1', title: 'See the aurora', category: 'Travel & Unique Journeys', status: 'done' }, { id: 'b2', title: 'Visit Japan', category: 'Travel' }, { id: 'b3', title: 'Run a marathon', category: 'Health & Personal Growth' }],
    })
    const p = travelPanel(travel, TODAY)
    expect(p).toMatchObject({ trip: { id: 't1' }, days: 8, length: 5, budget: 850, planned: 620, status: { label: 'In 8 days' }, bucket: { done: 1, total: 2 } })
    expect(p.ringPct).toBe(87)
  })
  it('still counts travel goals with no trip (only goals whose category mentions travel)', () => {
    expect(travelPanel(normalizeTravel({}), TODAY)).toMatchObject({ trip: null, bucket: { total: 0 } })
  })
})

describe('the Projects panel', () => {
  it('adds up active projects and bills due in the next 7 days', () => {
    const projects = [
      { id: 'p1', name: 'Air Force', color: '#7db8ff' },
      { id: 'p2', name: 'Garden', color: '#5fd47f' },
      { id: 'p3', name: 'Done', color: '#aab4c0', completed: true },
    ]
    const tasks = [
      task({ id: 'a', projectId: 'p1', completed: true, completedAt: 'x' }),
      task({ id: 'b', projectId: 'p1' }),
      task({ id: 'c', projectId: 'p2' }),
    ]
    const bills = [
      { id: 'phone', name: 'Phone', dueDate: '2026-12-14', amount: 84.2, repeat: null, payments: [] },
      { id: 'water', name: 'Water', dueDate: '2026-12-15', amount: 100, repeat: null, payments: [] },
      { id: 'rent', name: 'Rent', dueDate: '2026-12-30', amount: 1500, repeat: null, payments: [] },
    ]
    const p = projectsPanel(projects, tasks, bills, TODAY)
    expect(p).toMatchObject({ active: 2, done: 1, total: 3, pct: 33, more: 0, bills: { count: 2, total: 184.2, someMissing: false } })
    expect(p.rows.map((r) => [r.project.name, r.done, r.total])).toEqual([
      ['Air Force', 1, 2],
      ['Garden', 0, 1],
    ])
  })
})

describe('the greeting', () => {
  it('sums up the day in one line', () => {
    const tasks = [task({ id: 'late', dueDate: '2026-12-09' }), task({ id: 'a', dueDate: TODAY })]
    const habits = [habit({ name: 'Water', target: 1, period: 'day' }, { [TODAY]: 1 }), habit({ name: 'Read', target: 1, period: 'day' })]
    const routines = [normalizeRoutine({ id: 'r', name: 'Morning', days: [0, 1, 2, 3, 4, 5, 6], steps: [{ id: 's1', title: 'Stretch' }, { id: 's2', title: 'Plan' }], checks: { [TODAY]: ['s1'] } })]
    const f = heroFacts({ tasks, habits, routines, travel: null }, TODAY)
    expect(heroLine(f)).toBe('2 tasks left today (1 overdue) · 1 of 2 habits on target · 1 routine to finish')
    expect(f).toMatchObject({ doneWeek: 0, streak: 0, tripDays: null })
  })
  it('says when the day is clear or done', () => {
    const none = heroFacts({ tasks: [], habits: [], routines: [], travel: null }, TODAY)
    expect(heroLine(none)).toBe('No tasks due today')
    const done = heroFacts({ tasks: [task({ id: 'd', dueDate: TODAY, completed: true, completedAt: new Date(`${TODAY}T08:00:00`).toISOString() })], habits: [], routines: [], travel: null }, TODAY)
    expect(heroLine(done)).toBe('Every task for today is done')
    expect(done.streak).toBe(1)
  })
})

describe('the Reading line (Step 84)', () => {
  const book = (title, status, extra = {}) => ({ id: title, title, author: '', status, progress: null, rating: null, finishedOn: null, notes: '', createdAt: '', ...extra })
  it('names the book furthest through, how many more, and the year against the goal', () => {
    const books = {
      items: [book('Half', 'reading', { progress: 50 }), book('Nearly', 'reading', { progress: 90 }), book('Done', 'finished', { finishedOn: '2026-03-01' }), book('Old', 'finished', { finishedOn: '2025-03-01' })],
      goals: { 2026: 12 },
    }
    expect(readingLine(books, '2026-12-11')).toBe('Nearly (90%) +1 more · 1 of 12 this year')
    expect(readingLine({ items: [book('Want', 'want')], goals: {} }, '2026-12-11')).toBe('nothing right now · 0 this year')
    expect(readingLine({ items: [], goals: {} }, '2026-12-11')).toBe(null)
  })
})

describe('phone Home (Step 97)', () => {
  const f = (o) => ({ tasks: { overdue: 0, ...o.tasks }, habits: { met: 0, total: 0, ...o.habits }, routinesLeft: o.routinesLeft ?? 0 })
  it('the band line covers overdue tasks, habits and routines, or says nothing else needs you', () => {
    expect(phoneBandLine(f({ tasks: { overdue: 1 }, habits: { met: 1, total: 4 }, routinesLeft: 2 }))).toBe('1 overdue · 1 of 4 habits on target · 2 routines to finish')
    expect(phoneBandLine(f({ routinesLeft: 1 }))).toBe('1 routine to finish')
    expect(phoneBandLine(f({}))).toBe('Nothing else needs you today')
  })
  it('Coming up lists dates, then bills due this week as one line, then the next trip', () => {
    const dp = { next: { item: { id: 'a', title: 'Birthday' }, status: { label: 'Today' } }, more: [{ item: { id: 'b', title: 'Renewal' }, status: { label: 'In 5 days' } }], passed: 1 }
    const pp = { bills: { count: 2, total: 50.5 } }
    const tp = { trip: { name: 'Cruise' }, status: { label: 'In 48 days' } }
    const c = phoneComingUp(dp, pp, tp)
    expect(c.passed).toBe(1)
    expect(c.rows.map((r) => [r.label, r.value, r.view])).toEqual([
      ['Birthday', 'Today', 'dates'],
      ['Renewal', 'In 5 days', 'dates'],
      ['2 bills due · $50.50', 'Next 7 days', 'bills'],
      ['Cruise', 'In 48 days', 'travel'],
    ])
    expect(phoneComingUp({ next: null, more: [], passed: 0 }, { bills: { count: 1, total: 0 } }, null).rows).toEqual([{ id: 'bills', label: '1 bill due', value: 'Next 7 days', view: 'bills' }])
    // Step 103: a reminder when balances kept in the app are over 30 days old.
    expect(phoneComingUp({ next: null, more: [], passed: 0 }, { bills: { count: 0 } }, null, { age: 34 }).rows).toEqual([{ id: 'balances', label: 'Check in your balances', value: '34 days old', view: 'finance:accounts', tone: 'gold' }])
  })
})
