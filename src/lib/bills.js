// Rules for bills. Bills are their own list, separate from tasks (Step 18).
//
// A bill: { id, name, amount, dueDate, repeat, autopay, notes, done, payments, createdAt, updatedAt }
// - amount: US dollars, or null if not known yet
// - dueDate: the next day it's due ("YYYY-MM-DD"), or null
// - repeat: { unit, interval, anchorDay? } or null (a one-time bill)
// - done: a one-time bill that has been paid
// - payments: [{ id, paidOn, dueDate, amount, partial?, account? }], oldest first. A part payment
//   (Batch 1, item 15) leaves the bill due with the rest still to pay.
// - subscription: null, or (for a subscription, Step 40)
//     { category, account, started, endedOn, prices: [{ id, date, amount, note, from }] }
//   - started: free text, like "Oct 2024 or earlier"; endedOn: the day it was cancelled, or null
//   - prices: price points that aren't payments: imported ones, and a change you made to the
//     amount (`from` is the old price). The price history adds your payments to these.
//
// Pressing "Paid" records a payment. A repeating bill then moves to its next due
// date; a one-time bill is done. "Undo" removes the latest payment and puts it back.

import { BILLS_CATEGORY_ID } from './categories'
import { addDays, daysBetween, isValidDateKey, todayKey } from './dates'
import { addMonthsToKey, startOfMonth } from './planner'
import { describeRepeat, normalizeRepeat, stepDate, withAnchor } from './repeat'
import { isOpen, makeId } from './tasks'
import { formatMoney, normalizeAmount } from './money'

const MAX_NAME = 200
const MAX_NOTES = 2000
const MAX_LABEL = 100
const MAX_PRICES = 500

/** Add up amounts in cents (avoids 0.1 + 0.2 rounding errors). */
const sum = (list) => list.reduce((cents, a) => cents + Math.round((a ?? 0) * 100), 0) / 100

// ---------- Making, changing and cleaning bills ----------

const label = (v) => (typeof v === 'string' ? v.trim().slice(0, MAX_LABEL) : '')

function normalizePrice(raw) {
  if (!raw || typeof raw !== 'object' || !isValidDateKey(raw.date)) return null
  const amount = normalizeAmount(raw.amount)
  if (amount == null) return null
  const from = normalizeAmount(raw.from)
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : makeId(),
    date: raw.date,
    amount,
    note: typeof raw.note === 'string' ? raw.note.trim().slice(0, 300) : '',
    ...(from != null ? { from } : {}),
  }
}

const byDate = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)

/** Check and clean a bill's subscription details; null if it isn't a subscription. */
export function normalizeSubscription(raw) {
  if (!raw || typeof raw !== 'object') return null
  return {
    category: label(raw.category),
    account: label(raw.account),
    started: label(raw.started),
    endedOn: isValidDateKey(raw.endedOn) ? raw.endedOn : null,
    prices: (Array.isArray(raw.prices) ? raw.prices : []).map(normalizePrice).filter(Boolean).sort(byDate).slice(-MAX_PRICES),
  }
}

/** Step 52: the Budget category a bill is paid from (a category id), or null. */
const cleanCategoryId = (id) => (typeof id === 'string' && id.trim() ? id.trim().slice(0, 80) : null)

function billFields(fields) {
  const dueDate = isValidDateKey(fields.dueDate) ? fields.dueDate : null
  const repeat = normalizeRepeat(fields.repeat)
  return {
    name: String(fields.name ?? '').trim().slice(0, MAX_NAME),
    amount: normalizeAmount(fields.amount),
    // A repeating bill needs a date to repeat from.
    dueDate: repeat && !dueDate ? todayKey() : dueDate,
    repeat: repeat ? withAnchor(repeat, dueDate ?? todayKey()) : null,
    autopay: fields.autopay === true,
    notes: String(fields.notes ?? '').slice(0, MAX_NOTES),
    subscription: normalizeSubscription(fields.subscription),
    budgetCategory: cleanCategoryId(fields.budgetCategory),
  }
}

export function createBill(fields, now = new Date()) {
  const stamp = now.toISOString()
  return { id: makeId(), ...billFields(fields), done: false, payments: [], createdAt: stamp, updatedAt: stamp }
}

/**
 * Change a bill. For a subscription, a new amount is noted in its price history
 * (old and new price, dated today) unless `recordPrice` is false (an import brings its own).
 * The form doesn't send the price list, so the saved one is kept.
 */
export function updateBill(bill, fields, now = new Date(), { recordPrice = true } = {}) {
  const merged = { ...bill, ...fields }
  if (fields.subscription && bill.subscription && !fields.subscription.prices) {
    merged.subscription = { ...fields.subscription, prices: bill.subscription.prices }
  }
  const next = billFields(merged)
  // Only a changed date or schedule resets the repeat's day of the month.
  if (!('repeat' in fields) && !('dueDate' in fields)) next.repeat = bill.repeat
  if (recordPrice && next.subscription && bill.amount != null && next.amount != null && next.amount !== bill.amount) {
    next.subscription.prices = [
      ...next.subscription.prices,
      { id: makeId(), date: todayKey(now), amount: next.amount, note: 'Price changed', from: bill.amount },
    ]
  }
  return { ...bill, ...next, updatedAt: now.toISOString() }
}

function normalizePayment(raw) {
  if (!raw || typeof raw !== 'object' || !isValidDateKey(raw.paidOn)) return null
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : makeId(),
    paidOn: raw.paidOn,
    dueDate: isValidDateKey(raw.dueDate) ? raw.dueDate : null,
    amount: normalizeAmount(raw.amount),
    ...(raw.partial === true ? { partial: true } : {}),
    ...(typeof raw.account === 'string' && raw.account.trim() ? { account: raw.account.trim().slice(0, 60) } : {}),
  }
}

/** Check and clean a saved bill; null if it can't be used. */
export function normalizeBill(raw) {
  if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string' || !raw.id) return null
  const name = String(raw.name ?? '').trim()
  if (!name) return null
  const repeat = normalizeRepeat(raw.repeat)
  const dueDate = isValidDateKey(raw.dueDate) ? raw.dueDate : null
  const stamp = typeof raw.createdAt === 'string' ? raw.createdAt : new Date().toISOString()
  return {
    id: raw.id,
    name: name.slice(0, MAX_NAME),
    amount: normalizeAmount(raw.amount),
    dueDate,
    repeat: repeat && dueDate ? repeat : null,
    autopay: raw.autopay === true,
    notes: typeof raw.notes === 'string' ? raw.notes.slice(0, MAX_NOTES) : '',
    done: raw.done === true,
    payments: (Array.isArray(raw.payments) ? raw.payments : []).map(normalizePayment).filter(Boolean),
    subscription: normalizeSubscription(raw.subscription),
    budgetCategory: cleanCategoryId(raw.budgetCategory),
    createdAt: stamp,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : stamp,
  }
}

// ---------- Paying ----------

/** Record a payment for the bill's current due date (today, at its current amount). */
/** What's still to pay on a bill's current due date (its amount less any part payments), or null. */
export function amountDue(bill) {
  if (bill.amount == null) return null
  const paid = bill.payments.filter((p) => p.partial && p.dueDate === bill.dueDate).reduce((n, p) => n + (p.amount ?? 0), 0)
  return Math.max(0, Math.round((bill.amount - paid) * 100) / 100)
}

/** The account the bill was last paid from ('' if none). */
export const lastPayAccount = (bill) => [...bill.payments].reverse().find((p) => p.account)?.account ?? ''

/**
 * Record a payment. `amount`, `date` (paid on) and `account` are optional; less than what's
 * due is a part payment: it's recorded but the bill stays due for the rest.
 */
export function payBill(bill, today, now = new Date(), { amount, date, account } = {}) {
  if (bill.done) return bill
  const due = amountDue(bill)
  const paidAmt = amount != null && Number.isFinite(Number(amount)) && Number(amount) > 0 ? Math.round(Number(amount) * 100) / 100 : due
  const paidOn = isValidDateKey(date) ? date : today
  const acct = typeof account === 'string' && account.trim() ? { account: account.trim().slice(0, 60) } : {}
  if (due != null && paidAmt != null && paidAmt < due - 0.004) {
    const part = { id: makeId(), paidOn, dueDate: bill.dueDate, amount: paidAmt, partial: true, ...acct }
    return { ...bill, payments: [...bill.payments, part], updatedAt: now.toISOString() }
  }
  const payment = { id: makeId(), paidOn, dueDate: bill.dueDate, amount: paidAmt ?? bill.amount, ...acct }
  const next = bill.repeat && bill.dueDate ? stepDate(bill.dueDate, bill.repeat) : bill.dueDate
  return {
    ...bill,
    payments: [...bill.payments, payment],
    dueDate: next,
    done: !(bill.repeat && bill.dueDate),
    updatedAt: now.toISOString(),
  }
}

/** Take back the latest payment: the bill is due again on the date that payment covered. */
export function undoLastPayment(bill, now = new Date()) {
  const last = bill.payments.at(-1)
  if (!last) return bill
  return {
    ...bill,
    payments: bill.payments.slice(0, -1),
    dueDate: last.dueDate ?? bill.dueDate,
    done: false,
    updatedAt: now.toISOString(),
  }
}

// ---------- What's due, totals and history ----------

const PER_YEAR = { day: 365.25, week: 52, month: 12, year: 1 }

/** Roughly how much a repeating bill costs per year (e.g. every 6 months $18 = $36). */
export function yearlyEstimate(bill) {
  if (!bill.repeat || bill.amount == null) return null
  return Math.round((bill.amount * PER_YEAR[bill.repeat.unit] * 100) / bill.repeat.interval) / 100
}

/** Roughly how much a repeating bill costs per month (e.g. weekly $20 ≈ $86.67). */
export function monthlyEstimate(bill) {
  if (!bill.repeat || bill.amount == null) return null
  const { unit, interval } = bill.repeat
  const perMonth = { day: 365.25 / 12, week: 52 / 12, month: 1, year: 1 / 12 }[unit] / interval
  return Math.round(bill.amount * perMonth * 100) / 100
}

/**
 * Bills due between two days: each unpaid bill's due date (overdue ones too, if
 * `includeOverdue`) and the later dates of repeating bills ("previews"). Sorted by date.
 * [{ id, bill, date, preview, amount }]
 */
export function billsBetween(bills, from, to, today, { includeOverdue = true } = {}) {
  const items = []
  for (const b of bills) {
    if (b.done || !b.dueDate) continue
    // A cancelled subscription has nothing due from the day it ended.
    const ended = b.subscription?.endedOn
    if (ended && b.dueDate >= ended) continue
    if (b.dueDate <= to && (b.dueDate >= from || (includeOverdue && b.dueDate < today))) {
      items.push({ id: b.id, bill: b, date: b.dueDate, preview: false, amount: amountDue(b) })
    }
    if (!b.repeat) continue
    let next = stepDate(b.dueDate, b.repeat)
    let guard = 0
    while (next <= to && guard++ < 1000) {
      if (ended && next >= ended) break
      // Step 206: more than one cycle late: the ones in between are owed too. (Autopay has most likely paid them.)
      if (next >= from || (includeOverdue && next < today && !b.autopay)) items.push({ id: `${b.id}@${next}`, bill: b, date: next, preview: true, amount: b.amount })
      next = stepDate(next, b.repeat)
    }
  }
  return items.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.bill.name.localeCompare(b.bill.name)))
}

/** Bills for the Dashboard card: due in the next `days` days, overdue included. */
export const billsComingUp = (bills, today, days = 14) => billsBetween(bills, today, addDays(today, days), today)

const monthEndOf = (monthStart) => addDays(addMonthsToKey(monthStart, 1), -1)

/**
 * This month at a glance: { paid, toPay, total, unknown, monthStart, monthEnd }
 * - paid: payments made this month
 * - toPay: bills still due this month (overdue ones included, and later repeats)
 * - unknown: how many of those have no amount yet
 */
export function monthSummary(bills, today) {
  const monthStart = startOfMonth(today)
  const monthEnd = monthEndOf(monthStart)
  const paidList = bills.flatMap((b) => b.payments.filter((p) => p.paidOn >= monthStart && p.paidOn <= monthEnd))
  const due = billsBetween(bills, monthStart, monthEnd, today)
  const paid = sum(paidList.map((p) => p.amount))
  const toPay = sum(due.map((b) => b.amount))
  const unknown = [...paidList.map((p) => p.amount), ...due.map((b) => b.amount)].filter((a) => a == null).length
  return { paid, toPay, total: sum([paid, toPay]), unknown, monthStart, monthEnd }
}

/**
 * The computer Dashboard's "Bills this month" table (Step 50):
 * { rows, stillToPay, paid, unknown }. rows: bills still due this month (overdue ones from
 * earlier included), then the payments made this month. Each row:
 * { id, bill, date, amount, status } with status 'overdue' | 'due-soon' (within 7 days) |
 * 'scheduled' (later this month) | 'paid'.
 */
export function billsThisMonth(bills, today) {
  const monthStart = startOfMonth(today)
  const monthEnd = monthEndOf(monthStart)
  const statusOf = (item) => {
    if (item.date < today) return 'overdue'
    return daysBetween(today, item.date) <= 7 ? 'due-soon' : 'scheduled'
  }
  const due = billsBetween(bills, monthStart, monthEnd, today).map((item) => ({
    id: item.id,
    bill: item.bill,
    date: item.date,
    amount: item.amount,
    status: statusOf(item),
  }))
  const paid = bills
    .flatMap((b) => b.payments.filter((p) => p.paidOn >= monthStart && p.paidOn <= monthEnd).map((p) => ({ id: p.id, bill: b, date: p.paidOn, amount: p.amount, status: 'paid' })))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.bill.name.localeCompare(b.bill.name)))
  return {
    rows: [...due, ...paid],
    stillToPay: sum(due.map((r) => r.amount)),
    paid: sum(paid.map((r) => r.amount)),
    unknown: due.filter((r) => r.amount == null).length,
  }
}

/**
 * What your bills add up to in each of the next `count` months, this month first:
 * [{ month: 'YYYY-MM-01', total, unknown }]. This month counts what's paid plus what's still due;
 * later months count every due date (repeats included).
 */
export function nextMonths(bills, today, count = 6) {
  const list = []
  let start = startOfMonth(today)
  for (let i = 0; i < count; i++) {
    if (i === 0) {
      const m = monthSummary(bills, today)
      list.push({ month: start, total: m.total, unknown: m.unknown })
    } else {
      const due = billsBetween(bills, start, monthEndOf(start), today, { includeOverdue: false })
      list.push({ month: start, total: totalOf(due), unknown: due.filter((b) => b.amount == null).length })
    }
    start = addMonthsToKey(start, 1)
  }
  return list
}

/** How soon a bill is due: { label: 'Overdue' | 'Today' | 'Tomorrow' | 'In 5 days', tone: 'overdue' | 'soon' | 'week' | 'later' }. */
export function dueIn(date, today) {
  const days = daysBetween(today, date)
  if (days < 0) return { label: days === -1 ? 'Overdue 1 day' : `Overdue ${-days} days`, tone: 'overdue' }
  if (days === 0) return { label: 'Today', tone: 'soon' }
  if (days === 1) return { label: 'Tomorrow', tone: 'soon' }
  return { label: `In ${days} days`, tone: days <= 7 ? 'week' : 'later' }
}

/** Repeating bills, biggest monthly cost first. Subscriptions have their own list. */
export function recurringBills(bills) {
  const rows = bills
    .filter((b) => !b.done && b.repeat && !b.subscription)
    .map((b) => ({ bill: b, schedule: describeRepeat(b.repeat), monthly: monthlyEstimate(b) }))
    .sort((a, b) => (b.monthly ?? -1) - (a.monthly ?? -1) || a.bill.name.localeCompare(b.bill.name))
  return { rows, monthlyTotal: sum(rows.map((r) => r.monthly)) }
}

/**
 * Payments in the last `months` months (this one included), newest month first.
 * [{ month, items: [{ bill, payment, canUndo }], total }] — only a bill's latest payment can be undone.
 */
export function paidHistory(bills, today, months = 3) {
  const groups = []
  let start = startOfMonth(today)
  for (let i = 0; i < months; i++) {
    const end = monthEndOf(start)
    const items = bills
      .flatMap((b) => b.payments.map((p, idx) => ({ bill: b, payment: p, canUndo: idx === b.payments.length - 1 })))
      .filter(({ payment }) => payment.paidOn >= start && payment.paidOn <= end)
      .sort((a, b) => (a.payment.paidOn < b.payment.paidOn ? 1 : a.payment.paidOn > b.payment.paidOn ? -1 : a.bill.name.localeCompare(b.bill.name)))
    groups.push({ month: start, items, total: sum(items.map((x) => x.payment.amount)) })
    start = addMonthsToKey(start, -1)
  }
  return groups
}

/** Total of a list of bill items (unknown amounts count as 0). */
export const totalOf = (items) => sum(items.map((b) => b.amount))

// ---------- Subscriptions (Step 40) ----------

/** Has this subscription been cancelled (on or before `today`)? */
export const isCancelled = (bill, today) => Boolean(bill.subscription?.endedOn && bill.subscription.endedOn <= today)

const round2 = (n) => Math.round(n * 100) / 100

/**
 * A subscription's price history, oldest first: its saved price points plus every payment.
 * Each entry: { date, amount, note, kind: 'paid' | 'price', change, percent, planned }.
 * `change` is the difference from the price before it (null for the first, or when unknown).
 * A payment and a price point on the same day for the same amount count once.
 */
export function priceHistory(bill, today) {
  const points = (bill.subscription?.prices ?? []).map((p) => ({ date: p.date, amount: p.amount, note: p.note, from: p.from, kind: 'price' }))
  const seen = new Set(points.map((p) => `${p.date}|${p.amount}`))
  for (const pay of bill.payments) {
    if (pay.amount == null || seen.has(`${pay.paidOn}|${pay.amount}`)) continue
    seen.add(`${pay.paidOn}|${pay.amount}`)
    points.push({ date: pay.paidOn, amount: pay.amount, note: 'Paid', kind: 'paid' })
  }
  // On the same day, a payment comes before a price change (you paid, then the price changed).
  points.sort((a, b) => byDate(a, b) || (a.kind === b.kind ? 0 : a.kind === 'paid' ? -1 : 1))
  let prev = null
  return points.map((p) => {
    const before = p.from ?? prev
    prev = p.amount
    const change = before == null ? null : round2(p.amount - before)
    return {
      date: p.date,
      amount: p.amount,
      note: p.note,
      kind: p.kind,
      change,
      percent: change == null || !before ? null : Math.round((change / before) * 1000) / 10,
      planned: p.date > today,
    }
  })
}

/** Only the entries where the price went up or down. */
export const priceChanges = (bill, today) => priceHistory(bill, today).filter((p) => p.change)

/**
 * Everything the Bills page shows about subscriptions:
 * { active: [{ bill, monthly, yearly, lastChange (may be a planned one) }], past: [{ bill, lastPrice }],
 *   monthlyTotal, yearlyTotal, recentChanges: [{ bill, ...change }] (newest first) }
 */
export function subscriptionSummary(bills, today, { changes = 3 } = {}) {
  const subs = bills.filter((b) => b.subscription)
  const isPast = (b) => isCancelled(b, today) || (b.done && !b.repeat)
  const active = subs
    .filter((b) => !isPast(b))
    .map((b) => {
      const changes = priceChanges(b, today)
      // The latest change so far; if there's none yet, one that's coming up.
      const lastChange = changes.filter((c) => !c.planned).at(-1) ?? changes.find((c) => c.planned) ?? null
      return { bill: b, monthly: monthlyEstimate(b), yearly: yearlyEstimate(b), lastChange }
    })
    .sort((a, b) => (b.monthly ?? -1) - (a.monthly ?? -1) || a.bill.name.localeCompare(b.bill.name))
  const past = subs
    .filter(isPast)
    .map((b) => ({ bill: b, lastPrice: priceHistory(b, today).filter((p) => !p.planned).at(-1)?.amount ?? b.amount }))
    .sort((a, b) => ((a.bill.subscription.endedOn ?? '') < (b.bill.subscription.endedOn ?? '') ? 1 : -1))
  const recentChanges = subs
    .flatMap((b) => priceChanges(b, today).map((c) => ({ bill: b, ...c })))
    .sort((a, b) => byDate(b, a))
    .slice(0, changes)
  return {
    active,
    past,
    monthlyTotal: sum(active.map((r) => r.monthly)),
    yearlyTotal: sum(active.map((r) => r.yearly)),
    recentChanges,
  }
}

/** "+$1.08 (+9.1%)" or "−$2.00 (−10%)"; `tone` is 'up' or 'down'. */
export function describeChange(c) {
  const sign = c.change > 0 ? '+' : '−'
  const pct = c.percent == null ? '' : ` (${sign}${Math.abs(c.percent)}%)`
  return { text: `${sign}${formatMoney(Math.abs(c.change))}${pct}`, tone: c.change > 0 ? 'up' : 'down' }
}

/** Add price points to a list, skipping any already there (same day and amount). */
function mergePrices(list, extra) {
  const seen = new Set(list.map((p) => `${p.date}|${p.amount}`))
  return [...list, ...extra.filter((p) => !seen.has(`${p.date}|${p.amount}`))].sort(byDate)
}

// ---------- Moving bills out of tasks (one time, after you review the list) ----------

/** "Log Apple Music payment" → "Apple Music"; "Log car payment (Bridgecrest)" → "Car (Bridgecrest)". */
export function tidyBillName(title) {
  let s = String(title ?? '').trim()
  s = s.replace(/^log\s+/i, '')
  s = s.replace(/\s+payments?(?=\s*\(|$)/i, '')
  s = s.trim()
  if (!s) return String(title ?? '').trim()
  return s.charAt(0).toUpperCase() + s.slice(1)
}

const sameTitle = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase()
const paidDay = (task) => todayKey(new Date(task.completedAt))

/**
 * The Finance tasks that could become bills: [{ task, name, selected, paidCount }].
 * Ticked to start with: the ones with an amount (your bills). Others are usually to-dos.
 */
export function planBillMove(tasks) {
  return tasks
    .filter((t) => t.category === BILLS_CATEGORY_ID && isOpen(t))
    .map((t) => ({
      task: t,
      name: tidyBillName(t.title),
      selected: t.amount != null,
      paidCount: tasks.filter((x) => x.category === BILLS_CATEGORY_ID && x.completed && x.completedAt && sameTitle(x.title, t.title)).length,
    }))
    .sort((a, b) => Number(b.selected) - Number(a.selected) || a.name.localeCompare(b.name))
}

/**
 * Move the chosen tasks into bills. Each one's earlier paid copies (completed Finance
 * tasks with the same title) become its payment history. Returns { tasks, bills }.
 */
export function applyBillMove(tasks, bills, chosenIds, now = new Date()) {
  const chosen = tasks.filter((t) => chosenIds.includes(t.id) && isOpen(t))
  const removed = new Set(chosen.map((t) => t.id))
  const moved = chosen.map((t) => {
    const paidCopies = tasks
      .filter((x) => x.category === BILLS_CATEGORY_ID && x.completed && x.completedAt && sameTitle(x.title, t.title))
      .sort((a, b) => (a.completedAt < b.completedAt ? -1 : 1))
    paidCopies.forEach((x) => removed.add(x.id))
    const bill = createBill(
      { name: tidyBillName(t.title), amount: t.amount, dueDate: t.dueDate, repeat: t.repeat, autopay: t.autopay, notes: t.notes },
      now,
    )
    return {
      ...bill,
      // Keep the exact repeat schedule (including its day of the month).
      repeat: t.repeat && t.dueDate ? t.repeat : bill.repeat,
      payments: paidCopies.map((x) => ({ id: makeId(), paidOn: paidDay(x), dueDate: x.dueDate, amount: x.amount ?? null })),
    }
  })
  return { tasks: tasks.filter((t) => !removed.has(t.id)), bills: [...bills, ...moved] }
}

// ---------- Import bills (adds amounts to matching bills; adds the rest as new bills) ----------
//
// The file looks like:
// { "app": "premium-planner", "kind": "bills", "bills": [
//     { "title": "Music streaming", "matchTitles": ["Log music streaming payment"],
//       "amount": 11.49, "autopay": true, "dueDate": "2026-12-10",
//       "repeat": { "unit": "month", "interval": 1 }, "notes": "…" } ] }

/** Read a bills import file. Returns { bills } or { error }. */
export function parseBillsFile(text) {
  let raw
  try {
    raw = JSON.parse(text)
  } catch {
    return { error: 'This file could not be read. Choose a bills import (.json) file.' }
  }
  if (!raw || raw.app !== 'premium-planner' || raw.kind !== 'bills' || !Array.isArray(raw.bills)) {
    return { error: 'This is not a Premium Planner bills import file.' }
  }
  const bills = raw.bills
    .filter((b) => b && typeof b.title === 'string' && b.title.trim())
    .map((b) => ({
      name: tidyBillName(b.title),
      matchNames: [b.title, ...(Array.isArray(b.matchTitles) ? b.matchTitles : [])].filter((t) => typeof t === 'string').map(tidyBillName),
      // Left out of the file = leave the bill's own amount / autopay as they are.
      amount: 'amount' in b ? normalizeAmount(b.amount) : undefined,
      autopay: typeof b.autopay === 'boolean' ? b.autopay : undefined,
      dueDate: isValidDateKey(b.dueDate) ? b.dueDate : null,
      repeat: b.repeat ?? null,
      notes: typeof b.notes === 'string' ? b.notes : '',
      subscription: normalizeSubscription(b.subscription),
    }))
  if (bills.length === 0) return { error: 'This file has no bills in it.' }
  return { bills }
}

/**
 * What an import would do: { updates: [{ entry, bill }], additions: [entry] }.
 * An entry matches an unpaid bill with the same (tidied) name, capitals ignored.
 */
export function planBillsImport(bills, entries) {
  const updates = []
  const additions = []
  for (const entry of entries) {
    const match = bills.find((b) => !b.done && entry.matchNames.some((n) => sameTitle(n, b.name)))
    if (match) updates.push({ entry, bill: match })
    else additions.push(entry)
  }
  return { updates, additions }
}

/** Apply a planned import to the bills list. */
export function applyBillsImport(bills, plan, now = new Date()) {
  const changes = new Map(plan.updates.map(({ entry, bill }) => [bill.id, entry]))
  const updated = bills.map((b) => {
    if (!changes.has(b.id)) return b
    const entry = changes.get(b.id)
    const fields = {}
    if (entry.amount !== undefined) fields.amount = entry.amount
    if (entry.autopay !== undefined) fields.autopay = entry.autopay
    // Subscription details join what's there; price points already saved are kept.
    if (entry.subscription) {
      const old = b.subscription
      fields.subscription = old
        ? { ...entry.subscription, prices: mergePrices(old.prices, entry.subscription.prices), endedOn: entry.subscription.endedOn ?? old.endedOn }
        : entry.subscription
    }
    return updateBill(b, fields, now, { recordPrice: false })
  })
  return [...updated, ...plan.additions.map((e) => createBill(e, now))]
}
