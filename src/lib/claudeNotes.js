// Letting Claude use the planner (Step 265). What passes between the planner and the connector (/connector):
//
//   The window   a small list the planner writes for Claude: tasks, calendar items and when trips are, nothing else.
//   A note       one change Claude asked for. The connector only ever adds notes. The planner reads them,
//                makes the change with its own rules, and remembers how to undo it.
//
// So the connector never writes to the planner's own data, and isn't given what isn't in the window.
// Off until switched on (settings.claude). What Claude changed is kept in data.fromClaude, only there once used:
//   { id, at, updatedAt, what, state: 'done' | 'undone' | 'undo' | 'refused', why, undo: { tasks, events } }
//   undo lists what each touched item was before and after: { id, before, after }, null where there was none.

import { createEvent, emptyCalendar, eventItems, normalizeCalendar, updateEvent } from './calendarEvents'
import { BILLS_CATEGORY_ID } from './categories'
import { addDays, isValidDateKey } from './dates'
import { isMoneyEvent } from './moneyNames'
import { stableStringify } from './sync'
import { createTask, isOpen, normalizeTask, toggleTaskCompletion } from './tasks'
import { isValidTime } from './time'
import { rescheduleTask } from './timegrid'

const DAYS_BACK = 14
const DAYS_AHEAD = 400
const REMEMBERED = 50 // more than the connector lets wait at once (40)

/** Only these parts of a task are ever put in the window: no notes, steps, projects or amounts. */
const taskForClaude = (t) => ({ id: t.id, title: t.title, dueDate: t.dueDate, time: t.time, duration: t.duration, priority: t.priority, category: t.category, status: t.status, completed: t.completed, completedAt: t.completedAt, closedOn: t.closedOn, repeat: t.repeat })
const eventForClaude = (e) => ({ id: e.id, title: e.title, date: e.date, endDate: e.endDate, time: e.time, endTime: e.endTime, repeat: e.repeat, until: e.until, skip: e.skip })

/** Is this about money? The planner's own idea of it, tasks filed under Finance, and any title with an amount in it. */
const AMOUNT = /[$€£¥]\s*\d|\d[\d,]*\.\d{2}\b(?!\.)|\d\s*(?:dollars?|bucks|usd)\b/i
export const aboutMoney = ({ title, category }) => category === BILLS_CATEGORY_ID || isMoneyEvent(title) || AMOUNT.test(title)

/**
 * Trips as all-day calendar items (Step 267), so Claude doesn't take those days for free: the name and the dates,
 * nothing more. With an end date, even on a day trip, the connector won't offer to move them.
 */
const tripsForClaude = (trips, from, to) =>
  trips
    .map((t) => ({ ...t, endDate: t.endDate ?? t.startDate }))
    .filter((t) => t.startDate && t.status !== 'cancelled' && t.startDate <= to && t.endDate >= from)
    .map((t) => ({ id: `trip-${t.id}`, title: `${t.status === 'idea' ? 'Trip idea' : 'Trip'}${aboutMoney({ title: t.name }) ? '' : `: ${t.name}`}`, date: t.startDate, endDate: t.endDate }))

/** The window, made from the whole planner. `zone` is the time zone of the device writing it. */
export function makeWindow(planner, { today, zone, now = new Date() }) {
  const from = addDays(today, -DAYS_BACK)
  const to = addDays(today, DAYS_AHEAD)
  // Only what falls in those days, and nothing about money.
  const shown = new Set(
    Object.values(eventItems(planner.calendar, from, to))
      .flat()
      .filter((i) => !i.money)
      .map((i) => i.own),
  )
  return {
    madeAt: now.toISOString(),
    zone,
    tasks: planner.tasks.filter((t) => (isOpen(t) || (t.completed && t.closedOn >= from)) && !aboutMoney(t)).map(taskForClaude),
    calendar: {
      events: [...(planner.calendar?.events ?? []).filter((e) => shown.has(e.id) && !aboutMoney({ title: e.title })).map(eventForClaude), ...tripsForClaude(planner.travel?.trips ?? [], from, to)],
    },
    fromClaude: (planner.fromClaude ?? []).map(({ id, at, what, state, why }) => ({ id, at, what, state, ...(why ? { why } : {}) })),
  }
}

class CantDo extends Error {}

/** Each kind of change. Gets the data and the note, gives back the new { tasks, events }. */
const DO = {
  'add-task': ({ tasks, events, category }, { id, title, date, time, minutes }, now) => ({
    events,
    tasks: [...tasks, { ...createTask({ title, dueDate: date, time, duration: minutes, category }, now), id: `claude-${id}` }],
  }),
  'add-event': ({ tasks, events }, { id, title, date, time, endTime }, now) => ({
    tasks,
    events: [...events, createEvent({ id: `claude-${id}`, title, date, time, endTime }, now)],
  }),
  move: ({ tasks, events }, { item, date, time }, now) => {
    const task = tasks.find((t) => t.id === item)
    if (task) {
      if (!isOpen(task)) throw new CantDo('it was already finished')
      return { events, tasks: rescheduleTask(tasks, item, date, time ? { time } : {}, now) }
    }
    const event = events.find((e) => e.id === item)
    if (!event) throw new CantDo('it is no longer in the planner')
    if (event.repeat || event.endDate) throw new CantDo('it repeats or lasts several days')
    // Keeps its length when only the start time is given.
    const endTime = time && event.time && event.endTime ? shift(event.endTime, event.time, time) : event.endTime
    return { tasks, events: events.map((e) => (e.id === item ? updateEvent(e, { date, ...(time ? { time, endTime } : {}) }, now) : e)) }
  },
  finish: ({ tasks, events }, { id: noteId, item, day }, now) => {
    const task = tasks.find((t) => t.id === item)
    if (!task) throw new CantDo('it is no longer in the planner')
    if (!isOpen(task)) throw new CantDo('it was already finished')
    const withSteps = tasks.map((t) => (t.id === item ? { ...t, subtasks: t.subtasks ?? [] } : t))
    // `day` is the day it was for you. The connector's own clock is hours ahead of yours.
    const next = toggleTaskCompletion(withSteps, item, day, now)
    // The next copy is named after the note, so two devices making the same change make the same copy.
    const copy = next.length > tasks.length ? next.at(-1) : null
    const id = `claude-${noteId}`
    return {
      events,
      tasks: next.map((t) => {
        if (t.id === item) return { ...t, closedOn: day, ...(copy ? { nextTaskId: id } : {}) }
        return t === copy ? { ...t, id, subtasks: t.subtasks.map((s, i) => ({ ...s, id: `${id}-${i}` })) } : t
      }),
    }
  },
}

const minutesOf = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3))
function shift(end, oldStart, newStart) {
  const m = minutesOf(end) - minutesOf(oldStart) + minutesOf(newStart)
  return m > 0 && m < 1440 && minutesOf(end) > minutesOf(oldStart) ? `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}` : null
}

const same = (a, b) => stableStringify(a ?? null) === stableStringify(b ?? null)

/** What changed between two lists: [{ id, before, after }], null where there was nothing. */
function changes(before, after) {
  const old = new Map(before.map((x) => [x.id, x]))
  const fresh = new Map(after.map((x) => [x.id, x]))
  return [...new Set([...old.keys(), ...fresh.keys()])].filter((id) => !same(old.get(id), fresh.get(id))).map((id) => ({ id, before: old.get(id) ?? null, after: fresh.get(id) ?? null }))
}

function putBack(list, undo) {
  const now = new Map(list.map((x) => [x.id, x]))
  if (undo.some((u) => !same(now.get(u.id), u.after))) throw new CantDo('it has been changed since, so undoing it could lose that')
  const back = new Map(undo.map((u) => [u.id, u.before]))
  const kept = list.flatMap((x) => (back.has(x.id) ? (back.get(x.id) ? [back.get(x.id)] : []) : [x]))
  return [...kept, ...undo.filter((u) => u.before && !now.has(u.id)).map((u) => u.before)]
}

/** Makes one noted change. The same note again does nothing. Works on the whole planner and on the window. */
export function applyNote(data, note) {
  const done = data.fromClaude ?? []
  if (done.some((d) => d.id === note.id)) return data
  // Older than everything still remembered: it was made long ago, and its file was only slow to go.
  if (done.length >= REMEMBERED && note.at < done[0].at) return data
  const now = new Date(note.at)
  const lists = { tasks: data.tasks, events: data.calendar?.events ?? [], category: data.settings?.defaultCategory }
  const remember = (entry, next = lists, list = done) => ({
    ...data,
    tasks: next.tasks,
    ...(next.events === lists.events ? {} : { calendar: { ...(data.calendar ?? emptyCalendar()), events: next.events } }),
    fromClaude: [...list, { id: note.id, at: note.at, updatedAt: note.at, what: note.what, ...entry }].slice(-REMEMBERED),
  })
  try {
    if (note.do === 'undo') {
      const target = done.find((d) => d.id === note.change)
      if (!target) throw new CantDo('that change is too old to undo')
      if (target.state !== 'done') throw new CantDo({ undone: 'it was already undone', undo: 'it was itself an undo' }[target.state] ?? 'it was never made')
      // The window doesn't say how to undo what the planner already made; only the planner knows.
      const next = target.undo ? { tasks: putBack(lists.tasks, target.undo.tasks), events: putBack(lists.events, target.undo.events) } : lists
      return remember({ state: 'undo' }, next, done.map((d) => (d === target ? { id: d.id, at: d.at, updatedAt: note.at, what: d.what, state: 'undone' } : d)))
    }
    const change = Object.hasOwn(DO, note.do) ? DO[note.do] : null
    if (!change) throw new CantDo('this version of the planner doesn’t know that kind of change')
    const next = change(lists, note, now)
    return remember({ state: 'done', undo: { tasks: changes(lists.tasks, next.tasks), events: changes(lists.events, next.events) } }, next)
  } catch (e) {
    if (!(e instanceof CantDo)) throw e
    return remember({ state: 'refused', why: e.message })
  }
}

export const applyNotes = (data, notes) => [...notes].sort((a, b) => a.at.localeCompare(b.at)).reduce(applyNote, data)

/** Undo from the planner itself. Gives { data, why }: `why` says what stopped it, or null. */
export function undoFromClaude(data, change, { id, day, now = new Date() }) {
  const target = data.fromClaude?.find((d) => d.id === change)
  if (!target) return { data, why: 'that change is too old to undo' }
  const next = applyNote(data, { id, at: now.toISOString(), day, do: 'undo', change, what: `Undid: ${target.what}` })
  const { state, why } = next.fromClaude.at(-1)
  // Nothing happened, so nothing is remembered about it.
  return state === 'refused' ? { data, why } : { data: next, why: null }
}

/** What to show under "What Claude changed": newest first, without the undoing itself. */
export const claudeChanges = (data) => (data.fromClaude ?? []).filter((c) => c.state !== 'undo').reverse()

// ---------- Checking what comes in ----------

const isId = (v) => typeof v === 'string' && /^[\w-]{1,120}$/.test(v)
const isWhen = (v) => typeof v === 'string' && v.length < 40 && !Number.isNaN(Date.parse(v))
const isWords = (v, most) => typeof v === 'string' && v.trim() !== '' && v.length <= most
const maybe = (check) => (v) => v === undefined || v === null || check(v)
const NEEDS = {
  'add-task': { title: (v) => isWords(v, 200), date: isValidDateKey, time: maybe(isValidTime), minutes: maybe((v) => Number.isInteger(v) && v > 0 && v <= 1440) },
  'add-event': { title: (v) => isWords(v, 200), date: isValidDateKey, time: maybe(isValidTime), endTime: maybe(isValidTime) },
  move: { item: isId, date: isValidDateKey, time: maybe(isValidTime) },
  finish: { item: isId },
  undo: { change: isId },
}

/** A note's file, checked. One that can't be used becomes a note that changes nothing and says so. */
export function readNote(text, id, at) {
  let raw = null
  try {
    raw = JSON.parse(text)
  } catch {
    /* not a note */
  }
  const needs = raw && Object.hasOwn(NEEDS, raw.do) ? NEEDS[raw.do] : null
  const fine = needs && raw.id === id && isWhen(raw.at) && isValidDateKey(raw.day) && isWords(raw.what, 700) && Object.entries(needs).every(([name, check]) => check(raw[name]))
  if (!fine) return { id, at, do: 'unreadable', what: isWords(raw?.what, 700) ? raw.what : 'A change that couldn’t be read' }
  return { id, at: new Date(raw.at).toISOString(), day: raw.day, do: raw.do, what: raw.what, ...Object.fromEntries(Object.keys(needs).flatMap((name) => (raw[name] == null ? [] : [[name, raw[name]]]))) }
}

const STATES = ['done', 'undone', 'undo', 'refused']

/** Check and clean what is remembered about Claude's changes; null when there is none. */
export function normalizeFromClaude(raw, calendar) {
  if (!Array.isArray(raw) || !raw.length) return null
  const task = (t) => (t ? normalizeTask(t) : null)
  const event = (e) => (e ? (normalizeCalendar({ categories: calendar?.categories, events: [e] }).events[0] ?? null) : null)
  const both = (list, clean) => (Array.isArray(list) ? list : []).filter((u) => isId(u?.id)).map((u) => ({ id: u.id, before: clean(u.before), after: clean(u.after) }))
  const seen = new Set()
  const out = raw.flatMap((c) => {
    if (!isId(c?.id) || seen.has(c.id) || !isWhen(c.at) || !STATES.includes(c.state) || typeof c.what !== 'string') return []
    seen.add(c.id)
    return [{
      id: c.id, at: c.at, updatedAt: isWhen(c.updatedAt) ? c.updatedAt : c.at, what: c.what.slice(0, 700), state: c.state,
      ...(typeof c.why === 'string' ? { why: c.why.slice(0, 200) } : {}),
      ...(c.state === 'done' && c.undo && typeof c.undo === 'object' ? { undo: { tasks: both(c.undo.tasks, task), events: both(c.undo.events, event) } } : {}),
    }]
  })
  return out.length ? out.slice(-REMEMBERED) : null
}
