// Rules for routines: a checklist of steps you do together on scheduled days,
// e.g. "Morning routine: make bed, stretch, vitamins". Steps reset each day.
// A missed day simply passes; routines never become overdue.
//
// A routine is stored like:
// { id, name, timeOfDay: 'morning', days: [0,1,2,3,4,5,6] (Mon = 0 … Sun = 6),
//   steps: [{ id, title }], createdAt, checks: { '2026-12-03': ['stepId', ...] } }

import { addDays, fromDateKey, isValidDateKey, todayKey } from './dates'

export const TIMES_OF_DAY = [
  { id: 'morning', label: 'Morning' },
  { id: 'afternoon', label: 'Afternoon' },
  { id: 'evening', label: 'Evening' },
  { id: 'any', label: 'Any time' },
]
export const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
export const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6]
export const MAX_ROUTINE_NAME = 80

function makeId(prefix) {
  if (globalThis.crypto?.randomUUID) return `${prefix}-${crypto.randomUUID()}`
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}

const validTime = (t) => TIMES_OF_DAY.some((x) => x.id === t)

function cleanDays(days) {
  if (!Array.isArray(days)) return [...ALL_DAYS]
  const set = [...new Set(days.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort()
  return set.length ? set : [...ALL_DAYS]
}

function cleanSteps(steps) {
  if (!Array.isArray(steps)) return []
  const seen = new Set()
  const out = []
  for (const s of steps) {
    if (!s || typeof s.title !== 'string' || !s.title.trim()) continue
    const id = typeof s.id === 'string' && s.id && !seen.has(s.id) ? s.id : makeId('step')
    seen.add(id)
    out.push({ id, title: s.title.trim().slice(0, 200) })
  }
  return out
}

export function createRoutine(fields, now = new Date()) {
  return {
    id: makeId('routine'),
    name: fields.name.trim().slice(0, MAX_ROUTINE_NAME),
    timeOfDay: validTime(fields.timeOfDay) ? fields.timeOfDay : 'any',
    days: cleanDays(fields.days),
    steps: cleanSteps(fields.steps),
    createdAt: now.toISOString(),
    checks: {},
  }
}

/** Save edits: name, time of day, days and steps. Ticks for today stay as they are. */
export function editRoutine(routine, fields, today = todayKey()) {
  const steps = cleanSteps(fields.steps)
  const was = routine.stepsBefore ?? []
  const ids = (list) => list.map((s) => s.id).sort().join()
  // Step 206: past days keep the steps they had. Changed twice in one day: the first change already kept them.
  const changed = ids(steps) !== ids(routine.steps) && was.at(-1)?.before !== today && todayKey(new Date(routine.createdAt)) < today
  return {
    ...routine,
    name: fields.name.trim().slice(0, MAX_ROUTINE_NAME),
    timeOfDay: validTime(fields.timeOfDay) ? fields.timeOfDay : routine.timeOfDay,
    days: cleanDays(fields.days),
    steps,
    ...(changed ? { stepsBefore: [...was, { before: today, steps: routine.steps }].slice(-30) } : {}),
  }
}

/** The steps a routine had on a day. */
export const stepsOn = (routine, key) => routine.stepsBefore?.find((w) => key < w.before)?.steps ?? routine.steps

/** Check one routine read from storage or a backup. Returns a clean routine or null. */
export function normalizeRoutine(raw) {
  if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string' || !raw.id) return null
  if (typeof raw.name !== 'string' || !raw.name.trim()) return null
  const checks = {}
  if (raw.checks && typeof raw.checks === 'object') {
    for (const [k, v] of Object.entries(raw.checks)) {
      if (isValidDateKey(k) && Array.isArray(v)) {
        const ids = [...new Set(v.filter((x) => typeof x === 'string'))]
        if (ids.length) checks[k] = ids
      }
    }
  }
  const stepsBefore = (Array.isArray(raw.stepsBefore) ? raw.stepsBefore : [])
    .filter((w) => w && isValidDateKey(w.before) && Array.isArray(w.steps))
    .map((w) => ({ before: w.before, steps: cleanSteps(w.steps) }))
  return {
    id: raw.id,
    name: raw.name.trim().slice(0, MAX_ROUTINE_NAME),
    timeOfDay: validTime(raw.timeOfDay) ? raw.timeOfDay : 'any',
    days: cleanDays(raw.days),
    steps: cleanSteps(raw.steps),
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : new Date().toISOString(),
    checks,
    ...(stepsBefore.length ? { stepsBefore } : {}),
  }
}

/** Monday = 0 … Sunday = 6 */
export function weekdayIndex(key) {
  return (fromDateKey(key).getDay() + 6) % 7
}

export function isScheduled(routine, key) {
  return routine.days.includes(weekdayIndex(key))
}

/** "Every day", "Weekdays", "Weekends", or "Mon, Wed, Fri" */
export function describeDays(days) {
  const d = [...days].sort()
  if (d.length === 7) return 'Every day'
  if (d.join() === '0,1,2,3,4') return 'Weekdays'
  if (d.join() === '5,6') return 'Weekends'
  return d.map((i) => WEEKDAYS[i]).join(', ')
}

/** Tick or untick one step on one day. */
export function toggleRoutineStep(routine, key, stepId) {
  if (!stepsOn(routine, key).some((s) => s.id === stepId)) return routine
  const current = routine.checks[key] ?? []
  const next = current.includes(stepId) ? current.filter((x) => x !== stepId) : [...current, stepId]
  const checks = { ...routine.checks }
  if (next.length) checks[key] = next
  else delete checks[key]
  return { ...routine, checks }
}

/** Steps done on a day, of the steps the routine had then. */
export function dayProgress(routine, key) {
  const ticked = new Set(routine.checks[key] ?? [])
  const steps = stepsOn(routine, key)
  const done = steps.filter((s) => ticked.has(s.id)).length
  return { done, total: steps.length, complete: steps.length > 0 && done === steps.length }
}

/**
 * History: of the last `n` scheduled days (since the routine was created), how many
 * were fully done? Today only counts once it's complete.
 */
export function routineHistory(routine, today, n = 7) {
  const created = todayKey(new Date(routine.createdAt))
  let done = 0
  let total = 0
  let key = today
  let guard = 0
  while (total < n && key >= created && guard++ < 400) {
    if (isScheduled(routine, key)) {
      const complete = dayProgress(routine, key).complete
      if (key !== today || complete) {
        total++
        if (complete) done++
      }
    }
    key = addDays(key, -1)
  }
  return { done, total }
}

/** The next scheduled day after today (for routines not scheduled today). */
export function nextScheduledDay(routine, today) {
  for (let i = 1; i <= 7; i++) {
    const key = addDays(today, i)
    if (isScheduled(routine, key)) return key
  }
  return null
}

/** Today's routines grouped by time of day (only groups that have some). */
export function routinesForDay(routines, key) {
  const scheduled = routines.filter((r) => isScheduled(r, key))
  return TIMES_OF_DAY.map((t) => ({ ...t, routines: scheduled.filter((r) => r.timeOfDay === t.id) })).filter(
    (g) => g.routines.length,
  )
}

// ---------- The week sheet (Step 73) ----------

/**
 * A routine across one week (Monday first): [{ key, scheduled, future, done, total, complete }],
 * plus fullDays (scheduled days up to today with every step ticked) and scheduledSoFar
 * (both only from the day the routine was made).
 */
export function routineWeek(routine, monday, today) {
  const days = Array.from({ length: 7 }, (_, i) => {
    const key = addDays(monday, i)
    return { key, scheduled: isScheduled(routine, key), future: key > today, ...dayProgress(routine, key) }
  })
  const created = todayKey(new Date(routine.createdAt))
  const past = days.filter((d) => d.scheduled && !d.future && d.key >= created)
  return { days, fullDays: past.filter((d) => d.complete).length, scheduledSoFar: past.length }
}
