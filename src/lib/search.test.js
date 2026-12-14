// Automatic checks for Search and the category filter. Run with: npm test

import { describe, expect, it } from 'vitest'
import { matchesCategory, matchesSearch, searchEverything, searchTasks, searchWords } from './search'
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

describe('searching everything (Step 107)', () => {
  const data = {
    bills: [{ id: 'b1', name: 'Test Phone Plan', amount: 45, notes: '' }],
    dates: [{ id: 'd1', title: 'Test Passport renewal', date: '2027-03-01' }],
    budget: {
      transactions: [
        { id: 't1', date: '2026-12-01', description: 'Test Grocer', category: 'Groceries', amount: -20.5 },
        { id: 't2', date: '2026-12-09', description: 'Test Grocer', category: 'Groceries', amount: -10 },
      ],
      moneyPlans: { goals: [{ id: 'g1', name: 'Test Passport fund', target: 300 }] },
    },
    habits: [{ id: 'h1', name: 'Read' }],
    routines: [{ id: 'r1', name: 'Morning', steps: [{ id: 's1', title: 'Read the news' }] }],
    travel: { trips: [{ id: 'tr1', name: 'Test Lake Trip', destination: 'Test Lake' }], bucket: [{ id: 'k1', title: 'See the northern lights' }], places: { states: ['Texas'], countries: [{ name: 'Mexico', continent: 'North America' }] } },
    books: { items: [{ id: 'bk1', title: 'Test Novel', author: 'A. Reader' }] },
    recipes: { items: [{ id: 'rc1', name: 'Test Omelet', summary: 'Quick eggs', ingredients: ['2 eggs', 'feta'] }] },
  }
  const found = (q) => Object.fromEntries(searchEverything(data, q).map((g) => [g.id, g.items.map((i) => i.title)]))

  it('finds matches across the app, grouped with the page each opens', () => {
    expect(found('passport')).toEqual({ dates: ['Test Passport renewal'], goals: ['Test Passport fund'] })
    expect(found('grocer').transactions).toEqual(['Test Grocer', 'Test Grocer'])
    expect(searchEverything(data, 'grocer')[0].items[0].sub).toBe('2026-12-09 · Groceries · -$10.00') // newest first
    expect(found('read')).toEqual({ habits: ['Read'], routines: ['Morning'], books: ['Test Novel'] })
    expect(found('feta')).toEqual({ recipes: ['Test Omelet'] })
    expect(found('mexico')).toEqual({ places: ['Mexico'] })
    expect(found('lake')).toEqual({ trips: ['Test Lake Trip'] })
    expect(searchEverything(data, 'lights')[0]).toMatchObject({ id: 'bucket', view: 'bucket' })
    expect(searchEverything(data, '  ')).toEqual([])
  })
})
