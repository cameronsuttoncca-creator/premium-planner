import { describe, expect, it } from 'vitest'
import { emptyBudget } from './budget'
import { budgetEffect, byAttention } from './moneyViews'

const budget = () => {
  const b = emptyBudget()
  b.plans = { '2026-12': { groceries: 300 } }
  b.transactions = [
    { id: 'a', date: '2026-12-02', amount: -280, type: 'expense', category: 'Groceries', description: 'Shop' },
    { id: 'b', date: '2026-12-03', amount: 10, type: 'expense', category: 'Groceries', description: 'Returned' },
    { id: 'c', date: '2026-11-03', amount: -90, type: 'expense', category: 'Groceries', description: 'Shop' },
  ]
  return b
}

describe('budgetEffect: what adding spending does to its category', () => {
  it('adds the amount to what is spent this month and says what is left of the plan', () => {
    expect(budgetEffect(budget(), { category: 'groceries', amount: 20, date: '2026-12-10' })).toEqual({ name: 'Groceries', before: 270, after: 290, planned: 300, left: 10 })
  })

  it('goes negative when it takes the category over plan', () => {
    expect(budgetEffect(budget(), { category: 'Groceries', amount: 45.5, date: '2026-12-10' }).left).toBe(-15.5)
  })

  it('a category with no plan has nothing planned; nothing to say without a category, an amount, or a known category', () => {
    expect(budgetEffect(budget(), { category: 'Gas', amount: 30, date: '2026-12-10' })).toEqual({ name: 'Gas', before: 0, after: 30, planned: 0, left: -30 })
    expect(budgetEffect(budget(), { category: '', amount: 30, date: '2026-12-10' })).toBeNull()
    expect(budgetEffect(budget(), { category: 'Gas', amount: 0, date: '2026-12-10' })).toBeNull()
    expect(budgetEffect(budget(), { category: 'Made up', amount: 5, date: '2026-12-10' })).toBeNull()
  })
})

describe('byAttention: the most pressing categories first', () => {
  it('over, then no plan, then near the limit; the rest by share used, untouched last', () => {
    const e = (name, status, spent, planned) => ({ name, status, spent, planned })
    const { attention, rest } = byAttention([e('Calm', 'ok', 10, 100), e('Idle', 'untouched', 0, 50), e('Near', 'near', 90, 100), e('Busy', 'ok', 60, 100), e('Stray', 'unbudgeted', 20, 0), e('Over', 'over', 130, 100)])
    expect(attention.map((x) => x.name)).toEqual(['Over', 'Stray', 'Near'])
    expect(rest.map((x) => x.name)).toEqual(['Busy', 'Calm', 'Idle'])
  })
})
