// The Learning & Education Center, Phase 5 (Step 132): timelines and family trees on a subject.
//
// Added to data.learning:
//   timelines [{ id, subjectId, name, createdAt,
//                eras: [{ id, name, start, end, color }],
//                events: [{ id, title, year, approx, endYear, eraId, topicId, noteId, summary }] }]
//   trees     [{ id, subjectId, name, createdAt,
//                people: [{ id, name, desc, parents: [ids, at most 2], partners: [ids], topicId, noteId }] }]
// Years are whole numbers counted the usual way: 1 BCE is -1, 1 CE is 1, and there is no year 0.
// `approx` means "circa" (shown as c.). Children are never stored: a person's children are the people
// who list them as a parent. Partners are always kept on both people.
import { makeId } from './tasks'
import { subjectOf, topicOf } from './learning'

export const ERA_COLORS = ['#b08d57', '#5b7aa6', '#7d9b6a', '#a8667a', '#8a7bb0', '#c08a4a', '#5f9a99', '#9a8f7a']
export const MAX_PARENTS = 2

const str = (v, max = 400) => (typeof v === 'string' ? v.slice(0, max) : '')
const MAX_YEAR = 1000000 // a million years either way
// Years get a thousands comma only from 10,000 up (1066, not 1,066).
const num = (n) => (Math.abs(n) >= 10000 ? Math.abs(n).toLocaleString('en-US') : String(Math.abs(n)))

/** A valid year: a whole number, not 0, within a million years. Otherwise null. */
export function cleanYear(v) {
  if (v === null || v === undefined || v === '') return null
  const n = Math.round(Number(v))
  return Number.isFinite(n) && n !== 0 && Math.abs(n) <= MAX_YEAR ? n : null
}

/** Turn a typed year and a BCE/CE choice into a stored year (BCE negative). */
export function yearFrom(text, bce) {
  const n = cleanYear(String(text ?? '').replace(/[,\s]/g, ''))
  if (n === null) return null
  return bce ? -Math.abs(n) : Math.abs(n)
}

/** "490 BCE", "c. 30 CE", "1066". CE is only written for years before 1000 or when `ce` is asked for. */
export function yearLabel(y, approx = false, ce = false) {
  if (y === null || y === undefined) return ''
  const n = num(y)
  const tail = y < 0 ? ' BCE' : y < 1000 || ce ? ' CE' : ''
  return `${approx ? 'c. ' : ''}${n}${tail}`
}

/** "490 BCE", "1550–1070 BCE", "27 BCE – 14 CE". */
export function rangeLabel(e) {
  if (!e) return ''
  if (e.endYear === null || e.endYear === undefined || e.endYear === e.year) return yearLabel(e.year, e.approx)
  if (e.year < 0 && e.endYear < 0) return `${e.approx ? 'c. ' : ''}${num(e.year)}–${yearLabel(e.endYear)}`
  if (e.year > 0 && e.endYear >= 1000) return `${e.approx ? 'c. ' : ''}${num(e.year)}–${num(e.endYear)}`
  return `${yearLabel(e.year, e.approx, e.endYear > 0)} – ${yearLabel(e.endYear, false, e.year < 0)}`
}

/** How many years between two stored years, allowing for there being no year 0. */
export function yearsBetween(a, b) {
  const d = b - a
  return a < 0 && b > 0 ? d - 1 : d
}

// ---------- Cleaning saved data ----------

function cleanEra(e, i) {
  const start = cleanYear(e?.start)
  const end = cleanYear(e?.end)
  if (!str(e?.name).trim() || start === null || end === null) return null
  return { id: str(e.id, 60) || `era-${i}`, name: str(e.name, 80).trim(), start: Math.min(start, end), end: Math.max(start, end), color: ERA_COLORS.includes(e.color) ? e.color : ERA_COLORS[i % ERA_COLORS.length] }
}

function cleanEvent(e, i, ids, eraIds) {
  const year = cleanYear(e?.year)
  if (!str(e?.title).trim() || year === null) return null
  const end = cleanYear(e.endYear)
  return {
    id: str(e.id, 60) || `ev-${i}`,
    title: str(e.title, 160).trim(),
    year,
    approx: !!e.approx,
    endYear: end !== null && end > year ? end : null,
    eraId: eraIds.has(e.eraId) ? e.eraId : null,
    topicId: ids.topics.has(e.topicId) ? e.topicId : null,
    noteId: ids.notes.has(e.noteId) ? e.noteId : null,
    summary: str(e.summary, 2000),
  }
}

/** Clean saved timelines; drops ones whose subject is gone and links to things that no longer exist. */
export function normalizeTimelines(raw, ids) {
  const out = []
  const seen = new Set()
  for (const [i, t] of (Array.isArray(raw) ? raw : []).entries()) {
    if (!t || !ids.subjects.has(t.subjectId) || !str(t.name).trim()) continue
    const id = str(t.id, 60) || `tl-${i}`
    if (seen.has(id)) continue
    seen.add(id)
    const eras = (Array.isArray(t.eras) ? t.eras : []).map(cleanEra).filter(Boolean).slice(0, 60)
    const eraIds = new Set(eras.map((e) => e.id))
    const events = (Array.isArray(t.events) ? t.events : []).map((e, j) => cleanEvent(e, j, ids, eraIds)).filter(Boolean).slice(0, 2000)
    out.push({ id, subjectId: t.subjectId, name: str(t.name, 120).trim(), createdAt: str(t.createdAt, 40), eras, events })
  }
  return out
}

/** Clean saved trees: parents and partners must be people in the same tree, never yourself, never your own descendant. */
export function normalizeTrees(raw, ids) {
  const out = []
  const seen = new Set()
  for (const [i, t] of (Array.isArray(raw) ? raw : []).entries()) {
    if (!t || !ids.subjects.has(t.subjectId) || !str(t.name).trim()) continue
    const id = str(t.id, 60) || `tree-${i}`
    if (seen.has(id)) continue
    seen.add(id)
    let people = (Array.isArray(t.people) ? t.people : [])
      .filter((p) => p && str(p.name).trim())
      .slice(0, 1000)
      .map((p, j) => ({
        id: str(p.id, 60) || `p-${j}`,
        name: str(p.name, 120).trim(),
        desc: str(p.desc, 600),
        parents: Array.isArray(p.parents) ? p.parents.filter((x) => typeof x === 'string') : [],
        partners: Array.isArray(p.partners) ? p.partners.filter((x) => typeof x === 'string') : [],
        topicId: ids.topics.has(p.topicId) ? p.topicId : null,
        noteId: ids.notes.has(p.noteId) ? p.noteId : null,
      }))
    const pids = new Set(people.map((p) => p.id))
    // Parents: real, not yourself, at most two, and added one at a time so no loop can form.
    const kept = new Map(people.map((p) => [p.id, []]))
    for (const p of people) {
      for (const par of [...new Set(p.parents)]) {
        if (!pids.has(par) || par === p.id || kept.get(p.id).length >= MAX_PARENTS) continue
        if (isAncestor(kept, p.id, par)) continue
        kept.get(p.id).push(par)
      }
    }
    // Partners: real, not yourself, and kept on both people.
    const pairs = new Map(people.map((p) => [p.id, new Set()]))
    for (const p of people)
      for (const q of p.partners)
        if (pids.has(q) && q !== p.id) {
          pairs.get(p.id).add(q)
          pairs.get(q).add(p.id)
        }
    people = people.map((p) => ({ ...p, parents: kept.get(p.id), partners: [...pairs.get(p.id)] }))
    out.push({ id, subjectId: t.subjectId, name: str(t.name, 120).trim(), createdAt: str(t.createdAt, 40), people })
  }
  return out
}

/** Is `who` an ancestor of `of`'s would-be parent `cand`? (i.e. would making cand a parent of who form a loop?) */
function isAncestor(parentsMap, who, cand) {
  const stack = [cand]
  const seen = new Set()
  while (stack.length) {
    const x = stack.pop()
    if (x === who) return true
    if (seen.has(x)) continue
    seen.add(x)
    stack.push(...(parentsMap.get(x) ?? []))
  }
  return false
}

// ---------- Finding things ----------

export const timelineOf = (l, id) => (l.timelines ?? []).find((t) => t.id === id) ?? null
export const treeOf = (l, id) => (l.trees ?? []).find((t) => t.id === id) ?? null
export const timelinesFor = (l, subjectId) => (l.timelines ?? []).filter((t) => !subjectId || t.subjectId === subjectId)
export const treesFor = (l, subjectId) => (l.trees ?? []).filter((t) => !subjectId || t.subjectId === subjectId)
export const personOf = (tree, id) => tree?.people.find((p) => p.id === id) ?? null
export const eraOf = (tl, id) => tl?.eras.find((e) => e.id === id) ?? null

/** Events oldest first (ties: the shorter one first, then by title). */
export function sortedEvents(tl) {
  return [...(tl?.events ?? [])].sort((a, b) => a.year - b.year || (a.endYear ?? a.year) - (b.endYear ?? b.year) || a.title.localeCompare(b.title))
}

/** "490 BCE – 31 BCE · 459 years" for a timeline's header. */
export function timelineSpan(tl) {
  const years = [...tl.events.flatMap((e) => [e.year, e.endYear ?? e.year]), ...tl.eras.flatMap((e) => [e.start, e.end])]
  if (!years.length) return null
  const min = Math.min(...years)
  const max = Math.max(...years)
  return { min, max, years: yearsBetween(min, max), label: min === max ? yearLabel(min) : `${yearLabel(min, false, max > 0)} – ${yearLabel(max, false, min < 0)}` }
}

// ---------- Changing timelines ----------

const patchTl = (l, id, fn) => ({ ...l, timelines: (l.timelines ?? []).map((t) => (t.id === id ? fn(t) : t)) })

/** Add or rename a timeline. Returns { learning, id }. */
export function saveTimeline(l, f, now = new Date()) {
  const name = str(f.name, 120).trim()
  if (!name || !subjectOf(l, f.subjectId)) return { learning: l, id: null }
  if (f.id && timelineOf(l, f.id)) return { learning: patchTl(l, f.id, (t) => ({ ...t, name, subjectId: f.subjectId })), id: f.id }
  const id = makeId()
  return { learning: { ...l, timelines: [...(l.timelines ?? []), { id, subjectId: f.subjectId, name, createdAt: now.toISOString(), eras: [], events: [] }] }, id }
}

export function removeTimeline(l, id) {
  return { ...l, timelines: (l.timelines ?? []).filter((t) => t.id !== id) }
}

/** What's wrong with an event form, or ''. */
export function eventProblem(f) {
  if (!str(f.title).trim()) return 'Give the event a name.'
  if (cleanYear(f.year) === null) return 'Enter a year (there is no year 0).'
  if (f.endYear !== null && f.endYear !== undefined && f.endYear !== '') {
    const end = cleanYear(f.endYear)
    if (end === null) return 'The end year isn’t a valid year.'
    if (end <= cleanYear(f.year)) return 'The end year must be after the start.'
  }
  return ''
}

/** Add or change an event. Returns { learning, id }. */
export function saveEvent(l, tlId, f) {
  const tl = timelineOf(l, tlId)
  if (!tl || eventProblem(f)) return { learning: l, id: null }
  const t = f.topicId ? topicOf(l, f.topicId) : null
  const ev = {
    id: f.id || makeId(),
    title: str(f.title, 160).trim(),
    year: cleanYear(f.year),
    approx: !!f.approx,
    endYear: cleanYear(f.endYear),
    eraId: eraOf(tl, f.eraId) ? f.eraId : null,
    topicId: t && t.subjectId === tl.subjectId ? t.id : null,
    noteId: f.noteId && (l.notes ?? []).some((n) => n.id === f.noteId) ? f.noteId : null,
    summary: str(f.summary, 2000),
  }
  const exists = tl.events.some((e) => e.id === ev.id)
  return { learning: patchTl(l, tlId, (x) => ({ ...x, events: exists ? x.events.map((e) => (e.id === ev.id ? ev : e)) : [...x.events, ev] })), id: ev.id }
}

export function removeEvent(l, tlId, evId) {
  return patchTl(l, tlId, (t) => ({ ...t, events: t.events.filter((e) => e.id !== evId) }))
}

export function eraProblem(f) {
  if (!str(f.name).trim()) return 'Give the era a name.'
  const a = cleanYear(f.start)
  const b = cleanYear(f.end)
  if (a === null || b === null) return 'Enter a start and an end year.'
  if (b < a) return 'The end must be after the start.'
  return ''
}

/** Add or change an era (a coloured band). Returns { learning, id }. */
export function saveEra(l, tlId, f) {
  const tl = timelineOf(l, tlId)
  if (!tl || eraProblem(f)) return { learning: l, id: null }
  const era = { id: f.id || makeId(), name: str(f.name, 80).trim(), start: cleanYear(f.start), end: cleanYear(f.end), color: ERA_COLORS.includes(f.color) ? f.color : ERA_COLORS[tl.eras.length % ERA_COLORS.length] }
  const exists = tl.eras.some((e) => e.id === era.id)
  return { learning: patchTl(l, tlId, (x) => ({ ...x, eras: exists ? x.eras.map((e) => (e.id === era.id ? era : e)) : [...x.eras, era] })), id: era.id }
}

/** Remove an era; its events stay, just without an era. */
export function removeEra(l, tlId, eraId) {
  return patchTl(l, tlId, (t) => ({ ...t, eras: t.eras.filter((e) => e.id !== eraId), events: t.events.map((e) => (e.eraId === eraId ? { ...e, eraId: null } : e)) }))
}

/** The era an event falls in: the one it's assigned to, else the narrowest era covering its year. */
export function eventEra(tl, ev) {
  if (ev.eraId) return eraOf(tl, ev.eraId)
  const covering = tl.eras.filter((e) => ev.year >= e.start && ev.year <= e.end).sort((a, b) => a.end - a.start - (b.end - b.start))
  return covering[0] ?? null
}

// ---------- Drawing a timeline ----------

/** Round numbers of years for the ruler's marks. */
function tickStep(span, count) {
  const raw = Math.max(1, span / count)
  const mag = 10 ** Math.floor(Math.log10(raw))
  return [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw)
}

/**
 * Lay out the ruler. Positions are percentages of the ruler's full width (which the page widens when you zoom in).
 * `widthPx` is how wide the ruler shows on screen, used to guess how much room each label takes. Labels near the right
 * edge are drawn to the left of their dot (`flip`). Events whose labels would overlap go on separate lanes.
 * Returns { min, max, ticks, eras, events, lanes }.
 */
export function rulerLayout(tl, zoom = 1, widthPx = 700) {
  const span = timelineSpan(tl)
  if (!span) return null
  const pad = Math.max(1, Math.round((span.max - span.min) * 0.04))
  const min = span.min - pad
  const max = span.max + pad
  const x = (y) => ((y - min) / (max - min)) * 100
  const step = tickStep(max - min, Math.max(2, Math.round((widthPx * zoom) / 110)))
  const ticks = []
  for (let v = Math.ceil(min / step) * step; v <= max; v += step) {
    const y = Math.round(v)
    if (y !== 0) ticks.push({ year: y, x: x(y), label: yearLabel(y, false, min < 0 && y > 0) })
    else ticks.push({ year: 0, x: x(0), label: '1 BCE | 1 CE' })
  }
  const eras = [...tl.eras].sort((a, b) => a.start - b.start).map((e) => ({ ...e, left: x(e.start), width: Math.max(0.4, x(e.end) - x(e.start)) }))
  const lanes = [] // each lane: list of [from, to] ranges already taken
  const events = sortedEvents(tl).map((e) => {
    const at = x(e.year)
    const end = e.endYear ? x(e.endYear) : at
    const labelPx = Math.min(260, e.title.length * 7 + rangeLabel(e).length * 6.5 + 30)
    const need = (labelPx / (widthPx * zoom)) * 100
    const flip = at + need > 100 && at - need >= 0
    const from = flip ? at - need : at - 0.5
    const to = Math.max(flip ? at + 0.5 : at + need, end) + 0.5
    let lane = lanes.findIndex((taken) => taken.every(([a, b]) => to <= a || from >= b))
    if (lane === -1) lane = lanes.push([]) - 1
    lanes[lane].push([from, to])
    return { ...e, x: at, width: end - at, lane, flip, era: eventEra(tl, e) }
  })
  return { min, max, ticks, eras, events, lanes: Math.max(1, lanes.length) }
}

/** The list view: events oldest first, grouped under the era they fall in (events with none go under "Other"). */
export function chronicle(tl) {
  const groups = []
  for (const e of sortedEvents(tl)) {
    const era = eventEra(tl, e)
    const last = groups[groups.length - 1]
    if (last && (last.era?.id ?? null) === (era?.id ?? null)) last.events.push(e)
    else groups.push({ key: `${era?.id ?? 'none'}-${groups.length}`, era, events: [e] })
  }
  return groups
}

// ---------- Changing family trees ----------

const patchTree = (l, id, fn) => ({ ...l, trees: (l.trees ?? []).map((t) => (t.id === id ? fn(t) : t)) })

/** Add or rename a tree. Returns { learning, id }. */
export function saveTree(l, f, now = new Date()) {
  const name = str(f.name, 120).trim()
  if (!name || !subjectOf(l, f.subjectId)) return { learning: l, id: null }
  if (f.id && treeOf(l, f.id)) return { learning: patchTree(l, f.id, (t) => ({ ...t, name, subjectId: f.subjectId })), id: f.id }
  const id = makeId()
  return { learning: { ...l, trees: [...(l.trees ?? []), { id, subjectId: f.subjectId, name, createdAt: now.toISOString(), people: [] }] }, id }
}

export function removeTree(l, id) {
  return { ...l, trees: (l.trees ?? []).filter((t) => t.id !== id) }
}

/** People who can be chosen as this person's parent: anyone else who isn't their descendant. */
export function parentChoices(tree, personId) {
  const kids = new Set(personId ? descendants(tree, personId) : [])
  return tree.people.filter((p) => p.id !== personId && !kids.has(p.id))
}

/** Everyone descended from a person. */
export function descendants(tree, id) {
  const out = []
  const stack = [id]
  const seen = new Set([id])
  while (stack.length) {
    const x = stack.pop()
    for (const c of tree.people.filter((p) => p.parents.includes(x)))
      if (!seen.has(c.id)) {
        seen.add(c.id)
        out.push(c.id)
        stack.push(c.id)
      }
  }
  return out
}

export function personProblem(tree, f) {
  if (!str(f.name).trim()) return 'Give the person a name.'
  if ((f.parents ?? []).filter(Boolean).length > MAX_PARENTS) return 'A person can have at most two parents.'
  const ok = new Set(parentChoices(tree, f.id).map((p) => p.id))
  if ((f.parents ?? []).some((p) => p && !ok.has(p))) return 'Someone can’t be their own ancestor.'
  return ''
}

/**
 * Add or change a person. f: { id?, name, desc, parents, partners, children (optional ids to make this person a
 * parent of), topicId, noteId }. Returns { learning, id }.
 */
export function savePerson(l, treeId, f) {
  const tree = treeOf(l, treeId)
  if (!tree || personProblem(tree, f)) return { learning: l, id: null }
  const id = f.id || makeId()
  const others = new Set(tree.people.map((p) => p.id).filter((x) => x !== id))
  const t = f.topicId ? topicOf(l, f.topicId) : null
  const person = {
    id,
    name: str(f.name, 120).trim(),
    desc: str(f.desc, 600),
    parents: [...new Set((f.parents ?? []).filter((p) => others.has(p)))].slice(0, MAX_PARENTS),
    partners: [...new Set((f.partners ?? []).filter((p) => others.has(p)))],
    topicId: t && t.subjectId === tree.subjectId ? t.id : null,
    noteId: f.noteId && (l.notes ?? []).some((n) => n.id === f.noteId) ? f.noteId : null,
  }
  const partnerSet = new Set(person.partners)
  const childIds = new Set((f.children ?? []).filter((c) => others.has(c)))
  let people = tree.people.some((p) => p.id === id) ? tree.people.map((p) => (p.id === id ? person : p)) : [...tree.people, person]
  people = people.map((p) => {
    if (p.id === id) return p
    let q = p
    // keep partners on both sides
    const has = p.partners.includes(id)
    if (partnerSet.has(p.id) && !has) q = { ...q, partners: [...q.partners, id] }
    if (!partnerSet.has(p.id) && has) q = { ...q, partners: q.partners.filter((x) => x !== id) }
    if (childIds.has(p.id) && !p.parents.includes(id) && p.parents.length < MAX_PARENTS) q = { ...q, parents: [...q.parents, id] }
    return q
  })
  // Re-clean the tree so no loop can sneak in through the children list.
  const subjects = new Set([tree.subjectId])
  const all = { topics: new Set((l.topics ?? []).map((x) => x.id)), notes: new Set((l.notes ?? []).map((x) => x.id)), subjects }
  const [clean] = normalizeTrees([{ ...tree, people }], all)
  return { learning: patchTree(l, treeId, () => clean), id }
}

/** Remove a person; anyone who listed them as a parent or partner simply loses that link. */
export function removePerson(l, treeId, personId) {
  return patchTree(l, treeId, (t) => ({
    ...t,
    people: t.people.filter((p) => p.id !== personId).map((p) => ({ ...p, parents: p.parents.filter((x) => x !== personId), partners: p.partners.filter((x) => x !== personId) })),
  }))
}

// ---------- Reading a family tree ----------

export const childrenOf = (tree, id) => tree.people.filter((p) => p.parents.includes(id))
export const parentsOf = (tree, id) => (personOf(tree, id)?.parents ?? []).map((x) => personOf(tree, x)).filter(Boolean)
export const partnersOf = (tree, id) => (personOf(tree, id)?.partners ?? []).map((x) => personOf(tree, x)).filter(Boolean)

/** People sharing at least one parent with this person. */
export function siblingsOf(tree, id) {
  const me = personOf(tree, id)
  if (!me || !me.parents.length) return []
  return tree.people.filter((p) => p.id !== id && p.parents.some((x) => me.parents.includes(x)))
}

/** Everything the focus view needs about one person. */
export function focusView(tree, id) {
  const person = personOf(tree, id)
  if (!person) return null
  return { person, parents: parentsOf(tree, id), siblings: siblingsOf(tree, id), partners: partnersOf(tree, id), children: childrenOf(tree, id) }
}

/**
 * Lay out the whole tree top-down. Generation = one more than the deepest parent; partners share a row.
 * Within a row, partners sit side by side and children sit under their parents as near as they can.
 * Returns { rows: [[id]], pos: { id: { col, row } }, cols, couples: [[a, b]], families: [{ parents: [ids], children: [ids] }] }.
 */
export function treeLayout(tree) {
  const people = tree.people
  if (!people.length) return { rows: [], pos: {}, cols: 0, couples: [], families: [] }
  const gen = new Map(people.map((p) => [p.id, 0]))
  for (let pass = 0; pass < people.length + 2; pass++) {
    let moved = false
    for (const p of people) {
      let g = Math.max(0, ...p.parents.map((x) => (gen.get(x) ?? -1) + 1))
      for (const q of p.partners) g = Math.max(g, gen.get(q) ?? 0)
      if (g !== gen.get(p.id)) {
        gen.set(p.id, g)
        moved = true
      }
    }
    if (!moved) break
  }
  const depth = Math.max(...gen.values()) + 1
  const pos = {}
  const rows = []
  const order = new Map(people.map((p, i) => [p.id, i]))
  for (let r = 0; r < depth; r++) {
    const here = people.filter((p) => gen.get(p.id) === r)
    // where a person "wants" to be: the middle of their parents (null if they have none placed yet)
    const want = (p) => {
      const ps = p.parents.map((x) => pos[x]).filter(Boolean)
      return ps.length ? ps.reduce((s, x) => s + x.col, 0) / ps.length : null
    }
    // partner clusters: everyone joined by partnership on this row sits together
    const done = new Set()
    const clusters = []
    for (const p of here) {
      if (done.has(p.id)) continue
      const group = [p]
      done.add(p.id)
      for (let i = 0; i < group.length; i++)
        for (const q of group[i].partners) {
          const qp = here.find((x) => x.id === q)
          if (qp && !done.has(q)) {
            done.add(q)
            group.push(qp)
          }
        }
      const wants = group.map(want).filter((w) => w !== null)
      group.sort((a, b) => (want(a) ?? Infinity) - (want(b) ?? Infinity) || order.get(a.id) - order.get(b.id))
      clusters.push({ group, want: wants.length ? wants.reduce((s, w) => s + w, 0) / wants.length : null, first: Math.min(...group.map((x) => order.get(x.id))) })
    }
    clusters.sort((a, b) => (a.want ?? Infinity) - (b.want ?? Infinity) || a.first - b.first)
    let col = 0
    const row = []
    for (const c of clusters) {
      if (c.want !== null) col = Math.max(col, Math.round(c.want - (c.group.length - 1) / 2))
      for (const p of c.group) {
        pos[p.id] = { col, row: r }
        row.push(p.id)
        col++
      }
    }
    rows.push(row)
  }
  const cols = Math.max(...Object.values(pos).map((p) => p.col)) + 1
  const couples = []
  const seenPair = new Set()
  for (const p of people)
    for (const q of p.partners) {
      const k = [p.id, q].sort().join('|')
      if (!seenPair.has(k) && pos[q] && pos[q].row === pos[p.id].row) {
        seenPair.add(k)
        couples.push([p.id, q].sort((a, b) => pos[a].col - pos[b].col))
      }
    }
  const fam = new Map()
  for (const p of people) {
    if (!p.parents.length) continue
    const k = [...p.parents].sort().join('|')
    if (!fam.has(k)) fam.set(k, { parents: [...p.parents].sort((a, b) => pos[a].col - pos[b].col), children: [] })
    fam.get(k).children.push(p.id)
  }
  return { rows, pos, cols, couples, families: [...fam.values()] }
}

// ---------- Flashcard suggestions ----------

const names = (list) => (list.length <= 1 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`)

/**
 * Card drafts from a timeline ({ kind: 'timeline', id }) or a tree ({ kind: 'tree', id }). Ones you've already made
 * (by origin) are left out. Each: { origin, kind, subjectId, topicId, noteId, type: 'basic', front, back }.
 */
export function cardSuggestions(l, ref) {
  const made = new Set((l.cards ?? []).map((c) => c.origin).filter(Boolean))
  const out = []
  const push = (s) => {
    if (!made.has(s.origin) && s.front && s.back) out.push(s)
  }
  if (ref.kind === 'timeline') {
    const tl = timelineOf(l, ref.id)
    if (!tl) return out
    for (const e of sortedEvents(tl)) {
      const base = { subjectId: tl.subjectId, topicId: e.topicId, noteId: e.noteId }
      push({ ...base, origin: `tl:${tl.id}:${e.id}:when`, kind: 'Date', type: 'basic', front: e.endYear ? `When was ${e.title}?` : `When did ${e.title} happen?`, back: rangeLabel(e) })
      const era = eventEra(tl, e)
      if (era) push({ ...base, origin: `tl:${tl.id}:${e.id}:era`, kind: 'Era', type: 'basic', front: `Which era does ${e.title} belong to?`, back: era.name })
    }
    for (const era of tl.eras) push({ subjectId: tl.subjectId, topicId: null, noteId: null, origin: `tl:${tl.id}:${era.id}:span`, kind: 'Era', type: 'basic', front: `When was the ${era.name}?`, back: rangeLabel({ year: era.start, endYear: era.end }) })
  } else if (ref.kind === 'tree') {
    const tree = treeOf(l, ref.id)
    if (!tree) return out
    for (const p of tree.people) {
      const base = { subjectId: tree.subjectId, topicId: p.topicId, noteId: p.noteId }
      const ps = parentsOf(tree, p.id).map((x) => x.name)
      if (ps.length) push({ ...base, origin: `tree:${tree.id}:${p.id}:parents`, kind: 'Parents', type: 'basic', front: ps.length > 1 ? `Who are ${p.name}'s parents?` : `Who is ${p.name}'s parent?`, back: names(ps) })
      const pt = partnersOf(tree, p.id).map((x) => x.name)
      if (pt.length) push({ ...base, origin: `tree:${tree.id}:${p.id}:partners`, kind: 'Partner', type: 'basic', front: `Who was ${p.name}'s partner?`, back: names(pt) })
      const kids = childrenOf(tree, p.id).map((x) => x.name)
      if (kids.length) push({ ...base, origin: `tree:${tree.id}:${p.id}:children`, kind: 'Children', type: 'basic', front: kids.length > 1 ? `Name ${p.name}'s children.` : `Who is ${p.name}'s child?`, back: names(kids) })
      if (p.desc.trim()) push({ ...base, origin: `tree:${tree.id}:${p.id}:who`, kind: 'Who', type: 'basic', front: `Who is ${p.name}?`, back: p.desc.trim() })
    }
  }
  return out
}

// ---------- Search ----------

export function searchTimelines(l, hit) {
  const out = []
  for (const t of l.timelines ?? []) {
    const sub = subjectOf(l, t.subjectId)
    if (hit(t.name)) out.push({ kind: 'timeline', id: t.id, title: t.name, sub: `Timeline · ${sub?.name ?? ''} · ${t.events.length} events` })
    for (const e of t.events) if (hit(e.title, e.summary)) out.push({ kind: 'timeline', id: t.id, itemId: e.id, title: e.title, sub: `${rangeLabel(e)} · ${t.name}` })
    for (const e of t.eras) if (hit(e.name)) out.push({ kind: 'timeline', id: t.id, title: e.name, sub: `Era · ${t.name}` })
  }
  for (const t of l.trees ?? []) {
    const sub = subjectOf(l, t.subjectId)
    if (hit(t.name)) out.push({ kind: 'tree', id: t.id, title: t.name, sub: `Family tree · ${sub?.name ?? ''} · ${t.people.length} people` })
    for (const p of t.people) if (hit(p.name, p.desc)) out.push({ kind: 'tree', id: t.id, itemId: p.id, title: p.name, sub: `Person · ${t.name}` })
  }
  return out
}
