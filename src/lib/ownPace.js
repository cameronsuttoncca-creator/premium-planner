// Step 290: projects done at your own pace (organizing a room, clearing a garage).
//
// A session is an ordinary task of the project: its steps, how long it takes, and a day only if you pick one. What
// makes the project different is one rule: nothing in it is ever late. A session whose day went by goes back to
// "Not scheduled", so no other page has to know about it.

import { addDays, isValidDateKey, toDateKey } from './dates'
import { isBegun, sessionGroups } from './projects'
import { closedDay, createTask, isOpen, makeId, subtaskProgress } from './tasks'
import { formatDuration } from './time'

export const ownPaceIds = (projects) => new Set(projects.filter((p) => p.ownPace).map((p) => p.id))

/** The project's status in words. Only Paused is something you set; the rest follows from what's been done. */
export function projectStatus(project, tasks) {
  if (project.completed) return 'Completed'
  if (project.paused) return 'Paused'
  const mine = tasks.filter((t) => t.projectId === project.id)
  return project.startedOn || mine.some((t) => t.completed || isBegun(t)) ? 'In progress' : 'Not started'
}

/**
 * Keep the one rule, whenever the planner changes and when a new day starts. A session whose day has passed loses its
 * day and time (a repeating one comes to today, as it can't be without a day), and a project that's been begun gets
 * the day it started. The same planner comes back when there is nothing to do.
 * (updatedAt stays as it was: nobody edited the task, so a real edit on another device still wins.)
 */
export function keepOwnPace(data, today) {
  const ids = ownPaceIds(data.projects)
  if (!ids.size) return data
  const missed = (t) => ids.has(t.projectId) && isOpen(t) && t.dueDate && t.dueDate < today
  const started = new Map()
  for (const p of data.projects) {
    if (!p.ownPace || p.startedOn) continue
    const mine = data.tasks.filter((t) => t.projectId === p.id)
    const days = mine.filter((t) => t.completed).map(closedDay).filter(isValidDateKey)
    if (mine.some(isBegun)) days.push(today)
    if (days.length) started.set(p.id, days.sort()[0])
  }
  const late = data.tasks.some(missed)
  if (!late && !started.size) return data
  return {
    ...data,
    ...(late ? { tasks: data.tasks.map((t) => (missed(t) ? (t.repeat ? { ...t, dueDate: today } : { ...t, dueDate: null, time: null }) : t)) } : {}),
    ...(started.size ? { projects: data.projects.map((p) => (started.has(p.id) ? { ...p, startedOn: started.get(p.id) } : p)) } : {}),
  }
}

/**
 * The tasks for the lists of things without a date. What waits in a project without a day stays on the project's page
 * (Step 292; before that, only an own-pace project's sessions did). One you've begun, or that waits on someone else, is
 * in use, so it's still on them, unless the project goes at your own pace.
 */
export function withoutWaiting(tasks, projects) {
  const easy = ownPaceIds(projects)
  const ids = new Set(projects.map((p) => p.id))
  const parked = (t) => !t.dueDate && isOpen(t) && ids.has(t.projectId) && (easy.has(t.projectId) || (t.status !== 'waiting' && !isBegun(t)))
  return tasks.some(parked) ? tasks.filter((t) => !parked(t)) : tasks
}

/** What there is to do next, for the figures: how long it takes and what's left of it. */
export function nextWords(task) {
  if (!task) return { big: '—', small: 'nothing left to do' }
  const steps = subtaskProgress(task)
  const left = isBegun(task) && steps?.total ? `${steps.total - steps.done} ${steps.total - steps.done === 1 ? 'step' : 'steps'} left: ` : ''
  return { big: task.duration ? formatDuration(task.duration) : 'Next up', small: `${left}${task.title}` }
}

/** Which one it is: { at: 2, of: 10 }, or null for a cancelled one. */
export function sessionPlace(tasks, task) {
  const { all } = sessionGroups(tasks, task.projectId)
  const i = all.findIndex((t) => t.id === task.id)
  return i < 0 ? null : { at: i + 1, of: all.length }
}

/** The days offered in a session's window: today, tomorrow and the Saturday after that. */
export function quickDays(today) {
  const [y, m, d] = today.split('-').map(Number)
  const ahead = (6 - new Date(y, m - 1, d).getDay() + 7) % 7
  return [
    { label: 'Today', day: today },
    { label: 'Tomorrow', day: addDays(today, 1) },
    { label: 'Saturday', day: addDays(today, ahead < 2 ? ahead + 7 : ahead) },
  ]
}

/** Give a session a day (and a time), or take them away. */
export function scheduleSession(tasks, id, day, time = null, now = new Date()) {
  return tasks.map((t) => (t.id === id && isOpen(t) && (t.dueDate !== day || t.time !== time) ? { ...t, dueDate: day, time: day ? time : null, updatedAt: now.toISOString() } : t))
}

/** Write a note on the project. */
export function addNote(project, { day, title = '', text }, now = new Date()) {
  if (!text?.trim()) return project
  const note = { id: makeId(), day: isValidDateKey(day) ? day : toDateKey(now), title: title.trim(), text: text.trim() }
  return { ...project, notes: [...(project.notes ?? []), note], updatedAt: now.toISOString() }
}

/** Change a note's words; with none left, it goes. */
export function editNote(project, id, text, now = new Date()) {
  const notes = (project.notes ?? []).flatMap((n) => (n.id !== id ? [n] : text?.trim() ? [{ ...n, text: text.trim() }] : []))
  const next = { ...project, notes, updatedAt: now.toISOString() }
  if (!notes.length) delete next.notes
  return next
}

/** Newest first. */
export const notesNewest = (project) => [...(project.notes ?? [])].reverse().sort((a, b) => b.day.localeCompare(a.day))

/** Pause the project, or go on with it. */
export function setPaused(project, paused, now = new Date()) {
  const next = { ...project, updatedAt: now.toISOString() }
  if (paused) next.paused = true
  else delete next.paused
  return next
}

/** Tasks for a project's sessions: [{ title, minutes, steps }] → tasks with nothing ticked and no day. */
export const sessionTasks = (sessions, projectId, category, now = new Date()) =>
  sessions.map((s) => createTask({ title: s.title, duration: s.minutes, notes: s.notes, subtasks: s.steps.map((title) => ({ title })), projectId, category }, now))

/** One of your own projects as sessions, to start another from it. Cancelled ones are left out. */
export function sessionsOf(tasks, projectId) {
  const seen = new Set() // a repeating task leaves a copy each time it's done
  return sessionGroups(tasks, projectId)
    .all.filter((t) => !t.repeat || (!seen.has(t.title) && seen.add(t.title)))
    .map((t) => ({ title: t.title, minutes: t.duration, notes: t.notes, steps: t.subtasks.map((s) => s.title) }))
}
