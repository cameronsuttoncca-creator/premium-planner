// The Study page (Step 109): subjects, decks and flashcards reviewed with spaced repetition.
//
// Each card remembers how long until it should come back (`interval`, in days) and how easy it
// has been (`ease`). After each review you pick Again, Hard, Good or Easy:
// - Again: it comes back in a minute (later in the same session) and gets a little harder.
// - Hard: a little longer than last time. Good: last time × ease. Easy: longer still.
// Cards you have never reviewed are "new"; they count as due straight away.
import { makeId } from './tasks'

export const GRADES = ['again', 'hard', 'good', 'easy']
export const GRADE_LABELS = { again: 'Again', hard: 'Hard', good: 'Good', easy: 'Easy' }
/** A card counts as "known" once it isn't due again for a week or more. */
export const KNOWN_DAYS = 7
const MINUTE = 60 * 1000
const DAY = 24 * 60 * MINUTE
const START_EASE = 2.5
const MIN_EASE = 1.3

/** Colours offered for subjects (and used for the starting ones). */
export const SUBJECT_COLORS = ['#8a5a2b', '#a0522d', '#6b4c9a', '#2f6b4f', '#2b5ea8', '#14213d', '#b4232f', '#0f7c7c', '#b08d57', '#5f5a50']

/** The subjects the page starts with (each with a "General" deck). */
export const STARTING_SUBJECTS = ['History', 'Ancient History', 'Mythology', 'Biology', 'Chemistry', 'Math', 'Anatomy & Physiology', 'Medicine']

const text = (v, max = 4000) => (typeof v === 'string' ? v.slice(0, max) : '')
const isColor = (c) => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c)
const isIso = (v) => typeof v === 'string' && !Number.isNaN(Date.parse(v))
const num = (v, min, max, fallback) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Math.min(max, Math.max(min, Number(v))) : fallback)
const dayKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const endOfDay = (now) => new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999)

export function startingStudy() {
  const subjects = STARTING_SUBJECTS.map((name, i) => ({ id: `sub-${i + 1}`, name, color: SUBJECT_COLORS[i] }))
  const decks = subjects.map((s) => ({ id: `deck-${s.id.slice(4)}`, subjectId: s.id, name: 'General' }))
  return { subjects, decks, cards: [], log: {} }
}

function normalizeCard(c, deckIds) {
  if (!c || typeof c !== 'object' || typeof c.id !== 'string' || !deckIds.has(c.deckId)) return null
  const front = text(c.front).trim()
  const back = text(c.back).trim()
  if (!front && !back) return null
  return {
    id: c.id,
    deckId: c.deckId,
    front,
    back,
    createdAt: isIso(c.createdAt) ? c.createdAt : new Date(0).toISOString(),
    due: isIso(c.due) ? c.due : null,
    interval: num(c.interval, 0, 36500, 0),
    ease: num(c.ease, MIN_EASE, 5, START_EASE),
    reps: Math.round(num(c.reps, 0, 1e6, 0)),
    lapses: Math.round(num(c.lapses, 0, 1e6, 0)),
  }
}

/** Clean up saved study data. Nothing saved yet → the starting subjects. */
export function normalizeStudy(raw) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.subjects)) return startingStudy()
  const subjects = []
  for (const s of raw.subjects) {
    if (!s || typeof s.id !== 'string' || subjects.some((x) => x.id === s.id)) continue
    const name = text(s.name, 80).trim()
    if (name) subjects.push({ id: s.id, name, color: isColor(s.color) ? s.color : SUBJECT_COLORS[subjects.length % SUBJECT_COLORS.length] })
  }
  const subjectIds = new Set(subjects.map((s) => s.id))
  const decks = []
  for (const d of Array.isArray(raw.decks) ? raw.decks : []) {
    if (!d || typeof d.id !== 'string' || !subjectIds.has(d.subjectId) || decks.some((x) => x.id === d.id)) continue
    const name = text(d.name, 80).trim()
    if (name) decks.push({ id: d.id, subjectId: d.subjectId, name })
  }
  const deckIds = new Set(decks.map((d) => d.id))
  const cards = []
  const seen = new Set()
  for (const c of Array.isArray(raw.cards) ? raw.cards : []) {
    const clean = normalizeCard(c, deckIds)
    if (clean && !seen.has(clean.id)) {
      seen.add(clean.id)
      cards.push(clean)
    }
  }
  const log = {}
  for (const [k, v] of Object.entries(raw.log && typeof raw.log === 'object' ? raw.log : {})) {
    const n = Math.round(Number(v && typeof v === 'object' ? v.n : v))
    if (/^\d{4}-\d{2}-\d{2}$/.test(k) && n > 0) log[k] = { n, right: Math.min(n, Math.max(0, Math.round(Number(v?.right ?? 0)) || 0)) }
  }
  return { subjects, decks, cards, log }
}

// ---------- Making and changing ----------

export function newCard(deckId, front, back, now = new Date()) {
  return { id: `card-${makeId()}`, deckId, front: text(front).trim(), back: text(back).trim(), createdAt: now.toISOString(), due: null, interval: 0, ease: START_EASE, reps: 0, lapses: 0 }
}
export const newSubject = (name, color) => ({ id: `sub-${makeId()}`, name: text(name, 80).trim(), color: isColor(color) ? color : SUBJECT_COLORS[0] })
export const newDeck = (subjectId, name) => ({ id: `deck-${makeId()}`, subjectId, name: text(name, 80).trim() })

/** Remove a subject with its decks and cards. */
export function removeSubject(study, id) {
  const deckIds = new Set(study.decks.filter((d) => d.subjectId === id).map((d) => d.id))
  return { ...study, subjects: study.subjects.filter((s) => s.id !== id), decks: study.decks.filter((d) => !deckIds.has(d.id)), cards: study.cards.filter((c) => !deckIds.has(c.deckId)) }
}
export const removeDeck = (study, id) => ({ ...study, decks: study.decks.filter((d) => d.id !== id), cards: study.cards.filter((c) => c.deckId !== id) })

// ---------- Spaced repetition ----------

/** What a grade would do to a card: { interval (days), ease, dueMs (from now) }. */
function schedule(card, grade) {
  const i = card.interval
  if (grade === 'again') return { interval: 0, ease: Math.max(MIN_EASE, card.ease - 0.2), dueMs: MINUTE }
  if (grade === 'hard') {
    const interval = Math.max(1, Math.round(i * 1.2))
    return { interval, ease: Math.max(MIN_EASE, card.ease - 0.15), dueMs: interval * DAY }
  }
  if (grade === 'good') {
    const interval = i === 0 ? 1 : i < 3 ? 3 : Math.max(i + 1, Math.round(i * card.ease))
    return { interval, ease: card.ease, dueMs: interval * DAY }
  }
  const interval = i === 0 ? 4 : Math.max(i + 2, Math.round(i * card.ease * 1.3))
  return { interval, ease: Math.min(5, card.ease + 0.15), dueMs: interval * DAY }
}

/** The card after a review. */
export function rateCard(card, grade, now = new Date()) {
  const s = schedule(card, grade)
  return {
    ...card,
    interval: s.interval,
    ease: Math.round(s.ease * 100) / 100,
    due: new Date(now.getTime() + s.dueMs).toISOString(),
    reps: card.reps + 1,
    lapses: card.lapses + (grade === 'again' && card.reps > 0 ? 1 : 0),
  }
}

/** "1 min", "1 day", "5 days", "2 mo", "1.2 yr": when each button would bring the card back. */
export function nextLabel(card, grade) {
  const { dueMs, interval } = schedule(card, grade)
  if (dueMs < DAY) return `${Math.round(dueMs / MINUTE)} min`
  if (interval < 31) return `${interval} ${interval === 1 ? 'day' : 'days'}`
  if (interval < 365) return `${Math.round(interval / 30)} mo`
  return `${Math.round((interval / 365) * 10) / 10} yr`
}

/** Record one review in the daily log (for the streak and "this week"). */
export function logReview(log, grade, now = new Date()) {
  const k = dayKey(now)
  const e = log[k] ?? { n: 0, right: 0 }
  return { ...log, [k]: { n: e.n + 1, right: e.right + (grade === 'again' ? 0 : 1) } }
}

// ---------- What's due ----------

export const isNew = (c) => c.reps === 0 && !c.due
export const isDue = (c, now = new Date()) => isNew(c) || (c.due && Date.parse(c.due) <= endOfDay(now).getTime())

/** The cards to study now: due ones first (oldest due first), then new ones (oldest added first). */
export function studyQueue(study, now = new Date(), { subjectId = null, deckId = null } = {}) {
  const decks = new Set(study.decks.filter((d) => (deckId ? d.id === deckId : subjectId ? d.subjectId === subjectId : true)).map((d) => d.id))
  const mine = study.cards.filter((c) => decks.has(c.deckId) && isDue(c, now))
  const due = mine.filter((c) => !isNew(c)).sort((a, b) => Date.parse(a.due) - Date.parse(b.due))
  const fresh = mine.filter(isNew).sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  return [...due, ...fresh]
}

/** Per subject: cards, due today, new, and % known. */
export function subjectStats(study, now = new Date()) {
  return study.subjects.map((s) => {
    const deckIds = new Set(study.decks.filter((d) => d.subjectId === s.id).map((d) => d.id))
    const cards = study.cards.filter((c) => deckIds.has(c.deckId))
    const known = cards.filter((c) => c.interval >= KNOWN_DAYS).length
    return {
      ...s,
      cards: cards.length,
      due: cards.filter((c) => isDue(c, now)).length,
      fresh: cards.filter(isNew).length,
      known: cards.length ? Math.round((known / cards.length) * 100) : 0,
    }
  })
}

export function deckStats(study, deckId, now = new Date()) {
  const cards = study.cards.filter((c) => c.deckId === deckId)
  const known = cards.filter((c) => c.interval >= KNOWN_DAYS).length
  return { cards: cards.length, due: cards.filter((c) => isDue(c, now)).length, fresh: cards.filter(isNew).length, known: cards.length ? Math.round((known / cards.length) * 100) : 0 }
}

/** Days in a row with at least one review, ending today (or yesterday if nothing yet today). */
export function studyStreak(log, now = new Date()) {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  if (!log[dayKey(d)]) d.setDate(d.getDate() - 1)
  let n = 0
  while (log[dayKey(d)]) {
    n += 1
    d.setDate(d.getDate() - 1)
  }
  return n
}

/** The last 7 days (oldest first): [{ key, studied }]. */
export function lastSevenDays(log, now = new Date()) {
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (6 - i))
    return { key: dayKey(d), studied: Boolean(log[dayKey(d)]) }
  })
}

/** Reviews in the last 7 days and the share answered without "Again". */
export function weekSummary(log, now = new Date()) {
  let n = 0
  let right = 0
  for (const { key } of lastSevenDays(log, now)) {
    n += log[key]?.n ?? 0
    right += log[key]?.right ?? 0
  }
  return { reviews: n, percentRight: n ? Math.round((right / n) * 100) : null }
}

/** About how long the queue takes, at ~10 seconds a card. */
export const minutesFor = (count) => (count ? Math.max(1, Math.round((count * 10) / 60)) : 0)

// ---------- Bringing cards in ----------

function splitCsvLine(line, sep) {
  const out = []
  let cur = ''
  let quoted = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"'
        i++
      } else if (ch === '"') quoted = false
      else cur += ch
    } else if (ch === '"' && cur === '') quoted = true
    else if (ch === sep) {
      out.push(cur)
      cur = ''
    } else cur += ch
  }
  out.push(cur)
  return out.map((s) => s.trim())
}

/** Split text into CSV rows, keeping line breaks inside quotes. */
function csvRows(textIn) {
  const rows = []
  let cur = ''
  let quotes = 0
  for (const line of textIn.replace(/\r\n?/g, '\n').split('\n')) {
    cur = cur ? `${cur}\n${line}` : line
    quotes += (line.match(/"/g) ?? []).length
    if (quotes % 2 === 0) {
      rows.push(cur)
      cur = ''
      quotes = 0
    }
  }
  if (cur) rows.push(cur)
  return rows.filter((r) => r.trim())
}

/**
 * Read cards from a CSV or tab-separated file (Quizlet and Anki exports, or a spreadsheet):
 * front, back and an optional third column for the deck. A header row with "front" is skipped.
 * Returns { cards: [{ front, back, deck }], skipped }.
 */
export function parseCardFile(textIn) {
  const rows = csvRows(String(textIn ?? '').replace(/^\uFEFF/, ''))
  const sep = rows.some((r) => r.includes('\t')) ? '\t' : rows.some((r) => r.includes(';')) && !rows.some((r) => r.includes(',')) ? ';' : ','
  const cards = []
  let skipped = 0
  rows.forEach((r, i) => {
    if (r.startsWith('#')) return // Anki export settings lines
    const [front = '', back = '', deck = ''] = splitCsvLine(r, sep)
    if (i === 0 && /^(front|question|term)$/i.test(front)) return
    if (!front || !back) {
      skipped += 1
      return
    }
    cards.push({ front: front.slice(0, 4000), back: back.slice(0, 4000), deck: deck.slice(0, 80) })
  })
  return { cards, skipped }
}

/** "Paste a list": one card per line, front and back split by a tab, " - ", " – " or ": ". */
export function parsePastedCards(textIn) {
  const cards = []
  let skipped = 0
  for (const line of String(textIn ?? '').split(/\r?\n/)) {
    if (!line.trim()) continue
    const m = line.match(/^(.*?)(?:\t| [-–—] |: )(.*)$/)
    if (m && m[1].trim() && m[2].trim()) cards.push({ front: m[1].trim(), back: m[2].trim(), deck: '' })
    else skipped += 1
  }
  return { cards, skipped }
}

/**
 * Add read cards to a subject. Cards go to `deckId`, or to a deck named in the file (made if
 * missing). Cards already in the same deck with the same front and back are skipped.
 */
export function addCards(study, subjectId, deckId, cards, now = new Date()) {
  const decks = [...study.decks]
  const added = []
  let duplicates = 0
  const deckFor = (name) => {
    if (!name) return deckId
    const found = decks.find((d) => d.subjectId === subjectId && d.name.toLowerCase() === name.toLowerCase())
    if (found) return found.id
    const d = newDeck(subjectId, name)
    decks.push(d)
    return d.id
  }
  const key = (d, f, b) => `${d}\u0000${f.toLowerCase()}\u0000${b.toLowerCase()}`
  const have = new Set(study.cards.map((c) => key(c.deckId, c.front, c.back)))
  for (const c of cards) {
    const target = deckFor(c.deck)
    const k = key(target, c.front, c.back)
    if (have.has(k)) {
      duplicates += 1
      continue
    }
    have.add(k)
    added.push(newCard(target, c.front, c.back, new Date(now.getTime() + added.length)))
  }
  return { study: { ...study, decks, cards: [...study.cards, ...added] }, added: added.length, duplicates, newDecks: decks.length - study.decks.length }
}
