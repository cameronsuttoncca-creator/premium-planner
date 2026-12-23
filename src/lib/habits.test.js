// Automatic checks for habits and routines. Run with: npm test

import { describe, expect, it } from 'vitest'
import {
  habitSquare,
  weekSoFar,
  createHabit,
  describeTarget,
  habitHistory,
  habitProgress,
  habitStreak,
  habitsSummary,
  isOneTick,
  logHabit,
  moveHabit,
  normalizeHabit,
  periodRange,
  tickAmount,
  tickedToday,
} from './habits'
import {
  createRoutine,
  describeDays,
  dayProgress,
  editRoutine,
  isScheduled,
  nextScheduledDay,
  normalizeRoutine,
  routineHistory,
  routineWeek,
  routinesForDay,
  toggleRoutineStep,
} from './routines'
import { SCHEMA_VERSION, normalizeData } from './storage'

const TODAY = '2026-12-03' // Thursday
const LONG_AGO = new Date(2026, 0, 1)
const habit = (o) => ({ ...createHabit({ name: 'Run', target: 3, period: 'week', ...o }, LONG_AGO), ...(o.log ? { log: o.log } : {}) })

describe('habit targets and periods', () => {
  it('describes targets', () => {
    expect(describeTarget(habit({}))).toBe('3 times per week')
    expect(describeTarget(habit({ target: 8, unit: 'glasses', period: 'day' }))).toBe('8 glasses per day')
    expect(describeTarget(habit({ target: 1, period: 'month' }))).toBe('1 time per month')
  })
  it('periods: day, Monday-start week, calendar month', () => {
    expect(periodRange('day', TODAY)).toEqual({ start: TODAY, end: TODAY })
    expect(periodRange('week', TODAY)).toEqual({ start: '2026-11-30', end: '2026-12-06' })
    expect(periodRange('month', TODAY)).toEqual({ start: '2026-12-01', end: '2026-12-31' })
    expect(periodRange('month', '2027-02-10')).toEqual({ start: '2027-02-01', end: '2027-02-28' })
  })
  it('progress adds up the days in this period only', () => {
    const h = habit({ log: { '2026-11-29': 1, '2026-11-30': 1, [TODAY]: 1 } })
    expect(habitProgress(h, TODAY)).toMatchObject({ done: 2, target: 3, met: false, pct: 67 })
  })
  it('bad saved values are cleaned', () => {
    const h = normalizeHabit({ id: 'h', name: ' Water ', target: 0, period: 'year', log: { bad: 2, '2026-12-01': -1, '2026-12-02': 3 } })
    expect(h).toMatchObject({ name: 'Water', target: 1, period: 'week', log: { '2026-12-02': 3 } })
    expect(normalizeHabit({ id: 'h', name: '' })).toBeNull()
  })
})

describe('logging', () => {
  it('+1 / custom amounts / undo; never below zero; not in the future', () => {
    let h = habit({ target: 30, unit: 'minutes', period: 'day' })
    h = logHabit(h, TODAY, 15, TODAY)
    h = logHabit(h, TODAY, 20, TODAY)
    expect(h.log[TODAY]).toBe(35)
    h = logHabit(h, TODAY, -50, TODAY)
    expect(h.log[TODAY]).toBeUndefined()
    expect(logHabit(h, '2026-12-04', 1, TODAY)).toBe(h)
  })
  it('can fix a past day', () => {
    const h = logHabit(habit({}), '2026-12-01', 1, TODAY)
    expect(habitProgress(h, TODAY).done).toBe(1)
  })
})

describe('streaks and history', () => {
  // weekly target 3: hit in the weeks of Nov 16 and Nov 23, missed week of Nov 9
  const log = { '2026-11-10': 1, '2026-11-16': 2, '2026-11-18': 1, '2026-11-23': 3 }
  it('counts finished periods in a row; this period adds once hit', () => {
    expect(habitStreak(habit({ log }), TODAY)).toBe(2)
    expect(habitStreak(habit({ log: { ...log, '2026-11-30': 3 } }), TODAY)).toBe(3)
  })
  it('history shows the last 8 periods (hit / missed / before it existed)', () => {
    const h = { ...habit({ log }), createdAt: new Date(2026, 10, 8).toISOString() }
    const hist = habitHistory(h, TODAY)
    expect(hist).toHaveLength(8)
    expect(hist.at(-1)).toMatchObject({ start: '2026-11-23', state: 'hit' })
    expect(hist.at(-2)).toMatchObject({ start: '2026-11-16', state: 'hit' })
    expect(hist.at(-3)).toMatchObject({ start: '2026-11-09', state: 'missed' })
    expect(hist.at(-4)).toMatchObject({ start: '2026-11-02', state: 'missed' }) // created Nov 8, during that week
    expect(hist[0].state).toBe('before')
  })
  it('daily habits streak by day', () => {
    const h = habit({ target: 1, period: 'day', log: { '2026-12-01': 1, '2026-12-02': 1 } })
    expect(habitStreak(h, TODAY)).toBe(2)
  })
})

describe('habit list', () => {
  it('summary counts active habits on track; reorder works', () => {
    const a = habit({ name: 'A', target: 1, log: { [TODAY]: 1 } })
    const b = habit({ name: 'B' })
    const c = { ...habit({ name: 'C', target: 1, log: { [TODAY]: 1 } }), archived: true }
    expect(habitsSummary([a, b, c], TODAY)).toEqual({ onTrack: 1, total: 2 })
    expect(moveHabit([a, b], b.id, -1).map((h) => h.name)).toEqual(['B', 'A'])
    // archived habits in between are skipped over
    expect(moveHabit([a, c, b], b.id, -1).map((h) => h.name)).toEqual(['B', 'C', 'A'])
    expect(moveHabit([a, c, b], a.id, -1).map((h) => h.name)).toEqual(['A', 'C', 'B'])
  })
})

describe('routines', () => {
  const steps = [{ title: 'Make bed' }, { title: 'Stretch' }, { title: ' ' }]
  const mk = (o = {}) => ({ ...createRoutine({ name: 'Morning', timeOfDay: 'morning', steps, ...o }, LONG_AGO) })

  it('schedules on chosen weekdays (Mon = 0)', () => {
    const r = mk({ days: [0, 2, 4] })
    expect(r.steps).toHaveLength(2) // empty step dropped
    expect(isScheduled(r, '2026-11-30')).toBe(true) // Monday
    expect(isScheduled(r, TODAY)).toBe(false) // Thursday
    expect(nextScheduledDay(r, TODAY)).toBe('2026-12-04')
    expect(describeDays([0, 1, 2, 3, 4, 5, 6])).toBe('Every day')
    expect(describeDays([0, 1, 2, 3, 4])).toBe('Weekdays')
    expect(describeDays([0, 2, 4])).toBe('Mon, Wed, Fri')
  })
  it('steps tick per day and reset the next day', () => {
    let r = mk()
    r = toggleRoutineStep(r, TODAY, r.steps[0].id)
    expect(dayProgress(r, TODAY)).toEqual({ done: 1, total: 2, complete: false })
    r = toggleRoutineStep(r, TODAY, r.steps[1].id)
    expect(dayProgress(r, TODAY).complete).toBe(true)
    expect(dayProgress(r, '2026-12-04')).toEqual({ done: 0, total: 2, complete: false })
    r = toggleRoutineStep(r, TODAY, r.steps[1].id)
    expect(dayProgress(r, TODAY).complete).toBe(false)
  })
  it('history: done X of the last 7 scheduled days; today only counts once complete', () => {
    let r = mk()
    for (const d of ['2026-12-02', '2026-12-01', '2026-11-29']) for (const s of r.steps) r = toggleRoutineStep(r, d, s.id)
    expect(routineHistory(r, TODAY)).toEqual({ done: 3, total: 7 })
    for (const s of r.steps) r = toggleRoutineStep(r, TODAY, s.id)
    expect(routineHistory(r, TODAY)).toEqual({ done: 4, total: 7 })
  })
  it('history doesn\'t count days before the routine was created', () => {
    const r = createRoutine({ name: 'New', steps }, new Date(2026, 11, 2, 9))
    expect(routineHistory(r, TODAY)).toEqual({ done: 0, total: 1 })
  })
  it('editing keeps ticks for steps that still exist', () => {
    const base = mk()
    let t = toggleRoutineStep(base, TODAY, base.steps[0].id)
    t = editRoutine(t, { name: 'Morning', timeOfDay: 'morning', days: [], steps: [base.steps[0], { title: 'Vitamins' }] })
    expect(dayProgress(t, TODAY)).toEqual({ done: 1, total: 2, complete: false })
    expect(t.days).toHaveLength(7) // empty days → every day
  })
  it('groups today\'s routines by time of day', () => {
    const groups = routinesForDay([mk(), mk({ name: 'Wind down', timeOfDay: 'evening' }), mk({ name: 'Gym', days: [0] })], TODAY)
    expect(groups.map((g) => [g.id, g.routines.map((r) => r.name)])).toEqual([
      ['morning', ['Morning']],
      ['evening', ['Wind down']],
    ])
  })
  it('bad saved routines are cleaned or dropped', () => {
    expect(normalizeRoutine({ id: 'r', name: '' })).toBeNull()
    const r = normalizeRoutine({ id: 'r', name: 'X', days: [9], checks: { bad: ['a'], '2026-12-01': [] } })
    expect(r.days).toHaveLength(7)
    expect(r.checks).toEqual({})
  })
})

describe('saved data (version 4)', () => {
  it('older data gets empty habit and routine lists; habits with deleted categories lose them', () => {
    const d = normalizeData({ version: 3, tasks: [], projects: [], habits: [{ id: 'h', name: 'Run', category: 'gone' }] })
    expect(d.version).toBe(SCHEMA_VERSION)
    expect(d.routines).toEqual([])
    expect(d.habits[0].category).toBeNull()
    expect(normalizeData({ version: 2, tasks: [] }).habits).toEqual([])
  })
})

describe('the week sheet (Step 73)', () => {
  const today = '2026-12-10' // Thursday
  const monday = '2026-12-07'
  const water = { id: 'w', name: 'Water', target: 8, unit: 'glasses', period: 'day', log: { '2026-12-07': 8, '2026-12-08': 5, '2026-12-10': 3, '2026-11-30': 8, '2026-12-01': 9 } }
  const run = { id: 'r', name: 'Run', target: 3, unit: '', period: 'week', log: { '2026-12-07': 1, '2026-12-09': 2, '2026-11-30': 3 } }
  const clean = { id: 'c', name: 'Clean', target: 1, unit: '', period: 'month', log: { '2026-12-02': 1, '2026-11-30': 2 } }
  it('colours each day square', () => {
    expect(habitSquare(water, '2026-12-07', today).state).toBe('met')
    expect(habitSquare(water, '2026-12-08', today)).toEqual({ key: '2026-12-08', amount: 5, future: false, state: 'part' })
    expect(habitSquare(water, '2026-12-09', today).state).toBe('empty')
    expect(habitSquare(water, '2026-12-11', today).future).toBe(true)
    expect(habitSquare(run, '2026-12-09', today).state).toBe('met')
  })
  it('works out "So far" for this week and for an earlier week', () => {
    expect(weekSoFar(water, monday, today)).toEqual({ done: 3, target: 8, met: false, label: 'today' })
    expect(weekSoFar(run, monday, today)).toEqual({ done: 3, target: 3, met: true, label: 'this week' })
    expect(weekSoFar(clean, monday, today)).toEqual({ done: 1, target: 1, met: true, label: 'this month' })
    const last = '2026-11-30'
    expect(weekSoFar(water, last, today)).toEqual({ done: 2, target: 7, met: false, label: 'days hit' })
    expect(weekSoFar(run, last, today)).toEqual({ done: 3, target: 3, met: true, label: 'that week' })
    expect(weekSoFar(clean, last, today)).toEqual({ done: 3, target: null, met: false, label: 'logged that week' })
  })
  it('lays a routine across the week and counts full days', () => {
    const r = normalizeRoutine({ id: 'm', name: 'Morning', createdAt: '2026-01-01T12:00:00Z', days: [0, 1, 2, 3, 4], steps: [{ id: 'a', title: 'A' }, { id: 'b', title: 'B' }], checks: { '2026-12-07': ['a', 'b'], '2026-12-08': ['a'], '2026-12-10': ['a', 'b'] } })
    const w = routineWeek(r, monday, today)
    expect(w.days.map((d) => [d.scheduled, d.future, d.done, d.complete])).toEqual([
      [true, false, 2, true],
      [true, false, 1, false],
      [true, false, 0, false],
      [true, false, 2, true],
      [true, true, 0, false],
      [false, true, 0, false],
      [false, true, 0, false],
    ])
    expect([w.fullDays, w.scheduledSoFar]).toEqual([2, 4])
    // Made on Wednesday: only Wednesday and Thursday count.
    const fresh = routineWeek({ ...r, createdAt: '2026-12-09T12:00:00Z' }, monday, today)
    expect([fresh.fullDays, fresh.scheduledSoFar]).toEqual([1, 2])
  })
})

describe('ticking a habit for today', () => {
  const TODAY = '2026-12-03'
  const make = (f) => createHabit({ name: 'Water', target: 1, unit: '', period: 'day', ...f }, new Date('2026-11-01T12:00:00'))

  it('a daily habit is ticked at its target, a weekly one once anything is logged today', () => {
    const daily = make({ target: 2 })
    expect(tickedToday(daily, TODAY)).toBe(false)
    expect(tickedToday(logHabit(daily, TODAY, 1, TODAY), TODAY)).toBe(false)
    expect(tickedToday(logHabit(daily, TODAY, 2, TODAY), TODAY)).toBe(true)
    expect(tickedToday(logHabit(make({ target: 3, period: 'week' }), TODAY, 1, TODAY), TODAY)).toBe(true)
    expect([isOneTick(make({})), isOneTick(daily), isOneTick(make({ period: 'week' }))]).toEqual([true, false, false])
  })

  it('a press adds 1, takes 1 back once ticked, and does nothing to one that ticked itself', () => {
    const h = make({})
    expect(tickAmount(h, TODAY)).toBe(1)
    expect(tickAmount(logHabit(h, TODAY, 1, TODAY), TODAY)).toBe(-1)
    expect(tickAmount({ ...h, log: { [TODAY]: 1 }, manualLog: {} }, TODAY)).toBe(0)
  })
})
