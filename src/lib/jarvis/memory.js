// What you asked JARVIS to remember (Step 274): short facts, kept with your planner so every device knows them.
// Claude is given the list with every question; Settings → JARVIS shows it, and takes anything off it.

import { makeId } from '../tasks'

export const MOST_REMEMBERED = 40
const LONGEST = 200

/** [{ id, text, createdAt, updatedAt }], or null when there's nothing, so it's only saved once used. */
export function normalizeMemory(raw) {
  if (!Array.isArray(raw)) return null
  const seen = new Set()
  const list = raw
    .filter((m) => m && typeof m === 'object' && typeof m.id === 'string' && m.id && typeof m.text === 'string' && m.text.trim() && !seen.has(m.id) && seen.add(m.id))
    .map((m) => ({ id: m.id, text: m.text.trim().slice(0, LONGEST), createdAt: typeof m.createdAt === 'string' ? m.createdAt : '', updatedAt: typeof m.updatedAt === 'string' ? m.updatedAt : '' }))
  return list.length ? list.slice(-MOST_REMEMBERED) : null
}

export const memoryOf = (data) => data.jarvisMemory ?? []

export function remember(data, text, now = new Date()) {
  const at = now.toISOString()
  return { ...data, jarvisMemory: [...memoryOf(data), { id: makeId(), text: text.trim().slice(0, LONGEST), createdAt: at, updatedAt: at }].slice(-MOST_REMEMBERED) }
}

export function forget(data, ids) {
  const { jarvisMemory = [], ...others } = data
  const left = jarvisMemory.filter((m) => !ids.includes(m.id))
  return left.length ? { ...others, jarvisMemory: left } : others
}
