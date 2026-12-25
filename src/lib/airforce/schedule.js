// The Air Force page's calendar (Step 225): works out the date of everything still to do.
//
// Nothing here is saved. Each time, the plan is laid out again from today: what's done stays on the day it
// was done, and the rest goes, in learning order, into the days that have time for it. So a missed day,
// a vacation or an evening of overtime needs no repair, a day is never overfilled, and nothing doubles up.

import { addDays, daysBetween, fromDateKey } from '../dates'
import { kindMinutes } from '../airforce'
import { PLAN, leftOf, studyItems, tickedMinutes } from './plan'
import { FIRST, LAST_WEEK, afterSession, buildSession, currentReps, kindFor, onDay, progress, tooMuch } from './workouts'

const weekday = (date) => fromDateKey(date).getDay()
export const breakOn = (af, date) => af.breaks.find((b) => b.start <= date && date <= b.end) ?? null

/** Time kept free for flashcards and catching up. */
const spare = (limit) => (limit >= 120 ? 30 : limit > 30 ? 15 : 0)

/** What a day has room for: its study limit, how much of it gets planned, and whether it's a workout day. */
export function dayInfo(af, date) {
  const wd = weekday(date)
  const own = af.days[date] ?? {}
  const away = breakOn(af, date)
  let limit = away ? away.minutes : af.minutes[wd]
  let workout = away ? away.workout : af.workoutDays.includes(String(wd))
  if (own.kind) {
    limit = own.minutes ?? kindMinutes(af, own.kind, wd)
    if (own.kind === 'out') workout = false
  } else if (own.minutes != null) limit = own.minutes
  if (typeof own.workout === 'boolean') workout = own.workout
  return { date, limit, plan: limit - spare(limit), workout, kind: own.kind ?? null, away, usual: af.workoutDays.includes(String(wd)) }
}

const HORIZON = 900
/** How far down the list to look for something that fits the time left in a day. */
const LOOK = 10

/** Long lessons and question sets can be started on a short day and finished later; an exam can't. */
const canSplit = (x) => ['lesson', 'questions', 'check'].includes(x.kind)

/**
 * Give every open assignment a date, from `from` on. Returns Map(id → date it gets finished).
 * A day too short for any of them starts the next one instead: those go into `parts` as { id, date, minutes }.
 */
export function placeStudy(af, items, from, days = HORIZON, parts = []) {
  const settled = (id) => af.items[id]?.done || af.items[id]?.skip
  const known = new Set(items.map((x) => x.id))
  const placed = new Map()
  let open = items.filter((x) => !settled(x.id))
  const biggest = Math.max(...Object.values(af.minutes))
  const need = new Map(open.map((x) => [x.id, leftOf(af, x)]))
  // When something was finished: a done day, a planned day, or long ago (skipped, or not in this plan).
  const when = (id) => af.items[id]?.done ?? placed.get(id) ?? (af.items[id]?.skip || !known.has(id) ? '0000' : null)
  const ready = (x, date) => x.after.every((id) => (when(id) ?? '9999') <= date)
  const waiting = (x, date) => {
    const at = x.wait && when(x.wait.id)
    return Boolean(at && at !== '0000' && addDays(at, x.wait.days) > date)
  }
  for (let i = 0, date = from; i < days && open.length; i += 1, date = addDays(date, 1)) {
    const day = dayInfo(af, date)
    if (day.limit <= 0) continue
    const finished = items.filter((x) => af.items[x.id]?.done === date)
    let busy = finished.length > 0
    let used = finished.reduce((n, x) => n + x.minutes, 0) + open.reduce((n, x) => n + tickedMinutes(af, x, date), 0)
    const fits = (x) => used + need.get(x.id) <= day.plan || (!busy && (used + need.get(x.id) <= day.limit || (!canSplit(x) && need.get(x.id) > biggest && day.limit >= biggest)))
    const put = (x) => {
      placed.set(x.id, date)
      used += need.get(x.id)
      busy = true
      open = open.filter((y) => y !== x)
    }
    // What you moved to a day of your own comes first.
    for (const x of open.filter((y) => af.items[y.id]?.on && af.items[y.id].on <= date)) if (ready(x, date) && !waiting(x, date) && fits(x)) put(x)
    for (let again = true; again; ) {
      again = false
      let looked = 0
      for (const x of open) {
        if (looked >= LOOK || used >= day.plan) break
        if (af.items[x.id]?.on > date || waiting(x, date)) continue
        if (ready(x, date) && fits(x)) {
          put(x)
          again = true
          break
        }
        looked += 1
      }
    }
    const room = day.limit - used
    if (busy || room < 10) continue
    const next = open.slice(0, LOOK).find((x) => canSplit(x) && !(af.items[x.id]?.on > date) && ready(x, date) && !waiting(x, date))
    if (!next) continue
    parts.push({ id: next.id, date, minutes: room })
    need.set(next.id, Math.max(5, need.get(next.id) - room))
  }
  return placed
}

/** Give the coming workouts their dates. Returns [{ date, kind, week }]. */
function placeWorkouts(af, from, until) {
  const done = af.workouts
  const planned = new Map()
  const has = (d) => Boolean(done[d] || planned.has(d))
  let state = progress(af)
  const out = []
  for (let i = 0, date = from; i < 420 && date <= until; i += 1, date = addDays(date, 1)) {
    if (done[date] || !dayInfo(af, date).workout || tooMuch(date, has)) continue
    state = onDay(state, date, af)
    const s = { date, kind: kindFor(state, date), week: state.n }
    out.push(s)
    planned.set(date, s)
    state = afterSession(state, date, s)
  }
  return out
}

/** The day the program reaches its last week and finishes it. */
const programEnd = (sessions) => sessions.filter((s) => s.week === LAST_WEEK)[2]?.date ?? null

/**
 * The whole calendar. Entries: { id, type: 'study' | 'workout', date, done, late, moved, minutes, item | session }.
 *   part: true = only the start of an assignment (id "c06-05_06~2027-02-02"); it's finished on another day
 *   days: Map(date → entries), study ones first; finish: when the study plan ends (null = no time set aside);
 *   end: when the workout program ends; stop: the last day anything is planned for
 */
export function schedule(af, today) {
  const items = studyItems(af)
  const start = af.start ?? today
  const from = start > today ? start : today
  const parts = []
  const placed = placeStudy(af, items, from, HORIZON, parts)
  // What yesterday's time was meant for and wasn't done.
  const yesterday = addDays(today, -1)
  const late = start < today ? placeStudy(af, items, yesterday, 1) : new Map()
  const entries = []
  for (const item of items) {
    const r = af.items[item.id]
    const date = r?.done ?? placed.get(item.id)
    if (r?.skip && !r.done) continue
    const flags = { late: !r?.done && late.has(item.id) && !(r?.on > yesterday), moved: !r?.done && Boolean(r?.moves) }
    const starts = r?.done ? [] : parts.filter((p) => p.id === item.id)
    const part = (d, done, minutes) => entries.push({ id: `${item.id}~${d}`, type: 'study', date: d, item, done, part: true, minutes, late: false, moved: false, ...(done ? {} : flags) })
    // Steps ticked on another day than the one it's finished on.
    const ticked = [...new Set(Object.values(r?.steps ?? {}))].filter((d) => d !== date && d <= today && !starts.some((p) => p.date === d))
    for (const d of ticked) part(d, true, Math.max(5, tickedMinutes(af, item, d)))
    for (const p of starts) part(p.date, false, p.minutes)
    const before = r?.done ? ticked.reduce((n, d) => n + tickedMinutes(af, item, d), 0) : item.minutes - leftOf(af, item) + starts.reduce((n, p) => n + p.minutes, 0)
    if (date) entries.push({ id: item.id, type: 'study', date, item, done: Boolean(r?.done), minutes: Math.max(5, item.minutes - before), ...flags })
  }
  const dates = [...placed.values()]
  const finish = dates.length ? dates.reduce((a, b) => (a > b ? a : b)) : null
  const reps = currentReps(af)
  // Workouts go on until the program is finished, and then to keep fit until you leave.
  const until = [addDays(from, 400), addDays(from, 7 * 24)].at(af.ship ? 0 : 1)
  let sessions = placeWorkouts(af, from, af.ship && af.ship < until ? af.ship : until)
  const end = programEnd(sessions)
  const stop = [finish ?? from, end ?? until, af.ship ?? ''].reduce((a, b) => (a > b ? a : b))
  sessions = sessions.filter((s) => s.date <= stop)
  for (const [date, w] of Object.entries(af.workouts)) entries.push({ id: `w:${date}`, type: 'workout', date, done: true, log: w, session: buildSession(w, reps) })
  for (const s of sessions) entries.push({ id: `w:${s.date}`, type: 'workout', date: s.date, done: false, session: buildSession(s, reps) })
  const days = new Map()
  entries.sort((a, b) => (a.type === b.type ? 0 : a.type === 'study' ? -1 : 1))
  for (const e of entries) days.set(e.date, [...(days.get(e.date) ?? []), e])
  return { today, items, entries, days, finish, end, stop, unplaced: items.filter((x) => !af.items[x.id]?.done && !af.items[x.id]?.skip && !placed.has(x.id)).length }
}

/** How the study plan is going against doing every day's work from the start: minutes ahead (+) or behind (−). */
export function studyPace(af, items, today) {
  if (!af.start || af.start >= today) return { minutes: 0, finish: null }
  const clean = { ...af, items: Object.fromEntries(Object.entries(af.items).filter(([, r]) => r.skip).map(([id]) => [id, { skip: true }])) }
  const ideal = placeStudy(clean, PLAN, af.start)
  let due = 0
  for (const x of PLAN) if (ideal.has(x.id) && ideal.get(x.id) < today) due += x.minutes
  const done = PLAN.reduce((n, x) => n + (af.items[x.id]?.done ? x.minutes : x.minutes - leftOf(af, x)), 0)
  return { minutes: done - due, finish: [...ideal.values()].reduce((a, b) => (a > b ? a : b), '') || null }
}

/** The day to be ready by: a week before the test (the book's last exam needs that week), or your own date. */
export const readyBy = (af) => af.target ?? (af.test ? addDays(af.test, -1) : null)

/** When the plan ends after the day you need it: by how much, and what would fix it. Null when it fits. */
export function tooLate(af, plan) {
  const by = readyBy(af)
  if (!by || !plan.finish || plan.finish <= by) return null
  const items = plan.items
  const ends = (next) => [...placeStudy(next, items, af.start > plan.today ? af.start : plan.today).values()].reduce((a, b) => (a > b ? a : b), '')
  const more = (n) => ({ ...af, minutes: Object.fromEntries(Object.entries(af.minutes).map(([d, m]) => [d, m ? m + n : 0])) })
  const options = []
  for (const n of [15, 30]) options.push({ id: `more${n}`, text: `Study ${n} minutes more on every study day`, finish: ends(more(n)), change: (x) => ({ ...x, minutes: Object.fromEntries(Object.entries(x.minutes).map(([d, m]) => [d, m ? m + n : 0])) }) })
  const ao = items.filter((x) => x.phase === 'ao' && !af.items[x.id]?.done && !af.items[x.id]?.skip)
  if (ao.length) {
    const skip = (x) => ({ ...x, items: { ...x.items, ...Object.fromEntries(ao.map((i) => [i.id, { ...x.items[i.id], skip: true }])) } })
    options.push({ id: 'ao', text: 'Leave out Assembling Objects (no Air Force job uses it)', finish: ends(skip(af)), change: skip })
  }
  if (af.target) options.push({ id: 'date', text: 'Move your ready-by date to the plan’s end', finish: plan.finish, change: (x) => ({ ...x, target: plan.finish }) })
  return { by, days: daysBetween(by, plan.finish), options }
}

// ---------- Changes ----------

const setItem = (af, id, r) => {
  const items = { ...af.items }
  if (Object.keys(r).length) items[id] = r
  else delete items[id]
  return { ...af, items }
}
const without = (o, ...keys) => Object.fromEntries(Object.entries(o ?? {}).filter(([k]) => !keys.includes(k)))

/** Done, with what was entered: { right, total, minutes, parts }. */
export const finishItem = (af, id, date, details = {}) => setItem(af, id, { ...without(af.items[id], 'skip', 'on', 'right', 'total', 'parts', 'minutes'), ...Object.fromEntries(Object.entries(details).filter(([, v]) => v != null)), done: date })
/** Tick a step of an assignment, or take the tick off (no date). */
export function tickStep(af, id, key, date = null) {
  const steps = { ...without(af.items[id]?.steps, key), ...(date ? { [key]: date } : {}) }
  return setItem(af, id, { ...without(af.items[id], 'steps'), ...(Object.keys(steps).length ? { steps } : {}) })
}
/** Done with the start of an assignment: ticks the next steps, about as many as the time was for, and always leaves one. */
export function finishPart(af, item, minutes, date) {
  let next = af
  for (const s of item.steps.filter((x) => !af.items[item.id]?.steps?.[x.key]).slice(0, -1)) {
    const more = tickStep(next, item.id, s.key, date)
    if (next !== af && tickedMinutes(more, item) - tickedMinutes(af, item) > minutes) break
    next = more
  }
  return next
}
/** Take back what was ticked on a day. */
export const undoPart = (af, id, date) => Object.entries(af.items[id]?.steps ?? {}).filter(([, d]) => d === date).reduce((x, [key]) => tickStep(x, id, key), af)
/** Keep a video with an assignment, or remove it. */
export const saveVideo = (af, id, url) => setItem(af, id, { ...without(af.items[id], 'video'), ...(url ? { video: url } : {}) })
/** Not done after all: back into the plan. */
export const undoItem = (af, id) => setItem(af, id, without(af.items[id], 'done', 'right', 'total', 'minutes', 'parts'))
export const skipItem = (af, id) => setItem(af, id, { ...without(af.items[id], 'on'), skip: true })
export const unskipItem = (af, id) => setItem(af, id, without(af.items[id], 'skip'))
/** To a day of your own, or the first day after it with room. */
export const moveItem = (af, id, date) => setItem(af, id, { ...af.items[id], on: date, moves: (af.items[id]?.moves ?? 0) + 1 })
/** Everything still open on a day, moved on by a number of days. */
export const moveDay = (af, plan, date, days) => (plan.days.get(date) ?? []).filter((e) => e.type === 'study' && !e.done).reduce((x, e) => moveItem(x, e.item.id, addDays(date, days)), af)

/** Change a day; `null` for a value clears it. */
export function setDay(af, date, change) {
  const next = Object.fromEntries(Object.entries({ ...af.days[date], ...change }).filter(([, v]) => v !== null))
  const days = without(af.days, date)
  return { ...af, days: Object.keys(next).length ? { ...days, [date]: next } : days }
}
export function finishWorkout(af, date, w, check) {
  return { ...af, workouts: { ...af.workouts, [date]: w }, checks: check ? { ...af.checks, [date]: check } : af.checks }
}
export const undoWorkout = (af, date) => ({ ...af, workouts: without(af.workouts, date), checks: af.workouts[date]?.kind === 'check' ? without(af.checks, date) : af.checks })
/** Leave a day's workout out. The program carries on with the next one, so missed workouts never pile up. */
export const skipWorkout = (af, date) => setDay(af, date, { workout: false })
/** Put a day's workout on another day. */
export const moveWorkout = (af, from, to) => setDay(from === to ? af : skipWorkout(af, from), to, { workout: true })

/** Whether a workout can go on a day, and what that would do to the ones around it. */
export function workoutAdvice(af, plan, date, from = null) {
  if (af.workouts[date]) return { ok: false, why: 'You already did a workout that day.' }
  const away = breakOn(af, date)
  const base = from && from !== date ? skipWorkout(af, from) : af
  const next = schedule(setDay(base, date, { workout: true }), plan.today)
  const there = next.days.get(date)?.find((e) => e.type === 'workout')
  if (!there) return { ok: false, why: 'That would be too much without a rest day: three days in a row, or five in a week, is the most.' }
  const changed = [addDays(date, 1), addDays(date, 2)].flatMap((d) => {
    const [a, b] = [plan, next].map((p) => p.days.get(d)?.find((e) => e.type === 'workout' && !e.done))
    if (a && !b) return [{ date: d, what: 'becomes a rest day' }]
    return a && b && a.session.kind !== b.session.kind && b.session.kind === 'light' ? [{ date: d, what: 'becomes the lighter day' }] : []
  })
  return { ok: true, session: there.session, changed, away }
}

export { FIRST }
