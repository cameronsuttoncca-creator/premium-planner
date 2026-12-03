// Rules for bills. A bill is a task in the Finance category; it can have an
// amount (US dollars) and an "Autopay" flag. Ticking a bill means it's paid,
// and a repeating bill's next copy keeps the same amount.

import { BILLS_CATEGORY_ID } from './categories'
import { addDays, todayKey } from './dates'
import { addMonthsToKey, previewDates, startOfMonth } from './planner'
import { describeRepeat } from './repeat'
import { isOpen } from './tasks'
import { normalizeAmount } from './money'
import { PRIORITIES } from './constants'

export const isBill = (task) => task.category === BILLS_CATEGORY_ID

/** Add up amounts in cents (avoids 0.1 + 0.2 rounding errors). */
const sum = (list) => list.reduce((cents, a) => cents + Math.round((a ?? 0) * 100), 0) / 100

/** Roughly how much a repeating bill costs per month (e.g. weekly $20 ≈ $86.67). */
export function monthlyEstimate(task) {
  if (!task.repeat || task.amount == null) return null
  const { unit, interval } = task.repeat
  const perMonth = { day: 365.25 / 12, week: 52 / 12, month: 1, year: 1 / 12 }[unit] / interval
  return Math.round(task.amount * perMonth * 100) / 100
}

/** The local date a task was completed on. */
const paidOn = (task) => todayKey(new Date(task.completedAt))

/**
 * Bills due between two days: open bills (overdue ones too, if `includeOverdue`)
 * and upcoming copies of repeating bills. Sorted by date.
 * [{ id, task, date, preview, amount }]
 */
export function billsBetween(tasks, from, to, today, { includeOverdue = true } = {}) {
  const items = []
  for (const t of tasks) {
    if (!isBill(t) || !isOpen(t) || !t.dueDate) continue
    if (t.dueDate <= to && (t.dueDate >= from || (includeOverdue && t.dueDate < today))) {
      items.push({ id: t.id, task: t, date: t.dueDate, preview: false, amount: t.amount ?? null })
    }
    for (const date of previewDates(t, from, to, today)) {
      items.push({ id: `${t.id}@${date}`, task: t, date, preview: true, amount: t.amount ?? null })
    }
  }
  return items.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.task.title.localeCompare(b.task.title)))
}

/**
 * This month at a glance: { paid, toPay, total, unknown, monthStart, monthEnd }
 * - paid: bills ticked off this month
 * - toPay: bills still due this month (overdue ones included, and upcoming repeats)
 * - unknown: how many of those bills have no amount yet
 */
export function monthSummary(tasks, today) {
  const monthStart = startOfMonth(today)
  const monthEnd = addDays(addMonthsToKey(monthStart, 1), -1)
  const paidList = tasks.filter((t) => isBill(t) && t.completed && t.completedAt && paidOn(t) >= monthStart && paidOn(t) <= monthEnd)
  const due = billsBetween(tasks, monthStart, monthEnd, today)
  const paid = sum(paidList.map((t) => t.amount))
  const toPay = sum(due.map((b) => b.amount))
  const unknown = [...paidList.map((t) => t.amount), ...due.map((b) => b.amount)].filter((a) => a == null).length
  return { paid, toPay, total: sum([paid, toPay]), unknown, monthStart, monthEnd }
}

/** Repeating bills (one row per series: its open copy), biggest monthly cost first. */
export function recurringBills(tasks) {
  const rows = tasks
    .filter((t) => isBill(t) && isOpen(t) && t.repeat)
    .map((t) => ({ task: t, schedule: describeRepeat(t.repeat), monthly: monthlyEstimate(t) }))
    .sort((a, b) => (b.monthly ?? -1) - (a.monthly ?? -1) || a.task.title.localeCompare(b.task.title))
  return { rows, monthlyTotal: sum(rows.map((r) => r.monthly)) }
}

/** Bills paid in the last `months` months (this one included), newest month first. */
export function paidHistory(tasks, today, months = 3) {
  const groups = []
  let start = startOfMonth(today)
  for (let i = 0; i < months; i++) {
    const end = addDays(addMonthsToKey(start, 1), -1)
    const list = tasks
      .filter((t) => isBill(t) && t.completed && t.completedAt && paidOn(t) >= start && paidOn(t) <= end)
      .sort((a, b) => (a.completedAt < b.completedAt ? 1 : -1))
    groups.push({ month: start, tasks: list, total: sum(list.map((t) => t.amount)) })
    start = addMonthsToKey(start, -1)
  }
  return groups
}

/** Total of a list of bill items (unknown amounts count as 0). */
export const totalOf = (items) => sum(items.map((b) => b.amount))

// ---------- Import bills (adds amounts to matching tasks; adds the rest as new bills) ----------
//
// The file looks like:
// { "app": "premium-planner", "kind": "bills", "bills": [
//     { "title": "Log music streaming payment", "matchTitles": ["Log music streaming payment"],
//       "amount": 11.49, "autopay": true, "dueDate": "2026-12-10",
//       "repeat": { "unit": "month", "interval": 1 }, "notes": "…" } ] }

const sameTitle = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase()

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
      title: b.title.trim(),
      matchTitles: Array.isArray(b.matchTitles) ? b.matchTitles.filter((t) => typeof t === 'string') : [b.title.trim()],
      amount: normalizeAmount(b.amount),
      autopay: b.autopay === true,
      dueDate: typeof b.dueDate === 'string' ? b.dueDate : null,
      repeat: b.repeat ?? null,
      notes: typeof b.notes === 'string' ? b.notes : '',
      priority: PRIORITIES.some((p) => p.id === b.priority) ? b.priority : undefined,
    }))
  if (bills.length === 0) return { error: 'This file has no bills in it.' }
  return { bills }
}

/**
 * What an import would do: { updates: [{ bill, tasks }], additions: [bill] }.
 * A bill matches your open tasks with the same title (capitals ignored).
 */
export function planBillsImport(tasks, bills) {
  const updates = []
  const additions = []
  for (const bill of bills) {
    const matches = tasks.filter((t) => isOpen(t) && bill.matchTitles.some((m) => sameTitle(m, t.title)))
    if (matches.length) updates.push({ bill, tasks: matches })
    else additions.push(bill)
  }
  return { updates, additions }
}

/** Apply a planned import. `create` makes a new task from fields (createTask). */
export function applyBillsImport(tasks, plan, create, now = new Date()) {
  const stamp = now.toISOString()
  const changes = new Map()
  for (const { bill, tasks: matched } of plan.updates) for (const t of matched) changes.set(t.id, bill)
  const updated = tasks.map((t) =>
    changes.has(t.id)
      ? { ...t, category: BILLS_CATEGORY_ID, amount: changes.get(t.id).amount, autopay: changes.get(t.id).autopay, updatedAt: stamp }
      : t,
  )
  const added = plan.additions.map((b) =>
    create({
      title: b.title,
      notes: b.notes,
      dueDate: b.dueDate,
      repeat: b.repeat,
      priority: b.priority,
      category: BILLS_CATEGORY_ID,
      amount: b.amount,
      autopay: b.autopay,
    }),
  )
  return [...updated, ...added]
}
