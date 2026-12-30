// Rules for the Planner (Week and Month views).
// The calendar's weeks start on Sunday (asked for in Step 247). What is counted by the week (habits, workouts, the meal
// plan) still runs Monday to Sunday: moving those would change streaks and plans that are already there.

import { addDays, daysBetween, fromDateKey, toDateKey } from './dates'
import { compareTasks, isOpen } from './tasks'
import { stepDate, nextDueDate, withAnchor } from './repeat'
import { plannedTime } from './time'

/** The Monday on or before a date. */
export function startOfWeek(key) {
  const day = fromDateKey(key).getDay() // 0 = Sunday … 6 = Saturday
  return addDays(key, -((day + 6) % 7))
}

/** The Sunday on or before a date: where the calendar's week begins. */
export const startOfCalendarWeek = (key) => addDays(key, -fromDateKey(key).getDay())

/** The 7 dates (Sunday → Saturday) of the calendar week containing `key`. */
export function weekDays(key) {
  const sunday = startOfCalendarWeek(key)
  return Array.from({ length: 7 }, (_, i) => addDays(sunday, i))
}

/** "This week", "Next week", "Last week" or "Week of Jan 10" for the calendar week starting `sunday`. */
export function weekName(sunday, today) {
  const away = Math.round(daysBetween(startOfCalendarWeek(today), sunday) / 7)
  return { 0: 'This week', 1: 'Next week', '-1': 'Last week' }[away] ?? `Week of ${fromDateKey(sunday).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`
}

/** The first day of the month containing `key`. */
export function startOfMonth(key) {
  return `${key.slice(0, 7)}-01`
}

/** Move by whole months, landing on the 1st (used by the month arrows). */
export function addMonthsToKey(key, months) {
  const d = fromDateKey(startOfMonth(key))
  return toDateKey(new Date(d.getFullYear(), d.getMonth() + months, 1))
}

/** The calendar grid for a month: full weeks (Sunday → Saturday) covering the whole month. */
export function monthGrid(key) {
  const first = startOfMonth(key)
  const month = first.slice(0, 7)
  const weeks = []
  let sunday = startOfCalendarWeek(first)
  while (weeks.length === 0 || sunday.slice(0, 7) === month) {
    weeks.push(weekDays(sunday))
    sunday = addDays(sunday, 7)
  }
  return weeks
}

/** Does a task pass the project filter? 'all', 'none' (no project) or a project id. */
export function matchesProject(task, filter) {
  if (!filter || filter === 'all') return true
  if (filter === 'none') return !task.projectId
  return task.projectId === filter
}

/**
 * Future dates a repeating task will land on, between `from` and `to` (inclusive).
 * Only open tasks have previews; they follow exactly the rule used when the
 * task is completed (next date sticks to the schedule, skipping past dates).
 */
export function previewDates(task, from, to, today) {
  if (!task.repeat || !task.dueDate || !isOpen(task)) return []
  const dates = []
  let next = nextDueDate(task.dueDate, task.repeat, today)
  let guard = 0
  while (next <= to && guard++ < 1000) {
    if (next >= from) dates.push(next)
    // Step 207: "from when it's done" steps on from the day it lands on, not from the first due date.
    next = stepDate(next, task.repeat.fromDone ? withAnchor(task.repeat, next) : task.repeat)
  }
  return dates
}

/**
 * Everything to show for each day between `from` and `to`:
 * { 'YYYY-MM-DD': { tasks: [...], previews: [{ id, task, date }] } }
 * Cancelled tasks are hidden. Open tasks come first, completed ones after.
 */
export function getPlannerDays(tasks, from, to, today, projectFilter = 'all') {
  const days = {}
  for (let k = from; k <= to; k = addDays(k, 1)) days[k] = { tasks: [], previews: [] }
  const ids = new Set(tasks.map((t) => t.id))
  for (const t of tasks) {
    if (t.status === 'cancelled' || !matchesProject(t, projectFilter)) continue
    if (t.dueDate && days[t.dueDate]) days[t.dueDate].tasks.push(t)
    // Step 207: opened again after its next copy was made: that copy already carries the series on.
    if (t.nextTaskId && ids.has(t.nextTaskId)) continue
    for (const date of previewDates(t, from, to, today)) {
      days[date].previews.push({ id: `${t.id}@${date}`, task: t, date })
    }
  }
  for (const day of Object.values(days)) {
    day.tasks.sort((a, b) => (a.completed !== b.completed ? (a.completed ? 1 : -1) : compareTasks(a, b)))
    day.previews.sort((a, b) => compareTasks(a.task, b.task))
  }
  return days
}

/**
 * Move a task to another day (drag and drop). Works exactly like changing the
 * date in the task's form: a repeating task's schedule follows the new date.
 */
export function moveTaskTo(tasks, id, dateKey, now = new Date()) {
  return tasks.map((t) => {
    if (t.id !== id || t.dueDate === dateKey || !isOpen(t)) return t
    return { ...t, dueDate: dateKey, repeat: withAnchor(t.repeat, dateKey), updatedAt: now.toISOString() }
  })
}

/** Move several tasks at once (Step 269): [{ id, from, to }]. One that is no longer open, or no longer on `from`, is left alone. */
export const moveTasks = (tasks, moves, now = new Date()) =>
  moves.reduce((list, { id, from, to }) => (list.find((t) => t.id === id)?.dueDate === from ? moveTaskTo(list, id, to, now) : list), tasks)

/** Of some moves, the ones that can still be undone: the task is open, and still on the day it was moved to. */
export const undoable = (tasks, moves) => moves.filter((m) => tasks.some((t) => t.id === m.id && t.dueDate === m.to && isOpen(t)))

/**
 * The summary row above the calendar on a computer: for the days shown (`keys`), how many
 * tasks, how many done, how many overdue, minutes planned (repeat previews count, as in the
 * day totals) and how many repeats are coming up.
 */
export function periodSummary(days, keys, today) {
  const out = { tasks: 0, done: 0, overdue: 0, planned: 0, repeats: 0 }
  for (const key of keys) {
    const day = days[key]
    if (!day) continue
    out.tasks += day.tasks.length
    out.done += day.tasks.filter((t) => t.completed).length
    out.overdue += day.tasks.filter((t) => isOpen(t) && t.dueDate < today).length
    out.planned += plannedTime([...day.tasks, ...day.previews.map((p) => p.task)]).planned
    out.repeats += day.previews.length
  }
  return out
}

// ---------- Month view: important dates that last several days (Step 76) ----------

const lastedDays = (d) => Boolean(d.endDate && d.endDate !== d.date)

/**
 * Bars for important dates with an end date, one list per week row of the month grid.
 * A bar runs across the days it covers and is cut at the end of a week or of a month.
 * `dateMap` is datesByDay() for the grid. Each week: { lanes, bars: [{ item, key, col, span, lane, cutStart, cutEnd }] }.
 */
export function dateBars(grid, dateMap) {
  const on = (key, d) => (dateMap[key] ?? []).includes(d)
  return grid.map((week) => {
    const bars = []
    week.forEach((key, col) => {
      for (const d of dateMap[key] ?? []) {
        if (!lastedDays(d)) continue
        const prev = week[col - 1]
        if (prev && on(prev, d) && prev.slice(0, 7) === key.slice(0, 7)) continue // carries on from the day before
        let span = 1
        while (col + span < 7 && on(week[col + span], d) && week[col + span].slice(0, 7) === key.slice(0, 7)) span++
        const last = week[col + span - 1]
        bars.push({ item: d, key, col, span, cutStart: on(addDays(key, -1), d), cutEnd: on(addDays(last, 1), d) })
      }
    })
    // Longer bars first, then give each the first free lane.
    bars.sort((a, b) => a.col - b.col || b.span - a.span || a.item.title.localeCompare(b.item.title))
    const ends = []
    for (const bar of bars) {
      let lane = ends.findIndex((end) => end < bar.col)
      if (lane === -1) lane = ends.length
      ends[lane] = bar.col + bar.span - 1
      bar.lane = lane
    }
    return { lanes: ends.length, bars }
  })
}

/** Is this important date shown as a bar (it lasts more than one day)? */
export const isDateBar = lastedDays
