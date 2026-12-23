// Automatic checks for a project's page groups. Run with: npm test

import { describe, expect, it } from 'vitest'
import { projectBoard } from './projectBoard'
import { createTask } from './tasks'

const TODAY = '2026-12-23' // Wednesday
const task = (title, dueDate, extra = {}) => ({ ...createTask({ title, dueDate, projectId: 'p1' }), ...extra })

describe('projectBoard', () => {
  it('groups open tasks by when they are due, with waiting ones on their own', () => {
    const tasks = [
      task('late', '2026-12-20'),
      task('now', TODAY),
      task('soon', '2026-12-26'),
      task('next week', '2026-12-30'),
      task('far', '2027-02-01'),
      task('someday', null),
      task('asked', '2026-12-27', { status: 'waiting' }),
      task('asked, no date', null, { status: 'waiting' }),
      task('late and waiting', '2026-12-01', { status: 'waiting' }),
      task('done', '2026-12-24', { completed: true, status: 'completed' }),
      { ...task('elsewhere', TODAY), projectId: 'p2' },
    ]
    const board = projectBoard(tasks, 'p1', TODAY)
    expect(board.map((g) => [g.id, g.tasks.map((t) => t.title)])).toEqual([
      ['overdue', ['late and waiting', 'late']],
      ['today', ['now']],
      ['week', ['soon']],
      ['waiting', ['asked', 'asked, no date']],
      ['later', ['next week', 'far']],
      ['nodate', ['someday']],
    ])
    expect(board.map((g) => g.label)).toEqual(['Late', 'Today', 'This week', 'Waiting on someone', 'Later', 'No date'])
  })

  it('leaves empty groups out', () => {
    expect(projectBoard([task('far', '2027-02-01')], 'p1', TODAY).map((g) => g.id)).toEqual(['later'])
    expect(projectBoard([], 'p1', TODAY)).toEqual([])
  })
})
