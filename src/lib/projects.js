// Rules for projects: specific goals that several tasks work toward.
//
// A project is stored like:
// { id, name, color, description, targetDate, completed, completedAt, createdAt, updatedAt }
// and, for one done at your own pace (Step 290; the rules are in ownPace.js): ownPace, paused, startedOn and
// notes: [{ id, day, title, text }], each only there when used.
// A task joins a project through its `projectId` (or null for "No project").

import { normalizeStudy } from './study'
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

const text = (v) => (typeof v === 'string' ? v.trim() : '')

/** What only an own-pace project has (Step 290), cleaned; nothing when it isn't one and has no notes. */
export function ownPaceParts(raw) {
  const notes = (Array.isArray(raw.notes) ? raw.notes : [])
    .filter((n) => n && typeof n.id === 'string' && n.id && isValidDateKey(n.day) && text(n.text))
    .map((n) => ({ id: n.id, day: n.day, title: text(n.title), text: text(n.text) }))
  return {
    ...(raw.ownPace === true ? { ownPace: true } : {}),
    ...(raw.ownPace === true && raw.paused === true ? { paused: true } : {}),
    ...(isValidDateKey(raw.startedOn) ? { startedOn: raw.startedOn } : {}),
    ...(notes.length ? { notes } : {}),
  }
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
    ...(fields.ownPace === true ? { ownPace: true } : {}),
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
    ...ownPaceParts(raw),
  }
  const study = normalizeStudy(raw.study) // Step 217; storage.js moves it to the Air Force page (Step 225)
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

/** Projects sorted by name, paused ones last; active ones and completed ones separately. */
export function splitProjects(projects) {
  const byName = (a, b) => Boolean(a.paused) - Boolean(b.paused) || a.name.localeCompare(b.name)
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

/** A session you have begun: marked in progress, or with some of its steps ticked. */
export const isBegun = (t) => isOpen(t) && (t.status === 'in-progress' || (t.subtasks ?? []).some((s) => s.done))

/**
 * An own-pace project's sessions (Step 290): the ones begun, the ones with a day (soonest first) and the rest, in the
 * order they were planned. → { begun, dated, waiting, all }; `all` leaves out cancelled ones, so "3 of 10" can be said.
 */
export function sessionGroups(tasks, projectId) {
  const mine = tasks.filter((t) => t.projectId === projectId)
  const rest = mine.filter((t) => isOpen(t) && !isBegun(t))
  return {
    begun: mine.filter(isBegun),
    dated: rest.filter((t) => t.dueDate).sort((a, b) => (a.dueDate === b.dueDate ? compareTasks(a, b) : a.dueDate < b.dueDate ? -1 : 1)),
    waiting: rest.filter((t) => !t.dueDate),
    all: mine.filter((t) => t.status !== 'cancelled'),
  }
}

/** The session to do next: one you've begun, else the next one with a day, else the next in order. */
export function nextSession(tasks, projectId) {
  const { begun, dated, waiting } = sessionGroups(tasks, projectId)
  return begun[0] ?? dated[0] ?? waiting[0] ?? null
}

/** One line of the Projects table. */
export function projectRow(project, tasks, today) {
  return {
    project,
    ...projectProgress(tasks, project.id),
    late: tasks.filter((t) => t.projectId === project.id && isOpen(t) && t.dueDate && t.dueDate < today).length,
    next: project.ownPace ? nextSession(tasks, project.id) : nextInProject(tasks, project.id, today),
    daysLeft: project.targetDate ? daysBetween(today, project.targetDate) : null,
  }
}

/** Everything on the Projects page: active rows (soonest target first, no target last), finished ones and the figures. */
export function projectsOverview(projects, tasks, today) {
  const { active, done } = splitProjects(projects)
  const rows = active
    .map((p) => projectRow(p, tasks, today))
    .sort((a, b) => Boolean(a.project.paused) - Boolean(b.project.paused) || (a.project.targetDate ?? '9999').localeCompare(b.project.targetDate ?? '9999') || a.project.name.localeCompare(b.project.name))
  const finishedOn = (p) => (finishedDay(p) ?? '')
  const finished = done.map((p) => ({ ...projectRow(p, tasks, today), on: finishedOn(p) })).sort((a, b) => b.on.localeCompare(a.on))
  return {
    rows,
    finished,
    done: rows.reduce((n, r) => n + r.done, 0),
    total: rows.reduce((n, r) => n + r.total, 0),
    late: rows.reduce((n, r) => n + r.late, 0),
    lateIn: rows.filter((r) => r.late).map((r) => r.project.name),
    nextFinish: rows.find((r) => !r.project.ownPace && r.daysLeft != null && r.daysLeft >= 0) ?? null,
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
 * The days from today to a project's target date, laid out as a ruler (places are 0 to 100).
 * marks: up to 6 dates, evenly spaced; pins: the days with open tasks, named where there is room for it.
 * `perLetter`: how much of the ruler one letter of a name takes up (more in handwriting).
 * null when there is no road to show: no target date, or it is today or past.
 */
export function finishRuler(project, tasks, today, perLetter = 0.85) {
  const days = project.targetDate ? daysBetween(today, project.targetDate) : 0
  if (days < 1) return null
  const at = (day) => (daysBetween(today, day) / days) * 100
  const steps = Math.min(5, days)
  const marks = [...new Set(Array.from({ length: steps + 1 }, (_, i) => addDays(today, Math.round((i * days) / steps))))].map((day) => ({ day, at: at(day) }))
  const byDay = {}
  for (const t of tasks) if (t.projectId === project.id && isOpen(t) && t.dueDate >= today && t.dueDate <= project.targetDate) (byDay[t.dueDate] ??= []).push(t.title)
  let room = 0 // where the last name ends
  const pins = Object.keys(byDay)
    .sort()
    .map((day) => {
      const titles = byDay[day]
      const text = titles.length > 1 ? `${titles.length} tasks` : titles[0].length > 24 ? `${titles[0].slice(0, 23).trimEnd()}…` : titles[0]
      const end = at(day) + text.length * perLetter + 2
      const fits = at(day) >= room && end <= 96
      if (fits) room = end
      return { day, at: at(day), titles, label: fits ? text : null }
    })
  return { days, marks, pins }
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
