// Rules for Search and the category filter.

import { closedAt, compareTasks, isOpen } from './tasks'

/** Lowercase and remove accents, so "Café" matches "cafe". */
export function simplify(text) {
  return String(text ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
}

/** The words of a search, e.g. "  pay  AMEX " → ["pay", "amex"]. */
export function searchWords(query) {
  return simplify(query).split(/\s+/).filter(Boolean)
}

/** Does a task match? Every word must appear somewhere in its title, notes or subtask steps. */
export function matchesSearch(task, words) {
  if (words.length === 0) return false
  const haystack = simplify([task.title, task.notes, ...(task.subtasks ?? []).map((s) => s.title)].join('\n'))
  return words.every((w) => haystack.includes(w))
}

/** Does a task pass the category filter? 'all' lets everything through. */
export function matchesCategory(task, filter) {
  return !filter || filter === 'all' || task.category === filter
}

/**
 * Search results: { open, closed }.
 * Open tasks first (earliest due date first, undated last), then completed &
 * cancelled ones (most recently closed first).
 */
export function searchTasks(tasks, query, categoryFilter = 'all') {
  const words = searchWords(query)
  const found = tasks.filter((t) => matchesCategory(t, categoryFilter) && matchesSearch(t, words))
  const open = found.filter(isOpen).sort((a, b) => {
    if (a.dueDate === b.dueDate) return compareTasks(a, b)
    if (!a.dueDate) return 1
    if (!b.dueDate) return -1
    return a.dueDate < b.dueDate ? -1 : 1
  })
  const closed = found.filter((t) => !isOpen(t)).sort((a, b) => ((closedAt(a) ?? '') < (closedAt(b) ?? '') ? 1 : -1))
  return { open, closed }
}
