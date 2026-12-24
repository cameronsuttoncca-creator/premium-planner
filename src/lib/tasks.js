// Rules for creating, sorting and grouping tasks.
// These are "pure" functions: give them tasks and a date, they return a result.
// That makes them easy to test (see tasks.test.js).

import { PRIORITIES, STATUSES, DEFAULT_PRIORITY, DEFAULT_STATUS, getPriority } from './constants'

const DEFAULT_CATEGORY = 'personal' // fallback only; the real default is chosen in Settings
import { addDays, daysBetween, fromDateKey, isValidDateKey, toDateKey } from './dates'
import { nextDueDate, normalizeRepeat, withAnchor } from './repeat'
import { compareByTime, normalizeDuration, normalizeTime } from './time'
import { normalizeAmount } from './money'

function validStatus(s) {
  return STATUSES.some((x) => x.id === s)
}

/** Open = still on your lists (not done and not cancelled). */
export function isOpen(task) {
  return !task.completed && task.status !== 'cancelled'
}

/**
 * Move a completion stamp to another day (fixing a task ticked off on the wrong day).
 * Keeps the time of day; returns the stamp unchanged if the day is the same or not valid.
 */
export function withCompletedOn(completedAt, dateKey) {
  if (!completedAt || !isValidDateKey(dateKey)) return completedAt
  const old = new Date(completedAt)
  if (toDateKey(old) === dateKey) return completedAt
  const moved = fromDateKey(dateKey)
  moved.setHours(old.getHours(), old.getMinutes(), old.getSeconds(), old.getMilliseconds())
  return moved.toISOString()
}

/** When a task was finished or cancelled (for the Completed page), or null. */
export function closedAt(task) {
  if (task.completed) return task.completedAt
  if (task.status === 'cancelled') return task.cancelledAt
  return null
}

/**
 * The day a task was finished or cancelled, as "YYYY-MM-DD", or null. Step 216: the day is kept with the
 * task (closedOn), so it doesn't move when you're in another time zone.
 */
export function closedDay(task) {
  const at = closedAt(task)
  return at ? (task.closedOn ?? toDateKey(new Date(at))) : null
}

const withoutDay = (task) => {
  const next = { ...task }
  delete next.closedOn
  return next
}

export function makeId() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID()
  return `t-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}

/** Build a complete new task from the form fields. */
export function createTask(fields, now = new Date()) {
  const stamp = now.toISOString()
  const repeat = normalizeRepeat(fields.repeat)
  // A repeating task needs a due date; if none was given, it starts today.
  const dueDate = fields.dueDate || (repeat ? toDateKey(now) : null)
  return {
    id: makeId(),
    title: fields.title.trim(),
    notes: (fields.notes ?? '').trim(),
    dueDate,
    priority: fields.priority ?? DEFAULT_PRIORITY,
    category: fields.category ?? DEFAULT_CATEGORY,
    status: validStatus(fields.status) ? fields.status : DEFAULT_STATUS,
    cancelledAt: fields.status === 'cancelled' ? stamp : null,
    projectId: typeof fields.projectId === 'string' && fields.projectId ? fields.projectId : null,
    time: normalizeTime(fields.time),
    duration: normalizeDuration(fields.duration),
    amount: normalizeAmount(fields.amount), // bills only (US dollars)
    autopay: fields.autopay === true,
    completed: false,
    completedAt: null,
    createdAt: stamp,
    updatedAt: stamp,
    subtasks: normalizeSubtasks(fields.subtasks),
    repeat: withAnchor(repeat, dueDate),
    nextTaskId: null, // set when completing a repeating task creates the next copy
  }
}

/**
 * The next copy of a repeating task: same details, new due date,
 * all steps unticked. Returns null if the task doesn't repeat.
 */
export function createNextOccurrence(task, today, now = new Date()) {
  if (!task.repeat || !task.dueDate) return null
  const stamp = now.toISOString()
  return {
    ...withoutDay(task),
    id: makeId(),
    dueDate: nextDueDate(task.dueDate, task.repeat, today),
    // Counting from when it's done: the next copy's month day follows its new date.
    repeat: task.repeat.fromDone ? withAnchor(task.repeat, nextDueDate(task.dueDate, task.repeat, today)) : task.repeat,
    status: DEFAULT_STATUS,
    cancelledAt: null,
    completed: false,
    completedAt: null,
    createdAt: stamp,
    updatedAt: stamp,
    subtasks: task.subtasks.map((s) => ({ id: makeId(), title: s.title, done: false })),
    nextTaskId: null,
  }
}

/**
 * "Close" a task (complete or cancel it): apply the change and, if it repeats,
 * add the next copy (unless one was already added).
 */
function closeTask(tasks, id, change, today, now) {
  const task = tasks.find((t) => t.id === id)
  const existingCopy = task.nextTaskId && tasks.some((t) => t.id === task.nextTaskId)
  const copy = existingCopy ? null : createNextOccurrence(task, today, now)
  const updated = tasks.map((t) => (t.id === id ? { ...change(t), nextTaskId: copy ? copy.id : t.nextTaskId } : t))
  return copy ? [...updated, copy] : updated
}

/** "Re-open" a task (un-tick or un-cancel): undo the change and remove the copy if untouched. */
function reopenTask(tasks, id, change) {
  const task = tasks.find((t) => t.id === id)
  const copy = task.nextTaskId && tasks.find((t) => t.id === task.nextTaskId)
  const untouched = copy && !copy.completed && copy.status !== 'cancelled' && copy.updatedAt === copy.createdAt
  return tasks
    .filter((t) => !(untouched && t.id === copy.id))
    .map((t) => (t.id === id ? { ...change(t), nextTaskId: untouched ? null : t.nextTaskId } : t))
}

/**
 * Tick or untick a task. Ticking a repeating task adds its next copy;
 * unticking removes that copy again if it hasn't been touched since.
 */
export function toggleTaskCompletion(tasks, id, today, now = new Date()) {
  const task = tasks.find((t) => t.id === id)
  if (!task) return tasks
  const stamp = now.toISOString()
  if (!task.completed) {
    return closeTask(tasks, id, (t) => ({ ...t, completed: true, completedAt: stamp, closedOn: toDateKey(now), updatedAt: stamp }), today, now)
  }
  // Un-ticking a task that is also cancelled keeps the copy (it still counts as closed).
  if (task.status === 'cancelled') {
    return tasks.map((t) => (t.id === id ? { ...withoutDay(t), completed: false, completedAt: null, updatedAt: stamp } : t))
  }
  return reopenTask(tasks, id, (t) => ({ ...withoutDay(t), completed: false, completedAt: null, updatedAt: stamp }))
}

/**
 * Change a task's status in the list. Cancelling one occurrence of a repeating
 * task still adds the next copy (it skips just this one); restoring a cancelled
 * task removes that copy again if it hasn't been touched.
 */
export function setTaskStatus(tasks, id, status, today, now = new Date()) {
  const task = tasks.find((t) => t.id === id)
  if (!task || task.status === status) return tasks
  const change = (t) => applyStatus(t, status, now)
  if (status === 'cancelled' && !task.completed) return closeTask(tasks, id, change, today, now)
  if (task.status === 'cancelled' && !task.completed) return reopenTask(tasks, id, change)
  return tasks.map((t) => (t.id === id ? change(t) : t))
}

/**
 * Clean a list of subtasks: each is { id, title, done }.
 * Blank or broken entries are dropped; titles are trimmed.
 */
export function normalizeSubtasks(list) {
  if (!Array.isArray(list)) return []
  const seen = new Set()
  const out = []
  for (const s of list) {
    if (!s || typeof s !== 'object' || typeof s.title !== 'string' || !s.title.trim()) continue
    const id = typeof s.id === 'string' && s.id && !seen.has(s.id) ? s.id : makeId()
    seen.add(id)
    out.push({ id, title: s.title.trim(), done: s.done === true })
  }
  return out
}

/** e.g. { done: 2, total: 5 }, or null if the task has no subtasks. */
export function subtaskProgress(task) {
  const total = task.subtasks?.length ?? 0
  if (!total) return null
  return { done: task.subtasks.filter((s) => s.done).length, total }
}

/**
 * Check one task read from storage or a backup file.
 * Returns a cleaned-up task, or null if it is unusable.
 */
export function normalizeTask(raw) {
  if (!raw || typeof raw !== 'object') return null
  if (typeof raw.id !== 'string' || !raw.id) return null
  if (typeof raw.title !== 'string' || !raw.title.trim()) return null
  // The category is checked against your category list when the whole planner is loaded.
  const validCategory = typeof raw.category === 'string' && raw.category !== ''
  const validPriority = PRIORITIES.some((p) => p.id === raw.priority)
  const task = {
    id: raw.id,
    title: raw.title,
    notes: typeof raw.notes === 'string' ? raw.notes : '',
    dueDate: isValidDateKey(raw.dueDate) ? raw.dueDate : null,
    priority: validPriority ? raw.priority : DEFAULT_PRIORITY,
    category: validCategory ? raw.category : DEFAULT_CATEGORY,
    status: validStatus(raw.status) ? raw.status : DEFAULT_STATUS,
    projectId: typeof raw.projectId === 'string' && raw.projectId ? raw.projectId : null,
    time: normalizeTime(raw.time),
    duration: normalizeDuration(raw.duration),
    amount: normalizeAmount(raw.amount),
    autopay: raw.autopay === true,
    cancelledAt: raw.status === 'cancelled' && typeof raw.cancelledAt === 'string' ? raw.cancelledAt : raw.status === 'cancelled' ? (typeof raw.updatedAt === 'string' ? raw.updatedAt : new Date().toISOString()) : null,
    completed: raw.completed === true,
    completedAt: raw.completed === true && typeof raw.completedAt === 'string' ? raw.completedAt : null,
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : new Date().toISOString(),
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : new Date().toISOString(),
    subtasks: normalizeSubtasks(raw.subtasks),
    repeat: normalizeRepeat(raw.repeat),
    nextTaskId: typeof raw.nextTaskId === 'string' ? raw.nextTaskId : null,
  }
  const day = closedDay(isValidDateKey(raw.closedOn) ? { ...task, closedOn: raw.closedOn } : task)
  return isValidDateKey(day) ? { ...task, closedOn: day } : task
}

/**
 * Sort: on the same day, tasks with a time come first (earliest first).
 * Then high priority first, then earliest due date, then oldest created.
 */
export function compareTasks(a, b) {
  if (a.dueDate === b.dueDate) {
    const byTime = compareByTime(a, b)
    if (byTime !== 0) return byTime
  }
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
  return task.completed && task.completedAt && closedDay(task) === today
}

/**
 * Everything the Today screen needs:
 * overdue, due today, waiting (due today or earlier), and completed today.
 */
export function getTodayGroups(tasks, today) {
  const overdue = []
  const dueToday = []
  const waiting = []
  const doneToday = []
  for (const t of tasks) {
    if (t.completed) {
      if (completedOn(t, today)) doneToday.push(t)
    } else if (!isOpen(t) || !t.dueDate || t.dueDate > today) {
      continue
    } else if (t.status === 'waiting') {
      waiting.push(t)
    } else if (t.dueDate < today) {
      overdue.push(t)
    } else {
      dueToday.push(t)
    }
  }
  const byDate = (a, b) => (a.dueDate === b.dueDate ? compareTasks(a, b) : a.dueDate < b.dueDate ? -1 : 1)
  overdue.sort(byDate)
  dueToday.sort(compareTasks)
  waiting.sort(byDate)
  doneToday.sort((a, b) => (a.completedAt < b.completedAt ? 1 : -1))
  return { overdue, dueToday, waiting, doneToday }
}

/**
 * Number shown next to "Today" in the sidebar: open tasks due today or overdue
 * that you can act on (Waiting tasks are not counted).
 */
export function countTodayRemaining(tasks, today) {
  return tasks.filter((t) => isOpen(t) && t.status !== 'waiting' && t.dueDate && t.dueDate <= today).length
}

/** Set a task's status. Cancelling records when; un-cancelling clears it. */
export function applyStatus(task, status, now = new Date()) {
  if (task.status === status) return task
  const stamp = now.toISOString()
  return {
    ...(task.completed ? task : withoutDay(task)),
    ...(status === 'cancelled' && !task.completed ? { closedOn: toDateKey(now) } : {}),
    status,
    cancelledAt: status === 'cancelled' ? stamp : null,
    updatedAt: stamp,
  }
}

/**
 * Groups for the Completed page: finished and cancelled tasks,
 * newest first, by how long ago they were closed.
 */
export function getHistoryGroups(tasks, today) {
  const groups = [
    { id: 'today', label: 'Today', tasks: [] },
    { id: 'yesterday', label: 'Yesterday', tasks: [] },
    { id: 'week', label: 'This week', tasks: [] },
    { id: 'month', label: 'This month', tasks: [] },
    { id: 'earlier', label: 'Earlier', tasks: [] },
  ]
  const [gToday, gYesterday, gWeek, gMonth, gEarlier] = groups
  for (const t of tasks) {
    const day = closedDay(t)
    if (!day) continue
    const ago = daysBetween(day, today)
    if (ago <= 0) gToday.tasks.push(t)
    else if (ago === 1) gYesterday.tasks.push(t)
    else if (ago < 7) gWeek.tasks.push(t)
    else if (ago < 31) gMonth.tasks.push(t)
    else gEarlier.tasks.push(t)
  }
  for (const g of groups) g.tasks.sort((a, b) => (closedAt(a) < closedAt(b) ? 1 : -1))
  return groups
}

/** How many tasks were completed (not cancelled) in the last 7 days, including today. */
export function countCompletedThisWeek(tasks, today) {
  return tasks.filter((t) => t.completed && t.completedAt && daysBetween(closedDay(t), today) < 7).length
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
    if (!isOpen(t)) continue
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
