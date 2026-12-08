import { formatMoney } from './money'
// Numbers for the computer's Dashboard money cards, worked out from your transactions and budget plan.

import { addMonths, budgetMonth } from './budget'

const cents = (n) => Math.round(n * 100)

/** The biggest spending categories in a month (largest first), with the rest added up as "Other". */
export function topSpending(summary, count = 4) {
  const rows = [...summary.groups.flatMap((g) => g.rows), ...summary.unbudgeted]
    .filter((r) => r.spent > 0)
    .sort((a, b) => b.spent - a.spent)
  const top = rows.slice(0, count).map((r) => ({ name: r.name, spent: r.spent }))
  const rest = rows.slice(count)
  if (rest.length) top.push({ name: 'Other', spent: rest.reduce((c, r) => c + cents(r.spent), 0) / 100, other: true })
  return top
}

/** Income and spending for the last `count` months up to `month` (months with no transactions left out). */
export function recentMonths(budget, month, count = 6) {
  const list = []
  for (let i = count - 1; i >= 0; i--) {
    const key = addMonths(month, -i)
    const m = budgetMonth(budget, key)
    if (!m.hasData) continue
    const [y, mo] = key.split('-').map(Number)
    list.push({ key, month: new Date(y, mo - 1, 1).toLocaleDateString(undefined, { month: 'short' }), income: m.income, spending: m.spent })
  }
  return list
}

// ---------- Step 49: the Dashboard's headline cards, goals and adviser's note ----------

/**
 * How net worth changed since the last month-end in the history: { change, since } or null.
 * Month-ends with the same net worth as now (this month's own row) are skipped.
 */
export function netWorthChange(netWorth) {
  if (netWorth?.netWorth == null) return null
  const history = netWorth.history ?? []
  let i = history.length - 1
  while (i > 0 && cents(history[i].netWorth) === cents(netWorth.netWorth)) i--
  const last = history[i]
  if (!last) return null
  return { change: (cents(netWorth.netWorth) - cents(last.netWorth)) / 100, since: last.month }
}

/** The percentage change from `before` to `now` (rounded), or null when there's nothing to compare with. */
export function percentChange(now, before) {
  if (!before || before <= 0 || now == null) return null
  return Math.round(((now - before) / before) * 100)
}

/** One line from the spreadsheet's Financial insights, a different one each day (the same all day). */
export function adviceForDay(insights, dayKey) {
  const lines = insights?.bullets ?? []
  if (!lines.length) return null
  const [y, m, d] = dayKey.split('-').map(Number)
  const day = Math.floor(Date.UTC(y, m - 1, d) / 86_400_000)
  return lines[day % lines.length]
}

/** Savings goals with how far along each one is (0 to 100). */
const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** A goal's target date as "Jun 2027" ("06/01/2027" or "2027-06-01" in the sheet); other text is kept as it is. */
export function goalDateLabel(text) {
  const s = String(text ?? '').trim()
  if (!s) return null
  let m = s.match(/^(\d{1,2})\/\d{1,2}\/(\d{4})$/)
  if (m && +m[1] >= 1 && +m[1] <= 12) return `${SHORT_MONTHS[+m[1] - 1]} ${m[2]}`
  m = s.match(/^(\d{4})-(\d{1,2})(?:-\d{1,2})?$/)
  if (m && +m[2] >= 1 && +m[2] <= 12) return `${SHORT_MONTHS[+m[2] - 1]} ${m[1]}`
  return s
}

export function goalProgress(goals, count = 4) {
  return (goals?.items ?? []).slice(0, count).map((g) => {
    const target = g.target ?? 0
    const saved = g.current ?? 0
    const percent = target > 0 ? Math.max(0, Math.min(100, Math.round((saved / target) * 100))) : 0
    return { name: g.name, saved, target, percent, done: target > 0 && saved >= target, targetDate: goalDateLabel(g.targetDate), status: g.status ?? null }
  })
}

// ---------- Step 50/51: the Statement ----------

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']

/** "Nov 2026", "November 2026", "2026-11" or "11/2026" → "2026-11"; null if it isn't a month. */
export function parseMonthLabel(label) {
  const s = String(label ?? '').trim()
  const pad = (n) => String(n).padStart(2, '0')
  let m = s.match(/^([A-Za-z]{3,9})\.?\s+(\d{4})$/)
  if (m) {
    const i = MONTHS.indexOf(m[1].slice(0, 3).toLowerCase())
    return i < 0 ? null : `${m[2]}-${pad(i + 1)}`
  }
  let year, month
  if ((m = s.match(/^(\d{4})-(\d{1,2})$/))) [, year, month] = m
  else if ((m = s.match(/^(\d{1,2})\/(\d{4})$/))) [, month, year] = m
  else return null
  const n = Number(month)
  return n >= 1 && n <= 12 ? `${year}-${pad(n)}` : null
}

/**
 * The Statement for a month ("YYYY-MM"): { openingMonth, since, opening, income, spending, other, closing, current }
 * or null. This month: from the last month-end in the Net Worth Tracker (that differs from today) to today's
 * net worth. An earlier month: from the month-end before it to its own month-end (both must be in the tracker).
 * income and spending are that month's transactions; `other` is whatever else changed.
 */
export function netWorthStatement(netWorth, summary, month = null, thisMonth = month) {
  if (netWorth?.netWorth == null) return null
  const income = summary.income ?? 0
  const spending = summary.spent ?? 0
  let opening, closing, since
  if (!month || month === thisMonth) {
    const change = netWorthChange(netWorth)
    if (!change) return null
    closing = netWorth.netWorth
    opening = (cents(closing) - cents(change.change)) / 100
    since = change.since
  } else {
    const byMonth = new Map((netWorth.history ?? []).map((h) => [parseMonthLabel(h.month), h]))
    const [y, m] = month.split('-').map(Number)
    const before = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`
    const a = byMonth.get(before)
    const b = byMonth.get(month)
    if (!a || !b) return null
    opening = a.netWorth
    closing = b.netWorth
    since = a.month
  }
  return {
    since,
    openingMonth: parseMonthLabel(since),
    opening,
    income,
    spending,
    other: (cents(closing) - cents(opening) - cents(income) + cents(spending)) / 100,
    closing,
    current: !month || month === thisMonth,
  }
}

/** Money with a true minus sign: −$7,382.94 (or whole dollars: −$7,383). */
export const money = (n, whole = false) => formatMoney(n, { whole }).replace('-', '−')

/** "2026-12" → "December" (or "Dec" with month 'short'). */
export const monthName = (key, month = 'long') => {
  const [y, m] = key.split('-').map(Number)
  return new Date(y, m - 1, 1).toLocaleDateString('en-US', { month })
}
