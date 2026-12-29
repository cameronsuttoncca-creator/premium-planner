// The Job matcher on the Air Force page (Step 263): which enlisted jobs your ASVAB line scores open, in the order of
// what matters to you, and how firm that order is.
//
// jobList.json holds public facts only: the entry rules from the Air Force Enlisted Classification Directory of
// April 30, 2026 (attachment 4), and rough ratings for comparing. What you mark, score and choose is in
// data.airforce.jobs (cleanJobs, ../airforce.js).
//
// A job's `routes` are the ways in; one is enough: { M, A, G, E: line scores, cyber: Cyber Test, also: words for
// anything else it takes }. `site` = what airforce.com says when that differs.

import JOBS from './jobList.json'

export { JOBS }
export const LINES = ['M', 'A', 'G', 'E']
export const LINE_NAMES = { M: 'Mechanical', A: 'Administrative', G: 'General', E: 'Electronics' }
export const LINE_ABOUT = { M: 'Math, reading, mechanics, shop', A: 'Reading, math knowledge', G: 'Reading, word problems', E: 'Math, electronics, science' }
export const PARTS = [
  { id: '', name: 'Not decided' },
  { id: 'active', name: 'Active duty' },
  { id: 'guard', name: 'Air National Guard' },
  { id: 'reserve', name: 'Air Force Reserve' },
]
const PART_AT = { active: 0, guard: 1, reserve: 2 }
export const ENTRY = {
  new: 'Open to new recruits',
  college: 'Open to new recruits with certain college courses',
  sw: 'Open to new recruits through the Special Warfare path',
  select: 'Selection process',
  audition: 'Audition',
  retrain: 'Only after serving in another job first',
  gone: 'No longer a separate job',
}
export const RULES = { color: 'normal color vision', depth: 'normal depth perception', license: 'a driver’s license', heights: 'no fear of heights', tight: 'no fear of tight spaces', speak: 'clear speech', age18: 'being 18 before tech school' }

const byCode = new Map(JOBS.map((j) => [j.code, j]))
export const jobOf = (code) => byCode.get(code)
export const isOpen = (job) => job.entry !== 'retrain' && job.entry !== 'gone'
export const OPEN_JOBS = JOBS.filter(isOpen)
export const FIELDS = [...new Set(JOBS.map((j) => j.field))]

export const newJobs = () => ({ scores: {}, real: false, marks: {}, weights: {}, part: '', no: [], lift: null })
/** The saved choices with everything that was left out filled in. */
export const fullJobs = (saved) => ({ ...newJobs(), ...saved, weights: { ...START, ...saved?.weights } })

/** Change some of the choices in the page's data. */
export const changeJobs = (af, make) => {
  const jobs = { ...newJobs(), ...af.jobs }
  return { ...af, jobs: { ...jobs, ...make(jobs) } }
}
/** Mark a job: 2 = top choice, 1 = interested, 0 = no mark. */
export const markJob = (af, code, mark) =>
  changeJobs(af, ({ marks }) => {
    const { [code]: _, ...others } = marks
    return { marks: mark ? { ...others, [code]: mark } : others }
  })

const linesOf = (route) => LINES.filter((k) => route[k])
const wordsOf = (list) => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`)
const routeText = (r) => [wordsOf(linesOf(r).map((k) => `${LINE_NAMES[k]} ${r[k]}`)), r.cyber ? `Cyber Test ${r.cyber}` : '', r.also ?? ''].filter(Boolean).join(', plus ')
export const needsText = (job) => job.routes.map(routeText).join('; or ')

// ---------- What scores open ----------

export const CLOSE = 15 // "one score away": no further than this

function tryRoute(route, scores) {
  const lines = linesOf(route)
  const short = lines.filter((k) => scores[k] != null && scores[k] < route[k])
  const extra = route.also || (route.cyber && !(scores.cyber >= route.cyber) ? `Cyber Test ${route.cyber}` : '')
  if (short.length === 1 && lines.every((k) => scores[k] != null) && route[short[0]] - scores[short[0]] <= CLOSE) return { is: 'near', rank: 2, line: short[0], more: route[short[0]] - scores[short[0]], extra }
  if (short.length) return { is: 'no', rank: 0 }
  if (lines.some((k) => scores[k] == null)) return { is: 'unknown', rank: 1 }
  return extra ? { is: 'test', rank: 3, extra } : { is: 'yes', rank: 4 }
}
/** Where these scores leave a job, by its easiest way in: { is: yes | test | near | unknown | no, line, more, extra }. */
export const standing = (job, scores) => job.routes.map((r) => tryRoute(r, scores)).sort((a, b) => b.rank - a.rank || (a.more ?? 0) - (b.more ?? 0))[0]
const linesMet = (job, scores) => ['yes', 'test'].includes(standing(job, scores).is)

export function standingText(job, s) {
  if (job.entry === 'gone' || job.entry === 'retrain') return ENTRY[job.entry]
  if (s.is === 'yes') return 'Line scores met'
  if (s.is === 'near') return `${s.more} more on ${LINE_NAMES[s.line]}${s.extra ? ', plus another test' : ''}`
  if (s.is === 'test') return s.extra.startsWith('Cyber') ? `Needs a ${s.extra}` : 'Needs another test'
  return s.is === 'no' ? 'Scores not there yet' : 'Scores needed'
}

/** The lowest four line scores that meet every one of these jobs, or null when there are none. */
export function goalFor(jobs) {
  const asked = jobs.filter((j) => j.routes.some((r) => linesOf(r).length))
  if (!asked.length) return null
  const steps = LINES.map((k) => [...new Set([0, ...asked.flatMap((j) => j.routes.map((r) => r[k] ?? 0))])].sort((a, b) => a - b))
  let best = null
  for (const M of steps[0]) for (const A of steps[1]) for (const G of steps[2]) for (const E of steps[3]) {
    const sum = M + A + G + E
    if ((!best || sum < best.sum) && asked.every((j) => linesMet(j, { M, A, G, E }))) best = { sum, M, A, G, E }
  }
  return { M: best.M, A: best.A, G: best.G, E: best.E }
}
export const goalText = (goal) => wordsOf(LINES.filter((k) => goal[k]).map((k) => `${LINE_NAMES[k]} ${goal[k]}`))

/** The next step up on one line that opens the most for its size: { more, jobs }, or null. */
export function nextStep(line, scores) {
  const now = scores[line]
  if (now == null) return null
  const met = new Set(OPEN_JOBS.filter((j) => standing(j, scores).is === 'yes'))
  let best = null
  for (const to of new Set(OPEN_JOBS.flatMap((j) => j.routes.map((r) => r[line] ?? 0)))) {
    if (to <= now || to > now + 20) continue
    const jobs = OPEN_JOBS.filter((j) => !met.has(j) && standing(j, { ...scores, [line]: to }).is === 'yes')
    const worth = jobs.length / (to - now + 3)
    if (jobs.length && (!best || worth > best.worth || (worth === best.worth && to - now < best.more))) best = { more: to - now, jobs, worth }
  }
  return best && { more: best.more, jobs: best.jobs }
}

/** Rules you said are a problem that this job has. */
export function blockedBy(job, { no, lift }) {
  const list = no.filter((r) => job.rules?.includes(r)).map((r) => RULES[r])
  const least = Math.min(...(job.lift ?? []).map((x) => Number(x) || 30))
  return lift && Number.isFinite(least) && least > lift ? [...list, `lifting ${least} pounds`] : list
}

// ---------- What matters to you ----------

const unit = (x) => Math.max(0, Math.min(1, x))
export const bonusAt = (job, part) => ({ Yes: 1, Possible: 0.5 })[job.bonus[PART_AT[part]]] ?? 0
const bonus = (job, part) => (part ? bonusAt(job, part) : (bonusAt(job, 'active') + bonusAt(job, 'guard') + bonusAt(job, 'reserve')) / 3)
export const notInPart = (job, part) => Boolean(part) && job.bonus[PART_AT[part]].startsWith('No (')
export const payMiddle = (job) => (job.pay[0] + job.pay[1]) / 2

/** What can be counted. With `ends`, the slider runs both ways: less than 0 is the first word. `nudge` is -0.5 to 0.5. */
export const FACTORS = [
  { id: 'useful', name: 'Useful in civilian life', value: (j, nudge) => unit((j.useful + nudge - 1) / 4) },
  { id: 'pay', name: 'Civilian pay later', value: (j, nudge) => unit((payMiddle(j) * (1 + nudge * 0.2) - 45) / 90) },
  { id: 'bonus', name: 'A signing bonus', value: (j, nudge, part) => bonus(j, part) },
  { id: 'away', name: 'Time away', ends: ['Home more', 'Away more'], value: (j, nudge) => unit((j.away + nudge - 1) / 4) },
  { id: 'physical', name: 'Physical work', ends: ['Lighter', 'Harder'], value: (j, nudge) => unit((j.physical + nudge - 1) / 4) },
  { id: 'weeks', name: 'Tech school', ends: ['Shorter', 'Longer'], value: (j, nudge) => unit((j.weeks * (1 + nudge * 0.2)) / 52) },
]
/** Where the sliders start: a guess, and the page says so. */
export const START = { useful: 2, pay: 2, bonus: 1, away: 0, physical: 0, weeks: 0 }
const HOW_MUCH = ['Not counted', 'A little', 'Some', 'A lot', 'Most']
export const weightText = (f, w) => (!w ? HOW_MUCH[0] : f.ends ? `${f.ends[w < 0 ? 0 : 1]}: ${HOW_MUCH[Math.abs(w)].toLowerCase()}` : HOW_MUCH[w])
export const counts = (weights) => FACTORS.some((f) => weights[f.id])

/** How well a job does on one thing the way you want it, 0 to 1. */
export function doesOn(f, job, weights, part, nudge = 0) {
  const v = f.value(job, nudge, part)
  return weights[f.id] < 0 ? 1 - v : v
}
/** 0 to 100. */
export function matchOf(job, weights, part, nudge = () => 0) {
  let got = 0
  let all = 0
  for (const f of FACTORS) {
    const w = Math.abs(weights[f.id])
    if (!w) continue
    got += w * doesOn(f, job, weights, part, nudge())
    all += w
  }
  return all ? (100 * got) / all : 0
}

/** Best match first; a tie goes to the one you marked, then by code. */
export const rankJobs = (jobs, { weights, part, marks }) =>
  jobs.map((job) => ({ job, match: matchOf(job, weights, part) })).sort((a, b) => b.match - a.match || (marks[b.job.code] ?? 0) - (marks[a.job.code] ?? 0) || a.job.code.localeCompare(b.job.code))

/** The same row of numbers every time (mulberry32), so a page never says something else when it's opened again. */
function steadyRandom(seed) {
  let s = seed
  return () => {
    s = (s + 0x6d2b79f5) | 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
export const TESTS = 400
/** How often each job stays first and in the top ten when every slider and rating is nudged a little: { first, top }, in %. */
export function howFirm(jobs, { weights, part }) {
  const random = steadyRandom(7)
  const nudge = () => random() - 0.5
  const first = {}
  const top = {}
  for (let i = 0; i < TESTS && jobs.length; i++) {
    const w = Object.fromEntries(FACTORS.map((f) => [f.id, weights[f.id] * (0.5 + random())]))
    const order = jobs.map((j) => [matchOf(j, w, part, nudge), j.code]).sort((a, b) => b[0] - a[0])
    first[order[0][1]] = (first[order[0][1]] ?? 0) + 1
    for (const [, code] of order.slice(0, 10)) top[code] = (top[code] ?? 0) + 1
  }
  const share = (o) => Object.fromEntries(Object.entries(o).map(([k, n]) => [k, Math.round((100 * n) / TESTS)]))
  return { first: share(first), top: share(top) }
}

// ---------- Marks from a file ----------

/** Read a file of marked jobs: { marks } or { error }. */
export function parseJobMarks(raw) {
  let file
  try {
    file = JSON.parse(raw)
  } catch {
    return { error: 'This file could not be read. Choose the file with your marked jobs (.json).' }
  }
  if (!file || file.app !== 'premium-planner' || file.kind !== 'air-force-jobs') return { error: 'This is not a file of marked Air Force jobs.' }
  const marks = Object.fromEntries(Object.entries(file.marks ?? {}).filter(([code, m]) => byCode.has(code) && (m === 1 || m === 2)))
  return Object.keys(marks).length ? { marks } : { error: 'This file has no jobs the planner knows.' }
}
