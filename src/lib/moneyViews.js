// Meridian money pages: small read-only calculations for what the Overview, Budget and the
// add-a-transaction form show. Plain data in, plain data out; nothing here changes anything.

import { budgetMonth, monthOf } from './budget'
import { addDays } from './dates'
import { comingUp } from './wealthOverview'

const cents = (n) => Math.round((n ?? 0) * 100)
const lower = (s) => (s ?? '').toLowerCase()

/**
 * What saving a piece of spending does to its category's budget this month:
 * { name, before, after, planned, left } (left is negative when over plan; planned is 0 with no plan),
 * or null when there is nothing to say (no category, no amount, or a category the budget has no row for).
 * `tx` is the transaction being changed, if any: its own amount is taken off "before" first.
 */
export function budgetEffect(budget, { category, amount, date, tx = null }) {
  if (!category || !(amount > 0) || !date) return null
  const m = budgetMonth(budget, monthOf(date))
  const row = [...m.groups.flatMap((g) => g.rows), ...m.unbudgeted].find((r) => lower(r.name) === lower(category))
  if (!row && !budget.categories.some((c) => lower(c.name) === lower(category))) return null
  let before = cents(row?.spent)
  // Changing one that already counts here: take it off first.
  if (tx && (tx.type === 'expense' || tx.type === 'bill') && lower(tx.category) === lower(category) && monthOf(tx.date) === monthOf(date)) before += cents(tx.amount)
  const after = before + cents(amount)
  const planned = cents(row?.planned)
  return { name: row?.name ?? category, before: before / 100, after: after / 100, planned: planned / 100, left: (planned - after) / 100 }
}

const TROUBLE = { over: 0, unbudgeted: 1, near: 2, ok: 3, untouched: 4 }

/** Everyday categories with the most pressing first: over plan, spending with no plan, near the limit, then the rest by share used. */
export function byTrouble(envs) {
  const used = (e) => (e.planned > 0 ? e.spent / e.planned : 0)
  return [...envs].sort((a, b) => (TROUBLE[a.status] ?? 3) - (TROUBLE[b.status] ?? 3) || used(b) - used(a) || a.name.localeCompare(b.name))
}

/**
 * The next `days` days, one entry per day, with the bills due and the payday arriving on each:
 * { days: [{ date, items: [{ id, name, amount, kind }] }], out, in }. Late bills are not here.
 */
export function nextDays({ bills = [], paychecks = null, today }, days = 14) {
  const items = comingUp({ bills, paychecks, today }, days - 1, Infinity)
  const list = []
  for (let i = 0; i < days; i++) {
    const date = addDays(today, i)
    list.push({ date, items: items.filter((x) => x.date === date) })
  }
  const total = (pick) => items.filter(pick).reduce((c, x) => c + Math.abs(cents(x.amount)), 0) / 100
  return { days: list, out: total((x) => x.amount < 0), in: total((x) => x.amount > 0) }
}
