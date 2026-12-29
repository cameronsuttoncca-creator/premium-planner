// What passes between the planner and the connector (a trial with made-up data; see README.md).
//
//   The window   a small list the planner writes for Claude: tasks and calendar items, nothing else.
//   A note       one change Claude asked for. The connector only ever adds notes. The planner reads them,
//                makes the change with its own rules, and remembers how to undo it.
//
// So the connector never writes to the planner's own data, and can't pass on what isn't in the window.

import { createEvent, emptyCalendar, eventItems, updateEvent } from '../src/lib/calendarEvents'
import { addDays } from '../src/lib/dates'
import { stableStringify } from '../src/lib/sync'
import { createTask, isOpen, toggleTaskCompletion } from '../src/lib/tasks'
import { rescheduleTask } from '../src/lib/timegrid'

const DAYS_BACK = 14
const DAYS_AHEAD = 400
const REMEMBERED = 50

/** Only these parts of a task are ever put in the window: no notes, steps, projects or amounts. */
const taskForClaude = (t) => ({ id: t.id, title: t.title, dueDate: t.dueDate, time: t.time, duration: t.duration, priority: t.priority, category: t.category, status: t.status, completed: t.completed, completedAt: t.completedAt, closedOn: t.closedOn, repeat: t.repeat })
const eventForClaude = (e) => ({ id: e.id, title: e.title, date: e.date, endDate: e.endDate, time: e.time, endTime: e.endTime, repeat: e.repeat, until: e.until, skip: e.skip })

/** The window, made from the whole planner. `zone` is the time zone of the device writing it. */
export function makeWindow(planner, { today, zone, now = new Date() }) {
  const from = addDays(today, -DAYS_BACK)
  const to = addDays(today, DAYS_AHEAD)
  // Only what falls in those days, and nothing the planner itself counts as being about money.
  const shown = new Set(
    Object.values(eventItems(planner.calendar, from, to))
      .flat()
      .filter((i) => !i.money)
      .map((i) => i.own),
  )
  return {
    madeAt: now.toISOString(),
    zone,
    tasks: planner.tasks.filter((t) => isOpen(t) || (t.completed && t.closedOn >= from)).map(taskForClaude),
    calendar: { events: (planner.calendar?.events ?? []).filter((e) => shown.has(e.id)).map(eventForClaude) },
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
  finish: ({ tasks, events }, { item, day }, now) => {
    const task = tasks.find((t) => t.id === item)
    if (!task) throw new CantDo('it is no longer in the planner')
    if (!isOpen(task)) throw new CantDo('it was already finished')
    const withSteps = tasks.map((t) => (t.id === item ? { ...t, subtasks: t.subtasks ?? [] } : t))
    // `day` is the day it was for you. The connector's own clock is hours ahead of yours.
    return { events, tasks: toggleTaskCompletion(withSteps, item, day, now).map((t) => (t.id === item ? { ...t, closedOn: day } : t)) }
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
  const now = new Date(note.at)
  const lists = { tasks: data.tasks, events: data.calendar?.events ?? [], category: data.settings?.defaultCategory }
  const remember = (entry, next = lists, list = done) => ({
    ...data,
    tasks: next.tasks,
    ...(next.events === lists.events ? {} : { calendar: { ...(data.calendar ?? emptyCalendar()), events: next.events } }),
    fromClaude: [...list, { id: note.id, at: note.at, what: note.what, ...entry }].slice(-REMEMBERED),
  })
  try {
    if (note.do === 'undo') {
      const target = done.find((d) => d.id === note.change)
      if (!target) throw new CantDo('that change is too old to undo')
      if (target.state !== 'done') throw new CantDo({ undone: 'it was already undone', undo: 'it was itself an undo' }[target.state] ?? 'it was never made')
      // The window doesn't say how to undo what the planner already made; only the planner knows.
      const next = target.undo ? { tasks: putBack(lists.tasks, target.undo.tasks), events: putBack(lists.events, target.undo.events) } : lists
      return remember({ state: 'undo' }, next, done.map((d) => (d === target ? { ...d, state: 'undone' } : d)))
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
