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
