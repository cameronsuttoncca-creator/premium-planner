// Rules for the Planner's "Hours" view: a time grid where each timed task is a
// block whose height matches its duration.

import { isValidDateKey } from './dates'
import { MAX_DURATION, isValidTime, normalizeDuration } from './time'
import { withAnchor } from './repeat'
import { compareTasks, isOpen } from './tasks'

export const DAY_MINUTES = 24 * 60
export const SNAP = 15 // drag and resize snap to 15 minutes
export const SHOWN_DURATION = 30 // timed tasks without a duration are drawn this long
export const DEFAULT_START_HOUR = 6 // the grid opens scrolled to 6 AM

/** "07:30" → 450 */
export function toMinutes(time) {
  const [h, m] = time.split(':').map(Number)
  return h * 60 + m
}

/** 450 → "07:30" (clamped to the day) */
export function toClock(minutes) {
  const m = Math.max(0, Math.min(DAY_MINUTES - 1, Math.round(minutes)))
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
}

/** Round to the nearest 15 minutes. */
export function snap(minutes, step = SNAP) {
  return Math.round(minutes / step) * step
}

/** "6 AM", "12 PM", "11 PM" for the hour labels. */
export function hourLabel(hour) {
  return `${hour % 12 || 12} ${hour < 12 ? 'AM' : 'PM'}`
}

/**
 * Where a task sits on the grid: { start, end, noDuration } in minutes.
 * Blocks never run past midnight on the grid (the task itself isn't changed).
 */
export function blockSpan(task) {
  const start = toMinutes(task.time)
  const noDuration = !task.duration
  const end = Math.min(DAY_MINUTES, start + (task.duration || SHOWN_DURATION))
  return { start, end, noDuration }
}

/**
 * Side-by-side layout for overlapping blocks (like Google Calendar).
 * items: [{ id, start, end }] → { [id]: { col, cols } }
 * Blocks that overlap share the width; a group of overlaps uses as many columns as it needs.
 */
export function layoutDay(items) {
  const sorted = [...items].sort((a, b) => a.start - b.start || b.end - a.end)
  const result = {}
  let cluster = []
  let columns = [] // end time of the last block in each column
  let clusterEnd = -1
  const finish = () => {
    for (const id of cluster) result[id].cols = columns.length
    cluster = []
    columns = []
  }
  for (const item of sorted) {
    const end = Math.max(item.end, item.start + SNAP) // very short blocks still take up room
    if (item.start >= clusterEnd) finish()
    let col = columns.findIndex((colEnd) => colEnd <= item.start)
    if (col === -1) {
      col = columns.length
      columns.push(end)
    } else columns[col] = end
    result[item.id] = { col, cols: 1 }
    cluster.push(item.id)
    clusterEnd = Math.max(clusterEnd, end)
  }
  finish()
  return result
}

/**
 * Move a task to a day and/or time, or change its duration (dragging in the Hours view).
 * changes: { time?: "HH:MM" | null, duration?: minutes }. Leave one out to keep it.
 * Works like editing the task: a repeating task's schedule follows the new day.
 * Only open tasks can be moved.
 */
export function rescheduleTask(tasks, id, dateKey, changes = {}, now = new Date()) {
  if (!isValidDateKey(dateKey)) return tasks
  return tasks.map((t) => {
    if (t.id !== id || !isOpen(t)) return t
    const time = 'time' in changes ? (isValidTime(changes.time) ? changes.time : null) : t.time
    const duration =
      'duration' in changes ? (normalizeDuration(Math.min(changes.duration, MAX_DURATION)) ?? t.duration) : t.duration
    if (t.dueDate === dateKey && t.time === time && t.duration === duration) return t
    return {
      ...t,
      dueDate: dateKey,
      repeat: t.dueDate === dateKey ? t.repeat : withAnchor(t.repeat, dateKey),
      time,
      duration,
      updatedAt: now.toISOString(),
    }
  })
}

/**
 * The Today page's "Your day" card: today's tasks that have a time, in time order.
 * `groups` is getTodayGroups(); only tasks due today are used (an overdue task's time was for
 * another day). Each item's `state`: 'done', 'now' (under way), 'missed' (its time has passed
 * and it isn't done) or 'later'. `nowAt` is how many items start at or before now: the
 * current-time line goes after them.
 */
export function yourDay(groups, today, nowMinutes) {
  const items = [...groups.dueToday, ...groups.waiting, ...groups.doneToday]
    .filter((t) => t.time && t.dueDate === today && isValidTime(t.time))
    .map((task) => {
      const { start, end, noDuration } = blockSpan(task)
      const state = task.completed ? 'done' : start <= nowMinutes && nowMinutes < end ? 'now' : end <= nowMinutes ? 'missed' : 'later'
      return { task, start, end, noDuration, state }
    })
    .sort((a, b) => a.start - b.start || a.end - b.end)
  return { items, nowAt: items.filter((i) => i.start <= nowMinutes).length }
}

// ---------- The Today page as a day ribbon (Step 75) ----------

/**
 * One list for today: late tasks first, then tasks with a time (in time order), then the rest.
 * Tasks done today stay in their place (crossed off). Returns [{ task, group: 'overdue' | 'today' | 'done' }].
 */
export function todayList(groups) {
  const { overdue, dueToday, doneToday } = groups
  const rows = [...dueToday.map((task) => ({ task, group: 'today' })), ...doneToday.map((task) => ({ task, group: 'done' }))]
  const timed = rows.filter((r) => r.task.time && isValidTime(r.task.time)).sort((a, b) => toMinutes(a.task.time) - toMinutes(b.task.time))
  const rest = rows.filter((r) => !timed.includes(r)).sort((a, b) => compareTasks(a.task, b.task))
  return [...overdue.map((task) => ({ task, group: 'overdue' })), ...timed, ...rest]
}

/**
 * The timeline strip: 6 am to 10 pm, stretched to fit a task outside those hours.
 * `day`: yourDay(). Returns { from, to } in minutes, on whole hours.
 */
export function ribbonSpan(day) {
  let from = 6 * 60
  let to = 22 * 60
  for (const i of day.items) {
    from = Math.min(from, Math.floor(i.start / 60) * 60)
    to = Math.max(to, Math.ceil(i.end / 60) * 60)
  }
  return { from, to }
}
