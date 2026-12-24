// The numbers behind the Monthly Report page (Step 64): the Month view's scoreboard and the Year view's
// paired bars. Everything comes from the spreadsheet's "Monthly Reports" and "Annual Financial Summary"
// tabs; this only picks the figures out and compares them.

import { money, percent } from './finance'
import { gridRow } from './moneyTabs'

const findRow = (report, label) => {
  for (const s of report?.sections ?? []) {
    const row = s.rows.find((r) => r.label.toLowerCase().startsWith(label.toLowerCase()))
    if (row) return { row, section: s }
  }
  return null
}

/** The value in the column whose heading starts with one of `names` (or at `fallback` when there's no such heading). */
const colValue = (hit, names, fallback) => {
  if (!hit) return null
  const i = hit.section.columns.findIndex((c) => names.some((n) => c.toLowerCase().startsWith(n)))
  const at = i >= 0 ? i : fallback
  return at == null ? null : hit.row.values[at] || null
}

const THIS = ['this month', 'actual', 'amount']
const PRIOR = ['prior month', 'last month', 'previous month']

/**
 * The four figures on top of the Month view, each with last month's figure.
 * `better` is true when the change is good news (spending going down counts as good).
 * When the sheet has no prior-month column for net cash flow or the savings rate, they're worked out
 * from last month's income and spending.
 */
export function monthFigures(report) {
  const pick = (label) => {
    const hit = findRow(report, label)
    return { text: colValue(hit, THIS, 0), prior: colValue(hit, PRIOR, null) }
  }
  const inc = pick('Total income')
  const sp = pick('Total spending')
  const net = pick('Net cash flow')
  const rate = pick('Savings rate')
  const n = (t) => money(t)
  const incP = n(inc.prior)
  const spP = n(sp.prior)
  const netPrior = n(net.prior) ?? (incP != null && spP != null ? incP - spP : null)
  const ratePrior = percent(rate.prior) ?? (netPrior != null && incP ? Math.round((netPrior / incP) * 1000) / 10 : null)
  const out = [
    { key: 'income', label: 'Came in', text: inc.text, value: n(inc.text), prior: incP, good: 1 },
    { key: 'spending', label: 'Went out', text: sp.text, value: n(sp.text), prior: spP, good: -1 },
    { key: 'net', label: 'Kept', text: net.text, value: n(net.text), prior: netPrior, good: 1 },
    { key: 'rate', label: 'Savings rate', text: rate.text, value: percent(rate.text), prior: ratePrior, good: 1, points: true },
  ]
  return out
    .filter((f) => f.text)
    .map((f) => {
      const diff = f.value != null && f.prior != null ? Math.round((f.value - f.prior) * 100) / 100 : null
      return { ...f, diff, better: diff == null || diff === 0 ? null : diff * f.good > 0 }
    })
}

const IS_TOTAL = /^(total|all categories)/i

/** The section a table of budget lines lives in: Category / Actual / Budget columns. */
export function budgetSection(report) {
  return report?.sections.find((s) => s.columns.some((c) => /^actual/i.test(c)) && s.columns.some((c) => /^budget/i.test(c))) ?? null
}

/** The section with the income lines (the one holding "Total income"). */
export function incomeSection(report) {
  return report?.sections.find((s) => s.rows.some((r) => /^total income/i.test(r.label))) ?? null
}

/**
 * Each budget line as over, near, on or under budget. The Status column wins for "over" and "near";
 * otherwise actual is compared with budget. The "All categories" total row is returned on its own.
 */
export function budgetLines(section) {
  if (!section) return null
  const col = (name) => section.columns.findIndex((c) => c.toLowerCase().startsWith(name))
  const [a, b, st] = [col('actual'), col('budget'), col('status')]
  const read = (r) => {
    const actual = money(r.values[a])
    const budget = money(r.values[b])
    const status = st >= 0 ? r.values[st] || '' : ''
    const diff = actual != null && budget != null ? Math.round((actual - budget) * 100) / 100 : null
    let state = 'on'
    if (/over/i.test(status) || (diff != null && diff > 0 && !/paid in full|on track|under/i.test(status))) state = 'over'
    else if (/near|watch/i.test(status)) state = 'near'
    else if (diff != null && diff < 0) state = 'under'
    return { label: r.label, actual, budget, actualText: r.values[a] || '', budgetText: r.values[b] || '', status, diff, state }
  }
  const lines = section.rows.filter((r) => !IS_TOTAL.test(r.label)).map(read)
  const totalRow = section.rows.find((r) => IS_TOTAL.test(r.label))
  const counts = { over: 0, near: 0, on: 0, under: 0 }
  for (const l of lines) counts[l.state]++
  return { lines, total: totalRow ? read(totalRow) : null, counts }
}

/** The `n` budget lines you spent the most on, biggest first (Step 215, the phone's Month tab). */
export function topSpending(budget, n = 4) {
  return (budget?.lines ?? [])
    .filter((l) => l.actual > 0)
    .sort((a, b) => b.actual - a.actual)
    .slice(0, n)
}

/**
 * The Month view, all in one: the figures, the income table, the budget lines, the insight bullets and
 * every other section of the report (shown as tables underneath, so nothing is lost).
 */
const HIDDEN_SECTIONS = /net worth statement|debt summary/i

export function monthScoreboard(report) {
  if (!report) return null
  const income = incomeSection(report)
  const budget = budgetSection(report)
  const insights = report.sections.filter((s) => s.bullets.length > 0)
  const used = new Set([income, budget, ...insights.filter((s) => !s.rows.length)])
  return {
    figures: monthFigures(report),
    income,
    budget: budgetLines(budget),
    budgetTitle: budget?.title ?? null,
    bullets: insights.flatMap((s) => s.bullets),
    // Step 81: the Net Worth Statement and Debt Summary are left out (they're on Other Financials).
    others: report.sections.filter((s) => !used.has(s) && s.rows.length > 0 && !s.hidden && !HIDDEN_SECTIONS.test(s.title)),
  }
}

// ---------- The Year view ----------

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** Income and spending for each of the 12 months (null where the month has no figures yet). */
export function yearMonths(annual) {
  const grid = annual?.months
  if (!grid) return []
  const inc = gridRow(grid, 'Total income')
  const sp = gridRow(grid, 'Total spending')
  return MONTHS.map((m) => {
    const i = grid.columns.findIndex((c) => c.toLowerCase().startsWith(m.toLowerCase()))
    const income = i >= 0 && inc ? money(inc.values[i]) : null
    const spending = i >= 0 && sp ? money(sp.values[i]) : null
    const has = income != null && spending != null
    // Step 105: months the app copied from the spreadsheet (rather than worked out) are drawn paler.
    const row = { month: m, income, spending, kept: has ? Math.round((income - spending) * 100) / 100 : null }
    return annual.copied?.includes(m) ? { ...row, copied: true } : row
  })
}

/**
 * The four cards on top of the Year view: income so far (with last year), spending so far (months and a
 * month), what was kept (with the savings rate) and the best month.
 */
export function yearFigures(annual) {
  if (!annual) return null
  const months = yearMonths(annual)
  const done = months.filter((m) => m.kept != null)
  const cmp = (label, col) => {
    const r = gridRow(annual.compare, label)
    if (!r) return null
    const i = annual.compare.columns.findIndex((c) => c.toLowerCase().startsWith(col))
    return i >= 0 ? r.values[i] || null : null
  }
  const total = (label) => {
    const r = gridRow(annual.months, label)
    const i = annual.months?.columns.findIndex((c) => /^year total/i.test(c)) ?? -1
    return r && i >= 0 ? money(r.values[i]) : null
  }
  const sum = (k) => (done.length ? done.reduce((s, m) => s + m[k], 0) : null)
  const income = money(cmp('Total income', 'this year')) ?? total('Total income') ?? sum('income')
  const spending = money(cmp('Total spending', 'this year')) ?? total('Total spending') ?? sum('spending')
  const kept = money(cmp('Net cash flow', 'this year')) ?? (income != null && spending != null ? Math.round((income - spending) * 100) / 100 : null)
  const rateText = cmp('Savings rate', 'this year')
  const rate = percent(rateText) ?? (kept != null && income ? Math.round((kept / income) * 1000) / 10 : null)
  const best = done.length ? done.reduce((a, b) => (b.kept > a.kept ? b : a)) : null
  return {
    income,
    incomePrior: money(cmp('Total income', 'prior year')),
    spending,
    spendingPrior: money(cmp('Total spending', 'prior year')),
    kept,
    rate,
    monthsCounted: done.length,
    perMonth: spending != null && done.length ? Math.round((spending / done.length) * 100) / 100 : null,
    best,
  }
}

/**
 * Step 108 (design RY1): the phone Year view's extras. `inShort` is one or two plain sentences
 * comparing the year with last year; `top` is the three biggest costs ({ name, amount, change })
 * from the "Where it went" table, where `change` is the % against last year (or null).
 */
export function phoneYear(annual) {
  const f = yearFigures(annual)
  if (!f) return null
  const pctOf = (now, then) => (now != null && then ? Math.round(((now - then) / then) * 100) : null)
  const inc = pctOf(f.income, f.incomePrior)
  const sp = pctOf(f.spending, f.spendingPrior)
  const then = annual.toDate ? 'by this day last year' : 'last year'
  const word = (p, more, less) => (p === 0 ? 'the same as' : `${Math.abs(p)}% ${p > 0 ? more : less} than`)
  const parts = []
  if (inc != null && sp != null) {
    const keptMore = f.income - f.spending > f.incomePrior - f.spendingPrior
    parts.push(`You earned ${word(inc, 'more', 'less')} ${then} and spent ${word(sp, 'more', 'less')} ${then}, so you kept ${keptMore ? 'more' : 'less'}.`)
  }
  const over = yearMonths(annual).filter((m) => m.kept != null && m.kept < 0)
  if (over.length === 1) parts.push(`${LONG_MONTH[over[0].month] ?? over[0].month} was the only month you spent more than came in.`)
  else if (over.length > 1) parts.push(`You spent more than came in during ${over.length} months.`)
  else if (yearMonths(annual).some((m) => m.kept != null)) parts.push('Every month so far ended with money left over.')
  const cats = annual.categories
  let top = []
  if (cats?.rows?.length) {
    const col = (re) => cats.columns.findIndex((c) => re.test(c))
    const now = col(/this year/i)
    const prior = col(/prior year|last year/i)
    if (now >= 0)
      top = cats.rows
        .map((r) => ({ name: r.label, amount: money(r.values[now]), was: prior >= 0 ? money(r.values[prior]) : null }))
        .filter((r) => r.amount != null && r.amount > 0 && !/^total/i.test(r.name))
        .sort((a, b) => b.amount - a.amount)
        .slice(0, 3)
        .map(({ name, amount, was }) => ({ name, amount, change: pctOf(amount, was) }))
  }
  return { ...f, incomeChange: inc, spendingChange: sp, inShort: parts.join(' '), top }
}

const LONG_MONTH = { Jan: 'January', Feb: 'February', Mar: 'March', Apr: 'April', May: 'May', Jun: 'June', Jul: 'July', Aug: 'August', Sep: 'September', Oct: 'October', Nov: 'November', Dec: 'December' }
