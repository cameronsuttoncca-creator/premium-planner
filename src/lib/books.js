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

/** An ISBN-10 or ISBN-13 with only its digits (and a final X), or '' (Step 90). */
export function cleanIsbn(v) {
  const s = text(v).replace(/[^0-9Xx]/g, '').toUpperCase()
  return /^(\d{9}[\dX]|\d{13})$/.test(s) ? s : ''
}

/** The most a chosen cover picture may weigh, as text. The app shrinks a photo well below this first. */
export const MAX_COVER = 80_000
export const isCoverPicture = (v) => typeof v === 'string' && v.length <= MAX_COVER && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(v)

/** Clean the form's fields into a book's fields (title is required, checked by the form). */
export function bookFields(fields, today) {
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
    isbn: cleanIsbn(fields.isbn),
    cover: isCoverPicture(fields.cover) ? fields.cover : null, // a picture you chose yourself (Step 231)
    // For What to read next (Step 282): its genre and length, and whether you said it isn't for you.
    genre: text(fields.genre).trim().slice(0, 40),
    pages: Number(fields.pages) >= 1 ? whole(fields.pages, 1, 9999) : null,
    skip: fields.skip === true,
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
  // Days you read (updated a book's progress or finished one), for a Reading habit (Step 126).
  const days = [...new Set((Array.isArray(r.days) ? r.days : []).filter(isValidDateKey))].sort().slice(-800)
  return { items, goals, days }
}

/** Add today to the reading days when a book's progress moved or it was finished (Step 126). */
export function noteReadingDay(books, before, after, today) {
  const read = after && (after.progress !== (before?.progress ?? null) || (after.status === 'finished' && before?.status !== 'finished'))
  if (!read || (after.status === 'want')) return books
  const days = books.days ?? []
  return days.includes(today) ? books : { ...books, days: [...days, today] }
}

/** The genres on your books, most used first. */
export function bookGenres(items) {
  const n = new Map()
  for (const b of items) if (b.genre) n.set(b.genre, (n.get(b.genre) ?? 0) + 1)
  return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([g]) => g)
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

// ---------- Importing books from a file (Step 89) ----------

const bookKey = (title, author) => `${simplify(title).replace(/\s+/g, ' ').trim()}|${simplify(author).replace(/\s+/g, ' ').trim()}`

/**
 * Read a books import file: { app: 'premium-planner', kind: 'books', books: [{ title, author, status,
 * progress, rating, finishedOn, notes, isbn, genre, pages, skip, addedOn }], goals: { '2026': 15 } }.
 * Returns { books, goals } or { error }. A finished book with no finish date keeps no date.
 */
export function parseBooksFile(raw) {
  let file
  try {
    file = JSON.parse(raw)
  } catch {
    return { error: 'This file could not be read. Choose a books import (.json) file.' }
  }
  if (!file || file.app !== 'premium-planner' || file.kind !== 'books') return { error: 'This is not a Premium Planner books import file.' }
  const seen = new Set()
  const books = []
  for (const b of Array.isArray(file.books) ? file.books : []) {
    if (!b || !text(b.title).trim()) continue
    const fields = bookFields(b, null)
    const key = bookKey(fields.title, fields.author)
    if (seen.has(key)) continue
    seen.add(key)
    // `said`: the file's own words, for updating a book you already have.
    books.push({ ...fields, said: b, addedOn: isValidDateKey(b.addedOn) ? b.addedOn : null })
  }
  const goals = normalizeBooks({ goals: file.goals }).goals
  if (!books.length && !Object.keys(goals).length) return { error: 'This file has nothing to import.' }
  return { books, goals }
}

const ORDER = ['want', 'reading', 'finished']
/**
 * Step 188: what a file changes on a book you already have: only what it says something about (an
 * empty box says nothing), and it never takes a book back from Finished to Reading or Want to read.
 */
function changesFor(book, entry) {
  const said = entry.said ?? entry
  const out = {}
  if (STATUS_IDS.includes(said.status)) out.status = said.status
  if (whole(said.progress, 0, 100) != null) out.progress = said.progress
  if (whole(said.rating, 1, 5) != null) out.rating = said.rating
  if (isValidDateKey(said.finishedOn)) out.finishedOn = said.finishedOn
  if (text(said.notes).trim()) out.notes = said.notes
  if (cleanIsbn(said.isbn)) out.isbn = said.isbn
  if (text(said.genre).trim()) out.genre = said.genre
  if (Number(said.pages) >= 1) out.pages = said.pages
  if (said.skip === true) out.skip = true
  if (ORDER.indexOf(out.status ?? book.status) < ORDER.indexOf(book.status)) {
    delete out.status
    delete out.progress
  }
  return out
}

/** What an import would do: { add, update: [{ entry, book }], goals }. A book with the same title and author is updated. */
export function planBooksImport(current, file) {
  const byKey = new Map(current.items.map((b) => [bookKey(b.title, b.author), b]))
  const add = []
  const update = []
  for (const entry of file.books) {
    const book = byKey.get(bookKey(entry.title, entry.author))
    if (book) update.push({ entry, book })
    else add.push(entry)
  }
  return { add, update, goals: file.goals }
}

/** Apply a planned import. Nothing is removed; the file's goals replace those years' goals. */
export function applyBooksImport(current, plan, now = new Date()) {
  const changes = new Map(plan.update.map(({ entry, book }) => [book.id, entry]))
  const fieldsOf = (entry) => {
    const fields = { ...entry }
    delete fields.addedOn
    delete fields.said
    return fields
  }
  // An updated book keeps the title and author as spelled in the app, and everything the file leaves out.
  const items = current.items.map((b) => (changes.has(b.id) ? { ...b, ...bookFields({ ...b, ...changesFor(b, changes.get(b.id)) }, null) } : b))
  const added = plan.add.map((e) => ({
    id: `book-${makeId()}`,
    ...bookFields(fieldsOf(e), null),
    createdAt: e.addedOn ? `${e.addedOn}T12:00:00.000Z` : now.toISOString(),
  }))
  return { ...current, items: [...items, ...added], goals: { ...current.goals, ...plan.goals } }
}

// ---------- Book covers from Open Library (Step 90, reworked in Step 231) ----------
// The viewer's browser asks Open Library (a free public book catalogue) for covers. Open Library only
// gives out 100 pictures by ISBN every 5 minutes, but any number by its own cover id, so a book is
// looked up once for that id, which is remembered on this device.

export const COVER_HOST = 'https://covers.openlibrary.org'
export const SEARCH_URL = 'https://openlibrary.org/search.json'
/** A book with no cover found is looked up again after this many days: Open Library keeps growing. */
export const COVER_RETRY_DAYS = 14

/** The cover picture for an ISBN or an Open Library cover id; size 'S' | 'M' | 'L'. */
export const isbnCoverUrl = (isbn, size = 'M') => `${COVER_HOST}/b/isbn/${isbn}-${size}.jpg?default=false`
export const idCoverUrl = (id, size = 'M') => `${COVER_HOST}/b/id/${id}-${size}.jpg`

/** The key a looked-up cover is remembered under. */
export const coverKey = (book) => (book.isbn ? `isbn:${book.isbn}` : bookKey(book.title, book.author))

const search = (fields) => `${SEARCH_URL}?${new URLSearchParams({ ...fields, limit: '10', fields: 'cover_i,editions,editions.cover_i' })}`

/** Where to look for a book's cover by its ISBN: the edition itself is first in the answer. */
export const isbnSearchUrl = (isbn) => search({ q: `isbn:${isbn}` })

/**
 * The searches for a book by name, best first: its title (without a "(Series, #1)" part) and author, then
 * without the subtitle. The author is only the first one, written "First Last".
 */
export function coverSearchUrls(book) {
  const title = book.title.replace(/\s*\([^)]*#\s*\d[^)]*\)\s*$/, '').trim()
  const short = title.split(/\s*(?::|\s[–—-]\s)\s*/)[0].trim()
  const parts = (book.author ?? '').split(/\s*(?:;|&|\band\b)\s*/i)[0].split(/\s*,\s*/)
  const author = (parts.length === 2 && !/\s/.test(parts[0]) ? `${parts[1]} ${parts[0]}` : parts[0]).trim() // "Last, First" is one person
  const by = author ? { author } : {}
  return [...new Set([search({ title, ...by }), ...(short && short !== title && author ? [search({ title: short, ...by })] : [])])]
}

/** The first cover id in a search answer (the matching edition's own before the book's), or 0 when there isn't one. */
export function coverIdFrom(json) {
  const good = (id) => Number.isInteger(id) && id > 0
  for (const doc of Array.isArray(json?.docs) ? json.docs : []) {
    const id = [doc?.editions?.docs?.[0]?.cover_i, doc?.cover_i].find(good)
    if (id) return id
  }
  return 0
}

/**
 * What the device remembers for a book: a cover id, or a miss as minus the day it was looked up. Returns the id,
 * 0 for a miss that still counts, or null when it should be looked up (again). An older version's 0 is looked up again.
 */
export function rememberedCover(value, day) {
  if (Number.isInteger(value) && value > 0) return value
  return Number.isInteger(value) && value < 0 && day + value < COVER_RETRY_DAYS ? 0 : null
}

export const COVER_TONES = ['#14213d', '#3b4d75', '#86672f', '#2f6b4f', '#8a4b3c', '#55678f', '#a07a3f', '#4f6b5f']
/** A steady colour for a book with no cover, picked from its title. */
export function coverTone(title, tones) {
  const n = [...title].reduce((a, c) => a + c.charCodeAt(0), 0)
  return tones[n % tones.length]
}
