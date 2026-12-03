// Rules for projects: specific goals that several tasks work toward.
//
// A project is stored like:
// { id, name, color, description, targetDate, completed, completedAt, createdAt, updatedAt }
// A task joins a project through its `projectId` (or null for "No project").

import { isValidDateKey } from './dates'
import { closedAt, compareTasks, isOpen } from './tasks'

export const PROJECT_COLORS = ['#7db8ff', '#5fd47f', '#a78bfa', '#ffa25e', '#f07fa6', '#4fc4b8', '#e6c14a', '#aab4c0']

/** The two projects every planner starts with (approved by Cameron). */
export const STARTER_PROJECTS = [
  { id: 'proj-air-force', name: 'Air Force Preparation', color: '#7db8ff' },
  { id: 'proj-finances', name: 'Personal Finances', color: '#5fd47f' },
]

function makeId() {
  if (globalThis.crypto?.randomUUID) return `proj-${crypto.randomUUID()}`
  return `proj-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}

export function starterProjects(now = new Date()) {
  const stamp = now.toISOString()
  return STARTER_PROJECTS.map((p) => ({
    ...p,
    description: '',
    targetDate: null,
    completed: false,
    completedAt: null,
    createdAt: stamp,
    updatedAt: stamp,
  }))
}

export function createProject(fields, now = new Date()) {
  const stamp = now.toISOString()
  return {
    id: makeId(),
    name: fields.name.trim(),
    color: PROJECT_COLORS.includes(fields.color) ? fields.color : PROJECT_COLORS[0],
    description: (fields.description ?? '').trim(),
    targetDate: isValidDateKey(fields.targetDate) ? fields.targetDate : null,
    completed: false,
    completedAt: null,
    createdAt: stamp,
    updatedAt: stamp,
  }
}

/** Check one project read from storage or a backup. Returns a clean project or null. */
export function normalizeProject(raw) {
  if (!raw || typeof raw !== 'object') return null
  if (typeof raw.id !== 'string' || !raw.id) return null
  if (typeof raw.name !== 'string' || !raw.name.trim()) return null
  const now = new Date().toISOString()
  return {
    id: raw.id,
    name: raw.name.trim(),
    color: PROJECT_COLORS.includes(raw.color) ? raw.color : PROJECT_COLORS[0],
    description: typeof raw.description === 'string' ? raw.description : '',
    targetDate: isValidDateKey(raw.targetDate) ? raw.targetDate : null,
    completed: raw.completed === true,
    completedAt: raw.completed === true && typeof raw.completedAt === 'string' ? raw.completedAt : null,
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : now,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : now,
  }
}

/** Projects sorted by name; active ones and completed ones separately. */
export function splitProjects(projects) {
  const byName = (a, b) => a.name.localeCompare(b.name)
  return {
    active: projects.filter((p) => !p.completed).sort(byName),
    done: projects.filter((p) => p.completed).sort(byName),
  }
}

/** Progress: completed tasks out of all tasks in the project (cancelled ones don't count). */
export function projectProgress(tasks, projectId) {
  const inProject = tasks.filter((t) => t.projectId === projectId && t.status !== 'cancelled')
  const done = inProject.filter((t) => t.completed).length
  return { done, total: inProject.length, open: inProject.length - done }
}

export function countOpenInProject(tasks, projectId) {
  return tasks.filter((t) => t.projectId === projectId && isOpen(t)).length
}

/** Groups for a project page: Overdue, Today, Upcoming, No due date, Completed. */
export function getProjectGroups(tasks, projectId, today) {
  const groups = [
    { id: 'overdue', label: 'Overdue', tone: 'danger', tasks: [] },
    { id: 'today', label: 'Today', tasks: [] },
    { id: 'upcoming', label: 'Upcoming', tasks: [] },
    { id: 'nodate', label: 'No due date', tasks: [] },
    { id: 'closed', label: 'Completed', tone: 'success', tasks: [] },
  ]
  const [gOverdue, gToday, gUpcoming, gNoDate, gClosed] = groups
  for (const t of tasks) {
    if (t.projectId !== projectId) continue
    if (!isOpen(t)) gClosed.tasks.push(t)
    else if (!t.dueDate) gNoDate.tasks.push(t)
    else if (t.dueDate < today) gOverdue.tasks.push(t)
    else if (t.dueDate === today) gToday.tasks.push(t)
    else gUpcoming.tasks.push(t)
  }
  const byDate = (a, b) => (a.dueDate === b.dueDate ? compareTasks(a, b) : a.dueDate < b.dueDate ? -1 : 1)
  gOverdue.tasks.sort(byDate)
  gToday.tasks.sort(compareTasks)
  gUpcoming.tasks.sort(byDate)
  gNoDate.tasks.sort(compareTasks)
  gClosed.tasks.sort((a, b) => ((closedAt(a) ?? '') < (closedAt(b) ?? '') ? 1 : -1))
  return groups
}

/**
 * Upgrade step for data saved before projects existed:
 * add the two starter projects and put tasks imported from the
 * spreadsheet's "Personal Finances" project into Personal Finances.
 */
export function migrateToProjects(tasks, now = new Date()) {
  const projects = starterProjects(now)
  const migrated = tasks.map((t) =>
    t.category === 'finance' && typeof t.notes === 'string' && t.notes.includes('From spreadsheet:')
      ? { ...t, projectId: 'proj-finances' }
      : t,
  )
  return { projects, tasks: migrated }
}
