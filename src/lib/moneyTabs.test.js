// Automatic checks for reading the Account Balances, Financial Overview, Income Tracker, Expense Tracker,
// Annual Financial Summary and Main Dashboard tabs. Run with: npm test   (All names and amounts are made up.)

import { describe, expect, it } from 'vitest'
import {
  gridRow,
  monthlyTotals,
  normalizeAccounts,
  normalizeAnnual,
  normalizeExpenses,
  normalizeIncome,
  normalizeInsights,
  normalizeOverview,
  parseAccountRows,
  parseAnnualRows,
  parseExpenseRows,
  parseIncomeRows,
  parseInsightRows,
  parseOverviewRows,
  withRewards,
} from './moneyTabs'
import { emptyBudget, normalizeBudget, replaceFinance } from './budget'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const roundTrip = (x) => JSON.parse(JSON.stringify(x))

export const ACCOUNT_ROWS = [
  ['  ACCOUNT BALANCES'],
  ['  Every account you own or owe.'],
  [],
  ['AVAILABLE CASH', '', 'TOTAL ASSETS', '', 'TOTAL LIABILITIES', '', 'CREDIT CARD DEBT', '', 'TOTAL CREDIT LIMIT', '', 'OVERALL UTILIZATION'],
  ['$1,500', '', '$3,000', '', '$2,100', '', '$100', '', '$5,000', '', '2.0%'],
  ['Liabilities are entered as the positive amount owed.'],
  [],
  ['Account Name', 'Institution', 'Account Type', 'Class', 'Current Balance', 'Credit Limit', 'Utilization', 'Last Updated', 'Days Since', 'YTD Money In', 'YTD Money Out', 'Notes'],
  ['Test Checking', 'Test Bank', 'Checking', 'Asset', '$500.00', '', '', '12/04/2026', '0', '$9,000.00', '$8,500.00'],
  ['Test Savings', 'Test Bank', 'Savings', 'Asset', '$1,000.00', '', '', '12/01/2026', '3'],
  ['Test Rewards Card', 'Test Card Co', 'Credit Card', 'Liability', '$100.00', '$5,000', '2.0%', '12/02/2026', '2'],
  ['Test Empty Card', 'Test Card Co', 'Credit Card', 'Liability', '–', '$1,000', '–', '11/29/2026', '5'],
  ['Test Roth', 'Test Broker', 'Retirement', 'Asset', '$1,500.00', '', '', '11/28/2026', '6'],
  ['Test Car Loan', 'Test Lender', 'Auto Loan', 'Liability', '$2,000.00', '', '', '11/20/2026', '14'],
]

export const OVERVIEW_ROWS = [
  ['  FINANCIAL OVERVIEW'],
  [],
  [],
  ['NET WORTH', '', 'YTD SAVINGS RATE', '', 'AVG MONTHLY INCOME', '', 'AVG MONTHLY SPENDING', '', 'EMERGENCY COVER', '', 'DEBT PMTS ÷ INCOME'],
  ['-$1,000', '', '10%', '', '$2,000', '', '$1,800', '', '3.0 mo', '', '20%'],
  ['Card of the month (December): Rewards Card'],
  ['  CREDIT CARDS & REWARDS', '', '', '', '', '', '', '', '', '', '', '', '', '  BENEFITS'],
  ['Card', 'Issuer', 'Ledger Account', 'Credit Limit', 'Balance', 'Utilization', 'YTD Spend', 'Reward Type', 'Rewards Balance', 'Est. $ Value', 'Last Updated', 'Rotation Month', '', 'Card'],
  ['Rewards Card', 'Test Card Co', 'Test Rewards Card', '$5,000', '$100.00', '2.0%', '$900', 'Cash Back ($)', '7.50', '$7.50', '11/20/2026', 'December', '', 'Rewards Card'],
  ['Empty Card', 'Test Card Co', 'Test Empty Card', '$1,000', '–', '–', '$10', 'Points', '120', '$1.20', '11/20/2026', 'June', '', 'Rewards Card'],
  ['Total', '', '', '$6,000', '$100', '1.7%', '$910', '', '', '$8.70'],
]

export const INCOME_ROWS = [
  ['  INCOME TRACKER'],
  [],
  [],
  ['  MONTHLY INCOME'],
  ['Month', 'Projected', 'Paychecks', 'Interest', 'Other Income', 'Total Income', 'vs Projected', '# Paychecks', 'YTD Income', 'Avg Paycheck'],
  ['January', '–', '–', '–', '–', '–', '', '0', '–'],
  ['February', '$1,000.00', '$1,100.00', '$5.00', '-$0.00', '$1,105.00', '$105.00', '2', '$1,105.00', '$550.00'],
  ['Total', '$1,000.00', '$1,100.00', '$5.00', '$0.00', '$1,105.00', '', '2', '', '$550.00'],
  [],
  ['  INCOME BY SOURCE', '', '', '', '', '', '  NOTES'],
  ['Source', 'This Year', '% of Income', 'Prior Year', 'Change'],
  ['Paycheck', '$1,100.00', '99.5%', '–', '$1,100.00', '', '• Projected = sum of the paycheck log.'],
  ['Interest', '$5.00', '0.5%', '–', '$5.00'],
  ['Other Income', '–', '–', '–', '–'],
]

const monthsRow = (label, v) => [label, ...MONTHS.map((_, i) => (i < 2 ? v[i] : '–')), v[2], v[3]]
export const EXPENSE_ROWS = [
  ['  EXPENSE TRACKER'],
  [],
  [],
  ['  MONTHLY CASH FLOW'],
  ['Metric', ...MONTHS, 'YTD Total', 'Monthly Avg'],
  monthsRow('Total income', ['$1,000', '$1,105', '$2,105', '$175']),
  monthsRow('Total spending', ['$800', '$900', '$1,700', '$142']),
  monthsRow('Net cash flow', ['$200', '$205', '$405', '$34']),
  [],
  ['  SPENDING BY CATEGORY'],
  ['Category', ...MONTHS, 'YTD Total', 'Monthly Avg', '% of Total'],
  [...monthsRow('Snacks', ['$300', '$400', '$700', '$58']), '41.2%'],
  ['Nothing spent', ...MONTHS.map(() => '–'), '–', '–', '–'],
  [...monthsRow('Rent', ['$500', '$500', '$1,000', '$83']), '58.8%'],
  [],
  [],
  ['Total spending', '$800', '$900'],
]

export const ANNUAL_ROWS = [
  ['  ANNUAL FINANCIAL SUMMARY'],
  [],
  [],
  ['  MONTH BY MONTH'],
  ['Metric', ...MONTHS, 'Year Total', 'Monthly Avg'],
  monthsRow('Total income', ['$1,000', '$1,105', '$2,105', '$175']),
  monthsRow('Total spending', ['$800', '$900', '$1,700', '$142']),
  [],
  ['  YEAR-OVER-YEAR COMPARISON', '', '', '', '', '', '', '  WEALTH SNAPSHOT'],
  ['Metric', 'This Year (2027)', 'Prior Year (2026)', 'Change', '% Change', 'Note'],
  ['Total income', '$2,105', '–', '$2,105', '', 'No prior-year data', '', 'Net worth (live)', '', '', '-$1,000'],
  ['Total spending', '$1,700', '–', '$1,700', '', 'No prior-year data', '', 'Investments & retirement', '', '', '$1,500'],
  [],
  ['  SPENDING BY CATEGORY — THIS YEAR VS PRIOR YEAR'],
  ['Category', 'This Year', 'Prior Year', 'Change', '% of Spending', 'Monthly Avg'],
  ['Snacks', '$700', '–', '$700', '41.2%', '$58'],
  ['Nothing spent', '–', '–', '–', '–', '–'],
]

export const MAIN_ROWS = [
  ['', 'PERSONAL WEALTH COMMAND CENTER'],
  [],
  ['', 'REPORTING MONTH', '', 'Current Month', '', '→ February 2027'],
  [],
  ['', 'FINANCIAL INSIGHTS  ·  GENERATED FROM YOUR DATA'],
  ['', '• Cash flow: February net +$205.'],
  ['', '• Budget: Snacks is over budget.'],
  [],
  ['', 'something else'],
]

describe('the Account Balances tab, with rewards from the Financial Overview', () => {
  it('reads the totals and each account, grouped by kind', () => {
    const { accounts } = parseAccountRows(ACCOUNT_ROWS)
    expect(accounts.totals.map((t) => `${t.label}: ${t.value}`)).toEqual([
      'Available cash: $1,500',
      'Total assets: $3,000',
      'Total liabilities: $2,100',
      'Credit card debt: $100',
      'Total credit limit: $5,000',
      'Overall utilization: 2.0%',
    ])
    expect(accounts.list.map((a) => `${a.name}/${a.group}`)).toEqual([
      'Test Checking/cash',
      'Test Savings/cash',
      'Test Rewards Card/cards',
      'Test Empty Card/cards',
      'Test Roth/investments',
      'Test Car Loan/loans',
    ])
    const card = accounts.list[2]
    expect(card).toMatchObject({ balance: 100, limit: 5000, used: 2, updated: '12/02/2026', daysSince: 2 })
    expect(accounts.list[3]).toMatchObject({ balance: null, used: null })
  })

  it('reads key ratios, card rewards and the card of the month', () => {
    const { overview } = parseOverviewRows(OVERVIEW_ROWS)
    expect(overview.ratios.find((r) => r.label === 'Emergency cover').value).toBe('3.0 mo')
    expect(overview.ratios.find((r) => r.label === 'Debt pmts ÷ income').value).toBe('20%')
    expect(overview.cardOfMonth).toBe('Rewards Card')
    expect(overview.cards).toEqual([
      { card: 'Rewards Card', account: 'Test Rewards Card', type: 'Cash Back ($)', balance: '7.50', value: 7.5, month: 'December' },
      { card: 'Empty Card', account: 'Test Empty Card', type: 'Points', balance: '120', value: 1.2, month: 'June' },
    ])
  })

  it('puts each card\'s rewards on its account and names the card of the month', () => {
    const merged = withRewards(parseAccountRows(ACCOUNT_ROWS).accounts, parseOverviewRows(OVERVIEW_ROWS).overview)
    expect(merged.list[2].rewards).toMatchObject({ balance: '7.50', value: 7.5, month: 'December' })
    expect(merged.list[0].rewards).toBe(null)
    expect(merged.cardOfMonth).toBe('Test Rewards Card')
    expect(withRewards(null, null)).toBe(null)
  })

  it('explains tabs it cannot read', () => {
    expect(parseAccountRows([['hello']]).error).toMatch(/Account Balances/)
    expect(parseOverviewRows([['hello']]).error).toMatch(/Financial Overview/)
  })
})

describe('the Income and Expense Tracker tabs', () => {
  it('reads income by month (every month kept, even empty ones) and by source', () => {
    const { income } = parseIncomeRows(INCOME_ROWS)
    expect(income.monthly.columns[0]).toBe('Projected')
    expect(income.monthly.rows.map((r) => r.label)).toEqual(['January', 'February', 'Total'])
    expect(gridRow(income.monthly, 'February').values.slice(0, 5)).toEqual(['$1,000.00', '$1,100.00', '$5.00', '$0.00', '$1,105.00'])
    expect(income.bySource.columns).toEqual(['This Year', '% of Income', 'Prior Year', 'Change'])
    expect(income.bySource.rows.map((r) => r.label)).toEqual(['Paycheck', 'Interest']) // empty rows and notes left out
  })

  it('reads cash flow by month and spending by category', () => {
    const { expenses } = parseExpenseRows(EXPENSE_ROWS)
    expect(expenses.cashFlow.columns).toEqual([...MONTHS, 'YTD Total', 'Monthly Avg'])
    expect(gridRow(expenses.cashFlow, 'Total spending').values.slice(0, 3)).toEqual(['$800', '$900', ''])
    expect(expenses.byCategory.rows.map((r) => r.label)).toEqual(['Snacks', 'Rent'])
    expect(gridRow(expenses.byCategory, 'Rent').values.at(-1)).toBe('58.8%')
  })

  it('gives income and spending for each month that has numbers, for the chart', () => {
    const { expenses } = parseExpenseRows(EXPENSE_ROWS)
    expect(monthlyTotals(expenses.cashFlow)).toEqual([
      { month: 'Jan', income: 1000, spending: 800 },
      { month: 'Feb', income: 1105, spending: 900 },
    ])
    expect(monthlyTotals({ columns: [], rows: [] })).toEqual([])
  })

  it('explains tabs it cannot read', () => {
    expect(parseIncomeRows([['x']]).error).toMatch(/Income Tracker/)
    expect(parseExpenseRows([['x']]).error).toMatch(/Expense Tracker/)
  })
})

describe('the Annual Financial Summary and Main Dashboard tabs', () => {
  it('reads the year, month by month, the comparison, categories and the wealth snapshot', () => {
    const { annual } = parseAnnualRows(ANNUAL_ROWS)
    expect(annual.year).toBe('2027')
    expect(gridRow(annual.months, 'Total income').values.at(-2)).toBe('$2,105')
    expect(annual.compare.columns).toEqual(['This Year (2027)', 'Prior Year (2026)', 'Change', '% Change', 'Note'])
    expect(annual.compare.rows[0].values).toEqual(['$2,105', '', '$2,105', '', 'No prior-year data']) // snapshot cells left out
    expect(annual.categories.rows.map((r) => r.label)).toEqual(['Snacks'])
    expect(annual.snapshot).toEqual([
      { label: 'Net worth (live)', value: '-$1,000' },
      { label: 'Investments & retirement', value: '$1,500' },
    ])
  })

  it('reads the insight lines and the reporting month', () => {
    expect(parseInsightRows(MAIN_ROWS).insights).toEqual({ month: 'February 2027', bullets: ['Cash flow: February net +$205.', 'Budget: Snacks is over budget.'] })
    expect(parseInsightRows([['x']]).error).toMatch(/Main Dashboard/)
  })
})

describe('saving the new tabs with your data', () => {
  it('survives saving and loading, and is kept with the budget', () => {
    const found = {
      // Step 103: saved accounts get an id the first time they are cleaned.
      accounts: normalizeAccounts(parseAccountRows(ACCOUNT_ROWS).accounts),
      overview: parseOverviewRows(OVERVIEW_ROWS).overview,
      income: parseIncomeRows(INCOME_ROWS).income,
      expenses: parseExpenseRows(EXPENSE_ROWS).expenses,
      annual: parseAnnualRows(ANNUAL_ROWS).annual,
      insights: parseInsightRows(MAIN_ROWS).insights,
    }
    expect(normalizeAccounts(roundTrip(found.accounts))).toEqual(found.accounts)
    expect(normalizeOverview(roundTrip(found.overview))).toEqual(found.overview)
    expect(normalizeIncome(roundTrip(found.income))).toEqual(found.income)
    expect(normalizeExpenses(roundTrip(found.expenses))).toEqual(found.expenses)
    expect(normalizeAnnual(roundTrip(found.annual))).toEqual(found.annual)
    expect(normalizeInsights(roundTrip(found.insights))).toEqual(found.insights)
    const saved = normalizeBudget(roundTrip(replaceFinance(emptyBudget(), found)))
    for (const field of Object.keys(found)) expect(saved[field]).toEqual(found[field])
    expect(normalizeBudget(roundTrip(emptyBudget())).accounts).toBe(null)
  })
})
