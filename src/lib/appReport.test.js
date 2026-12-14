import { describe, expect, it } from 'vitest'
import { emptyBudget } from './budget'
import { appAnnual, appReport, compareWithSheet, copiedReportMonth, monthInsights, startMonth } from './appReport'
import { monthScoreboard, yearFigures, yearMonths } from './reportView'

// Made-up money only.
const tx = (date, type, amount, category, description = '', origin = 'sheet', id = `${date}-${description}-${amount}`) => ({ id, date, type, amount, category, description, account: 'Test Card', notes: '', origin })
const budget = (extra = {}) => ({
  ...emptyBudget(),
  plans: { '2026-10': { groceries: 300, 'eating-out': 100 } },
  transactions: [
    tx('2026-10-01', 'income', 2000, 'Paycheck', 'Test Pay'),
    tx('2026-10-05', 'expense', -250, 'Groceries', 'Test Market'),
    tx('2026-10-09', 'expense', -150, 'Eating Out', 'Test Diner'),
    tx('2026-11-01', 'income', 2000, 'Paycheck', 'Test Pay'),
    tx('2026-11-03', 'income', 100, 'Side job', 'Test Gig'),
    tx('2026-11-05', 'expense', -362, 'Groceries', 'Test Market'),
    tx('2026-11-09', 'expense', -70, 'Eating Out', 'Test Diner'),
    tx('2026-11-12', 'expense', -240, 'Car', 'Test Tires'),
    tx('2026-11-14', 'transfer', -500, 'Card payment', 'Test Transfer'),
  ],
  ...extra,
})

describe('the Monthly Report worked out by the app (Step 105)', () => {
  it('builds the four figures, income table and budget lines from transactions', () => {
    const r = appReport(budget(), '2026-11')
    expect(r.month).toBe('November 2026')
    const board = monthScoreboard(r)
    const f = Object.fromEntries(board.figures.map((x) => [x.key, x]))
    expect(f.income.value).toBe(2100)
    expect(f.income.prior).toBe(2000)
    expect(f.spending.value).toBe(672) // transfers aren't spending
    expect(f.net.value).toBe(1428)
    expect(f.rate.value).toBe(68)
    expect(f.spending.better).toBe(false)
    expect(board.income.rows.map((x) => x.label)).toEqual(['Paycheck', 'Side job', 'Total income'])
    expect(board.budget.lines.find((l) => l.label === 'Groceries')).toMatchObject({ actual: 362, budget: 300, state: 'over' })
    expect(board.budget.lines.find((l) => l.label === 'Car')).toMatchObject({ actual: 240, state: 'over', status: 'Not in plan' })
    // The helper "Cash flow" section only feeds the figures; it isn't shown as a table.
    expect(board.others.map((s) => s.title)).toEqual([])
  })

  it('has nothing for a month with no transactions', () => {
    expect(appReport(budget(), '2026-12')).toBeNull()
  })

  it('writes 3–5 plain sentences', () => {
    const lines = monthInsights(budget(), '2026-11')
    expect(lines[0]).toBe('You kept $1,428 (68% of what came in), down from 80% in October.')
    expect(lines).toContain('Groceries went $62 over plan.')
    expect(lines).toContain('Car was $240 more than October.')
    expect(lines).toContain('Biggest single purchase: $362 at Test Market (Groceries).')
    expect(lines.length).toBeLessThanOrEqual(5)
    const short = monthInsights({ ...budget(), transactions: [tx('2026-11-01', 'income', 100, 'Pay'), tx('2026-11-02', 'expense', -300, '')] }, '2026-11')
    expect(short).toEqual(['You spent $200 more than came in.', 'Biggest single purchase: $300.', '1 purchase still needs a category.'])
  })
})

describe('the check card (Step 105, design CK1)', () => {
  const sheetReport = (spending) => ({
    month: 'November 2026',
    prepared: '',
    sections: [
      { title: 'Income', labelHeading: '', columns: ['This Month'], rows: [{ label: 'Total income', values: ['$2,100.00'] }], bullets: [] },
      { title: 'Expenses', labelHeading: '', columns: ['This Month'], rows: [{ label: 'Total spending', values: [spending] }], bullets: [] },
      { title: 'Budget', labelHeading: 'Category', columns: ['Actual', 'Budget', 'Status'], rows: [{ label: 'Groceries', values: ['$362', '$300', 'Over Budget'] }, { label: 'Eating Out', values: ['$70', '$100', 'On Track'] }], bullets: [] },
    ],
  })

  it('knows which month the copy is for, and opens on it', () => {
    expect(copiedReportMonth({ month: 'November 2026' })).toBe('2026-11')
    expect(copiedReportMonth({ month: 'NOVEMBER 2026' })).toBe('2026-11')
    expect(startMonth(budget({ report: { month: 'March 2027', sections: [] } }), '2026-12-14')).toBe('2026-12') // never a future month
    expect(startMonth(budget({ report: sheetReport('$672') }), '2026-12-14')).toBe('2026-11')
    expect(startMonth(budget(), '2026-12-14')).toBe('2026-12')
  })

  it('compares each figure and lists transactions only in the app', () => {
    const b = budget({ report: sheetReport('$672.00') })
    const same = compareWithSheet(b, '2026-11')
    expect(same.rows.map((r) => [r.label, r.same])).toEqual([
      ['Came in', true],
      ['Went out', true],
      ['Budget lines that match', true],
    ])
    expect(same.matches).toBe(3)

    const added = { ...b, transactions: [...b.transactions, tx('2026-11-20', 'expense', -25, 'Eating Out', 'Test Cafe', 'manual', 'm1')] }
    const diff = compareWithSheet(added, '2026-11')
    expect(diff.rows.find((r) => r.key === 'spending')).toMatchObject({ same: false, app: '$697', sheet: '$672', diff: 25 })
    expect(diff.rows.find((r) => r.key === 'lines')).toMatchObject({ same: false, app: '1', sheet: '2' })
    expect(diff.apart).toBe(25)
    expect(diff.onlyInApp.map((t) => t.id)).toEqual(['m1'])
    // Other months have nothing to compare.
    expect(compareWithSheet(added, '2026-10')).toBeNull()
    expect(compareWithSheet(budget(), '2026-11')).toBeNull()
  })
})

describe('the Year view worked out by the app (Step 105)', () => {
  it('works out each month, keeping copied spreadsheet months (paler) from before the copy', () => {
    const annual = {
      year: '2026',
      months: { labelHeading: 'Metric', columns: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec', 'Year Total'], rows: [{ label: 'Total income', values: ['$1,000', '–', '–', '–', '–', '–', '–', '–', '–', '$9,999', '–', '–', '$1,000'] }, { label: 'Total spending', values: ['$800', '–', '–', '–', '–', '–', '–', '–', '–', '$9,000', '–', '–', '$800'] }] },
      compare: null,
      categories: null,
      snapshot: [],
    }
    const y = appAnnual(budget({ annual, copiedAt: '2026-11-02T10:00:00Z' }), 2026, '2026-12-14')
    expect(y.copied).toEqual(['Jan', 'Oct'])
    const months = yearMonths(y)
    expect(months[0]).toEqual({ month: 'Jan', income: 1000, spending: 800, kept: 200, copied: true })
    expect(months[9]).toMatchObject({ income: 9999, copied: true }) // copied wins before the copy month
    expect(months[10]).toEqual({ month: 'Nov', income: 2100, spending: 672, kept: 1428 })
    expect(months[11].kept).toBeNull()
    const f = yearFigures(y)
    expect(f.income).toBe(13099)
    expect(f.monthsCounted).toBe(3)
    expect(y.categories.rows[0]).toEqual({ label: 'Groceries', values: ['$612.00', '57.1%', '$204.00'] })
    expect(y.compare).toBeNull()
  })

  it('works everything out from transactions when nothing was copied, and compares with last year', () => {
    const b = budget({ transactions: [...budget().transactions, tx('2025-06-01', 'income', 1000, 'Paycheck'), tx('2025-06-02', 'expense', -400, 'Groceries')] })
    const y = appAnnual(b, 2026, '2026-12-14')
    expect(y.copied).toEqual([])
    expect(yearMonths(y)[9]).toEqual({ month: 'Oct', income: 2000, spending: 400, kept: 1600 })
    expect(y.compare.rows[0].values).toEqual(['$4,100.00', '$1,000.00', '$3,100.00'])
    expect(appAnnual(b, 2024, '2026-12-14')).toBeNull()
  })
})
