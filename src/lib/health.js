// Rules for the Health Log (Step 43): one entry per day with sleep, energy, weight,
// exercise and notes. Every field is optional. Also the weekly Workout Routine, which is
// kept in the app but only shown once you switch it on in Settings.
//
// Saved as data.health = { entries: [entry], workout: { enabled, days: [day × 7] } }
// entry: { date, bedtime, wake, energy, weight, runMiles, runSeconds, pushups, situps,
//          plankSeconds, effort, workoutDone, notes, updatedAt }
// - bedtime / wake: "HH:MM" (24-hour). Sleep is the night before the entry's date:
//   bedtime last night, wake time that morning.
// workout day (Mon = 0 … Sun = 6, like routines): { title, run, exercises: ["Squats – 2×15", …] }

import { addDays, isValidDateKey } from './dates'
import { isValidTime } from './time'
import { weekdayIndex } from './routines'

export const WEEKDAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
export const MAX_NOTES = 2000
const MAX_TEXT = 200
const MAX_EXERCISES = 40

// ---------- Numbers ----------

/** A number in a range (rounded to `step` decimals), or null for blank / out of range. */
function num(value, min, max, decimals = 0) {
  if (value === null || value === undefined || value === '') return null
  const n = Number(value)
  if (!Number.isFinite(n) || n < min || n > max) return null
  const f = 10 ** decimals
  return Math.round(n * f) / f
}

const scale = (v) => num(v, 1, 10)

/**
 * Read a run time typed as "18:30", "0:18:30" or "1:05:00" (or plain minutes, "25").
 * Returns seconds, null for blank, or NaN when it can't be read.
 */
export function parseRunTime(text) {
  const t = String(text ?? '').trim()
  if (!t) return null
  if (/^\d+(\.\d+)?$/.test(t)) return Math.round(Number(t) * 60)
  const m = t.match(/^(?:(\d+):)?(\d{1,2}):(\d{2})$/)
  if (!m) return NaN
  const [h, min, s] = [Number(m[1] ?? 0), Number(m[2]), Number(m[3])]
  if (s > 59 || (m[1] !== undefined && min > 59)) return NaN
  return h * 3600 + min * 60 + s
}

/** 1110 → "18:30", 3900 → "1:05:00" */
export function formatRunTime(seconds) {
  if (!seconds) return ''
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = seconds % 60
  const two = (n) => String(n).padStart(2, '0')
  return h ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`
}

// ---------- Entries ----------

function fields(raw) {
  const runSeconds = num(raw.runSeconds, 1, 24 * 3600)
  return {
    bedtime: isValidTime(raw.bedtime) ? raw.bedtime : null,
    wake: isValidTime(raw.wake) ? raw.wake : null,
    energy: scale(raw.energy),
    weight: num(raw.weight, 50, 700, 1),
    runMiles: num(raw.runMiles, 0.01, 200, 2),
    runSeconds,
    pushups: num(raw.pushups, 0, 1000),
    situps: num(raw.situps, 0, 1000),
    plankSeconds: num(raw.plankSeconds, 0, 3 * 3600),
    effort: scale(raw.effort),
    workoutDone: raw.workoutDone === true,
    notes: typeof raw.notes === 'string' ? raw.notes.slice(0, MAX_NOTES) : '',
  }
}

/** True when nothing was logged (so there's nothing worth keeping). */
export function isEmptyEntry(e) {
  return (
    !e.bedtime && !e.wake && e.energy === null && e.weight === null && e.runMiles === null && e.runSeconds === null &&
    e.pushups === null && e.situps === null && e.plankSeconds === null && e.effort === null && !e.workoutDone && !e.notes.trim()
  )
}

export function normalizeEntry(raw) {
  if (!raw || typeof raw !== 'object' || !isValidDateKey(raw.date)) return null
  const entry = { date: raw.date, ...fields(raw), updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : new Date().toISOString() }
  return isEmptyEntry(entry) ? null : entry
}

/** Save a day's log (replacing that day's entry). Saving an empty day removes it. */
export function saveEntry(entries, date, values, now = new Date()) {
  const others = entries.filter((e) => e.date !== date)
  const entry = { date, ...fields(values), updatedAt: now.toISOString() }
  return isEmptyEntry(entry) ? others : [...others, entry].sort((a, b) => (a.date < b.date ? 1 : -1))
}

export const deleteEntry = (entries, date) => entries.filter((e) => e.date !== date)

export const entryFor = (entries, date) => entries.find((e) => e.date === date) ?? null

/** Hours slept (bedtime to wake time, across midnight), e.g. 7.25; null if either is missing. */
export function sleepHours(entry) {
  if (!entry?.bedtime || !entry?.wake) return null
  const mins = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3))
  const diff = (mins(entry.wake) - mins(entry.bedtime) + 1440) % 1440
  return Math.round((diff / 60) * 100) / 100
}

/** "7h 15m" */
export function formatHours(hours) {
  if (hours === null || hours === undefined) return '—'
  const total = Math.round(hours * 60)
  const h = Math.floor(total / 60)
  const m = total % 60
  return m ? `${h}h ${m}m` : `${h}h`
}

/** Seconds per mile, or null. */
export function paceSeconds(entry) {
  if (!entry?.runMiles || !entry?.runSeconds) return null
  return Math.round(entry.runSeconds / entry.runMiles)
}

/** "9:15 /mi" */
export const formatPace = (seconds) => (seconds ? `${formatRunTime(seconds)} /mi` : '')

const average = (list, decimals = 1) => {
  if (!list.length) return null
  const f = 10 ** decimals
  return Math.round((list.reduce((a, b) => a + b, 0) / list.length) * f) / f
}

/**
 * The numbers for the Health page and the Dashboard, for the 7 days ending today:
 * { lastNight, avgSleep, avgEnergy, weight: { value, date, change } | null, runs, miles, workouts, daysLogged }.
 * lastNight is today's sleep (the night before), or yesterday's if today has none yet.
 * weight.change is against the latest weight from 30 or more days earlier (null if none).
 */
export function healthSummary(entries, today) {
  const from = addDays(today, -6)
  const week = entries.filter((e) => e.date >= from && e.date <= today)
  const sleeps = week.map(sleepHours).filter((h) => h !== null)
  const night = sleepHours(entryFor(entries, today)) ?? sleepHours(entryFor(entries, addDays(today, -1)))
  const weighed = entries.filter((e) => e.weight !== null && e.date <= today).sort((a, b) => (a.date < b.date ? 1 : -1))
  let weight = null
  if (weighed.length) {
    const latest = weighed[0]
    const before = weighed.find((e) => e.date <= addDays(latest.date, -30))
    weight = { value: latest.weight, date: latest.date, change: before ? Math.round((latest.weight - before.weight) * 10) / 10 : null }
  }
  const runs = week.filter((e) => e.runMiles)
  return {
    lastNight: night,
    avgSleep: average(sleeps, 2),
    avgEnergy: average(week.map((e) => e.energy).filter((v) => v !== null)),
    weight,
    runs: runs.length,
    miles: Math.round(runs.reduce((n, e) => n + e.runMiles, 0) * 100) / 100,
    workouts: week.filter((e) => e.workoutDone).length,
    daysLogged: week.length,
  }
}

/** One value per day for a chart: [{ key, value | null }] for the `days` days ending today. */
export function dailySeries(entries, today, days, pick) {
  const out = []
  for (let i = days - 1; i >= 0; i--) {
    const key = addDays(today, -i)
    const e = entryFor(entries, key)
    out.push({ key, value: e ? pick(e) : null })
  }
  return out
}

/** Short list of what was logged, e.g. ["7h 15m sleep", "Energy 7", "2 mi run"]. */
export function entryHighlights(e) {
  const out = []
  const sleep = sleepHours(e)
  if (sleep !== null) out.push(`${formatHours(sleep)} sleep`)
  if (e.energy !== null) out.push(`Energy ${e.energy}`)
  if (e.weight !== null) out.push(`${e.weight} lb`)
  if (e.runMiles) out.push(`${e.runMiles} mi run${e.runSeconds ? ` in ${formatRunTime(e.runSeconds)}` : ''}`)
  if (e.pushups !== null) out.push(`${e.pushups} push-ups`)
  if (e.situps !== null) out.push(`${e.situps} sit-ups`)
  if (e.plankSeconds !== null) out.push(`${e.plankSeconds}s plank`)
  if (e.effort !== null) out.push(`Effort ${e.effort}`)
  if (e.workoutDone) out.push('Workout done')
  return out
}

// ---------- Workout Routine ----------

function cleanDay(raw) {
  const r = raw && typeof raw === 'object' ? raw : {}
  const text = (v) => (typeof v === 'string' ? v.trim().slice(0, MAX_TEXT) : '')
  return {
    title: text(r.title),
    run: text(r.run),
    exercises: (Array.isArray(r.exercises) ? r.exercises : []).map(text).filter(Boolean).slice(0, MAX_EXERCISES),
  }
}

export function emptyWorkout() {
  return { enabled: false, days: WEEKDAY_NAMES.map(() => cleanDay(null)) }
}

const hasPlan = (day) => Boolean(day.title || day.run || day.exercises.length)

/** True when at least one day has something planned. */
export const workoutHasPlan = (workout) => workout.days.some(hasPlan)

export function normalizeHealth(raw) {
  const h = raw && typeof raw === 'object' ? raw : {}
  const seen = new Set()
  const entries = []
  for (const x of Array.isArray(h.entries) ? h.entries : []) {
    const clean = normalizeEntry(x)
    if (clean && !seen.has(clean.date)) {
      seen.add(clean.date)
      entries.push(clean)
    }
  }
  entries.sort((a, b) => (a.date < b.date ? 1 : -1))
  const w = h.workout && typeof h.workout === 'object' ? h.workout : {}
  const days = WEEKDAY_NAMES.map((_, i) => cleanDay(Array.isArray(w.days) ? w.days[i] : null))
  return { entries, workout: { enabled: w.enabled === true, days } }
}

/** Change one weekday's plan. */
export function setWorkoutDay(workout, index, day) {
  return { ...workout, days: workout.days.map((d, i) => (i === index ? cleanDay(day) : d)) }
}

/** The plan for a date, or null when the routine is off or that day has nothing planned. */
export function plannedWorkout(workout, date) {
  if (!workout.enabled) return null
  const day = workout.days[weekdayIndex(date)]
  return hasPlan(day) ? day : null
}

/** A rest day: its title says "Rest", or it has no run and no exercises. */
export const isRestDay = (day) => /\brest\b/i.test(day.title) || (!day.run && day.exercises.length === 0)

// ---------- Import (a one-time file from your Workout Routine doc) ----------
//
// { "app": "premium-planner", "kind": "workout", "days": [
//     { "day": "Monday", "title": "Chest, Triceps, Biceps & Arms", "run": "2 miles", "exercises": ["Push Ups – 3×10"] } ] }

/** Read a workout plan import file. Returns { days: [day × 7, null where the file has none] } or { error }. */
export function parseWorkoutFile(text) {
  let raw
  try {
    raw = JSON.parse(text)
  } catch {
    return { error: 'This file could not be read. Choose a workout plan import (.json) file.' }
  }
  if (!raw || raw.app !== 'premium-planner' || raw.kind !== 'workout' || !Array.isArray(raw.days)) {
    return { error: 'This is not a Premium Planner workout plan import file.' }
  }
  const days = WEEKDAY_NAMES.map(() => null)
  for (const d of raw.days) {
    const i = WEEKDAY_NAMES.findIndex((n) => typeof d?.day === 'string' && n.toLowerCase() === d.day.trim().toLowerCase())
    if (i >= 0) days[i] = cleanDay(d)
  }
  if (!days.some((d) => d && hasPlan(d))) return { error: 'This file has no workout days in it.' }
  return { days }
}

/** Apply an imported plan: the days in the file replace those days; the on/off switch stays as it is. */
export function applyWorkoutImport(workout, days) {
  return { ...workout, days: workout.days.map((d, i) => days[i] ?? d) }
}

// ---------- The Health page as trend tiles (Step 72) ----------

/**
 * The four tiles and the Strength card, for the 28 days ending today:
 * { sleep: { avg7, lastNight, goodNights, nightsLogged, series }, energy: { avg7, today, best7, series },
 *   weight: { latest, change, series }, running: { miles7, runs7, pace7, series },
 *   strength: { pushups, situps, plankSeconds } }
 * series: 28 values (oldest first; null for a day with nothing). goodNights: nights of 7 hours or more
 * in the last 7 days. weight.change: latest minus the first weigh-in of the 28 days (null with fewer than 2).
 * pace7: average seconds per mile of the week's timed runs. strength: the best of the 28 days.
 */
export function healthTiles(entries, today) {
  const from28 = addDays(today, -27)
  const from7 = addDays(today, -6)
  const month = entries.filter((e) => e.date >= from28 && e.date <= today)
  const week = month.filter((e) => e.date >= from7)
  const s = healthSummary(entries, today)
  const sleeps7 = week.map(sleepHours).filter((h) => h !== null)
  const energy7 = week.map((e) => e.energy).filter((v) => v !== null)
  const weighed = month.filter((e) => e.weight !== null).sort((a, b) => (a.date < b.date ? -1 : 1))
  const runs = week.filter((e) => e.runMiles)
  const paces = runs.map(paceSeconds).filter(Boolean)
  const best = (key) => {
    const v = month.map((e) => e[key]).filter((x) => x !== null)
    return v.length ? Math.max(...v) : null
  }
  const series = (pick) => dailySeries(entries, today, 28, pick).map((d) => d.value)
  return {
    sleep: { avg7: s.avgSleep, lastNight: s.lastNight, goodNights: sleeps7.filter((h) => h >= 7).length, nightsLogged: sleeps7.length, series: series(sleepHours) },
    energy: { avg7: s.avgEnergy, today: entryFor(entries, today)?.energy ?? null, best7: energy7.length ? Math.max(...energy7) : null, series: series((e) => e.energy) },
    weight: {
      latest: weighed.length ? weighed[weighed.length - 1].weight : null,
      change: weighed.length > 1 ? Math.round((weighed[weighed.length - 1].weight - weighed[0].weight) * 10) / 10 : null,
      series: series((e) => e.weight),
    },
    running: { miles7: s.miles, runs7: s.runs, pace7: paces.length ? Math.round(paces.reduce((a, b) => a + b, 0) / paces.length) : null, series: series((e) => e.runMiles) },
    strength: { pushups: best('pushups'), situps: best('situps'), plankSeconds: best('plankSeconds') },
  }
}

/**
 * This week's Workout Routine, Monday to Sunday: [{ index, date, day, rest, status }].
 * status: 'done' | 'missed' | 'today' | 'coming' | 'rest' | 'none' (nothing planned).
 * Returns null when the routine is off.
 */
export function weekPlan(workout, entries, today) {
  if (!workout.enabled) return null
  const monday = addDays(today, -weekdayIndex(today))
  return workout.days.map((day, index) => {
    const date = addDays(monday, index)
    const planned = hasPlan(day)
    const rest = planned && isRestDay(day)
    const done = Boolean(entryFor(entries, date)?.workoutDone)
    let status
    if (!planned) status = 'none'
    else if (rest) status = 'rest'
    else if (done) status = 'done'
    else if (date === today) status = 'today'
    else status = date < today ? 'missed' : 'coming'
    return { index, date, day, rest, status }
  })
}

/** Planned workouts (not rest days) in the 28 days ending today, and how many were done: { done, planned }. */
export function workoutTally(workout, entries, today) {
  let planned = 0
  let done = 0
  for (let i = 27; i >= 0; i--) {
    const date = addDays(today, -i)
    const day = workout.days[weekdayIndex(date)]
    if (!hasPlan(day) || isRestDay(day)) continue
    planned++
    if (entryFor(entries, date)?.workoutDone) done++
  }
  return { done, planned }
}
