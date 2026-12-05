// Importing chores (Step 42). Chores aren't a new kind of item: daily ones become steps of
// a routine (e.g. "Daily chores"), and the rest become repeating tasks, usually in the
// Household category and counted "from when it's done". This file reads a chores import
// file and works out what it would add, before anything changes.
//
// The file looks like:
// { "app": "premium-planner", "kind": "chores",
//   "routines": [{ "name": "Daily chores", "timeOfDay": "any", "days": [0,1,2,3,4,5,6], "steps": ["Make bed"] }],
//   "tasks": [{ "title": "Laundry", "category": "household", "dueDate": "2026-12-10",
//               "repeat": { "unit": "week", "interval": 1, "fromDone": true }, "notes": "Best day: Thursday" }] }

import { isValidDateKey } from './dates'
import { normalizeRepeat } from './repeat'
import { createRoutine, editRoutine } from './routines'
import { createTask, isOpen } from './tasks'

const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase()
const text = (v) => (typeof v === 'string' ? v.trim() : '')

/** Read a chores import file. Returns { routines, tasks } or { error }. */
export function parseChoresFile(raw) {
  let file
  try {
    file = JSON.parse(raw)
  } catch {
    return { error: 'This file could not be read. Choose a chores import (.json) file.' }
  }
  if (!file || file.app !== 'premium-planner' || file.kind !== 'chores') {
    return { error: 'This is not a Premium Planner chores import file.' }
  }
  const routines = (Array.isArray(file.routines) ? file.routines : [])
    .filter((r) => r && text(r.name))
    .map((r) => ({
      name: text(r.name),
      timeOfDay: r.timeOfDay,
      days: r.days,
      steps: (Array.isArray(r.steps) ? r.steps : []).map(text).filter(Boolean),
    }))
  const tasks = (Array.isArray(file.tasks) ? file.tasks : [])
    .filter((t) => t && text(t.title))
    .map((t) => ({
      title: text(t.title),
      category: text(t.category),
      dueDate: isValidDateKey(t.dueDate) ? t.dueDate : null,
      repeat: normalizeRepeat(t.repeat),
      notes: text(t.notes),
    }))
  if (routines.length + tasks.length === 0) return { error: 'This file has no chores in it.' }
  return { routines, tasks }
}

/**
 * What an import would do, given the current data:
 * { routines: [{ entry, routine (existing or null), newSteps }], tasks: [entry], skipped: [title] }.
 * A routine with the same name gets only the steps it doesn't have yet. A chore that is
 * already an open task with the same title is skipped, so importing twice adds nothing.
 */
export function planChoresImport(data, file) {
  const routines = file.routines
    .map((entry) => {
      const routine = data.routines.find((r) => same(r.name, entry.name)) ?? null
      const have = routine ? routine.steps.map((s) => s.title) : []
      const newSteps = entry.steps.filter((t, i) => !have.some((h) => same(h, t)) && entry.steps.findIndex((x) => same(x, t)) === i)
      return { entry, routine, newSteps }
    })
    .filter((r) => !r.routine || r.newSteps.length > 0)
  const tasks = []
  const skipped = []
  for (const entry of file.tasks) {
    const exists = data.tasks.some((t) => isOpen(t) && same(t.title, entry.title)) || tasks.some((t) => same(t.title, entry.title))
    if (exists) skipped.push(entry.title)
    else tasks.push(entry)
  }
  return { routines, tasks, skipped }
}

/** Apply a planned import. Returns { routines, tasks }. An unknown category uses your default one. */
export function applyChoresImport(data, plan, now = new Date()) {
  const categoryIds = new Set(data.categories.map((c) => c.id))
  const fallback = data.settings.defaultCategory
  let routines = data.routines
  for (const { entry, routine, newSteps } of plan.routines) {
    if (routine) {
      routines = routines.map((r) =>
        r.id === routine.id ? editRoutine(r, { ...r, steps: [...r.steps, ...newSteps.map((title) => ({ title }))] }) : r,
      )
    } else {
      routines = [...routines, createRoutine({ ...entry, steps: newSteps.map((title) => ({ title })) }, now)]
    }
  }
  const added = plan.tasks.map((e) =>
    createTask({ title: e.title, notes: e.notes, dueDate: e.dueDate, repeat: e.repeat, category: categoryIds.has(e.category) ? e.category : fallback }, now),
  )
  return { routines, tasks: [...data.tasks, ...added] }
}
