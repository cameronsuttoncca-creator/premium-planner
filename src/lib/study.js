// The ASVAB study section a project can have (Step 217): nine subjects, practice scores, a study log
// and chapter notes (PDFs kept in your Google Drive; only their names and Drive ids are saved here).
//
// project.study = { on, target, subjects: { ar: 'learning', … }, scores: [{ id, what, value, date }],
//                   log: [{ id, subject, minutes, date }], files: [{ id, fileId, name, size, subject, addedAt }], folderId }
// A score's `what` is a subject (percent right) or 'afqt' (a practice AFQT score, 1 to 99).

import { addDays, isValidDateKey } from './dates'
import { makeId } from './tasks'

/** The ASVAB's subjects. The first four make up the AFQT score. */
export const SUBJECTS = [
  { id: 'ar', name: 'Arithmetic Reasoning', afqt: true, words: /arithmetic/i },
  { id: 'mk', name: 'Mathematics Knowledge', afqt: true, words: /math|algebra|geometry/i },
  { id: 'wk', name: 'Word Knowledge', afqt: true, words: /word|vocab/i },
  { id: 'pc', name: 'Paragraph Comprehension', afqt: true, words: /paragraph|reading/i },
  { id: 'gs', name: 'General Science', words: /science/i },
  { id: 'mc', name: 'Mechanical Comprehension', words: /mechanical/i },
  { id: 'ei', name: 'Electronics Information', words: /electr/i },
  { id: 'as', name: 'Auto and Shop Information', words: /\bauto|\bshop/i },
  { id: 'ao', name: 'Assembling Objects', words: /assembl/i },
]
const IDS = new Set(SUBJECTS.map((s) => s.id))
export const subjectName = (id) => SUBJECTS.find((s) => s.id === id)?.name ?? 'General'

export const STATUSES = [
  { id: 'new', name: 'Not started' },
  { id: 'learning', name: 'Learning' },
  { id: 'solid', name: 'Solid' },
]

export const newStudy = () => ({ on: true, target: null, subjects: {}, scores: [], log: [], files: [], folderId: null })

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const list = (v, clean) => (Array.isArray(v) ? v : []).filter((x) => isObj(x) && typeof x.id === 'string' && x.id).map(clean).filter(Boolean)
const whole = (v, min, max) => (typeof v === 'number' && Number.isFinite(v) && Math.round(v) >= min && Math.round(v) <= max ? Math.round(v) : null)
const driveId = (v) => (typeof v === 'string' && /^[\w-]+$/.test(v) ? v : null)

/** Check a study section read from storage or a backup. Null when the project never had one. */
export function normalizeStudy(raw) {
  if (!isObj(raw)) return null
  const subjects = {}
  for (const [id, status] of Object.entries(isObj(raw.subjects) ? raw.subjects : {})) if (IDS.has(id) && STATUSES.some((s) => s.id === status)) subjects[id] = status
  return {
    on: raw.on === true,
    target: whole(raw.target, 1, 99),
    subjects,
    scores: list(raw.scores, (x) => {
      const afqt = x.what === 'afqt'
      const value = whole(x.value, afqt ? 1 : 0, afqt ? 99 : 100)
      return (afqt || IDS.has(x.what)) && value != null && isValidDateKey(x.date) ? { id: x.id, what: x.what, value, date: x.date } : null
    }),
    log: list(raw.log, (x) => {
      const minutes = whole(x.minutes, 1, 1440)
      return minutes && isValidDateKey(x.date) ? { id: x.id, subject: IDS.has(x.subject) ? x.subject : null, minutes, date: x.date } : null
    }),
    files: list(raw.files, (x) =>
      driveId(x.fileId) && typeof x.name === 'string' && x.name.trim()
        ? { id: x.id, fileId: x.fileId, name: x.name.trim(), size: whole(x.size, 0, Infinity), subject: IDS.has(x.subject) ? x.subject : null, addedAt: typeof x.addedAt === 'string' ? x.addedAt : null }
        : null,
    ),
    folderId: driveId(raw.folderId),
  }
}

/** Newest first; of two on the same day, the one added last. */
const newest = (items) => items.map((x, i) => [x, i]).sort(([a, i], [b, j]) => (a.date < b.date ? 1 : a.date > b.date ? -1 : j - i)).map(([x]) => x)
export const scoresOf = (study, what) => newest(study.scores.filter((s) => s.what === what))
export const logOf = (study) => newest(study.log)

/** Every subject with its status and latest practice score (null when there's none). */
export const subjectRows = (study) => SUBJECTS.map((s) => ({ ...s, status: study.subjects[s.id] ?? 'new', score: scoresOf(study, s.id)[0]?.value ?? null }))

/** Minutes studied in the last 7 days, today included. */
export function recentMinutes(study, today) {
  const from = addDays(today, -6)
  return study.log.filter((x) => x.date >= from && x.date <= today).reduce((n, x) => n + x.minutes, 0)
}

/** "2h 20m", "45 min". */
export function minutesText(n) {
  if (n < 60) return `${n} min`
  return n % 60 ? `${Math.floor(n / 60)}h ${n % 60}m` : `${Math.floor(n / 60)}h`
}

export const addScore = (study, { what, value, date }) => ({ ...study, scores: [...study.scores, { id: `score-${makeId()}`, what, value, date }] })
export const addLog = (study, { subject, minutes, date }) => ({ ...study, log: [...study.log, { id: `study-${makeId()}`, subject, minutes, date }] })
/** Take one score, study time or file off its list. */
export const without = (study, key, id) => ({ ...study, [key]: study[key].filter((x) => x.id !== id) })

// ---------- Chapter notes ----------

/** The subject a file is about, going by its name: "Ch 04 - Word Knowledge.pdf" → 'wk'. Null when unclear. */
export function subjectFromName(name) {
  const hits = SUBJECTS.filter((s) => s.words.test(name.replace(/_/g, ' ')))
  return hits.length === 1 ? hits[0].id : null
}

/** In chapter order: "Chapter 2" before "Chapter 10". */
export const sortFiles = (files) => [...files].sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true, sensitivity: 'base' }))
export const fileTitle = (name) => name.replace(/\.pdf$/i, '')
export const fileLink = (f) => `https://drive.google.com/file/d/${f.fileId}/view`
export const addFile = (study, { fileId, name, size, folderId }, now = new Date()) => ({
  ...study,
  folderId,
  files: [...study.files, { id: `file-${makeId()}`, fileId, name, size, subject: subjectFromName(name), addedAt: now.toISOString() }],
})
export const hasFile = (study, file) => study.files.some((f) => f.name === file.name && f.size === file.size)

/** Which side each project was last on, until the app closes: project id → 'tasks' | 'study'. */
export const lastSide = new Map()
