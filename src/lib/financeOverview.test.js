// Automatic checks for the redesigned Other Financials page's numbers (Step 57). Made-up numbers only.

import { describe, expect, it } from 'vitest'
import { accountFilterCounts, cashOnHand, daysFrom, debtPayoff, filterAccounts, firstRatio, gapCrossing, goalBoard, goalCounts, goalPercent, goalState, investmentRows, monthAfter, needsALook, netWorthStory, netWorthStreak, parseMonth, registerGroups, registerTotals, savingsSplit, sortAccounts } from './financeOverview'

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

describe('the Accounts register (Step 58)', () => {
  const LIST = [
    { name: 'Checking', institution: 'Test Bank', type: 'Checking', group: 'cash', balance: 1450, daysSince: 1 },
    { name: 'Rainy Day', institution: 'Test Bank', type: 'Savings', group: 'cash', balance: 1500.25, daysSince: 4 },
    { name: 'Plain Card', institution: 'Card Co', type: 'Credit card', group: 'cards', balance: 40, daysSince: 5 },
    { name: 'Rewards Card', institution: 'Card Co', type: 'Credit card', group: 'cards', balance: 300, daysSince: 3 },
    { name: 'Roth', institution: 'Test Broker', type: 'Roth IRA', group: 'investments', balance: 5000, daysSince: null },
    { name: 'Car Loan', institution: 'Lender', type: 'Auto loan', group: 'loans', balance: 4000.5, daysSince: 15 },
  ]

  it('adds up the totals strip', () => {
    expect(registerTotals(LIST)).toEqual({ cash: 2950.25, investments: 5000, cards: 340, loans: 4000.5, own: 7950.25, owe: 4340.5, net: 3609.75 })
  })

  it('filters by chip and searches name, bank and type', () => {
    const names = (l) => l.map((a) => a.name)
    expect(names(filterAccounts(LIST, 'cards'))).toEqual(['Plain Card', 'Rewards Card'])
    expect(names(filterAccounts(LIST, 'stale'))).toEqual(['Car Loan'])
    expect(names(filterAccounts(LIST, 'all', ' test BANK '))).toEqual(['Checking', 'Rainy Day'])
    expect(names(filterAccounts(LIST, 'all', 'roth ira'))).toEqual(['Roth'])
    expect(accountFilterCounts(LIST)).toEqual({ all: 6, cash: 2, cards: 2, investments: 1, loans: 1, stale: 1 })
  })

  it('sorts (card of the month first by default; unknown dates last)', () => {
    const names = (l) => l.map((a) => a.name)
    expect(names(sortAccounts(LIST, 'order', 'asc', 'Rewards Card')).slice(0, 4)).toEqual(['Rewards Card', 'Checking', 'Rainy Day', 'Plain Card'])
    expect(names(sortAccounts(LIST, 'balance', 'desc'))).toEqual(['Roth', 'Car Loan', 'Rainy Day', 'Checking', 'Rewards Card', 'Plain Card'])
    expect(names(sortAccounts(LIST, 'updated', 'asc'))).toEqual(['Checking', 'Rewards Card', 'Rainy Day', 'Plain Card', 'Car Loan', 'Roth'])
    expect(names(sortAccounts(LIST, 'name', 'asc'))[0]).toBe('Car Loan')
  })

  it('groups with subtotals, leaving out empty groups', () => {
    const groups = registerGroups(filterAccounts(LIST, 'cards'))
    expect(groups.map((g) => [g.id, g.subtotal, g.rows.length])).toEqual([['cards', 340, 2]])
    expect(registerGroups(LIST).map((g) => g.title)).toEqual(['Cash & savings', 'Credit cards', 'Investments & retirement', 'Loans'])
  })
})

describe('the Net worth tab (Step 59)', () => {
  const months = [
    ['Jan 2026', 7100, 7500, null],
    ['Feb 2026', 7180, 7430, 150],
    ['Mar 2026', 7240, 7340, 150],
    ['Apr 2026', 7330, 7180, 250],
    ['May 2026', 7450, 7030, 270],
  ].map(([month, assets, liabilities, change]) => ({ month, assets, liabilities, netWorth: assets - liabilities, change }))
  const nw = {
    assets: 7450,
    liabilities: 7030,
    netWorth: 420,
    ratio: 94,
    assetItems: [{ name: 'Cash', amount: 2450 }, { name: 'Retirement', amount: 5000 }],
    liabilityItems: [{ name: 'Auto loans', amount: 7030 }],
    history: months,
  }

  it('finds when own passed owe, and the first debt-to-assets figure', () => {
    expect(gapCrossing(months)).toEqual({ index: 3, month: 'Apr 2026', ownPassedOwe: true })
    expect(gapCrossing(months.slice(3))).toBeNull()
    expect(gapCrossing([...months, { month: 'Jun 2026', netWorth: -5, change: -425 }])).toMatchObject({ month: 'Jun 2026', ownPassedOwe: false })
    expect(firstRatio(months)).toEqual({ month: 'Jan 2026', ratio: 106 })
    expect(firstRatio(months.slice(0, 1))).toBeNull()
  })

  it('counts the months in a row net worth went the same way', () => {
    expect(netWorthStreak(months)).toEqual({ months: 4, up: true })
    expect(netWorthStreak([...months, { change: -10 }])).toEqual({ months: 1, up: false })
    expect(netWorthStreak(months.slice(0, 1))).toBeNull()
  })

  it('writes the summary in plain English', () => {
    expect(netWorthStory(nw)).toEqual([
      'Your net worth is up $270 from Apr.',
      'What you own grew by $120 to $7,450, and what you owe came down by $150 to $7,030.',
      "That's the 4th month in a row it went up.",
      'The biggest part of what you own is Retirement (67%).',
      'The biggest part of what you owe is Auto loans (100%).',
      'For every $1 you own, you owe 94 cents.',
    ])
    const one = netWorthStory({ ...nw, liabilities: 9000, history: months.slice(0, 1) })
    expect(one).toEqual(['The biggest part of what you own is Retirement (67%).', 'The biggest part of what you owe is Auto loans (78%).', 'For every $1 you own, you owe $1.21.'])
    expect(netWorthStory(null)).toEqual([])
  })
})

describe('the Savings tab (Step 60)', () => {
  const accounts = [
    { name: 'Rainy Day', balance: 1500, contributions: 1200, interest: 20.1, goal: 'Cushion' },
    { name: 'Vacation', balance: 250.25, contributions: -50, interest: 1.15 },
    { name: 'New', balance: 100 },
  ]

  it('splits each balance into January, added and interest', () => {
    const { rows, totals } = savingsSplit(accounts)
    expect(rows[0]).toMatchObject({ start: 279.9, added: 1200, interest: 20.1, tookOut: false, parts: { start: 279.9, added: 1200, interest: 20.1 } })
    expect(rows[1]).toMatchObject({ start: 299.1, added: -50, tookOut: true, parts: { start: 249.1, added: 0, interest: 1.15 } })
    expect(rows[2]).toMatchObject({ start: null, parts: null })
    expect(totals).toMatchObject({ balance: 1850.25, start: 579, added: 1150, interest: 21.25, shares: { start: 33, added: 66, interest: 1 } })
  })

  it('copes with nothing to show', () => {
    expect(savingsSplit([]).totals).toMatchObject({ balance: null, start: null, shares: null })
  })
})

describe('the Goals board (Step 62)', () => {
  it('sorts goals into columns by status', () => {
    const goals = {
      items: [
        { name: 'Cushion', target: 3000, current: 1500, percent: 50, status: 'Behind' },
        { name: 'Trip', target: 1500, current: 900, status: 'On Track' },
        { name: 'Laptop', target: 1200, current: 1200, status: 'On Track' },
        { name: 'Gift', target: 500, status: 'Not Funded' },
        { name: 'Car', target: 8000, current: 2000 },
      ],
    }
    const board = goalBoard(goals)
    expect(board.map((c) => [c.title, c.goals.map((g) => g.name)])).toEqual([
      ['Behind', ['Cushion']],
      ['Not funded', ['Gift']],
      ['On track', ['Trip', 'Car']],
      ['Reached', ['Laptop']],
    ])
    expect(board[2].goals[0].pct).toBe(60)
    expect(goalBoard(null).every((c) => c.goals.length === 0)).toBe(true)
  })
})

describe('the Investments accordion (Step 63)', () => {
  const investments = {
    total: 1300.75,
    accounts: [
      { name: 'Brokerage', balance: 100.5, contributions: null, updated: '11/01/2026' },
      { name: 'IRA', balance: 1200.25, contributions: 300, updated: '2026-12-01' },
      { name: 'Old', balance: null, updated: 'sometime' },
    ],
    holdings: [
      { account: 'IRA', ticker: 'BBB', shares: 12.5 },
      { account: 'Brokerage', ticker: 'AAA', shares: 0.15 },
      { account: 'IRA', ticker: 'CCC', shares: 3.25 },
    ],
  }

  it('counts days since a sheet date', () => {
    expect(daysFrom('11/01/2026', '2026-12-09')).toBe(38)
    expect(daysFrom('2026-12-09', '2026-12-09')).toBe(0)
    expect(daysFrom('soon', '2026-12-09')).toBeNull()
  })

  it('gives each account its share, holdings and age, and opens the biggest', () => {
    const { rows, total, added, openFirst } = investmentRows(investments, '2026-12-09')
    expect(total).toBe(1300.75)
    expect(added).toBe(300)
    expect(openFirst).toBe('IRA')
    expect(rows.map((r) => [r.name, r.share, r.holdings.map((h) => h.ticker), r.daysSince, r.stale])).toEqual([
      ['Brokerage', 7.7, ['AAA'], 38, true],
      ['IRA', 92.3, ['BBB', 'CCC'], 8, false],
      ['Old', null, [], null, false],
    ])
    expect(investmentRows(null, '2026-12-09')).toEqual({ rows: [], total: 0, added: null, openFirst: null })
  })
})
