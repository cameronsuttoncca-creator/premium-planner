// The Learning & Education Center, Stage 3 (Step 111): the reading library and study notes.
//
// Added to data.learning:
//   sources     [{ id, code, type, title, authors, edition, publisher, year, isbn, format, location,
//                  subjectIds, status, totalPages, currentPage, startDate, doneDate,
//                  chapters: [{ id, num, title, startPage, endPage, topicId, done, doneOn }], notes, createdAt }]
//               Only your progress, page numbers and your own notes are kept — never a book's text.
//   readingLog  [{ id, sourceId, date, fromPage, toPage, minutes, note, createdAt }]
//   notes       [{ id, code, subjectId, topicId, sourceId, pages, title, layout: 'blocks' | 'cornell',
//                  blocks: [{ id, type, text, term, page, rows }], cues: [{ id, text }], summary, createdAt, updatedAt }]
//               Block types: h2, h3, text, def (term + text + page), key, table (rows of cells), quote.
//               In text, ==words== is a highlight and **words** is bold.
import { pruneImages } from './cardImages'
import { isValidDateKey, todayKey, addDays } from './dates'
import { makeId } from './tasks'
import { subjectOf, topicOf, topicCode, logSession } from './learning'

export const SOURCE_TYPES = ['textbook', 'article', 'guide', 'pdf']
export const SOURCE_TYPE_LABELS = { textbook: 'Textbook', article: 'Paper or article', guide: 'Study guide', pdf: 'Lecture notes or PDF' }
export const SOURCE_TYPE_PLURAL = { textbook: 'Textbooks', article: 'Papers', guide: 'Guides', pdf: 'PDFs & lectures' }
const TYPE_PREFIX = { textbook: 'TXT', article: 'ART', guide: 'GDE', pdf: 'PDF' }
export const FORMATS = ['print', 'pdf', 'ebook', 'web']
export const FORMAT_LABELS = { print: 'Print', pdf: 'PDF', ebook: 'E-book', web: 'Web' }
export const SOURCE_STATUSES = ['queued', 'reading', 'finished']
export const SOURCE_STATUS_LABELS = { queued: 'Queued', reading: 'Reading', finished: 'Finished' }
export const BLOCK_TYPES = ['text', 'h2', 'h3', 'def', 'key', 'table', 'quote', 'image']
export const BLOCK_LABELS = { text: 'Text', h2: 'Heading', h3: 'Subheading', def: 'Definition', key: 'Key point', table: 'Table', quote: 'Quote', image: 'Picture' }

const str = (v, max = 20000) => (typeof v === 'string' ? v.slice(0, max) : '')
const oneOf = (v, list, fallback) => (list.includes(v) ? v : fallback)
const dateOrNull = (v) => (isValidDateKey(v) ? v : null)
const pageOrNull = (v) => {
  const n = Math.round(Number(v))
  return v !== null && v !== '' && Number.isFinite(n) && n >= 0 && n < 100000 ? n : null
}
const stamp = (now) => (now instanceof Date ? now : new Date(now)).toISOString()
const pad = (n) => String(n).padStart(2, '0')

// ---------- Cleaning saved data ----------

function cleanChapters(list) {
  return (Array.isArray(list) ? list : [])
    .filter((c) => c && str(c.title).trim())
    .map((c, i) => ({
      id: str(c.id) || `ch-${i}`,
      num: str(String(c.num ?? i + 1), 12).trim() || String(i + 1),
      title: str(c.title, 300).trim(),
      startPage: pageOrNull(c.startPage),
      endPage: pageOrNull(c.endPage),
      topicId: typeof c.topicId === 'string' ? c.topicId : null,
      done: c.done === true,
      doneOn: c.done === true ? dateOrNull(c.doneOn) : null,
    }))
}

function cleanBlocks(list) {
  return (Array.isArray(list) ? list : [])
    .filter((b) => b && BLOCK_TYPES.includes(b.type) && (b.type !== 'image' || (typeof b.imageId === 'string' && b.imageId)))
    .map((b, i) => {
      const out = { id: str(b.id) || `blk-${i}`, type: b.type, text: str(b.text, b.type === 'image' ? 300 : 20000) }
      if (b.type === 'image') out.imageId = b.imageId // `text` is the caption
      if (b.type === 'def') {
        out.term = str(b.term, 300)
        out.page = str(String(b.page ?? ''), 20)
      }
      if (b.type === 'table') out.rows = (Array.isArray(b.rows) ? b.rows : []).slice(0, 60).map((r) => (Array.isArray(r) ? r : []).slice(0, 8).map((c) => str(c, 400)))
      return out
    })
}

/** Clean the Stage 3 parts of data.learning. Needs the ids of subjects and topics that exist. */
export function normalizeLibrary(raw, subIds, topicIds) {
  const sources = (Array.isArray(raw?.sources) ? raw.sources : [])
    .filter((s) => s && s.id && str(s.title).trim())
    .map((s) => {
      const totalPages = pageOrNull(s.totalPages)
      const chapters = cleanChapters(s.chapters).map((c) => (c.topicId && !topicIds.has(c.topicId) ? { ...c, topicId: null } : c))
      return {
        id: String(s.id),
        code: str(s.code, 12).toUpperCase().replace(/[^A-Z0-9-]/g, '') || 'SRC',
        type: oneOf(s.type, SOURCE_TYPES, 'textbook'),
        title: str(s.title, 300).trim(),
        authors: str(s.authors, 300),
        edition: str(s.edition, 60),
        publisher: str(s.publisher, 200),
        year: str(String(s.year ?? ''), 10),
        isbn: str(s.isbn, 30),
        format: oneOf(s.format, FORMATS, 'print'),
        location: str(s.location, 200),
        subjectIds: (Array.isArray(s.subjectIds) ? s.subjectIds : []).filter((id) => subIds.has(id)),
        status: oneOf(s.status, SOURCE_STATUSES, 'queued'),
        totalPages,
        currentPage: pageOrNull(s.currentPage),
        startDate: dateOrNull(s.startDate),
        doneDate: dateOrNull(s.doneDate),
        chapters,
        notes: str(s.notes, 4000),
        createdAt: typeof s.createdAt === 'string' ? s.createdAt : null,
      }
    })
  const sourceIds = new Set(sources.map((s) => s.id))
  const readingLog = (Array.isArray(raw?.readingLog) ? raw.readingLog : [])
    .filter((r) => r && r.id && sourceIds.has(r.sourceId) && isValidDateKey(r.date))
    .map((r) => ({ id: String(r.id), sourceId: r.sourceId, date: r.date, fromPage: pageOrNull(r.fromPage), toPage: pageOrNull(r.toPage), minutes: Math.max(0, Math.min(1440, Math.round(Number(r.minutes) || 0))), note: str(r.note, 600), createdAt: typeof r.createdAt === 'string' ? r.createdAt : null }))
  const notes = (Array.isArray(raw?.notes) ? raw.notes : [])
    .filter((n) => n && n.id && subIds.has(n.subjectId))
    .map((n) => ({
      id: String(n.id),
      code: str(n.code, 20) || 'N',
      subjectId: n.subjectId,
      topicId: topicIds.has(n.topicId) ? n.topicId : null,
      sourceId: sourceIds.has(n.sourceId) ? n.sourceId : null,
      pages: str(n.pages, 40),
      title: str(n.title, 200).trim() || 'Untitled note',
      layout: oneOf(n.layout, ['blocks', 'cornell'], 'blocks'),
      blocks: cleanBlocks(n.blocks),
      cues: (Array.isArray(n.cues) ? n.cues : []).filter((c) => c && str(c.text).trim()).map((c, i) => ({ id: str(c.id) || `cue-${i}`, text: str(c.text, 600) })),
      summary: str(n.summary, 4000),
      createdAt: typeof n.createdAt === 'string' ? n.createdAt : null,
      updatedAt: typeof n.updatedAt === 'string' ? n.updatedAt : null,
    }))
  return { sources, readingLog, notes }
}

// ---------- Looking things up ----------

export const sourceOf = (l, id) => (l.sources ?? []).find((s) => s.id === id) ?? null
export const noteOf = (l, id) => (l.notes ?? []).find((n) => n.id === id) ?? null

/** Page progress 0–100 (null when the length isn't known). */
export function sourcePct(s) {
  if (s.status === 'finished') return 100
  if (!s.totalPages) return s.chapters.length ? Math.round((s.chapters.filter((c) => c.done).length / s.chapters.length) * 100) : null
  return Math.max(0, Math.min(100, Math.round(((s.currentPage ?? 0) / s.totalPages) * 100)))
}

/** The chapter containing a page (by page ranges), else the first chapter not yet done. */
export function currentChapter(s) {
  if (!s.chapters.length) return null
  if (s.currentPage != null) {
    const hit = s.chapters.find((c) => c.startPage != null && c.endPage != null && s.currentPage >= c.startPage && s.currentPage <= c.endPage)
    if (hit) return hit
  }
  return s.chapters.find((c) => !c.done) ?? null
}

/** "Ch 7 of 29", "Ch 7 · Axial skeleton" style position text. */
export function positionText(s) {
  if (s.status === 'finished') return s.chapters.length ? `All ${s.chapters.length}` : s.totalPages ? `${s.totalPages} pp.` : '—'
  const ch = currentChapter(s)
  if (ch) return `Ch ${ch.num} of ${s.chapters.length}`
  return s.currentPage ? `p. ${s.currentPage}` : '—'
}

/** One-line citation: "Calder, R. & Osei, M. (2023). Title (4th ed.). Publisher." */
export function citation(s) {
  const bits = []
  if (s.authors) bits.push(s.authors.trim().replace(/\.?$/, '.'))
  if (s.year) bits.push(`(${s.year}).`)
  return { before: bits.join(' '), title: s.title, after: [s.edition ? `(${s.edition})` : '', s.publisher ? `${s.publisher}.` : ''].filter(Boolean).join(' ') }
}

export function sourcesFor(l, subjectId) {
  return (l.sources ?? []).filter((s) => s.subjectIds.includes(subjectId))
}
export function notesFor(l, { subjectId, topicId, sourceId } = {}) {
  return (l.notes ?? []).filter((n) => (!subjectId || n.subjectId === subjectId) && (!topicId || n.topicId === topicId) && (!sourceId || n.sourceId === sourceId))
}

/** A subject's notes in syllabus order (notes without a topic last), then by code. */
export function notesInOrder(l, subjectId, syllabusIds) {
  const pos = new Map(syllabusIds.map((id, i) => [id, i]))
  return notesFor(l, { subjectId }).sort((a, b) => (pos.get(a.topicId) ?? 9999) - (pos.get(b.topicId) ?? 9999) || a.code.localeCompare(b.code, undefined, { numeric: true }))
}

/** The definitions in a note: [{ term, text, page }]. */
export function definitions(note) {
  return note.blocks.filter((b) => b.type === 'def' && (b.term || b.text).trim()).map((b) => ({ id: b.id, term: b.term.trim(), text: b.text.trim(), page: b.page }))
}
/** Headings in a note, for the outline. */
export function outline(note) {
  return note.blocks.filter((b) => (b.type === 'h2' || b.type === 'h3') && b.text.trim()).map((b) => ({ id: b.id, level: b.type === 'h2' ? 1 : 2, text: b.text.trim() }))
}

/** Pages read per week for the last `count` weeks (from the reading log), oldest first. */
export function weeklyPages(l, now = new Date(), count = 12) {
  const today = todayKey(now)
  const [y, m, d] = today.split('-').map(Number)
  const dow = (new Date(y, m - 1, d).getDay() + 6) % 7
  const first = addDays(addDays(today, -dow), -7 * (count - 1))
  return Array.from({ length: count }, (_, i) => {
    const start = addDays(first, 7 * i)
    const end = addDays(start, 6)
    return { start, pages: (l.readingLog ?? []).filter((r) => r.date >= start && r.date <= end).reduce((a, r) => a + pagesIn(r), 0) }
  })
}
const pagesIn = (r) => (r.fromPage != null && r.toPage != null && r.toPage > r.fromPage ? r.toPage - r.fromPage : 0)

/** Reading figures: pages this week, this year, a day over 30 days. */
export function readingTotals(l, now = new Date()) {
  const today = todayKey(now)
  const [y, m, d] = today.split('-').map(Number)
  const dow = (new Date(y, m - 1, d).getDay() + 6) % 7
  const sum = (from) => (l.readingLog ?? []).filter((r) => r.date >= from && r.date <= today).reduce((a, r) => a + pagesIn(r), 0)
  const last30 = sum(addDays(today, -29))
  return { week: sum(addDays(today, -dow)), year: sum(`${today.slice(0, 4)}-01-01`), perDay: Math.round(last30 / 30), last30 }
}

/** The date you'd finish at your 30-day pace, or null. */
export function finishAtPace(l, s, now = new Date()) {
  if (s.status === 'finished' || !s.totalPages) return null
  const left = s.totalPages - (s.currentPage ?? 0)
  const per = (l.readingLog ?? []).filter((r) => r.sourceId === s.id && r.date >= addDays(todayKey(now), -29)).reduce((a, r) => a + pagesIn(r), 0) / 30
  if (left <= 0 || per <= 0) return null
  return addDays(todayKey(now), Math.ceil(left / per))
}

export function lastRead(l, sourceId) {
  return (l.readingLog ?? []).filter((r) => r.sourceId === sourceId).reduce((a, r) => (!a || r.date > a ? r.date : a), null)
}

// ---------- Changing sources ----------

function nextCode(list, prefix) {
  const n = 1 + Math.max(0, ...list.filter((x) => x.code.startsWith(`${prefix}-`)).map((x) => Number(x.code.split('-').pop()) || 0))
  return `${prefix}-${pad(n)}`
}

/** Add or change a source. Returns { learning, id }. */
export function saveSource(l, fields, now = new Date()) {
  const title = str(fields.title, 300).trim()
  if (!title) return { learning: l, id: fields.id ?? null }
  const sources = l.sources ?? []
  const old = fields.id ? sourceOf(l, fields.id) : null
  const type = oneOf(fields.type, SOURCE_TYPES, 'textbook')
  const clean = {
    type,
    title,
    authors: str(fields.authors, 300).trim(),
    edition: str(fields.edition, 60).trim(),
    publisher: str(fields.publisher, 200).trim(),
    year: str(String(fields.year ?? ''), 10).trim(),
    isbn: str(fields.isbn, 30).trim(),
    format: oneOf(fields.format, FORMATS, 'print'),
    location: str(fields.location, 200).trim(),
    subjectIds: (fields.subjectIds ?? []).filter((id) => subjectOf(l, id)),
    status: oneOf(fields.status, SOURCE_STATUSES, 'queued'),
    totalPages: pageOrNull(fields.totalPages),
    notes: str(fields.notes, 4000),
  }
  if (old) {
    const code = old.type === type ? old.code : nextCode(sources.filter((s) => s.id !== old.id), TYPE_PREFIX[type])
    const doneDate = clean.status === 'finished' ? (old.doneDate ?? todayKey(now)) : old.doneDate
    const startDate = clean.status !== 'queued' ? (old.startDate ?? todayKey(now)) : old.startDate
    return { learning: { ...l, sources: sources.map((s) => (s.id === old.id ? { ...s, ...clean, code, startDate, doneDate } : s)) }, id: old.id }
  }
  const id = makeId()
  const src = { id, code: nextCode(sources, TYPE_PREFIX[type]), ...clean, currentPage: null, startDate: clean.status !== 'queued' ? todayKey(now) : null, doneDate: clean.status === 'finished' ? todayKey(now) : null, chapters: [], createdAt: stamp(now) }
  return { learning: { ...l, sources: [...sources, src] }, id }
}

export function removeSource(l, id) {
  return {
    ...l,
    sources: (l.sources ?? []).filter((s) => s.id !== id),
    readingLog: (l.readingLog ?? []).filter((r) => r.sourceId !== id),
    notes: (l.notes ?? []).map((n) => (n.sourceId === id ? { ...n, sourceId: null } : n)),
  }
}

const patchSource = (l, id, fn) => ({ ...l, sources: (l.sources ?? []).map((s) => (s.id === id ? fn(s) : s)) })

/** Replace the chapter list. `chapters` are { id?, num, title, startPage, endPage, topicId, done }. */
export function setChapters(l, id, chapters, now = new Date()) {
  return patchSource(l, id, (s) => ({ ...s, chapters: cleanChapters(chapters.map((c, i) => ({ ...c, id: c.id || makeId(), doneOn: c.done ? (c.doneOn ?? todayKey(now)) : null, num: c.num || i + 1 }))) }))
}

/**
 * Read a pasted chapter list, one per line: "7 Axial skeleton 213-262", "Ch. 7: Axial skeleton, pp. 213–262",
 * or just a title. Returns [{ num, title, startPage, endPage }].
 */
export function parseChapterList(text) {
  const out = []
  for (const raw of String(text ?? '').split(/\r?\n/)) {
    let line = raw.trim()
    if (!line) continue
    let startPage = null
    let endPage = null
    const pages = line.match(/(?:pp?\.?\s*)?(\d{1,5})\s*[-–—]\s*(\d{1,5})\s*$/)
    if (pages) {
      startPage = Number(pages[1])
      endPage = Number(pages[2])
      line = line.slice(0, pages.index).replace(/[,;:\s]+$/, '')
    }
    let num = null
    const lead = line.match(/^(?:ch(?:apter)?\.?\s*)?(\d{1,3}[a-z]?|[ivxlc]+)[.):\s-]+\s*/i)
    if (lead && line.length > lead[0].length) {
      num = lead[1]
      line = line.slice(lead[0].length)
    }
    const title = line.trim()
    if (!title) continue
    out.push({ num: num ?? String(out.length + 1), title, startPage, endPage })
  }
  return out
}

export function toggleChapter(l, sourceId, chapterId, now = new Date()) {
  return patchSource(l, sourceId, (s) => ({ ...s, chapters: s.chapters.map((c) => (c.id === chapterId ? { ...c, done: !c.done, doneOn: !c.done ? todayKey(now) : null } : c)) }))
}

/**
 * Log reading: you're now on `toPage`. Records pages read since the last position, ticks chapters you've
 * passed, starts or finishes the source, and (when minutes are given) adds a study session for its subject.
 */
export function logReading(l, { sourceId, toPage, minutes = 0, note = '', date }, now = new Date()) {
  const s = sourceOf(l, sourceId)
  const to = pageOrNull(toPage)
  if (!s || to == null) return l
  const day = isValidDateKey(date) ? date : todayKey(now)
  const from = s.currentPage ?? (s.chapters[0]?.startPage != null ? s.chapters[0].startPage - 1 : 0)
  const mins = Math.max(0, Math.min(1440, Math.round(Number(minutes) || 0)))
  const entry = { id: makeId(), sourceId, date: day, fromPage: from, toPage: to, minutes: mins, note: str(note, 600).trim(), createdAt: stamp(now) }
  const finished = s.totalPages != null && to >= s.totalPages
  const chapters = s.chapters.map((c) => (!c.done && c.endPage != null && to >= c.endPage ? { ...c, done: true, doneOn: day } : c))
  let next = patchSource({ ...l, readingLog: [...(l.readingLog ?? []), entry] }, sourceId, (x) => ({
    ...x,
    currentPage: to,
    chapters,
    status: finished ? 'finished' : x.status === 'queued' ? 'reading' : x.status,
    startDate: x.startDate && x.startDate < day ? x.startDate : day,
    doneDate: finished ? (x.doneDate ?? day) : x.doneDate,
  }))
  const subjectId = s.subjectIds[0]
  if (mins > 0 && subjectId) {
    const ch = currentChapter({ ...s, currentPage: to, chapters })
    const topicId = ch?.topicId && topicOf(next, ch.topicId) ? ch.topicId : null
    next = logSession(next, { subjectId, topicId, date: day, minutes: mins, note: `Read ${s.code}${to > from ? ` pp. ${from + 1}–${to}` : ''}` }, now)
  }
  return next
}

export function removeReading(l, id) {
  return { ...l, readingLog: (l.readingLog ?? []).filter((r) => r.id !== id) }
}

// ---------- Changing notes ----------

const newBlock = (type) => {
  const b = { id: makeId(), type, text: '' }
  if (type === 'def') Object.assign(b, { term: '', page: '' })
  if (type === 'table') b.rows = [['', ''], ['', '']]
  return b
}
export { newBlock }

/** Add a note. Returns { learning, id }. Codes look like N-ANAT-12. */
export function addNote(l, { subjectId, topicId = null, sourceId = null, pages = '', title = '', layout = 'blocks' }, now = new Date()) {
  const sub = subjectOf(l, subjectId)
  if (!sub) return { learning: l, id: null }
  const notes = l.notes ?? []
  const prefix = `N-${sub.code}`
  const n = 1 + Math.max(0, ...notes.filter((x) => x.code.startsWith(`${prefix}-`)).map((x) => Number(x.code.split('-').pop()) || 0))
  const t = topicId ? topicOf(l, topicId) : null
  const id = makeId()
  const note = {
    id,
    code: `${prefix}-${pad(n)}`,
    subjectId,
    topicId: t && t.subjectId === subjectId ? t.id : null,
    sourceId: sourceOf(l, sourceId) ? sourceId : null,
    pages: str(pages, 40).trim(),
    title: str(title, 200).trim() || (t ? t.name : 'Untitled note'),
    layout: layout === 'cornell' ? 'cornell' : 'blocks',
    blocks: [newBlock('text')],
    cues: [],
    summary: '',
    createdAt: stamp(now),
    updatedAt: stamp(now),
  }
  return { learning: { ...l, notes: [...notes, note] }, id }
}

/** Replace a note's editable parts (title, links, layout, blocks, cues, summary). */
export function saveNote(l, id, patch, now = new Date()) {
  return pruneImages({
    ...l,
    notes: (l.notes ?? []).map((n) => {
      if (n.id !== id) return n
      const next = { ...n, ...patch }
      return {
        ...n,
        title: str(next.title, 200).trim() || 'Untitled note',
        topicId: next.topicId && topicOf(l, next.topicId)?.subjectId === n.subjectId ? next.topicId : null,
        sourceId: next.sourceId && sourceOf(l, next.sourceId) ? next.sourceId : null,
        pages: str(next.pages, 40).trim(),
        layout: next.layout === 'cornell' ? 'cornell' : 'blocks',
        blocks: cleanBlocks(next.blocks),
        cues: (next.cues ?? []).filter((c) => c && str(c.text).trim()).map((c) => ({ id: c.id || makeId(), text: str(c.text, 600) })),
        summary: str(next.summary, 4000),
        updatedAt: stamp(now),
      }
    }),
  })
}

export function removeNote(l, id) {
  return pruneImages({ ...l, notes: (l.notes ?? []).filter((n) => n.id !== id) })
}

/** Split text into plain, ==highlight== and **bold** pieces: [{ kind: 'text'|'mark'|'bold', text }]. */
export function richPieces(text) {
  const out = []
  const re = /==(.+?)==|\*\*(.+?)\*\*/g
  let at = 0
  let m
  while ((m = re.exec(String(text ?? '')))) {
    if (m.index > at) out.push({ kind: 'text', text: text.slice(at, m.index) })
    out.push(m[1] != null ? { kind: 'mark', text: m[1] } : { kind: 'bold', text: m[2] })
    at = m.index + m[0].length
  }
  if (at < String(text ?? '').length) out.push({ kind: 'text', text: String(text).slice(at) })
  return out
}

/** Search sources and notes (titles, authors, ISBN, note text, definitions). */
export function searchLibrary(l, words, hit) {
  const out = []
  for (const s of l.sources ?? []) if (hit(s.title, s.code, s.authors, s.isbn, s.publisher)) out.push({ kind: 'source', id: s.id, title: `${s.code} · ${s.title}`, sub: [s.authors, SOURCE_TYPE_LABELS[s.type]].filter(Boolean).join(' · ') })
  for (const n of l.notes ?? []) {
    const text = [n.title, n.code, n.summary, ...n.cues.map((c) => c.text), ...n.blocks.map((b) => [b.term, b.text, ...(b.rows ?? []).flat()].filter(Boolean).join(' '))]
    if (hit(...text)) {
      const t = n.topicId ? topicOf(l, n.topicId) : null
      out.push({ kind: 'note', id: n.id, title: `${n.code} · ${n.title}`, sub: `Note${t ? ` · ${topicCode(l, t)} ${t.name}` : ` · ${subjectOf(l, n.subjectId)?.name ?? ''}`}` })
    }
  }
  void words
  return out
}
