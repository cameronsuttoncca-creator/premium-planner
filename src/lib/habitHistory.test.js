// Automatic checks for the Habits page's History view. Run with: npm test

import { describe, expect, it } from 'vitest'
import { createHabit } from './habits'
import { createRoutine } from './routines'
import { bestStreak, habitHeat, heatLevel, routineKept } from './habitHistory'

const TODAY = '2026-12-23' // Wednesday; its week starts Monday Dec 21
const LONG_AGO = new Date(2026, 0, 1)
const habit = (o) => ({ ...createHabit({ name: 'Run', target: 3, period: 'week', ...o }, o.made ?? LONG_AGO), log: o.log ?? {} })

describe('heatLevel', () => {
  it('goes from 0 (nothing) to 4 (target reached)', () => {
    expect([0, 0.2, 0.5, 0.8, 1, 3].map(heatLevel)).toEqual([0, 1, 2, 3, 4, 4])
  })
})

describe('habitHeat', () => {
  it('gives one entry a week, Monday first, ending with this week', () => {
    const h = habitHeat(habit({}), TODAY, 12)
    expect(h.weeks).toHaveLength(12)
    expect(h.weeks.at(-1).start).toBe('2026-12-21')
    expect(h.weeks.at(-1).end).toBe('2026-12-27')
    expect(h.weeks[0].start).toBe('2026-10-05')
    expect(h.weeks.at(-1).days.map((d) => d.future)).toEqual([false, false, false, true, true, true, true])
  })

  it('a weekly habit: each week is its amount against the target', () => {
    const h = habitHeat(habit({ log: { '2026-12-14': 1, '2026-12-16': 2, '2026-12-08': 1, '2026-12-22': 6 } }), TODAY, 4)
    expect(h.weeks.map((w) => w.done)).toEqual([0, 1, 3, 6])
    expect(h.weeks.map((w) => w.level)).toEqual([0, 1, 4, 4])
    expect(h.weeks[1].ratio).toBeCloseTo(1 / 3)
    expect(h.kept).toBe(58) // (0 + 1/3 + 1 + 1) / 4
    expect([h.onTarget, h.counted, h.total]).toEqual([2, 4, 10])
    expect([h.current, h.best]).toEqual([2, 2])
    expect(h.weeks[2].days.map((d) => d.state)).toEqual(['met', 'empty', 'met', 'empty', 'empty', 'empty', 'empty'])
  })

  it('a daily habit: each week is the share of its days that hit the target, only up to today', () => {
    const log = { '2026-12-21': 8, '2026-12-22': 4, '2026-12-23': 8, '2026-12-14': 8 }
    const h = habitHeat(habit({ target: 8, period: 'day', log }), TODAY, 2)
    expect(h.weeks[1].ratio).toBeCloseTo(2 / 3) // Mon and Wed of three days so far
    expect(h.weeks[1].days.slice(0, 3).map((d) => d.state)).toEqual(['met', 'part', 'met'])
    expect(h.weeks[0].ratio).toBeCloseTo(1 / 7)
    expect(h.kept).toBe(40)
    expect(h.current).toBe(1)
  })

  it('a monthly habit: a week shows how its month went', () => {
    const h = habitHeat(habit({ target: 4, period: 'month', log: { '2026-12-02': 2, '2026-11-10': 4 } }), TODAY, 8)
    expect(h.weeks.at(-1).ratio).toBe(0.5)
    expect(h.weeks.find((w) => w.start === '2026-11-16').ratio).toBe(1)
  })

  it('weeks before the habit existed do not count', () => {
    const h = habitHeat(habit({ made: new Date(2026, 11, 15), log: { '2026-12-16': 3 } }), TODAY, 6)
    expect(h.weeks.map((w) => w.counted)).toEqual([false, false, false, false, true, true])
    expect(h.counted).toBe(2)
    expect(h.kept).toBe(50)
    expect(h.weeks[4].days[0].before).toBe(true)
    // …unless something was logged earlier than the day it was made
    const early = habitHeat(habit({ made: new Date(2026, 11, 15), log: { '2026-12-01': 3 } }), TODAY, 6)
    expect(early.counted).toBe(4)
  })

  it('a habit with nothing counted has no percent', () => {
    expect(habitHeat(habit({ made: new Date(2027, 0, 5) }), TODAY, 4).kept).toBe(null)
  })

  it('follows the target that counted at the time', () => {
    const h = { ...habit({ target: 4, log: { '2026-12-08': 2 } }), was: [{ before: '2026-12-14', target: 2 }] }
    expect(habitHeat(h, TODAY, 3).weeks[0].ratio).toBe(1)
  })
})

describe('bestStreak', () => {
  it('is the longest run of periods that hit the target', () => {
    const log = { '2026-10-06': 3, '2026-10-13': 3, '2026-10-20': 3, '2026-11-03': 3, '2026-12-15': 3 }
    const h = habit({ log })
    expect(bestStreak(h, TODAY)).toBe(3)
    expect(habitHeat(h, TODAY).best).toBe(3)
    expect(habitHeat(h, TODAY).current).toBe(1)
  })

  it('counts days for a daily habit, and the day still running does not break it', () => {
    const log = { '2026-12-19': 1, '2026-12-20': 1, '2026-12-21': 1, '2026-12-22': 1 }
    expect(bestStreak(habit({ target: 1, period: 'day', log }), TODAY)).toBe(4)
  })

  it('is 0 with nothing logged', () => {
    expect(bestStreak(habit({}), TODAY)).toBe(0)
  })
})

describe('routineKept', () => {
  const routine = (o = {}) => ({
    ...createRoutine({ name: 'Morning', days: [0, 1, 2, 3, 4, 5, 6], steps: [{ id: 'a', title: 'A' }, { id: 'b', title: 'B' }], ...o }, o.made ?? LONG_AGO),
    checks: o.checks ?? {},
  })

  it('counts scheduled days with every step ticked; today only once it is complete', () => {
    const checks = { '2026-12-21': ['a', 'b'], '2026-12-22': ['a'], '2026-12-23': ['a'] }
    expect(routineKept(routine({ checks }), TODAY, 1)).toEqual({ done: 1, total: 2 })
    expect(routineKept(routine({ checks: { ...checks, '2026-12-23': ['a', 'b'] } }), TODAY, 1)).toEqual({ done: 2, total: 3 })
    expect(routineKept(routine({ checks }), TODAY, 2)).toEqual({ done: 1, total: 9 })
  })

  it('only counts its own days, from the day it was made', () => {
    expect(routineKept(routine({ days: [6] }), TODAY, 12).total).toBe(11) // Sundays; this week's is still ahead
    expect(routineKept(routine({ made: new Date(2026, 11, 22) }), TODAY, 12)).toEqual({ done: 0, total: 1 })
  })
})
