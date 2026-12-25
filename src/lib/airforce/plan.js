// Every study assignment in the order it's meant to be done (Step 225): the book's lessons, reviews that
// come back after a few days and weeks, practice exams, and extra work where a score was low.
//
// An assignment: { id, kind, title, short, subject, chapter, pages, minutes, … , after: [ids], wait }
//   kind: lesson · questions · review · exam · check (going over an exam) · weak · cat (computer-style set) · prep
//   after = what has to be done first; wait = { id, days }: at least that many days after it was done

import { SUBJECTS, subjectName } from '../study'
import { CHAPTERS } from './curriculum'

/** A set scored under this is worth another go. */
export const PASS = 80

/** Short names for the calendar. */
export const SHORT = { ar: 'Arithmetic', mk: 'Math', wk: 'Words', pc: 'Reading', gs: 'Science', mc: 'Mechanical', ei: 'Electronics', as: 'Auto & Shop', ao: 'Assembling' }

const full = (ar, wk, pc, mk) => [['ar', 30, ar], ['wk', 35, wk], ['pc', 15, pc], ['mk', 25, mk]]
const ALL = [['gs', 25, 11], ...full(36, 11, 13, 24), ['ei', 20, 9], ['as', 25, 11], ['mc', 25, 19], ['ao', 25, 15]]
const AFQT = full(36, 11, 13, 24)
/** The book's five practice exams: [subject, questions, minutes] in test order. */
export const EXAMS = [
  { id: 'exam1', title: 'Practice Exam 1', what: 'Your starting point', pages: [377, 428], parts: ALL },
  { id: 'afqt1', title: 'AFQT Practice Exam 1', what: 'After the word and math chapters', pages: [531, 558], parts: AFQT },
  { id: 'exam2', title: 'Practice Exam 2', what: 'The halfway check', pages: [429, 478], parts: ALL },
  { id: 'afqt2', title: 'AFQT Practice Exam 2', what: 'After every chapter but one', pages: [559, 587], parts: AFQT },
  { id: 'exam3', title: 'Practice Exam 3', what: 'Ready for the real one?', pages: [479, 530], parts: ALL },
]
const examMinutes = (e) => e.parts.reduce((n, p) => n + p[2], 0)

const chapterOf = (n) => CHAPTERS.find((c) => c.n === n)

function lessons(n) {
  const c = chapterOf(n)
  return c.sessions.map((s, i) => ({
    ...s,
    // "Questions: easy" says too little away from its chapter.
    title: /^(Questions|Practice set|Fix|Repair)/.test(s.title) ? `${s.title} (Chapter ${n})` : s.title,
    kind: s.questions ? 'questions' : 'lesson',
    chapter: n,
    subject: c.subject,
    short: `Ch ${n}: ${s.title.replace(/^Questions: /, 'questions, ')}`,
    after: i ? [c.sessions[i - 1].id] : [],
  }))
}

/** Reviews of a chapter: a few days later, two weeks later and, for the four AFQT subjects, five weeks later. */
function reviews(n) {
  const c = chapterOf(n)
  const last = c.sessions.at(-1).id
  const afqt = SUBJECTS.find((s) => s.id === c.subject)?.afqt
  const text = [
    'Write down everything you remember about each point below, then check it against the book. Redo one question from each type you missed.',
    'Do ten mixed questions from the chapter without notes: the ones you missed first. Reread only the pages behind a miss.',
    'Ten questions from the chapter at test speed. If you miss more than two, reread those pages this week.',
  ]
  return [3, 14, 35].slice(0, afqt ? 3 : 2).map((days, i) => ({
    id: `r${String(n).padStart(2, '0')}-${i + 1}`,
    kind: 'review', chapter: n, subject: c.subject, pages: c.pages, minutes: i ? 25 : 20, level: 2,
    title: `Review ${i + 1}: ${c.title}`, short: `Ch ${n}: review ${i + 1}`,
    do: text[i], know: c.review, after: [last], wait: { id: last, days }, ...(i ? { questions: 10 } : {}),
  }))
}

function exam(id) {
  const e = EXAMS.find((x) => x.id === id)
  const day = { id, kind: 'exam', title: e.title, short: e.title, subject: null, pages: e.pages, minutes: examMinutes(e), level: 3, parts: e.parts, do: `${e.what}. Take it in one sitting with the timer, no calculator, no notes, scratch paper only. Then mark it and enter how many you got right in each part.`, after: [] }
  const go = (n, title, subjects) => ({
    id: `${id}-check${n}`, kind: 'check', title: `${e.title}: ${title}`, short: `${e.title.replace('Practice ', '')}: go over`, subject: null, pages: e.pages, minutes: 60, level: 2,
    do: `Go through every miss in ${subjects}. Write next to each one why you missed it (didn’t know it, misread it, ran out of time), redo it from scratch, and make a flashcard for each fact you didn’t know.`, after: [n > 1 ? `${id}-check${n - 1}` : id],
  })
  const checks = e.parts.length > 4 ? [go(1, 'words and math', 'the word, reading and math parts'), go(2, 'science and technical', 'the science, electronics, auto and shop, mechanical and assembling parts')] : [go(1, 'your misses', 'all four parts')]
  const last = checks.at(-1).id
  return [day, ...checks, { id: `${id}-weak`, kind: 'weak', title: `Weakest subjects after ${e.title}`, short: 'Weak spots', subject: null, minutes: 45, level: 2, do: 'Spend 15 minutes on each of your three weakest subjects, listed below: reread the pages behind your misses, then do five questions on each.', after: [last] }]
}

const mixed = (n, after) => ({
  id: `mix${n}`, kind: 'review', title: `Mixed review ${n}`, short: `Mixed review ${n}`, subject: null, minutes: 30, level: 2, questions: 15,
  do: 'Pick 15 questions from chapters you’ve finished, no more than three from any one set, and start with ones you missed before. Do them at about 45 seconds each (2 to 3 minutes for math word problems), then mark them.', after: [after],
})

const CAT = [
  { id: 'cat-ar', subject: 'ar', title: 'Computer-style set: Arithmetic Reasoning', minutes: 55, questions: 15 },
  { id: 'cat-mk', subject: 'mk', title: 'Computer-style set: Mathematics Knowledge', minutes: 31, questions: 15 },
  { id: 'cat-words', subject: 'wk', title: 'Computer-style set: Word Knowledge', minutes: 9, questions: 15 },
  { id: 'cat-pc', subject: 'pc', title: 'Computer-style set: Paragraph Comprehension', minutes: 27, questions: 10 },
].map((x) => ({ ...x, kind: 'cat', short: `Computer-style: ${SHORT[x.subject]}`, level: 3, after: [], do: 'Practice the way the real computer test works: answer each question once, in order, and never go back. Use the book’s online question bank (page 32), or questions you haven’t done yet.' }))

const prep = (id, title, pages, minutes, what, after) => ({ id, kind: 'prep', title, short: title, subject: null, pages, minutes, level: 1, do: what, after: [after] })

/** Several lists dealt out evenly into one, each keeping its own order. */
export function blend(...lists) {
  const all = lists.flatMap((l) => l.map((x, i) => ({ x, at: (i + 0.5) / l.length })))
  return all.map((e, i) => ({ ...e, i })).sort((a, b) => a.at - b.at || a.i - b.i).map((e) => e.x)
}
/** A chapter's reviews go straight after its last lesson; they then wait for their day. */
const withReviews = (list, chapters) => {
  const last = new Map(chapters.map((n) => [chapterOf(n).sessions.at(-1).id, reviews(n)]))
  return list.flatMap((x) => [x, ...(last.get(x.id) ?? [])])
}
/** A mixed review after every 14 lessons or so. */
function withMixed(list) {
  let seen = 0
  let n = 0
  return list.flatMap((x) => {
    if (x.kind !== 'lesson' && x.kind !== 'questions') return [x]
    seen += 1
    return seen >= 20 && seen % 14 === 6 ? [x, mixed(++n, x.id)] : [x]
  })
}

/** Parts of the plan, in order. A chapter also waits for the chapter it builds on. */
export const PHASES = [
  { id: 'start', title: 'How the test works, and your starting point' },
  { id: 'afqt', title: 'Words, reading and math' },
  { id: 'mech', title: 'Mechanical, auto and shop' },
  { id: 'tech', title: 'Electronics and science' },
  { id: 'ao', title: 'Assembling Objects' },
  { id: 'final', title: 'Final preparation' },
]
const BUILDS_ON = { 7: 6, 8: 7, 9: 8, 11: 10, 12: 11 }

function build() {
  const chapters = (...ns) => ns.flatMap(lessons)
  const [strategy1, strategy2, strategy3] = [lessons(1), lessons(2), lessons(3)]
  const phases = {
    start: [...strategy1, ...exam('exam1'), ...strategy3.slice(0, 1), ...strategy2, ...strategy3.slice(1)],
    afqt: [...withReviews(blend(chapters(4, 5), chapters(6, 7, 8, 9)), [4, 5, 6, 7, 8, 9]), ...exam('afqt1')],
    mech: [...withReviews(blend(chapters(15), chapters(13, 14)), [13, 14, 15]), ...exam('exam2')],
    tech: [...withReviews(blend(chapters(16), chapters(10, 11, 12)), [10, 11, 12, 16]), ...exam('afqt2')],
    ao: withReviews(chapters(17), [17]),
    final: [
      ...CAT,
      ...exam('exam3'),
      prep('tips-1', 'Last tips from the book', [591, 597], 30, 'Read Chapters 28 and 29. Pick the three tips that would have helped you most on your last practice exam and write them on your rule card.', 'exam3-weak'),
      prep('tips-2', 'Raising your math score', [599, 602], 20, 'Read Chapter 30, then write the geometry and rate formulas from memory.', 'tips-1'),
      prep('ready', 'Test-day check', [37, 38], 20, 'Reread the test-day pages. Lay out your ID and glasses if you wear them, check the time and place, go through your flashcards once, and stop early.', 'tips-2'),
    ],
  }
  const list = withMixed(PHASES.flatMap((p) => phases[p.id].map((x) => ({ ...x, phase: p.id }))))
  let phase = null
  for (const x of list) {
    phase = x.phase ?? phase
    x.phase = phase
    const c = x.chapter && chapterOf(x.chapter)
    if (c && x.id === c.sessions[0].id && BUILDS_ON[x.chapter]) x.after = [chapterOf(BUILDS_ON[x.chapter]).sessions.at(-1).id]
  }
  // Exams wait for the chapters before them (not for reviews, which can come later).
  const lastOf = (...ns) => ns.map((n) => chapterOf(n).sessions.at(-1).id)
  const waits = { exam1: lastOf(1), afqt1: lastOf(5, 9), exam2: ['afqt1-weak', ...lastOf(14, 15)], afqt2: ['exam2-weak', ...lastOf(12, 16)], exam3: ['afqt2-weak', ...lastOf(17), 'cat-ar', 'cat-mk', 'cat-words', 'cat-pc'] }
  return list.map((x) => (waits[x.id] ? { ...x, after: waits[x.id] } : x))
}

export const PLAN = build()
const BY_ID = new Map(PLAN.map((x) => [x.id, x]))

export const percentOf = (r) => (r?.total && r.right != null ? Math.round((r.right / r.total) * 100) : null)

/**
 * The plan with extra work added where a scored set went badly: go back over it, then try again.
 * It comes up to twice per set, so a hard topic can't take over the plan.
 */
export function studyItems(af) {
  const again = (x, n) => ({
    id: `${x.id}.again${n}`, kind: 'weak', again: x.id, chapter: x.chapter, subject: x.subject, pages: x.pages, phase: x.phase,
    title: `Go back over: ${x.title.replace(/^Questions: /, 'questions, ')}`, short: `${x.chapter ? `Ch ${x.chapter}` : SHORT[x.subject] ?? 'Mixed'}: go back over`, minutes: 30, level: x.level, questions: Math.min(10, x.questions),
    do: `You scored under ${PASS}%. Reread the pages behind each miss, redo the missed questions from a blank page, then answer ${Math.min(10, x.questions)} from this set again and enter your new score.`,
    after: [n > 1 ? `${x.id}.again${n - 1}` : x.id], wait: { id: n > 1 ? `${x.id}.again${n - 1}` : x.id, days: 2 },
  })
  const low = (id) => af.items[id]?.done && percentOf(af.items[id]) != null && percentOf(af.items[id]) < PASS
  return PLAN.flatMap((x) => {
    if (!x.questions) return [x]
    const out = [x]
    if (low(x.id)) out.push(again(x, 1))
    if (low(`${x.id}.again1`)) out.push(again(x, 2))
    // Something already done stays in the list even if the first score was corrected later.
    for (const n of [1, 2]) if (af.items[`${x.id}.again${n}`]?.done && !out.some((y) => y.id === `${x.id}.again${n}`)) out.push(again(x, n))
    return out
  })
}
export const planItem = (id) => BY_ID.get(id) ?? null

// ---------- How each subject is going ----------

/** Every score for a subject, oldest first: { date, pct, total, from }. */
export function subjectScores(af, items = studyItems(af)) {
  const out = Object.fromEntries(SUBJECTS.map((s) => [s.id, []]))
  for (const x of items) {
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
export function subjectProgress(af, items = studyItems(af)) {
  const scores = subjectScores(af, items)
  return SUBJECTS.map((s) => {
    const mine = items.filter((x) => x.subject === s.id && !x.again)
    const settled = (x) => af.items[x.id]?.done || af.items[x.id]?.skip
    let n = 0
    let right = 0
    for (const r of [...scores[s.id]].reverse()) {
      if (n >= 20) break
      n += r.total
      right += (r.pct / 100) * r.total
    }
    const pct = n ? Math.round((right / n) * 100) : null
    const lessons = mine.filter((x) => x.kind !== 'review' && x.kind !== 'cat')
    const taught = lessons.length > 0 && lessons.every(settled)
    const done = mine.filter(settled).length
    return { ...s, name: subjectName(s.id), done, total: mine.length, pct, count: n, scores: scores[s.id], level: taught && pct != null && pct >= PASS ? 'solid' : done || n ? 'learning' : 'new' }
  })
}
export const LEVELS = { solid: 'Solid', learning: 'Learning', new: 'Not started' }

/** The three subjects most in need of work: the lowest recent scores. Assembling Objects counts for no Air Force job. */
export const weakest = (af, items) =>
  subjectProgress(af, items).filter((s) => s.pct != null && s.id !== 'ao').sort((a, b) => a.pct - b.pct).slice(0, 3)

/** Time spent: what you entered, or the assignment's own estimate; plus time logged by hand. */
export function studyMinutes(af, items = studyItems(af)) {
  return items.reduce((n, x) => n + (af.items[x.id]?.done ? (af.items[x.id].minutes ?? x.minutes) : 0), 0) + af.log.reduce((n, l) => n + l.minutes, 0)
}

/** Where to watch or read more. */
export const LINKS = {
  math: [
    { name: 'Math Boot Camp videos (Grammar Hero)', url: 'https://www.youtube.com/playlist?list=PLhlU-GzAQeG2ete7N8QjR2dDN_CaIH67z' },
    { name: 'ASVAB formula sheet', url: 'https://www.asvabapp.com/Reference.pdf' },
  ],
  all: [{ name: 'Videos for every subject (Grammar Hero)', url: 'https://www.youtube.com/@GrammarHero/playlists' }],
  mc: [{ name: 'Mechanical guide (Union Test Prep)', url: 'https://uniontestprep.com/asvab/study-guide/mechanical-comprehension/pages/1' }],
  gs: [{ name: 'Science guide (Union Test Prep)', url: 'https://uniontestprep.com/asvab/study-guide/general-science/' }],
  ei: [{ name: 'Electronics guide (Union Test Prep)', url: 'https://uniontestprep.com/asvab/study-guide/electronics-information/' }],
  as: [{ name: 'Auto and Shop guide (Union Test Prep)', url: 'https://uniontestprep.com/asvab/study-guide/auto-and-shop-information/' }],
}
/** Videos and guides for an assignment. */
export function linksFor(x) {
  if (!x.subject) return x.kind === 'weak' || x.kind === 'check' ? LINKS.all : []
  return [...(['ar', 'mk'].includes(x.subject) ? LINKS.math : []), ...(LINKS[x.subject] ?? []), ...LINKS.all]
}
