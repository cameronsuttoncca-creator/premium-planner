// Notes (Step 80): quick notes you jot down, each with an optional category,
// an optional day (so it also shows on that day in the Planner) and a pin.

import { isValidDateKey } from './dates'
import { simplify, searchWords } from './search'
import { makeId } from './tasks'

const text = (v) => (typeof v === 'string' ? v : '')
const stampOr = (v, fallback) => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? v : fallback)

/** A new note from the form fields. A note needs a title or some text. */
export function createNote(fields = {}, now = new Date()) {
  const stamp = now.toISOString()
  return {
    id: `note-${makeId()}`,
    title: text(fields.title).trim(),
    body: text(fields.body),
    category: typeof fields.category === 'string' && fields.category ? fields.category : null,
    day: isValidDateKey(fields.day) ? fields.day : null,
    pinned: fields.pinned === true,
    taskId: null,
    createdAt: stamp,
    updatedAt: stamp,
  }
}

/** A note with some fields changed; "updatedAt" moves on. */
export function updateNote(note, fields, now = new Date()) {
  const next = { ...note }
  if ('title' in fields) next.title = text(fields.title)
  if ('body' in fields) next.body = text(fields.body)
  if ('category' in fields) next.category = typeof fields.category === 'string' && fields.category ? fields.category : null
  if ('day' in fields) next.day = isValidDateKey(fields.day) ? fields.day : null
  if ('pinned' in fields) next.pinned = fields.pinned === true
  if ('taskId' in fields) next.taskId = typeof fields.taskId === 'string' && fields.taskId ? fields.taskId : null
  next.updatedAt = now.toISOString()
  return next
}

/** Check and clean a saved note; null if it isn't a note. */
export function normalizeNote(raw) {
  if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string' || !raw.id) return null
  const created = stampOr(raw.createdAt, new Date(0).toISOString())
  return {
    id: raw.id,
    title: text(raw.title),
    body: text(raw.body),
    category: typeof raw.category === 'string' && raw.category ? raw.category : null,
    day: isValidDateKey(raw.day) ? raw.day : null,
    pinned: raw.pinned === true,
    taskId: typeof raw.taskId === 'string' && raw.taskId ? raw.taskId : null,
    createdAt: created,
    updatedAt: stampOr(raw.updatedAt, created),
  }
}

/** What a note is called in lists: its title, else its first line, else "Untitled note". */
export function noteTitle(note) {
  if (note.title.trim()) return note.title.trim()
  const first = note.body.split('\n').find((l) => l.trim())
  return first ? first.trim().slice(0, 60) : 'Untitled note'
}

/** The first line of text under the title, for the list. */
export function notePreview(note) {
  const lines = note.body.split('\n').map((l) => l.trim()).filter(Boolean)
  // With no title, the first line is already the title.
  const rest = note.title.trim() ? lines : lines.slice(1)
  return rest[0] ?? ''
}

/** Pinned notes first, then the most recently edited. */
export function sortNotes(notes) {
  return [...notes].sort((a, b) => (a.pinned === b.pinned ? b.updatedAt.localeCompare(a.updatedAt) : a.pinned ? -1 : 1))
}

/** Notes matching a search (every word in the title or text) and a category ('all' = any). */
export function filterNotes(notes, query = '', category = 'all') {
  const words = searchWords(query)
  return notes.filter((n) => {
    if (category && category !== 'all' && n.category !== category) return false
    if (words.length === 0) return true
    const hay = simplify(`${n.title}\n${n.body}`)
    return words.every((w) => hay.includes(w))
  })
}

/** How many notes in each category, plus 'all'. */
export function noteCounts(notes) {
  const counts = { all: notes.length }
  for (const n of notes) if (n.category) counts[n.category] = (counts[n.category] ?? 0) + 1
  return counts
}

/** Notes grouped by their day: { '2026-12-14': [note, …] }, for the Planner. */
export function notesByDay(notes) {
  const out = {}
  for (const n of sortNotes(notes)) if (n.day) (out[n.day] ??= []).push(n)
  return out
}

/** The fields for a task made from a note: its title, its text as the task's notes, its day and category. */
export function noteToTaskFields(note) {
  return {
    title: noteTitle(note),
    notes: note.title.trim() ? note.body.trim() : note.body.split('\n').slice(1).join('\n').trim(),
    dueDate: note.day,
    ...(note.category ? { category: note.category } : {}),
  }
}
