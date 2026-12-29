// Rules for the Upcoming page (Step 78: a countdown): open dated tasks grouped into
// This week / Next week / Later with days left, the most urgent high-priority tasks, and
// the tasks waiting on others.

import { addDays, daysBetween } from './dates'
import { compareTasks, isOpen } from './tasks'
import { startOfCalendarWeek } from './planner'

const byDate = (a, b) => (a.dueDate === b.dueDate ? compareTasks(a, b) : a.dueDate < b.dueDate ? -1 : 1)

/**
 * The countdown list: open tasks due after today, in date order, grouped by calendar week
 * (weeks start on Sunday). → [{ id: 'week'|'next'|'later', label, tasks }], empty groups left out.
 */
export function countdownGroups(tasks, today) {
  const nextSunday = addDays(startOfCalendarWeek(today), 7)
  const afterNext = addDays(nextSunday, 7)
  const groups = [
    { id: 'week', label: 'This week', tasks: [] },
    { id: 'next', label: 'Next week', tasks: [] },
    { id: 'later', label: 'Later', tasks: [] },
  ]
  for (const t of tasks) {
    if (!isOpen(t) || !t.dueDate || t.dueDate <= today) continue
    groups[t.dueDate < nextSunday ? 0 : t.dueDate < afterNext ? 1 : 2].tasks.push(t)
  }
  for (const g of groups) g.tasks.sort(byDate)
  return groups.filter((g) => g.tasks.length)
}

/** Days from today to a task's due date (tomorrow = 1). */
export const daysLeft = (task, today) => daysBetween(today, task.dueDate)

/** The cards on top: the soonest open Critical / High tasks due after today (at most `count`). */
export function urgentTasks(tasks, today, count = 4) {
  return tasks
    .filter((t) => isOpen(t) && t.dueDate && t.dueDate > today && (t.priority === 'critical' || t.priority === 'high'))
    .sort(byDate)
    .slice(0, count)
}

/** Open tasks with no due date, most important first. */
export const noDateTasks = (tasks) => tasks.filter((t) => isOpen(t) && !t.dueDate).sort(compareTasks)

/** Tasks marked Waiting (any date, including today, late or none): dated first, by date. */
export function waitingTasks(tasks) {
  return tasks
    .filter((t) => isOpen(t) && t.status === 'waiting')
    .sort((a, b) => (!a.dueDate ? (b.dueDate ? 1 : compareTasks(a, b)) : !b.dueDate ? -1 : byDate(a, b)))
}
