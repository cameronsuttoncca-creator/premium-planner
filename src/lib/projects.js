// Rules for projects: specific goals that several tasks work toward.
//
// A project is stored like:
// { id, name, color, description, targetDate, completed, completedAt, createdAt, updatedAt }
// A task joins a project through its `projectId` (or null for "No project").

import { newStudy, normalizeStudy } from './study'
import { addDays, daysBetween, isValidDateKey, toDateKey } from './dates'
import { closedAt, closedDay, compareTasks, isOpen } from './tasks'
import { countdownGroups } from './upcoming'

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
    ...(fields.study ? { study: newStudy() } : {}),
  }
}

/** Check one project read from storage or a backup. Returns a clean project or null. */
export function normalizeProject(raw) {
  if (!raw || typeof raw !== 'object') return null
  if (typeof raw.id !== 'string' || !raw.id) return null
  if (typeof raw.name !== 'string' || !raw.name.trim()) return null
  const now = new Date().toISOString()
  const project = {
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
  const study = normalizeStudy(raw.study) // Step 217
  if (study) project.study = study
  const day = finishedDay(isValidDateKey(raw.completedOn) ? { ...project, completedOn: raw.completedOn } : project)
  return isValidDateKey(day) ? { ...project, completedOn: day } : project
}

/** The day a project was finished, or null. Kept with it (Step 216), so it doesn't move in another time zone. */
export function finishedDay(project) {
  if (!project.completed || !project.completedAt) return null
  return project.completedOn ?? toDateKey(new Date(project.completedAt))
}

/** Mark a project complete, or reopen it. */
export function toggleProject(project, now = new Date()) {
  const next = { ...project, completed: !project.completed, completedAt: project.completed ? null : now.toISOString(), updatedAt: now.toISOString() }
  if (next.completed) next.completedOn = toDateKey(now)
  else delete next.completedOn
  return next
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

/* ---------- Step 177 (PJ1): the Projects page and a project's page ---------- */

/** A project's open tasks as Late, Today, This week, Next week, Later and No date (empty groups left out). */
export function projectOpenGroups(tasks, projectId, today) {
  const mine = tasks.filter((t) => t.projectId === projectId)
  const [late, now, , noDate] = getProjectGroups(mine, projectId, today)
  return [{ ...late, label: 'Late' }, now, ...countdownGroups(mine, today), { ...noDate, label: 'No date' }].filter((g) => g.tasks.length)
}

/** The task to do next: the soonest from today on, else a late one, else one with no date. Waiting tasks come last. */
export function nextInProject(tasks, projectId, today) {
  const [late, now, ahead, noDate] = getProjectGroups(tasks, projectId, today)
  const inOrder = [now, ahead, late, noDate].flatMap((g) => g.tasks)
  return inOrder.find((t) => t.status !== 'waiting') ?? inOrder[0] ?? null
}

/** One line of the Projects table. */
export function projectRow(project, tasks, today) {
  return {
    project,
    ...projectProgress(tasks, project.id),
    late: tasks.filter((t) => t.projectId === project.id && isOpen(t) && t.dueDate && t.dueDate < today).length,
    next: nextInProject(tasks, project.id, today),
    daysLeft: project.targetDate ? daysBetween(today, project.targetDate) : null,
  }
}

/** Everything on the Projects page: active rows (soonest target first, no target last), finished ones and the figures. */
export function projectsOverview(projects, tasks, today) {
  const { active, done } = splitProjects(projects)
  const rows = active
    .map((p) => projectRow(p, tasks, today))
    .sort((a, b) => (a.project.targetDate ?? '9999').localeCompare(b.project.targetDate ?? '9999') || a.project.name.localeCompare(b.project.name))
  const finishedOn = (p) => (finishedDay(p) ?? '')
  const finished = done.map((p) => ({ ...projectRow(p, tasks, today), on: finishedOn(p) })).sort((a, b) => b.on.localeCompare(a.on))
  return {
    rows,
    finished,
    done: rows.reduce((n, r) => n + r.done, 0),
    total: rows.reduce((n, r) => n + r.total, 0),
    late: rows.reduce((n, r) => n + r.late, 0),
    lateIn: rows.filter((r) => r.late).map((r) => r.project.name),
    nextFinish: rows.find((r) => r.daysLeft != null && r.daysLeft >= 0) ?? null,
    finishedThisYear: finished.filter((r) => r.on.slice(0, 4) === today.slice(0, 4)),
  }
}

/**
 * Will it be done in time? Compares the tasks left with how many were finished in the last 14 days.
 * → { state: 'done'|'empty'|'ready'|'nodate'|'past'|'ontrack'|'behind', open, daysLeft, recent, perWeek }
 */
export function projectPace(project, tasks, today) {
  const { total, open } = projectProgress(tasks, project.id)
  const since = addDays(today, -13)
  const recent = tasks.filter((t) => t.projectId === project.id && t.completed && t.completedAt && closedDay(t) >= since).length
  const daysLeft = project.targetDate ? daysBetween(today, project.targetDate) : null
  const perWeek = daysLeft > 0 ? open / (daysLeft / 7) : open
  const state = project.completed
    ? 'done'
    : total === 0
      ? 'empty'
      : open === 0
        ? 'ready'
        : daysLeft == null
          ? 'nodate'
          : daysLeft < 0
            ? 'past'
            : recent / 2 >= perWeek
              ? 'ontrack'
              : 'behind'
  return { state, open, daysLeft, recent, perWeek }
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
