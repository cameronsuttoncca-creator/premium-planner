// A project's page (Meridian): its open tasks in the order you would do them.
// Only arranges what lib/projects.js already works out; nothing is changed.

import { projectOpenGroups } from './projects'

/**
 * A project's open tasks as Late, Today, This week, Waiting on someone, Later and No date
 * (empty groups left out). Tasks marked Waiting that are not due yet (or have no date) sit in
 * their own group, because they are not yours to do; a late or due-today one stays where its date puts it.
 * Next week and beyond are one group, "Later".
 * → [{ id: 'overdue'|'today'|'week'|'waiting'|'later'|'nodate', label, tone?, tasks }]
 */
export function projectBoard(tasks, projectId, today) {
  const groups = projectOpenGroups(tasks, projectId, today)
  const pick = (id) => groups.find((g) => g.id === id)
  const waiting = []
  const mine = (g) => {
    if (!g) return []
    waiting.push(...g.tasks.filter((t) => t.status === 'waiting'))
    return g.tasks.filter((t) => t.status !== 'waiting')
  }
  const week = mine(pick('week'))
  const later = [...mine(pick('next')), ...mine(pick('later'))]
  const noDate = mine(pick('nodate'))
  return [
    pick('overdue'),
    pick('today'),
    { id: 'week', label: 'This week', tasks: week },
    { id: 'waiting', label: 'Waiting on someone', tasks: waiting },
    { id: 'later', label: 'Later', tasks: later },
    { id: 'nodate', label: 'No date', tasks: noDate },
  ].filter((g) => g && g.tasks.length)
}
