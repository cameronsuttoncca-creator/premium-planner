// Step 154 (design D186): the computer Home is a set of "rooms" (Wealth, Planner, Life,
// Savings) with live figures and links to the pages inside each, then a "Next 7 days" strip.
// These are the figures behind the Wealth and Savings rooms and the strip; the Planner and Life
// rooms reuse the helpers the old Home already had (lifeDash.js).

import { addDays, daysBetween, fromDateKey } from './dates'
import { budgetMonth } from './budget'
import { billsBetween } from './bills'
import { netWorthChange, goalProgress } from './dashMoney'
import { nextPayday } from './paychecks'
import { datesByDay } from './importantDates'
import { getTodayGroups, isOpen } from './tasks'
import { formatTime } from './time'
import { formatMoney } from './money'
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
    at(b.date)?.items.push({ kind: 'bill', id: b.id, title: b.bill.name, amount: b.amount ?? null, billId: b.bill.id, autopay: Boolean(b.bill.autopay) })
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
      at(key)?.items.push({ kind: 'date', id: `${d.id}@${key}`, title: d.title, dateId: d.id, category: d.category ?? null })
    }
  }
  const trip = travel ? nextTrip(travel.trips, today) : null
  if (trip?.startDate && trip.startDate >= today && trip.startDate <= end) at(trip.startDate).items.push({ kind: 'trip', id: trip.id, title: trip.name, place: trip.destination ?? null })
  const order = { date: 0, trip: 1, payday: 2, bill: 3, task: 4 }
  for (const d of days) d.items.sort((a, b) => order[a.kind] - order[b.kind] || (a.time ?? '99').localeCompare(b.time ?? '99'))
  return days
}

/* ---------- Meridian Home ("The brief") ---------- */

const daysInMonth = (month) => {
  const [y, m] = month.split('-').map(Number)
  return new Date(y, m, 0).getDate()
}
const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
const short = (text, max = 44) => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text)

/**
 * The three figures beside Home's list. Each part is null when there is nothing to show it from.
 * left: { remaining, planned, pct (share of the plan still unspent, 0-100), daysLeft, perDay }
 */
export function homeFigures({ budget = null, paychecks = null }, today) {
  const w = wealthRoom({ budget, bills: [], paychecks }, today, { billCount: 0 })
  const month = today.slice(0, 7)
  const m = budget ? budgetMonth(budget, month) : null
  const daysLeft = daysInMonth(month) - Number(today.slice(8, 10)) + 1
  const left =
    m && m.planned > 0
      ? {
          remaining: m.remaining,
          planned: m.planned,
          pct: Math.max(0, Math.min(100, Math.round((m.remaining / m.planned) * 100))),
          daysLeft,
          perDay: m.remaining > 0 ? Math.floor((m.remaining / daysLeft) * 100) / 100 : 0,
        }
      : null
  return { left, netWorth: w.netWorth, change: w.change, payday: w.payday }
}

/** Today's open tasks (not the overdue ones), the ones done today, and the next one with a time still to come. */
export function homeToday(tasks, today, clock = '00:00') {
  const { overdue, dueToday, doneToday } = getTodayGroups(tasks, today)
  const timed = dueToday.filter((t) => t.time).sort((a, b) => a.time.localeCompare(b.time))
  return { overdue, open: dueToday, done: doneToday, nextTimed: timed.find((t) => t.time >= clock) ?? null }
}

/**
 * Home's one-sentence summary, as parts so the page can colour them:
 * [{ id, text, tone: 'bad' | 'plain' | 'quiet' }], in reading order.
 */
export function homeBrief({ needs = 0, left = null, tasks, nextTimed = null, routinesLeft = 0, payday = null }, today) {
  const parts = []
  if (needs > 0) parts.push({ id: 'needs', text: `${count(needs, 'thing')} ${needs === 1 ? 'needs' : 'need'} you.`, tone: 'bad' })
  if (left) {
    const month = fromDateKey(today).toLocaleDateString(undefined, { month: 'long' })
    const whole = formatMoney(Math.abs(left.remaining), { whole: true })
    parts.push({ id: 'left', text: left.remaining < 0 ? `${whole} over plan for ${month}.` : `${whole} left for ${month}.`, tone: 'plain' })
  }
  const { left: open, overdue, total } = tasks
  let line
  if (total === 0) line = 'No tasks due today.'
  else if (open === 0) line = 'Every task for today is done.'
  else {
    line = `${count(open, 'task')} to go${overdue ? `, ${overdue} overdue` : ''}`
    line += nextTimed ? `; next is ${short(nextTimed.title)} at ${formatTime(nextTimed.time)}.` : '.'
  }
  parts.push({ id: 'tasks', text: line, tone: left || needs > 0 ? 'quiet' : 'plain' })
  if (routinesLeft) parts.push({ id: 'routines', text: `${count(routinesLeft, 'routine')} to finish.`, tone: 'quiet' })
  if (payday && payday.days <= 7) {
    const when = payday.days === 0 ? 'today' : payday.days === 1 ? 'tomorrow' : `on ${fromDateKey(payday.date).toLocaleDateString(undefined, { weekday: 'long' })}`
    parts.push({ id: 'payday', text: `Payday is ${when}.`, tone: 'quiet' })
  }
  return parts
}

/**
 * Home's "Coming up": bills, paydays, dates and a trip start over the next 7 days (tasks stay in
 * Today and the week strip), then the next trip when it starts within `tripDays`. Anything the
 * Needs you list already speaks for (`cover`, from needsCover) is left out, so nothing shows twice.
 * [{ kind, id, title, date, days, amount?, autopay?, place? }], soonest first.
 */
export function homeComing({ bills = [], dates = [], paychecks = null, travel = null }, today, { cover = null, tripDays = 30 } = {}) {
  const rows = []
  for (const d of nextSevenDays({ bills, dates, paychecks, travel }, today)) {
    for (const item of d.items) {
      if (item.kind === 'bill' && cover?.bills.has(`${item.id}@${d.key}`)) continue
      if (item.kind === 'date' && cover?.dates.has(item.dateId)) continue
      rows.push({ ...item, date: d.key, days: daysBetween(today, d.key) })
    }
  }
  const trip = travel ? nextTrip(travel.trips, today) : null
  if (trip?.startDate && trip.startDate > addDays(today, 6) && daysBetween(today, trip.startDate) <= tripDays) {
    rows.push({ kind: 'trip', id: trip.id, title: trip.name, place: trip.destination ?? null, date: trip.startDate, days: daysBetween(today, trip.startDate) })
  }
  return rows
}
