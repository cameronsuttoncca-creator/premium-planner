// Rules for creating, sorting and grouping tasks.
// These are "pure" functions: give them tasks and a date, they return a result.
// That makes them easy to test (see tasks.test.js).

import { CATEGORIES, PRIORITIES, DEFAULT_CATEGORY, DEFAULT_PRIORITY, getPriority } from './constants'
import { addDays, isValidDateKey, toDateKey } from './dates'

function makeId() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID()
  return `t-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}

/** Build a complete new task from the form fields. */
export function createTask(fields, now = new Date()) {
  const stamp = now.toISOString()
  return {
    id: makeId(),
    title: fields.title.trim(),
    notes: (fields.notes ?? '').trim(),
    dueDate: fields.dueDate || null,
    priority: fields.priority ?? DEFAULT_PRIORITY,
    category: fields.category ?? DEFAULT_CATEGORY,
    completed: false,
    completedAt: null,
    createdAt: stamp,
    updatedAt: stamp,
    // Reserved for Step 1B (subtasks) and Step 1C (repeating tasks).
    subtasks: [],
    repeat: null,
  }
}

/**
 * Check one task read from storage or a backup file.
 * Returns a cleaned-up task, or null if it is unusable.
 */
export function normalizeTask(raw) {
  if (!raw || typeof raw !== 'object') return null
  if (typeof raw.id !== 'string' || !raw.id) return null
  if (typeof raw.title !== 'string' || !raw.title.trim()) return null
  const validCategory = CATEGORIES.some((c) => c.id === raw.category)
  const validPriority = PRIORITIES.some((p) => p.id === raw.priority)
  return {
    id: raw.id,
    title: raw.title,
    notes: typeof raw.notes === 'string' ? raw.notes : '',
    dueDate: isValidDateKey(raw.dueDate) ? raw.dueDate : null,
    priority: validPriority ? raw.priority : DEFAULT_PRIORITY,
    category: validCategory ? raw.category : DEFAULT_CATEGORY,
    completed: raw.completed === true,
    completedAt: raw.completed === true && typeof raw.completedAt === 'string' ? raw.completedAt : null,
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : new Date().toISOString(),
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : new Date().toISOString(),
    subtasks: Array.isArray(raw.subtasks) ? raw.subtasks : [],
    repeat: raw.repeat ?? null,
  }
}

/** Sort: high priority first, then earliest due date, then oldest created. */
export function compareTasks(a, b) {
  const p = getPriority(a.priority).rank - getPriority(b.priority).rank
  if (p !== 0) return p
  if (a.dueDate !== b.dueDate) {
    if (!a.dueDate) return 1
    if (!b.dueDate) return -1
    return a.dueDate < b.dueDate ? -1 : 1
  }
  return a.createdAt < b.createdAt ? -1 : 1
}

function completedOn(task, today) {
  return task.completed && task.completedAt && toDateKey(new Date(task.completedAt)) === today
}

/** Everything the Today screen needs. */
export function getTodayGroups(tasks, today) {
  const overdue = []
  const dueToday = []
  const doneToday = []
  for (const t of tasks) {
    if (t.completed) {
      if (completedOn(t, today)) doneToday.push(t)
    } else if (t.dueDate && t.dueDate < today) {
      overdue.push(t)
    } else if (t.dueDate === today) {
      dueToday.push(t)
    }
  }
  overdue.sort((a, b) => (a.dueDate === b.dueDate ? compareTasks(a, b) : a.dueDate < b.dueDate ? -1 : 1))
  dueToday.sort(compareTasks)
  doneToday.sort((a, b) => (a.completedAt < b.completedAt ? 1 : -1))
  return { overdue, dueToday, doneToday }
}

/** Number shown next to "Today" in the sidebar: tasks still to do today (incl. overdue). */
export function countTodayRemaining(tasks, today) {
  return tasks.filter((t) => !t.completed && t.dueDate && t.dueDate <= today).length
}

/**
 * Groups for the Upcoming screen (open tasks only):
 * Tomorrow, Next 7 days, Later, No due date.
 */
export function getUpcomingGroups(tasks, today) {
  const tomorrow = addDays(today, 1)
  const weekEnd = addDays(today, 7)
  const groups = [
    { id: 'tomorrow', label: 'Tomorrow', tasks: [] },
    { id: 'week', label: 'Next 7 days', tasks: [] },
    { id: 'later', label: 'Later', tasks: [] },
    { id: 'nodate', label: 'No due date', tasks: [] },
  ]
  const [gTomorrow, gWeek, gLater, gNoDate] = groups
  for (const t of tasks) {
    if (t.completed) continue
    if (!t.dueDate) gNoDate.tasks.push(t)
    else if (t.dueDate === tomorrow) gTomorrow.tasks.push(t)
    else if (t.dueDate > tomorrow && t.dueDate <= weekEnd) gWeek.tasks.push(t)
    else if (t.dueDate > weekEnd) gLater.tasks.push(t)
  }
  const byDate = (a, b) => (a.dueDate === b.dueDate ? compareTasks(a, b) : a.dueDate < b.dueDate ? -1 : 1)
  gTomorrow.tasks.sort(compareTasks)
  gWeek.tasks.sort(byDate)
  gLater.tasks.sort(byDate)
  gNoDate.tasks.sort(compareTasks)
  return groups
}
