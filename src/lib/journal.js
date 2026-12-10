// The Completed page as a "done journal" (Step 77): one card per day of finished
// (and cancelled) tasks, a finish time on each, and a few numbers for the navy strip.

import { addDays, daysBetween, fromDateKey, toDateKey } from './dates'
import { closedAt } from './tasks'

/** The day a task was finished or cancelled, as a date key. */
export const closedDay = (task) => {
  const at = closedAt(task)
  return at ? toDateKey(new Date(at)) : null
}

/** A heading for a day card: Today, Yesterday, a weekday this week, then the full date. */
export function journalLabel(key, today) {
  const ago = daysBetween(key, today)
  if (ago <= 0) return 'Today'
  if (ago === 1) return 'Yesterday'
  const d = fromDateKey(key)
  if (ago < 7) return d.toLocaleDateString('en-US', { weekday: 'long' })
  return d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', ...(key.slice(0, 4) === today.slice(0, 4) ? {} : { year: 'numeric' }) })
}

/** Days with something finished or cancelled, newest first: [{ key, label, tasks, done }]. */
export function journalDays(tasks, today) {
  const byDay = {}
  for (const t of tasks) {
    const key = closedDay(t)
    if (key) (byDay[key] ??= []).push(t)
  }
  return Object.keys(byDay)
    .sort((a, b) => (a < b ? 1 : -1))
    .map((key) => {
      const list = byDay[key].sort((a, b) => (closedAt(a) < closedAt(b) ? 1 : -1))
      return { key, label: journalLabel(key, today), tasks: list, done: list.filter((t) => t.completed).length }
    })
}

/** The time a task was finished ("8:10 am") and whether that was early or late against its due date. */
export function finishNote(task) {
  const at = closedAt(task)
  if (!at) return null
  const d = new Date(at)
  const time = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).replace(' AM', ' am').replace(' PM', ' pm')
  let timing = null
  if (task.completed && task.dueDate) {
    const diff = daysBetween(task.dueDate, toDateKey(d)) // > 0: after it was due
    if (diff > 0) timing = { kind: 'late', days: diff }
    else if (diff < 0) timing = { kind: 'early', days: -diff }
  }
  return { time, timing }
}

/** The navy strip: done today, last 7 days, on time (last 30 days) and the busiest of the last 7 days. */
export function journalStats(tasks, today) {
  const done = tasks.filter((t) => t.completed && t.completedAt)
  const ago = (t) => daysBetween(closedDay(t), today)
  const week = done.filter((t) => ago(t) >= 0 && ago(t) < 7)
  const dated = done.filter((t) => t.dueDate && ago(t) >= 0 && ago(t) < 30)
  const late = dated.filter((t) => finishNote(t).timing?.kind === 'late').length
  const counts = {}
  for (const t of week) counts[closedDay(t)] = (counts[closedDay(t)] ?? 0) + 1
  let busiest = null
  for (let i = 0; i < 7; i++) {
    const key = addDays(today, -i)
    if ((counts[key] ?? 0) > (busiest?.count ?? 0)) busiest = { key, count: counts[key], label: journalLabel(key, today) }
  }
  return {
    today: done.filter((t) => ago(t) === 0).length,
    week: week.length,
    onTime: dated.length ? Math.round(((dated.length - late) / dated.length) * 100) : null,
    late,
    dated: dated.length,
    busiest,
  }
}
