// Automatic checks for repeating tasks. Run with: npm test

import { describe, expect, it } from 'vitest'
import { describeRepeat, nextDueDate, normalizeRepeat, presetFor, stepDate, withAnchor } from './repeat'
import { createTask, normalizeTask, toggleTaskCompletion } from './tasks'

const monthly = (anchorDay) => ({ unit: 'month', interval: 1, ...(anchorDay ? { anchorDay } : {}) })

describe('stepping dates forward', () => {
  it('daily, weekly, every 2 weeks', () => {
    expect(stepDate('2026-12-31', { unit: 'day', interval: 1 })).toBe('2027-01-01')
    expect(stepDate('2026-12-02', { unit: 'week', interval: 1 })).toBe('2026-12-09')
    expect(stepDate('2026-12-02', { unit: 'week', interval: 2 })).toBe('2026-12-16')
  })
  it('monthly keeps the same day', () => {
    expect(stepDate('2026-12-10', monthly(10))).toBe('2027-01-10')
  })
  it('monthly on the 31st: short months use their last day, then back to the 31st', () => {
    const r = monthly(31)
    expect(stepDate('2027-01-31', r)).toBe('2027-02-28')
    expect(stepDate('2027-02-28', r)).toBe('2027-03-31')
    expect(stepDate('2027-03-31', r)).toBe('2027-04-30')
  })
  it('leap years: Feb 29 yearly lands on Feb 28, then Feb 29 again', () => {
    const r = { unit: 'year', interval: 1, anchorDay: 29 }
    expect(stepDate('2028-02-29', r)).toBe('2029-02-28')
    expect(stepDate('2031-02-28', r)).toBe('2032-02-29')
  })
  it('every 6 months (a half-yearly bill)', () => {
    expect(stepDate('2027-01-23', { unit: 'month', interval: 6, anchorDay: 23 })).toBe('2027-07-23')
  })
})

describe('next due date (stick to the schedule)', () => {
  it('finished late: next one stays on the schedule', () => {
    // Rent due Dec 1, paid Dec 4 → next due Jan 1
    expect(nextDueDate('2026-12-01', monthly(1), '2026-12-04')).toBe('2027-01-01')
  })
  it('finished early: next one is still one step after the due date', () => {
    expect(nextDueDate('2026-12-10', monthly(10), '2026-12-02')).toBe('2027-01-10')
  })
  it('far behind: skips forward instead of creating overdue copies', () => {
    // Daily task due Nov 27, done Dec 2 → next is today (Dec 2), not Nov 28
    expect(nextDueDate('2026-11-27', { unit: 'day', interval: 1 }, '2026-12-02')).toBe('2026-12-02')
    // Weekly due Nov 4, done Dec 2 → Dec 2 (Nov 4 + 4 weeks)
    expect(nextDueDate('2026-11-04', { unit: 'week', interval: 1 }, '2026-12-02')).toBe('2026-12-02')
    // Monthly due Sep 15, done Dec 2 → Dec 15
    expect(nextDueDate('2026-09-15', monthly(15), '2026-12-02')).toBe('2026-12-15')
  })
})

describe('repeat data', () => {
  it('rejects bad repeat data', () => {
    expect(normalizeRepeat(null)).toBeNull()
    expect(normalizeRepeat({ unit: 'fortnight', interval: 1 })).toBeNull()
    expect(normalizeRepeat({ unit: 'day', interval: 0 })).toBeNull()
    expect(normalizeRepeat({ unit: 'day', interval: 1.5 })).toBeNull()
    expect(normalizeRepeat({ unit: 'day', interval: 9999 })).toBeNull()
    expect(normalizeRepeat({ unit: 'week', interval: 2, anchorDay: 9 })).toEqual({ unit: 'week', interval: 2 })
    expect(normalizeRepeat({ unit: 'month', interval: '3', anchorDay: 31 })).toEqual({ unit: 'month', interval: 3, anchorDay: 31 })
  })
  it('anchor day comes from the due date for months/years only', () => {
    expect(withAnchor({ unit: 'month', interval: 1 }, '2026-12-31')).toEqual({ unit: 'month', interval: 1, anchorDay: 31 })
    expect(withAnchor({ unit: 'day', interval: 1 }, '2026-12-31')).toEqual({ unit: 'day', interval: 1 })
    expect(withAnchor(null, '2026-12-31')).toBeNull()
  })
  it('labels and form presets', () => {
    expect(describeRepeat({ unit: 'month', interval: 1 })).toBe('Monthly')
    expect(describeRepeat({ unit: 'month', interval: 6 })).toBe('Every 6 months')
    expect(presetFor(null)).toBe('none')
    expect(presetFor({ unit: 'week', interval: 1 })).toBe('weekly')
    expect(presetFor({ unit: 'week', interval: 2 })).toBe('custom')
  })
  it('a repeating task with no date starts today', () => {
    const t = createTask({ title: 'Stretch', repeat: { unit: 'day', interval: 1 } }, new Date(2026, 11, 2, 9))
    expect(t.dueDate).toBe('2026-12-02')
  })
  it('old tasks without repeat info still load', () => {
    const t = normalizeTask({ id: 'x', title: 'Old' })
    expect(t.repeat).toBeNull()
    expect(t.nextTaskId).toBeNull()
  })
})

describe('completing a repeating task', () => {
  const TODAY = '2026-12-02'
  const now = new Date(2026, 11, 2, 10)
  const base = () => ({
    ...createTask(
      {
        title: 'Log music streaming payment',
        dueDate: '2026-12-10',
        priority: 'low',
        category: 'finance',
        notes: '$11.49',
        subtasks: [{ id: 's1', title: 'Open app', done: true }],
        repeat: { unit: 'month', interval: 1 },
      },
      now,
    ),
    id: 'orig',
  })

  it('adds the next copy right away, with steps unticked', () => {
    const after = toggleTaskCompletion([base()], 'orig', TODAY, now)
    expect(after).toHaveLength(2)
    const [orig, copy] = after
    expect(orig.completed).toBe(true)
    expect(orig.nextTaskId).toBe(copy.id)
    expect(copy).toMatchObject({
      title: 'Log music streaming payment',
      dueDate: '2027-01-10',
      priority: 'low',
      category: 'finance',
      notes: '$11.49',
      completed: false,
      repeat: { unit: 'month', interval: 1, anchorDay: 10 },
    })
    expect(copy.subtasks.map((s) => [s.title, s.done])).toEqual([['Open app', false]])
    expect(copy.id).not.toBe('orig')
  })

  it('unticking removes the untouched copy', () => {
    const done = toggleTaskCompletion([base()], 'orig', TODAY, now)
    const undone = toggleTaskCompletion(done, 'orig', TODAY, now)
    expect(undone).toHaveLength(1)
    expect(undone[0]).toMatchObject({ id: 'orig', completed: false, nextTaskId: null })
  })

  it('unticking keeps the copy if you already changed it, and re-ticking does not duplicate it', () => {
    const done = toggleTaskCompletion([base()], 'orig', TODAY, now)
    const edited = done.map((t, i) => (i === 1 ? { ...t, notes: 'changed', updatedAt: new Date(2026, 11, 2, 11).toISOString() } : t))
    const undone = toggleTaskCompletion(edited, 'orig', TODAY, now)
    expect(undone).toHaveLength(2)
    const redone = toggleTaskCompletion(undone, 'orig', TODAY, now)
    expect(redone).toHaveLength(2)
  })

  it('non-repeating tasks just toggle', () => {
    const t = { ...createTask({ title: 'One-off', dueDate: TODAY }, now), id: 'one' }
    const after = toggleTaskCompletion([t], 'one', TODAY, now)
    expect(after).toHaveLength(1)
    expect(after[0].completed).toBe(true)
  })

  it('completing the copy creates the one after it (chain continues)', () => {
    const first = toggleTaskCompletion([base()], 'orig', TODAY, now)
    const copyId = first[1].id
    const second = toggleTaskCompletion(first, copyId, TODAY, now)
    expect(second).toHaveLength(3)
    expect(second[2].dueDate).toBe('2027-02-10')
  })
})

describe('"count from when it\'s done" (Step 42, chores)', () => {
  const weeklyAfter = { unit: 'week', interval: 1, fromDone: true }

  it('the next date is one step after the day it was done', () => {
    expect(nextDueDate('2026-12-03', weeklyAfter, '2026-12-05')).toBe('2026-12-12') // done 2 days late
    expect(nextDueDate('2026-12-03', weeklyAfter, '2026-12-01')).toBe('2026-12-08') // done early
    expect(nextDueDate('2026-12-03', { unit: 'week', interval: 1 }, '2026-12-05')).toBe('2026-12-10') // the usual way
  })

  it('is kept when saved, shown in the label, and kept by withAnchor', () => {
    expect(normalizeRepeat({ ...weeklyAfter })).toEqual(weeklyAfter)
    expect(normalizeRepeat({ unit: 'week', interval: 1, fromDone: 'yes' })).toEqual({ unit: 'week', interval: 1 })
    expect(describeRepeat(weeklyAfter)).toBe('Weekly after done')
    expect(describeRepeat({ unit: 'week', interval: 2, fromDone: true })).toBe('Every 2 weeks after done')
    expect(withAnchor({ unit: 'month', interval: 1, fromDone: true }, '2026-12-05')).toEqual({ unit: 'month', interval: 1, anchorDay: 5, fromDone: true })
    expect(presetFor(weeklyAfter)).toBe('weekly')
  })

  it('completing a chore late adds the next copy counted from today; a monthly one moves its day', () => {
    const chore = createTask({ title: 'Change sheets', dueDate: '2026-12-03', repeat: { unit: 'week', interval: 2, fromDone: true } })
    let list = toggleTaskCompletion([chore], chore.id, '2026-12-06')
    expect(list[1]).toMatchObject({ dueDate: '2026-12-20', repeat: { unit: 'week', interval: 2, fromDone: true } })
    const monthlyChore = createTask({ title: 'Declutter', dueDate: '2026-12-05', repeat: { unit: 'month', interval: 1, fromDone: true } })
    list = toggleTaskCompletion([monthlyChore], monthlyChore.id, '2026-12-09')
    expect(list[1].dueDate).toBe('2027-01-09')
    expect(list[1].repeat.anchorDay).toBe(9)
    expect(normalizeTask(list[1]).repeat.fromDone).toBe(true)
  })
})
