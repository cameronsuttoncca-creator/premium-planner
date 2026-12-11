// Books (Step 84): a simple reading list. Each book is Want to read, Reading or Finished,
// with an optional % read, a 1–5 star rating once finished, the day you finished it and a note.
// A yearly goal counts the books finished in that year.

import { isValidDateKey } from './dates'
import { searchWords, simplify } from './search'
import { makeId } from './tasks'

export const BOOK_STATUSES = [
  { id: 'reading', label: 'Reading' },
  { id: 'want', label: 'Want to read' },
  { id: 'finished', label: 'Finished' },
]
const STATUS_IDS = BOOK_STATUSES.map((s) => s.id)

const text = (v) => (typeof v === 'string' ? v : '')
const whole = (v, lo, hi) => {
  const n = Math.round(Number(v))
  return Number.isFinite(n) && v !== '' && v !== null ? Math.min(hi, Math.max(lo, n)) : null
}

/** Clean the form's fields into a book's fields (title is required, checked by the form). */
function bookFields(fields, today) {
  const status = STATUS_IDS.includes(fields.status) ? fields.status : 'want'
  const finished = status === 'finished'
  return {
    title: text(fields.title).trim(),
    author: text(fields.author).trim(),
    status,
    // % read only means something while reading; a finished book is 100%.
    progress: status === 'reading' ? whole(fields.progress, 0, 100) : finished ? 100 : null,
    rating: finished ? whole(fields.rating, 1, 5) : null,
    finishedOn: finished ? (isValidDateKey(fields.finishedOn) ? fields.finishedOn : today) : null,
    notes: text(fields.notes).trim(),
  }
}

export function createBook(fields = {}, today) {
  return { id: `book-${makeId()}`, ...bookFields(fields, today), createdAt: new Date().toISOString() }
}

export function updateBook(book, fields, today) {
  return { ...book, ...bookFields({ ...book, ...fields }, today) }
}

/** Check and clean a saved book; null if it isn't one. */
export function normalizeBook(raw) {
  if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string' || !raw.id || !text(raw.title).trim()) return null
  const clean = bookFields(raw, null)
  return {
    id: raw.id,
    ...clean,
    finishedOn: clean.status === 'finished' && isValidDateKey(raw.finishedOn) ? raw.finishedOn : null,
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : new Date(0).toISOString(),
  }
}

/** The saved Books section: { items, goals: { '2026': 12 } }. */
export function normalizeBooks(raw) {
  const r = raw && typeof raw === 'object' ? raw : {}
  const seen = new Set()
  const items = []
  for (const b of Array.isArray(r.items) ? r.items : []) {
    const clean = normalizeBook(b)
    if (clean && !seen.has(clean.id)) {
      seen.add(clean.id)
      items.push(clean)
    }
  }
  const goals = {}
  for (const [year, n] of Object.entries(r.goals && typeof r.goals === 'object' ? r.goals : {})) {
    const goal = Number(n) >= 1 ? whole(n, 1, 999) : null
    if (/^\d{4}$/.test(year) && goal) goals[year] = goal
  }
  return { items, goals }
}

/** Reading first (most read first), then finished (newest first), then want to read (oldest added first). */
export function sortBooks(books) {
  const rank = { reading: 0, finished: 1, want: 2 }
  return [...books].sort(
    (a, b) =>
      rank[a.status] - rank[b.status] ||
      (a.status === 'reading' ? (b.progress ?? 0) - (a.progress ?? 0) : 0) ||
      (a.status === 'finished' ? (b.finishedOn ?? '').localeCompare(a.finishedOn ?? '') : 0) ||
      a.createdAt.localeCompare(b.createdAt) ||
      a.title.localeCompare(b.title),
  )
}

/** The books for a tab ('all' or a status) whose title, author or note matches every word searched. */
export function filterBooks(books, status = 'all', query = '') {
  const words = searchWords(query)
  return books.filter((b) => {
    if (status !== 'all' && b.status !== status) return false
    const hay = simplify(`${b.title} ${b.author} ${b.notes}`)
    return words.every((w) => hay.includes(w))
  })
}

export function bookCounts(books) {
  const c = { all: books.length, reading: 0, want: 0, finished: 0 }
  for (const b of books) c[b.status] += 1
  return c
}

/**
 * The side card: books finished this year against the goal, what's left and how long is left,
 * the average rating of rated books and the most-read authors (2 or more finished books).
 */
export function bookYear(books, goals, today) {
  const year = today.slice(0, 4)
  const finished = books.filter((b) => b.status === 'finished' && b.finishedOn?.startsWith(year))
  const goal = goals[year] ?? null
  const rated = books.filter((b) => b.status === 'finished' && b.rating)
  const avgRating = rated.length ? Math.round((rated.reduce((n, b) => n + b.rating, 0) / rated.length) * 10) / 10 : null
  const byAuthor = new Map()
  for (const b of books) if (b.status === 'finished' && b.author) byAuthor.set(b.author, (byAuthor.get(b.author) ?? 0) + 1)
  const topAuthors = [...byAuthor]
    .filter(([, n]) => n >= 2)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 3)
    .map(([name, n]) => ({ name, count: n }))
  const end = new Date(Number(year), 11, 31)
  const now = new Date(Number(year), Number(today.slice(5, 7)) - 1, Number(today.slice(8, 10)))
  const daysLeft = Math.round((end - now) / 86400000)
  return {
    year,
    done: finished.length,
    goal,
    toGo: goal ? Math.max(0, goal - finished.length) : null,
    percent: goal ? Math.min(100, Math.round((finished.length / goal) * 100)) : null,
    daysLeft,
    reading: books.filter((b) => b.status === 'reading').length,
    avgRating,
    topAuthors,
  }
}
