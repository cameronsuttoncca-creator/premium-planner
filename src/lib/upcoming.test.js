// Automatic checks for the Upcoming page as a countdown (Step 78). Run with: npm test

import { describe, expect, it } from 'vitest'
import { createTask } from './tasks'
import { countdownGroups, daysLeft, noDateTasks, urgentTasks, waitingTasks } from './upcoming'

// Thursday, Dec 10 2026: this week runs to Sat Dec 12, next week is Dec 13–19 (Step 247).
const TODAY = '2026-12-10'
const task = (o) => ({ ...createTask({ title: o.id, ...o }), ...o })
const tasks = [
  task({ id: 'late', dueDate: '2026-12-08', priority: 'high', status: 'waiting' }),
  task({ id: 'today', dueDate: '2026-12-10', priority: 'critical' }),
  task({ id: 'fri', dueDate: '2026-12-11', priority: 'high' }),
  task({ id: 'sun', dueDate: '2026-12-13', status: 'waiting' }),
  task({ id: 'mon', dueDate: '2026-12-14', priority: 'critical' }),
  task({ id: 'sun2', dueDate: '2026-12-20', priority: 'low' }),
  task({ id: 'far', dueDate: '2027-01-05', priority: 'high' }),
  task({ id: 'far2', dueDate: '2027-02-01', priority: 'high' }),
  task({ id: 'nodate-low', priority: 'low' }),
  task({ id: 'nodate-high', priority: 'high', status: 'waiting' }),
  task({ id: 'done', dueDate: '2026-12-12', priority: 'critical', completed: true, completedAt: '2026-12-09T10:00:00' }),
  task({ id: 'gone', dueDate: '2026-12-12', priority: 'high', status: 'cancelled' }),
]
const ids = (list) => list.map((t) => t.id)

describe('the Upcoming countdown (Step 78)', () => {
  it('groups open tasks due after today into This week / Next week / Later, by date', () => {
    const groups = countdownGroups(tasks, TODAY)
    expect(groups.map((g) => [g.label, ids(g.tasks)])).toEqual([
      ['This week', ['fri']],
      ['Next week', ['sun', 'mon']],
      ['Later', ['sun2', 'far', 'far2']],
    ])
    expect(daysLeft(groups[0].tasks[0], TODAY)).toBe(1)
    expect(daysLeft(groups[1].tasks[1], TODAY)).toBe(4)
  })

  it('leaves out empty groups; on a Saturday, "This week" is empty', () => {
    const groups = countdownGroups(tasks, '2026-12-12')
    expect(groups.map((g) => g.id)).toEqual(['next', 'later'])
  })

  it('the urgent cards: the soonest Critical / High tasks after today, at most 4', () => {
    expect(ids(urgentTasks(tasks, TODAY))).toEqual(['fri', 'mon', 'far', 'far2'])
    expect(ids(urgentTasks(tasks, TODAY, 2))).toEqual(['fri', 'mon'])
  })

  it('no due date (most important first) and waiting on others (dated first, then undated)', () => {
    expect(ids(noDateTasks(tasks))).toEqual(['nodate-high', 'nodate-low'])
    expect(ids(waitingTasks(tasks))).toEqual(['late', 'sun', 'nodate-high'])
  })
})
