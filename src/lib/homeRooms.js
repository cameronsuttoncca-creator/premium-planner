// Step 154 (design D186): the computer Home is a set of "rooms" (Wealth, Planner, Life, Savings,
// Learning) with live figures and links to the pages inside each, then a "Next 7 days" strip.
// These are the figures behind the Wealth and Savings rooms and the strip; the Planner, Life and
// Learning rooms reuse the helpers the old Home already had (lifeDash.js, learning.js).

import { addDays } from './dates'
import { budgetMonth } from './budget'
import { billsBetween } from './bills'
import { netWorthChange, goalProgress } from './dashMoney'
import { nextPayday } from './paychecks'
import { datesByDay } from './importantDates'
import { isOpen } from './tasks'
import { nextTrip } from './travel'

/**
 * The Wealth room: net worth with its change and a small line of the last 12 month-ends,
 * this month's money in, out and kept, the next few bills and the next payday.
 * Every part is null when there's nothing to show it from.
 */
export function wealthRoom({ budget, bills = [], paychecks = null }, today, { billCount = 3 } = {}) {
  const nw = budget?.netWorth ?? null
  const netWorth = nw?.netWorth ?? null
  const history = (nw?.history ?? []).filter((h) => h.netWorth != null).map((h) => h.netWorth)
  const spark = netWorth == null ? [] : [...history.slice(-11), netWorth]
  const m = budget ? budgetMonth(budget, today.slice(0, 7)) : null
  const month = m?.hasData ? { income: m.income, spent: m.spent, kept: m.net } : null
  const upcoming = billsBetween(bills, today, addDays(today, 30), today, { includeOverdue: true })
    .slice(0, billCount)
    .map((b) => ({ id: b.id, name: b.bill.name, date: b.date, amount: b.amount ?? null, overdue: b.date < today }))
  return {
    netWorth,
    change: netWorth == null ? null : netWorthChange(nw),
    spark: spark.length >= 2 ? spark : [],
    month,
    bills: upcoming,
    payday: nextPayday(paychecks, today),
  }
}

/** The Savings room: the first few savings goals with how far along each is, and how many there are. */
export function savingsRoom(budget, count = 3) {
  const all = budget?.goals?.items ?? []
  return { total: all.length, goals: goalProgress(budget?.goals, count) }
}

/**
 * "The next 7 days": today and the six days after, each with what's on it: open tasks due that
 * day, bills (autopay too), paydays, important dates and the start of a trip.
 * [{ key, items: [{ kind, id, title, amount?, task? }] }], items in that order within a day.
 */
export function nextSevenDays({ tasks = [], bills = [], dates = [], paychecks = null, travel = null }, today) {
  const end = addDays(today, 6)
  const days = Array.from({ length: 7 }, (_, i) => ({ key: addDays(today, i), items: [] }))
  const at = (key) => days.find((d) => d.key === key)
  for (const t of tasks) {
    if (!isOpen(t) || t.status === 'waiting' || !t.dueDate || t.dueDate < today || t.dueDate > end) continue
    at(t.dueDate).items.push({ kind: 'task', id: t.id, title: t.title, task: t, time: t.time ?? null })
  }
  for (const b of billsBetween(bills, today, end, today, { includeOverdue: false })) {
    at(b.date)?.items.push({ kind: 'bill', id: b.id, title: b.bill.name, amount: b.amount ?? null })
  }
  for (const [key, month] of Object.entries(paychecks?.months ?? {})) {
    if (key < today.slice(0, 7) || key > end.slice(0, 7)) continue
    for (const c of month.checks ?? []) {
      if (c.date && c.date >= today && c.date <= end && !(c.actual > 0)) at(c.date).items.push({ kind: 'payday', id: `pay-${c.id ?? c.date}`, title: c.name || 'Payday', amount: c.projected ?? null })
    }
  }
  const seen = new Set()
  for (const [key, list] of Object.entries(datesByDay(dates, today, end)).sort(([a], [b]) => (a < b ? -1 : 1))) {
    for (const d of list) {
      if (seen.has(d.id)) continue // a date that lasts several days shows on its first day here
      seen.add(d.id)
      at(key)?.items.push({ kind: 'date', id: `${d.id}@${key}`, title: d.title })
    }
  }
  const trip = travel ? nextTrip(travel.trips, today) : null
  if (trip?.startDate && trip.startDate >= today && trip.startDate <= end) at(trip.startDate).items.push({ kind: 'trip', id: trip.id, title: trip.name })
  const order = { date: 0, trip: 1, payday: 2, bill: 3, task: 4 }
  for (const d of days) d.items.sort((a, b) => order[a.kind] - order[b.kind] || (a.time ?? '99').localeCompare(b.time ?? '99'))
  return days
}
