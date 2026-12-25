// Step 93: numbers for the phone's Money pages (designs BL1 and FC2). Each phone page shows a
// short summary first and the details one tap away; the computer pages are unchanged.
// Everything here is worked out from what's already in the app; nothing new is stored.

import { addDays } from './dates'
import { addMonths } from './budget'
import { billsBetween, monthSummary } from './bills'

const round = (n) => Math.round(n * 100) / 100
const monthEndOf = (today) => addDays(`${addMonths(today.slice(0, 7), 1)}-01`, -1)

/**
 * BL1 "Next up + due list": the next bill on its own (overdue ones first), then the rest split into
 * Overdue, This week (the next 7 days) and Later this month, plus the month's paid / still-to-pay bar.
 */
export function billsDue(bills, today) {
  const weekEnd = addDays(today, 6)
  const monthEnd = monthEndOf(today)
  const all = billsBetween(bills, today, weekEnd > monthEnd ? weekEnd : monthEnd, today)
  const next = all.find((i) => !i.preview) ?? null
  const rest = all.filter((i) => i !== next)
  const month = monthSummary(bills, today)
  return {
    next,
    overdue: rest.filter((i) => i.date < today),
    week: rest.filter((i) => i.date >= today && i.date <= weekEnd),
    later: rest.filter((i) => i.date > weekEnd && i.date <= monthEnd),
    toPay: month.toPay,
    paid: month.paid,
    total: month.total,
    pct: month.total > 0 ? Math.round((month.paid / month.total) * 100) : 0,
  }
}

/**
 * FC2 "Next 14 days": each day from today with its paydays, bills, important dates and calendar
 * events, plus what's going out, coming in and how many events. Days with nothing are left out,
 * except today (so the list always starts somewhere).
 * `datesMap` and `eventsMap` are { 'YYYY-MM-DD': [...] } (from datesByDay and eventsByDay).
 */
export function agendaDays({ bills = [], paychecks = null, datesMap = {}, eventsMap = {}, plansOn = () => [] }, today, days = 14) {
  const end = addDays(today, days - 1)
  const due = billsBetween(bills, today, end, today, { includeOverdue: false })
  const pay = []
  for (const m of Object.values(paychecks?.months ?? {}))
    for (const c of m.checks ?? []) if (c.date && c.date >= today && c.date <= end && !(c.actual > 0)) pay.push({ date: c.date, name: c.name, amount: c.projected })
  const list = []
  let out = 0
  let incoming = 0
  let events = 0
  for (let key = today; key <= end; key = addDays(key, 1)) {
    const items = []
    for (const p of pay.filter((x) => x.date === key)) {
      items.push({ kind: 'pay', id: `p${key}${p.name}`, text: `Payday · ${p.name}`, amount: p.amount })
      incoming += p.amount ?? 0
    }
    for (const b of due.filter((x) => x.date === key)) {
      items.push({ kind: 'bill', id: `b${b.id}`, text: b.bill.name, amount: b.amount, autopay: b.bill.autopay })
      out += b.amount ?? 0
    }
    for (const d of datesMap[key] ?? []) {
      items.push({ kind: 'date', id: `d${d.id}`, text: d.title })
      events++
    }
    for (const e of eventsMap[key] ?? []) {
      items.push({ kind: 'event', id: `g${e.calendarId}${e.id}`, text: e.allDay ? e.title : `${e.title} · ${e.time}`, color: e.color })
      events++
    }
    items.push(...plansOn(key)) // Step 233: money tasks and events, already as rows
    if (items.length || key === today) list.push({ date: key, items })
  }
  return { days: list, out: round(out), incoming: round(incoming), events }
}
