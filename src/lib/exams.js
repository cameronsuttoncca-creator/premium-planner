// The Learning & Education Center, Stage 4b (Step 113): a question bank, saved exams, taking an exam, results.
//
// Added to data.learning:
//   questions [{ id, code: 'Q-ANAT-001', subjectId, topicId, type: 'mcq' | 'tf' | 'short' | 'calc', level, prompt,
//                choices: [text] (mcq), answer: index (mcq) | true/false (tf) | model text (short) | number (calc),
//                tolerance (calc, ± in the answer's units; blank = within 1%), unit, explanation, sourceId, page, createdAt }]
//   exams     [{ id, name, subjectIds, topicIds, count, weakestFirst, types, mode: 'exam' | 'practice', minutes, shuffle }]
//   attempt   null | { id, name, examId, mode, startedAt, minutes, pos, items: [{ questionId, order, response, flagged, checked, mark }] }
//   results   [{ id, name, examId, mode, date, finishedAt, seconds, items: [{ questionId, response, correct }] }]
// How often a question was asked and answered right is worked out from results, never stored twice.
import { todayKey } from './dates'
import { makeId } from './tasks'
import { subjectOf, topicOf, topicCode, logSession } from './learning'
import { addCards } from './flashcards'

export const Q_TYPES = ['mcq', 'tf', 'short', 'calc']
export const Q_TYPE_LABELS = { mcq: 'Multiple choice', tf: 'True / false', short: 'Short answer', calc: 'Calculation' }
export const Q_TYPE_TAGS = { mcq: 'MCQ', tf: 'T/F', short: 'SHORT', calc: 'CALC' }
export const LEVELS = ['easy', 'med', 'hard']
export const LEVEL_LABELS = { easy: 'Easy', med: 'Medium', hard: 'Hard' }
/** A blank exam builder. */
export const EMPTY_EXAM = { id: null, name: '', subjectIds: [], topicIds: [], count: 10, weakestFirst: false, types: [], mode: 'exam', minutes: 0, shuffle: true }
export const PASS_MARK = 70 // percent
export const WEAK_BELOW = 80 // topics under this share right count as weak

const str = (v, max = 4000) => (typeof v === 'string' ? v.slice(0, max) : '')
/** A number, also when typed with thousands commas ("1,000"); null when it isn't one. */
const num = (v) => {
  const t = typeof v === 'string' && /^\s*[-+]?\d{1,3}(,\d{3})+(\.\d*)?\s*$/.test(v) ? v.replace(/,/g, '') : v
  return t === '' || t == null || !Number.isFinite(Number(t)) ? null : Number(t)
}
const oneOf = (v, list, d) => (list.includes(v) ? v : d)
const stamp = (now) => (now instanceof Date ? now : new Date(now)).toISOString()

// ---------- Cleaning saved data ----------

function cleanQuestion(q, subIds, topicIds, sourceIds) {
  const type = oneOf(q.type, Q_TYPES, 'short')
  const choices = type === 'mcq' ? (Array.isArray(q.choices) ? q.choices : []).map((c) => str(c, 600)).slice(0, 8) : []
  let answer
  if (type === 'mcq') answer = Math.max(0, Math.min(choices.length - 1, Math.round(Number(q.answer) || 0)))
  else if (type === 'tf') answer = q.answer === true || q.answer === 'true'
  else if (type === 'calc') answer = num(q.answer)
  else answer = str(q.answer, 2000)
  return {
    id: String(q.id),
    code: str(q.code, 20).toUpperCase().replace(/[^A-Z0-9-]/g, '') || 'Q',
    subjectId: q.subjectId,
    topicId: topicIds.has(q.topicId) ? q.topicId : null,
    type,
    level: oneOf(q.level, LEVELS, 'med'),
    prompt: str(q.prompt).trim(),
    choices,
    answer,
    tolerance: type === 'calc' ? num(q.tolerance) : null,
    unit: type === 'calc' ? str(q.unit, 40) : '',
    explanation: str(q.explanation),
    sourceId: sourceIds.has(q.sourceId) ? q.sourceId : null,
    page: str(String(q.page ?? ''), 20),
    createdAt: typeof q.createdAt === 'string' ? q.createdAt : null,
  }
}

const cleanList = (v, ok) => (Array.isArray(v) ? [...new Set(v.filter(ok))] : [])

/** Clean the Stage 4b parts of data.learning. */
export function normalizeExams(raw, subIds, topicIds, sourceIds) {
  const questions = (Array.isArray(raw?.questions) ? raw.questions : [])
    .filter((q) => q && q.id && subIds.has(q.subjectId) && str(q.prompt).trim())
    .map((q) => cleanQuestion(q, subIds, topicIds, sourceIds))
    .filter((q) => q.type !== 'mcq' || q.choices.length >= 2)
  const qIds = new Set(questions.map((q) => q.id))
  const exams = (Array.isArray(raw?.exams) ? raw.exams : [])
    .filter((e) => e && e.id && str(e.name).trim())
    .map((e) => ({
      id: String(e.id),
      name: str(e.name, 120).trim(),
      subjectIds: cleanList(e.subjectIds, (x) => subIds.has(x)),
      topicIds: cleanList(e.topicIds, (x) => topicIds.has(x)),
      count: Math.max(1, Math.min(200, Math.round(Number(e.count) || 10))),
      weakestFirst: e.weakestFirst === true,
      types: cleanList(e.types, (x) => Q_TYPES.includes(x)),
      mode: e.mode === 'practice' ? 'practice' : 'exam',
      minutes: Math.max(0, Math.min(600, Math.round(Number(e.minutes) || 0))),
      shuffle: e.shuffle !== false,
    }))
  const cleanItem = (it) => ({
    questionId: it.questionId,
    order: Array.isArray(it.order) ? it.order.map(Number).filter(Number.isInteger) : null,
    response: it.response ?? null,
    flagged: it.flagged === true,
    checked: it.checked === true,
    mark: it.mark === true ? true : it.mark === false ? false : null,
  })
  const a = raw?.attempt
  const attempt =
    a && a.id && Array.isArray(a.items) && typeof a.startedAt === 'string'
      ? {
          id: String(a.id),
          name: str(a.name, 120) || 'Exam',
          examId: a.examId ?? null,
          mode: a.mode === 'practice' ? 'practice' : 'exam',
          startedAt: a.startedAt,
          minutes: Math.max(0, Math.round(Number(a.minutes) || 0)),
          pos: Math.max(0, Math.round(Number(a.pos) || 0)),
          marking: a.marking === true,
          items: a.items.filter((it) => it && qIds.has(it.questionId)).map(cleanItem),
        }
      : null
  const results = (Array.isArray(raw?.results) ? raw.results : [])
    .filter((r) => r && r.id && Array.isArray(r.items) && typeof r.date === 'string')
    .map((r) => ({
      id: String(r.id),
      name: str(r.name, 120) || 'Exam',
      examId: r.examId ?? null,
      mode: r.mode === 'practice' ? 'practice' : 'exam',
      date: r.date,
      finishedAt: typeof r.finishedAt === 'string' ? r.finishedAt : null,
      seconds: Math.max(0, Math.round(Number(r.seconds) || 0)),
      items: r.items
        .filter((it) => it && it.questionId)
        .map((it) => ({ questionId: it.questionId, response: it.response ?? null, correct: it.correct === true })),
    }))
  return { questions, exams, attempt: attempt && attempt.items.length ? attempt : null, results }
}

// ---------- Questions ----------

export const questionOf = (l, id) => (l.questions ?? []).find((q) => q.id === id) ?? null

/** Is this question ready to save? Returns an error message or ''. */
export function questionProblem(f) {
  if (!str(f.prompt).trim()) return 'Write the question.'
  if (f.type === 'mcq') {
    const filled = (f.choices ?? []).filter((c) => str(c).trim())
    if (filled.length < 2) return 'Give at least two choices.'
    if (!str(f.choices?.[f.answer]).trim()) return 'Pick the right choice.'
  }
  if (f.type === 'short' && !str(f.answer).trim()) return 'Write the model answer.'
  if (f.type === 'calc' && num(f.answer) == null) return 'Give the answer as a number.'
  return ''
}

/** Add or change a question. Returns { learning, id }. New ones get a code like Q-ANAT-001. */
export function saveQuestion(l, f, now = new Date()) {
  if (!subjectOf(l, f.subjectId) || questionProblem(f)) return { learning: l, id: null }
  const t = f.topicId ? topicOf(l, f.topicId) : null
  let choices = []
  let answer = f.answer
  if (f.type === 'mcq') {
    // Drop empty choices, keeping the right one pointed at.
    const keep = (f.choices ?? []).map((c, i) => [str(c, 600).trim(), i]).filter(([c]) => c)
    choices = keep.map(([c]) => c)
    answer = keep.findIndex(([, i]) => i === Number(f.answer))
  } else if (f.type === 'tf') answer = f.answer === true || f.answer === 'true'
  else if (f.type === 'calc') answer = num(f.answer)
  else answer = str(f.answer, 2000).trim()
  const fields = {
    subjectId: f.subjectId,
    topicId: t && t.subjectId === f.subjectId ? t.id : null,
    type: oneOf(f.type, Q_TYPES, 'short'),
    level: oneOf(f.level, LEVELS, 'med'),
    prompt: str(f.prompt).trim(),
    choices,
    answer,
    tolerance: f.type === 'calc' ? num(f.tolerance) : null,
    unit: f.type === 'calc' ? str(f.unit, 40).trim() : '',
    explanation: str(f.explanation).trim(),
    sourceId: f.sourceId && (l.sources ?? []).some((s) => s.id === f.sourceId) ? f.sourceId : null,
    page: str(String(f.page ?? ''), 20).trim(),
  }
  const qs = l.questions ?? []
  if (f.id && qs.some((q) => q.id === f.id)) {
    return { learning: { ...l, questions: qs.map((q) => (q.id === f.id ? { ...q, ...fields } : q)) }, id: f.id }
  }
  const sub = subjectOf(l, f.subjectId)
  const prefix = `Q-${sub.code}-`
  const n = 1 + Math.max(0, ...qs.filter((q) => q.code.startsWith(prefix)).map((q) => Number(q.code.slice(prefix.length)) || 0))
  const id = makeId()
  return { learning: { ...l, questions: [...qs, { id, code: `${prefix}${String(n).padStart(3, '0')}`, createdAt: stamp(now), ...fields }] }, id }
}

export function removeQuestion(l, id) {
  return { ...l, questions: (l.questions ?? []).filter((q) => q.id !== id) }
}

/** The right answer as words. */
export function answerText(q) {
  if (q.type === 'mcq') return q.choices[q.answer] ?? ''
  if (q.type === 'tf') return q.answer ? 'True' : 'False'
  if (q.type === 'calc') return `${q.answer}${q.unit ? ` ${q.unit}` : ''}`
  return q.answer
}

/** A response as words (`order` maps shown positions to the question's choices). */
export function responseText(q, response) {
  if (response == null || response === '') return '—'
  if (q.type === 'mcq') return q.choices[response] ?? '—'
  if (q.type === 'tf') return response ? 'True' : 'False'
  if (q.type === 'calc') return `${response}${q.unit ? ` ${q.unit}` : ''}`
  return String(response)
}

/**
 * Mark an answer: true / false, or null when it needs you to mark it (short answers).
 * Calculations are right within the tolerance (or 1% of the answer when no tolerance is set, 0.01 when the answer is 0).
 */
export function autoMark(q, response) {
  if (response == null || response === '') return false
  if (q.type === 'mcq') return Number(response) === q.answer
  if (q.type === 'tf') return response === q.answer
  if (q.type === 'calc') {
    const v = num(response)
    if (v == null || q.answer == null) return false
    const tol = q.tolerance ?? (q.answer === 0 ? 0.01 : Math.abs(q.answer) * 0.01)
    return Math.abs(v - q.answer) <= tol + 1e-9
  }
  return null
}

// ---------- How you've done ----------

/** { asked, correct, pct } for every question that has been in a result. */
export function questionStats(l) {
  const out = new Map()
  for (const r of l.results ?? []) {
    for (const it of r.items) {
      const s = out.get(it.questionId) ?? { asked: 0, correct: 0 }
      s.asked += 1
      if (it.correct) s.correct += 1
      out.set(it.questionId, s)
    }
  }
  for (const s of out.values()) s.pct = Math.round((s.correct / s.asked) * 100)
  return out
}

/** Topics answered at least twice with under WEAK_BELOW % right, weakest first. [{ topic, code, asked, correct, pct }] */
export function weakestTopics(l, n = 5) {
  const stats = questionStats(l)
  const by = new Map()
  for (const q of l.questions ?? []) {
    if (!q.topicId || !stats.has(q.id)) continue
    const s = stats.get(q.id)
    const t = by.get(q.topicId) ?? { asked: 0, correct: 0 }
    t.asked += s.asked
    t.correct += s.correct
    by.set(q.topicId, t)
  }
  return [...by.entries()]
    .map(([id, t]) => ({ topic: topicOf(l, id), asked: t.asked, correct: t.correct, pct: Math.round((t.correct / t.asked) * 100) }))
    .filter((x) => x.topic && x.asked >= 2 && x.pct < WEAK_BELOW)
    .map((x) => ({ ...x, code: topicCode(l, x.topic) }))
    .sort((a, b) => a.pct - b.pct)
    .slice(0, n)
}

/** A result as a whole percent. Step 194: 16 of 23 (69.6%) is under the pass mark, so it isn't rounded up to it. */
export function resultScore(r) {
  if (!r.items.length) return 0
  const exact = (r.items.filter((i) => i.correct).length / r.items.length) * 100
  const p = Math.round(exact)
  return p >= PASS_MARK && exact < PASS_MARK ? PASS_MARK - 1 : p
}

/** The last result with the same name before this one. */
export function previousResult(l, r) {
  return [...(l.results ?? [])]
    .filter((x) => x.name === r.name && x.id !== r.id && (x.finishedAt ?? x.date) < (r.finishedAt ?? r.date))
    .sort((a, b) => (b.finishedAt ?? b.date).localeCompare(a.finishedAt ?? a.date))[0] ?? null
}

/** Score per topic in a result. [{ topicId, code, name, correct, total }] */
export function resultByTopic(l, r) {
  const by = new Map()
  for (const it of r.items) {
    const q = questionOf(l, it.questionId)
    const key = q?.topicId ?? `s:${q?.subjectId ?? ''}`
    const t = by.get(key) ?? { correct: 0, total: 0, q }
    t.total += 1
    if (it.correct) t.correct += 1
    by.set(key, t)
  }
  return [...by.entries()].map(([key, t]) => {
    const topic = t.q?.topicId ? topicOf(l, t.q.topicId) : null
    const sub = subjectOf(l, t.q?.subjectId)
    return { key, code: topic ? topicCode(l, topic) : sub?.code ?? '', name: topic?.name ?? sub?.name ?? 'Removed question', correct: t.correct, total: t.total }
  })
}

export function resultsInOrder(l) {
  return [...(l.results ?? [])].sort((a, b) => (b.finishedAt ?? b.date).localeCompare(a.finishedAt ?? a.date))
}

// ---------- Building and saving exams ----------

/** Questions that match a builder's choices (before the count is applied). */
export function matchingQuestions(l, { subjectIds = [], topicIds = [], types = [] }) {
  const topicSet = new Set(topicIds.flatMap((id) => [id, ...l.topics.filter((t) => t.parentId === id).map((t) => t.id)]))
  return (l.questions ?? []).filter(
    (q) =>
      (!subjectIds.length || subjectIds.includes(q.subjectId)) &&
      (!topicSet.size || topicSet.has(q.topicId)) &&
      (!types.length || types.includes(q.type)),
  )
}

const shuffled = (list, rand) => {
  const a = [...list]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

/**
 * Pick questions for an exam. Weakest first puts never-asked and least-often-right questions first;
 * otherwise they're picked at random. `rand` can be passed in for tests.
 */
export function pickQuestions(l, cfg, rand = Math.random) {
  const pool = shuffled(matchingQuestions(l, cfg), rand)
  if (cfg.weakestFirst) {
    const stats = questionStats(l)
    const rate = (q) => (stats.has(q.id) ? stats.get(q.id).correct / stats.get(q.id).asked : -1)
    pool.sort((a, b) => rate(a) - rate(b))
  }
  return pool.slice(0, Math.max(1, cfg.count ?? 10))
}

export function saveExam(l, cfg) {
  const e = {
    id: cfg.id || makeId(),
    name: str(cfg.name, 120).trim() || 'Exam',
    subjectIds: cfg.subjectIds ?? [],
    topicIds: cfg.topicIds ?? [],
    count: Math.max(1, Math.min(200, Math.round(Number(cfg.count) || 10))),
    weakestFirst: !!cfg.weakestFirst,
    types: cfg.types ?? [],
    mode: cfg.mode === 'practice' ? 'practice' : 'exam',
    minutes: Math.max(0, Math.round(Number(cfg.minutes) || 0)),
    shuffle: cfg.shuffle !== false,
  }
  const exams = l.exams ?? []
  return { learning: { ...l, exams: exams.some((x) => x.id === e.id) ? exams.map((x) => (x.id === e.id ? e : x)) : [...exams, e] }, id: e.id }
}

export function removeExam(l, id) {
  return { ...l, exams: (l.exams ?? []).filter((e) => e.id !== id) }
}

// ---------- Taking an exam ----------

/** Start an attempt from questions. Choices are shuffled per question when `shuffle` is on. */
export function startAttempt(l, { name, examId = null, mode = 'exam', minutes = 0, shuffle = true, questions }, now = new Date(), rand = Math.random) {
  const qs = shuffle ? shuffled(questions, rand) : questions
  if (!qs.length) return l
  return {
    ...l,
    attempt: {
      id: makeId(),
      name: str(name, 120) || 'Exam',
      examId,
      mode: mode === 'practice' ? 'practice' : 'exam',
      startedAt: stamp(now),
      minutes: Math.max(0, Math.round(Number(minutes) || 0)),
      pos: 0,
      marking: false,
      items: qs.map((q) => ({
        questionId: q.id,
        order: q.type === 'mcq' ? (shuffle ? shuffled(q.choices.map((_, i) => i), rand) : q.choices.map((_, i) => i)) : null,
        response: null,
        flagged: false,
        checked: false,
        mark: null,
      })),
    },
  }
}

/** Start a saved exam (or a builder's settings). */
export function startExam(l, cfg, now = new Date(), rand = Math.random) {
  return startAttempt(l, { name: cfg.name, examId: cfg.id ?? null, mode: cfg.mode, minutes: cfg.minutes, shuffle: cfg.shuffle, questions: pickQuestions(l, cfg, rand) }, now, rand)
}

export function patchAttempt(l, patch) {
  return l.attempt ? { ...l, attempt: { ...l.attempt, ...patch } } : l
}

export function patchItem(l, i, patch) {
  if (!l.attempt) return l
  return { ...l, attempt: { ...l.attempt, items: l.attempt.items.map((it, k) => (k === i ? { ...it, ...patch } : it)) } }
}

/** Seconds left, or null with no time limit. */
export function secondsLeft(a, now = new Date()) {
  if (!a?.minutes) return null
  const used = (now.getTime() - new Date(a.startedAt).getTime()) / 1000
  return Math.max(0, Math.round(a.minutes * 60 - used))
}

/** Short answers that still need you to mark them right or wrong. */
export function needsMarking(l, a = l.attempt) {
  return (a?.items ?? [])
    .map((it, i) => ({ it, i, q: questionOf(l, it.questionId) }))
    .filter(({ it, q }) => q && autoMark(q, it.response) === null && it.mark === null)
}

/**
 * Finish the attempt: mark every answer, save the result, log the time as study sessions
 * (split across subjects by question count). Returns { learning, resultId }.
 */
export function finishAttempt(l, now = new Date()) {
  const a = l.attempt
  if (!a) return { learning: l, resultId: null }
  const items = a.items.map((it) => {
    const q = questionOf(l, it.questionId)
    const auto = q ? autoMark(q, it.response) : false
    return { questionId: it.questionId, response: it.response, correct: auto === null ? it.mark === true : auto }
  })
  const seconds = Math.max(0, Math.round((now.getTime() - new Date(a.startedAt).getTime()) / 1000))
  const capped = a.minutes ? Math.min(seconds, a.minutes * 60) : Math.min(seconds, items.length * 300)
  const result = { id: makeId(), name: a.name, examId: a.examId, mode: a.mode, date: todayKey(now), finishedAt: stamp(now), seconds: capped, items }
  let next = { ...l, attempt: null, results: [...(l.results ?? []), result] }
  const by = {}
  for (const it of items) {
    const q = questionOf(l, it.questionId)
    if (q) by[q.subjectId] = (by[q.subjectId] ?? 0) + 1
  }
  const minutes = Math.round(capped / 60)
  for (const [subjectId, n] of Object.entries(by)) {
    const m = Math.round((minutes * n) / items.length)
    if (m > 0) next = logSession(next, { subjectId, minutes: m, note: `${a.mode === 'practice' ? 'Practice' : 'Exam'} · ${a.name}` }, now)
  }
  return { learning: next, resultId: result.id }
}

export function removeResult(l, id) {
  return { ...l, results: (l.results ?? []).filter((r) => r.id !== id) }
}

/** Flashcards from a result's missed questions (question → right answer and explanation). Skips ones already made. */
export function cardsFromMisses(l, resultId, now = new Date()) {
  const r = (l.results ?? []).find((x) => x.id === resultId)
  if (!r) return { learning: l, count: 0 }
  const made = new Set((l.cards ?? []).map((c) => c.origin))
  const list = r.items
    .filter((it) => !it.correct)
    .map((it) => questionOf(l, it.questionId))
    .filter((q) => q && !made.has(`q:${q.id}`))
    .map((q) => ({
      subjectId: q.subjectId,
      topicId: q.topicId,
      type: 'basic',
      front: q.prompt,
      back: [answerText(q), q.explanation].filter(Boolean).join('\n\n'),
      sourceId: q.sourceId,
      page: q.page,
      origin: `q:${q.id}`,
    }))
  const res = addCards(l, list, now)
  return { learning: res.learning, count: res.ids.length }
}

export function searchQuestions(l, hit) {
  return (l.questions ?? [])
    .filter((q) => hit(q.prompt, q.code, q.explanation, typeof q.answer === 'string' ? q.answer : '', ...q.choices))
    .slice(0, 12)
    .map((q) => ({ kind: 'question', id: q.id, title: `${q.code} · ${q.prompt.slice(0, 80)}`, sub: `Exam question · ${subjectOf(l, q.subjectId)?.name ?? ''}` }))
}
