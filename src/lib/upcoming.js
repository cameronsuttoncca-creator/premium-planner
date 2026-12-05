// Rules for the Upcoming page on a computer: lists split by day, the Next 14 days chart,
// and the At a glance numbers. (The phone keeps the plain lists.)

import { addDays } from './dates'
import { isOpen } from './tasks'
import { plannedTime } from './time'

/** Tasks already sorted by date → [{ date, tasks }], one entry per day, in order. */
export function splitByDay(tasks) {
  const days = []
  for (const t of tasks) {
    const last = days.at(-1)
    if (last && last.date === t.dueDate) last.tasks.push(t)
    else days.push({ date: t.dueDate, tasks: [t] })
  }
  return days
}

/**
 * The Next 14 days chart: tomorrow and the 13 days after it, each with how many open tasks
 * are due and the minutes planned for them. (Repeat copies that don't exist yet aren't counted,
 * the same as the lists.)
 */
export function nextDays(tasks, today, count = 14) {
  const days = Array.from({ length: count }, (_, i) => ({ date: addDays(today, i + 1), count: 0, planned: 0 }))
  const byDate = Object.fromEntries(days.map((d) => [d.date, d]))
  for (const t of tasks) {
    const day = isOpen(t) && t.dueDate ? byDate[t.dueDate] : null
    if (!day) continue
    day.count += 1
    day.planned += plannedTime([t]).planned
  }
  return days
}

/** At a glance: from getUpcomingGroups(). */
export function upcomingGlance(groups) {
  const of = (id) => groups.find((g) => g.id === id)?.tasks ?? []
  const week = [...of('tomorrow'), ...of('week')]
  const all = groups.flatMap((g) => g.tasks)
  return {
    week: week.length,
    weekPlanned: plannedTime(week).planned,
    waiting: all.filter((t) => t.status === 'waiting').length,
    noDate: of('nodate').length,
    total: all.length,
  }
}
