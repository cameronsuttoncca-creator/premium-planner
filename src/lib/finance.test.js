// Automatic checks for reading the Debt Payoff Planner and Savings Tracker tabs.
// Run with: npm test   (All names and amounts here are made up.)

import { describe, expect, it } from 'vitest'
import {
  money,
  normalizeDebt,
  normalizeGoals,
  normalizeInvestments,
  normalizeNetWorth,
  normalizeReport,
  normalizeSavings,
  parseDebtRows,
  parseGoalsRows,
  parseInvestmentRows,
  parseNetWorthRows,
  parseReportRows,
  keepFlowsYear,
  parseSavingsRows,
  yearOfFlows,
  percent,
  reportFigure,
} from './finance'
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
  ['  ACTUAL CONTRIBUTIONS BY MONTH (YOUR "ACTUAL DISTRIBUTION")'],
  ['Destination', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec', 'Total'],
  ['Rainy Day', '-$100', '$50', '–', '', '', '', '', '', '', '', '', '$0', '-$50'],
  ['Vacation', '', '', '', '', '', '', '', '', '', '', '$300', '$442', '$742'],
  ['', '', '', '', '', '', '', '', '', '', '', '', '', '–'],
  ['Total', '-$100', '$50'],
  [],
  ['  PLANNED CONTRIBUTIONS BY MONTH (YOUR "PROJECTED DISTRIBUTION")'],
  ['Destination', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec', 'Total'],
  ['Vacation', '', '', '', '', '', '', '', '', '', '', '$500', '$1,864', '$2,364'],
  ['Retirement', '$9', '$9', '', '', '', '', '', '', '', '', '', '', '$18'],
  ['Total', '$9', '$9'],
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
      discountEnds: null,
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
      nextDue: null,
      laterApr: null,
      laterFrom: null,
    })
    expect(debt.debts[1]).toMatchObject({ extra: null, notes: null })
    expect(debt.milestones).toEqual([
      { loan: 'School loan', movesTo: 'Car loan', when: 'Sep 2028', amount: 100, newPayment: 300 },
      { loan: 'Car loan', movesTo: 'Debt-free!', when: 'Dec 2028', amount: 300, newPayment: null },
    ])
  })
  it('reads next payment dates, the later rate and the month-by-month table (Step 202)', () => {
    const rows = [
      ['Projection starts', 'Jan 2027'],
      ['Auto debit discount drops', 'Jul 1, 2028'],
      [],
      ['Debt', 'Current Balance', 'APR', 'Total Monthly Payment', 'Priority', 'Months to Payoff', 'Est. Payoff Date', 'Next Payment Due', 'APR After Discount Drops'],
      ['School loan', '$100.00', '4.00%', '$60.00', '#1', '2', 'Feb 2027', 'Feb 12, 2027', '4.75%'],
      ['Car loan', '$200.00', '9.50%', '$70.00', '#2', '3', 'Mar 2027', '', ''],
      ['', '', '', '–'],
      ['Total', '$300.00'],
      [],
      ['Month #', 'Month', 'Focus Priority', 'Extra Pool', 'School loan', 'Car loan', 'Debt 3', 'Total Balance', 'Interest', 'Payment'],
      ['0', 'Start', '', '', '$100', '$200', '–', '$300'],
      ['1', 'Jan 2027', '1', '$0', '$40', '$132', '–', '$172', '$2', '$130'],
      ['2', 'Feb 2027', '1', '$0', '–', '$63', '–', '$63', '$1', '$110'],
      ['3', 'Mar 2027', '2', '$60', '–', '–', '–', '–', '$0', '$63'],
      ['4', 'Apr 2027', '999', '$130', '–', '–', '–', '–', '–', '–'],
    ]
    const { debt } = parseDebtRows(rows)
    expect(debt.summary.discountEnds).toBe('2028-07-01')
    expect(debt.debts[0]).toMatchObject({ nextDue: '2027-02-12', laterApr: 4.75, laterFrom: '2028-08' })
    expect(debt.debts[1]).toMatchObject({ nextDue: null, laterApr: null, laterFrom: null })
    expect(debt.curve).toEqual({
      months: [
        { label: 'Jan 2027', total: 300 },
        { label: 'Feb 2027', total: 172 },
        { label: 'Mar 2027', total: 63 },
      ],
      paidOff: [
        { name: 'School loan', month: 1, label: 'Feb 2027' },
        { name: 'Car loan', month: 2, label: 'Mar 2027' },
      ],
    })
    expect(normalizeDebt(JSON.parse(JSON.stringify(debt)))).toEqual(debt)
    // A plan that never reaches zero in the table has no curve; the chart is then worked out.
    expect(parseDebtRows(rows.slice(0, 13)).debt).not.toHaveProperty('curve')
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

  it('reads planned and actual contributions by month (Step 85.2)', () => {
    const { flows } = parseSavingsRows(SAVINGS_ROWS).savings
    expect(flows.map((f) => f.name)).toEqual(['Vacation', 'Retirement', 'Rainy Day'])
    expect(flows[0].planned[11]).toBe(1864)
    expect(flows[0].actual[11]).toBe(442)
    expect(flows[1].actual.every((x) => x === null)).toBe(true)
    expect(flows[2].actual.slice(0, 3)).toEqual([-100, 50, null])
    expect(flows[2].planned[0]).toBeNull()
    expect(normalizeSavings(parseSavingsRows(SAVINGS_ROWS).savings).flows).toEqual(flows)
    expect(parseSavingsRows(SAVINGS_ROWS.slice(0, 10)).savings.flows).toEqual([])
  })
})

describe('the year of the savings months (Step 258)', () => {
  const flow = (actual) => [{ name: 'Vacation', planned: Array(12).fill(100), actual: Array.from({ length: 12 }, (_, i) => actual[i] ?? null) }]
  const at = (d) => new Date(`${d}T12:00:00`)
  it('is last year while the tab still holds months that have not come yet', () => {
    expect(yearOfFlows(flow(Array(12).fill(50)), at('2026-12-28'))).toBe(2026)
    expect(yearOfFlows(flow(Array(12).fill(50)), at('2027-01-02'))).toBe(2026)
    expect(yearOfFlows(flow([50]), at('2027-01-02'))).toBe(2027)
    expect(yearOfFlows(flow([50, 50]), at('2027-01-30'))).toBe(2027) // February entered a little early
    expect(yearOfFlows(flow([50, 0, 0, 0]), at('2027-01-30'))).toBe(2027) // zeros are nothing
    expect(yearOfFlows([], at('2027-01-02'))).toBe(2027)
  })
  it('stays the earlier year when the same amounts are read again', () => {
    const old = { flows: flow([50]), flowsYear: 2026 }
    expect(keepFlowsYear(old, { flows: flow([50]), flowsYear: 2027 }).flowsYear).toBe(2026)
    expect(keepFlowsYear(old, { flows: flow([60]), flowsYear: 2027 }).flowsYear).toBe(2027)
    const plan = { flows: flow([]), flowsYear: 2026 }
    expect(keepFlowsYear(plan, { flows: flow([]), flowsYear: 2027 }).flowsYear).toBe(2027) // only a plan: it carries on
    expect(keepFlowsYear(null, { flows: flow([50]), flowsYear: 2027 }).flowsYear).toBe(2027)
    expect(keepFlowsYear(old, undefined)).toBeUndefined()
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

const GOALS_ROWS = [
  ['  FINANCIAL GOALS'],
  [],
  ['GOALS TRACKED', '', 'TOTAL TARGETS'],
  ['2', '', '$4,000'],
  [],
  ['Goal', 'Linked Account', 'Target Amount', 'Manual Current', 'Current Savings', 'Remaining', 'Planned Monthly', 'Monthly Used', 'Target Date', 'Complete', 'Progress', 'Est. Completion', 'Needed / Month', 'Status', 'Notes', 'wt'],
  ['Cushion', 'Rainy Day', '$3,000', '', '$1,500', '$1,500', '', '$100', '06/01/2027', '50%', '█████░░░░░', 'Jun 2027', '$250', 'Behind', 'Keep going', '1500'],
  ['Big trip', 'Big trip', '$1,000', '', '–', '$1,000', '', '–', '', '0%', '░░░░░░░░░░', 'No contributions', '', 'Not Funded', '', '0'],
  ['', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '0'],
  [],
  ['A note about the columns.'],
]

const NET_WORTH_ROWS = [
  ['  NET WORTH TRACKER'],
  [],
  ['  NET WORTH STATEMENT (LIVE)', '', '', '', '  HISTORY SUMMARY'],
  ['Item', 'Amount', '% of Total'],
  ['ASSETS', '', '', '', 'Recorded months', '1'],
  ['Cash & savings', '$1,000.00', '25%', '', 'Latest recorded net worth', '-$1,000'],
  ['Retirement accounts', '$3,000.00', '75%'],
  ['Property & vehicles', '–', '–'],
  ['Total assets', '$4,000.00'],
  ['LIABILITIES'],
  ['Credit cards', '$500.00', '10%'],
  ['Auto loans', '$4,500.00', '90%'],
  ['Total liabilities', '$5,000.00'],
  ['NET WORTH', '-$1,000.00'],
  ['Debt-to-asset ratio', '125.0%'],
  ['At each month-end, type the live totals into that month\'s "Recorded" columns. The current month shows live values until you do.'],
  ['  MONTH-END HISTORY'],
  ['Month-End', 'Recorded Assets', 'Recorded Liabilities', 'Assets', 'Liabilities', 'Net Worth', 'Change', '% Change', 'Notes', '', 'row', '', 'Chart: plan year', 'Net Worth'],
  ['Oct 2026', '', '', '', '', '', '', '', '', '', '', '', 'Oct', '–'],
  ['Nov 2026', '$3,800', '$5,300', '$3,800', '$5,300', '-$1,500', '', '', '', '', '34', '', 'Nov', '-$1,500'],
  ['Dec 2026', '', '', '$4,000', '$5,000', '-$1,000', '$500', '33.3%', '', '', '', '', 'Dec', '-$1,000'],
  ['Jan 2027'],
]

describe('the Financial Goals tab', () => {
  it('reads each goal (skipping empty rows) and adds up the totals', () => {
    const { goals, error } = parseGoalsRows(GOALS_ROWS)
    expect(error).toBeUndefined()
    expect(goals.items.map((g) => g.name)).toEqual(['Cushion', 'Big trip'])
    expect(goals.items[0]).toEqual({
      name: 'Cushion',
      account: 'Rainy Day',
      target: 3000,
      current: 1500,
      remaining: 1500,
      monthly: 100,
      targetDate: '06/01/2027',
      percent: 50,
      estimate: 'Jun 2027',
      needed: 250,
      status: 'Behind',
      notes: 'Keep going',
    })
    expect(goals.items[1]).toMatchObject({ current: null, percent: 0, status: 'Not Funded', needed: null })
    expect(goals).toMatchObject({ target: 4000, saved: 1500, percent: 38, behind: 1 })
    expect(parseGoalsRows([['Nope']]).error).toMatch(/no table with Goal and Target Amount/)
  })
})

describe('the Net Worth Tracker tab', () => {
  it('reads the live statement and the recorded month-ends', () => {
    const { netWorth, error } = parseNetWorthRows(NET_WORTH_ROWS)
    expect(error).toBeUndefined()
    expect(netWorth).toMatchObject({ assets: 4000, liabilities: 5000, netWorth: -1000, ratio: 125 })
    expect(netWorth.assetItems).toEqual([
      { name: 'Cash & savings', amount: 1000 },
      { name: 'Retirement accounts', amount: 3000 },
      { name: 'Property & vehicles', amount: null },
    ])
    expect(netWorth.liabilityItems.map((i) => i.name)).toEqual(['Credit cards', 'Auto loans'])
    expect(netWorth.history).toEqual([
      { month: 'Nov 2026', assets: 3800, liabilities: 5300, netWorth: -1500, change: null },
      { month: 'Dec 2026', assets: 4000, liabilities: 5000, netWorth: -1000, change: 500 },
    ])
  })
  it('works out the totals if the total rows are missing; explains a tab it cannot use', () => {
    const rows = NET_WORTH_ROWS.filter((r) => !/^(Total|NET WORTH)/i.test(r[0] ?? ''))
    expect(parseNetWorthRows(rows).netWorth).toMatchObject({ assets: 4000, liabilities: 5000, netWorth: -1000 })
    expect(parseNetWorthRows([]).error).toMatch(/no table with Item and Amount/)
  })
  it('goals and net worth survive saving; a refresh can update just one', () => {
    const { goals } = parseGoalsRows(GOALS_ROWS)
    const { netWorth } = parseNetWorthRows(NET_WORTH_ROWS)
    expect(normalizeGoals(JSON.parse(JSON.stringify(goals)))).toEqual(goals)
    expect(normalizeNetWorth(JSON.parse(JSON.stringify(netWorth)))).toEqual(netWorth)
    const b = replaceFinance(replaceFinance(emptyBudget(), { goals }), { netWorth })
    expect(b.goals).toBe(goals)
    expect(normalizeBudget(JSON.parse(JSON.stringify(b))).netWorth).toEqual(netWorth)
    expect(normalizeBudget({}).goals).toBeNull()
  })
})

// ---------- Investment Tracker and Monthly Reports (made-up names and amounts) ----------

const INVEST_ROWS = [
  ['  INVESTMENT TRACKER'],
  ['  Accounts and what each one holds.'],
  [],
  ['  ACCOUNTS'],
  ['Account', 'Institution', 'Type', 'Balance (you enter)', 'Contributions YTD', 'Last Updated', 'Notes'],
  ['Test Brokerage', 'Test Broker', 'Taxable Brokerage', '$100.50', '–', '11/01/2026'],
  ['Test IRA', 'Test Broker', 'Roth IRA', '$1,200.25', '$300.00', '11/02/2026', 'Max out yearly'],
  [],
  ['Total', '', '', '$1,300.75', '–'],
  ['Type each balance from your broker.'],
  [],
  ['  HOLDINGS'],
  ['Account', 'Ticker', 'Name', 'Shares', 'Notes'],
  ['Test Brokerage', 'AAA', 'Made-up Bond Fund', '0.1500'],
  ['Test IRA', 'BBB', 'Made-up World Fund', '1,021.0140'],
]

describe('the Investment Tracker tab', () => {
  it('reads each account, its balance and the total', () => {
    const { investments } = parseInvestmentRows(INVEST_ROWS)
    expect(investments.accounts).toEqual([
      { name: 'Test Brokerage', institution: 'Test Broker', type: 'Taxable Brokerage', balance: 100.5, contributions: null, updated: '11/01/2026', notes: null },
      { name: 'Test IRA', institution: 'Test Broker', type: 'Roth IRA', balance: 1200.25, contributions: 300, updated: '11/02/2026', notes: 'Max out yearly' },
    ])
    expect(investments.total).toBe(1300.75)
  })

  it('reads the holdings under each account', () => {
    const { investments } = parseInvestmentRows(INVEST_ROWS)
    expect(investments.holdings).toEqual([
      { account: 'Test Brokerage', ticker: 'AAA', name: 'Made-up Bond Fund', shares: 0.15, notes: null },
      { account: 'Test IRA', ticker: 'BBB', name: 'Made-up World Fund', shares: 1021.014, notes: null },
    ])
  })

  it('works without a holdings table, and explains a missing accounts table', () => {
    expect(parseInvestmentRows(INVEST_ROWS.slice(0, 10)).investments.holdings).toEqual([])
    expect(parseInvestmentRows([['hello']]).error).toMatch(/Investment Tracker.*Account and Institution/)
  })

  it('survives saving and loading, and is kept with the budget', () => {
    const { investments } = parseInvestmentRows(INVEST_ROWS)
    expect(normalizeInvestments(JSON.parse(JSON.stringify(investments)))).toEqual(investments)
    expect(normalizeInvestments(null)).toBe(null)
    const b = replaceFinance(emptyBudget(), { investments })
    expect(normalizeBudget(JSON.parse(JSON.stringify(b))).investments).toEqual(investments)
  })
})

const REPORT_ROWS = [
  ['', 'MONTHLY FINANCIAL REPORT — MARCH 2027'],
  ['', 'Prepared March 3, 2027  ·  change the month on Main Dashboard (D4)'],
  [],
  [],
  ['', '1 · INCOME SUMMARY'],
  ['', '', 'This Month', 'Prior Month', 'Change'],
  ['', 'Paychecks', '$1,000.00', '$900.00', '$100.00'],
  ['', 'Other income', '-$0.00', '$0.00', '–'],
  ['', 'Total income', '$1,000.00', '$900.00', '$100.00'],
  [],
  ['', '2 · BUDGET COMPARISON (TOP CATEGORIES)'],
  ['', 'Category', 'Actual', 'Budget', 'Status'],
  ['', 'Snacks', '$50', '$40', 'Over Budget'],
  [],
  [],
  ['', 'All categories', '$50', '$40', 'Over Budget'],
  [],
  ['', '3 · SAVINGS REPORT'],
  ['', '', 'This Month'],
  ['', 'Net cash flow (income − spending)', '$950.00'],
  ['', 'Savings rate', '95.0%'],
  [],
  ['', '4 · INSIGHTS'],
  ['', '• Cash flow: up this month.'],
  ['', '• Spending: one category over budget.'],
]

describe('the Monthly Reports tab', () => {
  it('reads the month, when it was prepared, and each section as a small table', () => {
    const { report } = parseReportRows(REPORT_ROWS)
    expect(report.month).toBe('March 2027')
    expect(report.prepared).toBe('Prepared March 3, 2027')
    expect(report.sections.map((x) => x.title)).toEqual(['Income summary', 'Budget comparison (top categories)', 'Savings report', 'Insights'])
    const income = report.sections[0]
    expect(income.columns).toEqual(['This Month', 'Prior Month', 'Change'])
    expect(income.rows[1]).toEqual({ label: 'Other income', values: ['$0.00', '$0.00', ''] }) // "-$0.00" and dashes tidied
    const budget = report.sections[1]
    expect(budget.labelHeading).toBe('Category')
    expect(budget.rows.map((r) => r.label)).toEqual(['Snacks', 'All categories']) // blank rows skipped
  })

  it('reads the insights as a list', () => {
    const { report } = parseReportRows(REPORT_ROWS)
    expect(report.sections[3].bullets).toEqual(['Cash flow: up this month.', 'Spending: one category over budget.'])
    expect(report.sections[3].rows).toEqual([])
  })

  it('finds figures by their label', () => {
    const { report } = parseReportRows(REPORT_ROWS)
    expect(reportFigure(report, 'Total income')).toBe('$1,000.00')
    expect(reportFigure(report, 'Total income', 1)).toBe('$900.00')
    expect(reportFigure(report, 'Savings rate')).toBe('95.0%')
    expect(reportFigure(report, 'Nothing like this')).toBe(null)
  })

  it('explains a tab it cannot read', () => {
    expect(parseReportRows([['hello']]).error).toMatch(/Monthly Reports/)
    expect(parseReportRows(REPORT_ROWS.slice(0, 3)).error).toMatch(/numbered sections/)
  })

  it('survives saving and loading', () => {
    const { report } = parseReportRows(REPORT_ROWS)
    expect(normalizeReport(JSON.parse(JSON.stringify(report)))).toEqual(report)
    expect(normalizeReport('nope')).toBe(null)
  })
})
