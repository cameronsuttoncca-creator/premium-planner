// Automatic checks for the redesigned Other Financials page's numbers (Step 57). Made-up numbers only.

import { describe, expect, it } from 'vitest'
import { cashOnHand, debtPayoff, goalCounts, goalPercent, goalState, monthAfter, needsALook, parseMonth } from './financeOverview'

const TODAY = '2026-12-08'
const debt = (debts, summary = {}) => ({ summary: { projectionStarts: 'Jan 2027', ...summary }, debts, milestones: [] })
const SCHOOL = { name: 'School loan', balance: 1999.5, apr: 4, payment: 100, priority: 1 }
const CAR = { name: 'Car loan', balance: 4000.5, apr: 9.5, payment: 200, priority: 2 }

describe('the Other Financials numbers (Step 57)', () => {
  it('reads and counts months', () => {
    expect(parseMonth('Jan 2027')).toEqual({ year: 2027, month: 0 })
    expect(parseMonth('September 2028')).toEqual({ year: 2028, month: 8 })
    expect(parseMonth('soon')).toBeNull()
    expect(monthAfter({ year: 2027, month: 0 }, 26)).toBe('Mar 2029')
  })

  it('plays the payoff plan forward, rolling a paid-off payment into the next debt', () => {
    const plan = debtPayoff(debt([CAR, SCHOOL]), TODAY)
    expect(plan.months[0]).toEqual({ label: 'Jan 2027', total: 6000 })
    // School loan first (priority 1): 21 months; then all $300 goes to the car loan, which by then
    // only has about $440 left. (The made-up spreadsheet's own dates are rounder than this.)
    expect(plan.paidOff.map((p) => [p.name, p.label])).toEqual([
      ['School loan', 'Sep 2028'],
      ['Car loan', 'Oct 2028'],
    ])
    expect(plan.months.at(-1)).toEqual({ label: 'Oct 2028', total: 143.92 })
    expect(plan.months.length).toBe(22)
    // The balance only goes down.
    expect(plan.months.every((m, i) => i === 0 || m.total < plan.months[i - 1].total)).toBe(true)
  })

  it('starts from this month when the projection start is unknown; null when it can never be paid', () => {
    expect(debtPayoff(debt([SCHOOL], { projectionStarts: null }), TODAY).months[0].label).toBe('Dec 2026')
    expect(debtPayoff(debt([{ ...CAR, payment: 10 }]), TODAY)).toBeNull() // $10 a month doesn't cover the interest
    expect(debtPayoff(debt([]), TODAY)).toBeNull()
    expect(debtPayoff(null, TODAY)).toBeNull()
  })

  it('goal states and counts', () => {
    const goals = {
      items: [
        { name: 'Gifts', target: 400, current: 400, status: 'On Track', monthly: 0 },
        { name: 'Cushion', target: 3000, current: 1500, percent: 50, status: 'Behind', monthly: 100 },
        { name: 'Trip', target: 1000, current: 0, status: 'Not Funded', monthly: null },
        { name: 'Laptop', target: 1200, current: 900, status: 'On Track', monthly: 250 },
      ],
    }
    expect(goals.items.map(goalState)).toEqual(['reached', 'behind', 'not-funded', 'on-track'])
    expect(goalPercent(goals.items[3])).toBe(75)
    expect(goalPercent({ name: 'x' })).toBeNull()
    expect(goalCounts(goals)).toEqual({ behind: 1, notFunded: 1, reached: 1, monthly: 350 })
    expect(goalCounts(null)).toEqual({ behind: 0, notFunded: 0, reached: 0, monthly: 0 })
  })

  it('cash on hand and the Needs a look list', () => {
    const accounts = {
      list: [
        { name: 'Checking', group: 'cash', balance: 500.25, daysSince: 0 },
        { name: 'Savings', group: 'cash', balance: 1000, daysSince: 3 },
        { name: 'Car', group: 'loans', balance: 2000, daysSince: 15 },
        { name: 'Card', group: 'cards', balance: 40, daysSince: 14 },
      ],
    }
    expect(cashOnHand(accounts)).toMatchObject({ total: 1500.25 })
    expect(cashOnHand(accounts).list.map((a) => a.name)).toEqual(['Checking', 'Savings'])
    const goals = {
      items: [
        { name: 'Cushion', target: 3000, current: 1500, needed: 250, estimate: 'Jun 2027', status: 'Behind' },
        { name: 'Trip', target: 1000, current: 0, status: 'Not Funded' },
        { name: 'Fine', target: 10, current: 1, status: 'On Track' },
      ],
    }
    const money = (n) => `$${n}`
    expect(needsALook({ goals, accounts }, { formatMoney: money })).toEqual([
      { id: 'goal-Cushion', title: 'Cushion goal is behind', detail: 'needs $250 a month to reach $3000 by Jun 2027', tone: 'bad' },
      { id: 'goal-Trip', title: 'Trip has no money going in', detail: 'not funded yet', tone: 'warn' },
      { id: 'acct-Car', title: 'Car balance', detail: 'not updated for 15 days', tone: 'warn' },
    ])
    expect(needsALook({})).toEqual([])
  })
})
