import { describe, expect, it } from 'vitest'
import { budgetLines, monthFigures, monthScoreboard, phoneYear, yearFigures, yearMonths, topSpending } from './reportView'

const report = {
  month: 'November 2026',
  prepared: 'Prepared Dec 1',
  sections: [
    {
      title: 'Income summary',
      labelHeading: '',
      columns: ['This Month', 'Prior Month', 'Change'],
      rows: [
        { label: 'Paychecks', values: ['$4,200.00', '$4,200.00', '$0.00'] },
        { label: 'Total income', values: ['$4,568.00', '$4,337.00', '$231.00'] },
      ],
      bullets: [],
    },
    {
      title: 'Expense summary',
      labelHeading: '',
      columns: ['This Month', 'Prior Month'],
      rows: [{ label: 'Total spending', values: ['$3,912.00', '$4,105.00'] }],
      bullets: [],
    },
    {
      title: 'Budget comparison',
      labelHeading: 'Category',
      columns: ['Actual', 'Budget', 'Remaining', '% Used', 'Status'],
      rows: [
        { label: 'Groceries', values: ['$612', '$550', '', '111%', 'Over Budget'] },
        { label: 'Storage', values: ['$130', '$130', '', '100%', 'Paid in Full'] },
        { label: 'Fun', values: ['$96', '$150', '$54', '64%', 'On Track'] },
        { label: 'Gas', values: ['$90', '$100', '$10', '90%', 'Near Limit'] },
        { label: 'All categories', values: ['$928', '$930', '$2', '99%', 'On Track'] },
      ],
      bullets: [],
    },
    {
      title: 'Savings report',
      labelHeading: '',
      columns: ['This Month'],
      rows: [
        { label: 'Net cash flow (income − spending)', values: ['$656.00'] },
        { label: 'Savings rate', values: ['14.4%'] },
      ],
      bullets: [],
    },
    { title: 'Debt', labelHeading: '', columns: ['Amount'], rows: [{ label: 'Total debt', values: ['$9,000'] }], bullets: [] },
    { title: 'Insights', labelHeading: '', columns: [], rows: [], bullets: ['Spending fell.', 'Groceries ran over.'] },
  ],
}

describe('the Month view scoreboard (Step 64)', () => {
  it('reads the four figures with last month, working out the ones the sheet has no prior column for', () => {
    const f = monthFigures(report)
    expect(f.map((x) => [x.key, x.text, x.prior, x.diff, x.better])).toEqual([
      ['income', '$4,568.00', 4337, 231, true],
      ['spending', '$3,912.00', 4105, -193, true],
      ['net', '$656.00', 232, 424, true],
      ['rate', '14.4%', 5.3, 9.1, true],
    ])
  })

  it('marks spending going up as worse, and leaves out figures the report does not have', () => {
    const r = { sections: [{ title: 'x', columns: ['This Month', 'Prior Month'], rows: [{ label: 'Total spending', values: ['$500', '$400'] }], bullets: [] }] }
    const f = monthFigures(r)
    expect(f).toHaveLength(1)
    expect(f[0]).toMatchObject({ key: 'spending', diff: 100, better: false })
  })

  it('sorts budget lines into over, near, on and under, keeping the total apart', () => {
    const b = budgetLines(report.sections[2])
    expect(b.lines.map((l) => [l.label, l.state, l.diff])).toEqual([
      ['Groceries', 'over', 62],
      ['Storage', 'on', 0],
      ['Fun', 'under', -54],
      ['Gas', 'near', -10],
    ])
    expect(b.total).toMatchObject({ label: 'All categories', actual: 928, budget: 930 })
    expect(b.counts).toEqual({ over: 1, near: 1, on: 1, under: 1 })
  })

  it('splits the report into income, budget, insights and the other tables', () => {
    const s = monthScoreboard(report)
    expect(s.income.title).toBe('Income summary')
    expect(s.budgetTitle).toBe('Budget comparison')
    expect(s.bullets).toEqual(['Spending fell.', 'Groceries ran over.'])
    expect(s.others.map((x) => x.title)).toEqual(['Expense summary', 'Savings report', 'Debt'])
    expect(monthScoreboard(null)).toBeNull()
  })
})

const grid = (columns, rows) => ({ labelHeading: 'Metric', columns, rows: rows.map(([label, ...values]) => ({ label, values })) })
const annual = {
  year: '2027',
  months: grid(
    ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec', 'Year Total', 'Monthly Avg'],
    [
      ['Total income', '$1,000', '$1,105', '$900', '', '', '', '', '', '', '', '', '', '$3,005', '$1,002'],
      ['Total spending', '$800', '$900', '$1,200', '', '', '', '', '', '', '', '', '', '$2,900', '$967'],
    ],
  ),
  compare: grid(
    ['This Year (2027)', 'Prior Year (2026)', 'Change', '% Change', 'Note'],
    [
      ['Total income', '$3,005', '$2,000', '$1,005', '50.3%', ''],
      ['Total spending', '$2,900', '$2,500', '$400', '16.0%', ''],
      ['Savings rate', '3.5%', '', '', '', 'No prior-year data'],
    ],
  ),
  categories: null,
  snapshot: [],
}

describe('the Year view (Step 64)', () => {
  it('gives each month its income, spending and what was kept', () => {
    const m = yearMonths(annual)
    expect(m).toHaveLength(12)
    expect(m.slice(0, 4)).toEqual([
      { month: 'Jan', income: 1000, spending: 800, kept: 200 },
      { month: 'Feb', income: 1105, spending: 900, kept: 205 },
      { month: 'Mar', income: 900, spending: 1200, kept: -300 },
      { month: 'Apr', income: null, spending: null, kept: null },
    ])
  })

  it('works out the four cards', () => {
    expect(yearFigures(annual)).toEqual({
      income: 3005,
      incomePrior: 2000,
      spending: 2900,
      spendingPrior: 2500,
      kept: 105,
      rate: 3.5,
      monthsCounted: 3,
      perMonth: 966.67,
      best: { month: 'Feb', income: 1105, spending: 900, kept: 205 },
    })
  })

  it('falls back to the month table when there is no year-vs-year table', () => {
    const f = yearFigures({ ...annual, compare: null })
    expect(f).toMatchObject({ income: 3005, spending: 2900, kept: 105, rate: 3.5, incomePrior: null })
    expect(yearFigures(null)).toBeNull()
  })
})

describe('the phone Year view (Step 108, RY1)', () => {
  it('says how the year compares with last year and picks the three biggest costs', () => {
    const cats = grid(['This Year', 'Prior Year'], [
      ['Rent', '$1,200', '$1,200'],
      ['Groceries', '$500', '$400'],
      ['Gas', '$100', ''],
      ['Shopping', '$300', '$600'],
      ['Total', '$2,100', '$2,200'],
    ])
    const y = phoneYear({ ...annual, categories: cats })
    expect(y.inShort).toBe('You earned 50% more than last year and spent 16% more than last year, so you kept more. March was the only month you spent more than came in.')
    expect(y.top).toEqual([
      { name: 'Rent', amount: 1200, change: 0 },
      { name: 'Groceries', amount: 500, change: 25 },
      { name: 'Shopping', amount: 300, change: -50 },
    ])
    expect(y.incomeChange).toBe(50)
    expect(phoneYear({ ...annual, compare: null }).inShort).toBe('March was the only month you spent more than came in.')
    expect(phoneYear(null)).toBeNull()
  })
})

describe('the biggest costs of a month (Step 215)', () => {
  const line = (label, actual) => ({ label, actual })
  it('are the most spent first, without refunds or empty lines', () => {
    const budget = { lines: [line('Gym', 20), line('Rent', 900), line('Gifts', 0), line('Refunded', -5), line('Food', 310), line('Fuel', 80), line('Phone', 45), line('Odd', null)] }
    expect(topSpending(budget).map((l) => l.label)).toEqual(['Rent', 'Food', 'Fuel', 'Phone'])
    expect(budget.lines[0].label).toBe('Gym') // the report's own order stays
    expect(topSpending(null)).toEqual([])
  })
})
