// Learning plan import: one file makes a subject with its topics, a textbook with its chapter list,
// and a course whose modules point at the textbook's pages and the topics' flashcard decks.
// It only adds things: a subject, topic, textbook or course with the same name is reused or skipped,
// never changed or removed. The file holds a plan (titles, page ranges, order), not a book's text.
//
// File: { kind: "premium-planner-learning-plan", version: 1,
//         category: { name },
//         subject: { name, code?, scope?, priority? },
//         topics: [{ key, name, summary?, priority? }],
//         source: { title, authors?, edition?, publisher?, year?, isbn?, format?, totalPages?,
//                   chapters: [{ num, title, startPage, endPage, topic? }] },
//         notes: [{ key, title, topic?, pages?, layout? ('blocks' | 'cornell'), blocks: [{ type, text, term?, page?, rows? }],
//                   cues?: [text], summary? }],
//         course: { name, goal?, passMark?, modules: [{ title, items: [{ kind, label?, fromPage?, toPage?, topic?, note? }] }] } }
// `topic` names a topic `key` from the same file and `note` a note `key`. Reading items always use the file's
// textbook. Notes are your own study notes (summaries in your words); a note with the same title in the subject is kept.
import { saveCategory, saveSubject, saveTopic, normalizeLearning } from './learning'
import { saveSource, setChapters, addNote, saveNote, BLOCK_TYPES } from './learningLibrary'
import { saveCourse, ITEM_KINDS } from './courses'

export const PLAN_KIND = 'premium-planner-learning-plan'

const str = (v, max = 400) => (typeof v === 'string' ? v.slice(0, max).trim() : '')
const num = (v) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Math.round(Number(v)) : null)
const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase()

/** Read a plan file. Returns the cleaned plan or { error }. */
export function parseLearningPlanFile(text) {
  let raw
  try {
    raw = JSON.parse(text)
  } catch {
    return { error: 'That file isn’t a learning plan (it isn’t valid JSON).' }
  }
  if (!raw || raw.kind !== PLAN_KIND) return { error: 'That file isn’t a learning plan. Pick a file made for Learning plan import.' }
  const category = str(raw.category?.name, 120)
  const subject = str(raw.subject?.name, 160)
  if (!category || !subject) return { error: 'The plan needs a category and a subject name.' }
  const topics = (Array.isArray(raw.topics) ? raw.topics : [])
    .map((t) => ({ key: str(t?.key, 60), name: str(t?.name, 200), summary: str(t?.summary, 400), priority: str(t?.priority, 10) || 'medium' }))
    .filter((t) => t.key && t.name)
  const keys = new Set(topics.map((t) => t.key))
  const topicKey = (k) => (keys.has(k) ? k : null)
  const s = raw.source
  const source = s && str(s.title)
    ? {
        title: str(s.title, 300),
        authors: str(s.authors, 300),
        edition: str(s.edition, 60),
        publisher: str(s.publisher, 200),
        year: str(String(s.year ?? ''), 10),
        isbn: str(s.isbn, 30),
        format: str(s.format, 10) || 'print',
        totalPages: num(s.totalPages),
        chapters: (Array.isArray(s.chapters) ? s.chapters : [])
          .map((c, i) => ({ num: str(String(c?.num ?? i + 1), 12), title: str(c?.title, 300), startPage: num(c?.startPage), endPage: num(c?.endPage), topic: topicKey(c?.topic) }))
          .filter((c) => c.title),
      }
    : null
  const notes = (Array.isArray(raw.notes) ? raw.notes : [])
    .map((n) => ({
      key: str(n?.key, 60),
      title: str(n?.title, 200),
      topic: topicKey(n?.topic),
      pages: str(n?.pages, 40),
      layout: n?.layout === 'cornell' ? 'cornell' : 'blocks',
      blocks: (Array.isArray(n?.blocks) ? n.blocks : [])
        .filter((b) => b && BLOCK_TYPES.includes(b.type) && b.type !== 'image')
        .map((b) => ({ type: b.type, text: typeof b.text === 'string' ? b.text.slice(0, 20000) : '', term: str(b.term, 300), page: str(String(b.page ?? ''), 20), rows: Array.isArray(b.rows) ? b.rows : undefined })),
      cues: (Array.isArray(n?.cues) ? n.cues : []).map((t) => str(t, 600)).filter(Boolean),
      summary: typeof n?.summary === 'string' ? n.summary.slice(0, 4000) : '',
    }))
    .filter((n) => n.key && n.title)
  const noteKeys = new Set(notes.map((n) => n.key))
  const c = raw.course
  const course = c && str(c.name)
    ? {
        name: str(c.name, 160),
        goal: str(c.goal, 600),
        passMark: num(c.passMark),
        modules: (Array.isArray(c.modules) ? c.modules : [])
          .map((m) => ({
            title: str(m?.title, 200),
            items: (Array.isArray(m?.items) ? m.items : [])
              .map((it) => ({ kind: ITEM_KINDS.includes(it?.kind) ? it.kind : 'other', label: str(it?.label, 200), fromPage: num(it?.fromPage), toPage: num(it?.toPage), topic: topicKey(it?.topic), note: noteKeys.has(it?.note) ? it.note : null }))
              .slice(0, 30),
          }))
          .filter((m) => m.title)
          .slice(0, 60),
      }
    : null
  return { category, subject, scope: str(raw.subject?.scope, 400), priority: str(raw.subject?.priority, 10) || 'medium', topics, source, notes, course }
}

/** What an import would do, for the preview: what's new and what's already there. */
export function planLearningPlan(l, plan) {
  const sub = l.subjects.find((s) => same(s.name, plan.subject))
  const known = sub ? l.topics.filter((t) => t.subjectId === sub.id && !t.parentId) : []
  return {
    newCategory: !l.categories.some((c) => same(c.name, plan.category)),
    newSubject: !sub,
    newTopics: plan.topics.filter((t) => !known.some((k) => same(k.name, t.name))).length,
    oldTopics: plan.topics.filter((t) => known.some((k) => same(k.name, t.name))).length,
    newSource: !!plan.source && !(l.sources ?? []).some((s) => same(s.title, plan.source.title)),
    chapters: plan.source?.chapters.length ?? 0,
    newNotes: plan.notes.filter((n) => !(sub && (l.notes ?? []).some((x) => x.subjectId === sub.id && same(x.title, n.title)))).length,
    oldNotes: plan.notes.filter((n) => sub && (l.notes ?? []).some((x) => x.subjectId === sub.id && same(x.title, n.title))).length,
    newCourse: !!plan.course && !(l.courses ?? []).some((c) => same(c.name, plan.course.name)),
    modules: plan.course?.modules.length ?? 0,
  }
}

/** Add the plan to the Learning center. Only adds; returns the new learning data. */
export function applyLearningPlan(l, plan, now = new Date()) {
  let next = l
  if (!next.categories.some((c) => same(c.name, plan.category))) next = saveCategory(next, { name: plan.category })
  const cat = next.categories.find((c) => same(c.name, plan.category))
  let sub = next.subjects.find((s) => same(s.name, plan.subject))
  if (!sub) {
    const r = saveSubject(next, { categoryId: cat.id, name: plan.subject, scope: plan.scope, priority: plan.priority, status: 'ns' }, now)
    next = r.learning
    sub = next.subjects.find((s) => s.id === r.id)
  }
  const topicIds = {}
  for (const t of plan.topics) {
    const old = next.topics.find((x) => x.subjectId === sub.id && !x.parentId && same(x.name, t.name))
    if (old) topicIds[t.key] = old.id
    else {
      const r = saveTopic(next, { subjectId: sub.id, name: t.name, summary: t.summary, priority: t.priority, status: 'ns' }, now)
      next = r.learning
      topicIds[t.key] = r.id
    }
  }
  let sourceId = null
  if (plan.source) {
    const old = (next.sources ?? []).find((s) => same(s.title, plan.source.title))
    if (old) sourceId = old.id
    else {
      const { chapters, ...fields } = plan.source
      const r = saveSource(next, { ...fields, type: 'textbook', status: 'queued', subjectIds: [sub.id] }, now)
      next = r.learning
      sourceId = r.id
      if (sourceId && chapters.length) next = setChapters(next, sourceId, chapters.map(({ topic, ...c }) => ({ ...c, topicId: topic ? topicIds[topic] : null })), now)
    }
  }
  const noteIds = {}
  for (const n of plan.notes) {
    const old = (next.notes ?? []).find((x) => x.subjectId === sub.id && same(x.title, n.title))
    if (old) {
      noteIds[n.key] = old.id
      continue
    }
    const r = addNote(next, { subjectId: sub.id, topicId: n.topic ? topicIds[n.topic] : null, sourceId, pages: n.pages, title: n.title, layout: n.layout }, now)
    if (!r.id) continue
    next = saveNote(r.learning, r.id, { blocks: n.blocks, cues: n.cues.map((text) => ({ text })), summary: n.summary }, now)
    noteIds[n.key] = r.id
  }
  if (plan.course && !(next.courses ?? []).some((c) => same(c.name, plan.course.name))) {
    const modules = plan.course.modules.map((m) => ({
      title: m.title,
      target: null,
      items: m.items.map(({ topic, ...it }) => {
        if (it.kind === 'reading') return { kind: 'reading', label: it.label, sourceId, fromPage: it.fromPage, toPage: it.toPage }
        if (it.kind === 'deck') return { kind: 'deck', label: it.label, topicId: topic ? topicIds[topic] : null }
        if (it.kind === 'notes' && it.note && noteIds[it.note]) return { kind: 'notes', label: it.label, noteId: noteIds[it.note] }
        if (it.kind === 'notes' || it.kind === 'exam') return { kind: 'other', label: it.label || (it.kind === 'exam' ? 'Exam' : 'Notes') }
        return { kind: 'other', label: it.label || 'Other' }
      }),
    }))
    next = saveCourse(next, { name: plan.course.name, subjectId: sub.id, goal: plan.course.goal, passMark: plan.course.passMark, modules }, now).learning
  }
  return normalizeLearning(next)
}
