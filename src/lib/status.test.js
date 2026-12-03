// Automatic checks for Critical priority, statuses and Completed history. Run with: npm test

import { describe, expect, it } from 'vitest'
import {
  applyStatus,
  countCompletedThisWeek,
  countTodayRemaining,
  createTask,
  getHistoryGroups,
  getTodayGroups,
  getUpcomingGroups,
  isOpen,
  normalizeTask,
  setTaskStatus,
  toggleTaskCompletion,
} from './tasks'

const TODAY = '2026-12-03'
const now = new Date(2026, 11, 3, 10)
const at = (y, m, d, h = 12) => new Date(y, m - 1, d, h).toISOString()
const task = (o) => ({ ...createTask({ title: o.title ?? o.id, ...o }, now), ...o })

describe('Critical priority', () => {
  it('sorts Critical above High, Medium, Low', () => {
    const tasks = ['low', 'critical', 'medium', 'high'].map((p) => task({ id: p, priority: p, dueDate: TODAY }))
    expect(getTodayGroups(tasks, TODAY).dueToday.map((t) => t.id)).toEqual(['critical', 'high', 'medium', 'low'])
  })
  it('loads from storage', () => {
    expect(normalizeTask({ id: 'a', title: 'A', priority: 'critical' }).priority).toBe('critical')
  })
})

describe('statuses', () => {
  it('new tasks are Not started; bad status values fall back to it', () => {
    expect(createTask({ title: 'x' }).status).toBe('not-started')
    expect(normalizeTask({ id: 'a', title: 'A', status: 'bogus' }).status).toBe('not-started')
    expect(normalizeTask({ id: 'a', title: 'A' }).status).toBe('not-started')
  })
  it('cancelling records the time; restoring clears it', () => {
    const t = task({ id: 'a' })
    const c = applyStatus(t, 'cancelled', now)
    expect(c.cancelledAt).toBe(now.toISOString())
    expect(isOpen(c)).toBe(false)
    const r = applyStatus(c, 'not-started', now)
    expect(r.cancelledAt).toBeNull()
    expect(isOpen(r)).toBe(true)
  })
  it('Waiting tasks get their own Today group and are not counted as left to do', () => {
    const tasks = [
      task({ id: 'todo', dueDate: TODAY }),
      task({ id: 'wait', dueDate: TODAY, status: 'waiting' }),
      task({ id: 'waitOld', dueDate: '2026-11-30', status: 'waiting' }),
      task({ id: 'prog', dueDate: '2026-11-30', status: 'in-progress' }),
      task({ id: 'waitLater', dueDate: '2026-12-10', status: 'waiting' }),
    ]
    const g = getTodayGroups(tasks, TODAY)
    expect(g.dueToday.map((t) => t.id)).toEqual(['todo'])
    expect(g.overdue.map((t) => t.id)).toEqual(['prog'])
    expect(g.waiting.map((t) => t.id)).toEqual(['waitOld', 'wait'])
    expect(countTodayRemaining(tasks, TODAY)).toBe(2)
  })
  it('cancelled tasks leave Today and Upcoming', () => {
    const tasks = [
      task({ id: 'c1', dueDate: TODAY, status: 'cancelled', cancelledAt: now.toISOString() }),
      task({ id: 'c2', dueDate: '2026-12-20', status: 'cancelled', cancelledAt: now.toISOString() }),
    ]
    const g = getTodayGroups(tasks, TODAY)
    expect([...g.overdue, ...g.dueToday, ...g.waiting, ...g.doneToday]).toEqual([])
    expect(getUpcomingGroups(tasks, TODAY).flatMap((x) => x.tasks)).toEqual([])
    expect(countTodayRemaining(tasks, TODAY)).toBe(0)
  })
  it('the next copy of a repeating task starts as Not started', () => {
    const t = task({ id: 'r', dueDate: TODAY, status: 'in-progress', repeat: { unit: 'week', interval: 1 } })
    const after = toggleTaskCompletion([t], 'r', TODAY, now)
    expect(after[1].status).toBe('not-started')
  })
})

describe('Completed history', () => {
  const tasks = [
    task({ id: 'today', completed: true, completedAt: at(2026, 12, 3, 9) }),
    task({ id: 'today2', completed: true, completedAt: at(2026, 12, 3, 11) }),
    task({ id: 'yesterday', completed: true, completedAt: at(2026, 12, 2) }),
    task({ id: 'week', completed: true, completedAt: at(2026, 11, 28) }),
    task({ id: 'month', completed: true, completedAt: at(2026, 11, 10) }),
    task({ id: 'earlier', completed: true, completedAt: at(2026, 9, 1) }),
    task({ id: 'cancel', status: 'cancelled', cancelledAt: at(2026, 12, 2, 8) }),
    task({ id: 'open', dueDate: TODAY }),
  ]
  it('groups by how long ago, newest first, including cancelled', () => {
    const g = Object.fromEntries(getHistoryGroups(tasks, TODAY).map((x) => [x.id, x.tasks.map((t) => t.id)]))
    expect(g).toEqual({
      today: ['today2', 'today'],
      yesterday: ['yesterday', 'cancel'],
      week: ['week'],
      month: ['month'],
      earlier: ['earlier'],
    })
  })
  it('counts completed (not cancelled) in the last 7 days', () => {
    expect(countCompletedThisWeek(tasks, TODAY)).toBe(4)
  })
})

describe('cancelling one occurrence of a repeating task', () => {
  const rep = () => task({ id: 'bill', dueDate: '2026-12-10', repeat: { unit: 'month', interval: 1, anchorDay: 10 } })

  it('skips just this one: the next copy is still created', () => {
    const after = setTaskStatus([rep()], 'bill', 'cancelled', TODAY, now)
    expect(after).toHaveLength(2)
    expect(after[0]).toMatchObject({ status: 'cancelled', completed: false })
    expect(after[0].nextTaskId).toBe(after[1].id)
    expect(after[1]).toMatchObject({ dueDate: '2027-01-10', status: 'not-started', completed: false })
  })
  it('restoring removes the untouched copy', () => {
    const cancelled = setTaskStatus([rep()], 'bill', 'cancelled', TODAY, now)
    const restored = setTaskStatus(cancelled, 'bill', 'not-started', TODAY, now)
    expect(restored).toHaveLength(1)
    expect(restored[0]).toMatchObject({ status: 'not-started', nextTaskId: null })
  })
  it('cancelling then completing does not create a second copy', () => {
    const cancelled = setTaskStatus([rep()], 'bill', 'cancelled', TODAY, now)
    const restored = setTaskStatus(cancelled.map((t, i) => (i === 1 ? { ...t, notes: 'edited', updatedAt: 'later' } : t)), 'bill', 'in-progress', TODAY, now)
    expect(restored).toHaveLength(2) // edited copy is kept
    const done = toggleTaskCompletion(restored, 'bill', TODAY, now)
    expect(done).toHaveLength(2) // no duplicate copy
  })
  it('switching between other statuses never creates copies', () => {
    const a = setTaskStatus([rep()], 'bill', 'waiting', TODAY, now)
    const b = setTaskStatus(a, 'bill', 'in-progress', TODAY, now)
    expect(b).toHaveLength(1)
  })
})
