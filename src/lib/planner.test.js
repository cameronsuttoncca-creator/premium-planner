// Automatic checks for the Planner (Week and Month views). Run with: npm test

import { describe, expect, it } from 'vitest'
import {
  dateBars,
  addMonthsToKey,
  getPlannerDays,
  matchesProject,
  monthGrid,
  moveTaskTo,
  periodSummary,
  previewDates,
  startOfCalendarWeek, startOfWeek,
  weekDays,
  weekName,
} from './planner'
import { datesByDay } from './importantDates'
import { createTask } from './tasks'

const TODAY = '2026-12-03' // a Thursday
const task = (o) => ({ ...createTask({ title: o.title ?? o.id, ...o }), ...o })

describe('weeks and months', () => {
  it("the calendar's weeks start on Sunday (Step 247)", () => {
    expect(startOfCalendarWeek(TODAY)).toBe('2026-11-29')
    expect(startOfCalendarWeek('2026-11-29')).toBe('2026-11-29') // Sunday stays
    expect(startOfCalendarWeek('2026-12-05')).toBe('2026-11-29') // Saturday is the last day
    expect([weekName('2026-11-29', TODAY), weekName('2026-12-06', TODAY), weekName('2026-11-22', TODAY)]).toEqual(['This week', 'Next week', 'Last week'])
  })
  it('what is counted by the week still starts on Monday', () => {
    expect(startOfWeek(TODAY)).toBe('2026-11-30')
    expect(startOfWeek('2026-11-30')).toBe('2026-11-30') // Monday stays
    expect(startOfWeek('2026-12-06')).toBe('2026-11-30') // Sunday belongs to the week before
    expect(weekDays(TODAY)).toEqual([
      '2026-11-29', '2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05',
    ])
  })
  it('the month grid covers the whole month in full weeks', () => {
    const dec = monthGrid(TODAY)
    expect(dec).toHaveLength(5)
    expect(dec[0][0]).toBe('2026-11-29')
    expect(dec.at(-1).at(-1)).toBe('2027-01-02')
    expect(monthGrid('2026-02-10')).toHaveLength(4) // Feb 2026 starts on a Sunday
    expect(monthGrid('2026-08-01')).toHaveLength(6) // Aug 2026 needs six rows
  })
  it('month arrows land on the 1st and cross years', () => {
    expect(addMonthsToKey('2026-12-31', 1)).toBe('2027-01-01')
    expect(addMonthsToKey('2026-01-15', -1)).toBe('2025-12-01')
  })
})

describe('repeat previews', () => {
  it('shows every future date of a monthly bill', () => {
    const t = task({ id: 'rent', dueDate: '2026-12-01', repeat: { unit: 'month', interval: 1, anchorDay: 1 } })
    expect(previewDates(t, '2026-12-01', '2027-03-31', TODAY)).toEqual(['2027-01-01', '2027-02-01', '2027-03-01'])
  })
  it('an overdue repeating task previews from today onward (like completing it would)', () => {
    const t = task({ id: 'd', dueDate: '2026-11-25', repeat: { unit: 'week', interval: 1 } })
    expect(previewDates(t, '2026-11-01', '2026-12-31', TODAY)).toEqual(['2026-12-09', '2026-12-16', '2026-12-23', '2026-12-30'])
  })
  it('completed, cancelled and one-off tasks have no previews', () => {
    const r = { unit: 'day', interval: 1 }
    expect(previewDates(task({ id: 'a', dueDate: TODAY, repeat: r, completed: true }), TODAY, '2026-12-10', TODAY)).toEqual([])
    expect(previewDates(task({ id: 'b', dueDate: TODAY, repeat: r, status: 'cancelled' }), TODAY, '2026-12-10', TODAY)).toEqual([])
    expect(previewDates(task({ id: 'c', dueDate: TODAY }), TODAY, '2026-12-10', TODAY)).toEqual([])
  })
  it('month-end bills keep their day', () => {
    const t = task({ id: 'e', dueDate: '2026-12-31', repeat: { unit: 'month', interval: 1, anchorDay: 31 } })
    expect(previewDates(t, '2027-01-01', '2027-03-31', TODAY)).toEqual(['2027-01-31', '2027-02-28', '2027-03-31'])
  })
})

describe('planner days', () => {
  const tasks = [
    task({ id: 'low', dueDate: TODAY, priority: 'low' }),
    task({ id: 'crit', dueDate: TODAY, priority: 'critical' }),
    task({ id: 'done', dueDate: TODAY, priority: 'critical', completed: true, completedAt: '2026-12-03T09:00:00' }),
    task({ id: 'cancel', dueDate: TODAY, status: 'cancelled' }),
    task({ id: 'nodate' }),
    task({ id: 'weekly', dueDate: '2026-12-01', repeat: { unit: 'week', interval: 1 }, projectId: 'p' }),
  ]
  it('places tasks on their day: open first by priority, then completed; cancelled hidden', () => {
    const days = getPlannerDays(tasks, '2026-11-30', '2026-12-06', TODAY)
    expect(days[TODAY].tasks.map((t) => t.id)).toEqual(['crit', 'low', 'done'])
    expect(days['2026-12-01'].tasks.map((t) => t.id)).toEqual(['weekly'])
    expect(Object.values(days).flatMap((d) => d.tasks).map((t) => t.id)).not.toContain('nodate')
  })
  it('adds previews for repeating tasks', () => {
    const days = getPlannerDays(tasks, '2026-12-01', '2026-12-31', TODAY)
    const withPreviews = Object.entries(days).filter(([, d]) => d.previews.length).map(([k]) => k)
    expect(withPreviews).toEqual(['2026-12-08', '2026-12-15', '2026-12-22', '2026-12-29'])
    expect(days['2026-12-08'].previews[0]).toMatchObject({ id: 'weekly@2026-12-08', date: '2026-12-08' })
  })
  it('filters by project', () => {
    expect(matchesProject({ projectId: null }, 'none')).toBe(true)
    expect(matchesProject({ projectId: 'p' }, 'none')).toBe(false)
    const days = getPlannerDays(tasks, '2026-11-30', '2026-12-06', TODAY, 'p')
    expect(Object.values(days).flatMap((d) => d.tasks).map((t) => t.id)).toEqual(['weekly'])
    const none = getPlannerDays(tasks, '2026-11-30', '2026-12-06', TODAY, 'none')
    expect(none[TODAY].tasks.map((t) => t.id)).toEqual(['crit', 'low', 'done'])
  })
})

describe('moving a task by drag and drop', () => {
  it('changes only the due date of that task', () => {
    const tasks = [task({ id: 'a', dueDate: TODAY }), task({ id: 'b', dueDate: TODAY })]
    const moved = moveTaskTo(tasks, 'a', '2026-12-05')
    expect(moved.map((t) => t.dueDate)).toEqual(['2026-12-05', TODAY])
    expect(moved[1]).toBe(tasks[1])
  })
  it('a moved monthly task follows its new day, like editing the date', () => {
    const t = task({ id: 'bill', dueDate: '2026-12-10', repeat: { unit: 'month', interval: 1, anchorDay: 10 } })
    const [m] = moveTaskTo([t], 'bill', '2026-12-12')
    expect(m.repeat).toEqual({ unit: 'month', interval: 1, anchorDay: 12 })
  })
  it('completed tasks are not moved', () => {
    const t = task({ id: 'x', dueDate: TODAY, completed: true, completedAt: '2026-12-03T09:00:00' })
    expect(moveTaskTo([t], 'x', '2026-12-05')[0].dueDate).toBe(TODAY)
  })
})

describe('the summary row above the calendar', () => {
  const tasks = [
    task({ id: 'a', dueDate: TODAY, duration: 30 }),
    task({ id: 'b', dueDate: TODAY, duration: 45, completed: true, completedAt: '2026-12-03T09:00:00' }),
    task({ id: 'late', dueDate: '2026-12-01' }),
    task({ id: 'gone', dueDate: TODAY, status: 'cancelled', duration: 600 }),
    task({ id: 'gym', dueDate: '2026-12-04', duration: 60, repeat: { unit: 'week', interval: 1 } }),
  ]
  it('counts tasks, done, overdue and planned time for a week', () => {
    const days = getPlannerDays(tasks, '2026-11-30', '2026-12-06', TODAY)
    expect(periodSummary(days, weekDays(TODAY), TODAY)).toEqual({ tasks: 4, done: 1, overdue: 1, planned: 135, repeats: 0 })
  })
  it('counts repeats coming up, and only the days asked for', () => {
    const grid = monthGrid(TODAY).flat()
    const days = getPlannerDays(tasks, grid[0], grid.at(-1), TODAY)
    const december = grid.filter((k) => k.startsWith('2026-12'))
    // gym previews on Dec 11, 18, 25 (Jan 1 is outside December)
    expect(periodSummary(days, december, TODAY)).toEqual({ tasks: 4, done: 1, overdue: 1, planned: 135 + 180, repeats: 3 })
  })
})

describe('month view bars for dates that last several days (Step 76)', () => {
  it('runs a bar across its days, cut at the week and month edges, with lanes for overlaps', () => {
    // December 2026: Tue 1 … Thu 31; weeks start on Sunday (Nov 29).
    const grid = monthGrid('2026-12-10')
    const trip = { id: 't', title: 'Beach trip', date: '2026-12-11', endDate: '2026-12-15' } // Fri 11 – Tue 15
    const conf = { id: 'c', title: 'Conference', date: '2026-12-12', endDate: '2026-12-13' } // Sat 12 – Sun 13
    const one = { id: 'o', title: 'Birthday', date: '2026-12-12' }
    const turn = { id: 'n', title: 'New year trip', date: '2026-12-30', endDate: '2027-01-02' }
    const map = datesByDay([trip, conf, one, turn], grid[0][0], grid.at(-1)[6])
    const weeks = dateBars(grid, map)
    const w2 = weeks[1] // Dec 6 – 12
    expect(w2.lanes).toBe(2)
    expect(w2.bars.map((b) => [b.item.title, b.key, b.col, b.span, b.lane, b.cutStart, b.cutEnd])).toEqual([
      ['Beach trip', '2026-12-11', 5, 2, 0, false, true],
      ['Conference', '2026-12-12', 6, 1, 1, false, true],
    ])
    expect(weeks[2].bars.map((b) => [b.key, b.span, b.cutStart, b.cutEnd])).toEqual([
      ['2026-12-13', 3, true, false],
      ['2026-12-13', 1, true, false],
    ])
    // The last week holds Dec 30–31 and Jan 1–2: the bar is cut where the month changes.
    const last = weeks.at(-1).bars.map((b) => [b.key, b.span, b.cutStart, b.cutEnd])
    expect(last).toEqual([
      ['2026-12-30', 2, false, true],
      ['2027-01-01', 2, true, false],
    ])
    expect(weeks[0]).toEqual({ lanes: 0, bars: [] })
  })
})
