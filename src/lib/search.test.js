// Automatic checks for Search and the category filter. Run with: npm test

import { describe, expect, it } from 'vitest'
import { highlightParts, matchDestinations, matchesCategory, matchesSearch, pageDestinations, rankByTitle, readableSub, searchEverything, searchTasks, searchWords } from './search'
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

describe('the "Search or jump to" palette (Meridian)', () => {
  const tabs = (...pairs) => pairs.map(([id, label]) => ({ id, label }))
  const nav = [
    { id: 'money', title: 'Money', items: [{ id: 'budget', label: 'Budget' }, { id: 'networth', label: 'Net worth', tabs: tabs(['networth', 'Accounts'], ['savings', 'Goals'], ['debt', 'Debt']) }] },
    { id: 'plan', title: 'Plan', items: [{ id: 'today', label: 'Today', tabs: tabs(['today', 'To do'], ['completed', 'Done']) }, { id: 'notes', label: 'Notes' }] },
  ]
  const pages = pageDestinations(nav)

  it('lists Home, every page, every other tab view, Search and Settings', () => {
    expect(pages.map((p) => p.view)).toEqual(['home', 'budget', 'networth', 'savings', 'debt', 'today', 'completed', 'notes', 'search', 'settings'])
    expect(pages.find((p) => p.view === 'savings')).toMatchObject({ label: 'Goals', crumb: 'Money › Net worth' })
    expect(pages.find((p) => p.view === 'budget')).toMatchObject({ label: 'Budget', crumb: 'Money' })
  })

  it('matches what is typed, best first, and nothing for nothing', () => {
    const views = (q, limit) => matchDestinations(pages, q, limit).map((p) => p.view)
    expect(views('')).toEqual([])
    expect(views('bud')).toEqual(['budget'])
    expect(views('NET')).toEqual(['networth', 'savings', 'debt']) // the page, then its tab views (matched by the page's name)
    expect(views('worth')).toEqual(['networth', 'savings', 'debt'])
    expect(views('goals')).toEqual(['savings'])
    expect(views('do')).toEqual(['completed', 'today']) // "Done" starts with it; "To do" has a word that does
    expect(views('money', 2)).toEqual(['budget', 'networth'])
    expect(views('zzz')).toEqual([])
    expect(views('oney')).toEqual([]) // other words match from their start only
    expect(views('net goals')).toEqual(['savings']) // every word must match
  })

  it('cuts a title at the match, ignoring case and accents', () => {
    expect(highlightParts('Renew car registration', 'ren')).toEqual([{ text: 'Ren', match: true }, { text: 'ew car registration', match: false }])
    expect(highlightParts('Café run', 'cafe')).toEqual([{ text: 'Café', match: true }, { text: ' run', match: false }])
    expect(highlightParts('Budget', 'xyz')).toEqual([{ text: 'Budget', match: false }])
    expect(highlightParts('Budget', '')).toEqual([{ text: 'Budget', match: false }])
  })
})

describe('Search or jump to: ordering and wording', () => {
  const nav = [{ title: 'Plan', items: [{ id: 'today', label: 'Today', tabs: [{ id: 'today', label: 'To do' }, { id: 'completed', label: 'Done' }] }, { id: 'notes', label: 'Notes' }] }]

  it('takes extra views (placed after another) and other words to find a page by', () => {
    const more = pageDestinations(nav, { extra: [{ view: 'bucket', label: 'Someday', crumb: 'Life', words: 'someday bucket', after: 'today' }], alias: { completed: 'finished' } })
    expect(more.map((p) => p.view)).toEqual(['home', 'today', 'bucket', 'completed', 'notes', 'search', 'settings'])
    expect(matchDestinations(more, 'bucket').map((p) => p.view)).toEqual(['bucket'])
    expect(matchDestinations(more, 'finished').map((p) => p.view)).toEqual(['completed'])
  })

  it('puts titles that start with what was typed first, keeping the order otherwise', () => {
    const rows = ['Lease renewal', 'Current', 'Notes only', 'Rent', 'Passport renewal', 'Renew gym'].map((title) => ({ title }))
    expect(rankByTitle(rows, 'ren').map((r) => r.title)).toEqual(['Rent', 'Renew gym', 'Lease renewal', 'Passport renewal', 'Current', 'Notes only'])
    expect(rankByTitle(rows, '')).toBe(rows)
  })

  it('shows dates and amounts in results in plain form', () => {
    expect(readableSub('2026-12-01 · Housing · -$1450.00', '2026-12-23')).toBe('Dec 1 · Housing · -$1,450.00')
    expect(readableSub('2027-01-14', '2026-12-23')).toBe('Jan 14, 2027')
    expect(readableSub('Atomic Habits · $12.50', '2026-12-23')).toBe('Atomic Habits · $12.50')
    expect(readableSub(null, '2026-12-23')).toBe(null)
  })
})
