// Automatic checks for the Dashboard money cards' numbers. Run with: npm test   (All amounts are made up.)

import { describe, expect, it } from 'vitest'
import { budgetMonth, emptyBudget } from './budget'
import { recentMonths, topSpending } from './dashMoney'

const tx = (date, category, amount, type = amount < 0 ? 'expense' : 'income') => ({ date, description: 'Test', category, type, amount })

describe('Dashboard money numbers', () => {
  const budget = {
    ...emptyBudget(),
    transactions: [
      tx('2026-12-01', 'Paycheck', 1000),
      tx('2026-12-02', 'Groceries', -120.1),
      tx('2026-12-03', 'Gas', -40),
      tx('2026-12-04', 'Snacks', -10.1),
      tx('2026-12-05', 'Haircuts', -20.2),
      tx('2026-12-06', 'Rideshare', -5),
      tx('2026-10-01', 'Paycheck', 900),
      tx('2026-10-02', 'Groceries', -300),
    ],
  }

  it('lists the biggest spending categories, largest first, with the rest as "Other"', () => {
    const top = topSpending(budgetMonth(budget, '2026-12'), 2)
    expect(top).toEqual([
      { name: 'Groceries', spent: 120.1 },
      { name: 'Gas', spent: 40 },
      { name: 'Other', spent: 35.3, other: true },
    ])
    expect(topSpending(budgetMonth(budget, '2026-11'))).toEqual([])
  })

  it('gives income and spending for recent months, leaving out months with no transactions', () => {
    const list = recentMonths(budget, '2026-12', 3)
    expect(list.map((m) => [m.key, m.income, m.spending])).toEqual([
      ['2026-10', 900, 300],
      ['2026-12', 1000, 195.4],
    ])
  })
})
