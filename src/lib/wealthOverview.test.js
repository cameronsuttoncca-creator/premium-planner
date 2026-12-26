import { describe, expect, it } from 'vitest'
import { comingUp, haveAndOwe, leftNote, lineScale, overviewBand } from './wealthOverview'
import { budgetHeadline } from './budgetDesk'
import { budgetMonth, emptyBudget } from './budget'

const TODAY = '2026-12-21'

const budgetWith = (extra = {}) => ({ ...emptyBudget(), ...extra })

describe('Wealth overview band (Step 155)', () => {
  it('shows net worth with its change this month and this year, this month and what is left', () => {
    const budget = budgetWith({
      netWorth: {
        netWorth: 5000,
        history: [
          { month: 'Nov 2025', netWorth: 3000 },
          { month: 'Dec 2025', netWorth: 3500 },
          { month: 'Nov 2026', netWorth: 4600 },
        ],
      },
      transactions: [
        { id: 'a', date: '2026-12-02', amount: 2000, type: 'income', category: 'Paycheck' },
        { id: 'b', date: '2026-12-03', amount: -150, type: 'expense', category: 'Groceries' },
      ],
    })
    const groceries = budget.categories.find((c) => c.name === 'Groceries')
    budget.plans = { '2026-12': { [groceries.id]: 400 } }
    const b = overviewBand(budget, TODAY)
    expect(b.netWorth).toBe(5000)
    expect(b.change).toEqual({ change: 400, since: 'Nov 2026' })
    expect(b.yearChange).toBe(1500)
    expect(b.spark).toEqual([3000, 3500, 4600, 5000])
    expect(b.sparkMonths).toEqual(['Nov', 'Dec', 'Nov', 'Now'])
    expect(b.month).toEqual({ income: 2000, spent: 150, kept: 1850 })
    expect(b.left).toEqual({ planned: 400, spent: 150, remaining: 250, daysLeft: 11, billsLeft: 0, perDay: 22.72 })
  })

  it('sets bills still to come aside in the per-day amount, the same as Budget', () => {
    const budget = budgetWith({ transactions: [{ id: 'b', date: '2026-12-03', amount: -150, type: 'expense', category: 'Groceries' }] })
    const id = (name) => budget.categories.find((c) => c.name === name).id
    budget.plans = { '2026-12': { [id('Groceries')]: 400, [id('Utilities')]: 110 } }
    const { left } = overviewBand(budget, TODAY)
    expect(left).toEqual({ planned: 510, spent: 150, remaining: 360, daysLeft: 11, billsLeft: 110, perDay: 22.72 }) // not 360 / 11
    expect(left.perDay).toBe(budgetHeadline(budgetMonth(budget, '2026-12'), TODAY).perDay)
    // Everyday money used up: nothing a day, even with bill money still there.
    budget.plans['2026-12'][id('Groceries')] = 100
    expect(overviewBand(budget, TODAY).left).toMatchObject({ remaining: 60, billsLeft: 110, perDay: 0 })
  })

  it('says a daily amount, or that the month is over plan', () => {
    expect(leftNote({ remaining: 820, daysLeft: 9, billsLeft: 195, perDay: 69.44 })).toBe('9 days · $69 a day after $195 in bills')
    expect(leftNote({ remaining: 50, daysLeft: 1, billsLeft: 0, perDay: 50 })).toBe('1 day · $50 a day')
    expect(leftNote({ remaining: -2456, daysLeft: 9, billsLeft: 21, perDay: 0 })).toBe('over plan · $21 in bills still to come')
    expect(leftNote({ remaining: -10, daysLeft: 9, billsLeft: 0, perDay: 0 })).toBe('over plan')
    expect(leftNote({ remaining: 60, daysLeft: 9, billsLeft: 110, perDay: 0 })).toBe('everyday money used up · $110 in bills still to come')
  })

  it('leaves parts out when there is nothing to show', () => {
    const b = overviewBand(budgetWith(), TODAY)
    expect(b).toMatchObject({ netWorth: null, change: null, yearChange: null, spark: [], month: null, left: null })
  })
})

describe('Coming up (Step 155)', () => {
  const bills = [
    { id: 'e', name: 'Electric', amount: 96.4, dueDate: '2026-12-19', repeat: null, payments: [] },
    { id: 'p', name: 'Phone', amount: 65, dueDate: '2026-12-24', repeat: null, payments: [] },
    { id: 'r', name: 'Rent', amount: 1150, dueDate: '2027-01-15', repeat: null, payments: [] },
  ]

  it('shows late bills, then bills and the next payday in the next 14 days, soonest first', () => {
    const paychecks = { months: { '2026-12': { checks: [{ id: 'c4', name: 'Paycheck 4', date: '2026-12-25', projected: 620, actual: 0, lines: [] }] } } }
    expect(comingUp({ bills, paychecks, today: TODAY })).toEqual([
      { id: 'e', date: '2026-12-19', name: 'Electric', amount: -96.4, kind: 'bill', late: true },
      { id: 'p', date: '2026-12-24', name: 'Phone', amount: -65, kind: 'bill', late: false },
      { id: 'pay-2026-12-25', date: '2026-12-25', name: 'Paycheck 4', amount: 620, kind: 'payday', late: false },
    ])
  })
})

describe('What you have and owe (Step 155)', () => {
  it('adds up cash, investments, goals, cards and loans; closed accounts left out', () => {
    const accounts = {
      list: [
        { name: 'Checking', group: 'cash', balance: 3240 },
        { name: 'Savings', group: 'cash', balance: 5000 },
        { name: 'Old savings', group: 'cash', balance: 99, closed: true },
        { name: 'Roth', group: 'investments', balance: 30900 },
        { name: 'Card', group: 'cards', balance: 620 },
        { name: 'Loan', group: 'loans', balance: 9800 },
      ],
    }
    const goals = { items: [{ name: 'Trip', current: 1200, target: 2000 }] }
    expect(haveAndOwe(accounts, goals)).toEqual([
      { id: 'cash', label: 'Cash', value: 8240, note: '2 accounts' },
      { id: 'investments', label: 'Investments', value: 30900, note: '1 account' },
      { id: 'goals', label: 'Savings goals', value: 1200, note: '1 goal' },
      { id: 'cards', label: 'Cards owed', value: -620, note: '1 card', owed: true },
      { id: 'loans', label: 'Loans', value: -9800, note: '1 loan', owed: true },
    ])
    expect(haveAndOwe(null, null)).toEqual([])
  })
})

describe('The drawn net worth line (Step 237)', () => {
  it('rules round amounts that hold every point', () => {
    expect(lineScale([5300, 6900, 8140, 7599])).toEqual({ lo: 5000, hi: 9000, ticks: [5000, 6000, 7000, 8000, 9000] })
    expect(lineScale([-1200, 300])).toEqual({ lo: -1500, hi: 500, ticks: [-1500, -1000, -500, 0, 500] })
  })

  it('still has a top and a bottom when nothing has changed', () => {
    for (const same of [[0, 0], [2500, 2500], [-40]]) {
      const { lo, hi, ticks } = lineScale(same)
      expect(hi).toBeGreaterThan(lo)
      expect(Math.min(...same)).toBeGreaterThanOrEqual(lo)
      expect(Math.max(...same)).toBeLessThanOrEqual(hi)
      expect(ticks.every(Number.isFinite)).toBe(true)
    }
  })
})
