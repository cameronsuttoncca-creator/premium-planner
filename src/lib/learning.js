// The Learning & Education Center, Stage 2 (Step 110): the subject library.
//
// Shape (saved as data.learning):
//   categories  [{ id, code, name, color }]
//   subjects    [{ id, categoryId, code, name, scope, status, priority, difficulty, startDate, doneDate,
//                  notes, resources: [{ id, label, url }], disciplines: [{ id, name }], createdAt }]
//   topics      [{ id, subjectId, disciplineId, parentId, num, name, summary, status, priority, difficulty,
//                  startDate, doneDate, notes, resources, objectives: [{ id, text, done, doneOn }], createdAt }]
//               A topic with a parentId is a subtopic (one level only). `num` gives the code:
//               ANAT-03 for topic 3 of Anatomy, ANAT-03.1 for its first subtopic.
//   sessions    [{ id, subjectId, topicId, date, minutes, note, createdAt }]
//   log         [{ id, at, type, subjectId, topicId, text }]  newest first, at most 300
//   timer       null | { subjectId, topicId, startedAt, carriedMs, pausedAt }
import { addDays, isValidDateKey, todayKey } from './dates'
import { makeId } from './tasks'
import { normalizeLibrary, searchLibrary } from './learningLibrary'
import { normalizeCards, searchCards } from './flashcards'
import { normalizeImages, usedImageIds } from './cardImages'
import { normalizeExams, searchQuestions } from './exams'
import { normalizeCourses, searchCourses } from './courses'
import { normalizeScores } from './scores'
import { normalizeTimelines, normalizeTrees, searchTimelines } from './timelines'

export const STATUSES = ['ns', 'le', 're', 'ma', 'pa']
export const STATUS_LABELS = { ns: 'Not started', le: 'Learning', re: 'Reviewing', ma: 'Mastered', pa: 'Paused' }
export const PRIORITIES = ['high', 'medium', 'low']
export const PRIORITY_LABELS = { high: 'High', medium: 'Medium', low: 'Low' }
export const DIFFICULTY_LABELS = { 1: 'Introductory', 2: 'Intermediate', 3: 'Advanced' }
export const CATEGORY_COLORS = ['#8a5a2b', '#6b4fa0', '#2f6b4f', '#2b5ea8', '#a8222d', '#1f6f78', '#b06a1c', '#5c5f66', '#7a2e58', '#3f5d2a']
const LOG_MAX = 300
const LEARNED = new Set(['le', 're', 'ma'])

const STARTING = [
  ['HIST', 'History', '#8a5a2b', [['WHIS', 'World History'], ['ANCH', 'Ancient History'], ['ACIV', 'Ancient Civilizations']]],
  ['MYTH', 'Mythology', '#6b4fa0', [['GRMY', 'Greek Mythology'], ['RMMY', 'Roman Mythology'], ['EGMY', 'Egyptian Mythology'], ['NRMY', 'Norse Mythology']]],
  ['SCI', 'Science', '#2f6b4f', [['BIOL', 'Biology'], ['CHEM', 'General Chemistry'], ['OCHM', 'Organic Chemistry'], ['HBIO', 'Human Biology']]],
  ['MATH', 'Mathematics', '#2b5ea8', [['MATH', 'Mathematics'], ['ALGB', 'Algebra'], ['GEOM', 'Geometry'], ['CALC', 'Calculus']]],
  ['MED', 'Medicine & Health', '#a8222d', [['ANAT', 'Anatomy'], ['PHYS', 'Physiology'], ['MEDI', 'Medicine'], ['MTRM', 'Medical Terminology'], ['PATH', 'Pathology'], ['PHAR', 'Pharmacology']]],
]

const blankSubject = (fields) => ({
  scope: '',
  status: 'ns',
  priority: 'medium',
  difficulty: 2,
  startDate: null,
  doneDate: null,
  notes: '',
  resources: [],
  disciplines: [],
  createdAt: null,
  ...fields,
})

/** Your 21 subjects in 5 categories, with no topics yet. */
export function startingLearning() {
  const categories = []
  const subjects = []
  STARTING.forEach(([code, name, color, subs], ci) => {
    const catId = `lcat-${ci + 1}`
    categories.push({ id: catId, code, name, color })
    subs.forEach(([scode, sname], si) => subjects.push(blankSubject({ id: `lsub-${ci + 1}-${si + 1}`, categoryId: catId, code: scode, name: sname })))
  })
  return { categories, subjects, topics: [], sessions: [], log: [], timer: null, sources: [], readingLog: [], notes: [], cards: [], questions: [], exams: [], attempt: null, results: [], courses: [], timelines: [], trees: [], images: [], scores: [], official: [], jobs: [], scoreGoals: [], scoreGroups: [] }
}

// ---------- Cleaning saved data ----------

const str = (v, max = 20000) => (typeof v === 'string' ? v.slice(0, max) : '')
const oneOf = (v, list, fallback) => (list.includes(v) ? v : fallback)
const dateOrNull = (v) => (isValidDateKey(v) ? v : null)
const diff = (v) => (v === 1 || v === 2 || v === 3 ? v : 2)
const cleanCode = (v) =>
  String(v ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 6)
const cleanResources = (list) =>
  (Array.isArray(list) ? list : [])
    .filter((r) => r && (str(r.label).trim() || str(r.url).trim()))
    .map((r, i) => ({ id: str(r.id) || `res-${i}`, label: str(r.label, 300).trim(), url: str(r.url, 2000).trim() }))

export function normalizeLearning(raw) {
  if (!raw || !Array.isArray(raw.categories) || !Array.isArray(raw.subjects)) return startingLearning()
  const categories = raw.categories
    .filter((c) => c && c.id && str(c.name).trim())
    .map((c, i) => ({ id: String(c.id), code: cleanCode(c.code) || `C${i + 1}`, name: str(c.name, 120).trim(), color: /^#[0-9a-f]{6}$/i.test(c.color) ? c.color : CATEGORY_COLORS[i % CATEGORY_COLORS.length] }))
  const catIds = new Set(categories.map((c) => c.id))
  const subjects = raw.subjects
    .filter((s) => s && s.id && str(s.name).trim() && catIds.has(s.categoryId))
    .map((s) =>
      blankSubject({
        id: String(s.id),
        categoryId: s.categoryId,
        code: cleanCode(s.code) || 'SUBJ',
        name: str(s.name, 160).trim(),
        scope: str(s.scope),
        status: oneOf(s.status, STATUSES, 'ns'),
        priority: oneOf(s.priority, PRIORITIES, 'medium'),
        difficulty: diff(s.difficulty),
        startDate: dateOrNull(s.startDate),
        doneDate: dateOrNull(s.doneDate),
        notes: str(s.notes),
        resources: cleanResources(s.resources),
        disciplines: (Array.isArray(s.disciplines) ? s.disciplines : []).filter((d) => d && d.id && str(d.name).trim()).map((d) => ({ id: String(d.id), name: str(d.name, 160).trim() })),
        createdAt: typeof s.createdAt === 'string' ? s.createdAt : null,
      }),
    )
  const subIds = new Set(subjects.map((s) => s.id))
  let topics = (Array.isArray(raw.topics) ? raw.topics : [])
    .filter((t) => t && t.id && str(t.name).trim() && subIds.has(t.subjectId))
    .map((t) => {
      const sub = subjects.find((s) => s.id === t.subjectId)
      return {
        id: String(t.id),
        subjectId: t.subjectId,
        disciplineId: sub.disciplines.some((d) => d.id === t.disciplineId) ? t.disciplineId : null,
        parentId: typeof t.parentId === 'string' ? t.parentId : null,
        num: Number.isInteger(t.num) && t.num > 0 ? t.num : 0,
        name: str(t.name, 200).trim(),
        summary: str(t.summary, 400),
        status: oneOf(t.status, STATUSES, 'ns'),
        priority: oneOf(t.priority, PRIORITIES, 'medium'),
        difficulty: diff(t.difficulty),
        startDate: dateOrNull(t.startDate),
        doneDate: dateOrNull(t.doneDate),
        notes: str(t.notes),
        resources: cleanResources(t.resources),
        objectives: (Array.isArray(t.objectives) ? t.objectives : [])
          .filter((o) => o && str(o.text).trim())
          .map((o, i) => ({ id: str(o.id) || `obj-${i}`, text: str(o.text, 600).trim(), done: o.done === true, doneOn: o.done === true ? dateOrNull(o.doneOn) : null })),
        createdAt: typeof t.createdAt === 'string' ? t.createdAt : null,
      }
    })
  // A subtopic's parent must be a top-level topic of the same subject.
  const tops = new Map(topics.filter((t) => !t.parentId).map((t) => [t.id, t]))
  topics = topics.map((t) => (t.parentId && !(tops.get(t.parentId)?.subjectId === t.subjectId) ? { ...t, parentId: null } : t))
  topics = renumber(topics)
  const topicIds = new Set(topics.map((t) => t.id))
  const sessions = (Array.isArray(raw.sessions) ? raw.sessions : [])
    .filter((s) => s && s.id && subIds.has(s.subjectId) && isValidDateKey(s.date) && Number(s.minutes) > 0)
    .map((s) => ({ id: String(s.id), subjectId: s.subjectId, topicId: topicIds.has(s.topicId) ? s.topicId : null, date: s.date, minutes: Math.min(24 * 60, Math.round(Number(s.minutes))), note: str(s.note, 600), createdAt: typeof s.createdAt === 'string' ? s.createdAt : null }))
  const log = (Array.isArray(raw.log) ? raw.log : [])
    .filter((e) => e && typeof e.at === 'string' && str(e.text))
    .slice(0, LOG_MAX)
    .map((e, i) => ({ id: str(e.id) || `log-${i}`, at: e.at, type: str(e.type, 20) || 'note', subjectId: subIds.has(e.subjectId) ? e.subjectId : null, topicId: topicIds.has(e.topicId) ? e.topicId : null, text: str(e.text, 400) }))
  const tm = raw.timer
  const timer =
    tm && subIds.has(tm.subjectId) && typeof tm.startedAt === 'string'
      ? { subjectId: tm.subjectId, topicId: topicIds.has(tm.topicId) ? tm.topicId : null, startedAt: tm.startedAt, carriedMs: Math.max(0, Number(tm.carriedMs) || 0), pausedAt: typeof tm.pausedAt === 'string' ? tm.pausedAt : null }
      : null
  const library = normalizeLibrary(raw, subIds, topicIds)
  const allImages = normalizeImages(raw.images)
  const cards = normalizeCards(raw.cards, subIds, topicIds, new Set(library.sources.map((x) => x.id)), new Set(library.notes.map((x) => x.id)), new Set(allImages.map((m) => m.id)))
  const used = usedImageIds({ cards, notes: library.notes })
  const images = allImages.filter((m) => used.has(m.id)) // pictures nothing uses are dropped
  const exams = normalizeExams(raw, subIds, topicIds, new Set(library.sources.map((x) => x.id)))
  const courses = normalizeCourses(raw.courses, { subjects: subIds, topics: topicIds, sources: new Set(library.sources.map((x) => x.id)), notes: new Set(library.notes.map((x) => x.id)), exams: new Set(exams.exams.map((x) => x.id)) })
  const linkIds = { subjects: subIds, topics: topicIds, notes: new Set(library.notes.map((x) => x.id)) }
  const timelines = normalizeTimelines(raw.timelines, linkIds)
  const trees = normalizeTrees(raw.trees, linkIds)
  const scores = normalizeScores(raw, topicIds, courses)
  return { categories, subjects, topics, sessions, log, timer, ...library, cards, images, ...exams, courses, timelines, trees, ...scores }
}

/** Give any topic without a number the next free number among its siblings; keep existing numbers. */
function renumber(topics) {
  const used = new Map()
  const key = (t) => `${t.subjectId}|${t.parentId ?? ''}`
  for (const t of topics) if (t.num) used.set(key(t), Math.max(used.get(key(t)) ?? 0, t.num))
  return topics.map((t) => {
    if (t.num) return t
    const n = (used.get(key(t)) ?? 0) + 1
    used.set(key(t), n)
    return { ...t, num: n }
  })
}

// ---------- Looking things up ----------

const pad = (n) => String(n).padStart(2, '0')
export const subjectOf = (l, id) => l.subjects.find((s) => s.id === id) ?? null
export const topicOf = (l, id) => l.topics.find((t) => t.id === id) ?? null
export const categoryOf = (l, id) => l.categories.find((c) => c.id === id) ?? null

/** "ANAT-03" for a topic, "ANAT-03.1" for a subtopic. */
export function topicCode(l, topic) {
  const sub = subjectOf(l, topic.subjectId)
  if (!sub) return ''
  if (topic.parentId) {
    const parent = topicOf(l, topic.parentId)
    return `${sub.code}-${pad(parent?.num ?? 0)}.${topic.num}`
  }
  return `${sub.code}-${pad(topic.num)}`
}

/** A subject's topics in syllabus order: each topic followed by its subtopics. */
export function syllabus(l, subjectId) {
  const all = l.topics.filter((t) => t.subjectId === subjectId)
  const byNum = (a, b) => a.num - b.num
  const out = []
  for (const t of all.filter((x) => !x.parentId).sort(byNum)) {
    out.push(t)
    out.push(...all.filter((x) => x.parentId === t.id).sort(byNum))
  }
  return out
}

/** Syllabus grouped by discipline, in the subject's discipline order, then "General" for the rest. */
export function syllabusGroups(l, subjectId) {
  const sub = subjectOf(l, subjectId)
  const list = syllabus(l, subjectId)
  const discOf = (t) => (t.parentId ? topicOf(l, t.parentId)?.disciplineId : t.disciplineId) ?? null
  const groups = (sub?.disciplines ?? []).map((d) => ({ id: d.id, name: d.name, topics: list.filter((t) => discOf(t) === d.id) }))
  const rest = list.filter((t) => !discOf(t))
  if (rest.length || groups.length === 0) groups.push({ id: null, name: groups.length ? 'Other topics' : 'Topics', topics: rest })
  return groups
}

/** The previous and next entries in syllabus order (for ‹ › buttons). */
export function neighbours(l, topicId) {
  const t = topicOf(l, topicId)
  if (!t) return { prev: null, next: null }
  const list = syllabus(l, t.subjectId)
  const i = list.findIndex((x) => x.id === topicId)
  return { prev: list[i - 1] ?? null, next: list[i + 1] ?? null }
}

/** A short code from a name: "Anatomy" → "ANAT", "Greek Mythology" → "GRMY"; unique among `taken`. */
export function makeCode(name, taken = []) {
  const words = String(name ?? '')
    .toUpperCase()
    .replace(/&/g, ' ')
    .replace(/[^A-Z0-9 ]/g, '')
    .split(/\s+/)
    .filter((w) => w && !['AND', 'OF', 'THE', 'TO', 'IN'].includes(w))
  let code = words.length === 0 ? 'SUBJ' : words.length === 1 ? words[0].slice(0, 4) : words.length === 2 ? words[0].slice(0, 2) + words[1].slice(0, 2) : words.slice(0, 4).map((w) => w[0]).join('')
  const set = new Set(taken.map((t) => String(t).toUpperCase()))
  if (!set.has(code)) return code
  const base = code.slice(0, 3)
  for (let n = 2; n < 100; n++) {
    const c = `${base}${n}`
    if (!set.has(c)) return c
  }
  return `${base}X`
}

// ---------- Changing things ----------

const stamp = (now) => (now instanceof Date ? now : new Date(now)).toISOString()
function withLog(l, entry, now) {
  const e = { id: makeId('log'), at: stamp(now), subjectId: null, topicId: null, ...entry }
  return { ...l, log: [e, ...l.log].slice(0, LOG_MAX) }
}

export function saveCategory(l, fields) {
  const name = str(fields.name, 120).trim()
  if (!name) return l
  const code = cleanCode(fields.code) || makeCode(name, l.categories.map((c) => c.code))
  const color = /^#[0-9a-f]{6}$/i.test(fields.color) ? fields.color : CATEGORY_COLORS[l.categories.length % CATEGORY_COLORS.length]
  if (fields.id && categoryOf(l, fields.id)) return { ...l, categories: l.categories.map((c) => (c.id === fields.id ? { ...c, name, code, color } : c)) }
  return { ...l, categories: [...l.categories, { id: makeId('lcat'), name, code, color }] }
}

/** Only an empty category can be removed (move or delete its subjects first). */
export function removeCategory(l, id) {
  if (l.subjects.some((s) => s.categoryId === id)) return l
  return { ...l, categories: l.categories.filter((c) => c.id !== id) }
}

/** Add or change a subject. Returns { learning, id }. */
export function saveSubject(l, fields, now = new Date()) {
  const name = str(fields.name, 160).trim()
  if (!name || !categoryOf(l, fields.categoryId)) return { learning: l, id: fields.id ?? null }
  const others = l.subjects.filter((s) => s.id !== fields.id).map((s) => s.code)
  let code = cleanCode(fields.code) || makeCode(name, others)
  if (others.includes(code)) code = makeCode(code, others)
  const clean = {
    categoryId: fields.categoryId,
    name,
    code,
    scope: str(fields.scope),
    status: oneOf(fields.status, STATUSES, 'ns'),
    priority: oneOf(fields.priority, PRIORITIES, 'medium'),
    difficulty: diff(fields.difficulty),
    startDate: dateOrNull(fields.startDate),
    doneDate: dateOrNull(fields.doneDate),
    notes: str(fields.notes),
    resources: cleanResources(fields.resources),
  }
  const old = fields.id ? subjectOf(l, fields.id) : null
  if (old) {
    let next = { ...l, subjects: l.subjects.map((s) => (s.id === old.id ? { ...s, ...clean } : s)) }
    if (old.status !== clean.status) next = withLog(next, { type: 'status', subjectId: old.id, text: `${old.name}: ${STATUS_LABELS[old.status]} → ${STATUS_LABELS[clean.status]}` }, now)
    return { learning: next, id: old.id }
  }
  const id = makeId('lsub')
  const next = withLog({ ...l, subjects: [...l.subjects, blankSubject({ id, ...clean, createdAt: stamp(now) })] }, { type: 'created', subjectId: id, text: `New subject: ${name} (${code})` }, now)
  return { learning: next, id }
}

/** Remove a subject with its topics and study sessions. */
export function removeSubject(l, id) {
  const timer = l.timer?.subjectId === id ? null : l.timer
  return {
    ...l,
    subjects: l.subjects.filter((s) => s.id !== id),
    topics: l.topics.filter((t) => t.subjectId !== id),
    sessions: l.sessions.filter((s) => s.subjectId !== id),
    log: l.log.map((e) => (e.subjectId === id ? { ...e, subjectId: null, topicId: null } : e)),
    timer,
  }
}

const patchSubject = (l, id, fn) => ({ ...l, subjects: l.subjects.map((s) => (s.id === id ? fn(s) : s)) })

export function addDiscipline(l, subjectId, name) {
  const n = str(name, 160).trim()
  if (!n) return l
  return patchSubject(l, subjectId, (s) => ({ ...s, disciplines: [...s.disciplines, { id: makeId('ldis'), name: n }] }))
}
export function renameDiscipline(l, subjectId, id, name) {
  const n = str(name, 160).trim()
  if (!n) return l
  return patchSubject(l, subjectId, (s) => ({ ...s, disciplines: s.disciplines.map((d) => (d.id === id ? { ...d, name: n } : d)) }))
}
/** Removing a discipline keeps its topics (they move to "Other topics"). */
export function removeDiscipline(l, subjectId, id) {
  const next = patchSubject(l, subjectId, (s) => ({ ...s, disciplines: s.disciplines.filter((d) => d.id !== id) }))
  return { ...next, topics: next.topics.map((t) => (t.disciplineId === id ? { ...t, disciplineId: null } : t)) }
}
export function moveDiscipline(l, subjectId, id, delta) {
  return patchSubject(l, subjectId, (s) => {
    const list = [...s.disciplines]
    const i = list.findIndex((d) => d.id === id)
    const j = i + delta
    if (i < 0 || j < 0 || j >= list.length) return s
    ;[list[i], list[j]] = [list[j], list[i]]
    return { ...s, disciplines: list }
  })
}

const nextNum = (l, subjectId, parentId, exceptId = null) => 1 + Math.max(0, ...l.topics.filter((t) => t.subjectId === subjectId && (t.parentId ?? null) === (parentId ?? null) && t.id !== exceptId).map((t) => t.num))

/** Add or change a topic (or subtopic). Returns { learning, id }. */
export function saveTopic(l, fields, now = new Date()) {
  const name = str(fields.name, 200).trim()
  const sub = subjectOf(l, fields.subjectId)
  if (!name || !sub) return { learning: l, id: fields.id ?? null }
  const old = fields.id ? topicOf(l, fields.id) : null
  let parentId = fields.parentId || null
  const parent = parentId ? topicOf(l, parentId) : null
  // Only one level of subtopics; a topic that has subtopics can't become one.
  const hasKids = old && l.topics.some((t) => t.parentId === old.id)
  if (!parent || parent.parentId || parent.subjectId !== sub.id || parent.id === old?.id || hasKids) parentId = null
  const disciplineId = !parentId && sub.disciplines.some((d) => d.id === fields.disciplineId) ? fields.disciplineId : null
  const clean = {
    subjectId: sub.id,
    parentId,
    disciplineId,
    name,
    summary: str(fields.summary, 400).trim(),
    status: oneOf(fields.status, STATUSES, 'ns'),
    priority: oneOf(fields.priority, PRIORITIES, 'medium'),
    difficulty: diff(fields.difficulty),
    startDate: dateOrNull(fields.startDate),
    doneDate: dateOrNull(fields.doneDate),
    notes: str(fields.notes),
    resources: cleanResources(fields.resources),
  }
  if (old) {
    const moved = old.subjectId !== clean.subjectId || (old.parentId ?? null) !== parentId
    const num = moved ? nextNum(l, clean.subjectId, parentId, old.id) : old.num
    let topics = l.topics.map((t) => (t.id === old.id ? { ...t, ...clean, num } : t))
    // Subtopics follow their parent to another subject.
    if (old.subjectId !== clean.subjectId) topics = topics.map((t) => (t.parentId === old.id ? { ...t, subjectId: clean.subjectId } : t))
    let next = { ...l, topics }
    if (old.status !== clean.status) next = withLog(next, { type: 'status', subjectId: clean.subjectId, topicId: old.id, text: `${name}: ${STATUS_LABELS[old.status]} → ${STATUS_LABELS[clean.status]}` }, now)
    return { learning: next, id: old.id }
  }
  const id = makeId('ltop')
  const topic = { id, ...clean, num: nextNum(l, sub.id, parentId), objectives: [], createdAt: stamp(now) }
  const next = withLog({ ...l, topics: [...l.topics, topic] }, { type: 'created', subjectId: sub.id, topicId: id, text: `New ${parentId ? 'subtopic' : 'topic'}: ${name}` }, now)
  return { learning: next, id }
}

/** Remove a topic and its subtopics. Sessions stay, counted for the subject only. */
export function removeTopic(l, id) {
  const gone = new Set([id, ...l.topics.filter((t) => t.parentId === id).map((t) => t.id)])
  return {
    ...l,
    topics: l.topics.filter((t) => !gone.has(t.id)),
    sessions: l.sessions.map((s) => (gone.has(s.topicId) ? { ...s, topicId: null } : s)),
    log: l.log.map((e) => (gone.has(e.topicId) ? { ...e, topicId: null } : e)),
    timer: l.timer && gone.has(l.timer.topicId) ? { ...l.timer, topicId: null } : l.timer,
  }
}

/** Change a topic's status; fills in the start date (Learning/Reviewing) or completion date (Mastered). */
export function setTopicStatus(l, id, status, now = new Date()) {
  const t = topicOf(l, id)
  if (!t || !STATUSES.includes(status) || t.status === status) return l
  const today = todayKey(now)
  const startDate = t.startDate ?? (status === 'ns' ? null : today)
  const doneDate = status === 'ma' ? (t.doneDate ?? today) : t.doneDate
  const next = { ...l, topics: l.topics.map((x) => (x.id === id ? { ...x, status, startDate, doneDate } : x)) }
  return withLog(next, { type: 'status', subjectId: t.subjectId, topicId: id, text: `${t.name}: ${STATUS_LABELS[t.status]} → ${STATUS_LABELS[status]}` }, now)
}

const patchTopic = (l, id, fn) => ({ ...l, topics: l.topics.map((t) => (t.id === id ? fn(t) : t)) })

export function saveTopicNotes(l, id, notes) {
  return patchTopic(l, id, (t) => ({ ...t, notes: str(notes) }))
}
export function saveSubjectScope(l, id, scope) {
  return patchSubject(l, id, (s) => ({ ...s, scope: str(scope) }))
}

export function addObjective(l, topicId, text) {
  const x = str(text, 600).trim()
  if (!x) return l
  return patchTopic(l, topicId, (t) => ({ ...t, objectives: [...t.objectives, { id: makeId('obj'), text: x, done: false, doneOn: null }] }))
}
export function editObjective(l, topicId, objId, text) {
  const x = str(text, 600).trim()
  if (!x) return l
  return patchTopic(l, topicId, (t) => ({ ...t, objectives: t.objectives.map((o) => (o.id === objId ? { ...o, text: x } : o)) }))
}
export function removeObjective(l, topicId, objId) {
  return patchTopic(l, topicId, (t) => ({ ...t, objectives: t.objectives.filter((o) => o.id !== objId) }))
}
export function toggleObjective(l, topicId, objId, now = new Date()) {
  const t = topicOf(l, topicId)
  const o = t?.objectives.find((x) => x.id === objId)
  if (!o) return l
  const done = !o.done
  const next = patchTopic(l, topicId, (x) => ({ ...x, objectives: x.objectives.map((y) => (y.id === objId ? { ...y, done, doneOn: done ? todayKey(now) : null } : y)) }))
  return done ? withLog(next, { type: 'objective', subjectId: t.subjectId, topicId, text: `✓ ${o.text}` }, now) : next
}

// ---------- Study sessions and the timer ----------

/** Record a study session. `minutes` is rounded; at least 1. */
export function logSession(l, { subjectId, topicId = null, date, minutes, note = '' }, now = new Date()) {
  const sub = subjectOf(l, subjectId)
  const m = Math.round(Number(minutes))
  if (!sub || !(m > 0)) return l
  const t = topicId ? topicOf(l, topicId) : null
  const day = isValidDateKey(date) ? date : todayKey(now)
  const s = { id: makeId('lses'), subjectId, topicId: t && t.subjectId === subjectId ? t.id : null, date: day, minutes: Math.min(24 * 60, m), note: str(note, 600).trim(), createdAt: stamp(now) }
  let next = { ...l, sessions: [...l.sessions, s] }
  // Studying something sets its start date if it had none.
  if (!sub.startDate || day < sub.startDate) next = patchSubject(next, sub.id, (x) => ({ ...x, startDate: !x.startDate || day < x.startDate ? day : x.startDate }))
  if (t && (!t.startDate || day < t.startDate)) next = patchTopic(next, t.id, (x) => ({ ...x, startDate: !x.startDate || day < x.startDate ? day : x.startDate }))
  const what = t ? `${topicCode(next, t)} ${t.name}` : sub.name
  return withLog(next, { type: 'session', subjectId, topicId: s.topicId, text: `${what} — ${formatMinutes(s.minutes)}${s.note ? `, ${s.note}` : ''}` }, now)
}

export function removeSession(l, id) {
  return { ...l, sessions: l.sessions.filter((s) => s.id !== id) }
}

export function startTimer(l, subjectId, topicId = null, now = new Date()) {
  if (!subjectOf(l, subjectId)) return l
  return { ...l, timer: { subjectId, topicId: topicId && topicOf(l, topicId) ? topicId : null, startedAt: stamp(now), carriedMs: 0, pausedAt: null } }
}
/** Milliseconds on the timer so far (not counting pauses). */
export function timerMs(timer, now = new Date()) {
  if (!timer) return 0
  const t = now instanceof Date ? now.getTime() : new Date(now).getTime()
  if (timer.pausedAt) return timer.carriedMs
  return timer.carriedMs + Math.max(0, t - new Date(timer.startedAt).getTime())
}
export function pauseTimer(l, now = new Date()) {
  if (!l.timer || l.timer.pausedAt) return l
  return { ...l, timer: { ...l.timer, carriedMs: timerMs(l.timer, now), pausedAt: stamp(now) } }
}
export function resumeTimer(l, now = new Date()) {
  if (!l.timer || !l.timer.pausedAt) return l
  return { ...l, timer: { ...l.timer, startedAt: stamp(now), pausedAt: null } }
}
/** Stop the timer and save it as a session (at least 1 minute). */
export function stopTimer(l, now = new Date(), note = '') {
  if (!l.timer) return l
  const minutes = Math.max(1, Math.round(timerMs(l.timer, now) / 60000))
  const { subjectId, topicId } = l.timer
  return logSession({ ...l, timer: null }, { subjectId, topicId, date: todayKey(now), minutes, note }, now)
}
export function cancelTimer(l) {
  return { ...l, timer: null }
}
/** "1:05:09" or "24:13". */
export function clock(ms) {
  const s = Math.floor(ms / 1000)
  const h = Math.floor(s / 3600)
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0')
  const ss = String(s % 60).padStart(2, '0')
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`
}

// ---------- Figures for the desk and workspaces ----------

/** "45 min", "4 h 20", "2 h". */
export function formatMinutes(m) {
  const n = Math.round(m || 0)
  if (n < 60) return `${n} min`
  const h = Math.floor(n / 60)
  const r = n % 60
  return r ? `${h} h ${String(r).padStart(2, '0')}` : `${h} h`
}

export function statusCounts(topics) {
  const c = { ns: 0, le: 0, re: 0, ma: 0, pa: 0, total: topics.length }
  for (const t of topics) c[t.status] += 1
  return c
}
export const learnedCount = (topics) => topics.filter((t) => LEARNED.has(t.status)).length

const minutesIn = (sessions, from, to) => sessions.filter((s) => s.date >= from && s.date <= to).reduce((a, s) => a + s.minutes, 0)

/** Monday of the week containing `key`. */
export function weekStart(key) {
  const [y, m, d] = key.split('-').map(Number)
  const dow = (new Date(y, m - 1, d).getDay() + 6) % 7
  return addDays(key, -dow)
}

/** ISO week number of a date key. */
export function weekNumber(key) {
  const [y, m, d] = key.split('-').map(Number)
  const date = new Date(Date.UTC(y, m - 1, d))
  const day = date.getUTCDay() || 7
  date.setUTCDate(date.getUTCDate() + 4 - day)
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1))
  return Math.ceil(((date - yearStart) / 86400000 + 1) / 7)
}

/** Totals for the strip: this week (Mon–Sun), this year, all time, and the day streak. */
export function timeTotals(sessions, now = new Date()) {
  const today = todayKey(now)
  return {
    week: minutesIn(sessions, weekStart(today), today),
    lastWeek: minutesIn(sessions, addDays(weekStart(today), -7), addDays(weekStart(today), -1)),
    year: minutesIn(sessions, `${today.slice(0, 4)}-01-01`, today),
    all: sessions.reduce((a, s) => a + s.minutes, 0),
    streak: studyStreak(sessions, now),
  }
}

/** Days in a row with study, ending today (or yesterday, if today has none yet). */
export function studyStreak(sessions, now = new Date()) {
  const days = new Set(sessions.map((s) => s.date))
  let day = todayKey(now)
  if (!days.has(day)) day = addDays(day, -1)
  let n = 0
  while (days.has(day)) {
    n += 1
    day = addDays(day, -1)
  }
  return n
}

/** Minutes per week for the last `count` weeks, oldest first: [{ start, week, minutes }]. */
export function weeklyMinutes(sessions, now = new Date(), count = 12) {
  const first = addDays(weekStart(todayKey(now)), -7 * (count - 1))
  return Array.from({ length: count }, (_, i) => {
    const start = addDays(first, 7 * i)
    return { start, week: weekNumber(start), minutes: minutesIn(sessions, start, addDays(start, 6)) }
  })
}

const lastSession = (sessions) => sessions.reduce((a, s) => (!a || s.date > a.date || (s.date === a.date && (s.createdAt ?? '') > (a.createdAt ?? '')) ? s : a), null)

/** The topic to work on next: the first in syllabus order that's Learning, then Reviewing, then Not started. */
export function nextTopic(l, subjectId) {
  const list = syllabus(l, subjectId)
  for (const st of ['le', 're', 'ns']) {
    const t = list.find((x) => x.status === st)
    if (t) return t
  }
  return null
}

/** One row per subject for tables: topics, mastery counts, time, last session, next topic. */
export function subjectSummary(l, subjectId, now = new Date()) {
  const today = todayKey(now)
  const topics = l.topics.filter((t) => t.subjectId === subjectId)
  const sessions = l.sessions.filter((s) => s.subjectId === subjectId)
  const last = lastSession(sessions)
  const next = nextTopic(l, subjectId)
  const sub = subjectOf(l, subjectId)
  const discId = next ? (next.parentId ? topicOf(l, next.parentId)?.disciplineId : next.disciplineId) : null
  return {
    topics: topics.length,
    learned: learnedCount(topics),
    counts: statusCounts(topics),
    minutes30: minutesIn(sessions, addDays(today, -29), today),
    minutesAll: sessions.reduce((a, s) => a + s.minutes, 0),
    last: last?.date ?? null,
    next,
    discipline: sub?.disciplines.find((d) => d.id === discId)?.name ?? null,
    objectives: topics.reduce((a, t) => a + t.objectives.length, 0),
    objectivesDone: topics.reduce((a, t) => a + t.objectives.filter((o) => o.done).length, 0),
  }
}

/** Subjects you're working on: any study in the last 60 days, or marked Learning / Reviewing. Latest first. */
export function activeWorkspaces(l, now = new Date()) {
  const since = addDays(todayKey(now), -59)
  return l.subjects
    .map((s) => ({ subject: s, ...subjectSummary(l, s.id, now) }))
    .filter((r) => (r.last && r.last >= since) || r.subject.status === 'le' || r.subject.status === 're')
    .sort((a, b) => (b.last ?? '').localeCompare(a.last ?? '') || a.subject.name.localeCompare(b.subject.name))
}

/** Topic counts by status for each category. */
export function categoryStatus(l) {
  return l.categories.map((c) => {
    const ids = new Set(l.subjects.filter((s) => s.categoryId === c.id).map((s) => s.id))
    return { category: c, counts: statusCounts(l.topics.filter((t) => ids.has(t.subjectId))) }
  })
}

/** Open objectives, from topics you're studying first: [{ topic, objective }]. */
export function openObjectives(l, limit = 8) {
  const rank = { le: 0, re: 1, ns: 2, pa: 3, ma: 4 }
  return l.topics
    .filter((t) => t.status !== 'ma')
    .sort((a, b) => rank[a.status] - rank[b.status] || a.subjectId.localeCompare(b.subjectId) || a.num - b.num)
    .flatMap((t) => t.objectives.filter((o) => !o.done).map((o) => ({ topic: t, objective: o })))
    .slice(0, limit)
}

/** Topics most recently studied (one row per topic): [{ topic, date, minutes }]. */
export function recentTopics(l, limit = 6) {
  const seen = new Map()
  for (const s of [...l.sessions].sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt ?? '').localeCompare(a.createdAt ?? ''))) {
    if (!s.topicId || seen.has(s.topicId)) continue
    const t = topicOf(l, s.topicId)
    if (t) seen.set(s.topicId, { topic: t, date: s.date })
    if (seen.size >= limit) break
  }
  return [...seen.values()]
}

/** Minutes per subject over the last `days` days, largest first: [{ subject, minutes }]. */
export function timeBySubject(l, now = new Date(), days = 30) {
  const today = todayKey(now)
  const from = addDays(today, -(days - 1))
  return l.subjects
    .map((s) => ({ subject: s, minutes: minutesIn(l.sessions.filter((x) => x.subjectId === s.id), from, today) }))
    .filter((r) => r.minutes > 0)
    .sort((a, b) => b.minutes - a.minutes)
}

/** The Home line: what you're studying, time this week and streak. Null when nothing has been studied. */
export function learningLine(l, now = new Date()) {
  if (!l) return null
  const totals = timeTotals(l.sessions, now)
  const last = lastSession(l.sessions)
  if (!last && !l.timer) return null
  const focusSub = subjectOf(l, l.timer?.subjectId ?? last.subjectId)
  const focusTopic = topicOf(l, l.timer ? l.timer.topicId : last.topicId)
  return {
    running: !!l.timer,
    what: focusTopic ? `${focusSub?.name} › ${focusTopic.name}` : (focusSub?.name ?? ''),
    week: formatMinutes(totals.week),
    streak: totals.streak,
    subjectId: focusSub?.id ?? null,
    topicId: focusTopic?.id ?? null,
  }
}

/** Search across the library: subjects, topics, objectives and notes. [{ kind, id, topicId?, title, sub }] */
export function searchLearning(l, words) {
  if (!l || !words.length) return []
  const simple = (x) =>
    String(x ?? '')
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
  const hit = (...f) => {
    const hay = simple(f.filter(Boolean).join('\n'))
    return words.every((w) => hay.includes(w))
  }
  const out = []
  for (const s of l.subjects) {
    const cat = categoryOf(l, s.categoryId)
    if (hit(s.name, s.code, s.scope, s.notes, cat?.name)) out.push({ kind: 'subject', id: s.id, title: `${s.code} · ${s.name}`, sub: cat?.name ?? '' })
  }
  for (const t of l.topics) {
    const s = subjectOf(l, t.subjectId)
    const code = topicCode(l, t)
    if (hit(t.name, code, t.summary, t.notes)) out.push({ kind: 'topic', id: t.id, title: `${code} · ${t.name}`, sub: `${s?.name ?? ''} · ${STATUS_LABELS[t.status]}` })
    for (const o of t.objectives) if (hit(o.text)) out.push({ kind: 'objective', id: `${t.id}:${o.id}`, topicId: t.id, title: o.text, sub: `Objective · ${code} ${t.name}` })
  }
  out.push(...searchLibrary(l, words, hit))
  out.push(...searchCards(l, hit))
  out.push(...searchQuestions(l, hit))
  out.push(...searchCourses(l, hit))
  out.push(...searchTimelines(l, hit))
  return out.slice(0, 40)
}
