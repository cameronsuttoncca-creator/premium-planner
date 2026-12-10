// Rules for the Dashboard: the numbers and lists behind each card.

import { addDays, toDateKey } from './dates'
import { compareTasks, isOpen } from './tasks'
import { dayProgress, isScheduled } from './routines'
import { billsBetween } from './bills'
import { datesByDay } from './importantDates'
import { getPlannerDays, weekDays } from './planner'
import { endTimeOf, plannedTime } from './time'

/** The current time as "HH:MM". */
export function clockKey(now = new Date()) {
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
}

/**
 * "Up next": the earliest timed task today that hasn't finished yet.
 * Returns { task, now: true } if it's happening right now, or null.
 */
export function upNext(tasks, today, nowClock) {
  const timed = tasks
    .filter((t) => isOpen(t) && t.status !== 'waiting' && t.dueDate === today && t.time)
    .sort((a, b) => (a.time < b.time ? -1 : a.time > b.time ? 1 : compareTasks(a, b)))
  for (const t of timed) {
    if (t.time >= nowClock) return { task: t, now: false }
    // Started already: still "now" until its end time (if it has a duration and doesn't cross midnight).
    if (t.duration) {
      const end = endTimeOf(t.time, t.duration)
      if (end > nowClock || end < t.time) return { task: t, now: true }
    }
  }
  return null
}

/** The 7 days of this week: how many tasks are open / done, and planned time. Previews count as open. */
export function weekSummary(tasks, today) {
  const keys = weekDays(today)
  const days = getPlannerDays(tasks, keys[0], keys[6], today)
  return keys.map((key) => {
    const { tasks: list, previews } = days[key]
    const done = list.filter((t) => t.completed).length
    return {
      key,
      open: list.length - done + previews.length,
      done,
      planned: plannedTime([...list, ...previews.map((p) => p.task)]).planned,
    }
  })
}

/** Open tasks marked Waiting, earliest due first (no date last). */
export function waitingTasks(tasks) {
  return tasks
    .filter((t) => isOpen(t) && t.status === 'waiting')
    .sort((a, b) => {
      if (a.dueDate === b.dueDate) return compareTasks(a, b)
      if (!a.dueDate) return 1
      if (!b.dueDate) return -1
      return a.dueDate < b.dueDate ? -1 : 1
    })
}

function completionDays(tasks) {
  const counts = {}
  for (const t of tasks) {
    if (!t.completed || !t.completedAt) continue
    const key = toDateKey(new Date(t.completedAt))
    counts[key] = (counts[key] ?? 0) + 1
  }
  return counts
}

/** Tasks completed on each of the last `n` days (oldest first, ending today). */
export function completedPerDay(tasks, today, n = 14) {
  const counts = completionDays(tasks)
  return Array.from({ length: n }, (_, i) => {
    const key = addDays(today, i - (n - 1))
    return { key, count: counts[key] ?? 0 }
  })
}

/**
 * Streak: days in a row with at least one task completed.
 * Today only adds to it; a streak isn't broken until a whole day passes with nothing done.
 */
export function streak(tasks, today) {
  const counts = completionDays(tasks)
  let day = counts[today] ? today : addDays(today, -1)
  let n = 0
  while (counts[day] && n < 10000) {
    n++
    day = addDays(day, -1)
  }
  return n
}

/**
 * The computer Dashboard's agenda (Step 51): what's coming up over the next `days` days.
 * Overdue tasks first, then day by day: routines still to do today, important dates, bills you
 * pay by hand (not on autopay), and open tasks (timed ones first). The next trip, if there is
 * one, always takes the last place. At most `limit` items.
 * Each item: { kind: 'task' | 'routine' | 'date' | 'bill' | 'trip', id, title, when, overdue?, … }
 */
export function agendaAhead({ tasks, routines = [], dates = [], bills = [], trip = null }, today, { days = 7, limit = 5 } = {}) {
  const end = addDays(today, days - 1)
  const items = []
  for (const t of tasks) {
    if (!isOpen(t) || !t.dueDate || t.status === 'waiting' || t.dueDate > end) continue
    items.push({ kind: 'task', id: t.id, title: t.title, when: t.dueDate, overdue: t.dueDate < today, task: t, rank: 3 })
  }
  for (const r of routines) {
    if (!isScheduled(r, today) || !r.steps?.length || dayProgress(r, today).complete) continue
    items.push({ kind: 'routine', id: r.id, title: r.name, when: today, steps: r.steps.map((s) => s.title), rank: 0 })
  }
  // A date with an end date fills several days on the Planner; here it's listed once, on its first day in view.
  const seen = new Set()
  for (const [day, list] of Object.entries(datesByDay(dates, today, end)).sort(([a], [b]) => (a < b ? -1 : 1))) {
    for (const d of list) {
      if (d.endDate && seen.has(d.id)) continue
      seen.add(d.id)
      items.push({ kind: 'date', id: `${d.id}@${day}`, title: d.title, when: day, date: d, rank: 1 })
    }
  }
  for (const b of billsBetween(bills, today, end, today, { includeOverdue: false })) {
    if (!b.bill.autopay) items.push({ kind: 'bill', id: b.id, title: b.bill.name, when: b.date, amount: b.amount, bill: b.bill, rank: 2 })
  }
  items.sort(
    (a, b) =>
      (b.overdue ? 1 : 0) - (a.overdue ? 1 : 0) ||
      (a.when < b.when ? -1 : a.when > b.when ? 1 : 0) ||
      a.rank - b.rank ||
      (a.task && b.task ? compareTasks(a.task, b.task) : a.title.localeCompare(b.title)),
  )
  const room = trip?.startDate ? limit - 1 : limit
  const list = items.slice(0, room).map((item) => {
    const copy = { ...item }
    delete copy.rank
    return copy
  })
  if (trip?.startDate) list.push({ kind: 'trip', id: trip.id, title: trip.name, when: trip.startDate, trip })
  return list
}
