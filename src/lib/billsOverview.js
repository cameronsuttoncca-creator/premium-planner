// Numbers for the redesigned Bills page (Step 56): the "Next up" tile, how bills are paid
// (autopay or by hand), the All bills table with its filters, and subscription price rises
// that are coming up. Built on the bill rules in bills.js.

import { addDays, daysBetween } from './dates'
import { addMonthsToKey, startOfMonth } from './planner'
import { describeRepeat } from './repeat'
import { billsBetween, isCancelled, monthlyEstimate, totalOf } from './bills'

const monthEndOf = (monthStart) => addDays(addMonthsToKey(monthStart, 1), -1)
const byDateThenName = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.bill.name.localeCompare(b.bill.name))

/** A bill that can still come due: not a paid one-time bill, and not a cancelled subscription. */
const isLive = (bill, today) => !bill.done && !isCancelled(bill, today)

/**
 * The "Next up" tile: the first bill to pay (overdue ones first, as they're earliest) and the
 * few after it, within the next `days` days. { first, after: [...] } or null if nothing is due.
 * Each item: { id, bill, date, amount, preview } (a preview is a later repeat; it can't be paid yet).
 */
export function nextUp(bills, today, { days = 30, more = 4 } = {}) {
  const items = billsBetween(bills, today, addDays(today, days), today)
  const first = items.find((i) => !i.preview)
  if (!first) return null
  return { first, after: items.filter((i) => i !== first).slice(0, more) }
}

/**
 * How bills are paid: { autopay, byHand, byHandDue } — how many live bills are on autopay and how
 * many you pay yourself, and what the by-hand ones still need this month (overdue ones included).
 */
export function howPaid(bills, today) {
  const live = bills.filter((b) => isLive(b, today) && b.dueDate)
  const monthStart = startOfMonth(today)
  const due = billsBetween(bills, monthStart, monthEndOf(monthStart), today).filter((i) => !i.bill.autopay)
  return {
    autopay: live.filter((b) => b.autopay).length,
    byHand: live.filter((b) => !b.autopay).length,
    byHandDue: totalOf(due),
  }
}

/**
 * The All bills table: one row per bill, for this month.
 * - Still due this month (or overdue): its due date, status 'overdue' | 'due-soon' (within 7 days) | 'scheduled'.
 * - Paid this month and nothing more due: status 'paid', with the payment (and whether it can be undone).
 * - Not due this month (say a yearly bill): status 'later', with its next due date.
 * Row: { id, bill, date, amount, status, payment, canUndo, schedule, monthly }. Sorted by date.
 * Totals: { paid, toPay, overdue, total, monthly } (monthly: what repeating bills come to a month).
 */
export function billLedger(bills, today) {
  const monthStart = startOfMonth(today)
  const monthEnd = monthEndOf(monthStart)
  const dueNow = billsBetween(bills, monthStart, monthEnd, today)
  const rows = []
  for (const bill of bills) {
    const payments = bill.payments.filter((p) => p.paidOn >= monthStart && p.paidOn <= monthEnd)
    const latest = bill.payments.at(-1)
    if (!isLive(bill, today) && payments.length === 0) continue
    const base = {
      id: bill.id,
      bill,
      schedule: bill.repeat ? describeRepeat(bill.repeat) : 'One time',
      monthly: monthlyEstimate(bill),
      payment: null,
      canUndo: false,
    }
    const next = dueNow.find((i) => i.bill === bill)
    if (next) {
      const status = next.date < today ? 'overdue' : daysBetween(today, next.date) <= 7 ? 'due-soon' : 'scheduled'
      rows.push({ ...base, date: next.date, amount: next.amount, status, preview: next.preview })
    } else if (payments.length) {
      const p = payments.at(-1)
      rows.push({ ...base, date: p.paidOn, amount: p.amount, status: 'paid', payment: p, canUndo: p === latest })
    } else if (bill.dueDate) {
      rows.push({ ...base, date: bill.dueDate, amount: bill.amount, status: 'later' })
    }
  }
  rows.sort(byDateThenName)
  const paid = totalOf(bills.flatMap((b) => b.payments.filter((p) => p.paidOn >= monthStart && p.paidOn <= monthEnd)))
  const toPay = totalOf(dueNow)
  const overdue = totalOf(dueNow.filter((i) => i.date < today))
  const monthly = totalOf(rows.filter((r) => isLive(r.bill, today)).map((r) => ({ amount: r.monthly })))
  return { rows, paid, toPay, overdue, total: Math.round((paid + toPay) * 100) / 100, monthly }
}

export const LEDGER_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'to-pay', label: 'To pay' },
  { id: 'autopay', label: 'Autopay' },
  { id: 'subscriptions', label: 'Subscriptions' },
  { id: 'paid', label: 'Paid' },
]

const FILTER_TEST = {
  all: () => true,
  'to-pay': (r) => r.status === 'overdue' || r.status === 'due-soon' || r.status === 'scheduled',
  autopay: (r) => r.bill.autopay,
  subscriptions: (r) => Boolean(r.bill.subscription),
  paid: (r) => r.status === 'paid',
}

/** Rows that pass a filter chip and contain the search words (in any order, any case). */
export function filterLedger(rows, filter = 'all', search = '') {
  const words = search.toLowerCase().split(/\s+/).filter(Boolean)
  const test = FILTER_TEST[filter] ?? FILTER_TEST.all
  return rows.filter((r) => test(r) && words.every((w) => r.bill.name.toLowerCase().includes(w)))
}

/** How many rows each filter chip would show: { all: 12, 'to-pay': 10, ... }. */
export const filterCounts = (rows) => Object.fromEntries(LEDGER_FILTERS.map((f) => [f.id, filterLedger(rows, f.id).length]))

/**
 * Subscription prices that are going up (a planned price that's higher), soonest first:
 * [{ bill, change, date }]. `subs` is subscriptionSummary().
 */
export function priceRises(subs) {
  return subs.active
    .filter((s) => s.lastChange?.planned && s.lastChange.change > 0)
    .map((s) => ({ bill: s.bill, change: s.lastChange.change, date: s.lastChange.date }))
    .sort((a, b) => (a.date < b.date ? -1 : 1))
}
