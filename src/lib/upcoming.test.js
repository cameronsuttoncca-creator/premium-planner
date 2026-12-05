// Automatic checks for the Upcoming page's computer layout. Run with: npm test

import { describe, expect, it } from 'vitest'
import { createTask, getUpcomingGroups } from './tasks'
import { nextDays, splitByDay, upcomingGlance } from './upcoming'

const TODAY = '2026-12-05'
const task = (o) => ({ ...createTask({ title: o.id, ...o }), ...o })
const tasks = [
  task({ id: 'tomorrow', dueDate: '2026-12-06', duration: 30 }),
  task({ id: 'mon-a', dueDate: '2026-12-07', duration: 60 }),
  task({ id: 'mon-b', dueDate: '2026-12-07', status: 'waiting' }),
  task({ id: 'fri', dueDate: '2026-12-11' }),
  task({ id: 'later', dueDate: '2026-12-19', duration: 15 }),
  task({ id: 'far', dueDate: '2027-02-01' }),
  task({ id: 'nodate' }),
  task({ id: 'done', dueDate: '2026-12-07', completed: true, completedAt: '2026-12-04T10:00:00' }),
  task({ id: 'gone', dueDate: '2026-12-08', status: 'cancelled' }),
]

describe('Upcoming on a computer', () => {
  it('splits a list into days', () => {
    const week = getUpcomingGroups(tasks, TODAY).find((g) => g.id === 'week')
    expect(splitByDay(week.tasks).map((d) => [d.date, d.tasks.map((t) => t.id)])).toEqual([
      ['2026-12-07', ['mon-a', 'mon-b']],
      ['2026-12-11', ['fri']],
    ])
  })
  it('counts open tasks for each of the next 14 days', () => {
    const days = nextDays(tasks, TODAY)
    expect(days).toHaveLength(14)
    expect(days[0]).toEqual({ date: '2026-12-06', count: 1, planned: 30 })
    expect(days[1]).toEqual({ date: '2026-12-07', count: 2, planned: 60 })
    expect(days[2].count).toBe(0) // cancelled
    expect(days[13]).toEqual({ date: '2026-12-19', count: 1, planned: 15 })
  })
  it('sums the At a glance numbers', () => {
    expect(upcomingGlance(getUpcomingGroups(tasks, TODAY))).toEqual({ week: 4, weekPlanned: 90, waiting: 1, noDate: 1, total: 7 })
  })
})
