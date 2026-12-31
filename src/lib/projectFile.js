// Step 290: a project from a file, so sessions about your own home can be written out for you without being in the
// app's code. It is read and shown before anything changes, like the other imports.
//
// { "app": "premium-planner", "kind": "project",
//   "project": { "name": "Bedroom reset", "description": "…", "color": "#4fc4b8",
//                "sessions": [{ "title": "Clothes", "minutes": 90, "notes": "", "steps": ["Sort", "Hang"] }] } }

import { sessionTasks } from './ownPace'
import { createProject } from './projects'
import { isOpen } from './tasks'
import { normalizeDuration } from './time'

const text = (v, most) => (typeof v === 'string' ? v.trim().slice(0, most) : '')
const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase()

/** Read a project file → { name, description, color, sessions } or { error }. */
export function parseProjectFile(raw) {
  let file
  try {
    file = JSON.parse(raw)
  } catch {
    return { error: 'This file could not be read. Choose a project import (.json) file.' }
  }
  if (!file || file.app !== 'premium-planner' || file.kind !== 'project') return { error: 'This is not a Premium Planner project file.' }
  const p = file.project ?? {}
  const sessions = (Array.isArray(p.sessions) ? p.sessions : [])
    .filter((s) => s && text(s.title, 160))
    .map((s) => ({ title: text(s.title, 160), minutes: normalizeDuration(s.minutes), notes: text(s.notes, 2000), steps: (Array.isArray(s.steps) ? s.steps : []).map((x) => text(x, 200)).filter(Boolean) }))
  if (!text(p.name, 80) || !sessions.length) return { error: 'This file has no project with sessions in it.' }
  return { name: text(p.name, 80), description: text(p.description, 1000), color: p.color, sessions }
}

/**
 * What it would do now: { project (the one with that name, or null), add: [session], skipped: [title] }. A session the
 * project already has, done or not, is skipped, so bringing the same file in twice adds nothing.
 */
export function planProjectImport(data, file) {
  const project = data.projects.find((p) => same(p.name, file.name)) ?? null
  const have = project ? data.tasks.filter((t) => t.projectId === project.id && (isOpen(t) || t.completed)).map((t) => t.title) : []
  const add = file.sessions.filter((s) => !have.some((h) => same(h, s.title)))
  return { project, add, skipped: file.sessions.filter((s) => !add.includes(s)).map((s) => s.title) }
}

/** The planner with it brought in. A new project is one at your own pace; one you have keeps its settings. */
export function applyProjectImport(data, file, now = new Date()) {
  const { project, add } = planProjectImport(data, file)
  if (project && !add.length) return data
  const into = project ?? createProject({ ...file, ownPace: true }, now)
  return {
    ...data,
    projects: project ? data.projects : [...data.projects, into],
    tasks: [...data.tasks, ...sessionTasks(add, into.id, data.settings.defaultCategory, now)],
  }
}
