// The Learning & Education Center, Stage 5a (Step 117): courses — your own syllabus built from your library.
//
// Added to data.learning:
//   courses [{ id, name, subjectId, goal, startDate, passMark (percent, default 70), createdAt,
//              modules: [{ id, title, target (date key or null),
//                          items: [{ id, kind: 'reading' | 'notes' | 'deck' | 'exam' | 'other',
//                                    sourceId, fromPage, toPage (reading), noteId (notes), topicId (deck: that topic,
//                                    blank = the whole subject), examId (exam), label (other, or a name for any item),
//                                    done (ticked by hand; exams can't be ticked by hand),
//                                    score (Step 146): topicId, scoreKind 'chapter' | 'full', total — a book or outside score you log }] }] }]
// Whether an item is done is worked out from the library every time, never stored twice:
//   reading — you've logged reading up to its last page (or finished the book); notes — the note has some writing;
//   deck — 90% of its cards are learned (past their first reviews); exam — your best score is at or above the pass mark.
// A module is done when every item is. The current module is the first one that isn't done.
import { todayKey, addDays, daysBetween, isValidDateKey } from './dates'
import { makeId } from './tasks'
import { subjectOf, topicOf, topicCode } from './learning'
import { sourceOf, noteOf } from './learningLibrary'
import { deckFilter } from './flashcards'
import { resultScore } from './exams'
import { itemBestScore, scoreItemInfo } from './scores'

export const ITEM_KINDS = ['reading', 'notes', 'deck', 'exam', 'score', 'other']
export const ITEM_LABELS = { reading: 'Reading', notes: 'Notes', deck: 'Deck', exam: 'Exam', score: 'Score', other: 'Other' }
export const DECK_KNOWN = 90 // percent of a deck's cards learned for its item to tick itself
export const DEFAULT_PASS = 70

const str = (v, max = 400) => (typeof v === 'string' ? v.slice(0, max) : '')
const page = (v) => {
  const n = Math.round(Number(v))
  return v !== null && v !== '' && v !== undefined && Number.isFinite(n) && n >= 0 && n < 100000 ? n : null
}
const stamp = (now) => (now instanceof Date ? now : new Date(now)).toISOString()

// ---------- Cleaning saved data ----------

function cleanItem(it, ids, i) {
  const kind = ITEM_KINDS.includes(it.kind) ? it.kind : 'other'
  const out = { id: str(it.id, 60) || `it-${i}`, kind, label: str(it.label, 200).trim(), done: it.done === true && kind !== 'exam' }
  if (kind === 'reading') {
    out.sourceId = ids.sources.has(it.sourceId) ? it.sourceId : null
    out.fromPage = page(it.fromPage)
    out.toPage = page(it.toPage)
    if (out.fromPage != null && out.toPage != null && out.toPage < out.fromPage) [out.fromPage, out.toPage] = [out.toPage, out.fromPage]
  }
  if (kind === 'notes') out.noteId = ids.notes.has(it.noteId) ? it.noteId : null
  if (kind === 'deck') out.topicId = ids.topics.has(it.topicId) ? it.topicId : null
  if (kind === 'exam') out.examId = ids.exams.has(it.examId) ? it.examId : null
  if (kind === 'score') {
    out.topicId = ids.topics.has(it.topicId) ? it.topicId : null
    out.scoreKind = it.scoreKind === 'full' ? 'full' : 'chapter'
    out.total = page(it.total) || null
  }
  return out
}

/** Clean data.learning.courses. Courses whose subject is gone are dropped; links to removed things are cleared. */
export function normalizeCourses(list, ids) {
  return (Array.isArray(list) ? list : [])
    .filter((c) => c && c.id && str(c.name).trim() && ids.subjects.has(c.subjectId))
    .map((c) => ({
      id: String(c.id),
      name: str(c.name, 160).trim(),
      subjectId: c.subjectId,
      goal: str(c.goal, 600),
      startDate: isValidDateKey(c.startDate) ? c.startDate : null,
      passMark: Number.isFinite(Number(c.passMark)) && Number(c.passMark) >= 1 && Number(c.passMark) <= 100 ? Math.round(Number(c.passMark)) : DEFAULT_PASS,
      createdAt: typeof c.createdAt === 'string' ? c.createdAt : null,
      modules: (Array.isArray(c.modules) ? c.modules : [])
        .filter((m) => m && str(m.title).trim())
        .slice(0, 60)
        .map((m, i) => ({
          id: str(m.id, 60) || `mod-${i}`,
          title: str(m.title, 200).trim(),
          target: isValidDateKey(m.target) ? m.target : null,
          items: (Array.isArray(m.items) ? m.items : []).filter(Boolean).slice(0, 30).map((it, k) => cleanItem(it, ids, k)),
        })),
    }))
}

export const courseOf = (l, id) => (l.courses ?? []).find((c) => c.id === id) ?? null

// ---------- Item progress ----------

const noteHasWriting = (n) => !!n && (n.blocks.some((b) => (b.text ?? '').trim() || (b.term ?? '').trim()) || n.cues.some((c) => c.text.trim()) || !!n.summary.trim())

/** Best score (0–100) on a saved exam, from both exam and practice runs; null when never taken. */
export function bestScore(l, examId) {
  const scores = (l.results ?? []).filter((r) => r.examId === examId).map(resultScore)
  return scores.length ? Math.max(...scores) : null
}

/** Share of a deck's cards learned (past their first reviews), 0–100; null when the deck is empty. */
export function deckKnown(l, subjectId, topicId) {
  const cards = (l.cards ?? []).filter(deckFilter(l, topicId ? { topicId } : { subjectId })).filter((c) => !c.suspended)
  if (!cards.length) return null
  return Math.round((cards.filter((c) => c.state === 'review').length / cards.length) * 100)
}

/**
 * Where an item stands: { done, auto (ticked by the library, not by hand), part (0–1), text, name, missing }.
 * `text` is the short line on the right ("p. 131 of 158", "68% known · ticks at 90%", "best 64% · ticks at 70%").
 */
export function itemProgress(l, course, it) {
  const r = { done: false, auto: false, part: 0, text: '', name: it.label, missing: false }
  if (it.kind === 'reading') {
    const s = sourceOf(l, it.sourceId)
    if (!s) return { ...r, done: it.done, part: it.done ? 1 : 0, missing: !it.done && !!it.sourceId, name: it.label || 'Reading' }
    const range = it.fromPage != null && it.toPage != null ? `pp. ${it.fromPage}–${it.toPage}` : it.toPage != null ? `to p. ${it.toPage}` : 'the whole book'
    r.name = it.label || `${s.title}, ${range}`
    const end = it.toPage ?? s.totalPages
    const start = it.fromPage ?? 0
    const at = s.currentPage ?? 0
    if (s.status === 'finished' || (end != null && at >= end)) r.auto = true
    else if (end != null && end > start) r.part = Math.max(0, Math.min(1, (at - start) / (end - start)))
    r.text = s.status === 'finished' ? 'finished' : end != null ? `p. ${at || 0} of ${end}` : s.currentPage ? `p. ${at}` : 'not started'
  } else if (it.kind === 'notes') {
    const n = noteOf(l, it.noteId)
    if (!n) return { ...r, done: it.done, part: it.done ? 1 : 0, missing: !it.done && !!it.noteId, name: it.label || 'Notes' }
    r.name = it.label || n.title || 'Untitled note'
    r.auto = noteHasWriting(n)
    r.text = r.auto ? 'written' : 'empty so far'
  } else if (it.kind === 'deck') {
    const t = topicOf(l, it.topicId)
    const sub = subjectOf(l, course.subjectId)
    const known = deckKnown(l, course.subjectId, it.topicId)
    const count = (l.cards ?? []).filter(deckFilter(l, it.topicId ? { topicId: it.topicId } : { subjectId: course.subjectId })).length
    r.name = it.label || `${t ? `${topicCode(l, t)} ${t.name}` : sub?.name ?? 'Subject'} deck · ${count} card${count === 1 ? '' : 's'}`
    r.auto = known != null && known >= DECK_KNOWN
    r.part = known == null ? 0 : known / 100
    r.text = known == null ? 'no cards yet' : `${known}% known · ticks at ${DECK_KNOWN}%`
  } else if (it.kind === 'exam') {
    const e = (l.exams ?? []).find((x) => x.id === it.examId)
    if (!e) return { ...r, missing: !!it.examId, name: it.label || 'Exam', text: 'pick a saved exam' }
    const best = bestScore(l, e.id)
    r.name = it.label || e.name
    r.auto = best != null && best >= course.passMark
    r.part = best == null ? 0 : Math.min(1, best / course.passMark)
    r.best = best
    r.text = best == null ? `not taken · ticks at ${course.passMark}%` : `best ${best}% · ticks at ${course.passMark}%`
  } else {
    r.name = it.label || (it.kind === 'score' ? 'Logged score' : 'Other')
    if (scoreItemInfo(it)) {
      const best = itemBestScore(l, course.id, it.id)
      r.scored = true
      r.best = best
      r.auto = best != null && best >= course.passMark
      r.part = best == null ? 0 : Math.min(1, best / course.passMark)
      r.text = best == null ? (it.kind === 'score' ? `log a score · ticks at ${course.passMark}%` : '') : `best ${best}% · ticks at ${course.passMark}%`
    }
  }
  r.done = r.auto || it.done
  if (r.done) r.part = 1
  return r
}

/** Every module with its items' progress, done flag and counts. */
export function moduleRows(l, course) {
  return course.modules.map((m, i) => {
    const items = m.items.map((it) => ({ it, p: itemProgress(l, course, it) }))
    const done = items.length > 0 && items.every((x) => x.p.done)
    return { m, n: i + 1, items, done, doneCount: items.filter((x) => x.p.done).length }
  })
}

/** The whole course at a glance. */
export function courseSummary(l, course, now = new Date()) {
  const today = todayKey(now)
  const rows = moduleRows(l, course)
  const current = rows.find((r) => !r.done) ?? null
  const allItems = rows.flatMap((r) => r.items)
  const itemsDone = allItems.filter((x) => x.p.done).length
  const behind = current?.m.target && current.m.target < today ? daysBetween(current.m.target, today) : 0
  const from = course.startDate ?? (course.createdAt ? todayKey(new Date(course.createdAt)) : null)
  const minutes = (l.sessions ?? []).filter((s) => s.subjectId === course.subjectId && (!from || s.date >= from)).reduce((a, s) => a + s.minutes, 0)
  const scores = rows.flatMap((r) => r.items).filter((x) => x.it.kind === 'exam' && x.p.best != null).map((x) => x.p.best)
  const lastTarget = [...course.modules].reverse().find((m) => m.target)?.target ?? null
  return {
    rows,
    current,
    finished: rows.length > 0 && !current,
    modulesDone: rows.filter((r) => r.done).length,
    itemsDone,
    itemsTotal: allItems.length,
    pct: allItems.length ? Math.round((itemsDone / allItems.length) * 100) : 0,
    behind,
    status: !rows.length ? 'empty' : !current ? 'finished' : behind > 0 ? 'behind' : from && from > today ? 'not-started' : 'on',
    minutes,
    avgExam: scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null,
    from,
    end: lastTarget,
    estimate: scheduleEstimate(course, rows, current, from, now),
  }
}

/**
 * "At your pace you'll finish around …": items done so far ÷ days since the course started (at least a week),
 * then the items left in the current module and in the course at that rate. Null until something is done.
 */
export function scheduleEstimate(course, rows, current, from, now = new Date()) {
  if (!current || !from) return null
  const today = todayKey(now)
  const done = rows.reduce((a, r) => a + r.doneCount, 0)
  const days = Math.max(7, daysBetween(from, today))
  if (!done || from > today) return null
  const perDay = done / days
  const leftHere = current.items.length - current.doneCount
  const leftAll = rows.reduce((a, r) => a + r.items.length - r.doneCount, 0)
  const moduleBy = addDays(today, Math.ceil(leftHere / perDay))
  return {
    perWeek: Math.round(perDay * 7 * 10) / 10,
    moduleBy,
    courseBy: addDays(today, Math.ceil(leftAll / perDay)),
    early: current.m.target ? daysBetween(moduleBy, current.m.target) : null, // + days ahead of the target, − behind
  }
}

/** The course for the Home line: the one whose subject you studied last, else the first unfinished one. */
export function focusCourse(l, now = new Date()) {
  const open = (l.courses ?? []).filter((c) => c.modules.length && !courseSummary(l, c, now).finished)
  if (!open.length) return null
  const last = [...(l.sessions ?? [])].sort((a, b) => (b.date + (b.createdAt ?? '')).localeCompare(a.date + (a.createdAt ?? '')))[0]
  return open.find((c) => c.subjectId === (l.timer?.subjectId ?? last?.subjectId)) ?? open[0]
}

/** "Human Anatomy I · Module 3 of 8 · due Jan 20" pieces for Home. */
export function courseLine(l, now = new Date()) {
  const c = focusCourse(l, now)
  if (!c) return null
  const s = courseSummary(l, c, now)
  return { id: c.id, name: c.name, n: s.current.n, of: c.modules.length, title: s.current.m.title, due: s.current.m.target, behind: s.behind }
}

// ---------- Changing courses ----------

/** Problem with a course form, or null. */
export function courseProblem(f) {
  if (!str(f.name).trim()) return 'Give the course a name.'
  if (!f.subjectId) return 'Pick a subject.'
  if ((f.modules ?? []).some((m) => !str(m.title).trim())) return 'Every module needs a title.'
  return null
}

/** Add or change a course. Returns { learning, id }. */
export function saveCourse(l, f, now = new Date()) {
  const id = f.id ?? makeId()
  const prev = courseOf(l, id)
  const course = {
    id,
    name: str(f.name, 160).trim(),
    subjectId: f.subjectId,
    goal: str(f.goal, 600),
    startDate: isValidDateKey(f.startDate) ? f.startDate : todayKey(now),
    passMark: Number(f.passMark) >= 1 && Number(f.passMark) <= 100 ? Math.round(Number(f.passMark)) : DEFAULT_PASS,
    createdAt: prev?.createdAt ?? stamp(now),
    modules: (f.modules ?? []).map((m) => ({
      id: m.id ?? makeId(),
      title: str(m.title, 200).trim(),
      target: isValidDateKey(m.target) ? m.target : null,
      items: (m.items ?? []).map((it) => ({ ...it, id: it.id ?? makeId(), done: it.kind !== 'exam' && it.done === true })),
    })),
  }
  const courses = prev ? (l.courses ?? []).map((c) => (c.id === id ? course : c)) : [...(l.courses ?? []), course]
  return { learning: { ...l, courses }, id }
}

export function removeCourse(l, id) {
  const scores = (l.scores ?? []).map((s) => (s.itemRef?.courseId === id ? { ...s, itemRef: null } : s))
  return { ...l, courses: (l.courses ?? []).filter((c) => c.id !== id), ...(l.scores ? { scores } : {}) }
}

/** Tick or untick an item by hand (not exams: those tick from your score). */
export function toggleItem(l, courseId, moduleId, itemId) {
  return {
    ...l,
    courses: (l.courses ?? []).map((c) =>
      c.id !== courseId ? c : { ...c, modules: c.modules.map((m) => (m.id !== moduleId ? m : { ...m, items: m.items.map((it) => (it.id === itemId && it.kind !== 'exam' ? { ...it, done: !it.done } : it)) })) },
    ),
  }
}

/** Search courses and their modules. */
export function searchCourses(l, hit) {
  const out = []
  for (const c of l.courses ?? []) {
    const sub = subjectOf(l, c.subjectId)
    if (hit(c.name, c.goal, sub?.name)) out.push({ kind: 'course', id: c.id, title: c.name, sub: `Course · ${sub?.name ?? ''} · ${c.modules.length} modules` })
    c.modules.forEach((m, i) => {
      if (hit(m.title)) out.push({ kind: 'course', id: c.id, title: `${i + 1}. ${m.title}`, sub: `Module · ${c.name}` })
    })
  }
  return out
}
