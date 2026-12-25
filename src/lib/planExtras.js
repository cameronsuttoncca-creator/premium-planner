// What the Calendar and the Agenda show beside tasks: bills, paydays, important dates and trips,
// each on its day. Nothing here works out money: bills come from the money calendar's own month
// (monthCalendar), a paycheck's amount from checkAmount, and days from datesByDay.

import { addDays, daysBetween } from './dates'
import { monthCalendar } from './budgetDesk'
import { addMonths } from './budget'
import { BILLS_CATEGORY_ID } from './categories'
import { datesByDay } from './importantDates'
import { checkAmount } from './paychecks'
import { startOfWeek } from './planner'

/** The kinds a "Show" chip can hide, in the order the chips run. */
export const PLAN_KINDS = [
  { id: 'task', label: 'Tasks' },
  { id: 'bill', label: 'Bills' },
  { id: 'payday', label: 'Paydays' },
  { id: 'date', label: 'Dates' },
  { id: 'trip', label: 'Trips' },
]

/** The Calendar's own chips: Google events too (Step 219). */
export const CALENDAR_KINDS = [PLAN_KINDS[0], { id: 'event', label: 'Google' }, ...PLAN_KINDS.slice(1)]

/**
 * True for a Google event that's about money by its name, like "Test Card Statement Posts" (Step 223).
 * Google has no kinds, so this and the calendar's name (isMoneyCalendar) are all there is to go by.
 */
export const isMoneyEvent = (title) =>
  /\b(statements?|autopay|auto-pay|pay ?days?|paychecks?|payments?|(bill|rent|mortgage|loan|card|balance) (is )?due)\b/i.test(title ?? '') && !/\b(personal|mission|purpose|opening|closing|witness|artist'?s?) statement/i.test(title)

/** True for a Google calendar that only holds money, by its name: "Credit Card Due Dates", "Bills", "Paychecks" (Step 224). */
export const isMoneyCalendar = (name) => /\b(statements?|credit cards?|bills|bill (due|pay|payments?)|subscriptions?|paychecks?|pay ?days?|payments?|loans?|mortgage|budget|money|financ(e|es|ial))\b(?!['’])/i.test(name ?? '')

/**
 * True for a task that's about money (Step 231): in the Finance category, or named like a money event
 * ("Log monthly interest payments"), or starting with "Pay …". The Calendar's No money side leaves it out.
 */
export const isMoneyTask = (task) =>
  task.category === BILLS_CATEGORY_ID || isMoneyEvent(task.title) || /^\s*pay\b(?!\s+(attention|respects|a visit))/i.test(task.title ?? '') || /\b(interest (earned|charges?|rates?)|credit cards?|budget|taxes)\b/i.test(task.title ?? '')

/** Google events by day (from eventsByDay) as calendar items, each in its own calendar's colour. */
export function googleItems(byDay, calendars) {
  return Object.fromEntries(
    Object.entries(byDay).map(([key, list]) => [
      key,
      list.map((e) => {
        const cal = calendars.find((c) => c.id === e.calendarId)
        return { kind: 'event', id: `g${e.calendarId}${e.id}@${key}`, title: e.title, money: isMoneyEvent(e.title) || isMoneyCalendar(cal?.name), time: e.allDay ? null : e.time, category: cal?.name ?? null, color: cal?.color ?? null }
      }),
    ]),
  )
}

/** How far ahead the Agenda lists bills, paydays, dates and trips (tasks have no limit). */
export const AGENDA_DAYS = 30

/** Trips with dates, shaped like important dates so the same day and bar rules place them. Cancelled ones are left out. */
export function tripDates(travel) {
  return (travel?.trips ?? [])
    .filter((t) => t.startDate && t.status !== 'cancelled')
    .map((t) => ({ id: `trip-${t.id}`, kind: 'trip', title: t.name, category: t.destination || null, date: t.startDate, endDate: t.endDate && t.endDate > t.startDate ? t.endDate : null }))
}

/**
 * Bills and paydays by day between two days: { 'YYYY-MM-DD': [item, …] }, paydays first.
 * - bill: { kind, id, title, amount, autopay, paid, late }: due (repeats too), or paid on that day
 * - payday: { kind, id, title, amount, planned }: money that came in, or a paycheck still to come
 */
export function moneyByDay({ bills = [], paychecks = null }, from, to, today) {
  const map = {}
  const put = (key, item) => (map[key] ??= []).push(item)
  for (const month of Object.values(paychecks?.months ?? {})) {
    for (const [i, c] of (month.checks ?? []).entries()) {
      const came = c.actual > 0
      // One whose day has passed with nothing in yet is left to the Paychecks page, as on the money calendar.
      if (!c.date || c.date < from || c.date > to || (!came && c.date < today)) continue
      put(c.date, { kind: 'payday', id: `pay-${c.id ?? i}@${c.date}`, title: c.name || 'Payday', amount: checkAmount(c) || null, planned: !came })
    }
  }
  if (bills.length) {
    for (let month = from.slice(0, 7); month <= to.slice(0, 7); month = addMonths(month, 1)) {
      for (const day of monthCalendar(month, [], bills, today).flat()) {
        if (!day.inMonth || day.date < from || day.date > to) continue
        day.bills.forEach((b, i) =>
          put(day.date, { kind: 'bill', id: `bill-${day.date}-${i}`, title: b.name, amount: b.amount ?? null, autopay: Boolean(b.autopay), paid: b.paid, late: !b.paid && day.date < today }),
        )
      }
    }
  }
  return map
}

/**
 * The Agenda's list: the task groups from countdownGroups with what else is coming in the next
 * AGENDA_DAYS days put on its day. A date or trip that lasts several days shows once, on its first day.
 * [{ id, label, tasks, days: [{ key, tasks, extras }] }], empty groups left out. `hidden` is a Set of kinds.
 */
export function agendaList(groups, { bills, paychecks, dates = [], travel }, today, hidden = new Set()) {
  const from = addDays(today, 1)
  const to = addDays(today, AGENDA_DAYS)
  const days = new Map()
  const at = (key) => days.get(key) ?? days.set(key, { key, tasks: [], extras: [] }).get(key)
  if (!hidden.has('task')) for (const t of groups.flatMap((g) => g.tasks)) at(t.dueDate).tasks.push(t)
  const spans = (list, kind) => {
    const seen = new Set()
    for (const [key, items] of Object.entries(datesByDay(list, from, to)).sort(([a], [b]) => (a < b ? -1 : 1))) {
      for (const d of items) {
        if (seen.has(d.id)) continue
        seen.add(d.id)
        at(key).extras.push({ kind, id: `${d.id}@${key}`, title: d.title, category: d.category ?? null })
      }
    }
  }
  if (!hidden.has('date')) spans(dates, 'date')
  if (!hidden.has('trip')) spans(tripDates(travel), 'trip')
  for (const [key, items] of Object.entries(moneyByDay({ bills, paychecks }, from, to, today))) {
    for (const item of items) if (!hidden.has(item.kind)) at(key).extras.push(item)
  }
  const nextMonday = addDays(startOfWeek(today), 7)
  const groupOf = (key) => (key < nextMonday ? 'week' : key < addDays(nextMonday, 7) ? 'next' : 'later')
  const sorted = [...days.values()].sort((a, b) => (a.key < b.key ? -1 : 1))
  return [
    { id: 'week', label: 'This week' },
    { id: 'next', label: 'Next week' },
    { id: 'later', label: 'Later' },
  ]
    .map((g) => {
      const mine = sorted.filter((d) => groupOf(d.key) === g.id)
      return { ...g, tasks: mine.flatMap((d) => d.tasks), days: mine.map((d) => ({ ...d, away: daysBetween(today, d.key) })) }
    })
    .filter((g) => g.days.length)
}
