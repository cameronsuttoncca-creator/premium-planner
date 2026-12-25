// The Air Force page's calendar (Step 225): works out the date of everything still to do.
//
// Nothing here is saved. Each time, the plan is laid out again from today: what's done stays on the day it
// was done, and the rest goes, in the book's order, into the days that have time for it. So a missed day,
// a vacation or an evening of overtime needs no repair, a day is never overfilled, and nothing doubles up.

import { addDays, daysBetween, fromDateKey } from '../dates'
import { kindMinutes } from '../airforce'
import { PLAN, leftOf } from './plan'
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
/** The minutes of an assignment done on a day: the steps ticked then, and what was left when it was finished. */
const doneOn = (af, x, date) => stepsOn(af, x, date).reduce((n, s) => n + s.minutes, 0)
function stepsOn(af, x, date) {
  const r = af.items[x.id]
  return x.steps.filter((s) => (r?.steps?.[s.key] ? r.steps[s.key] === date : r?.done === date))
}

/**
 * Give every open assignment its days, from `from` on, strictly in order: nothing starts before what comes
 * ahead of it is finished. Steps fill a day up to its time; the rest carry on the next day.
 * Returns Map(id → the day it's finished). What each day holds goes into `parts`:
 * { id, date, keys: steps, minutes, more: the last step doesn't fit and carries on }.
 */
export function placeStudy(af, items, from, days = HORIZON, parts = []) {
  const open = items
    .filter((x) => !af.items[x.id]?.done && !af.items[x.id]?.skip)
    .map((x) => {
      const left = x.steps.filter((s) => !af.items[x.id]?.steps?.[s.key])
      return { x, left: (left.length ? left : x.steps.slice(-1)).map((s) => ({ key: s.key, minutes: s.minutes })) }
    })
  const placed = new Map()
  const biggest = Math.max(...Object.values(af.minutes))
  // Moved to a later day: that step and the ones after it wait.
  const held = ({ x, left }, date) => {
    const r = af.items[x.id]
    if (!(r?.on > date)) return false
    const at = (key) => x.steps.findIndex((s) => s.key === key)
    return at(left[0].key) >= Math.max(0, at(r.from))
  }
  for (let i = 0, date = from; i < days && open.length; i += 1, date = addDays(date, 1)) {
    const day = dayInfo(af, date)
    if (day.limit <= 0) continue
    let used = items.reduce((n, x) => n + doneOn(af, x, date), 0)
    const put = (job, minutes, more = false) => {
      const last = parts.at(-1)
      const step = job.left[0]
      if (last?.date === date && last.id === job.x.id) Object.assign(last, { keys: [...last.keys, step.key], minutes: last.minutes + minutes, more })
      else parts.push({ id: job.x.id, date, keys: [step.key], minutes, more })
      used += minutes
      if (more) step.minutes -= minutes
      else job.left.shift()
      if (job.left.length) return
      placed.set(job.x.id, date)
      open.shift()
    }
    while (open.length) {
      const job = open[0]
      if (held(job, date)) break
      if (job.left[0].key === 'take') {
        // A test is taken in one sitting, with its answers the same day. If even your longest day is too short
        // for both, it goes on that day and the answers on the next.
        const need = job.left.reduce((n, s) => n + s.minutes, 0)
        if (used + need <= day.plan || (!used && need <= day.limit)) while (open[0] === job) put(job, job.left[0].minutes)
        else if (!used && need > biggest && day.limit >= biggest) put(job, job.left[0].minutes)
        else break
        continue
      }
      const need = job.left[0].minutes
      if (used + need <= day.plan || (!used && need <= day.limit)) put(job, need)
      else {
        if (!used) put(job, day.limit, true)
        break
      }
    }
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
 *   Study entries also have keys (the steps for that day), and more when the last of them carries on.
 *   part: true = not the day it gets finished (id "ch06~2027-02-02")
 *   days: Map(date → entries), study ones first; finish: when the study plan ends (null = no time set aside);
 *   end: when the workout program ends; stop: the last day anything is planned for
 */
export function schedule(af, today) {
  const items = PLAN
  const start = af.start ?? today
  const from = start > today ? start : today
  const parts = []
  const placed = placeStudy(af, items, from, HORIZON, parts)
  // What yesterday's time was meant for and wasn't done.
  const yesterday = addDays(today, -1)
  const missed = []
  if (start < today) placeStudy(af, items, yesterday, 1, missed)
  const entries = []
  for (const item of items) {
    const r = af.items[item.id]
    if (r?.skip && !r.done) continue
    const add = (date, keys, minutes, done, extra = {}) => {
      const last = date === (r?.done ?? placed.get(item.id)) && (done === Boolean(r?.done))
      entries.push({ id: last ? item.id : `${item.id}~${date}${done ? '' : '~next'}`, type: 'study', date, item, keys, minutes, done, part: !last, late: false, moved: false, ...extra })
    }
    // Done: a day for each date steps were ticked on.
    const dates = [...new Set([...item.steps.map((s) => r?.steps?.[s.key]), r?.done].filter(Boolean))].sort()
    for (const d of dates) add(d, stepsOn(af, item, d).map((s) => s.key), doneOn(af, item, d), true)
    for (const p of parts.filter((x) => x.id === item.id))
      add(p.date, p.keys, p.minutes, false, {
        ...(p.more ? { more: true } : {}),
        late: missed.some((m) => m.id === item.id && p.keys.some((k) => m.keys.includes(k))) && !(r?.on > yesterday),
        moved: Boolean(r?.moves) && (!r.from || p.keys.includes(r.from)),
      })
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
export function studyPace(af, today) {
  if (!af.start || af.start >= today) return { minutes: 0, finish: null }
  const clean = { ...af, items: Object.fromEntries(Object.entries(af.items).filter(([, r]) => r.skip).map(([id]) => [id, { skip: true }])) }
  const parts = []
  const ideal = placeStudy(clean, PLAN, af.start, HORIZON, parts)
  const due = parts.filter((p) => p.date < today).reduce((n, p) => n + p.minutes, 0)
  const done = PLAN.reduce((n, x) => n + (af.items[x.id]?.skip ? 0 : af.items[x.id]?.done ? x.minutes : x.minutes - leftOf(af, x)), 0)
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
  const ao = items.filter((x) => x.subject === 'ao' && !af.items[x.id]?.done && !af.items[x.id]?.skip)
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
export const finishItem = (af, id, date, details = {}) => setItem(af, id, { ...without(af.items[id], 'skip', 'on', 'from', 'right', 'total', 'parts', 'minutes'), ...Object.fromEntries(Object.entries(details).filter(([, v]) => v != null)), done: date })
/** Tick a step of an assignment, or take the tick off (no date). */
export function tickStep(af, id, key, date = null) {
  const steps = { ...without(af.items[id]?.steps, key), ...(date ? { [key]: date } : {}) }
  return setItem(af, id, { ...without(af.items[id], 'steps'), ...(Object.keys(steps).length ? { steps } : {}) })
}
/** Done with a day's steps of an assignment that carries on. */
export const finishPart = (af, id, keys, date) => keys.reduce((x, key) => tickStep(x, id, key, date), af)
/** Take back what was ticked on a day. */
export const undoPart = (af, id, date) => Object.entries(af.items[id]?.steps ?? {}).filter(([, d]) => d === date).reduce((x, [key]) => tickStep(x, id, key), af)
/** Keep a video with an assignment, or remove it. */
export const saveVideo = (af, id, url) => setItem(af, id, { ...without(af.items[id], 'video'), ...(url ? { video: url } : {}) })
/** Not done after all: back into the plan. */
export const undoItem = (af, id) => setItem(af, id, without(af.items[id], 'done', 'right', 'total', 'minutes', 'parts'))
export const skipItem = (af, id) => setItem(af, id, { ...without(af.items[id], 'on', 'from'), skip: true })
export const unskipItem = (af, id) => setItem(af, id, without(af.items[id], 'skip'))
/** To a later day (or the first after it with room), from a step on. What comes after waits for it. */
export const moveItem = (af, id, date, from = null) => setItem(af, id, { ...without(af.items[id], 'from'), on: date, ...(from ? { from } : {}), moves: (af.items[id]?.moves ?? 0) + 1 })
/** Everything still open on a day, moved on by a number of days: the first of it, and the rest follows. */
export function moveDay(af, plan, date, days) {
  const e = (plan.days.get(date) ?? []).find((x) => x.type === 'study' && !x.done)
  return e ? moveItem(af, e.item.id, addDays(date, days), e.keys[0]) : af
}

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
