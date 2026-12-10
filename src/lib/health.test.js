import { describe, expect, it } from 'vitest'
import {
  healthTiles,
  normalizeEntry,
  weekPlan,
  workoutTally,
  applyWorkoutImport,
  dailySeries,
  emptyWorkout,
  entryHighlights,
  formatHours,
  formatPace,
  formatRunTime,
  healthSummary,
  isRestDay,
  normalizeHealth,
  paceSeconds,
  parseRunTime,
  parseWorkoutFile,
  plannedWorkout,
  saveEntry,
  setWorkoutDay,
  sleepHours,
} from './health'
import { normalizeData } from './storage'

const at = new Date(2026, 11, 6, 9)

describe('health log entries', () => {
  it('saves one entry per day, replaces it on a second save, and removes an empty day', () => {
    let list = saveEntry([], '2026-12-05', { bedtime: '23:00', wake: '06:15', energy: '7' }, at)
    list = saveEntry(list, '2026-12-06', { weight: '182.4' }, at)
    expect(list.map((e) => e.date)).toEqual(['2026-12-06', '2026-12-05'])
    list = saveEntry(list, '2026-12-05', { energy: 8 }, at)
    expect(list).toHaveLength(2)
    expect(list[1]).toMatchObject({ energy: 8, bedtime: null })
    list = saveEntry(list, '2026-12-06', { weight: '' }, at)
    expect(list.map((e) => e.date)).toEqual(['2026-12-05'])
  })

  it('ignores numbers out of range', () => {
    const [e] = saveEntry([], '2026-12-06', { energy: 11, effort: 0, weight: 5, pushups: 25, notes: 'ok' }, at)
    expect(e).toMatchObject({ energy: null, effort: null, weight: null, pushups: 25 })
  })

  it('works out sleep across midnight, and run pace', () => {
    expect(sleepHours({ bedtime: '23:00', wake: '06:15' })).toBe(7.25)
    expect(sleepHours({ bedtime: '01:30', wake: '09:00' })).toBe(7.5)
    expect(sleepHours({ bedtime: '23:00', wake: null })).toBeNull()
    expect(formatHours(7.25)).toBe('7h 15m')
    expect(paceSeconds({ runMiles: 2, runSeconds: 1110 })).toBe(555)
    expect(formatPace(555)).toBe('9:15 /mi')
  })

  it('reads run times typed in different ways', () => {
    expect(parseRunTime('18:30')).toBe(1110)
    expect(parseRunTime('0:18:30')).toBe(1110)
    expect(parseRunTime('1:05:00')).toBe(3900)
    expect(parseRunTime('25')).toBe(1500)
    expect(parseRunTime('')).toBeNull()
    expect(parseRunTime('18:75')).toBeNaN()
    expect(parseRunTime('abc')).toBeNaN()
    expect(formatRunTime(3900)).toBe('1:05:00')
    expect(formatRunTime(1110)).toBe('18:30')
  })

  it('summarises the last 7 days and the weight change', () => {
    let list = []
    list = saveEntry(list, '2026-11-01', { weight: 190 }, at)
    list = saveEntry(list, '2026-12-01', { weight: 186, bedtime: '22:00', wake: '06:00', energy: 6 }, at)
    list = saveEntry(list, '2026-12-05', { bedtime: '23:00', wake: '06:00', energy: 8, runMiles: 2, runSeconds: 1200 }, at)
    list = saveEntry(list, '2026-11-20', { runMiles: 3 }, at) // older than 7 days: not counted
    const s = healthSummary(list, '2026-12-06')
    expect(s).toMatchObject({ lastNight: 7, avgSleep: 7.5, avgEnergy: 7, runs: 1, miles: 2, daysLogged: 2 })
    expect(s.weight).toEqual({ value: 186, date: '2026-12-01', change: -4 })
    expect(healthSummary([], '2026-12-06')).toMatchObject({ lastNight: null, avgSleep: null, weight: null, runs: 0 })
  })

  it('makes a day-by-day series for charts and a short list of highlights', () => {
    const list = saveEntry([], '2026-12-05', { bedtime: '23:00', wake: '07:00', runMiles: 2, runSeconds: 1110, workoutDone: true }, at)
    const series = dailySeries(list, '2026-12-06', 3, sleepHours)
    expect(series).toEqual([
      { key: '2026-12-04', value: null },
      { key: '2026-12-05', value: 8 },
      { key: '2026-12-06', value: null },
    ])
    expect(entryHighlights(list[0])).toEqual(['8h sleep', '2 mi run in 18:30', 'Workout done'])
  })
})

describe('workout routine', () => {
  const plan = applyWorkoutImport(emptyWorkout(), [
    { title: 'Chest & Arms', run: '2 miles', exercises: ['Push Ups – 3×10'] },
    null,
    { title: 'Rest Day', run: '', exercises: [] },
    null,
    null,
    null,
    null,
  ])

  it('starts off, and shows nothing planned until switched on', () => {
    expect(emptyWorkout().enabled).toBe(false)
    expect(plannedWorkout(plan, '2026-12-07')).toBeNull() // a Monday, but the routine is off
    const on = { ...plan, enabled: true }
    expect(plannedWorkout(on, '2026-12-07')).toMatchObject({ title: 'Chest & Arms' })
    expect(plannedWorkout(on, '2026-12-08')).toBeNull() // Tuesday: nothing planned
    expect(isRestDay(plannedWorkout(on, '2026-12-09'))).toBe(true)
  })

  it('edits one weekday and keeps it after saving and loading', () => {
    const changed = setWorkoutDay({ ...plan, enabled: true }, 1, { title: ' Legs ', run: '2 miles', exercises: ['Squats – 2×15', ' '] })
    expect(changed.days[1]).toEqual({ title: 'Legs', run: '2 miles', exercises: ['Squats – 2×15'] })
    const loaded = normalizeData({ version: 9, tasks: [], health: { entries: [{ date: '2026-12-06', energy: 7 }, { date: 'bad' }], workout: changed } })
    expect(loaded.health.workout).toEqual(changed)
    expect(loaded.health.entries).toHaveLength(1)
  })

  it('older data starts with an empty log and the routine off', () => {
    const loaded = normalizeData({ version: 8, tasks: [] })
    expect(loaded.health.entries).toEqual([])
    expect(loaded.health.workout.enabled).toBe(false)
  })

  it('reads a workout plan file by weekday name', () => {
    const ok = parseWorkoutFile(JSON.stringify({ app: 'premium-planner', kind: 'workout', days: [{ day: 'sunday', title: 'Core', exercises: ['Sit Ups – 2×20'] }] }))
    expect(ok.days[6]).toEqual({ title: 'Core', run: '', exercises: ['Sit Ups – 2×20'] })
    expect(ok.days[0]).toBeNull()
    expect(parseWorkoutFile('nope').error).toMatch(/could not be read/)
    expect(parseWorkoutFile(JSON.stringify({ app: 'premium-planner', kind: 'dates', days: [] })).error).toMatch(/not a Premium Planner workout/)
    expect(parseWorkoutFile(JSON.stringify({ app: 'premium-planner', kind: 'workout', days: [{ day: 'Funday', title: 'x' }] })).error).toMatch(/no workout days/)
  })

  it('normalizes bad data safely', () => {
    expect(normalizeHealth(null)).toEqual({ entries: [], workout: emptyWorkout() })
  })
})

describe('the Health page as trend tiles (Step 72)', () => {
  const today = '2026-12-10' // a Thursday
  const e = (date, f) => normalizeEntry({ date, ...f })
  const entries = [
    e('2026-12-10', { bedtime: '00:30', wake: '06:30', energy: 4, weight: 181.4, runMiles: 2, runSeconds: 1116 }),
    e('2026-12-09', { bedtime: '23:00', wake: '06:30', energy: 8, pushups: 51 }),
    e('2026-12-08', { bedtime: '23:30', wake: '06:00', runMiles: 2.5, runSeconds: 1400, workoutDone: true }),
    e('2026-11-20', { weight: 184.6, pushups: 30, plankSeconds: 90 }),
    e('2026-11-01', { weight: 190, pushups: 80 }),
  ].filter(Boolean)
  it('works out the four tiles and the strength bests', () => {
    const t = healthTiles(entries, today)
    expect([t.sleep.lastNight, t.sleep.goodNights, t.sleep.nightsLogged]).toEqual([6, 1, 3])
    expect([t.energy.avg7, t.energy.today, t.energy.best7]).toEqual([6, 4, 8])
    expect([t.weight.latest, t.weight.change]).toEqual([181.4, -3.2])
    expect([t.running.miles7, t.running.runs7, t.running.pace7]).toEqual([4.5, 2, Math.round((558 + 560) / 2)])
    expect(t.strength).toEqual({ pushups: 51, situps: null, plankSeconds: 90 })
    expect(t.sleep.series.length).toBe(28)
    expect(t.sleep.series.slice(-3)).toEqual([6.5, 7.5, 6])
  })
  it('lays out this week, Monday to Sunday, with done, missed, today, coming and rest', () => {
    const blank = { title: '', run: '', exercises: [] }
    const workout = {
      enabled: true,
      days: [
        { title: 'Strength A', run: '', exercises: ['Push-ups'] },
        { title: 'Easy run', run: '2 mi', exercises: [] },
        { title: 'Strength B', run: '', exercises: ['Squats'] },
        { title: 'Tempo', run: '3 mi', exercises: [] },
        { title: 'Strength A', run: '', exercises: ['Push-ups'] },
        blank,
        { title: 'Rest', run: '', exercises: [] },
      ],
    }
    const plan = weekPlan(workout, entries, today)
    expect(plan.map((d) => [d.date, d.status])).toEqual([
      ['2026-12-07', 'missed'],
      ['2026-12-08', 'done'],
      ['2026-12-09', 'missed'],
      ['2026-12-10', 'today'],
      ['2026-12-11', 'coming'],
      ['2026-12-12', 'none'],
      ['2026-12-13', 'rest'],
    ])
    expect(weekPlan({ ...workout, enabled: false }, entries, today)).toBeNull()
    expect(workoutTally(workout, entries, today)).toEqual({ done: 1, planned: 20 })
  })
})
