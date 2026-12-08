// Numbers for the Budget page's Year view (Step 55): what you kept, month by month, where it went
// and where the money came from. Read from the spreadsheet's Expense Tracker, Income Tracker and
// Annual Financial Summary tabs (the spreadsheet does the math; this only picks the numbers out).

import { money } from './finance'
import { gridRow, monthlyTotals } from './moneyTabs'

export const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

const monthIndex = (label) => MONTH_NAMES.findIndex((m) => String(label).toLowerCase().startsWith(m.toLowerCase()))
const colAt = (table, re) => table?.columns.findIndex((c) => re.test(c)) ?? -1
const valueAt = (table, row, re) => {
  const i = colAt(table, re)
  return row && i >= 0 ? money(row.values[i]) : null
}
const cents = (v) => Math.round(v * 100) / 100
const sum = (list) => cents(list.reduce((c, v) => c + (v ?? 0), 0))

/**
 * The whole year, or null when neither the Income Tracker nor the Expense Tracker has been read.
 * months: 12 entries { name, longName, key 'YYYY-MM', income, spending, kept, state }, where state is
 * 'kept', 'over', 'current' (this month, still going) or 'empty' (no numbers yet).
 */
export function yearSummary(budget, now = new Date()) {
  const { income, expenses, annual } = budget
  if (!income && !expenses) return null
  const thisYear = now.getFullYear()
  const year = Number(annual?.year) || thisYear
  const current = year === thisYear ? now.getMonth() : -1

  const read = new Map((expenses ? monthlyTotals(expenses.cashFlow) : []).map((m) => [monthIndex(m.month), m]))
  const months = MONTH_NAMES.map((name, i) => {
    const m = read.get(i)
    const inc = m?.income ?? null
    const sp = m?.spending ?? null
    const has = inc != null || sp != null
    const kept = has ? cents((inc ?? 0) - (sp ?? 0)) : null
    const state = !has ? 'empty' : i === current ? 'current' : kept >= 0 ? 'kept' : 'over'
    return { name, longName: LONG[i], key: `${year}-${String(i + 1).padStart(2, '0')}`, income: inc, spending: sp, kept, state }
  })
  const withData = months.filter((m) => m.state !== 'empty')

  // Year totals: the spreadsheet's YTD column when it has one, otherwise the months added up.
  const flow = expenses?.cashFlow
  const ytd = (label) => valueAt(flow, gridRow(flow, label), /^ytd/i)
  const earned = ytd('Total income') ?? sum(withData.map((m) => m.income))
  const spent = ytd('Total spending') ?? sum(withData.map((m) => m.spending))
  const kept = ytd('Net cash flow') ?? cents(earned - spent)
  const avgSpending = valueAt(flow, gridRow(flow, 'Total spending'), /monthly avg/i) ?? (withData.length ? cents(spent / withData.length) : null)

  // Running total of what's been kept, month by month (for the hero chart).
  let run = 0
  const running = withData.map((m) => ({ name: m.name, key: m.key, total: (run = cents(run + m.kept)), kept: m.kept, current: m.state === 'current' }))

  const finished = withData.filter((m) => m.state !== 'current')
  const best = finished.length ? finished.reduce((a, b) => (b.kept > a.kept ? b : a)) : null
  const worst = finished.length ? finished.reduce((a, b) => (b.kept < a.kept ? b : a)) : null

  // Last year, from the Annual Financial Summary's year-over-year table.
  const compare = annual?.compare
  const prior = (label) => valueAt(compare, gridRow(compare, label), /prior/i)
  const priorIncome = prior('Total income')
  const priorSpending = prior('Total spending')
  const priorKept = priorIncome != null && priorSpending != null ? cents(priorIncome - priorSpending) : null

  return {
    year,
    months,
    earned,
    spent,
    kept,
    savingsRate: earned > 0 ? kept / earned : null,
    avgSpending,
    running,
    best: best && best.kept > 0 ? best : null,
    worst: worst && worst.kept < 0 ? worst : null,
    priorKept,
    keptVsLast: priorKept == null ? null : cents(kept - priorKept),
    categories: yearCategories(expenses?.byCategory, annual?.categories),
    sources: incomeSources(income),
  }
}

/** Spending by category this year, biggest first, with last year's amount when the Annual Summary has it. */
export function yearCategories(byCategory, priorTable) {
  if (!byCategory) return []
  const ytdCol = colAt(byCategory, /^ytd/i)
  const monthCols = byCategory.columns.map((c, i) => (monthIndex(c) >= 0 ? i : -1)).filter((i) => i >= 0)
  const list = byCategory.rows
    .map((r) => {
      const total = ytdCol >= 0 && money(r.values[ytdCol]) != null ? money(r.values[ytdCol]) : sum(monthCols.map((i) => money(r.values[i])))
      const priorRow = priorTable?.rows.find((p) => p.label.toLowerCase() === r.label.toLowerCase())
      const prior = valueAt(priorTable, priorRow, /prior/i)
      return { name: r.label, total, prior, change: prior > 0 ? (total - prior) / prior : null }
    })
    .filter((c) => c.name && !/^total/i.test(c.name) && c.total > 0)
    .sort((a, b) => b.total - a.total)
  const all = sum(list.map((c) => c.total))
  return list.map((c) => ({ ...c, share: all > 0 ? c.total / all : 0 }))
}

/** Where the money came from: { list: [{ name, amount, share }], total, projected } or null. */
export function incomeSources(income) {
  if (!income) return null
  const table = income.bySource
  const list = (table?.rows ?? [])
    .map((r) => ({ name: r.label, amount: valueAt(table, r, /this year/i) }))
    .filter((s) => s.name && !/^total/i.test(s.name) && s.amount > 0)
    .sort((a, b) => b.amount - a.amount)
  const totalRow = income.monthly?.rows.find((r) => /^total$/i.test(r.label.trim()))
  const total = valueAt(income.monthly, totalRow, /^total income/i) ?? sum(list.map((s) => s.amount))
  const projected = valueAt(income.monthly, totalRow, /^projected/i)
  if (!list.length && !total) return null
  const all = sum(list.map((s) => s.amount))
  return { list: list.map((s) => ({ ...s, share: all > 0 ? s.amount / all : 0 })), total, projected }
}
