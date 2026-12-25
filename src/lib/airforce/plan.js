// The study plan (Step 227): the book's chapters in order, then its practice tests. Every chapter is one assignment with the same four steps: read it, read your study notes, do the practice
// problems, watch Grammar Hero on its topics. Chapters 1 to 3 are only read. Nothing comes back for review, and nothing jumps ahead.
//
// An assignment: { id, kind: 'chapter' | 'exam', title, short, subject, chapter, pages, minutes, steps, … }
//   steps: [{ key, name, word, text, minutes, of }]   word = for the calendar ("read"); of = the lessons of
//   the older plans it stands for (carryOver)

import { SUBJECTS, subjectName } from '../study'
import { CHAPTERS } from './curriculum'

/** A set scored under this is worth going over before you move on. */
export const PASS = 80

const AFQT = [['ar', 30, 36], ['wk', 35, 11], ['pc', 15, 13], ['mk', 25, 24]]
const ALL = [['gs', 25, 11], ...AFQT, ['ei', 20, 9], ['as', 25, 11], ['mc', 25, 19], ['ao', 25, 15]]
/** The book's five practice tests, the two short ones first: [subject, questions, minutes] in test order. */
export const EXAMS = [
  { id: 'afqt1', title: 'AFQT Practice Exam 1', pages: [531, 558], parts: AFQT },
  { id: 'afqt2', title: 'AFQT Practice Exam 2', pages: [559, 587], parts: AFQT },
  { id: 'exam1', title: 'Practice Exam 1', pages: [377, 428], parts: ALL },
  { id: 'exam2', title: 'Practice Exam 2', pages: [429, 478], parts: ALL },
  { id: 'exam3', title: 'Practice Exam 3', pages: [479, 530], parts: ALL },
]

// ---------- The steps ----------

/** Our estimates, in minutes. */
const A_PAGE = 5
const NOTES = 20
const A_VIDEO = 10
/** Reading or problems longer than this are split in two, so they fit a workday. */
const READING = 60
const PROBLEMS = 80

const five = (n) => Math.ceil(n / 5) * 5
const pagesOf = ([a, b]) => (a === b ? `Page ${a}` : `Pages ${a}–${b}`)

function readSteps(pages, sections) {
  const [first, last] = pages
  const count = last - first + 1
  const parts = Math.ceil((count * A_PAGE) / READING)
  // Split where a topic starts, as near to even as it gets.
  const starts = [...new Set(sections.map((s) => s.pages[0]))].filter((p) => p > first)
  const cuts = Array.from({ length: parts - 1 }, (_, i) => first + (count * (i + 1)) / parts).map((at) => starts.reduce((a, b) => (Math.abs(b - at) < Math.abs(a - at) ? b : a), Math.round(at)))
  const from = [first, ...cuts]
  return from.map((a, i) => {
    const range = [a, i + 1 < from.length ? from[i + 1] - 1 : last]
    const mine = sections.filter((s) => s.pages[0] >= (i ? a : 0) && (i + 1 === from.length || s.pages[0] < from[i + 1]))
    return { key: `read${i + 1}`, name: 'Read the chapter', word: 'read', text: `${pagesOf(range)}.`, minutes: five((range[1] - a + 1) * A_PAGE), of: mine.map((s) => s.id).filter(Boolean) }
  })
}

function problemSteps(c) {
  const groups = []
  for (const p of c.problems) {
    const last = groups.at(-1)
    if (last && last.reduce((n, x) => n + x.minutes, 0) + p.minutes <= PROBLEMS) last.push(p)
    else groups.push([p])
  }
  let at = 1
  return groups.map((g, i) => {
    const n = g.reduce((a, p) => a + p.questions, 0)
    const text = `Questions ${at}–${at + n - 1}${i ? '' : `, starting on page ${c.pages[1] + 1}`}. Check your answers and look at what you missed.`
    at += n
    return { key: `do${i + 1}`, name: 'Do the practice problems', word: 'problems', text, minutes: g.reduce((a, p) => a + p.minutes, 0), of: g.map((p) => p.id) }
  })
}

const notesStep = { key: 'notes', name: 'Read your study notes', word: 'notes', text: 'Your notes for this chapter.', minutes: NOTES, of: [] }
const sum = (list, key) => list.reduce((n, x) => n + x[key], 0)

function chapter(c) {
  // The chapters about the test itself have nothing to study: reading them is all.
  const steps = !c.problems.length ? readSteps(c.pages, c.sections) : [
    ...readSteps(c.pages, c.sections),
    notesStep,
    ...problemSteps(c),
    { key: 'watch', name: 'Watch Grammar Hero', word: 'videos', text: `About ${c.videos.length * A_VIDEO} minutes on ${c.videos.length > 1 ? 'these topics' : 'this topic'}.`, minutes: c.videos.length * A_VIDEO, of: [] },
  ]
  const questions = sum(c.problems, 'questions')
  const notes = [...c.sections, ...c.problems].map((x) => x.note).filter(Boolean)
  return {
    id: `ch${String(c.n).padStart(2, '0')}`, kind: 'chapter', chapter: c.n, subject: c.subject, pages: c.pages,
    title: `Chapter ${c.n}: ${c.title}`, short: `Ch ${c.n}`, steps, minutes: sum(steps, 'minutes'),
    topics: c.sections.map((s) => ({ name: s.title, pages: s.pages })), videos: c.videos, notes,
    ...(questions ? { questions } : {}),
  }
}

function exam(e) {
  const minutes = e.parts.reduce((n, p) => n + p[2], 0)
  const steps = [
    { key: 'take', name: 'Take the whole test', word: 'test', text: 'In one sitting, with the timer. No notes and no calculator.', minutes, of: [] },
    { key: 'check', name: 'Check your answers', word: 'answers', text: 'Look at why you missed what you missed. The answers come right after the test.', minutes: minutes > 120 ? 45 : 30, of: [] },
  ]
  return { ...e, kind: 'exam', chapter: null, subject: null, short: e.title, steps, minutes: sum(steps, 'minutes'), notes: [] }
}

const TIPS = {
  id: 'tips', kind: 'chapter', chapter: 28, subject: null, pages: [591, 602], title: 'Chapters 28–30: Test-day mistakes and AFQT tips', short: 'Ch 28–30',
  steps: [{ key: 'read1', name: 'Read the chapters', word: 'read', text: 'Pages 591–602.', minutes: 50, of: [] }, { ...notesStep, text: 'Your notes for these chapters.' }],
  minutes: 70, topics: [], videos: [], notes: [],
}

export const PLAN = [...CHAPTERS.map(chapter), TIPS, ...EXAMS.map(exam)]
const BY_ID = new Map(PLAN.map((x) => [x.id, x]))
export const planItem = (id) => BY_ID.get(id) ?? null

export const percentOf = (r) => (r?.total && r.right != null ? Math.round((r.right / r.total) * 100) : null)

// ---------- What's done ----------

/** The steps of an assignment ticked so far (or on one day). */
export const tickedSteps = (af, x, date = null) => {
  const at = af.items[x.id]?.steps ?? {}
  return x.steps.filter((s) => (date ? at[s.key] === date : at[s.key]))
}
/** What's left of an assignment, in minutes. */
export const leftOf = (af, x) => x.minutes - sum(tickedSteps(af, x), 'minutes')

/** A search of Grammar Hero's channel for each topic of a chapter, and the playlists. */
export function videosFor(x) {
  if (!x.videos?.length) return []
  return [
    ...x.videos.map((name) => ({ name, url: `https://www.youtube.com/@GrammarHero/search?query=${encodeURIComponent(name)}` })),
    ...(['ar', 'mk'].includes(x.subject) ? [{ name: 'Math Boot Camp playlist', url: 'https://www.youtube.com/playlist?list=PLhlU-GzAQeG2ete7N8QjR2dDN_CaIH67z' }] : []),
    { name: 'All playlists', url: 'https://www.youtube.com/@GrammarHero/playlists' },
  ]
}

// ---------- From the older plans ----------

/** Ids of the plans before this one: lessons ("c04-07", or joined, "c04-07_08"), reviews, and the rest. */
const LESSONS = /^c(\d\d)-(\d\d(?:_\d\d)*)$/
const OTHER = /^(r\d\d-\d|mix\d+|cat-\w+|(exam|afqt)\d-(check\d?|weak)|tips-[12]|ready|c\d\d-[\d_]+\.again\d|[\w-]+\.again\d)$/
const CAT = { 'cat-ar': 'ar', 'cat-mk': 'mk', 'cat-words': 'wk', 'cat-pc': 'pc' }
const subjectOfOld = (id) => CAT[id.split('.')[0]] ?? CHAPTERS.find((c) => c.n === Number(/^[cr](\d\d)-/.exec(id)?.[1]))?.subject ?? null

/** Chapters 1 to 3 had notes and videos at first. If the reading is ticked, nothing is left: they're done. */
function readOnlyDone(af) {
  const items = PLAN.filter((x) => x.steps.every((s) => s.word === 'read') && !af.items[x.id]?.done && leftOf(af, x) === 0).map((x) => [x.id, { ...af.items[x.id], done: x.steps.map((s) => af.items[x.id].steps[s.key]).sort().at(-1) }])
  return items.length ? { ...af, items: { ...af.items, ...Object.fromEntries(items) } } : af
}

/**
 * Work done in the plans before Step 227, carried over: a chapter is done when all its lessons and questions
 * were; otherwise the steps they cover are ticked. Scores and time spent are always kept.
 */
export function carryOver(raw) {
  const af = readOnlyDone(raw)
  const old = Object.keys(af.items).filter((id) => LESSONS.test(id) || OTHER.test(id))
  if (!old.length) return af
  const items = Object.fromEntries(Object.entries(af.items).filter(([id]) => !old.includes(id)))
  const scores = [...af.scores]
  const log = [...af.log]
  const keepScore = (id, subject, r) => {
    if (percentOf(r) != null && r.done && subject && !scores.some((s) => s.id === `was-${id}`)) scores.push({ id: `was-${id}`, what: subject, value: percentOf(r), date: r.done })
  }
  const lessons = new Map() // lesson id → { date } or { skip }
  const sets = [] // question sets done: { id, chapter, r }
  const videos = new Map()
  for (const id of old) {
    const r = af.items[id]
    const m = LESSONS.exec(id)
    if (!m) {
      keepScore(id, subjectOfOld(id), r)
      if (r.done && !log.some((l) => l.id === `was-${id}`)) log.push({ id: `was-${id}`, subject: subjectOfOld(id), minutes: r.minutes ?? 25, date: r.done })
      continue
    }
    const ids = m[2].split('_').map((n) => `c${m[1]}-${n}`)
    const n = Number(m[1])
    if (r.video) videos.set(n, r.video)
    if (r.done && r.total) sets.push({ id, n, ids, r })
    ids.forEach((l, i) => {
      const set = CHAPTERS.find((c) => c.n === n)?.problems.some((p) => p.id === l)
      const date = r.done ?? r.steps?.[set ? `do${i + 1}` : 'read']
      if (date) lessons.set(l, { date })
      else if (r.skip) lessons.set(l, { skip: true })
    })
  }
  for (const x of PLAN.filter((y) => y.kind === 'chapter')) {
    const mine = x.steps.filter((s) => s.of.length)
    const all = mine.flatMap((s) => s.of)
    const dates = (ids) => ids.map((l) => lessons.get(l)?.date).filter(Boolean).sort()
    const scored = sets.filter((s) => s.n === x.chapter)
    const now = items[x.id] ?? {}
    const video = videos.has(x.chapter) ? { video: videos.get(x.chapter) } : {}
    let next = null
    let whole = false
    if (all.length && all.every((l) => lessons.has(l))) {
      const last = dates(all).at(-1)
      whole = x.questions > 0 && sum(scored.map((s) => s.r), 'total') === x.questions
      next = last ? { ...video, done: last, ...(whole ? { right: sum(scored.map((s) => s.r), 'right'), total: x.questions } : {}), ...now } : { skip: true, ...now }
    } else {
      const steps = Object.fromEntries(mine.filter((s) => s.of.every((l) => lessons.get(l)?.date)).map((s) => [s.key, dates(s.of).at(-1)]))
      if (Object.keys(steps).length || video.video) next = { ...video, ...now, ...(Object.keys(steps).length ? { steps: { ...steps, ...now.steps } } : {}) }
    }
    if (next) items[x.id] = next
    if (!whole) for (const s of scored) keepScore(s.id, x.subject, s.r)
  }
  if (af.items['tips-1']?.done && af.items['tips-2']?.done && !items.tips) items.tips = { done: af.items['tips-2'].done }
  return { ...af, items, scores, log }
}

// ---------- How each subject is going ----------

/** Every score for a subject, oldest first: { date, pct, total, from }. */
export function subjectScores(af) {
  const out = Object.fromEntries(SUBJECTS.map((s) => [s.id, []]))
  for (const x of PLAN) {
    const r = af.items[x.id]
    if (!r?.done) continue
    for (const [id, p] of Object.entries(r.parts ?? {})) out[id]?.push({ date: r.done, pct: percentOf(p), total: p.total, from: x.title, exam: true })
    if (x.subject && percentOf(r) != null) out[x.subject].push({ date: r.done, pct: percentOf(r), total: r.total, from: x.title })
  }
  for (const s of af.scores) if (out[s.what]) out[s.what].push({ date: s.date, pct: s.value, total: 10, from: 'Added by hand' })
  for (const l of Object.values(out)) l.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
  return out
}

/** The nine subjects with progress and level: solid (the last 20 or more questions average 80%+), learning, or new. */
export function subjectProgress(af) {
  const scores = subjectScores(af)
  return SUBJECTS.map((s) => {
    const mine = PLAN.filter((x) => x.subject === s.id)
    const settled = (x) => af.items[x.id]?.done || af.items[x.id]?.skip
    let n = 0
    let right = 0
    for (const r of [...scores[s.id]].reverse()) {
      if (n >= 20) break
      n += r.total
      right += (r.pct / 100) * r.total
    }
    const pct = n ? Math.round((right / n) * 100) : null
    const done = mine.filter(settled).length
    const begun = done || n || mine.some((x) => tickedSteps(af, x).length)
    return { ...s, name: subjectName(s.id), done, total: mine.length, pct, count: n, scores: scores[s.id], level: done === mine.length && pct != null && pct >= PASS ? 'solid' : begun ? 'learning' : 'new' }
  })
}
export const LEVELS = { solid: 'Solid', learning: 'Learning', new: 'Not started' }

/** The three subjects most in need of work: the lowest recent scores. Assembling Objects counts for no Air Force job. */
export const weakest = (af) =>
  subjectProgress(af).filter((s) => s.pct != null && s.id !== 'ao').sort((a, b) => a.pct - b.pct).slice(0, 3)

/** Time spent: what you entered, or the assignment's own estimate; plus time logged by hand. */
export const studyMinutes = (af) => PLAN.reduce((n, x) => n + (af.items[x.id]?.done ? (af.items[x.id].minutes ?? x.minutes) : x.minutes - leftOf(af, x)), 0) + sum(af.log, 'minutes')
