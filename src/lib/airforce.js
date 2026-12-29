// The Air Force page (Step 225): getting ready for the ASVAB and Basic Military Training.
//
// data.airforce holds only what you chose and what you did. The dates of everything still to do are
// worked out from that each time (airforce/schedule.js), so nothing can be planned twice or get lost.
//
// { start, test, ship, target           dates: plan start, ASVAB, BMT, "ready by" (all optional but start)
//   minutes: { 0..6 }, workoutDays      study limit per weekday (0 = Sunday); workout weekdays as "456"
//   group, base: { pushups, situps }    fitness-test age group ("m0"), and what you could do at the start
//   days: { date: { kind, minutes, workout } }   a day that's different: off, early, overtime, out
//   breaks: [{ id, name, start, end, minutes, workout }]   vacations
//   items: { id: { done, right, total, minutes, parts, skip, on, from, moves, steps: { key: date }, video } }   study assignments
//   workouts: { date: … }, checks: { date: … }, week   workouts done, fitness checks, a week you picked
//   cards: { id: { box, due } }, myCards: [{ id, front, back }]   flashcards
//   afqt, scores, log, files, folderId  scores and time added by hand, chapter notes
//   sheet: { fileId, folderId, link, savedAt }   the copy in Google Drive
//   jobs: { scores, real, marks, weights, part, no, lift } }   the Job matcher (airforce/jobs.js), only there once used

import { isValidDateKey } from './dates'
import { SUBJECTS, normalizeStudy } from './study'

export const DAY_KINDS = [
  { id: 'off', name: 'Day off', ask: true },
  { id: 'early', name: 'Off early', ask: true },
  { id: 'overtime', name: 'Overtime', minutes: 30 },
  { id: 'out', name: 'Not available', minutes: 0 },
]
export const dayKind = (id) => DAY_KINDS.find((k) => k.id === id)
/** The study time a kind of day has room for: a day off is as long as your longest day, off early is halfway there. */
export function kindMinutes(af, id, weekday) {
  const longest = Math.max(...Object.values(af.minutes))
  return dayKind(id).minutes ?? (id === 'off' ? longest : Math.round((longest + af.minutes[weekday]) / 30) * 15)
}

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const date = (v) => (isValidDateKey(v) ? v : null)
const num = (v, min, max) => (typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : null)
const whole = (v, min, max) => (num(v, min - 0.5, max + 0.5) == null ? null : Math.min(max, Math.max(min, Math.round(v))))
const text = (v, n = 200) => (typeof v === 'string' ? v.trim().slice(0, n) : '')
const driveId = (v) => (typeof v === 'string' && /^[\w-]+$/.test(v) ? v : null)
/** Keep only what was filled in. */
const some = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== undefined && v !== '' && v !== false))
const byDate = (raw, clean) => Object.fromEntries(Object.entries(isObj(raw) ? raw : {}).filter(([k, v]) => isValidDateKey(k) && isObj(v)).map(([k, v]) => [k, clean(v)]))

export const MINUTES = { 0: 120, 1: 120, 2: 120, 3: 120, 4: 240, 5: 240, 6: 240 }
/** The limits a new plan had before version 47. Anyone still on them gets the new ones; your own stay. */
const OLD_MINUTES = { 0: 90, 1: 90, 2: 90, 3: 90, 4: 150, 5: 150, 6: 150 }
export const fasterPace = (af) => (af && Object.entries(OLD_MINUTES).every(([d, m]) => af.minutes[d] === m) ? { ...af, minutes: { ...MINUTES } } : af)
const SUBJECT_IDS = new Set(SUBJECTS.map((s) => s.id))

export const newAirforce = () => ({
  start: null, test: null, ship: null, target: null,
  minutes: { ...MINUTES }, workoutDays: '456',
  group: null, base: { pushups: null, situps: null },
  days: {}, breaks: [], items: {}, workouts: {}, checks: {}, week: null,
  cards: {}, myCards: [],
  afqt: null, scores: [], log: [], files: [], folderId: null,
  sheet: null,
})

/** A video's web address, or null. */
export const videoLink = (v) => (typeof v === 'string' && v.length <= 500 && /^https:\/\/[^\s/]+\.[^\s]+$/.test(v.trim()) ? v.trim() : null)

/** A step of an assignment: "read1", "notes". */
const STEP = /^[a-z]{1,10}\d{0,2}$/

function cleanItem(raw) {
  const total = whole(raw.total, 1, 500)
  const parts = {}
  for (const [id, p] of Object.entries(isObj(raw.parts) ? raw.parts : {})) {
    const of = isObj(p) ? whole(p.total, 1, 100) : null
    const right = of ? whole(p.right, 0, of) : null
    if (SUBJECT_IDS.has(id) && right != null) parts[id] = { right, total: of }
  }
  const steps = Object.fromEntries(Object.entries(isObj(raw.steps) ? raw.steps : {}).filter(([k, v]) => STEP.test(k) && isValidDateKey(v)))
  return some({
    done: date(raw.done),
    skip: raw.skip === true,
    total: total && whole(raw.right, 0, total) != null ? total : null,
    right: total ? whole(raw.right, 0, total) : null,
    minutes: whole(raw.minutes, 1, 1440),
    parts: Object.keys(parts).length ? parts : null,
    on: date(raw.on),
    from: date(raw.on) && typeof raw.from === 'string' && STEP.test(raw.from) ? raw.from : null,
    moves: whole(raw.moves, 1, 999),
    steps: Object.keys(steps).length ? steps : null,
    video: videoLink(raw.video),
  })
}

const cleanWorkout = (raw) =>
  some({
    kind: ['main', 'light', 'speed', 'check'].includes(raw.kind) ? raw.kind : 'main',
    week: whole(raw.week, 1, 99) ?? 1,
    felt: ['easy', 'good', 'hard'].includes(raw.felt) ? raw.felt : 'good',
    minutes: whole(raw.minutes, 1, 600),
    pushups: whole(raw.pushups, 0, 2000),
    situps: whole(raw.situps, 0, 2000),
    miles: num(raw.miles, 0.01, 100),
    note: text(raw.note, 500),
  })

const cleanCheck = (raw) =>
  some({ pushups: whole(raw.pushups, 0, 500), situps: whole(raw.situps, 0, 500), run: whole(raw.run, 300, 7200), waist: num(raw.waist, 15, 90), height: num(raw.height, 40, 100) })

const JOB = /^\d[A-Z]\dX\d[A-Z]?$/
/** The Job matcher's choices (Step 263): line scores, marked jobs (2 = top choice, 1 = interested), and what matters. */
export function cleanJobs(raw) {
  if (!isObj(raw)) return null
  const pick = (from, ids, min, max) => some(Object.fromEntries(ids.map((k) => [k, whole(isObj(from) ? from[k] : null, min, max)])))
  return {
    scores: pick(raw.scores, ['M', 'A', 'G', 'E', 'cyber'], 0, 99),
    real: raw.real === true,
    marks: Object.fromEntries(Object.entries(isObj(raw.marks) ? raw.marks : {}).filter(([code, m]) => JOB.test(code) && (m === 1 || m === 2))),
    weights: { ...pick(raw.weights, ['useful', 'pay', 'bonus'], 0, 4), ...pick(raw.weights, ['away', 'physical', 'weeks'], -4, 4) },
    part: ['active', 'guard', 'reserve'].includes(raw.part) ? raw.part : '',
    no: Array.isArray(raw.no) ? ['color', 'license', 'heights', 'tight'].filter((r) => raw.no.includes(r)) : [],
    lift: whole(raw.lift, 40, 110),
  }
}

/** Check the page's data read from storage or a backup. Null when it was never used. */
export function normalizeAirforce(raw) {
  if (!isObj(raw)) return null
  const fresh = newAirforce()
  const study = normalizeStudy({ ...raw, on: true, subjects: {} })
  const minutes = Object.fromEntries(Object.keys(MINUTES).map((d) => [d, whole(raw.minutes?.[d], 0, 600) ?? MINUTES[d]]))
  const items = {}
  for (const [id, v] of Object.entries(isObj(raw.items) ? raw.items : {})) {
    const x = isObj(v) && /^[\w:.-]{1,60}$/.test(id) ? cleanItem(v) : {}
    if (Object.keys(x).length) items[id] = x
  }
  const cards = {}
  for (const [id, c] of Object.entries(isObj(raw.cards) ? raw.cards : {})) if (isObj(c) && whole(c.box, 0, 5) != null && date(c.due)) cards[id] = { box: whole(c.box, 0, 5), due: c.due }
  const jobs = cleanJobs(raw.jobs)
  const withIds = (list, clean) => (Array.isArray(list) ? list : []).filter((x) => isObj(x) && typeof x.id === 'string' && x.id).map(clean).filter(Boolean)
  return {
    ...fresh,
    start: date(raw.start), test: date(raw.test), ship: date(raw.ship), target: date(raw.target),
    minutes,
    workoutDays: typeof raw.workoutDays === 'string' ? [...new Set(raw.workoutDays.replace(/[^0-6]/g, ''))].sort().join('') : fresh.workoutDays,
    group: typeof raw.group === 'string' && /^[mf][0-8]$/.test(raw.group) ? raw.group : null,
    base: { pushups: whole(raw.base?.pushups, 0, 500), situps: whole(raw.base?.situps, 0, 500) },
    days: byDate(raw.days, (d) => ({
      ...some({ kind: dayKind(d.kind) ? d.kind : null, minutes: null }),
      ...(whole(d.minutes, 0, 1440) != null ? { minutes: whole(d.minutes, 0, 1440) } : {}),
      ...(typeof d.workout === 'boolean' ? { workout: d.workout } : {}),
    })),
    breaks: withIds(raw.breaks, (b) => (date(b.start) && date(b.end) && b.start <= b.end ? { id: b.id, name: text(b.name, 80) || 'Vacation', start: b.start, end: b.end, minutes: whole(b.minutes, 0, 600) ?? 0, workout: b.workout === true } : null)),
    items,
    workouts: byDate(raw.workouts, cleanWorkout),
    checks: byDate(raw.checks, cleanCheck),
    week: isObj(raw.week) && date(raw.week.from) && whole(raw.week.n, 1, 99) ? { n: whole(raw.week.n, 1, 99), from: raw.week.from } : null,
    cards,
    myCards: withIds(raw.myCards, (c) => (text(c.front) && text(c.back) ? { id: c.id, front: text(c.front), back: text(c.back, 500) } : null)),
    afqt: whole(raw.afqt, 1, 99),
    scores: study.scores, log: study.log, files: study.files, folderId: study.folderId,
    sheet: isObj(raw.sheet) && driveId(raw.sheet.fileId) ? { fileId: raw.sheet.fileId, folderId: driveId(raw.sheet.folderId), link: /^https:\/\/docs\.google\.com\//.test(raw.sheet.link) ? raw.sheet.link : `https://docs.google.com/spreadsheets/d/${raw.sheet.fileId}/edit`, savedAt: text(raw.sheet.savedAt, 40) || null } : null,
    ...(jobs ? { jobs } : {}),
  }
}

const joined = (a, b) => [...a, ...b.filter((x) => !a.some((y) => y.id === x.id))]

/**
 * The study section a project used to have (Step 217) belongs to this page now: its scores, study time,
 * notes and target move here. `raw` = the saved page, `studies` = the sections still on projects.
 */
export function withOldStudies(raw, studies) {
  const old = studies.map(normalizeStudy).filter((s) => s && (s.target || s.folderId || s.scores.length || s.log.length || s.files.length))
  const mine = normalizeAirforce(raw)
  if (!old.length) return mine
  return old.reduce(
    (af, s) => ({ ...af, afqt: af.afqt ?? s.target, folderId: af.folderId ?? s.folderId, scores: joined(af.scores, s.scores), log: joined(af.log, s.log), files: joined(af.files, s.files) }),
    mine ?? newAirforce(),
  )
}
