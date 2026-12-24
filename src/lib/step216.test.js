import { describe, expect, it } from 'vitest'
import { normalizeProject, finishedDay, toggleProject } from './projects'
import { applyStatus, closedDay, countCompletedThisWeek, createTask, normalizeTask, setTaskStatus, toggleTaskCompletion } from './tasks'
import { guessCategory } from './transactions'

const task = (over = {}) => ({ ...createTask({ title: 'Call the bank' }), ...over })

describe('the day something was finished (Step 216)', () => {
  // As if it was ticked on Monday evening somewhere else: here the same moment is another day.
  const away = { completed: true, completedAt: '2026-12-25T12:00:00.000Z', closedOn: '2026-12-21' }

  it('stays the day it was where you were', () => {
    expect(closedDay(task(away))).toBe('2026-12-21')
    expect(normalizeTask(task(away)).closedOn).toBe('2026-12-21')
    expect(countCompletedThisWeek([task(away)], '2026-12-30')).toBe(0)
  })

  it('is written when ticked, and goes when unticked', () => {
    const now = new Date(2026, 11, 21, 23, 30)
    const t = task()
    const [done] = toggleTaskCompletion([t], t.id, '2026-12-21', now)
    expect(done.closedOn).toBe('2026-12-21')
    const [open] = toggleTaskCompletion([done], t.id, '2026-12-22', new Date(2026, 11, 22))
    expect('closedOn' in open).toBe(false)
  })

  it('is written when cancelled, and a finished task keeps its own day', () => {
    const now = new Date(2026, 11, 22, 9)
    expect(applyStatus(task(), 'cancelled', now).closedOn).toBe('2026-12-22')
    expect(applyStatus(task(away), 'cancelled', now).closedOn).toBe('2026-12-21')
    expect('closedOn' in applyStatus(applyStatus(task(), 'cancelled', now), 'todo', now)).toBe(false)
  })

  it('is not copied to the next repeat', () => {
    const t = task({ dueDate: '2026-12-21', repeat: { unit: 'day', interval: 1 } })
    const next = setTaskStatus([t], t.id, 'cancelled', '2026-12-21').find((x) => x.id !== t.id)
    expect('closedOn' in next).toBe(false)
  })

  it('is worked out for things finished before, and left out for open ones', () => {
    const at = new Date(2026, 5, 3, 12).toISOString()
    expect(normalizeTask(task({ completed: true, completedAt: at })).closedOn).toBe('2026-06-03')
    expect('closedOn' in normalizeTask(task())).toBe(false)
    expect(normalizeTask(task({ completed: true, completedAt: 'nonsense' }))).not.toBeNull()
  })

  it('works for projects', () => {
    const p = normalizeProject({ id: 'p', name: 'Garden' })
    const done = toggleProject(p, new Date(2026, 11, 21, 23))
    expect(finishedDay(done)).toBe('2026-12-21')
    expect(normalizeProject({ ...done, completedAt: '2026-12-25T12:00:00.000Z' }).completedOn).toBe('2026-12-21')
    expect(finishedDay(toggleProject(done))).toBeNull()
  })
})

describe('guessing a category from the place (Step 216: one pass over the list)', () => {
  const t = (description, category, over = {}) => ({ description, category, account: 'Card', type: 'expense', ...over })
  it('takes the same place first, then one that starts the same, each time the latest', () => {
    const list = [t('Corner Shop #1', 'Food'), t('Corner Shop #2', 'Snacks'), t('Corner Shop East', 'Gifts'), t('Corner Shop', 'Moves', { type: 'transfer' })]
    expect(guessCategory(list, 'CORNER SHOP 99').category).toBe('Snacks')
    expect(guessCategory(list, 'Corner Shop West').category).toBe('Gifts')
    expect(guessCategory(list, 'Elsewhere')).toBeNull()
  })
})
