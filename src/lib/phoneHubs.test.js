// Automatic checks for the phone's section hubs (Step 92). Run with: npm test

import { describe, expect, it } from 'vitest'
import { hubOf, lifeHub, moneyHub, plannerHub, HUB_OF } from './phoneHubs'
import { createTask } from './tasks'
import { emptyBudget } from './budget'
import { normalizeHealth } from './health'
import { normalizeTravel } from './travel'
import { normalizeBooks } from './books'
import { normalizeRecipes } from './recipes'
import { normalizePaychecks } from './paychecks'
import { GROUPS } from '../components/navGroups'

const TODAY = '2026-12-10'
const task = (o) => ({ ...createTask({ title: o.id, ...o }), ...o })

describe('which hub a page belongs to', () => {
  it('knows every page in the sidebar groups, and projects belong to Planner', () => {
    for (const g of GROUPS) for (const item of g.items) expect(HUB_OF[item.id]).toBe(g.title.toLowerCase())
    expect(hubOf('hub:money')).toBe('money')
    expect(hubOf('project:abc')).toBe('planner')
    expect(hubOf('home')).toBe(null)
    expect(hubOf('search')).toBe(null)
  })
})

describe('the Planner hub', () => {
  it('counts tasks left today, late ones, and the next 7 days', () => {
    const tasks = [
      task({ id: 'late', dueDate: '2026-12-08' }),
      task({ id: 'a', dueDate: TODAY, duration: 30 }),
      task({ id: 'done', dueDate: TODAY, completed: true, completedAt: new Date(`${TODAY}T09:00:00`).toISOString() }),
      task({ id: 'soon', dueDate: '2026-12-14' }),
      task({ id: 'far', dueDate: '2027-01-30' }),
    ]
    const h = plannerHub({ tasks, habits: [], dates: [], notes: [{ id: 'n', pinned: true }] }, TODAY, { upcoming: 2 })
    expect(h.summary).toMatchObject({ big: '2', unit: 'tasks left', badge: '1 late', line: '1 of 3 done · 30m planned' })
    const row = Object.fromEntries(h.rows.map((r) => [r.id, r]))
    expect(row.today).toMatchObject({ value: '2 left', valueTone: 'danger' })
    expect(row.upcoming).toMatchObject({ sub: '1 in the next 7 days', value: '2' })
    expect(row.notes).toMatchObject({ sub: '1 pinned', value: '1' })
    expect(h.rows.map((r) => r.id)).toEqual(['today', 'upcoming', 'planner', 'habits', 'dates', 'completed', 'notes'])
  })
})

describe('the Money hub', () => {
  it('has no summary without a budget plan, and a row per money page', () => {
    const h = moneyHub({ budget: emptyBudget(), bills: [], paychecks: normalizePaychecks(null) }, TODAY)
    expect(h.summary).toBe(null)
    expect(h.rows.map((r) => r.id)).toEqual(['safe', 'budget', 'transactions', 'bills', 'paychecks', 'whichcard', 'fincal', 'finance', 'report'])
    expect(h.rows.find((r) => r.id === 'bills').sub).toBe('Nothing due this week')
  })
  it('shows the next payday', () => {
    const paychecks = normalizePaychecks({ months: { '2026-12': { checks: [{ id: 'p', name: 'Paycheck 3', date: '2026-12-18', projected: 1512, actual: 0, lines: [] }] } } })
    const h = moneyHub({ budget: emptyBudget(), bills: [], paychecks }, TODAY)
    expect(h.rows.find((r) => r.id === 'paychecks')).toMatchObject({ sub: 'Next: Fri, Dec 18', value: '$1,512' })
  })
})

describe('the Life hub', () => {
  it('describes each life page and puts Settings on its own', () => {
    const books = normalizeBooks({ items: [{ id: 'b', title: 'A Book', status: 'reading' }], goals: { 2026: 10 } })
    const h = lifeHub({ health: normalizeHealth(null), travel: normalizeTravel(null), books, recipes: normalizeRecipes(null) }, TODAY, { syncOn: true })
    const row = Object.fromEntries(h.rows.map((r) => [r.id, r]))
    expect(row.books).toMatchObject({ sub: 'Reading: A Book', value: '0 / 10' })
    expect(row.travel.sub).toBe('No trips planned')
    expect(row.recipes.sub).toBe('Add or import recipes')
    expect(row.learning.sub).toBe('Your subject library')
    expect(h.settings).toEqual({ id: 'settings', sub: 'Sync on · backup & import' })
  })
})

describe('the Money hub (Step 98)', () => {
  it('has no Financial Dashboard row; with no plan the summary is what was kept this month', () => {
    const budget = { ...emptyBudget(), transactions: [
      { date: '2026-12-02', description: 'pay', category: 'Pay', type: 'income', amount: 1000 },
      { date: '2026-12-03', description: 'gas', category: 'Gas', type: 'expense', amount: -250 },
    ] }
    const h = moneyHub({ budget, bills: [], paychecks: normalizePaychecks(null) }, TODAY)
    expect(h.rows.some((r) => r.id === 'dashboard')).toBe(false)
    expect(h.summary.unit).toBe('kept this month')
    expect(h.summary.line).toMatch(/came in · .* went out/)
  })
})
