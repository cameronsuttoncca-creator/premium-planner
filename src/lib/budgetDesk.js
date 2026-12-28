// The calculations behind the computer Budget page (Step 52): the "left to spend" numbers,
// everyday envelopes, bills & fixed costs (with the bills linked to each category), the pace
// of everyday spending, spending day by day, and a short "worth knowing" note.
// Everything here is plain data in, plain data out, so it can be tested on its own.

import { addMonths, budgetMonth, monthOf, planFor } from './budget'
import { billsBetween } from './bills'
import { addDays, fromDateKey } from './dates'

const cents = (n) => Math.round((n ?? 0) * 100)
const dollars = (c) => c / 100
const isSpendingType = (t) => t.type === 'expense' || t.type === 'bill'
const lower = (s) => (s ?? '').toLowerCase()

export const monthStart = (month) => `${month}-01`
export const monthEnd = (month) => addDays(`${addMonths(month, 1)}-01`, -1)
export const daysInMonth = (month) => Number(monthEnd(month).slice(8))

/**
 * Where "today" sits in a month: the day number (1–31), the days left including today,
 * and whether the month is past, current or future.
 */
export function monthPosition(month, today) {
  const total = daysInMonth(month)
  const when = monthOf(today) === month ? 'current' : month < monthOf(today) ? 'past' : 'future'
  const day = when === 'current' ? Number(today.slice(8)) : when === 'past' ? total : 0
  return { total, day, daysLeft: when === 'current' ? total - day + 1 : when === 'future' ? total : 0, when }
}

/** The fixed categories (bills) and the everyday ones (everything else, including spending with no category in the budget). */
const fixedIds = (m) => new Set(m.groups.filter((g) => g.id === 'fixed').flatMap((g) => g.rows.map((r) => lower(r.name))))

/**
 * The big numbers: left to spend, bills still to come, everyday money left and a daily allowance.
 * { planned, spent, left, billsLeft, everydayPlanned, everydaySpent, everydayLeft, perDay, daysLeft }
 */
export function budgetHeadline(m, today) {
  const fixed = m.groups.find((g) => g.id === 'fixed')?.rows ?? []
  const everyday = [...(m.groups.find((g) => g.id === 'variable')?.rows ?? []), ...m.unbudgeted]
  const billsLeft = fixed.reduce((c, r) => c + Math.max(0, cents(r.planned) - cents(r.spent)), 0)
  const everydayPlanned = everyday.reduce((c, r) => c + cents(r.planned), 0)
  const everydaySpent = everyday.reduce((c, r) => c + cents(r.spent), 0)
  const everydayLeft = everydayPlanned - everydaySpent
  const pos = monthPosition(m.month, today)
  return {
    planned: m.planned,
    spent: m.spent,
    left: dollars(cents(m.planned) - cents(m.spent)),
    billsLeft: dollars(billsLeft),
    everydayPlanned: dollars(everydayPlanned),
    everydaySpent: dollars(everydaySpent),
    everydayLeft: dollars(everydayLeft),
    daysLeft: pos.daysLeft,
    perDay: pos.daysLeft > 0 && everydayLeft > 0 ? Math.floor(everydayLeft / pos.daysLeft) / 100 : null,
  }
}

/** A month's spending transactions (expenses and bills, refunds included), newest first. */
export function monthSpending(transactions, month) {
  return transactions
    .filter((t) => isSpendingType(t) && monthOf(t.date) === month)
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
}

/** The most frequent place in a list of transactions, if it shows up at least `min` times. */
function mostly(list, min = 3) {
  const counts = new Map()
  for (const t of list) {
    const key = t.description.trim()
    if (!key) continue
    const c = counts.get(key) ?? { name: key, count: 0, total: 0 }
    c.count++
    c.total -= cents(t.amount)
    counts.set(key, c)
  }
  const best = [...counts.values()].sort((a, b) => b.count - a.count || b.total - a.total)[0]
  return best && best.count >= min ? { name: best.name, count: best.count, total: dollars(best.total) } : null
}

/**
 * Everyday envelopes: each everyday category with a plan this month, and any with spending but
 * no plan. Fill is the share left (0–1). Status: ok, near, over, untouched or unbudgeted.
 * Also: the last purchase, the place it mostly went (3+ times), and last month's spending.
 */
export function envelopes(m, transactions) {
  const spending = monthSpending(transactions, m.month)
  const rows = [...(m.groups.find((g) => g.id === 'variable')?.rows ?? []), ...m.unbudgeted]
  return rows
    .filter((r) => r.planned > 0 || r.spent !== 0)
    .map((r) => {
      const mine = spending.filter((t) => lower(t.category) === lower(r.name) && t.amount < 0)
      const left = dollars(cents(r.planned) - cents(r.spent))
      const status = !r.planned ? 'unbudgeted' : r.spent <= 0 ? 'untouched' : r.status
      return {
        id: r.id,
        name: r.name,
        planned: r.planned ?? 0,
        spent: r.spent,
        left,
        fill: r.planned > 0 ? Math.max(0, Math.min(1, left / r.planned)) : 0,
        status,
        lastMonth: r.lastMonth,
        last: mine[0] ? { description: mine[0].description, date: mine[0].date, notes: mine[0].notes } : null,
        mostly: mostly(mine),
      }
    })
    .sort((a, b) => (a.status === 'unbudgeted') - (b.status === 'unbudgeted'))
}

/** Categories with no plan and no spending this month (the "+" chips). */
export const notPlanned = (m) => m.groups.flatMap((g) => g.rows).filter((r) => !r.planned && !r.spent)

/**
 * Bills & fixed costs: each fixed category with a plan, spending or linked bills.
 * Linked bills (bill.budgetCategory === category id) give the names, due days and autopay.
 * A row is paid when the spreadsheet's spending covers the plan, or every linked bill due
 * this month is marked paid on the Bills page.
 * { rows: [{ id, name, planned, spent, amount, paid, progress, paidOn, bills: [{ name, date, amount, autopay }], lastPlace }], paidCount, spent, planned }
 */
export function fixedCosts(m, bills, transactions, today) {
  const rows = m.groups.find((g) => g.id === 'fixed')?.rows ?? []
  const from = monthStart(m.month)
  const to = monthEnd(m.month)
  const spending = monthSpending(transactions, m.month)
  const out = rows
    .map((r) => {
      const linked = bills.filter((b) => b.budgetCategory === r.id)
      if (!(r.planned > 0) && !(r.spent > 0) && !linked.length) return null
      const due = billsBetween(linked, from, to, today, { includeOverdue: false }).map((d) => ({
        name: d.bill.name,
        date: d.date,
        amount: d.amount,
        autopay: d.bill.autopay,
        paid: false,
      }))
      const payments = linked.flatMap((b) =>
        b.payments
          .filter((p) => monthOf(p.dueDate ?? p.paidOn) === m.month)
          .map((p) => ({ name: b.name, date: p.dueDate ?? p.paidOn, paidOn: p.paidOn, amount: p.amount ?? b.amount, autopay: b.autopay, paid: true })),
      )
      const all = [...payments, ...due].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
      const mine = spending.filter((t) => lower(t.category) === lower(r.name) && t.amount < 0)
      const billsDone = linked.length > 0 && due.length === 0 && payments.length > 0
      const covered = r.planned > 0 && cents(r.spent) >= cents(r.planned)
      const noPlanPaid = !(r.planned > 0) && r.spent > 0 && due.length === 0 // spent with nothing planned and nothing still due
      const paid = covered || billsDone || noPlanPaid
      const billTotal = all.reduce((c, b) => c + cents(b.amount), 0) / 100
      const amount = r.planned > 0 ? r.planned : billTotal || r.spent
      return {
        id: r.id,
        name: r.name,
        planned: r.planned ?? 0,
        spent: r.spent,
        amount,
        paid,
        // Step 207: spent more than its plan.
        over: r.planned > 0 ? Math.max(0, cents(r.spent) - cents(r.planned)) / 100 : 0,
        progress: paid ? 1 : r.planned > 0 ? Math.max(0, Math.min(1, r.spent / r.planned)) : 0,
        paidOn: paid ? (mine[0]?.date ?? payments.at(-1)?.paidOn ?? null) : null,
        bills: all,
        lastPlace: mine[0]?.description || null,
      }
    })
    .filter(Boolean)
  return {
    rows: out,
    paidCount: out.filter((r) => r.paid).length,
    spent: out.reduce((c, r) => c + cents(r.spent), 0) / 100,
    planned: out.reduce((c, r) => c + cents(r.planned), 0) / 100,
  }
}

/**
 * Everyday spending added up day by day, for the pace chart.
 * { days: [{ day, total }] (up to today, or the whole month if past), planned, spent, even (what an
 *   even pace would have spent by now), biggest: { day, amount, description, category } | null }
 */
export function everydayPace(m, transactions, today) {
  const pos = monthPosition(m.month, today)
  const fixed = fixedIds(m)
  const perDay = new Map()
  let biggest = null
  for (const t of monthSpending(transactions, m.month)) {
    if (fixed.has(lower(t.category))) continue
    const day = Number(t.date.slice(8))
    perDay.set(day, (perDay.get(day) ?? 0) - cents(t.amount))
    if (t.amount < 0 && (!biggest || -t.amount > biggest.amount)) biggest = { day, amount: -t.amount, description: t.description, category: t.category }
  }
  const days = []
  let running = 0
  for (let d = 1; d <= pos.day; d++) {
    running += perDay.get(d) ?? 0
    days.push({ day: d, total: running / 100 })
  }
  const head = budgetHeadline(m, today)
  return {
    days,
    total: pos.total,
    planned: head.everydayPlanned,
    spent: head.everydaySpent,
    even: Math.round((head.everydayPlanned * pos.day * 100) / pos.total) / 100,
    biggest,
  }
}

/**
 * The month's spending grouped by day, newest day first: [{ date, total, items }].
 * Refunds count against the day's total.
 */
export function spendingByDay(transactions, month) {
  const days = new Map()
  for (const t of monthSpending(transactions, month)) {
    const d = days.get(t.date) ?? { date: t.date, total: 0, items: [] }
    d.total -= cents(t.amount)
    d.items.push(t)
    days.set(t.date, d)
  }
  return [...days.values()].map((d) => ({ ...d, total: d.total / 100 }))
}

/** "Gas", "Gas and Fun", "Gas, Fun and Books"; more than four are counted. */
const listed = (names) => (names.length > 4 ? `${names.slice(0, 3).join(', ')} and ${names.length - 3} more` : [names.slice(0, -1).join(', '), names.at(-1)].filter(Boolean).join(' and '))

/**
 * The calendar: weeks (Sunday first) of { date, inMonth } for a month, plus what happened on each
 * day: { spent, bills: [{ name, amount, autopay, paid }] }.
 */
export function monthCalendar(month, transactions, bills, today) {
  const first = fromDateKey(monthStart(month))
  const lead = first.getDay()
  let date = addDays(monthStart(month), -lead)
  const last = monthEnd(month)
  const byDay = new Map(spendingByDay(transactions, month).map((d) => [d.date, d.total]))
  const due = new Map()
  const add = (key, item) => due.set(key, [...(due.get(key) ?? []), item])
  for (const d of billsBetween(bills, monthStart(month), last, today, { includeOverdue: false })) add(d.date, { name: d.bill.name, amount: d.amount, autopay: d.bill.autopay, paid: false })
  for (const b of bills)
    for (const p of b.payments)
      if (monthOf(p.paidOn) === month) add(p.paidOn, { name: b.name, amount: p.amount ?? b.amount, autopay: b.autopay, paid: true })
  const end = addDays(last, 6 - fromDateKey(last).getDay()) // the Saturday after the month ends
  const weeks = []
  for (; date <= end; date = addDays(date, 1)) {
    if (!weeks.length || weeks.at(-1).length === 7) weeks.push([])
    weeks.at(-1).push({ date, inMonth: monthOf(date) === month, spent: byDay.get(date) ?? 0, bills: due.get(date) ?? [] })
  }
  return weeks
}

/**
 * One or two plain sentences about the month, worked out from the numbers:
 * how many months in a row went over plan, and how this month is going.
 */
export function worthKnowing(budget, month, today) {
  const m = budgetMonth(budget, month)
  if (!m.planned) return null
  const name = (key) => fromDateKey(`${key}-01`).toLocaleDateString('en-US', { month: 'long' })
  let streak = 0
  let since = null
  for (let i = 1; i <= 12; i++) {
    const key = addMonths(month, -i)
    const past = budgetMonth(budget, key)
    if (!Object.keys(planFor(budget, key)).length || !past.planned || !past.hasData || past.spent <= past.planned) break
    streak++
    since = key
  }
  const parts = []
  if (streak >= 2) parts.push(`Every month since ${name(since)} went over plan.`)
  else if (streak === 1) parts.push(`${name(addMonths(month, -1))} went over plan.`)
  const current = monthOf(today) === month
  const near = m.groups.flatMap((g) => g.rows).filter((r) => r.status === 'near')
  const nearLeft = near.reduce((c, r) => c + cents(r.remaining), 0) / 100
  const nearNames = near.map((r) => r.name)
  const list = nearNames.length <= 2 ? nearNames.join(' and ') : `${nearNames.slice(0, -1).join(', ')} and ${nearNames.at(-1)}`
  const over = m.groups.flatMap((g) => g.rows).filter((r) => r.status === 'over').sort((a, b) => a.remaining - b.remaining)
  if (!m.spent && month >= monthOf(today)) {
    parts.push(`Nothing is spent in ${name(month)} yet.`)
  } else if (m.spent > m.planned) {
    parts.push(`${name(month)} is $${Math.round(m.spent - m.planned).toLocaleString('en-US')} over plan${over[0] ? `, mostly in ${over[0].name}` : ''}.`)
  } else if (over.length) {
    parts.push(`${listed(over.map((r) => r.name))} ${over.length === 1 ? 'is' : 'are'} over budget, by $${Math.round(-over.reduce((c, r) => c + r.remaining, 0)).toLocaleString('en-US')} in all.`)
  } else {
    const lead = streak >= 1 ? `${name(month)} is the first on track${current ? ' so far' : ''}` : `${name(month)} is on track${current ? ' so far' : ''}`
    parts.push(near.length ? `${lead}, but only $${Math.round(nearLeft).toLocaleString('en-US')} is left across ${list}.` : `${lead}, and nothing is near its limit.`)
  }
  return parts.join(' ')
}

/**
 * Step 82: the month's plan as one bar: bills paid, bills still to come, everyday spent and
 * everyday left (or over plan), plus how everyday spending compares with an even pace by today.
 * { parts: [{ key, label, value }], total, everydaySpent, everydayPlanned, vsPace }
 * vsPace is even pace minus spent (positive = less than an even pace), or null for a past/future month.
 */
export function monthBar(m, transactions, today) {
  const fixed = m.groups.find((g) => g.id === 'fixed')?.rows ?? []
  const head = budgetHeadline(m, today)
  const paid = fixed.reduce((c, r) => c + Math.min(cents(r.spent), Math.max(cents(r.planned), cents(r.spent))), 0)
  const spent = cents(head.everydaySpent)
  const planned = cents(head.everydayPlanned)
  const parts = [
    { key: 'paid', label: 'Bills paid', value: dollars(paid) },
    { key: 'toCome', label: 'Bills still to come', value: head.billsLeft },
    { key: 'spent', label: 'Everyday spent', value: dollars(Math.max(0, spent)) },
    spent > planned ? { key: 'over', label: 'Everyday over plan', value: dollars(spent - planned) } : { key: 'left', label: 'Everyday left', value: dollars(planned - spent) },
  ]
  const pos = monthPosition(m.month, today)
  const vsPace = pos.when === 'current' && planned > 0 ? Math.round(everydayPace(m, transactions, today).even - head.everydaySpent) : null
  return { parts, total: dollars(parts.reduce((c, p) => c + cents(p.value), 0)), everydaySpent: head.everydaySpent, everydayPlanned: head.everydayPlanned, vsPace, day: pos.day, days: pos.total }
}

/**
 * Step 156 (BU1): how spending compares with how far through the month we are.
 * Returns { share (0–1+ of the plan spent), label } or null when there is no plan.
 * Only the current month gets a pace word; past and future months show the share alone.
 */
export function spendingPace(head, pos) {
  if (!(head.planned > 0)) return null
  const share = head.spent / head.planned
  const pct = `${Math.round(share * 100)}% of plan`
  if (pos.when !== 'current') return { share, label: pct }
  const elapsed = pos.day / pos.total
  const word = share > 1 ? 'over plan' : share > elapsed + 0.05 ? 'ahead of pace' : 'on pace'
  return { share, label: `${pct} · ${word}` }
}
