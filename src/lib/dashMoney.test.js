// Automatic checks for the Dashboard money cards' numbers. Run with: npm test   (All amounts are made up.)

import { describe, expect, it } from 'vitest'
import { budgetMonth, emptyBudget } from './budget'
import { adviceForDay, goalDateLabel, goalProgress, netWorthChange, netWorthStatement, parseMonthLabel, percentChange, recentMonths, topSpending } from './dashMoney'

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

describe('Step 49 headline cards (made-up amounts)', () => {
  it('net worth change since the last month-end, skipping this month’s own row', () => {
    const history = [
      { month: 'Oct 2026', netWorth: 900 },
      { month: 'Nov 2026', netWorth: 1000 },
    ]
    expect(netWorthChange({ netWorth: 1250.5, history })).toEqual({ change: 250.5, since: 'Nov 2026' })
    expect(netWorthChange({ netWorth: 1000, history })).toEqual({ change: 100, since: 'Oct 2026' })
    expect(netWorthChange({ netWorth: 1000, history: [] })).toBeNull()
    expect(netWorthChange(null)).toBeNull()
  })

  it('percent change against last month', () => {
    expect(percentChange(1100, 1000)).toBe(10)
    expect(percentChange(800, 1000)).toBe(-20)
    expect(percentChange(500, 0)).toBeNull()
  })

  it('the adviser’s note is a different insight each day, the same all day', () => {
    const insights = { bullets: ['One', 'Two', 'Three'] }
    const days = ['2026-12-07', '2026-12-08', '2026-12-09'].map((d) => adviceForDay(insights, d))
    expect(new Set(days).size).toBe(3)
    expect(adviceForDay(insights, '2026-12-10')).toBe(days[0]) // comes round again
    expect(adviceForDay({ bullets: [] }, '2026-12-07')).toBeNull()
    expect(adviceForDay(null, '2026-12-07')).toBeNull()
  })

  it('goal progress, kept between 0 and 100', () => {
    const goals = {
      items: [
        { name: 'Trip', target: 2000, current: 500 },
        { name: 'Cushion', target: 1000, current: 1200 },
        { name: 'Someday', target: null, current: 50 },
      ],
    }
    expect(goalProgress(goals).map((g) => [g.name, g.percent, g.done])).toEqual([
      ['Trip', 25, false],
      ['Cushion', 100, true],
      ['Someday', 0, false],
    ])
    expect(goalProgress(null)).toEqual([])
  })
  it('a goal keeps its target date (as "Jun 2027") and status for the line under its bar', () => {
    const goals = { items: [{ name: 'Trip', target: 2000, current: 500, targetDate: '06/01/2027', status: 'Behind' }, { name: 'Car', target: 10, current: 1 }] }
    expect(goalProgress(goals, 5)[0]).toMatchObject({ targetDate: 'Jun 2027', status: 'Behind' })
    expect(goalProgress(goals, 5)[1]).toMatchObject({ targetDate: null, status: null })
    expect(goalDateLabel('2028-12-01')).toBe('Dec 2028')
    expect(goalDateLabel('2028-12')).toBe('Dec 2028')
    expect(goalDateLabel('Next summer')).toBe('Next summer')
    expect(goalDateLabel('13/01/2027')).toBe('13/01/2027')
  })
})

describe('Step 50 Statement (made-up amounts)', () => {
  it('opening net worth, plus income, minus spending, plus other changes, equals today', () => {
    const netWorth = { netWorth: -7000, history: [{ month: 'Nov 2026', netWorth: -7500 }] }
    const st = netWorthStatement(netWorth, { income: 650.25, spent: 400.1 })
    expect(st).toMatchObject({ since: 'Nov 2026', opening: -7500, income: 650.25, spending: 400.1, other: 249.85, closing: -7000, current: true })
    expect(st.opening + st.income - st.spending + st.other).toBeCloseTo(st.closing, 2)
    expect(netWorthStatement({ netWorth: 100, history: [] }, { income: 0, spent: 0 })).toBeNull()
    expect(netWorthStatement(null, { income: 0, spent: 0 })).toBeNull()
  })
})

describe('Step 51 month labels and past-month statements (made-up amounts)', () => {
  it('reads the spreadsheet\'s month labels', () => {
    expect(parseMonthLabel('Nov 2026')).toBe('2026-11')
    expect(parseMonthLabel('November 2026')).toBe('2026-11')
    expect(parseMonthLabel('2026-11')).toBe('2026-11')
    expect(parseMonthLabel('11/2026')).toBe('2026-11')
    expect(parseMonthLabel('soon')).toBeNull()
  })
  it('a past month runs from the month before\'s end to that month\'s end', () => {
    const netWorth = {
      netWorth: -1000,
      history: [
        { month: 'Sep 2026', netWorth: -2500 },
        { month: 'Oct 2026', netWorth: -2000 },
        { month: 'Nov 2026', netWorth: -1500 },
      ],
    }
    const st = netWorthStatement(netWorth, { income: 300, spent: 100 }, '2026-10', '2026-12')
    expect(st).toMatchObject({ openingMonth: '2026-09', opening: -2500, closing: -2000, income: 300, spending: 100, other: 300, current: false })
    expect(netWorthStatement(netWorth, { income: 0, spent: 0 }, '2026-09', '2026-12')).toBeNull()
  })
})
