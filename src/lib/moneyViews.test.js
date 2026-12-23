import { describe, expect, it } from 'vitest'
import { emptyBudget } from './budget'
import { budgetEffect, byTrouble, nextDays } from './moneyViews'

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

describe('budgetEffect: what saving spending does to its category', () => {
  it('adds the amount to what is spent this month and says what is left of the plan', () => {
    expect(budgetEffect(budget(), { category: 'groceries', amount: 20, date: '2026-12-10' })).toEqual({ name: 'Groceries', before: 270, after: 290, planned: 300, left: 10 })
  })

  it('goes negative when it takes the category over plan', () => {
    expect(budgetEffect(budget(), { category: 'Groceries', amount: 45.5, date: '2026-12-10' }).left).toBe(-15.5)
  })

  it('takes the transaction being changed off first', () => {
    const b = budget()
    expect(budgetEffect(b, { category: 'Groceries', amount: 300, date: '2026-12-02', tx: b.transactions[0] })).toMatchObject({ before: -10, after: 290, left: 10 })
    // moved in from another month: nothing to take off
    expect(budgetEffect(b, { category: 'Groceries', amount: 90, date: '2026-12-05', tx: b.transactions[2] })).toMatchObject({ before: 270, after: 360 })
  })

  it('a category with no plan has nothing planned; nothing to say without a category, an amount, or a known category', () => {
    expect(budgetEffect(budget(), { category: 'Gas', amount: 30, date: '2026-12-10' })).toEqual({ name: 'Gas', before: 0, after: 30, planned: 0, left: -30 })
    expect(budgetEffect(budget(), { category: '', amount: 30, date: '2026-12-10' })).toBeNull()
    expect(budgetEffect(budget(), { category: 'Gas', amount: 0, date: '2026-12-10' })).toBeNull()
    expect(budgetEffect(budget(), { category: 'Made up', amount: 5, date: '2026-12-10' })).toBeNull()
  })
})

describe('byTrouble: the most pressing categories first', () => {
  it('over, then no plan, then near the limit, then the rest by share used, untouched last', () => {
    const e = (name, status, spent, planned) => ({ name, status, spent, planned })
    const sorted = byTrouble([e('Calm', 'ok', 10, 100), e('Idle', 'untouched', 0, 50), e('Near', 'near', 90, 100), e('Busy', 'ok', 60, 100), e('Stray', 'unbudgeted', 20, 0), e('Over', 'over', 130, 100)])
    expect(sorted.map((x) => x.name)).toEqual(['Over', 'Stray', 'Near', 'Busy', 'Calm', 'Idle'])
  })
})

describe('nextDays: the next 14 days', () => {
  it('has one entry per day with the bills due on it, and adds up what goes out and comes in', () => {
    const bills = [{ id: 'b1', name: 'Phone', amount: 65, dueDate: '2026-12-24', repeat: null, payments: [], autopay: true }]
    const paychecks = { months: { '2026-12': { checks: [{ id: 'p', name: 'Payday', date: '2026-12-25', projected: 900, actual: 0 }] } } }
    const n = nextDays({ bills, paychecks, today: '2026-12-23' })
    expect(n.days).toHaveLength(14)
    expect(n.days[0].date).toBe('2026-12-23')
    expect(n.days[13].date).toBe('2027-01-05')
    expect(n.days[1].items.map((x) => x.name)).toEqual(['Phone'])
    expect(n.days[2].items.map((x) => x.kind)).toEqual(['payday'])
    expect(n.out).toBe(65)
    expect(n.in).toBe(900)
  })
})
