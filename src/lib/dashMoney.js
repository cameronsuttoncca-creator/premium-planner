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
export function goalProgress(goals, count = 4) {
  return (goals?.items ?? []).slice(0, count).map((g) => {
    const target = g.target ?? 0
    const saved = g.current ?? 0
    const percent = target > 0 ? Math.max(0, Math.min(100, Math.round((saved / target) * 100))) : 0
    return { name: g.name, saved, target, percent, done: target > 0 && saved >= target }
  })
}

// ---------- Step 50: the Statement ----------

/**
 * Net worth from the last month-end to today: { since, opening, income, spending, other, closing },
 * or null without a net worth. income and spending are this month's transactions; `other` is
 * whatever else changed (interest, balance updates, anything not in your transactions).
 */
export function netWorthStatement(netWorth, summary) {
  const change = netWorthChange(netWorth)
  if (!change) return null
  const closing = netWorth.netWorth
  const income = summary.income ?? 0
  const spending = summary.spent ?? 0
  return {
    since: change.since,
    opening: (cents(closing) - cents(change.change)) / 100,
    income,
    spending,
    other: (cents(change.change) - cents(income) + cents(spending)) / 100,
    closing,
  }
}
