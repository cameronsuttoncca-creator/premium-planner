// The Learning & Education Center, Stage 4a (Step 112): flashcards with spaced repetition.
//
// Added to data.learning:
//   cards [{ id, subjectId, topicId, type: 'basic' | 'cloze', front, back, blank, group, sourceId, page, noteId, origin,
//            tags, createdAt, state: 'new' | 'learning' | 'review', due, interval, ease, reps, lapses, suspended,
//            firstSeen, history: [{ date, grade, interval }] }]
//   Step 133 adds picture cards (type 'picture': imageId + question + answer) and diagram cards (type 'diagram':
//   imageId, boxes [{ id, x, y, w, h, label }] in 0–1 parts of the picture, `box` = the box asked, hideAll, and an
//   optional prompt in `front`). A diagram makes one card per box, sharing a `group`, like cloze.
//   Cloze text marks each blank with {{double braces}}; one card is made per blank (`blank` is its index, and
//   cards from the same text share a `group`). Anki's {{c1::text}} is read as {{text}}.
//
// Scheduling follows classic Anki (SM-2) with four grades. Intervals are whole days, because the planner
// works in days: "Again" puts a card back into today's session, and later reviews come back on a date.
import { isValidDateKey, todayKey, addDays, daysBetween } from './dates'
import { makeId } from './tasks'
import { subjectOf, topicOf, logSession } from './learning'
import { pruneImages } from './cardImages'

export const GRADES = ['again', 'hard', 'good', 'easy']
export const GRADE_LABELS = { again: 'Again', hard: 'Hard', good: 'Good', easy: 'Easy' }
export const CARD_TYPES = ['basic', 'cloze', 'picture', 'diagram']
export const CARD_TYPE_LABELS = { basic: 'Basic', cloze: 'Cloze', picture: 'Picture', diagram: 'Diagram' }
export const DIAGRAM_PROMPT = 'Name the labelled part'
export const PICTURE_PROMPT = 'What is shown?'
const BOXES_MAX = 40
const PICTURED = new Set(['picture', 'diagram'])
export const NEW_PER_DAY = 20 // new cards introduced a day, so reviews don't pile up
export const MATURE_DAYS = 21
const START_EASE = 2.5
const MIN_EASE = 1.3
const HISTORY_MAX = 30

const str = (v, max = 4000) => (typeof v === 'string' ? v.slice(0, max) : '')
const num = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d)
const stamp = (now) => (now instanceof Date ? now : new Date(now)).toISOString()

// ---------- Cloze ----------

/** The {{blanks}} in a cloze text, in order. */
export function clozeBlanks(text) {
  return [...String(text ?? '').matchAll(/\{\{(.+?)\}\}/g)].map((m) => m[1])
}

/**
 * Pieces of a cloze card for showing it: [{ kind: 'text' | 'blank' | 'filled', text }].
 * The blank being tested is hidden until `reveal`; other blanks show their words.
 */
export function clozePieces(text, blank, reveal = false) {
  const out = []
  let at = 0
  let i = 0
  const s = String(text ?? '')
  for (const m of s.matchAll(/\{\{(.+?)\}\}/g)) {
    if (m.index > at) out.push({ kind: 'text', text: s.slice(at, m.index) })
    out.push(i === blank ? (reveal ? { kind: 'filled', text: m[1] } : { kind: 'blank', text: '[…]' }) : { kind: 'text', text: m[1] })
    at = m.index + m[0].length
    i += 1
  }
  if (at < s.length) out.push({ kind: 'text', text: s.slice(at) })
  return out
}

// ---------- Diagrams ----------

const part = (v) => Math.max(0, Math.min(1, Number(v)))

/** Clean a diagram's boxes: inside the picture, not tiny, at most 40. */
export function cleanBoxes(list) {
  const seen = new Set()
  return (Array.isArray(list) ? list : [])
    .filter((b) => b && ['x', 'y', 'w', 'h'].every((k) => Number.isFinite(Number(b[k]))))
    .map((b, i) => {
      const x = part(b.x)
      const y = part(b.y)
      let id = str(String(b.id ?? ''), 40) || `box-${i}`
      while (seen.has(id)) id = `${id}-${i}`
      seen.add(id)
      return { id, x, y, w: Math.min(1 - x, part(b.w)), h: Math.min(1 - y, part(b.h)), label: str(b.label, 120).trim() }
    })
    .filter((b) => b.w >= 0.01 && b.h >= 0.01)
    .slice(0, BOXES_MAX)
}

/** Number shown on a diagram's box (1, 2, 3…), in the order boxes were drawn. */
export function boxNumber(card, boxId = card.box) {
  return (card.boxes ?? []).findIndex((b) => b.id === boxId) + 1
}

/** Plain text of a card's question side (for lists and search). */
export function cardPrompt(c) {
  if (c.type === 'picture') return c.front || PICTURE_PROMPT
  if (c.type === 'diagram') return `${c.front || DIAGRAM_PROMPT} · box ${boxNumber(c)}`
  if (c.type !== 'cloze') return c.front
  return clozePieces(c.front, c.blank).map((p) => p.text).join('')
}

// ---------- Cleaning saved data ----------

function cleanCard(c, subIds, topicIds, sourceIds, noteIds) {
  const type = CARD_TYPES.includes(c.type) ? c.type : 'basic'
  const blanks = type === 'cloze' ? clozeBlanks(c.front).length : 0
  const state = ['new', 'learning', 'review'].includes(c.state) ? c.state : 'new'
  const pic = {}
  if (PICTURED.has(type)) pic.imageId = String(c.imageId)
  if (type === 'diagram') {
    pic.boxes = cleanBoxes(c.boxes)
    pic.box = c.box
    pic.hideAll = c.hideAll !== false
  }
  return {
    ...pic,
    id: String(c.id),
    subjectId: c.subjectId,
    topicId: topicIds.has(c.topicId) ? c.topicId : null,
    type,
    front: str(c.front),
    back: str(c.back),
    blank: type === 'cloze' ? Math.max(0, Math.min(blanks - 1, Math.round(num(c.blank, 0)))) : 0,
    group: typeof c.group === 'string' ? c.group : null,
    sourceId: sourceIds.has(c.sourceId) ? c.sourceId : null,
    page: str(String(c.page ?? ''), 20),
    noteId: noteIds.has(c.noteId) ? c.noteId : null,
    origin: typeof c.origin === 'string' ? c.origin.slice(0, 200) : null,
    tags: str(c.tags, 300),
    createdAt: typeof c.createdAt === 'string' ? c.createdAt : null,
    state,
    due: isValidDateKey(c.due) ? c.due : null,
    interval: Math.max(0, Math.min(36500, Math.round(num(c.interval, 0)))),
    ease: Math.max(MIN_EASE, Math.min(5, num(c.ease, START_EASE))),
    reps: Math.max(0, Math.round(num(c.reps, 0))),
    lapses: Math.max(0, Math.round(num(c.lapses, 0))),
    suspended: c.suspended === true,
    firstSeen: isValidDateKey(c.firstSeen) ? c.firstSeen : null,
    history: (Array.isArray(c.history) ? c.history : [])
      .filter((h) => h && isValidDateKey(h.date) && GRADES.includes(h.grade))
      .slice(-HISTORY_MAX)
      .map((h) => ({ date: h.date, grade: h.grade, interval: Math.max(0, Math.round(num(h.interval, 0))) })),
  }
}

/**
 * Clean data.learning.cards. Cards need a subject that exists and something on the front; picture and diagram
 * cards need their picture (`imageIds`), and a diagram card needs its box, labelled.
 */
export function normalizeCards(raw, subIds, topicIds, sourceIds, noteIds, imageIds = new Set()) {
  return (Array.isArray(raw) ? raw : [])
    .filter((c) => c && c.id && subIds.has(c.subjectId) && (str(c.front).trim() || PICTURED.has(c.type)))
    .filter((c) => c.type !== 'cloze' || clozeBlanks(c.front).length > 0)
    .filter((c) => !PICTURED.has(c.type) || imageIds.has(String(c.imageId)))
    .filter((c) => c.type !== 'diagram' || cleanBoxes(c.boxes).some((b) => b.id === c.box && b.label))
    .map((c) => cleanCard(c, subIds, topicIds, sourceIds, noteIds))
}

// ---------- Scheduling ----------

/** Step 194: the study day starts at 4 am, so cards done just before midnight aren't due again just after it. */
export const studyDay = (now = new Date()) => {
  const d = new Date(now)
  return todayKey(d.getHours() < 4 ? new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1, 12) : d)
}

/**
 * What a grade would do to a card today: { state, interval (days, 0 = back into today's session), ease, lapses }.
 * New and learning cards: Again → today, Hard/Good → 1 day, Easy → 4 days.
 * Review cards: Again → relearn today (ease −0.20); Hard → ×1.2 (ease −0.15); Good → ×ease; Easy → ×ease×1.3 (ease +0.15).
 * Step 194: with `today`, a card you still knew days late gets credit for the wait (as Anki does): half of it for Good, all of it for Easy.
 */
export function schedule(card, grade, today = null) {
  const ease = card.ease ?? START_EASE
  if (card.state !== 'review') {
    if (grade === 'again') return { state: 'learning', interval: 0, ease, lapses: card.lapses }
    if (grade === 'easy') return { state: 'review', interval: 4, ease: ease + 0.15, lapses: card.lapses }
    return { state: 'review', interval: 1, ease, lapses: card.lapses }
  }
  const ivl = Math.max(1, card.interval)
  if (grade === 'again') return { state: 'learning', interval: 0, ease: Math.max(MIN_EASE, ease - 0.2), lapses: card.lapses + 1 }
  if (grade === 'hard') return { state: 'review', interval: Math.min(36500, Math.max(ivl + 1, Math.round(ivl * 1.2))), ease: Math.max(MIN_EASE, ease - 0.15), lapses: card.lapses }
  const late = today && card.due && card.due < today ? daysBetween(card.due, today) : 0
  const good = Math.min(36500, Math.max(ivl + 1, Math.round((ivl + late / 2) * ease)))
  if (grade === 'good') return { state: 'review', interval: good, ease, lapses: card.lapses }
  return { state: 'review', interval: Math.min(36500, Math.max(good + 1, Math.round((ivl + late) * ease * 1.3))), ease: ease + 0.15, lapses: card.lapses }
}

/** "today", "1 d", "3 wk", "4 mo", "1.2 yr" — how long until a card comes back. */
export function intervalText(days) {
  if (days <= 0) return 'today'
  if (days < 14) return `${days} d`
  if (days < 60) return `${Math.round(days / 7)} wk`
  if (days < 365) return `${Math.round(days / 30)} mo`
  return `${(days / 365).toFixed(1)} yr`
}

/** Grade a card. Returns the new learning data. */
export function gradeCard(l, cardId, grade, now = new Date()) {
  const today = studyDay(now)
  return {
    ...l,
    cards: (l.cards ?? []).map((c) => {
      if (c.id !== cardId) return c
      const r = schedule(c, grade, today)
      return {
        ...c,
        state: r.state,
        interval: r.interval,
        ease: Math.round(r.ease * 100) / 100,
        lapses: r.lapses,
        reps: c.reps + 1,
        due: addDays(today, r.interval),
        firstSeen: c.firstSeen ?? today,
        history: [...c.history, { date: today, grade, interval: r.interval }].slice(-HISTORY_MAX),
      }
    }),
  }
}

const isDue = (c, today) => !c.suspended && c.state !== 'new' && c.due && c.due <= today

/** New cards still allowed today (NEW_PER_DAY minus those first seen today). */
export function newLeftToday(l, now = new Date()) {
  const today = studyDay(now)
  return Math.max(0, NEW_PER_DAY - (l.cards ?? []).filter((c) => c.firstSeen === today && c.history[0]?.date === today).length)
}

/**
 * Today's queue for a deck: due cards (learning first, then oldest due), then new cards up to today's limit.
 * `deck` is { subjectId?, topicId? } — a topic deck includes its subtopics. Empty = all decks.
 */
export function queue(l, deck = {}, now = new Date()) {
  const today = studyDay(now)
  const inDeck = deckFilter(l, deck)
  const cards = (l.cards ?? []).filter(inDeck)
  const due = cards.filter((c) => isDue(c, today)).sort((a, b) => (a.state === 'learning' ? 0 : 1) - (b.state === 'learning' ? 0 : 1) || a.due.localeCompare(b.due))
  const fresh = cards
    .filter((c) => !c.suspended && c.state === 'new')
    .sort((a, b) => (a.createdAt ?? '').localeCompare(b.createdAt ?? '') || (a.blank ?? 0) - (b.blank ?? 0))
    .slice(0, newLeftToday(l, now))
  return [...due, ...fresh]
}

export function deckFilter(l, { subjectId, topicId } = {}) {
  if (topicId) {
    const ids = new Set([topicId, ...l.topics.filter((t) => t.parentId === topicId).map((t) => t.id)])
    return (c) => ids.has(c.topicId)
  }
  if (subjectId) return (c) => c.subjectId === subjectId
  return () => true
}

/** Figures for a deck: { cards, due, new, learning, mature, retention (0–100 or null), next }. */
export function deckStats(l, deck = {}, now = new Date()) {
  const today = studyDay(now)
  const cards = (l.cards ?? []).filter(deckFilter(l, deck))
  const live = cards.filter((c) => !c.suspended)
  const due = live.filter((c) => isDue(c, today)).length
  const fresh = live.filter((c) => c.state === 'new').length
  const later = live.filter((c) => c.state !== 'new' && c.due && c.due > today).map((c) => c.due).sort()[0] ?? null
  return {
    cards: cards.length,
    due,
    new: fresh,
    learning: live.filter((c) => c.state === 'learning').length,
    mature: live.filter((c) => c.state === 'review' && c.interval >= MATURE_DAYS).length,
    young: live.filter((c) => c.state === 'review' && c.interval < MATURE_DAYS).length,
    suspended: cards.length - live.length,
    retention: retention(cards, now),
    next: due ? today : later,
  }
}

/** Share of reviews (not first sightings) in the last 30 days that weren't "Again". */
export function retention(cards, now = new Date()) {
  const from = addDays(studyDay(now), -29)
  let n = 0
  let ok = 0
  for (const c of cards) {
    c.history.forEach((h, i) => {
      if (i === 0 || h.date < from) return
      n += 1
      if (h.grade !== 'again') ok += 1
    })
  }
  return n ? Math.round((ok / n) * 100) : null
}

/** The decks: one per subject with cards, and a topic deck per top-level topic with cards. */
export function decks(l, now = new Date()) {
  const out = []
  for (const s of l.subjects) {
    const stats = deckStats(l, { subjectId: s.id }, now)
    if (!stats.cards) continue
    out.push({ key: s.id, subjectId: s.id, topicId: null, code: s.code, name: s.name, ...stats })
    for (const t of l.topics.filter((x) => x.subjectId === s.id && !x.parentId).sort((a, b) => a.num - b.num)) {
      const ts = deckStats(l, { topicId: t.id }, now)
      if (ts.cards) out.push({ key: t.id, subjectId: s.id, topicId: t.id, code: `${s.code}-${String(t.num).padStart(2, '0')}`, name: t.name, ...ts })
    }
  }
  return out
}

/** Reviews due on each of the next `days` days (overdue counts as today). */
export function forecast(l, now = new Date(), days = 14) {
  const today = studyDay(now)
  const out = Array.from({ length: days }, (_, i) => ({ date: addDays(today, i), count: 0 }))
  for (const c of l.cards ?? []) {
    if (c.suspended || c.state === 'new' || !c.due) continue
    const i = c.due <= today ? 0 : Math.round((new Date(`${c.due}T12:00:00`) - new Date(`${today}T12:00:00`)) / 86400000)
    if (i < days) out[i].count += 1
  }
  return out
}

/** Days in a row (ending today or yesterday) with at least one review. */
export function reviewStreak(l, now = new Date()) {
  const days = new Set((l.cards ?? []).flatMap((c) => c.history.map((h) => h.date)))
  let d = studyDay(now)
  if (!days.has(d)) d = addDays(d, -1)
  let n = 0
  while (days.has(d)) {
    n += 1
    d = addDays(d, -1)
  }
  return n
}

export function reviewedToday(l, now = new Date()) {
  const today = studyDay(now)
  return (l.cards ?? []).reduce((a, c) => a + c.history.filter((h) => h.date === today).length, 0)
}

export function hardestCards(l, n = 5) {
  return (l.cards ?? []).filter((c) => c.lapses > 0).sort((a, b) => b.lapses - a.lapses || a.ease - b.ease).slice(0, n)
}

/** Rough minutes for a queue: about 15 s a review card, 30 s a new one. */
export function estimateMinutes(q) {
  return Math.max(1, Math.round(q.reduce((a, c) => a + (c.state === 'new' ? 30 : 15), 0) / 60))
}

// ---------- Changing cards ----------

const blankCard = (fields, now) => ({
  id: makeId(),
  subjectId: fields.subjectId,
  topicId: fields.topicId ?? null,
  type: fields.type,
  front: fields.front,
  back: fields.back ?? '',
  blank: fields.blank ?? 0,
  group: fields.group ?? null,
  sourceId: fields.sourceId ?? null,
  page: fields.page ?? '',
  noteId: fields.noteId ?? null,
  origin: fields.origin ?? null,
  tags: fields.tags ?? '',
  ...(PICTURED.has(fields.type) ? { imageId: fields.imageId } : {}),
  ...(fields.type === 'diagram' ? { boxes: fields.boxes, box: fields.box, hideAll: fields.hideAll !== false } : {}),
  createdAt: stamp(now),
  state: 'new',
  due: null,
  interval: 0,
  ease: START_EASE,
  reps: 0,
  lapses: 0,
  suspended: false,
  firstSeen: null,
  history: [],
})

function cleanFields(l, f) {
  const type = CARD_TYPES.includes(f.type) ? f.type : 'basic'
  const t = f.topicId ? topicOf(l, f.topicId) : null
  const pic = {}
  if (PICTURED.has(type)) pic.imageId = f.imageId
  if (type === 'diagram') {
    pic.boxes = cleanBoxes(f.boxes)
    pic.hideAll = f.hideAll !== false
  }
  return {
    ...pic,
    subjectId: f.subjectId,
    topicId: t && t.subjectId === f.subjectId ? t.id : null,
    type,
    front: str(f.front).trim(),
    back: str(f.back).trim(),
    sourceId: f.sourceId && (l.sources ?? []).some((s) => s.id === f.sourceId) ? f.sourceId : null,
    page: str(String(f.page ?? ''), 20).trim(),
    noteId: f.noteId ?? null,
    origin: f.origin ?? null,
    tags: str(f.tags, 300).trim(),
  }
}

/** Is this card ready to save? Returns an error message or ''. */
export function cardProblem(f) {
  if (PICTURED.has(f.type) && !f.imageId) return 'Add a picture.'
  if (f.type === 'picture') return str(f.back).trim() ? '' : 'Write the answer.'
  if (f.type === 'diagram') {
    const boxes = cleanBoxes(f.boxes)
    if (!boxes.length) return 'Draw a box over at least one part of the picture.'
    const n = boxes.findIndex((b) => !b.label)
    return n >= 0 ? `Name box ${n + 1}.` : ''
  }
  if (!str(f.front).trim()) return 'Write something on the front.'
  if (f.type === 'cloze' && !clozeBlanks(f.front).length) return 'Mark at least one blank with {{double braces}}.'
  if (f.type !== 'cloze' && !str(f.back).trim()) return 'Write the answer on the back.'
  return ''
}

/**
 * Add cards. A cloze text makes one card per blank. Returns { learning, ids }.
 */
export function addCards(l, list, now = new Date()) {
  const made = []
  for (const raw of list) {
    if (!subjectOf(l, raw.subjectId) || cardProblem(raw)) continue
    const f = cleanFields(l, raw)
    if (f.type === 'cloze') {
      const group = makeId()
      clozeBlanks(f.front).forEach((_, i) => made.push(blankCard({ ...f, blank: i, group }, now)))
    } else if (f.type === 'diagram') {
      const group = makeId()
      f.boxes.forEach((b) => made.push(blankCard({ ...f, box: b.id, back: b.label, group }, now)))
    } else made.push(blankCard(f, now))
  }
  return { learning: { ...l, cards: [...(l.cards ?? []), ...made] }, ids: made.map((c) => c.id) }
}

/**
 * Change a card. For cloze cards, the whole text's cards are kept in step: blanks that still exist keep their
 * progress, new blanks get new cards, removed blanks' cards go.
 */
export function saveCard(l, id, fields) {
  const old = (l.cards ?? []).find((c) => c.id === id)
  if (!old || cardProblem({ ...old, ...fields })) return l
  const f = cleanFields(l, { ...old, ...fields })
  if (f.type === 'diagram' || old.type === 'diagram') return pruneImages(saveDiagram(l, old, f))
  if (f.type !== 'cloze' || old.type !== 'cloze' || !old.group) {
    if (f.type === 'cloze') {
      // Turned into cloze: replace with one card per blank, keeping progress on the first.
      const group = makeId()
      const extra = clozeBlanks(f.front).slice(1).map((_, i) => blankCard({ ...f, blank: i + 1, group }, new Date()))
      return pruneImages({ ...l, cards: [...l.cards.map((c) => (c.id === id ? tidy({ ...c, ...f, blank: 0, group }) : c)), ...extra] })
    }
    return pruneImages({ ...l, cards: l.cards.map((c) => (c.id === id ? tidy({ ...c, ...f, blank: 0, group: null }) : c)) })
  }
  const n = clozeBlanks(f.front).length
  const siblings = l.cards.filter((c) => c.group === old.group)
  const keep = siblings.filter((c) => c.blank < n).map((c) => ({ ...c, ...f, blank: c.blank, group: old.group }))
  const have = new Set(keep.map((c) => c.blank))
  const extra = Array.from({ length: n }, (_, i) => i)
    .filter((i) => !have.has(i))
    .map((i) => blankCard({ ...f, blank: i, group: old.group }, new Date()))
  const byId = new Map(keep.map((c) => [c.id, c]))
  return { ...l, cards: [...l.cards.filter((c) => c.group !== old.group || byId.has(c.id)).map((c) => byId.get(c.id) ?? c), ...extra] }
}

/** Remove picture fields from a card that's no longer a picture card. */
function tidy(c) {
  if (PICTURED.has(c.type)) return c
  const { imageId: _i, ...rest } = c
  return rest
}

/**
 * Diagram cards are kept in step by box: boxes that still exist keep their progress, new boxes get new cards,
 * removed boxes' cards go. Changing to or from a diagram swaps the cards, keeping progress on the first.
 */
function saveDiagram(l, old, f) {
  const siblings = old.group ? l.cards.filter((c) => c.group === old.group) : [old]
  if (f.type !== 'diagram') {
    // No longer a diagram: the first card stays (with its progress), the others go.
    const { boxes: _b, box: _x, hideAll: _h, ...rest } = { ...old, ...f, blank: 0, group: null }
    const keep = tidy(rest)
    const gone = new Set(siblings.filter((c) => c.id !== old.id).map((c) => c.id))
    return { ...l, cards: l.cards.filter((c) => !gone.has(c.id)).map((c) => (c.id === old.id ? keep : c)) }
  }
  const group = old.type === 'diagram' && old.group ? old.group : makeId()
  const byBox = new Map(old.type === 'diagram' ? siblings.map((c) => [c.box, c]) : [])
  const used = new Set()
  const next = f.boxes.map((b, i) => {
    let base = byBox.get(b.id)
    if (!base && old.type !== 'diagram' && i === 0) base = old // keep progress when turned into a diagram
    if (base) used.add(base.id)
    return base ? { ...base, ...f, front: f.front, back: b.label, blank: 0, box: b.id, group } : blankCard({ ...f, box: b.id, back: b.label, group }, new Date())
  })
  const drop = new Set(siblings.map((c) => c.id))
  const at = l.cards.findIndex((c) => drop.has(c.id))
  const rest = l.cards.filter((c) => !drop.has(c.id))
  rest.splice(at < 0 ? rest.length : at, 0, ...next)
  return { ...l, cards: rest }
}

export function removeCard(l, id) {
  const c = (l.cards ?? []).find((x) => x.id === id)
  if (!c) return l
  return pruneImages({ ...l, cards: l.cards.filter((x) => (c.group ? x.group !== c.group : x.id !== id)) })
}

export function setSuspended(l, id, on) {
  return { ...l, cards: (l.cards ?? []).map((c) => (c.id === id ? { ...c, suspended: !!on } : c)) }
}

/** Clear a card's progress so it's new again. */
export function resetCard(l, id) {
  return { ...l, cards: (l.cards ?? []).map((c) => (c.id === id ? { ...c, state: 'new', due: null, interval: 0, ease: START_EASE, reps: 0, lapses: 0, firstSeen: null, history: [] } : c)) }
}

/**
 * Record review time as study sessions: minutes are shared across subjects by how many cards each had.
 * `counts` is { [subjectId]: cardsReviewed }.
 */
export function logReviewTime(l, counts, minutes, now = new Date()) {
  const total = Object.values(counts).reduce((a, b) => a + b, 0)
  if (!total || minutes < 1) return l
  let next = l
  for (const [subjectId, n] of Object.entries(counts)) {
    const m = Math.round((minutes * n) / total)
    if (m > 0) next = logSession(next, { subjectId, minutes: m, note: `Flashcards · ${n} card${n === 1 ? '' : 's'}` }, now)
  }
  return next
}

// ---------- Cards from notes ----------

const plain = (t) => String(t ?? '').replace(/\*\*(.+?)\*\*/g, '$1')

/**
 * Card suggestions from a subject's study notes that haven't been made yet:
 * definitions (term → meaning), Cornell cues (cue → your summary, to edit), highlights (cloze) and table rows.
 */
export function suggestionsFromNotes(l, subjectId) {
  const made = new Set((l.cards ?? []).map((c) => c.origin).filter(Boolean))
  const out = []
  const push = (s) => {
    if (!made.has(s.origin)) out.push(s)
  }
  for (const n of (l.notes ?? []).filter((x) => x.subjectId === subjectId)) {
    const base = { subjectId, topicId: n.topicId, noteId: n.id, sourceId: n.sourceId, noteCode: n.code }
    for (const b of n.blocks) {
      if (b.type === 'def' && b.term?.trim() && b.text.trim()) push({ ...base, origin: `${n.id}:${b.id}`, kind: 'Definition', type: 'basic', front: plain(b.term).trim(), back: plain(b.text).trim(), page: b.page ?? '' })
      if ((b.type === 'text' || b.type === 'key' || b.type === 'quote') && /==(.+?)==/.test(b.text)) {
        // Each sentence with a highlight becomes a cloze; the highlights are its blanks.
        const sentences = plain(b.text).match(/[^.!?]+[.!?]*/g) ?? [b.text]
        sentences.forEach((sen, i) => {
          if (!/==(.+?)==/.test(sen)) return
          push({ ...base, origin: `${n.id}:${b.id}:${i}`, kind: b.type === 'key' ? 'Key point' : 'Highlight', type: 'cloze', front: sen.trim().replace(/==(.+?)==/g, '{{$1}}'), back: '', page: '' })
        })
      }
      if (b.type === 'table' && b.rows?.length > 1 && b.rows[0].length >= 2) {
        const head = b.rows[0]
        b.rows.slice(1).forEach((r, i) => {
          if (!r[0]?.trim() || !r[1]?.trim()) return
          push({ ...base, origin: `${n.id}:${b.id}:r${i}`, kind: 'Table row', type: 'basic', front: `${r[0].trim()} — ${(head[1] || 'value').trim()}?`, back: r[1].trim(), page: '' })
        })
      }
    }
    n.cues.forEach((c) => {
      if (c.text.trim()) push({ ...base, origin: `${n.id}:${c.id}`, kind: 'Cornell cue', type: 'basic', front: c.text.trim(), back: '', page: n.pages })
    })
  }
  return out
}

// ---------- Importing from Anki and Quizlet ----------

const ENTITIES = { '&nbsp;': ' ', '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'" }

/** Anki fields can hold HTML: keep line breaks, drop tags, decode common entities. */
export function stripHtml(s) {
  return String(s ?? '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(div|p|li)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;|&amp;|&lt;|&gt;|&quot;|&#39;/g, (m) => ENTITIES[m])
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function splitCsvLine(line, sep) {
  if (sep !== ',' && sep !== ';') return line.split(sep)
  const out = []
  let cur = ''
  let q = false
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i]
    if (q) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"'
        i += 1
      } else if (ch === '"') q = false
      else cur += ch
    } else if (ch === '"') q = true
    else if (ch === sep) {
      out.push(cur)
      cur = ''
    } else cur += ch
  }
  out.push(cur)
  return out
}

/**
 * Read an exported deck: Anki "Notes in Plain Text" (tab-separated, # header lines, HTML, {{c1::cloze}})
 * or Quizlet (term and definition separated by a tab, comma or " - ", one card per line).
 * `sep` is 'auto', 'tab', 'comma', 'semicolon' or 'dash'. Returns [{ type, front, back, tags }].
 */
export function parseDeckText(text, sep = 'auto') {
  const lines = String(text ?? '').split(/\r?\n/)
  let separator = { tab: '\t', comma: ',', semicolon: ';', dash: ' - ' }[sep] ?? null
  let tagsCol = null
  const header = lines.filter((x) => x.startsWith('#'))
  for (const h of header) {
    const m = h.match(/^#separator:(\w+)/i)
    if (m && !separator) separator = { tab: '\t', comma: ',', semicolon: ';', pipe: '|', space: ' ' }[m[1].toLowerCase()] ?? null
    const t = h.match(/^#tags column:(\d+)/i)
    if (t) tagsCol = Number(t[1]) - 1
  }
  const body = lines.filter((x) => x.trim() && !x.startsWith('#'))
  if (!separator) separator = body.some((x) => x.includes('\t')) ? '\t' : body.every((x) => x.includes(' - ')) ? ' - ' : body.some((x) => x.includes(';')) && !body.some((x) => x.includes(',')) ? ';' : ','
  const out = []
  for (const line of body) {
    const cells = splitCsvLine(line, separator).map((c) => stripHtml(c))
    const front = cells[0]?.trim() ?? ''
    const back = cells[1]?.trim() ?? ''
    const tags = tagsCol != null ? (cells[tagsCol] ?? '').trim() : ''
    if (!front) continue
    const anki = /\{\{c\d+::/.test(front)
    if (anki) {
      out.push({ type: 'cloze', front: front.replace(/\{\{c\d+::(.+?)(?:::[^}]*)?\}\}/g, '{{$1}}'), back: tagsCol === 1 ? '' : back, tags })
    } else if (back) out.push({ type: 'basic', front, back, tags })
  }
  return out
}

// ---------- Search ----------

export function searchCards(l, hit) {
  return (l.cards ?? [])
    .filter((c) => !c.group || (c.type === 'diagram' ? c.box === c.boxes?.[0]?.id : c.blank === 0))
    .filter((c) => hit(c.front, c.back, c.tags, ...(c.type === 'diagram' ? c.boxes.map((b) => b.label) : [])))
    .slice(0, 12)
    .map((c) => ({ kind: 'card', id: c.id, title: cardPrompt(c).slice(0, 90), sub: `Flashcard · ${subjectOf(l, c.subjectId)?.name ?? ''}` }))
}
