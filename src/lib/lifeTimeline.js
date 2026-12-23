// Step 135 (E2, design LT2 + spine): the Life timeline inside Year in review. One list of the
// moments in your life the app knows about — trips, books, exams, finished projects, bucket list
// goals, milestone dates and net worth milestones — plus moments you add yourself:
// data.moments = [{ id, date, title, kind, note, createdAt, updatedAt }].
import { isValidDateKey, toDateKey } from './dates'
import { makeId } from './tasks'
import { resultScore } from './exams'
import { formatMoney } from './money'

export const TIMELINE_GROUPS = [
  { id: 'travel', label: 'Travel' },
  { id: 'learning', label: 'Books & learning' },
  { id: 'money', label: 'Money' },
  { id: 'goals', label: 'Goals' },
  { id: 'moments', label: 'Your moments' },
]

export const MOMENT_KINDS = ['Life event', 'Home', 'Work', 'Health', 'Family', 'Other']

const PASS = 70
const NET_WORTH_MARKS = [1000, 5000, 10000, 25000, 50000, 100000, 250000, 500000, 1000000]
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const low = (s) => (typeof s === 'string' ? s.trim().toLowerCase() : '')
const stars = (n) => (n ? ` · ${'★'.repeat(n)}` : '')

/** "2026-03" or "2026-03-05" → sortable "2026-03-05" (month-only dates sort as the 1st). */
const sortKey = (d) => (d.length === 7 ? `${d}-01` : d)

/** "Mar 8" (or "Mar" for a month-only date). */
export function shortWhen(date) {
  const m = MONTHS[Number(date.slice(5, 7)) - 1]
  return date.length >= 10 ? `${m} ${Number(date.slice(8, 10))}` : m
}

/** "Mar 2026" from a check-in month label like "Mar 2026", as a date key "2026-03". */
function monthKeyOf(label) {
  const m = MONTHS.indexOf(String(label).slice(0, 3))
  const y = String(label).slice(-4)
  return m >= 0 && /^\d{4}$/.test(y) ? `${y}-${String(m + 1).padStart(2, '0')}` : null
}

const shortMoney = (n) => (n >= 1000000 ? `$${n / 1000000}M` : `$${n / 1000}k`)

/**
 * Every moment, newest first: [{ id, date, year, group, icon, title, detail, view, momentId? }].
 * Only things that have happened (dated today or earlier) are included.
 */
export function lifeTimeline(data, today) {
  const out = []
  const add = (e) => {
    if (e.date && sortKey(e.date) <= today) out.push({ ...e, year: Number(e.date.slice(0, 4)) })
  }
  const travel = data.travel ?? {}

  // Travel: trips you've taken, plus Travel Log trips (grouped by name, from their first stop).
  const seen = new Set()
  for (const t of travel.trips ?? []) {
    if (!t.startDate || ['idea', 'cancelled'].includes(t.status)) continue
    seen.add(low(t.name))
    add({ id: `trip:${t.id}`, date: t.startDate, group: 'travel', icon: 'trip', title: t.name, detail: ['Trip', t.destination].filter(Boolean).join(' · '), view: 'travel' })
  }
  const byTrip = new Map()
  for (const s of travel.stops ?? []) {
    if (!s.start) continue
    const k = low(s.trip)
    const cur = byTrip.get(k)
    if (!cur) byTrip.set(k, { name: s.trip, start: s.start, stops: [s] })
    else {
      cur.stops.push(s)
      if (s.start < cur.start) cur.start = s.start
    }
  }
  for (const [k, t] of byTrip) {
    if (seen.has(k)) continue
    const rated = t.stops.map((s) => s.rating).filter((r) => r !== null && r !== undefined)
    const best = rated.length ? Math.max(...rated) : null
    const n = t.stops.length
    add({ id: `log:${k}`, date: t.start, group: 'travel', icon: 'trip', title: t.name, detail: `Trip · ${n} ${n === 1 ? 'stop' : 'stops'}${best !== null ? ` · rated ${best}/10` : ''}`, view: 'travel' })
  }
  for (const e of travel.experiences ?? []) {
    if (!e.favorite || !e.date) continue
    add({ id: `exp:${e.id}`, date: e.date, group: 'travel', icon: 'star', title: e.name, detail: ['Favourite experience', e.city || e.country].filter(Boolean).join(' · '), view: 'travel' })
  }

  // Books & learning: books finished, and the first pass of each exam.
  for (const b of data.books?.items ?? []) {
    if (b.status !== 'finished' || !isValidDateKey(b.finishedOn)) continue
    add({ id: `book:${b.id}`, date: b.finishedOn, group: 'learning', icon: 'book', title: `Finished ${b.title}`, detail: `Book${b.author ? ` by ${b.author}` : ''}${stars(b.rating)}`, view: 'books' })
  }
  const passed = new Map()
  for (const r of data.learning?.results ?? []) {
    const score = resultScore(r)
    if (score < PASS || !isValidDateKey(r.date)) continue
    const cur = passed.get(r.name)
    if (!cur || r.date < cur.date) passed.set(r.name, { ...r, score })
  }
  for (const r of passed.values()) add({ id: `exam:${r.id}`, date: r.date, group: 'learning', icon: 'check', title: `Passed ${r.name}`, detail: `Exam · ${r.score}%`, view: 'learning' })

  // Money: net worth passing round numbers and becoming debt-free, from your balance check-ins.
  const hist = (data.budget?.netWorth?.history ?? [])
    .map((h) => ({ ...h, key: monthKeyOf(h.month) }))
    .filter((h) => h.key && Number.isFinite(h.netWorth))
    .sort((a, b) => a.key.localeCompare(b.key))
  let top = -Infinity
  let owed = null
  for (const h of hist) {
    for (const mark of NET_WORTH_MARKS) {
      if (top < mark && h.netWorth >= mark) add({ id: `nw:${mark}`, date: h.key, group: 'money', icon: 'money', title: `Net worth passed ${shortMoney(mark)}`, detail: `Milestone · ${formatMoney(h.netWorth, { whole: true })} at that check-in`, view: 'finance' })
    }
    top = Math.max(top, h.netWorth)
    const l = Math.abs(Number(h.liabilities))
    if (owed !== null && owed > 0 && l === 0) add({ id: `debtfree:${h.key}`, date: h.key, group: 'money', icon: 'money', title: 'Debt-free', detail: `Milestone · ${formatMoney(owed, { whole: true })} owed at the check-in before`, view: 'finance' })
    if (Number.isFinite(l)) owed = l
  }

  // Goals: bucket list goals done, projects finished, and important dates marked Milestone.
  for (const g of travel.bucket ?? []) {
    if (g.status !== 'done' || !isValidDateKey(g.doneOn)) continue
    add({ id: `goal:${g.id}`, date: g.doneOn, group: 'goals', icon: 'flag', title: g.title, detail: 'Bucket list goal', view: 'bucket' })
  }
  for (const p of data.projects ?? []) {
    if (!p.completed || !p.completedAt) continue
    add({ id: `project:${p.id}`, date: toDateKey(new Date(p.completedAt)), group: 'goals', icon: 'check', title: `Finished ${p.name}`, detail: 'Project', view: `project:${p.id}` })
  }
  for (const d of data.dates ?? []) {
    if (d.category !== 'Milestone' || !isValidDateKey(d.date)) continue
    add({ id: `date:${d.id}`, date: d.date, group: 'goals', icon: 'flag', title: d.title, detail: 'Important date · Milestone', view: 'dates' })
  }

  // Your own moments.
  for (const m of data.moments ?? []) add({ id: `moment:${m.id}`, momentId: m.id, date: m.date, group: 'moments', icon: 'star', title: m.title, detail: [m.kind, m.note].filter(Boolean).join(' · '), note: m.note, kind: m.kind, view: null })

  return out.sort((a, b) => sortKey(b.date).localeCompare(sortKey(a.date)) || a.title.localeCompare(b.title))
}

/** Counts per group, for the filter chips: { all, travel, learning, money, goals, moments }. */
export function timelineCounts(events) {
  const c = { all: events.length }
  for (const g of TIMELINE_GROUPS) c[g.id] = events.filter((e) => e.group === g.id).length
  return c
}

/**
 * Moments grouped by year, newest first, each with a one-line summary:
 * [{ year, events, summary: '1 trip · 5 books · 1 goal' }].
 */
export function timelineYears(events) {
  const years = new Map()
  for (const e of events) {
    if (!years.has(e.year)) years.set(e.year, [])
    years.get(e.year).push(e)
  }
  const n = (k, one, many) => (k ? `${k} ${k === 1 ? one : many}` : null)
  return [...years.entries()]
    .sort((a, b) => b[0] - a[0])
    .map(([year, list]) => {
      const count = (f) => list.filter(f).length
      const summary = [
        n(count((e) => e.group === 'travel' && e.icon === 'trip'), 'trip', 'trips'),
        n(count((e) => e.id.startsWith('book:')), 'book', 'books'),
        n(count((e) => e.id.startsWith('exam:')), 'exam passed', 'exams passed'),
        n(count((e) => e.group === 'money'), 'money milestone', 'money milestones'),
        n(count((e) => e.group === 'goals'), 'goal', 'goals'),
        n(count((e) => e.group === 'moments'), 'moment of yours', 'moments of yours'),
      ].filter(Boolean)
      return { year, events: list, summary: summary.join(' · ') }
    })
}

// ---------- Your moments (saved) ----------

const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '')

export function normalizeMoments(raw) {
  const out = []
  const seen = new Set()
  for (const m of Array.isArray(raw) ? raw : []) {
    if (!m || typeof m !== 'object') continue
    const title = text(m.title, 200)
    if (!title || !isValidDateKey(m.date)) continue
    const id = typeof m.id === 'string' && m.id ? m.id : makeId()
    if (seen.has(id)) continue
    seen.add(id)
    out.push({
      id,
      date: m.date,
      title,
      kind: MOMENT_KINDS.includes(m.kind) ? m.kind : 'Life event',
      note: text(m.note, 2000),
      createdAt: typeof m.createdAt === 'string' ? m.createdAt : null,
      updatedAt: typeof m.updatedAt === 'string' ? m.updatedAt : null,
    })
  }
  return out
}

/** What's wrong with a moment form, or null. */
export function momentProblem(f, today) {
  if (!text(f.title, 200)) return 'Say what happened.'
  if (!isValidDateKey(f.date)) return 'Pick a date.'
  if (f.date > today) return 'A moment has to be today or earlier.'
  return null
}

/** Add a new moment or save changes to one (by id). */
export function saveMoment(moments, f, now = new Date()) {
  const stamp = now.toISOString()
  const exists = f.id && moments.some((m) => m.id === f.id)
  const next = exists
    ? moments.map((m) => (m.id === f.id ? { ...m, ...f, updatedAt: stamp } : m))
    : [...moments, { ...f, id: makeId(), createdAt: stamp, updatedAt: stamp }]
  return normalizeMoments(next)
}

export const removeMoment = (moments, id) => moments.filter((m) => m.id !== id)
