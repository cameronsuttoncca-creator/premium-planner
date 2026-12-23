// Small read-only calculations for how the Budget and Transactions pages show things.
// Plain data in, plain data out; nothing here changes anything.

import { budgetMonth, monthOf } from './budget'

const cents = (n) => Math.round((n ?? 0) * 100)
const lower = (s) => (s ?? '').toLowerCase()

/**
 * What adding a piece of spending does to its category's budget that month:
 * { name, before, after, planned, left } (left is negative when over plan; planned is 0 with no plan),
 * or null when there is nothing to say (no category, no amount, or a category the budget has no row for).
 */
export function budgetEffect(budget, { category, amount, date }) {
  if (!category || !(amount > 0) || !date) return null
  const m = budgetMonth(budget, monthOf(date))
  const row = [...m.groups.flatMap((g) => g.rows), ...m.unbudgeted].find((r) => lower(r.name) === lower(category))
  if (!row) return null
  const before = cents(row.spent)
  const after = before + cents(amount)
  const planned = cents(row.planned)
  return { name: row.name, before: before / 100, after: after / 100, planned: planned / 100, left: (planned - after) / 100 }
}

const TROUBLE = { over: 0, unbudgeted: 1, near: 2, ok: 3, untouched: 4 }

/**
 * Everyday categories with the most pressing first, in two parts: `attention` (over plan, spending
 * with no plan, near the limit) and `rest` (by share used, untouched last).
 */
export function byAttention(envs) {
  const used = (e) => (e.planned > 0 ? e.spent / e.planned : 0)
  const sorted = [...envs].sort((a, b) => (TROUBLE[a.status] ?? 3) - (TROUBLE[b.status] ?? 3) || used(b) - used(a) || a.name.localeCompare(b.name))
  const pressing = (e) => (TROUBLE[e.status] ?? 3) < 3
  return { attention: sorted.filter(pressing), rest: sorted.filter((e) => !pressing(e)) }
}
