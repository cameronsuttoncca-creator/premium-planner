// Automatic checks for Search and the category filter. Run with: npm test

import { describe, expect, it } from 'vitest'
import { matchesCategory, matchesSearch, searchTasks, searchWords } from './search'
import { createTask } from './tasks'

const task = (o) => ({ ...createTask({ title: o.title ?? o.id, ...o }), ...o })

describe('matching', () => {
  const t = task({
    id: 'a',
    title: 'Pay off AMEX',
    notes: 'Balance $340 — call Café Bank first',
    subtasks: [{ id: 's', title: 'Log in to the portal', done: false }],
  })
  it('finds words in the title, notes and subtask steps, ignoring capitals and accents', () => {
    expect(matchesSearch(t, searchWords('amex'))).toBe(true)
    expect(matchesSearch(t, searchWords('cafe'))).toBe(true)
    expect(matchesSearch(t, searchWords('PORTAL'))).toBe(true)
    expect(matchesSearch(t, searchWords('$340'))).toBe(true)
  })
  it('every word must match (in any order)', () => {
    expect(matchesSearch(t, searchWords('bank amex'))).toBe(true)
    expect(matchesSearch(t, searchWords('amex visa'))).toBe(false)
  })
  it('matches parts of words, and an empty search matches nothing', () => {
    expect(matchesSearch(t, searchWords('am'))).toBe(true)
    expect(matchesSearch(t, searchWords('   '))).toBe(false)
  })
})

describe('category filter', () => {
  it('"all" lets everything through; otherwise only that category', () => {
    expect(matchesCategory({ category: 'finance' }, 'all')).toBe(true)
    expect(matchesCategory({ category: 'finance' }, 'finance')).toBe(true)
    expect(matchesCategory({ category: 'health' }, 'finance')).toBe(false)
  })
})

describe('search results', () => {
  const tasks = [
    task({ id: 'later', title: 'Pay rent', dueDate: '2026-12-20' }),
    task({ id: 'soon', title: 'Pay phone bill', dueDate: '2026-12-05', category: 'finance' }),
    task({ id: 'nodate', title: 'Pay back Sam' }),
    task({ id: 'old', title: 'Pay car insurance', completed: true, completedAt: '2026-11-01T10:00:00' }),
    task({ id: 'recent', title: 'Pay gym', completed: true, completedAt: '2026-12-01T10:00:00' }),
    task({ id: 'cancel', title: 'Pay for course', status: 'cancelled', cancelledAt: '2026-11-15T10:00:00' }),
    task({ id: 'other', title: 'Run 2 miles' }),
  ]
  it('open tasks by due date (undated last), then completed & cancelled newest first', () => {
    const r = searchTasks(tasks, 'pay')
    expect(r.open.map((t) => t.id)).toEqual(['soon', 'later', 'nodate'])
    expect(r.closed.map((t) => t.id)).toEqual(['recent', 'cancel', 'old'])
  })
  it('the category filter narrows results', () => {
    const r = searchTasks(tasks, 'pay', 'finance')
    expect(r.open.map((t) => t.id)).toEqual(['soon'])
    expect(r.closed).toEqual([])
  })
})
