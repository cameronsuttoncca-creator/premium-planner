// Automatic checks for the Heirloom's Plan pages. Run with: npm test

import { describe, expect, it } from 'vitest'
import { finishedOnTime, habitMonths, longestRuns, quiltWords, routineDays, sideBySide, wallOf } from './journalPlan'
import { addDays } from './dates'

const TODAY = '2026-12-26'
const at = (k) => `${k}T12:00:00`
const row = (id, createdAt, targetDate, o = {}) => ({ project: { id, name: id, color: '#7db8ff', createdAt: at(createdAt), targetDate }, done: 1, total: 4, ...o })
const habit = (o = {}) => ({ id: 'h', name: 'Read', target: 20, period: 'day', createdAt: at('2026-12-01'), log: {}, ...o })
const logged = (from, n, amount) => Object.fromEntries(Array.from({ length: n }, (_, i) => [addDays(from, i), amount]))

describe('projects', () => {
  it('counts the finished ones that made their date', () => {
    const f = (on, targetDate) => ({ on, project: { targetDate } })
    expect(finishedOnTime([f('2026-05-09', '2026-05-09'), f('2026-08-31', '2026-08-30'), f('2026-02-01', null)])).toEqual({ onTime: 1, of: 2 })
    expect(finishedOnTime([f('2026-02-01', null)])).toBeNull()
  })
  it('lays the active ones out over their months', () => {
    const s = sideBySide([row('porch', '2026-12-05', '2027-01-20'), row('late', '2026-12-10', '2026-12-20'), row('open', '2025-01-01', null)], TODAY)
    expect(s.months.map((m) => m.label)).toEqual(['Sep', 'Oct', 'Nov', 'Dec', 'Jan'])
    const [porch, late, open] = s.bars
    expect(porch.at + porch.width).toBeGreaterThan(s.today)
    expect(porch.percent).toBe(25)
    expect(late).toMatchObject({ late: true, open: false })
    expect(late.at + late.width).toBeCloseTo(s.today)
    expect(open).toMatchObject({ at: 0, width: 100, open: true })
    expect(sideBySide([], TODAY)).toBeNull()
  })
  it('builds the wall from the ground, a board a task', () => {
    const w = wallOf(4, 9)
    expect(w).toHaveLength(9)
    expect(w.filter((b) => b.done)).toHaveLength(4)
    expect(w[0]).toMatchObject({ x: 0, done: true })
    expect(w[0].y + w[0].h).toBeCloseTo(100)
    expect(Math.min(...w.map((b) => b.y))).toBeCloseTo(0)
    expect(wallOf(0, 0)).toEqual([])
    expect(wallOf(1, 1)).toEqual([{ x: 0, y: 0, w: 100, h: 100, done: true }])
    expect(wallOf(199, 200)).toHaveLength(60)
    expect(wallOf(199, 200).filter((b) => !b.done)).toHaveLength(1)
  })
})

describe('the quilt', () => {
  it('works out each month for a daily, weekly and monthly habit', () => {
    const day = habitMonths(habit({ log: { ...logged('2026-12-01', 13, 20), '2026-12-20': 5 } }), TODAY, 3)
    expect(day.map((m) => [m.label, m.ratio])).toEqual([['Oct', null], ['Nov', null], ['Dec', 0.5]])
    // December's weeks so far start on the 7th, 14th and 21st.
    expect(habitMonths(habit({ period: 'week', target: 2, log: { '2026-12-08': 2, '2026-12-15': 1 } }), TODAY, 1)[0].ratio).toBeCloseTo(0.5)
    expect(habitMonths(habit({ period: 'month', target: 4, log: { '2026-12-08': 3 } }), TODAY, 1)[0].ratio).toBe(0.75)
  })
  it('lists the longest runs, by how long they lasted', () => {
    const runs = longestRuns([habit({ log: logged('2026-12-01', 5, 20) }), habit({ id: 'w', period: 'week', target: 1, log: { '2026-12-08': 1, '2026-12-15': 1 } }), habit({ id: 'none' })], TODAY)
    expect(runs.map((r) => [r.habit.id, r.best, r.now])).toEqual([['w', 2, 2], ['h', 5, 0]])
  })
  it('shows a routine’s last scheduled days', () => {
    const r = { id: 'r', days: [5], steps: [{ id: 'a' }, { id: 'b' }], checks: { '2026-12-19': ['a', 'b'], '2026-12-26': ['a'] }, createdAt: at('2026-12-10') }
    expect(routineDays(r, TODAY).map((d) => [d.key, d.state])).toEqual([['2026-12-12', 'empty'], ['2026-12-19', 'met'], ['2026-12-26', 'part']])
  })
  it('puts it in words', () => {
    const months = (...list) => list.map((ratio, i) => ({ key: `2026-${String(i + 10).padStart(2, '0')}-01`, ratio }))
    const q = quiltWords([{ name: 'Read', months: months(0.9, 0.8, 0.9) }, { name: 'Study', months: months(null, 0.2, 0.5) }])
    expect(q).toEqual({ kept: 70, words: ['Read is kept best this month, at 90%.', 'Study grew the most, up 30 points on November.', 'October is the month to beat, at 90%.'] })
    expect(quiltWords([])).toEqual({ kept: null, words: [] })
  })
})
