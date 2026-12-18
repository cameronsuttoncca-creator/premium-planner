// The Learning & Education Center: scores from outside the app (Step 146, plan D183).
//
// Added to data.learning:
//   scores     [{ id, kind: 'chapter' | 'full' | 'outside', name, date, topicId, right, total,
//                 groups: [{ id, name, total, missed }]          (chapter/outside: optional missed-by-group)
//                 parts:  [{ id, topicId, label, right, total }] (full test: one per subtest)
//                 note, itemRef: { courseId, moduleId, itemId } | null, createdAt, updatedAt }]
//   official   [{ id, name, date, headline: { label, value }, standard: [{ id, label, value }],
//                 lines: [{ id, label, value }], note, createdAt, updatedAt }]
//   jobs       [{ id, name, mins: [{ id, label, min }] }]
//   scoreGoals [{ id (= topicId), topicId, pct }]
//   scoreGroups [{ id, name, note, topicIds }]  e.g. "Four core subtests"
// A topic's latest, best and trend are worked out from these plus the app's own exam results,
// never stored twice. Book and outside scores count alongside app exams but keep their kind,
// so screens can draw them in a different shade.
import { isValidDateKey, todayKey } from './dates'
import { makeId } from './tasks'
import { topicOf, topicCode, subjectOf } from './learning'
import { PASS_MARK } from './exams'

export const SCORE_KINDS = ['chapter', 'full', 'outside']
export const SCORE_KIND_LABELS = { chapter: 'Book chapter set', full: 'Book full test', outside: 'Outside test' }
export const KIND_TAGS = { app: 'App', book: 'Book', outside: 'Outside', official: 'Official' }
export const CLOSE = 5 // points under a goal that still count as "close"
const MIN_APP_ITEMS = 3 // an app result counts for a topic once it asked at least this many of its questions

const str = (v, max = 400) => (typeof v === 'string' ? v.slice(0, max) : '')
const count = (v, max = 10000) => {
  const n = Math.round(Number(v))
  return v !== '' && v != null && Number.isFinite(n) && n >= 0 && n <= max ? n : null
}
const numOrNull = (v) => (v === '' || v == null || !Number.isFinite(Number(v)) ? null : Math.round(Number(v) * 100) / 100)
const stamp = (now) => (now instanceof Date ? now : new Date(now)).toISOString()
const pct = (right, total) => (total > 0 ? Math.round((right / total) * 100) : null)

// ---------- Cleaning saved data ----------

const cleanLabelled = (list, max, valueKey, clean) =>
  (Array.isArray(list) ? list : [])
    .filter((x) => x && str(x.label).trim())
    .slice(0, max)
    .map((x, i) => ({ id: str(x.id, 60) || `v-${i}`, label: str(x.label, 40).trim(), [valueKey]: clean(x[valueKey]) }))

/** Clean the score parts of data.learning. */
export function normalizeScores(raw, topicIds, courses = []) {
  const itemOk = (ref) => {
    const c = courses.find((x) => x.id === ref?.courseId)
    const m = c?.modules.find((x) => x.id === ref?.moduleId)
    return !!m?.items.some((x) => x.id === ref?.itemId)
  }
  const scores = (Array.isArray(raw.scores) ? raw.scores : [])
    .filter((s) => s && s.id && SCORE_KINDS.includes(s.kind) && isValidDateKey(s.date))
    .map((s) => {
      const out = {
        id: String(s.id),
        kind: s.kind,
        name: str(s.name, 160).trim() || SCORE_KIND_LABELS[s.kind],
        date: s.date,
        topicId: topicIds.has(s.topicId) ? s.topicId : null,
        right: null,
        total: null,
        groups: [],
        parts: [],
        note: str(s.note, 1000),
        itemRef: itemOk(s.itemRef) ? { courseId: s.itemRef.courseId, moduleId: s.itemRef.moduleId, itemId: s.itemRef.itemId } : null,
        createdAt: typeof s.createdAt === 'string' ? s.createdAt : null,
        updatedAt: typeof s.updatedAt === 'string' ? s.updatedAt : null,
      }
      if (s.kind === 'full') {
        out.parts = (Array.isArray(s.parts) ? s.parts : [])
          .filter((p) => p && count(p.total) > 0 && count(p.right) != null && (topicIds.has(p.topicId) || str(p.label).trim()))
          .slice(0, 20)
          .map((p, i) => ({ id: str(p.id, 60) || `p-${i}`, topicId: topicIds.has(p.topicId) ? p.topicId : null, label: str(p.label, 40).trim(), right: Math.min(count(p.right), count(p.total)), total: count(p.total) }))
        out.right = out.parts.reduce((a, p) => a + p.right, 0)
        out.total = out.parts.reduce((a, p) => a + p.total, 0)
      } else {
        const total = count(s.total)
        const right = count(s.right)
        out.total = total > 0 ? total : null
        out.right = out.total && right != null ? Math.min(right, out.total) : null
        out.groups = (Array.isArray(s.groups) ? s.groups : [])
          .filter((g) => g && str(g.name).trim() && count(g.total) > 0)
          .slice(0, 20)
          .map((g, i) => ({ id: str(g.id, 60) || `g-${i}`, name: str(g.name, 80).trim(), total: count(g.total), missed: Math.min(count(g.missed) ?? 0, count(g.total)) }))
      }
      return out
    })
    .filter((s) => s.total > 0 && s.right != null)
  const official = (Array.isArray(raw.official) ? raw.official : [])
    .filter((o) => o && o.id && isValidDateKey(o.date))
    .map((o) => ({
      id: String(o.id),
      name: str(o.name, 160).trim() || 'Official results',
      date: o.date,
      headline: { label: str(o.headline?.label, 60).trim() || 'Overall', value: numOrNull(o.headline?.value) },
      standard: cleanLabelled(o.standard, 20, 'value', numOrNull),
      lines: cleanLabelled(o.lines, 20, 'value', numOrNull),
      note: str(o.note, 1000),
      createdAt: typeof o.createdAt === 'string' ? o.createdAt : null,
      updatedAt: typeof o.updatedAt === 'string' ? o.updatedAt : null,
    }))
  const jobs = (Array.isArray(raw.jobs) ? raw.jobs : [])
    .filter((j) => j && j.id && str(j.name).trim())
    .slice(0, 40)
    .map((j) => ({ id: String(j.id), name: str(j.name, 120).trim(), mins: cleanLabelled(j.mins, 10, 'min', numOrNull).filter((m) => m.min != null) }))
  const scoreGoals = (Array.isArray(raw.scoreGoals) ? raw.scoreGoals : [])
    .filter((g) => g && topicIds.has(g.topicId) && count(g.pct, 100) > 0)
    .map((g) => ({ id: g.topicId, topicId: g.topicId, pct: count(g.pct, 100) }))
    .filter((g, i, all) => all.findIndex((x) => x.topicId === g.topicId) === i)
  const scoreGroups = (Array.isArray(raw.scoreGroups) ? raw.scoreGroups : [])
    .filter((g) => g && g.id && str(g.name).trim())
    .slice(0, 10)
    .map((g) => ({ id: String(g.id), name: str(g.name, 80).trim(), note: str(g.note, 200), topicIds: [...new Set((Array.isArray(g.topicIds) ? g.topicIds : []).filter((t) => topicIds.has(t)))] }))
  return { scores, official, jobs, scoreGoals, scoreGroups }
}

// ---------- Looking things up ----------

/** The topic itself and its subtopics. */
export function topicFamily(l, topicId) {
  return new Set([topicId, ...l.topics.filter((t) => t.parentId === topicId).map((t) => t.id)])
}
/** The top-level topic a topic belongs to (itself when it has no parent). */
const rootOf = (l, topicId) => {
  const t = topicOf(l, topicId)
  return t?.parentId ? t.parentId : t?.id ?? null
}
export const scoreOf = (l, id) => (l.scores ?? []).find((s) => s.id === id) ?? null
export const goalFor = (l, topicId) => (l.scoreGoals ?? []).find((g) => g.topicId === topicId)?.pct ?? null
export const scorePct = (s) => pct(s.right, s.total)
export const bookKind = (s) => (s.kind === 'outside' ? 'outside' : 'book')

/** Every attempt on a topic (and its subtopics), oldest first: [{ id, date, pct, kind: 'app' | 'book' | 'outside', name, right, total }]. */
export function topicAttempts(l, topicId) {
  const fam = topicFamily(l, topicId)
  const out = []
  const qTopic = new Map((l.questions ?? []).map((q) => [q.id, q.topicId]))
  for (const r of l.results ?? []) {
    const items = r.items.filter((i) => fam.has(qTopic.get(i.questionId)))
    if (items.length < MIN_APP_ITEMS) continue
    const right = items.filter((i) => i.correct).length
    out.push({ id: r.id, date: r.date, pct: pct(right, items.length), kind: 'app', name: r.name, right, total: items.length, at: r.finishedAt ?? r.date })
  }
  for (const s of l.scores ?? []) {
    if (s.kind === 'full') {
      for (const p of s.parts) if (p.topicId && fam.has(p.topicId)) out.push({ id: `${s.id}:${p.id}`, scoreId: s.id, date: s.date, pct: pct(p.right, p.total), kind: 'book', name: s.name, right: p.right, total: p.total, at: s.createdAt ?? s.date })
    } else if (s.topicId && fam.has(s.topicId)) {
      out.push({ id: s.id, scoreId: s.id, date: s.date, pct: scorePct(s), kind: bookKind(s), name: s.name, right: s.right, total: s.total, at: s.createdAt ?? s.date })
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || String(a.at).localeCompare(String(b.at)))
}

/** "met" | "close" | "below" | null */
export function goalStatus(latest, goal) {
  if (latest == null || goal == null) return null
  if (latest >= goal) return 'met'
  return goal - latest <= CLOSE ? 'close' : 'below'
}

function rowFor(l, topic) {
  const attempts = topicAttempts(l, topic.id)
  const goal = goalFor(l, topic.id)
  const last = attempts[attempts.length - 1] ?? null
  const latest = last?.pct ?? null
  const best = attempts.length ? Math.max(...attempts.map((a) => a.pct)) : null
  return { topic, code: topicCode(l, topic), name: topic.name, goal, latest, best, lastKind: last?.kind ?? null, attempts, status: goalStatus(latest, goal), toGo: latest != null && goal != null && latest < goal ? goal - latest : 0 }
}

/**
 * The goal table, grouped: [{ group: { id, name, note } | null, rows, average, goalAverage }].
 * Rows are topics that have a goal, are in a group, or have a logged book or outside score.
 */
export function goalTable(l) {
  const ids = []
  const add = (id) => id && topicOf(l, id) && !ids.includes(id) && ids.push(id)
  for (const g of l.scoreGroups ?? []) g.topicIds.forEach(add)
  for (const g of l.scoreGoals ?? []) add(g.topicId)
  for (const s of l.scores ?? []) {
    if (s.kind === 'full') s.parts.forEach((p) => add(goalTopic(l, p.topicId)))
    else add(goalTopic(l, s.topicId))
  }
  const grouped = new Set()
  const out = []
  const summary = (rows) => {
    const withLatest = rows.filter((r) => r.latest != null)
    const withGoal = rows.filter((r) => r.goal != null)
    return {
      average: withLatest.length ? Math.round(withLatest.reduce((a, r) => a + r.latest, 0) / withLatest.length) : null,
      goalAverage: withGoal.length ? Math.round(withGoal.reduce((a, r) => a + r.goal, 0) / withGoal.length) : null,
    }
  }
  for (const g of l.scoreGroups ?? []) {
    const rows = g.topicIds.filter((id) => !grouped.has(id) && topicOf(l, id)).map((id) => (grouped.add(id), rowFor(l, topicOf(l, id))))
    if (rows.length) out.push({ group: { id: g.id, name: g.name, note: g.note }, rows, ...summary(rows) })
  }
  const rest = ids.filter((id) => !grouped.has(id)).map((id) => rowFor(l, topicOf(l, id)))
  if (rest.length) out.push({ group: null, rows: rest, ...summary(rest) })
  return out
}

/** A score logged on a subtopic shows on its parent's row unless the subtopic has its own goal. */
function goalTopic(l, topicId) {
  if (!topicId) return null
  if (goalFor(l, topicId) != null) return topicId
  return rootOf(l, topicId)
}

/** Figures for the strip: first group's average, rows at goal, scores logged by kind, latest official results. */
export function scoreFigures(l) {
  const table = goalTable(l)
  const rows = table.flatMap((g) => g.rows)
  const first = table.find((g) => g.group) ?? table[0] ?? null
  const kinds = { app: 0, book: 0, outside: 0 }
  for (const r of l.results ?? []) if (r.items.length) kinds.app += 1
  for (const s of l.scores ?? []) kinds[bookKind(s)] += 1
  return {
    first: first ? { name: first.group?.name ?? 'Your topics', average: first.average, goalAverage: first.goalAverage } : null,
    atGoal: rows.filter((r) => r.status === 'met').length,
    withGoal: rows.filter((r) => r.goal != null).length,
    kinds,
    total: kinds.app + kinds.book + kinds.outside,
    official: latestOfficial(l),
  }
}

/** Score history, newest first, mixing logged scores and app results: [{ id, date, kind, name, topicLabel, right, total, pct, detail, scoreId?, resultId? }]. */
export function scoreHistory(l, filter = 'all') {
  const out = []
  const tl = (id) => {
    const t = topicOf(l, id)
    return t ? topicCode(l, t) : ''
  }
  for (const s of l.scores ?? []) {
    const kind = bookKind(s)
    let detail = s.note
    if (s.kind === 'full') detail = s.parts.map((p) => `${p.label || tl(p.topicId)} ${pct(p.right, p.total)}%`).join(' · ')
    else if (s.groups.length) detail = `Missed: ${s.groups.map((g) => `${g.name.toLowerCase()} ${g.missed}`).join(' · ')}`
    out.push({ id: s.id, scoreId: s.id, date: s.date, at: s.createdAt ?? '', kind, name: s.name, topicLabel: s.kind === 'full' ? `${s.parts.length} subtests` : tl(s.topicId), right: s.right, total: s.total, pct: scorePct(s), detail })
  }
  for (const r of l.results ?? []) {
    if (!r.items.length) continue
    const right = r.items.filter((i) => i.correct).length
    const topics = new Set(r.items.map((i) => (l.questions ?? []).find((q) => q.id === i.questionId)?.topicId).filter(Boolean).map((t) => rootOf(l, t)))
    out.push({ id: r.id, resultId: r.id, date: r.date, at: r.finishedAt ?? '', kind: 'app', name: r.name, topicLabel: topics.size === 1 ? tl([...topics][0]) : topics.size ? `${topics.size} topics` : '', right, total: r.items.length, pct: pct(right, r.items.length), detail: r.mode === 'practice' ? 'Practice' : '' })
  }
  return out.filter((x) => filter === 'all' || x.kind === filter).sort((a, b) => b.date.localeCompare(a.date) || String(b.at).localeCompare(String(a.at)))
}

// ---------- What to review next ----------

const words = (s) => s.toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter((w) => w.length > 2 && w !== 'and' && w !== 'the')

/** The note heading that best matches a group name ("Area & volume" → "Area and volume"), or null. */
function headingFor(note, name) {
  const want = words(name)
  if (!want.length) return null
  let best = null
  for (const b of note.blocks) {
    if (b.type !== 'h2' && b.type !== 'h3') continue
    const have = new Set(words(b.text ?? ''))
    const hit = want.filter((w) => have.has(w) || [...have].some((h) => h.startsWith(w) || w.startsWith(h))).length
    if (hit && (!best || hit > best.hit)) best = { hit, text: b.text, id: b.id }
  }
  return best && best.hit / want.length >= 0.5 ? { id: best.id, text: best.text } : null
}

function linksFor(l, topicId, groupName) {
  const fam = topicFamily(l, rootOf(l, topicId) ?? topicId)
  const exact = topicFamily(l, topicId)
  const links = []
  const notes = (l.notes ?? []).filter((n) => exact.has(n.topicId))
  const pool = notes.length ? notes : (l.notes ?? []).filter((n) => fam.has(n.topicId))
  for (const n of pool.slice(0, 2)) {
    const h = groupName ? headingFor(n, groupName) : null
    links.push({ kind: 'note', id: n.id, label: h ? `${n.title} › ${h.text}` : n.title })
  }
  const t = topicOf(l, topicId)
  if ((l.cards ?? []).some((c) => exact.has(c.topicId))) links.push({ kind: 'deck', topicId, label: `${t?.name ?? 'Topic'} deck` })
  for (const e of l.exams ?? []) if (e.topicIds.some((id) => exact.has(id) || fam.has(id))) links.push({ kind: 'exam', id: e.id, label: e.name })
  return links.slice(0, 4)
}

/**
 * What to review next: topic groups you missed most in recent book scores, then topics below their goal.
 * [{ id, level: 'high' | 'watch', title, why, links: [{ kind: 'note' | 'deck' | 'exam', id?, topicId?, label }] }]
 */
export function reviewNext(l, limit = 5) {
  const out = []
  const seen = new Set()
  const recent = [...(l.scores ?? [])].filter((s) => s.groups.length && s.topicId).sort((a, b) => b.date.localeCompare(a.date))
  for (const s of recent) {
    const goal = goalFor(l, s.topicId) ?? goalFor(l, rootOf(l, s.topicId)) ?? PASS_MARK
    for (const g of s.groups) {
      const p = pct(g.total - g.missed, g.total)
      const key = `${rootOf(l, s.topicId)}|${g.name.toLowerCase()}`
      if (p >= goal || seen.has(key)) continue
      seen.add(key)
      out.push({ id: `group:${s.id}:${g.id}`, level: p < PASS_MARK ? 'high' : 'watch', pctOff: goal - p, title: g.name, why: `${g.missed} of ${g.total} missed in ${s.name} (${p}%, goal ${goal}%)`, links: linksFor(l, s.topicId, g.name) })
    }
  }
  for (const g of goalTable(l)) {
    for (const r of g.rows) {
      if (r.status !== 'below' && r.status !== 'close') continue
      if (out.some((x) => x.topicId === r.topic.id)) continue
      out.push({ id: `topic:${r.topic.id}`, topicId: r.topic.id, level: r.status === 'below' ? 'high' : 'watch', pctOff: r.toGo, title: r.name, why: `Latest ${r.latest}%, goal ${r.goal}%`, links: linksFor(l, r.topic.id, null) })
    }
  }
  return out.sort((a, b) => (a.level === b.level ? b.pctOff - a.pctOff : a.level === 'high' ? -1 : 1)).slice(0, limit)
}

// ---------- Official results and jobs ----------

export function latestOfficial(l) {
  return [...(l.official ?? [])].sort((a, b) => b.date.localeCompare(a.date))[0] ?? null
}

/** How each job's minimums compare with the latest official results: [{ job, checks: [{ label, min, you, short }], meets, known }]. */
export function jobChecks(l) {
  const off = latestOfficial(l)
  const values = new Map()
  if (off) for (const v of [...off.standard, ...off.lines]) values.set(v.label.toUpperCase(), v.value)
  if (off?.headline?.value != null) values.set(off.headline.label.toUpperCase(), off.headline.value)
  return (l.jobs ?? []).map((job) => {
    const checks = job.mins.map((m) => {
      const you = values.get(m.label.toUpperCase()) ?? null
      return { label: m.label, min: m.min, you, short: you == null ? null : Math.max(0, Math.round((m.min - you) * 100) / 100) }
    })
    const known = checks.length > 0 && checks.every((c) => c.you != null)
    return { job, checks, known, meets: known && checks.every((c) => c.short === 0), spare: known ? Math.min(...checks.map((c) => c.you - c.min)) : null }
  })
}

// ---------- Changing things ----------

/** Problems with a score form, or '' when it can be saved. */
export function scoreProblem(f) {
  if (!SCORE_KINDS.includes(f.kind)) return 'Pick what kind of score this is.'
  if (!isValidDateKey(f.date)) return 'Pick a date.'
  if (f.kind === 'full') {
    const parts = (f.parts ?? []).filter((p) => p.total !== '' && p.total != null)
    if (!parts.length) return 'Fill in at least one subtest.'
    for (const p of parts) {
      if (!(count(p.total) > 0)) return `${p.label || 'A subtest'}: the number of questions must be more than 0.`
      if (count(p.right) == null || count(p.right) > count(p.total)) return `${p.label || 'A subtest'}: right answers must be between 0 and ${count(p.total)}.`
    }
    return ''
  }
  if (!(count(f.total) > 0)) return 'Type how many questions there were.'
  if (count(f.right) == null || count(f.right) > count(f.total)) return `Right answers must be between 0 and ${count(f.total)}.`
  for (const g of f.groups ?? []) {
    if (!str(g.name).trim()) continue
    if (!(count(g.total) > 0)) return `${g.name}: the number of questions must be more than 0.`
    if (count(g.missed) != null && count(g.missed) > count(g.total)) return `${g.name}: you can't miss more than ${count(g.total)}.`
  }
  return ''
}

/** Add or update a logged score. Returns the new learning data. */
export function saveScore(l, f, now = new Date()) {
  const at = stamp(now)
  const existing = f.id ? scoreOf(l, f.id) : null
  const s = {
    id: existing?.id ?? makeId(),
    kind: f.kind,
    name: str(f.name, 160).trim() || SCORE_KIND_LABELS[f.kind],
    date: f.date,
    topicId: f.kind === 'full' ? null : f.topicId || null,
    right: f.kind === 'full' ? null : count(f.right),
    total: f.kind === 'full' ? null : count(f.total),
    groups: f.kind === 'full' ? [] : (f.groups ?? []).filter((g) => str(g.name).trim() && count(g.total) > 0).map((g) => ({ id: g.id || makeId(), name: str(g.name, 80).trim(), total: count(g.total), missed: count(g.missed) ?? 0 })),
    parts: f.kind === 'full' ? (f.parts ?? []).filter((p) => count(p.total) > 0).map((p) => ({ id: p.id || makeId(), topicId: p.topicId || null, label: str(p.label, 40).trim(), right: count(p.right), total: count(p.total) })) : [],
    note: str(f.note, 1000),
    itemRef: f.itemRef ?? existing?.itemRef ?? null,
    createdAt: existing?.createdAt ?? at,
    updatedAt: at,
  }
  if (s.kind === 'full') {
    s.right = s.parts.reduce((a, p) => a + p.right, 0)
    s.total = s.parts.reduce((a, p) => a + p.total, 0)
  }
  const scores = existing ? (l.scores ?? []).map((x) => (x.id === s.id ? s : x)) : [...(l.scores ?? []), s]
  return { ...l, scores }
}

export function removeScore(l, id) {
  return { ...l, scores: (l.scores ?? []).filter((s) => s.id !== id) }
}

/** Remember the missed-by-group names last used on a topic, so the next score on it starts with them. */
export function lastGroups(l, topicId) {
  const prev = [...(l.scores ?? [])].filter((s) => s.topicId === topicId && s.groups.length).sort((a, b) => b.date.localeCompare(a.date))[0]
  return prev ? prev.groups.map((g) => ({ name: g.name, total: g.total, missed: '' })) : []
}

/** The subtests of the last full test, so the next one starts with the same rows. */
export function lastParts(l) {
  const prev = [...(l.scores ?? [])].filter((s) => s.kind === 'full').sort((a, b) => b.date.localeCompare(a.date))[0]
  if (prev) return prev.parts.map((p) => ({ topicId: p.topicId, label: p.label, total: p.total, right: '' }))
  const first = (l.scoreGroups ?? []).flatMap((g) => g.topicIds)
  const ids = [...new Set([...first, ...(l.scoreGoals ?? []).map((g) => g.topicId)])]
  return ids.filter((id) => topicOf(l, id)).map((id) => ({ topicId: id, label: '', total: '', right: '' }))
}

export function setGoal(l, topicId, value) {
  const p = count(value, 100)
  const rest = (l.scoreGoals ?? []).filter((g) => g.topicId !== topicId)
  return { ...l, scoreGoals: p > 0 ? [...rest, { id: topicId, topicId, pct: p }] : rest }
}

export function saveGroups(l, groups) {
  return {
    ...l,
    scoreGroups: groups
      .filter((g) => str(g.name).trim())
      .map((g) => ({ id: g.id || makeId(), name: str(g.name, 80).trim(), note: str(g.note, 200), topicIds: [...new Set(g.topicIds ?? [])].filter((id) => topicOf(l, id)) })),
  }
}

export function officialProblem(f) {
  if (!isValidDateKey(f.date)) return 'Pick the test date.'
  const all = [...(f.standard ?? []), ...(f.lines ?? [])].filter((v) => str(v.label).trim())
  if (f.headline?.value === '' && !all.some((v) => v.value !== '' && v.value != null)) return 'Fill in at least one score.'
  return ''
}

export function saveOfficial(l, f, now = new Date()) {
  const at = stamp(now)
  const existing = f.id ? (l.official ?? []).find((o) => o.id === f.id) : null
  const vals = (list) => (list ?? []).filter((v) => str(v.label).trim() && v.value !== '' && v.value != null).map((v) => ({ id: v.id || makeId(), label: str(v.label, 40).trim(), value: numOrNull(v.value) }))
  const o = {
    id: existing?.id ?? makeId(),
    name: str(f.name, 160).trim() || 'Official results',
    date: f.date,
    headline: { label: str(f.headline?.label, 60).trim() || 'Overall', value: numOrNull(f.headline?.value) },
    standard: vals(f.standard),
    lines: vals(f.lines),
    note: str(f.note, 1000),
    createdAt: existing?.createdAt ?? at,
    updatedAt: at,
  }
  return { ...l, official: existing ? l.official.map((x) => (x.id === o.id ? o : x)) : [...(l.official ?? []), o] }
}

export function removeOfficial(l, id) {
  return { ...l, official: (l.official ?? []).filter((o) => o.id !== id) }
}

export function saveJob(l, f) {
  const job = { id: f.id || makeId(), name: str(f.name, 120).trim(), mins: (f.mins ?? []).filter((m) => str(m.label).trim() && numOrNull(m.min) != null).map((m) => ({ id: m.id || makeId(), label: str(m.label, 40).trim().toUpperCase(), min: numOrNull(m.min) })) }
  if (!job.name) return l
  const jobs = (l.jobs ?? []).some((j) => j.id === job.id) ? l.jobs.map((j) => (j.id === job.id ? job : j)) : [...(l.jobs ?? []), job]
  return { ...l, jobs }
}

export function removeJob(l, id) {
  return { ...l, jobs: (l.jobs ?? []).filter((j) => j.id !== id) }
}

// ---------- Course items ----------

const PRACTICE = /(\d+)\s+(?:\w+\s+){0,2}practice questions/i
const FULL = /full(?:[- ]length)?\s+(?:practice\s+)?(?:test|exam)/i

/** Whether a course item takes a logged score, and what to fill in: { kind, total, topicId } or null. */
export function scoreItemInfo(it) {
  if (it.kind === 'score') return { kind: it.scoreKind === 'full' ? 'full' : 'chapter', total: it.total ?? null, topicId: it.topicId ?? null }
  if (it.kind !== 'other') return null
  const m = PRACTICE.exec(it.label)
  if (m) return { kind: 'chapter', total: Number(m[1]), topicId: null }
  if (FULL.test(it.label)) return { kind: 'full', total: null, topicId: null }
  return null
}

/** Best logged score (0–100) for a course item; null when none. */
export function itemBestScore(l, courseId, itemId) {
  const linked = (l.scores ?? []).filter((s) => s.itemRef?.courseId === courseId && s.itemRef?.itemId === itemId)
  return linked.length ? Math.max(...linked.map(scorePct)) : null
}

/** Where a module's item sits, for a score logged from it. */
export function itemRefFor(course, moduleId, itemId) {
  return { courseId: course.id, moduleId, itemId }
}

/** A blank score form, filled in from a course item when given. */
export function blankScoreForm(l, { kind = 'chapter', item = null, course = null, moduleId = null, now = new Date() } = {}) {
  const info = item ? scoreItemInfo(item) : null
  const k = info?.kind ?? kind
  const topicId = info?.topicId ?? (course ? guessTopic(l, course, moduleId) : null)
  return {
    id: null,
    kind: k,
    name: item ? cleanItemName(item.label) : '',
    date: todayKey(now),
    topicId,
    right: '',
    total: info?.total ?? '',
    groups: topicId ? lastGroups(l, topicId) : [],
    parts: k === 'full' ? lastParts(l) : [],
    note: '',
    itemRef: item && course ? itemRefFor(course, moduleId, item.id) : null,
  }
}

const cleanItemName = (label) => label.split(/[:—]/)[0].trim().slice(0, 160)

/** The topic a course module is about: the topic of its deck or notes item, if any. */
function guessTopic(l, course, moduleId) {
  const m = course.modules.find((x) => x.id === moduleId)
  if (!m) return null
  for (const it of m.items) if (it.kind === 'deck' && it.topicId) return it.topicId
  for (const it of m.items) {
    if (it.kind !== 'notes') continue
    const n = (l.notes ?? []).find((x) => x.id === it.noteId)
    if (n?.topicId) return n.topicId
  }
  return null
}

/** A short label for a topic: its subject code and topic code. */
export function topicLabel(l, topicId) {
  const t = topicOf(l, topicId)
  if (!t) return ''
  return `${topicCode(l, t)} ${t.name}`
}

export const subjectNameOf = (l, topicId) => subjectOf(l, topicOf(l, topicId)?.subjectId)?.name ?? ''
