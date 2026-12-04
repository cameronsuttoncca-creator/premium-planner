// Automatic checks for reading the Debt Payoff Planner and Savings Tracker tabs.
// Run with: npm test   (All names and amounts here are made up.)

import { describe, expect, it } from 'vitest'
import { money, normalizeDebt, normalizeSavings, parseDebtRows, parseSavingsRows, percent } from './finance'
import { emptyBudget, normalizeBudget, replaceFinance } from './budget'

const DEBT_ROWS = [
  ['  DEBT PAYOFF PLANNER'],
  ['  Pay things off month by month.'],
  [],
  ['Payoff strategy', 'Snowball', '', 'TOTAL DEBT', '', 'MONTHLY PAYMENT', '', 'DEBT-FREE DATE', '', 'PROJECTED INTEREST', '', 'MONTHS TO DEBT-FREE'],
  ['Extra monthly payment', '$40.00', '', '$6,000', '', '$300', '', 'Mar 2029', '', '$500', '', '27'],
  ['Projection starts', 'Jan 2027'],
  [],
  ['Debt', 'Lender', 'Type', 'Current Balance', 'APR', 'Minimum Payment', 'Extra (now)', 'Total Monthly Payment', 'Priority', 'Months to Payoff', 'Est. Payoff Date', 'Projected Interest', 'Balance in 12 Mo', 'Months if Minimum Only', 'Notes'],
  ['Car loan', 'Test Auto', 'Auto Loan', '$4,000.50', '9.50%', '$200.00', '–', '$200.00', '#2', '24', 'Dec 2028', '$400.25', '$2,000', '24', ''],
  ['School loan', 'Test Bank', 'Student Loan', '$1,999.50', '4.00%', '$60.00', '$40.00', '$100.00', '#1', '21', 'Sep 2028', '$99.75', '$900', '40', 'Pay this first'],
  ['', '', '', '', '', '', '–'],
  ['Total', '', '', '$6,000.00', '', '$260.00', '$40.00', '$300.00'],
  [],
  ['  PAYOFF MILESTONES'],
  ['Loan Paid Off', 'Payment Moves To', 'When', 'Amount That Moves', 'New Monthly Payment on That Loan'],
  ['School loan', 'Car loan', 'Sep 2028', '$100.00', '$300.00'],
  ['Car loan', 'Debt-free!', 'Dec 2028', '$300.00'],
  [],
]

const SAVINGS_ROWS = [
  ['  SAVINGS TRACKER'],
  [],
  ['  SAVINGS ACCOUNTS'],
  ['Account', 'Current Balance', 'YTD Contributions', 'YTD Interest', 'Avg / Month', 'Linked Goal', 'Goal Target', '% of Goal'],
  ['Rainy Day', '$1,500.00', '$1,200.00', '$20.10', '$100.00', 'Cushion', '$3,000', '50%'],
  ['Vacation', '$250.25', '-$50.00', '$1.15', '-$4.17'],
  ['Empty Pot', '–', '–', '–', '–'],
  ['New Goal', '–', '–', '–', '–', 'Big trip', '$5,000', '0%'],
  ['Total', '$1,750.25', '$1,150.00', '$21.25'],
  [],
  ['  ACTUAL CONTRIBUTIONS BY MONTH'],
  ['Destination', 'Jan', 'Feb'],
]

describe('reading cells', () => {
  it('money, percents and dashes', () => {
    expect(money('$4,000.50')).toBe(4000.5)
    expect(money('-$50.00')).toBe(-50)
    expect(money('–')).toBeNull()
    expect(money('')).toBeNull()
    expect(percent('9.50%')).toBe(9.5)
    expect(percent('abc')).toBeNull()
  })
})

describe('the Debt Payoff Planner tab', () => {
  it('reads the summary, the debts (in priority order) and the milestones', () => {
    const { debt, error } = parseDebtRows(DEBT_ROWS)
    expect(error).toBeUndefined()
    expect(debt.summary).toEqual({
      totalDebt: 6000, // added up from the table, to the cent
      monthlyPayment: 300,
      debtFreeDate: 'Mar 2029',
      projectedInterest: 500,
      monthsLeft: '27',
      strategy: 'Snowball',
      extraPayment: 40,
      projectionStarts: 'Jan 2027',
    })
    expect(debt.debts.map((d) => d.name)).toEqual(['School loan', 'Car loan'])
    expect(debt.debts[0]).toEqual({
      name: 'School loan',
      lender: 'Test Bank',
      type: 'Student Loan',
      balance: 1999.5,
      apr: 4,
      minimum: 60,
      extra: 40,
      payment: 100,
      priority: 1,
      months: '21',
      payoffDate: 'Sep 2028',
      interest: 99.75,
      notes: 'Pay this first',
    })
    expect(debt.debts[1]).toMatchObject({ extra: null, notes: null })
    expect(debt.milestones).toEqual([
      { loan: 'School loan', movesTo: 'Car loan', when: 'Sep 2028', amount: 100, newPayment: 300 },
      { loan: 'Car loan', movesTo: 'Debt-free!', when: 'Dec 2028', amount: 300, newPayment: null },
    ])
  })
  it('still works when rows and columns move; explains a tab it cannot use', () => {
    const moved = [[], [], ...DEBT_ROWS.slice(7, 12).map((r) => ['', ...r])]
    const { debt } = parseDebtRows(moved)
    expect(debt.debts).toHaveLength(2)
    expect(debt.summary).toMatchObject({ totalDebt: 6000, debtFreeDate: null, strategy: null })
    expect(debt.milestones).toEqual([])
    expect(parseDebtRows([['Hello']]).error).toMatch(/no table with Debt and Current Balance/)
  })
})

describe('the Savings Tracker tab', () => {
  it('reads the accounts (skipping empty ones) and adds up the total', () => {
    const { savings, error } = parseSavingsRows(SAVINGS_ROWS)
    expect(error).toBeUndefined()
    expect(savings.accounts.map((a) => a.name)).toEqual(['Rainy Day', 'Vacation', 'New Goal'])
    expect(savings.accounts[0]).toEqual({
      name: 'Rainy Day',
      balance: 1500,
      contributions: 1200,
      interest: 20.1,
      perMonth: 100,
      goal: 'Cushion',
      goalTarget: 3000,
      goalPercent: 50,
    })
    expect(savings.accounts[2]).toMatchObject({ balance: null, goal: 'Big trip', goalPercent: 0 })
    expect(savings.total).toBe(1750.25)
    expect(savings.interest).toBe(21.25)
    expect(parseSavingsRows([]).error).toMatch(/no table with Account and Current Balance/)
  })
})

describe('saving debt and savings with your data', () => {
  it('stays the same after saving (so an unchanged refresh saves nothing); bad data is cleaned', () => {
    const { debt } = parseDebtRows(DEBT_ROWS)
    const { savings } = parseSavingsRows(SAVINGS_ROWS)
    expect(normalizeDebt(JSON.parse(JSON.stringify(debt)))).toEqual(debt)
    expect(normalizeSavings(JSON.parse(JSON.stringify(savings)))).toEqual(savings)
    expect(normalizeDebt('nonsense')).toBeNull()
    expect(normalizeSavings({ accounts: [{ name: 5 }, null, { name: 'Ok', balance: 'x' }] }).accounts).toEqual([
      { name: 'Ok', balance: null, contributions: null, interest: null, perMonth: null, goal: null, goalTarget: null, goalPercent: null },
    ])
  })
  it('older saved data has none yet; a refresh can update one and keep the other', () => {
    expect(normalizeBudget({}).debt).toBeNull()
    expect(emptyBudget().savings).toBeNull()
    const { debt } = parseDebtRows(DEBT_ROWS)
    const { savings } = parseSavingsRows(SAVINGS_ROWS)
    let b = replaceFinance(emptyBudget(), { debt, savings })
    b = replaceFinance(b, { savings: { ...savings, total: 1 } })
    expect(b.debt).toBe(debt)
    expect(b.savings.total).toBe(1)
    expect(normalizeBudget(JSON.parse(JSON.stringify(b))).debt).toEqual(debt)
  })
})
