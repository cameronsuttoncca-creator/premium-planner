// Rules for habits: things you track against a target, e.g. "Run 3 times per week".
//
// A habit is stored like:
// { id, name, target: 3, unit: 'times', period: 'week', category: 'health' | null,
//   archived: false, createdAt, log: { '2026-12-03': 1, '2026-12-05': 2 } }
// The log holds how much was done on each day; periods add the days up.

import { addDays, daysBetween, isValidDateKey, todayKey } from './dates'
import { addMonthsToKey, startOfMonth, startOfWeek } from './planner'

export const HABIT_PERIODS = [
  { id: 'day', label: 'per day', noun: 'day' },
  { id: 'week', label: 'per week', noun: 'week' },
  { id: 'month', label: 'per month', noun: 'month' },
]
export const MAX_TARGET = 10000

// Habits that tick themselves (Step 126): what a habit can follow. See lib/habitLinks.js.
export const HABIT_LINK_IDS = ['workout', 'reading', 'health']
const validLink = (v) => HABIT_LINK_IDS.includes(v)
export const MAX_HABIT_NAME = 80
export const MAX_UNIT = 20

function makeId() {
  if (globalThis.crypto?.randomUUID) return `habit-${crypto.randomUUID()}`
  return `habit-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}

const validPeriod = (p) => HABIT_PERIODS.some((x) => x.id === p)
const cleanTarget = (n) => {
  const v = Number(n)
  return Number.isInteger(v) && v >= 1 && v <= MAX_TARGET ? v : null
}

export function createHabit(fields, now = new Date()) {
  return {
    id: makeId(),
    name: fields.name.trim().slice(0, MAX_HABIT_NAME),
    target: cleanTarget(fields.target) ?? 1,
    unit: (fields.unit ?? '').trim().slice(0, MAX_UNIT),
    period: validPeriod(fields.period) ? fields.period : 'week',
    category: typeof fields.category === 'string' && fields.category ? fields.category : null,
    link: validLink(fields.link) ? fields.link : null,
    archived: false,
    createdAt: now.toISOString(),
    log: {},
  }
}

/**
 * Step 188: changing a habit's target leaves the past as it was. `was` holds the earlier targets,
 * oldest first: [{ before: 'YYYY-MM-DD', target }] counted for the days before that one. The new
 * target counts from the day, week or month you change it in. Counting by another period
 * (a day instead of a week) starts afresh, because the old numbers no longer mean the same.
 */
export function pastTargets(habit, fields, today) {
  const target = cleanTarget(fields.target) ?? habit.target
  if (validPeriod(fields.period) && fields.period !== habit.period) return []
  const was = habit.was ?? []
  if (target === habit.target) return was
  const before = periodRange(habit.period, today).start
  // Changed twice in one period: the target from before the first change still counts for the past.
  return was.at(-1)?.before === before ? was : [...was, { before, target: habit.target }].slice(-50)
}

/** The target that counted on a day. */
export const targetOn = (habit, key) => habit.was?.find((w) => key < w.before)?.target ?? habit.target

/**
 * Habits that used to tick themselves from the Learning section, which was removed. What that link
 * counted was never saved in the habit: it was worked out each time from the study records. So,
 * once, those amounts are written into the habit's own log (on top of what was ticked by hand) and
 * the link is taken off: the habit keeps its history and streaks and carries on as an ordinary one.
 * Runs on habits as read from storage or a backup, before they are checked; a habit without the
 * old link is returned as it is, so running it again changes nothing.
 *
 * The amounts follow the habit's unit, as the link did: "minutes" or "hours" count study time
 * (sessions, and time spent on finished exams); anything else counts 1 for each day with a session,
 * a finished exam or a flashcard review.
 */
export function migrateStudyHabits(rawHabits, rawLearning) {
  if (!Array.isArray(rawHabits) || !rawHabits.some((h) => h && typeof h === 'object' && h.link === 'study')) return rawHabits
  const l = rawLearning && typeof rawLearning === 'object' ? rawLearning : {}
  const list = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : [])
  const round = (n) => Math.round(n * 100) / 100
  const amounts = (unit) => {
    const u = String(unit ?? '').trim().toLowerCase()
    const per = /^(min|mins|minute|minutes)$/.test(u) ? 1 : /^(h|hr|hrs|hour|hours)$/.test(u) ? 1 / 60 : null
    const out = {}
    const add = (day, n) => {
      if (isValidDateKey(day) && Number.isFinite(n) && n > 0) out[day] = round((out[day] ?? 0) + n)
    }
    const once = (day) => {
      if (isValidDateKey(day)) out[day] = 1
    }
    if (per) {
      for (const s of list(l.sessions)) add(s.date, (Number(s.minutes) || 0) * per)
      for (const r of list(l.results)) add(r.date, ((Number(r.seconds) || 0) / 60) * per)
    } else {
      for (const s of list(l.sessions)) once(s.date)
      for (const r of list(l.results)) once(r.date)
      for (const c of list(l.cards)) for (const h of list(c.history)) once(h.date)
    }
    return out
  }
  return rawHabits.map((h) => {
    if (!h || typeof h !== 'object' || h.link !== 'study') return h
    const log = { ...(h.log && typeof h.log === 'object' ? h.log : {}) }
    for (const [day, n] of Object.entries(amounts(h.unit))) {
      const mine = Number(log[day])
      log[day] = round((Number.isFinite(mine) && mine > 0 ? mine : 0) + n)
    }
    return { ...h, link: null, log }
  })
}

/** Check one habit read from storage or a backup. Returns a clean habit or null. */
export function normalizeHabit(raw) {
  if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string' || !raw.id) return null
  if (typeof raw.name !== 'string' || !raw.name.trim()) return null
  const log = {}
  if (raw.log && typeof raw.log === 'object') {
    for (const [k, v] of Object.entries(raw.log)) {
      const n = Number(v)
      if (isValidDateKey(k) && Number.isFinite(n) && n > 0) log[k] = Math.min(n, MAX_TARGET * 10)
    }
  }
  const was = (Array.isArray(raw.was) ? raw.was : [])
    .filter((w) => w && isValidDateKey(w.before) && cleanTarget(w.target))
    .map((w) => ({ before: w.before, target: cleanTarget(w.target) }))
    .sort((a, b) => (a.before < b.before ? -1 : 1))
  return {
    id: raw.id,
    name: raw.name.trim().slice(0, MAX_HABIT_NAME),
    target: cleanTarget(raw.target) ?? 1,
    unit: typeof raw.unit === 'string' ? raw.unit.trim().slice(0, MAX_UNIT) : '',
    period: validPeriod(raw.period) ? raw.period : 'week',
    category: typeof raw.category === 'string' && raw.category ? raw.category : null,
    link: validLink(raw.link) ? raw.link : null,
    archived: raw.archived === true,
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : new Date().toISOString(),
    log,
    ...(was.length ? { was } : {}),
  }
}

/** "3 times per week", "8 glasses per day", "1 time per month" */
export function describeTarget(habit) {
  const unit = habit.unit || (habit.target === 1 ? 'time' : 'times')
  return `${habit.target} ${unit} ${HABIT_PERIODS.find((p) => p.id === habit.period).label}`
}

/** First and last day of the period that contains `key`. */
export function periodRange(period, key) {
  if (period === 'day') return { start: key, end: key }
  if (period === 'week') {
    const start = startOfWeek(key)
    return { start, end: addDays(start, 6) }
  }
  const start = startOfMonth(key)
  return { start, end: addDays(addMonthsToKey(start, 1), -1) }
}

/** The period just before the one that contains `key`. */
function previousPeriod(period, key) {
  const { start } = periodRange(period, key)
  return periodRange(period, addDays(start, -1))
}

/**
 * Amount logged between two days (inclusive). A streak asks this for every period back to its start, so
 * short ranges look up their own days instead of going through the whole log (Step 221).
 */
export function totalBetween(habit, start, end) {
  if (start === end) return habit.log[start] ?? 0
  let sum = 0
  if (daysBetween(start, end) <= 31) for (let day = start; day <= end; day = addDays(day, 1)) sum += habit.log[day] ?? 0
  else for (const [k, v] of Object.entries(habit.log)) if (k >= start && k <= end) sum += v
  return Math.round(sum * 1e6) / 1e6 // 0.1 + 0.2 is 0.3, whichever was logged first
}

/** This period's progress: { done, target, met, pct, start, end }. */
export function habitProgress(habit, today) {
  const { start, end } = periodRange(habit.period, today)
  const done = totalBetween(habit, start, end)
  return { done, target: habit.target, met: done >= habit.target, pct: Math.min(100, Math.round((done / habit.target) * 100)), start, end }
}

/**
 * The last `n` finished periods before this one, oldest first:
 * [{ start, end, done, state: 'hit' | 'missed' | 'before' }] — 'before' = before the habit existed.
 */
export function habitHistory(habit, today, n = 8) {
  const created = todayKey(new Date(habit.createdAt))
  const out = []
  let range = previousPeriod(habit.period, today)
  for (let i = 0; i < n; i++) {
    const done = totalBetween(habit, range.start, range.end)
    const state = range.end < created && done === 0 ? 'before' : done >= targetOn(habit, range.start) ? 'hit' : 'missed'
    out.unshift({ ...range, done, state })
    range = previousPeriod(habit.period, range.start)
  }
  return out
}

/**
 * Streak: periods in a row where the target was hit. The current period adds to it
 * once hit, but doesn't break it until it's over.
 */
export function habitStreak(habit, today) {
  let n = habitProgress(habit, today).met ? 1 : 0
  let range = previousPeriod(habit.period, today)
  let guard = 0
  while (totalBetween(habit, range.start, range.end) >= targetOn(habit, range.start) && guard++ < 5000) {
    n++
    range = previousPeriod(habit.period, range.start)
  }
  return n
}

/** "4 weeks", "1 day" */
export function describeStreak(habit, n) {
  const noun = HABIT_PERIODS.find((p) => p.id === habit.period).noun
  return `${n} ${noun}${n === 1 ? '' : 's'}`
}

/** Add (or with a negative number, remove) an amount on one day. Never goes below 0; future days are ignored. */
export function logHabit(habit, dateKey, amount, today) {
  if (!isValidDateKey(dateKey) || dateKey > today || !Number.isFinite(amount)) return habit
  const next = Math.max(0, Math.round(((habit.log[dateKey] ?? 0) + amount) * 100) / 100)
  const log = { ...habit.log }
  if (next === 0) delete log[dateKey]
  else log[dateKey] = Math.min(next, MAX_TARGET * 10)
  return { ...habit, log }
}

/** Is a day-period habit's target hit on a given day? (Used for the week dots.) */
export function dayMet(habit, key) {
  return (habit.log[key] ?? 0) >= targetOn(habit, key)
}

/** Is this habit ticked for today? A daily habit: today's target reached. A weekly or monthly one: something logged today. */
export const tickedToday = (habit, today) => habitSquare(habit, today, today).state === 'met'

/** A habit you tick once a day; every other habit counts up (+1). */
export const isOneTick = (habit) => habit.period === 'day' && habit.target === 1

/**
 * What pressing a habit's round button adds for today: 1, or -1 once it's ticked. 0 when it ticked
 * itself (see lib/habitLinks.js), so there is nothing added by hand to take back.
 */
export function tickAmount(habit, today) {
  if (!tickedToday(habit, today)) return 1
  return ((habit.manualLog ?? habit.log)[today] ?? 0) > 0 ? -1 : 0
}

/** Active habits on track this period, e.g. { onTrack: 3, total: 5 }. */
export function habitsSummary(habits, today) {
  const active = habits.filter((h) => !h.archived)
  return { onTrack: active.filter((h) => habitProgress(h, today).met).length, total: active.length }
}

/** Move a habit up (-1) or down (+1), past the next habit in the same list (active or archived). */
export function moveHabit(habits, id, direction) {
  const i = habits.findIndex((h) => h.id === id)
  if (i < 0) return habits
  let j = i + direction
  while (j >= 0 && j < habits.length && habits[j].archived !== habits[i].archived) j += direction
  if (j < 0 || j >= habits.length) return habits
  const next = [...habits]
  ;[next[i], next[j]] = [next[j], next[i]]
  return next
}

// ---------- The week sheet (Step 73) ----------

/**
 * One habit's day square on the week sheet: { key, amount, future, state } where state is
 * 'met' (a daily habit hit its target, or anything logged for a weekly/monthly one),
 * 'part' (a daily habit, partly done) or 'empty'.
 */
export function habitSquare(habit, key, today) {
  const amount = habit.log[key] ?? 0
  const future = key > today
  let state = 'empty'
  if (amount > 0) state = habit.period === 'day' ? (amount >= targetOn(habit, key) ? 'met' : 'part') : 'met'
  return { key, amount, future, state }
}

/**
 * The sheet's "So far" for the week starting `monday`:
 * this week → this period's progress (today / this week / this month);
 * an earlier week → days hit (daily), that week's total (weekly) or the amount logged (monthly).
 * { done, target, met, label }
 */
export function weekSoFar(habit, monday, today) {
  const sunday = addDays(monday, 6)
  if (today >= monday && today <= sunday) {
    const p = habitProgress(habit, today)
    return { done: p.done, target: p.target, met: p.met, label: habit.period === 'day' ? 'today' : habit.period === 'week' ? 'this week' : 'this month' }
  }
  if (habit.period === 'day') {
    let hit = 0
    for (let i = 0; i < 7; i++) if (dayMet(habit, addDays(monday, i))) hit++
    return { done: hit, target: 7, met: hit === 7, label: 'days hit' }
  }
  const done = totalBetween(habit, monday, sunday)
  const target = targetOn(habit, monday)
  if (habit.period === 'week') return { done, target, met: done >= target, label: 'that week' }
  return { done, target: null, met: false, label: 'logged that week' }
}
