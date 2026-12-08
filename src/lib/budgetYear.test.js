// Automatic checks for the Budget Year view's numbers (Step 55). Made-up spreadsheet rows only.

import { describe, expect, it } from 'vitest'
import { incomeSources, yearSummary } from './budgetYear'
import { parseAnnualRows, parseExpenseRows, parseIncomeRows } from './moneyTabs'

const dash = Array(9).fill('–')
const expenses = parseExpenseRows([
  ['  EXPENSE TRACKER'],
  [],
  ['Metric', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec', 'YTD Total', 'Monthly Avg'],
  ['Total income', '$1,000', '$1,105', '$900', ...dash, '$3,005', '$1,002'],
  ['Total spending', '$800', '$900', '$1,200', ...dash, '$2,900', '$967'],
  ['Net cash flow', '$200', '$205', '-$300', ...dash, '$105', '$35'],
  [],
  ['Category', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec', 'YTD Total', 'Monthly Avg', '% of Total'],
  ['Snacks', '$300', '$400', '$700', ...dash, '$1,400', '$467', '48.3%'],
  ['Rent', '$500', '$500', '$500', ...dash, '$1,500', '$500', '51.7%'],
  ['Hobbies', '–', '–', '–', ...dash, '–', '–', '–'],
]).expenses
const income = parseIncomeRows([
  ['Month', 'Projected', 'Paychecks', 'Interest', 'Other Income', 'Total Income', 'vs Projected'],
  ['January', '$1,000.00', '$1,000.00', '–', '–', '$1,000.00', '$0.00'],
  ['February', '$1,000.00', '$1,100.00', '$5.00', '–', '$1,105.00', '$105.00'],
  ['March', '$1,000.00', '$900.00', '–', '–', '$900.00', '-$100.00'],
  ['Total', '$3,000.00', '$3,000.00', '$5.00', '–', '$3,005.00', ''],
  [],
  ['Source', 'This Year', '% of Income', 'Prior Year', 'Change'],
  ['Interest', '$5.00', '0.2%', '–', '$5.00'],
  ['Paycheck', '$3,000.00', '99.8%', '–', '$3,000.00'],
]).income
const annual = parseAnnualRows([
  ['Metric', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec', 'Year Total', 'Monthly Avg'],
  ['Total income', '$1,000', '$1,105', '$900', ...dash, '$3,005', '$1,002'],
  [],
  ['Metric', 'This Year (2027)', 'Prior Year (2026)', 'Change', '% Change', 'Note'],
  ['Total income', '$3,005', '$2,000', '$1,005', '50.3%', ''],
  ['Total spending', '$2,900', '$2,500', '$400', '16.0%', ''],
  [],
  ['Category', 'This Year', 'Prior Year', 'Change', '% of Spending', 'Monthly Avg'],
  ['Snacks', '$1,400', '$1,000', '$400', '48.3%', '$467'],
  ['Rent', '$1,500', '$1,500', '–', '51.7%', '$500'],
]).annual

const now = new Date(2027, 2, 15) // March 15, 2027

describe('the Year view', () => {
  it('nothing read yet → nothing to show', () => {
    expect(yearSummary({}, now)).toBeNull()
  })

  it('totals come from the spreadsheet; each month is kept, overspent, this month or empty', () => {
    const y = yearSummary({ income, expenses, annual }, now)
    expect(y).toMatchObject({ year: 2027, earned: 3005, spent: 2900, kept: 105, avgSpending: 967 })
    expect(y.savingsRate).toBeCloseTo(0.0349, 3)
    expect(y.months.map((m) => m.state)).toEqual(['kept', 'kept', 'current', ...Array(9).fill('empty')])
    expect(y.months[2]).toMatchObject({ name: 'Mar', longName: 'March', key: '2027-03', income: 900, spending: 1200, kept: -300 })
    expect(y.running.map((r) => r.total)).toEqual([200, 405, 105])
    // March is still going, so it can't be the best or worst month yet.
    expect(y.best.name).toBe('Feb')
    expect(y.worst).toBeNull()
  })

  it('a past year: no month is "this month"; the worst month is the one that went over', () => {
    const y = yearSummary({ income, expenses, annual }, new Date(2028, 0, 5))
    expect(y.months[2].state).toBe('over')
    expect(y.worst.name).toBe('Mar')
  })

  it('compares with last year when the Annual Financial Summary has it', () => {
    const y = yearSummary({ income, expenses, annual }, now)
    expect(y.priorKept).toBe(-500)
    expect(y.keptVsLast).toBe(605)
    expect(yearSummary({ income, expenses }, now)).toMatchObject({ priorKept: null, keptVsLast: null })
  })

  it('where it went: biggest first, empty categories left out, change from last year', () => {
    const { categories } = yearSummary({ income, expenses, annual }, now)
    expect(categories.map((c) => c.name)).toEqual(['Rent', 'Snacks'])
    expect(categories[1]).toMatchObject({ total: 1400, prior: 1000 })
    expect(categories[1].change).toBeCloseTo(0.4)
    expect(categories[0].change).toBe(0)
    expect(categories[0].share).toBeCloseTo(1500 / 2900)
    expect(yearSummary({ income, expenses }, now).categories[0]).toMatchObject({ prior: null, change: null })
  })

  it('where the money came from: biggest source first, with the projected total', () => {
    const s = incomeSources(income)
    expect(s.list.map((x) => x.name)).toEqual(['Paycheck', 'Interest'])
    expect(s).toMatchObject({ total: 3005, projected: 3000 })
    expect(s.list[0].share).toBeCloseTo(3000 / 3005)
    expect(incomeSources(null)).toBeNull()
  })
})
