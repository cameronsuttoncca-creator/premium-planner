// Rules for the Dashboard: the numbers and lists behind each card.

import { addDays, toDateKey } from './dates'
import { compareTasks, getTodayGroups, isOpen } from './tasks'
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
 * Today's agenda for the computer Dashboard (Step 50): today's tasks, bills due today and
 * important dates today, in one list. Tasks with a time come first (earliest first), then
 * dates, bills and the other tasks; tasks already done go last.
 * Each item: { kind: 'task' | 'bill' | 'date', id, title, time?, done?, task?, bill?, amount?, date? }
 */
export function todayAgenda(tasks, bills, dates, today) {
  const { dueToday, doneToday } = getTodayGroups(tasks, today)
  const asTask = (t) => ({ kind: 'task', id: t.id, title: t.title, time: t.time ?? null, done: t.completed, task: t })
  const open = dueToday.map(asTask)
  const timed = open.filter((i) => i.time).sort((a, b) => (a.time < b.time ? -1 : a.time > b.time ? 1 : 0))
  const untimed = open.filter((i) => !i.time)
  const billItems = billsBetween(bills, today, today, today, { includeOverdue: false }).map((b) => ({
    kind: 'bill',
    id: b.id,
    title: b.bill.name,
    amount: b.amount,
    bill: b.bill,
  }))
  const dateItems = (datesByDay(dates, today, today)[today] ?? []).map((d) => ({ kind: 'date', id: d.id, title: d.title, date: d }))
  return [...timed, ...dateItems, ...billItems, ...untimed, ...doneToday.map(asTask)]
}
