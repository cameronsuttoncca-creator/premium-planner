// What Claude may look at and change when JARVIS talks freely (Step 274). Claude never gets the planner itself: it
// asks for something, the planner answers here on the device, and only that answer is sent.
//
//   seen(data, allow)   the planner as Claude may know it. Notes and journal, money and health are only in it when
//                       they're switched on. Every tool looks at this, and never at the rest
//   makeDesk(…)         one question's tools. Changes are made on a copy, so when something goes wrong halfway,
//                       nothing has happened. When the answer is ready, all of them are made at once, with one Undo
//
// More than two changes, moving something that repeats, or deleting (Step 277, only when it's switched on, and into the
// Trash) waits for a yes; so does money. So does any change after looking at the web or in their papers, which others wrote.
// Everything besides tasks and events is added in adding.js (Step 287).

import { BILLS_CATEGORY_ID } from '../categories'
import { createEvent, emptyCalendar, endBefore, eventItems, repeatText, skipDay, startsBetween, updateEvent } from '../calendarEvents'
import { aboutMoney } from '../claudeNotes'
import { carryOver } from '../airforce/plan'
import { homeName } from '../airforce/home'
import { schedule } from '../airforce/schedule'
import { addDays, daysBetween, fromDateKey, isValidDateKey, todayKey } from '../dates'
import { HABIT_PERIODS, habitProgress, logHabit } from '../habits'
import { datesByDay, datesNow } from '../importantDates'
import { isMoneyCalendar } from '../moneyNames'
import { isMoneyTask } from '../planExtras'
import { getPlannerDays } from '../planner'
import { noteTitle } from '../notes'
import { projectProgress } from '../projects'
import { PRIORITIES } from '../constants'
import { DAYS, MEALS, RECIPE_SECTIONS, addGroceryItem, cellLabel, isHeading, normalizeRecipes } from '../recipes'
import { describeRepeat, withAnchor } from '../repeat'
import { describeDays, weekdayIndex } from '../routines'
import { simplify } from '../search'
import { compareTasks, createTask, isOpen, normalizeSubtasks, toggleTaskCompletion } from '../tasks'
import { isValidTime } from '../time'
import { SHOWN_DURATION, rescheduleTask, toClock, toMinutes } from '../timegrid'
import { TRASH_KINDS, putInTrash, takeOut } from '../trash'
import { TRIP_STATUSES, nextTrip } from '../travel'
import { logBody, runTime } from './body'
import { ACCOUNT_TYPES, BILL_REPEATS, BOOK_STATUS, ITEM_KINDS, MONEY_KINDS, Problem, SAVED_KINDS, given, saveMoney, saveThing } from './adding'
import { ADD_MONEY } from './adds'
import { changesBetween, makeChanges } from './changes'
import { COMMANDS, answer, findPage } from './commands'
import { filled, readHealth, readMoney, readNotes, readSpending, tripFor, wrongDays } from './details'
import { allowed, forget, lookBack, memoryOf, remember, talksOf } from './memory'
import { listed, quiet, sayDay, sayTime } from './next'
import { asTitle, matching, yesOrNo } from './words'

const MOST_DAYS = 14
const MOST_FOUND = 15
const MOST_LISTED = 150
const PASSAGES = 5 // of their papers, for one look
const MOST_DIRECT = 2
const MOST_TOLD = 4
const BODY_NUMBERS = [['energy', 'energy', 1, 10], ['effort', 'effort', 1, 10], ['pounds', 'weight', 50, 700], ['run_miles', 'runMiles', 0.01, 200], ['pushups', 'pushups', 0, 1000], ['situps', 'situps', 0, 1000], ['plank_seconds', 'plankSeconds', 0, 10800]]
const FURTHEST = 400
const MAX_TITLE = 200

// ---------- What it may know ----------

const calendarOf = (d) => d.calendar ?? emptyCalendar()

export function seen(data, { money = false, health = false, notes = false } = {}) {
  const d = { ...data, trash: [], fromClaude: [], ...(notes ? {} : { notes: [], moments: [], yearReviews: {} }) }
  if (!health) Object.assign(d, { health: null })
  if (money) return d
  const label = new Map((data.categories ?? []).map((c) => [c.id, c.label ?? c.name]))
  const kinds = new Map((data.calendar?.categories ?? []).map((c) => [c.id, c.name]))
  return {
    ...d,
    tasks: data.tasks.filter((t) => t.category !== BILLS_CATEGORY_ID && !aboutMoney(t) && !isMoneyTask(t, label.get(t.category) ?? null)),
    calendar: { ...calendarOf(data), events: calendarOf(data).events.filter((e) => !aboutMoney({ title: e.title }) && !isMoneyCalendar(kinds.get(e.category))) },
    dates: (data.dates ?? []).filter((x) => !aboutMoney({ title: x.title })),
    habits: (data.habits ?? []).filter((h) => !aboutMoney({ title: h.name })),
    travel: data.travel && { ...data.travel, trips: (data.travel.trips ?? []).filter((t) => !aboutMoney({ title: t.name })) },
    notes: d.notes?.filter((n) => !aboutMoney({ title: `${n.title} ${n.body}`, category: n.category })),
    moments: d.moments?.filter((m) => !aboutMoney({ title: `${m.title} ${m.note ?? ''}` })),
    yearReviews: Object.fromEntries(Object.entries(d.yearReviews ?? {}).map(([year, r]) => [year, Object.fromEntries(Object.entries(r).filter(([k, v]) => k !== 'frozen' && typeof v === 'string' && !aboutMoney({ title: v })))])),
    projects: d.projects?.filter((p) => !aboutMoney({ title: `${p.name} ${p.description}` })),
    routines: d.routines?.filter((r) => !aboutMoney({ title: r.name })),
    bills: [],
    budget: null,
    paychecks: null,
    cardRewards: null,
    moneyVault: null,
  }
}

// ---------- The commands it can use ----------

// (Moving, adding and looking at days have tools of their own; what needs the words before it can't work here.)
const PLAIN = ['free', 'add-habit', 'add-note', 'add-date', 'finish', 'job-scores', 'score', 'force-dates', 'weakest', 'job-open', 'job-aim', 'job', 'meal-set', 'cook', 'book-progress', 'book-day', 'book-now', 'aboard', 'port', 'trip']
const HEALTH = ['study', 'workout-done', 'workout-open', 'sleep', 'health-log', 'health']
// (save_money does what the last ones do, and more.)
const NOT_ALONE = ['spend-fix', 'money-again', 'money-other', 'bill-pay', ...ADD_MONEY.map((c) => c.id)]
const WORKOUT = /\b(work ?outs?|working out|worked out|training|exercis\w+)\b/i
const isMoney = (id) => COMMANDS.find((c) => c.id === id)?.group === 'Money'
/** Is this one about something that's switched off, so it stays on the device? */
export const isPrivate = (id, said, allow) => (!allow.papers && id === 'papers') || (!allow.money && isMoney(id)) || (!allow.health && (HEALTH.includes(id) || (id === 'finish' && WORKOUT.test(said))))
const BY_TOOL = ['sleep', 'health-log'] // log_health takes any wording
const usable = (allow) => COMMANDS.filter((c) => !BY_TOOL.includes(c.id)).filter((c) => PLAIN.includes(c.id) || (allow.health && HEALTH.includes(c.id)) || (allow.money && c.group === 'Money' && !NOT_ALONE.includes(c.id)))

// ---------- Changing things ----------

const weekday = (day) => fromDateKey(day).toLocaleDateString('en-US', { weekday: 'long' })
const REPEATS = {
  daily: { unit: 'day', interval: 1 },
  weekdays: { unit: 'week', interval: 1, weekdays: [1, 2, 3, 4, 5] },
  weekly: { unit: 'week', interval: 1 },
  'every two weeks': { unit: 'week', interval: 2 },
  monthly: { unit: 'month', interval: 1 },
  yearly: { unit: 'year', interval: 1 },
}
/** What can go in the Trash, besides tasks and events. The rest is deleted on its own page. */
const CAN_GO = (allow) => ['task', 'event', 'date', 'habit', 'routine', 'project', 'recipe', 'book', 'trip', 'bucket', ...(allow.notes ? ['note', 'moment'] : []), ...(allow.money ? ['bill', 'transaction'] : []), ...(allow.health ? ['health'] : [])]
const listOf = (data, kind) => TRASH_KINDS[kind].get(data) ?? []
const keyOf = (kind) => TRASH_KINDS[kind].key ?? 'id'
const later = (time, minutes) => toClock(Math.min(toMinutes(time) + minutes, 1439))

function checkDay(day, today) {
  if (!isValidDateKey(day)) throw new Problem('day must be a real date, like 2027-03-05.')
  if (day < today) throw new Problem(`${day} has already gone by. Today is ${today}.`)
  if (daysBetween(today, day) > FURTHEST) throw new Problem('That is more than a year away. It can be added in the planner itself.')
}

/** One of the projects, by its name. */
function projectIn(words, data) {
  if (!given(words)) return null
  const open = (data.projects ?? []).filter((p) => !p.completed)
  const found = matching(String(words), open)
  if (found.length !== 1) throw new Problem(`Which project? They have: ${open.map((p) => p.name).join(', ') || 'none yet. save_item makes one'}.`)
  return found[0]
}
const below = (was, more) => [String(was ?? '').trimEnd(), String(more).trim()].filter(Boolean).join('\n')

/** One time of an event that repeats: moved or left out by itself, or changed from that day on. */
function changeRepeating(data, was, c, { day, time, end, title, today, now }) {
  const day0 = given(c.occurrence)
  if (!day0 || !isValidDateKey(day0) || !startsBetween(was, day0, day0).length) throw new Problem(`${was.title} repeats. Give occurrence too: the day of the one they mean, as it is now. It has to be a day it happens on.`)
  const events = (list) => ({ ...data, calendar: { ...calendarOf(data), events: list } })
  const all = calendarOf(data).events
  const change = (fn) => all.map((e) => (e.id === was.id ? fn(e) : e))
  const item = { kind: 'event', id: was.id }
  if (c.delete) {
    if (c.from_then_on && day0 > was.date) return { data: events(change((e) => endBefore(e, day0, now))), words: `${was.title} stops: the last one is before ${sayDay(day0, today).replace(/^on /, '')}`, item }
    if (c.from_then_on) throw new Problem('That is the first one, so leave occurrence out to delete all of it.')
    return { data: events(change((e) => skipDay(e, day0, now))), words: `${was.title} is left out ${sayDay(day0, today)}, and the others stay`, item }
  }
  const to = day ?? day0
  const at = time ?? was.time
  const length = was.time && was.endTime ? toMinutes(was.endTime) - toMinutes(was.time) : 0
  if (end && (!at || end <= at)) throw new Problem('end needs a start time before it.')
  const fields = { title: title ?? was.title, date: to, endDate: was.endDate ? addDays(to, daysBetween(was.date, was.endDate)) : null, time: at, endTime: end ?? (time && time !== was.time ? (length > 0 ? later(time, length) : null) : was.endTime) }
  const when = `${sayDay(to, today)}${at ? ` at ${sayTime(at)}` : ''}`
  if (!c.from_then_on) {
    const one = createEvent({ ...was, ...fields, id: undefined, repeat: null }, now)
    return { data: events([...change((e) => skipDay(e, day0, now)), one]), words: `${was.title} ${sayDay(day0, today)} moves to ${when.replace(/^on /, '')}, only that once`, item: { kind: 'event', id: one.id } }
  }
  const repeat = { ...was.repeat }
  if (to !== day0) {
    if (repeat.weekdays?.length > 1) throw new Problem(`${was.title} is on several days of the week, so its days are changed on the calendar page.`)
    for (const k of ['weekdays', 'nth', 'day']) delete repeat[k]
  }
  const fresh = { ...fields, repeat, skip: to === day0 ? was.skip.filter((d) => d > day0) : [] }
  const words = `${fields.title} is now ${repeatText(repeat, to).toLowerCase().replace(/\b(mon|tues|wednes|thurs|fri|satur|sun)day\b/g, (d) => d[0].toUpperCase() + d.slice(1))}${at ? ` at ${sayTime(at)}` : ''}, starting ${sayDay(to, today)}`
  if (day0 === was.date) return { data: events(change((e) => updateEvent(e, fresh, now))), words, item }
  const next = createEvent({ ...was, ...fresh, id: undefined }, now)
  return { data: events([...change((e) => endBefore(e, day0, now)), next]), words, item: { kind: 'event', id: next.id } }
}

/** Makes one change: { data, words, item: { kind, id } }. `find(id)` gives { kind, id } for Claude's short id. */
function changeOne(data, c, { find, today, now }) {
  const day = given(c.day)
  const time = given(c.time)
  const end = given(c.end)
  if (day) checkDay(day, today)
  if ((time && !isValidTime(time)) || (end && !isValidTime(end))) throw new Problem('time and end must be 24-hour, like 16:00.')
  const title = given(c.title) ? asTitle(String(c.title)).slice(0, MAX_TITLE) : null
  const on = (d, t) => `${sayDay(d, today)}${t ? ` at ${sayTime(t)}` : ''}`
  const notes = given(c.notes)?.slice(0, 2000) ?? null
  const lastDay = given(c.last_day)
  if (lastDay && !isValidDateKey(lastDay)) throw new Problem('last_day must be a real date, like 2027-03-05.')
  const project = projectIn(c.project, data)
  const steps = Array.isArray(c.steps) ? c.steps.map((s) => asTitle(String(s))).filter(Boolean).slice(0, 50) : []
  if (c.priority && !PRIORITIES.some((p) => p.id === c.priority)) throw new Problem(`priority must be one of: ${PRIORITIES.map((p) => p.id).join(', ')}.`)
  const extras = [project && `in ${project.name}`, c.priority && `${c.priority} priority`, steps.length && `with ${listed(steps)}`, notes && `with a note`].filter(Boolean)
  const forTask = () => { if (project || steps.length || c.priority) throw new Problem('project, steps and priority are only for tasks.') }

  if (!given(c.id)) {
    if (!title || !day) throw new Problem('Something new needs a title and a day.')
    const repeat = c.repeat ? REPEATS[c.repeat] : null
    if (c.repeat && !repeat) throw new Problem(`repeat must be one of: ${Object.keys(REPEATS).join(', ')}.`)
    const often = c.repeat ? `, ${c.repeat === 'weekdays' ? 'every weekday' : c.repeat}` : ''
    if (c.kind === 'event') {
      if (end && (!time || end <= time)) throw new Problem('end needs a start time before it.')
      forTask()
      if (lastDay && lastDay < day) throw new Problem('last_day must be after day.')
      const event = createEvent({ title, date: day, endDate: lastDay, time, endTime: end ?? (time && c.minutes > 0 ? later(time, c.minutes) : null), repeat, notes: notes ?? '' }, now)
      return { data: { ...data, calendar: { ...calendarOf(data), events: [...calendarOf(data).events, event] } }, words: `Added ${title} to the calendar ${on(day, time)}${event.endDate ? ` until ${sayDay(event.endDate, today).replace(/^on /, '')}` : ''}${often}${notes ? ', with a note' : ''}`, item: { kind: 'event', id: event.id } }
    }
    if (c.repeat === 'weekdays') throw new Problem('Tasks can’t repeat on weekdays only. Make it an event.')
    const minutes = c.minutes > 0 ? Math.round(c.minutes) : time && end && end > time ? toMinutes(end) - toMinutes(time) : null
    const task = createTask({ title, dueDate: day, time, duration: minutes, repeat, category: data.settings?.defaultCategory, notes: notes ?? '', projectId: project?.id, ...(c.priority && { priority: c.priority }), subtasks: steps.map((s) => ({ title: s })) }, now)
    return { data: { ...data, tasks: [...data.tasks, task] }, words: `Added ${title} ${on(day, time)}${often}${extras.length ? `, ${extras.join(', ')}` : ''}`, item: { kind: 'task', id: task.id } }
  }

  const item = find(c.id)
  const did = []
  if (c.delete) {
    const x = listOf(data, item.kind).find((i) => i[keyOf(item.kind)] === item.id)
    if (!x) throw new Problem('That one is already gone.')
    if (item.kind === 'event' && x.repeat && given(c.occurrence)) return changeRepeating(data, x, c, { today, now })
    const what = item.kind === 'task' || item.kind === 'event' ? x.title : `The ${TRASH_KINDS[item.kind].label.toLowerCase()} ${TRASH_KINDS[item.kind].name(x)}`
    return { data: putInTrash(data, takeOut(data, item.kind, item.id), item.kind, now.toISOString()), words: `${what} goes to the Trash${x.repeat ? ', with every later time it repeats' : ''}`, item }
  }
  if (item.kind !== 'task' && item.kind !== 'event') throw new Problem('Only tasks and events can be changed like this. Use save_item, save_recipe, save_trip or save_money for that one.')
  if (item.kind === 'task') {
    let { tasks } = data
    const was = tasks.find((t) => t.id === item.id)
    if (title && title !== was.title) {
      tasks = tasks.map((t) => (t.id === item.id ? { ...t, title, updatedAt: now.toISOString() } : t))
      did.push(`is now called ${title}`)
    }
    const to = day ?? (time ? (was.dueDate && was.dueDate >= today ? was.dueDate : today) : null)
    const minutes = end && (time ?? was.time) && end > (time ?? was.time) ? toMinutes(end) - toMinutes(time ?? was.time) : c.minutes > 0 ? Math.round(c.minutes) : null
    if (to || minutes) {
      if (!isOpen(was)) throw new Problem(`${was.title} is already finished.`)
      const next = rescheduleTask(tasks, item.id, to ?? was.dueDate, { ...(time ? { time } : {}), ...(minutes ? { duration: minutes } : {}) }, now)
      const after = next.find((t) => t.id === item.id)
      if (after.dueDate !== was.dueDate || after.time !== was.time) did.push(`is now ${on(after.dueDate, after.time)}`)
      else if (after.duration !== was.duration) did.push(`now takes ${after.duration} minutes`)
      tasks = next
    }
    if (typeof c.done === 'boolean' && c.done !== !isOpen(was)) {
      if (was.status === 'cancelled') throw new Problem(`${was.title} was cancelled.`)
      const ids = new Set(tasks.map((t) => t.id))
      tasks = toggleTaskCompletion(tasks, item.id, today, now)
      const copy = tasks.find((t) => !ids.has(t.id))
      did.push(c.done ? `is done${copy ? `, and the next one is ${on(copy.dueDate)}` : ''}` : 'is open again')
    }
    const now0 = tasks.find((t) => t.id === item.id)
    const more = {}
    if (project && project.id !== now0.projectId) more.projectId = project.id
    if (c.priority && c.priority !== now0.priority) more.priority = c.priority
    const fresh = steps.filter((s) => !now0.subtasks?.some((x) => simplify(x.title) === simplify(s)))
    if (fresh.length) more.subtasks = normalizeSubtasks([...(now0.subtasks ?? []), ...fresh.map((title) => ({ title }))])
    if (notes) more.notes = below(now0.notes, notes)
    if (c.repeat) {
      const repeat = REPEATS[c.repeat]
      if (!repeat || repeat.weekdays || now0.repeat || !now0.dueDate) throw new Problem('repeat only works for a task with a day that doesn’t repeat yet, and not on weekdays only.')
      more.repeat = withAnchor(repeat, now0.dueDate)
    }
    if (Object.keys(more).length) {
      tasks = tasks.map((t) => (t.id === item.id ? { ...t, ...more, updatedAt: now.toISOString() } : t))
      did.push(...[more.projectId && `is in ${project.name}`, more.priority && `is ${more.priority} priority`, fresh.length && `has ${listed(fresh)} as steps`, notes && 'has the note', more.repeat && `repeats ${c.repeat}`].filter(Boolean))
    }
    if (!did.length) throw new Problem('It is already like that, so nothing would change.')
    return { data: { ...data, tasks }, words: `${was.title} ${did.join(', and ')}`, item }
  }
  if (typeof c.done === 'boolean') throw new Problem('Only a task can be finished.')
  const was = calendarOf(data).events.find((e) => e.id === item.id)
  forTask()
  if (was.repeat && (day || time || end || given(c.occurrence))) return changeRepeating(data, was, c, { day, time, end, title, today, now })
  if (c.repeat && (was.repeat || !REPEATS[c.repeat])) throw new Problem('repeat only works for something that doesn’t repeat yet.')
  if (lastDay && lastDay < (day ?? was.date)) throw new Problem('last_day must be after day.')
  const at = time ?? was.time
  const length = was.time && was.endTime ? toMinutes(was.endTime) - toMinutes(was.time) : c.minutes > 0 ? c.minutes : 0
  if (end && (!at || end <= at)) throw new Problem('end needs a start time before it.')
  const after = updateEvent(was, { ...(title ? { title } : {}), date: day ?? was.date, endDate: lastDay ?? (was.endDate && day ? addDays(day, daysBetween(was.date, was.endDate)) : was.endDate), ...(notes ? { notes: below(was.notes, notes) } : {}), ...(c.repeat ? { repeat: REPEATS[c.repeat] } : {}), time: at, endTime: end ?? (time && time !== was.time ? (length > 0 ? later(time, length) : null) : was.endTime) }, now)
  if (after.title !== was.title) did.push(`is now called ${after.title}`)
  if (after.date !== was.date || after.time !== was.time) did.push(`is now ${on(after.date, after.time)}`)
  else if (after.endTime !== was.endTime) did.push(`now ends at ${sayTime(after.endTime)}`)
  if (after.endDate !== was.endDate) did.push(`lasts until ${sayDay(after.endDate, today).replace(/^on /, '')}`)
  if (notes) did.push('has the note')
  if (c.repeat) did.push(`repeats ${c.repeat}`)
  if (!did.length) throw new Problem('It is already like that, so nothing would change.')
  return { data: { ...data, calendar: { ...calendarOf(data), events: calendarOf(data).events.map((e) => (e.id === item.id ? after : e)) } }, words: `${was.title} ${did.join(', and ')}`, item }
}

// ---------- The tools ----------

const text = (description) => ({ type: 'string', ...(description ? { description } : {}) })
const DAY = text('YYYY-MM-DD')
const CHANGE = {
  id: text('The id of something you looked up. Leave it out to add something new.'),
  kind: { type: 'string', enum: ['task', 'event'], description: 'For something new: a task is a thing to get done, an event is an appointment or plan with others.' },
  title: text(),
  day: DAY,
  last_day: text('YYYY-MM-DD, for an event of several days'),
  time: text('24-hour HH:MM'),
  end: text('24-hour HH:MM'),
  minutes: { type: 'number', description: 'How long it takes, instead of end' },
  repeat: { type: 'string', enum: Object.keys(REPEATS), description: 'Only for something that doesn’t repeat yet' },
  notes: text('Goes below any notes it has'),
  project: text('For a task: the project it belongs to, by name'),
  steps: { type: 'array', items: { type: 'string' }, description: 'For a task: smaller steps to add' },
  priority: { type: 'string', enum: PRIORITIES.map((p) => p.id), description: 'For a task' },
  done: { type: 'boolean', description: 'true finishes a task, false opens it again' },
}
const REPEATING = {
  occurrence: text('For an event that repeats: the day of the one they mean, as it is now, YYYY-MM-DD'),
  from_then_on: { type: 'boolean', description: 'With occurrence. true: that one and all after it. Left out: only that one' },
}
const DELETE = { delete: { type: 'boolean', description: 'true puts it in the Trash. Anything with an id can go. Give only the id with it, and occurrence for one time of an event that repeats.' } }
const shape = (properties = {}, required = []) => ({ type: 'object', properties, required })

/**
 * The tools for one question.
 * data, now, places, last: as in commands.js. allow: { money, health, notes, calendar, remove }, all off unless true.
 * overheard: said while it kept listening. readGoogle(from, to): what's in Google Calendar, { events, why }.
 * Returns { tools: [{ name, description, input_schema }], run(name, input) → { text, wrong }, fromWeb(), result() }.
 */
export function makeDesk({ data, now, places = [], last = null, allow = {}, overheard = false, readGoogle = null, learn = false, papers = null }) {
  const today = todayKey(now)
  let copy = data // the planner with this question's changes in it
  let direct = 0
  const did = [] // what was changed, in words
  const sent = [] // what Claude was given: [what it looked at, the text]
  const out = { offer: null, cook: undefined, go: null, undo: false, quiet: false }
  let outside = false // it has read the web or their papers for this question, and others may have written those
  // Google's events are looked at like your own, but have no id, so nothing can be tried on them.
  let theirs = []
  let noGoogle = null
  const withGoogle = async (from, to) => {
    if (!allow.calendar || !readGoogle) return
    const { events, why } = await readGoogle(from, to)
    noGoogle = why ?? null
    const have = new Set(theirs.map((e) => e.id))
    theirs = [...theirs, ...events.filter((e) => !have.has(e.id) && (allow.money || !e.money))]
  }
  const view = () => seen(theirs.length ? { ...copy, calendar: { ...calendarOf(copy), events: [...calendarOf(copy).events, ...theirs] } } : copy, allow)
  const about = () => (noGoogle ? { google_calendar: noGoogle } : {})

  // Claude gets short ids ("t3"), which are cheaper to send and harder to copy wrong than the real ones.
  const short = new Map()
  const real = new Map()
  const idOf = (kind, id) => {
    const key = `${kind}:${id}`
    if (!short.has(key)) {
      const s = `${kind[0]}${short.size + 1}`
      short.set(key, s)
      real.set(s, { kind, id })
    }
    return short.get(key)
  }
  const find = (id) => {
    const item = real.get(String(id).trim())
    if (!item || !listOf(copy, item.kind).some((x) => x[keyOf(item.kind)] === item.id)) throw new Problem(`There is nothing with the id ${id}. Look it up first.`)
    return item
  }

  /** An id for something that can be changed, or only deleted when that's allowed. */
  const goId = (kind, id) => (SAVED_KINDS.includes(kind) || kind === 'bill' || kind === 'transaction' || (allow.remove && CAN_GO(allow).includes(kind)) ? idOf(kind, id) : undefined)
  const written = (s) => (allow.notes && (allow.money || !aboutMoney({ title: s ?? '' })) ? s : null)
  const steps = (t) => (allow.notes ? filled({ notes: written(t.notes), steps: t.subtasks?.map((s) => `${s.title}${s.done ? ' (done)' : ''}`) }) : {})
  const taskFor = (t) => ({ id: idOf('task', t.id), kind: 'task', title: t.title, ...(t.time ? { time: sayTime(t.time) } : {}), ...(t.duration ? { minutes: t.duration } : {}), ...(isOpen(t) ? {} : { done: true }), ...(t.repeat ? { repeats: describeRepeat(t.repeat).toLowerCase() } : {}), ...steps(t) })
  const eventFor = (e) => ({ ...(e.google ? { only_in: 'Google Calendar' } : { id: idOf('event', e.id) }), kind: 'event', title: e.title, ...(e.time ? { time: sayTime(e.time) } : {}), ...(e.endTime ? { until: sayTime(e.endTime) } : {}), ...(e.endDate ? { lasts_until: e.endDate } : {}), ...(e.repeat ? { repeats: repeatText(e.repeat, e.date).toLowerCase() } : {}) })
  const kitchen = () => view().recipes ?? normalizeRecipes(null)
  const recipeFor = (r) => ({ recipe: r.name, ...(r.totalMin ? { minutes: r.totalMin } : {}), ingredients: r.ingredients.filter((l) => !isHeading(l)), steps: r.steps.filter((l) => !isHeading(l)) })
  const listNow = () => kitchen().grocery.filter((g) => !g.done).map((g) => g.text)

  const make = (next, words) => {
    copy = next
    did.push(words)
  }
  const oneMore = ({ harmless = false } = {}) => {
    if (outside && !harmless) throw new Problem('After looking at the web or in their papers, nothing is changed without their yes. For tasks and events use propose_changes, and save_item, save_recipe and save_trip ask by themselves; for anything else, ask them to say it to you by itself.')
    if (direct >= MOST_DIRECT) throw new Problem('That would be a third change at once. Use propose_changes for the rest, so they can say yes first.')
    direct++
  }

  const read = new Map() // mark → the passage of a paper it was given

  // What waits for a yes, by which tool: offering the same again takes the place of it. { lines, apply(data) → data }
  const waiting = new Map()
  const wait = (key, lines, apply, said = lines.map(quiet)) => {
    if (out.offer) throw new Problem('The planner is already asking them something in this answer. Do this once they have answered.')
    waiting.set(key, { lines, said, apply })
    return { shown: lines, saved: false, next: 'It waits for their yes. Now ask them in your own words, and stop.' }
  }
  /** Save one thing: at once, or after a yes when it brings a lot, comes from the web or their papers, or is one too many. */
  const keep = (kind, input) => {
    const id = given(input.id) ? find(input.id) : null
    if (id && !SAVED_KINDS.includes(id.kind)) throw new Problem('That id is of something else. For tasks and events use change.')
    const as = id ? { bucket: 'bucket list', date: 'important date', moment: 'life moment' }[id.kind] ?? id.kind : kind
    if (id && (kind === 'recipe' || kind === 'trip' || as === 'recipe' || as === 'trip') && kind !== as) throw new Problem(`That is a ${as}.`)
    const how = { id: id?.id ?? null, now, today }
    const done = saveThing(copy, as, input, how)
    if (outside || direct >= MOST_DIRECT || done.more > MOST_DIRECT) return wait(`${as} ${given(input.id) ?? simplify(String(input.name ?? input.about ?? ''))}`, [done.words], (d) => saveThing(d, as, input, how).data)
    direct++
    make(done.data, done.words)
    const newId = SAVED_KINDS.includes(done.item.kind) || allow.notes ? idOf(done.item.kind, done.item.id) : null
    return { saved: done.words, ...(newId ? { id: newId } : {}) }
  }

  const TOOLS = {
    look_at_days: {
      label: ({ from, to }) => `Your days, ${from === to || !to ? from : `${from} to ${to}`}`,
      description: `Everything planned from one day to another (at most ${MOST_DAYS} days): tasks, events, important dates, study, meals and trips. With today in it, also what is late and today's habits. Use it before saying anything about a day.`,
      input_schema: shape({ from: DAY, to: DAY }, ['from']),
      async run({ from, to = from }) {
        if (!isValidDateKey(from) || !isValidDateKey(to) || to < from) throw new Problem('from and to must be days like 2027-03-05, in order.')
        const end = daysBetween(from, to) >= MOST_DAYS ? addDays(from, MOST_DAYS - 1) : to
        await withGoogle(from, end)
        const d = view()
        const planned = getPlannerDays(d.tasks, from, end, today)
        const items = eventItems(d.calendar, from, end)
        const events = new Map(calendarOf(d).events.map((e) => [e.id, e]))
        const dates = datesByDay(datesNow(d.dates ?? [], today), from, end)
        const af = d.airforce?.start ? carryOver(d.airforce) : null
        const plan = af ? schedule(af, today) : null
        const k = kitchen()
        const names = new Map(k.items.map((r) => [r.id, r]))
        const days = Object.entries(planned).map(([day, { tasks, previews }]) => {
          const cells = daysBetween(today, day) >= 0 && daysBetween(today, day) < 7 ? k.plan[DAYS[weekdayIndex(day)].id] : null
          const meals = cells ? Object.fromEntries(MEALS.map((m) => [m.id, cellLabel(cells[m.id], names)]).filter(([, v]) => v)) : {}
          const study = (plan?.days.get(day) ?? []).filter((e) => e.type === 'study' || allow.health).map((e) => `${homeName(e)}${e.done ? ' (done)' : ''}`)
          const trip = nextTrip(d.travel?.trips ?? [], day)
          return {
            day,
            weekday: weekday(day),
            plans: [
              ...(items[day] ?? []).filter((i) => allow.money || !i.money).map((i) => ({ ...eventFor(events.get(i.own)), ...(i.at ? {} : { time: undefined, until: undefined }) })),
              ...tasks.map(taskFor),
              ...previews.map((p) => ({ title: p.task.title, kind: 'a later repeat of a task' })),
              ...(dates[day] ?? []).map((x) => ({ title: x.title, kind: 'important date' })),
            ],
            ...(study.length ? { study } : {}),
            ...(Object.keys(meals).length ? { meals } : {}),
            ...(trip && trip.startDate <= day ? { trip: trip.name } : {}),
          }
        })
        const withToday = from <= today && end >= today
        const late = withToday ? d.tasks.filter((t) => isOpen(t) && t.dueDate && t.dueDate < today).sort(compareTasks) : []
        return {
          days,
          ...(late.length ? { late: late.map((t) => ({ ...taskFor(t), was_due: t.dueDate })) } : {}),
          ...(withToday && d.habits?.length ? { habits_today: d.habits.filter((h) => !h.archived).map((h) => { const p = habitProgress(h, today); return { habit: h.name, done: p.done, target: p.target, each: h.period } }) } : {}),
          ...(end < to ? { note: `Only the first ${MOST_DAYS} days are here.` } : {}),
          ...about(),
        }
      },
    },
    find: {
      label: ({ words }) => `Anything about “${words}”`,
      description: 'Searches by words: tasks, events, important dates, recipes (with ingredients and steps), groceries, books, trips, projects, habits, routines and the bucket list. Use it to get the id of something when you don’t know its day. Say names, not questions. “recipes”, “books”, “trips”, “projects”, “habits”, “routines”, “dates” or “bucket list” alone lists all of them.',
      input_schema: shape({ words: text() }, ['words']),
      async run({ words }) {
        const w = String(words ?? '').trim()
        if (!w) throw new Problem('Say at least one word.')
        await withGoogle(today, addDays(today, 60))
        const d = view()
        const live = (d.habits ?? []).filter((h) => !h.archived)
        const all = { recipe: kitchen().items.map((r) => r.name), book: (d.books?.items ?? []).map((b) => `${b.title} (${b.status})`), trip: (d.travel?.trips ?? []).map((t) => t.name), project: (d.projects ?? []).map((p) => `${p.name}${p.completed ? ' (finished)' : ''}`), habit: live.map((h) => h.name), routine: (d.routines ?? []).map((r) => r.name), 'bucket list': (d.travel?.bucket ?? []).map((x) => `${x.title}${x.status === 'done' ? ' (done)' : ''}`), date: datesNow(d.dates ?? [], today).filter((x) => !x.done).map((x) => `${x.title}, ${x.date}`) }[w.toLowerCase().replace(/^(all )?(my )?/, '').replace(/s$/, '')]
        if (all) return { all: all.slice(0, MOST_LISTED), ...(all.length > MOST_LISTED ? { more: all.length - MOST_LISTED } : {}) }
        const open = [
          ...d.tasks.filter((t) => isOpen(t) || t.closedOn >= addDays(today, -14)).map((t) => ({ name: t.title, get: () => ({ ...taskFor(t), day: t.dueDate ?? 'no date', ...(t.dueDate ? { weekday: weekday(t.dueDate) } : {}) }) })),
          ...calendarOf(d).events.filter((e) => e.repeat || (e.endDate ?? e.date) >= today).map((e) => ({ name: e.title, get: () => ({ ...eventFor(e), day: e.date, weekday: weekday(e.date) }) })),
          ...datesNow(d.dates ?? [], today).filter((x) => !x.done).map((x) => ({ name: x.title, get: () => ({ id: goId('date', x.id), kind: 'important date', title: x.title, day: x.date }) })),
          ...(d.books?.items ?? []).map((b) => ({ name: `${b.title} ${b.author ?? ''}`, get: () => ({ id: goId('book', b.id), kind: 'book', title: b.title, by: b.author || undefined, status: b.status, percent: b.progress ?? undefined }) })),
          ...(d.travel?.trips ?? []).filter((t) => t.status !== 'cancelled').map((t) => ({ name: `${t.name} trip`, get: () => ({ id: goId('trip', t.id), kind: 'trip', ...tripFor(t, allow, written) }) })),
          ...(d.projects ?? []).map((p) => ({ name: p.name, get: () => { const n = projectProgress(d.tasks, p.id); return filled({ id: goId('project', p.id), kind: 'project', name: p.name, about: allow.notes ? p.description : null, finished: p.completed, by: p.targetDate, tasks_done: n.done, tasks: n.total, open_tasks: d.tasks.filter((t) => t.projectId === p.id && isOpen(t)).sort(compareTasks).slice(0, 20).map((t) => ({ ...taskFor(t), day: t.dueDate ?? 'no date' })) }) } })),
          ...live.map((h) => ({ name: h.name, get: () => { const p = habitProgress(h, today); return { id: goId('habit', h.id), kind: 'habit', habit: h.name, done: p.done, target: p.target, each: h.period } } })),
          ...(d.routines ?? []).map((r) => ({ name: r.name, get: () => ({ id: goId('routine', r.id), kind: 'routine', name: r.name, when: describeDays(r.days), steps: r.steps.map((s) => s.title) }) })),
          ...(d.travel?.bucket ?? []).map((x) => ({ name: x.title, get: () => filled({ id: goId('bucket', x.id), kind: 'bucket list', name: x.title, status: x.status, category: x.category, where: x.location, note: written(x.notes) }) })),
          ...kitchen().grocery.filter((g) => !g.done).map((g) => ({ name: g.text, get: () => ({ kind: 'on the grocery list', item: g.text }) })),
          ...kitchen().items.map((r) => ({ name: r.name, recipe: true, get: () => ({ id: goId('recipe', r.id), ...recipeFor(r) }) })),
        ]
        // The best matches, or else anything that has one of the words.
        let found = matching(w, open)
        if (!found.length) {
          const parts = simplify(w).split(/\W+/).filter((x) => x.length > 2)
          found = open.filter((x) => parts.some((p) => simplify(x.name).includes(p)))
        }
        const recipes = found.filter((x) => x.recipe)
        // A few recipes in full, the rest only by name.
        const show = (x) => (x.recipe && recipes.length > 2 ? { recipe: x.name } : x.get())
        return found.length ? { found: found.slice(0, MOST_FOUND).map(show), ...(found.length > MOST_FOUND ? { more: found.length - MOST_FOUND } : {}), ...about() } : { found: [], note: 'Nothing by that name.', ...about() }
      },
    },
    change: {
      label: () => 'One change',
      description: 'Adds one task or event, or moves, renames, finishes or reopens one. The planner says what it overlaps. For more than two changes, or to move something that repeats, use propose_changes.',
      input_schema: shape(CHANGE),
      run(c) {
        if (c.delete) throw new Problem('Deleting always waits for their yes. Use propose_changes.')
        const id = given(c.id)
        const item = id ? find(id) : null
        const was = item?.kind === 'task' ? copy.tasks.find((t) => t.id === item.id) : null
        const event = item?.kind === 'event' ? calendarOf(copy).events.find((e) => e.id === item.id) : null
        if (event?.repeat && (given(c.day) || given(c.time) || given(c.end))) throw new Problem('That one repeats. Use propose_changes, with occurrence, and say whether it is only that one or all after it too.')
        if (was?.repeat && given(c.day) && c.day !== was.dueDate) throw new Problem('That one repeats, so all the later ones move along with it. Use propose_changes and say so.')
        const done = changeOne(copy, c, { find, today, now })
        oneMore()
        make(done.data, done.words)
        return { changed: done.words, ...(overlaps(done) ?? {}) }
      },
    },
    propose_changes: {
      label: () => 'Changes to offer you',
      description: `Shows several changes with a Yes and a No button. Nothing changes until they say yes, and then the planner makes them by itself: you never need to repeat them.${allow.remove ? ' It is also the only way to delete something.' : ''} After this, ask the question in your own words and stop.`,
      input_schema: shape({ changes: { type: 'array', items: shape({ ...CHANGE, ...REPEATING, ...(allow.remove && DELETE) }) } }, ['changes']),
      run({ changes }) {
        if (!Array.isArray(changes) || !changes.length) throw new Problem('changes must be a list with at least one change in it.')
        if (!allow.remove && changes.some((c) => c.delete)) throw new Problem('Deleting is switched off for you.')
        const all = (d) => changes.reduce(({ data: x, lines }, c) => { const one = changeOne(x, c, { find, today, now }); return { data: one.data, lines: [...lines, one.words] } }, { data: d, lines: [] })
        const { lines } = all(copy) // they have to be possible before they're offered
        return { ...wait('changes', lines, (d) => all(d).data), changed: false }
      },
    },
    save_item: {
      label: ({ kind, name }) => `Saving ${[kind, given(name) && `“${name}”`].filter(Boolean).join(' ')}`,
      description: `Adds a ${ITEM_KINDS.join(', ')}, or changes one by its id. Give only what they said or agreed to; what you leave out stays as it is. For recipes and trips there are save_recipe and save_trip. A birthday or deadline is an important date; something to do in life one day is bucket list; something that already happened and matters is a life moment. A habit counts up to a goal, so it can’t hold a limit: for “two coffees at most” make a habit to tick once a day, like “Two coffees or fewer”, and say so.`,
      input_schema: shape(
        {
          id: text('To change one you looked up'),
          kind: { type: 'string', enum: ITEM_KINDS, description: 'For something new' },
          name: text('Its name or title. With an id: only for a new name'),
          about: text('Notes, a description, or the words of a note. Goes below what is there'),
          day: text('YYYY-MM-DD: when a project should be finished, the important date, when a moment happened, or when a book was finished'),
          last_day: text('YYYY-MM-DD, for an important date of several days'),
          yearly: { type: 'boolean', description: 'An important date that comes back every year, like a birthday' },
          remind_days: { type: 'number', description: 'How many days before an important date to remind them' },
          steps: { type: 'array', items: { type: 'string' }, description: 'A routine’s steps, all of them in order; or tasks to add to a project' },
          days: { type: 'array', items: { type: 'string', enum: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] }, description: 'For a routine. Every day if left out' },
          part_of_day: { type: 'string', enum: ['morning', 'afternoon', 'evening', 'any'], description: 'For a routine' },
          times: { type: 'number', description: 'For a habit: how many' },
          each: { type: 'string', enum: HABIT_PERIODS.map((p) => p.id), description: 'For a habit: a day, week or month' },
          unit: text('For a habit: what is counted, like glasses or pages'),
          author: text('For a book'),
          status: { type: 'string', enum: [...Object.keys(BOOK_STATUS), 'not started', 'in progress', 'done'], description: 'The first three are for a book, the last three for the bucket list' },
          percent: { type: 'number', description: 'How far they are in a book' },
          rating: { type: 'number', description: '1 to 5, for a finished book' },
          pages: { type: 'number', description: 'How long a book is' },
          category: text('For an important date, the bucket list or a life moment. Leave it out when unsure'),
          place: text('For the bucket list'),
          priority: { type: 'string', enum: ['high', 'medium', 'low'], description: 'For the bucket list' },
          done: { type: 'boolean', description: 'A project or bucket list item that is finished' },
        },
      ),
      run: (input) => keep(input.kind, input),
    },
    save_recipe: {
      label: ({ name }) => `Saving the recipe${given(name) ? ` “${name}”` : ''}`,
      description: 'Adds a recipe, or changes one by its id. A new one needs all its ingredients, with amounts, and its steps: write them out yourself when they ask you for a recipe, or use what they or a web page gave. ingredients and steps take the place of the old lists, so give the whole list. What you leave out stays as it is.',
      input_schema: shape({ id: text('To change one you looked up'), name: text(), meal: { type: 'string', enum: RECIPE_SECTIONS.map((s) => s.label.toLowerCase()) }, ingredients: { type: 'array', items: { type: 'string' }, description: 'One per line, like “2 cups flour”' }, steps: { type: 'array', items: { type: 'string' } }, serves: text(), prep_minutes: { type: 'number' }, cook_minutes: { type: 'number' }, summary: text('One line'), tip: text(), favorite: { type: 'boolean' }, note: text('Their own note. Goes below what is there') }),
      run: (input) => keep('recipe', input),
    },
    save_trip: {
      label: ({ name }) => `Saving the trip${given(name) ? ` “${name}”` : ''}`,
      description: 'Adds a trip, or changes one by its id. Only what they said or agreed to: never make up a booking, a date or a place to stay. plans and to_pack are added to what is there. A new from alone moves the whole trip.',
      input_schema: shape({ id: text('To change one you looked up'), name: text('Like “Lisbon in spring”'), place: text('Where to'), from: DAY, to: DAY, status: { type: 'string', enum: TRIP_STATUSES.map((s) => s.id), description: 'idea if left out for a new one' }, with: text('Who comes along'), stay: text('Where they stay'), travel_by: text(), next_step: text('What to arrange next'), about: text('Notes. Goes below what is there'), plans: { type: 'array', items: shape({ name: text(), day: DAY, time: text('Like 11:00 AM'), booked: { type: 'boolean' } }, ['name']), description: 'Things to do there' }, to_pack: { type: 'array', items: { type: 'string' } } }),
      run: (input) => keep('trip', input),
    },
    groceries: {
      label: () => 'Your grocery list',
      description: 'The grocery list. Also adds things to it, or ticks off what they got.',
      input_schema: shape({ add: { type: 'array', items: { type: 'string' } }, got: { type: 'array', items: { type: 'string' } } }),
      run({ add = [], got = [] }) {
        const have = new Set(listNow().map((x) => simplify(x)))
        const fresh = [...new Set((Array.isArray(add) ? add : []).map((x) => asTitle(String(x))).filter((x) => x && !have.has(simplify(x))))]
        const { grocery } = kitchen()
        const off = (Array.isArray(got) ? got : []).flatMap((x) => matching(String(x), grocery.filter((g) => !g.done), (g) => g.text).slice(0, 1))
        if (fresh.length || off.length) {
          oneMore({ harmless: true })
          const ids = new Set(off.map((g) => g.id))
          const list = fresh.reduce((l, x) => addGroceryItem(l, x), grocery.map((g) => (ids.has(g.id) ? { ...g, done: true } : g)))
          make({ ...copy, recipes: { ...(copy.recipes ?? normalizeRecipes(null)), grocery: list } }, [fresh.length && `Added ${fresh.join(', ')} to groceries`, off.length && `Ticked off ${off.map((g) => g.text).join(', ')}`].filter(Boolean).join(', and '))
        }
        return { ...(add.length || got.length ? { added: fresh, ticked_off: off.map((g) => g.text) } : {}), to_buy: listNow() }
      },
    },
    log_habit: {
      label: () => 'Your habits',
      description: 'Adds to one of their habits for today. Look at today first for the names.',
      input_schema: shape({ habit: text(), amount: { type: 'number', description: '1 if they didn’t say' } }, ['habit']),
      run({ habit, amount = 1 }) {
        const list = (view().habits ?? []).filter((h) => !h.archived)
        const found = matching(String(habit), list)
        if (found.length !== 1) throw new Problem(`Which habit? They have: ${list.map((h) => h.name).join(', ') || 'none'}.`)
        const n = Number(amount)
        if (!(n > 0)) throw new Problem('amount must be more than zero.')
        oneMore()
        const after = logHabit(found[0], today, n, today)
        const p = habitProgress(after, today)
        make({ ...copy, habits: copy.habits.map((h) => (h.id === after.id ? after : h)) }, `${after.name}: ${p.done} of ${p.target}`)
        return { habit: after.name, done: p.done, target: p.target }
      },
    },
    planner_command: {
      label: ({ words }) => `The planner’s own answer to “${words}”`,
      description: `Everything else the planner does, by its own fixed commands. Put what they want into one plain sentence like the examples, with real names. What it answers is always right: use its numbers as they are. If it asks something back, they get the buttons for it: pass the question on and stop.\nExamples:\n${usable(allow).flatMap((c) => c.examples.map((x) => `- ${x}`)).join('\n')}`,
      input_schema: shape({ words: text() }, ['words']),
      async run({ words }) {
        const w = String(words ?? '')
        if (/\bfree\b|\bopen\b/i.test(w)) await withGoogle(today, addDays(today, 14))
        if (!allow.health && WORKOUT.test(w)) throw new Problem('Health and workouts are switched off for you.')
        const said = answer(w, { data: view(), now, places, name: '', parts: [], last: null, choices: null, reply: null, it: null, cook: null })
        if (!allow.money && isMoney(said.id)) throw new Problem('Money is switched off for you.')
        if (!said.id || !(said.id === 'which-day' || usable(allow).some((c) => c.id === said.id))) throw new Problem('The planner doesn’t understand that. Say it like one of the examples, or use another tool.')
        if (said.change) {
          oneMore()
          const lines = said.show.join(' ')
          make(said.change.make(copy), lines.replace(/^(Done|Well done|Very good|Congratulations)\. (?=.)/, '').replace(/\.$/, ''))
        }
        if (said.cook !== undefined) out.cook = said.cook
        const choices = said.choices?.filter((c) => c.run) ?? []
        if ((choices.length || said.reply) && waiting.size) throw new Problem('Something already waits for their yes in this answer. Do this once they have answered.')
        if (choices.length || said.reply) out.offer = { choices: choices.length ? choices : null, reply: said.reply ?? null, ...(said.panel ? { panel: said.panel } : {}) }
        const groups = said.panel?.groups ?? (said.panel ? [said.panel] : [])
        return { answer: said.show.join(' '), ...(groups.length ? { details: groups.flatMap((g) => g.rows.map((r) => r.filter(Boolean).join(': '))).slice(0, 40) } : {}), ...(said.change ? { changed: true } : {}), ...(said.id === 'free' ? about() : {}), ...(choices.length ? { buttons_shown: choices.map((c) => c.label) } : {}) }
      },
    },
    ...(allow.notes && {
      read_notes: {
        label: ({ words, from, to }) => `Your notes and journal${words ? ` about “${words}”` : ''}${from || to ? `, ${from ?? 'the start'} to ${to ?? today}` : ''}`,
        description: 'Their notes, life moments and year reviews. With words or days, the closest ones in full; with neither, only the names of the newest.',
        input_schema: shape({ words: text('A few words to look for'), from: DAY, to: DAY }),
        run({ words, from, to }) {
          if ([from, to].some((x) => given(x) && !isValidDateKey(x))) throw new Problem('from and to must be days like 2027-03-05.')
          const d = view()
          const kept = copy.notes.length + (copy.moments?.length ?? 0) - d.notes.length - (d.moments?.length ?? 0)
          return { ...readNotes(d, { words: String(words ?? '').trim(), from: given(from), to: given(to) }, (kind, id) => (kind === 'note' ? idOf(kind, id) : goId(kind, id))), ...(kept ? { left_out_about_money: kept } : {}) }
        },
      },
      add_to_note: {
        label: () => 'Adding to a note',
        description: 'Adds words at the end of one of their notes. Read it first for its id. For a new note, use planner_command.',
        input_schema: shape({ id: text(), words: text() }, ['id', 'words']),
        run({ id, words }) {
          const item = find(id)
          const more = String(words).trim()
          if (item.kind !== 'note' || !more) throw new Problem('That needs the id of a note, and words to add.')
          oneMore()
          const note = copy.notes.find((n) => n.id === item.id)
          make({ ...copy, notes: copy.notes.map((n) => (n.id === item.id ? { ...n, body: `${n.body.trimEnd()}${n.body.trim() ? '\n' : ''}${more}`, updatedAt: now.toISOString() } : n)) }, `Added to the note ${noteTitle(note)}: ${more.slice(0, MAX_TITLE)}`)
          return { added: more, to: noteTitle(note) }
        },
      },
    }),
    ...(allow.money && {
      spending: {
        label: ({ from, to, words }) => `Your spending, ${from} to ${to}${words ? `, “${words}”` : ''}`,
        description: 'What was spent and came in between two days, by category, next to the same time before it, with the transactions (or the biggest, when there are many). With words, only those at a place, in a category or on an account. The sums are already done: use them as they are. For a question about a month, ask for the whole month.',
        input_schema: shape({ from: DAY, to: DAY, words: text('A place, category or account') }, ['from', 'to']),
        run({ from, to, words }) {
          const wrong = wrongDays({ from, to })
          if (wrong) throw new Problem(wrong)
          return readSpending({ data: view(), now }, { from, to, words: String(words ?? '').trim() }, goId)
        },
      },
      money_now: {
        label: () => 'Your accounts, debts, goals, bills and budget',
        description: 'Where their money stands: every account, net worth, debts, goals, bills, the next payday, and the budget of one month.',
        input_schema: shape({ month: text('YYYY-MM, for the budget. This month if left out') }),
        run({ month }) {
          const m = given(month) ?? today.slice(0, 7)
          if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(m)) throw new Problem('month must be like 2027-03.')
          return readMoney({ data: view(), now, today }, { month: m }, goId)
        },
      },
      save_money: {
        label: () => 'Money to save',
        description: `Adds or changes money in the planner: bills, subscriptions, spending, income, a move between their accounts, savings goals, the budget, and account balances. It is only written down: no money is ever sent. It always shows everything with a Yes and a No button and saves nothing before their yes, so put all they said into one call, then ask and stop. Never guess an amount or a day: ask. For one purchase or for paying a bill, planner_command with “I spent $14 at Joe’s Diner” or “I paid the rent” is quicker.
- bill or subscription: name, amount, day it is due next, repeat, autopay, category. With an id from money_now, only what changes. cancelled: true ends a subscription.
- spending: name of the place, amount, day, category, account. With an id from spending, it puts that one right.
- income: name of who it is from, amount, day, account it went into.
- move: amount, account it left, to_account. Paying off a credit card is a move to the card.
- goal: name, amount to reach, month, each_month, account it is kept in. The same name changes that goal.
- add to goal: name, amount put toward it.
- budget: name of the category, amount a month, month. A name they don’t have yet makes a new category.
- account: name, and amount as its balance now, or for a card or loan what is owed. With type, it is a new one.`,
        input_schema: shape(
          {
            items: {
              type: 'array',
              items: shape(
                {
                  id: text('Of a bill or transaction you looked up, to change it'),
                  kind: { type: 'string', enum: MONEY_KINDS },
                  name: text(),
                  amount: { type: 'number', description: 'Dollars' },
                  day: DAY,
                  month: text('YYYY-MM, for a goal or the budget'),
                  repeat: { type: 'string', enum: Object.keys(BILL_REPEATS), description: 'For a bill' },
                  autopay: { type: 'boolean' },
                  cancelled: { type: 'boolean' },
                  category: text('One of theirs. Leave it out when unsure: the planner knows their usual places'),
                  account: text('One of theirs, by name'),
                  to_account: text('One of theirs, by name'),
                  each_month: { type: 'number', description: 'For a goal' },
                  type: { type: 'string', enum: ACCOUNT_TYPES, description: 'For a new account' },
                  note: text(),
                },
                ['kind'],
              ),
            },
          },
          ['items'],
        ),
        run({ items }) {
          if (!Array.isArray(items) || !items.length) throw new Problem('items must be a list with at least one in it.')
          const found = items.map((i) => (given(i?.id) ? find(i.id) : null))
          const all = (d) => items.reduce(({ data: x, done }, i, n) => { const one = saveMoney(x, i, { item: found[n], now, today }); return { data: one.data, done: [...done, one] } }, { data: d, done: [] })
          const { done } = all(copy)
          return wait('money', done.map((x) => x.words), (d) => all(d).data, done.map((x) => x.said))
        },
      },
    }),
    ...(allow.health && {
      health_log: {
        label: ({ from, to }) => `Your health log, ${from} to ${to}`,
        description: 'Sleep, energy, weight, runs and workouts between two days, with the averages already worked out, and the workout plan.',
        input_schema: shape({ from: DAY, to: DAY }, ['from', 'to']),
        run({ from, to }) {
          const wrong = wrongDays({ from, to })
          if (wrong) throw new Problem(wrong)
          return readHealth(view().health, { from, to }, allow, goId)
        },
      },
      log_health: {
        label: () => 'Your health log',
        description: 'Writes in the health log of one day, today or before: how they slept, energy, effort, weight, a run, push-ups, sit-ups, a plank, a workout, and a note. Give only what they said, all of one day in one call; never fill in or guess a number, and ask when one is missing. A night belongs to the day they woke up: last night is today. What isn’t given stays as it was, a number takes the place of the one that was there, and a note is added to the ones there. How something felt (“my knee was sore”) is a note. Water, steps, food and the like have no place here: a habit can count them. For today’s workout, use planner_command with “I did my workout” instead.',
        input_schema: shape({ day: text('YYYY-MM-DD. Today if left out'), bedtime: text('24-hour HH:MM'), woke: text('24-hour HH:MM'), energy: { type: 'number', description: '1 to 10' }, effort: { type: 'number', description: 'How hard the training was, 1 to 10' }, pounds: { type: 'number' }, run_miles: { type: 'number' }, run_time: text('Like 27:30, minutes and seconds'), pushups: { type: 'number' }, situps: { type: 'number' }, plank_seconds: { type: 'number' }, workout_done: { type: 'boolean', description: 'Only for a day before today' }, note: text('In their own words') }),
        run(input) {
          const day = given(input.day) ?? today
          if (!isValidDateKey(day) || day > today) throw new Problem(`day must be like ${today}, and not after it.`)
          const fields = {}
          for (const [name, key, from, to] of BODY_NUMBERS) {
            if (given(input[name]) == null) continue
            const n = Number(input[name])
            if (!(n >= from && n <= to)) throw new Problem(`${name} must be from ${from} to ${to}. Nothing was saved.`)
            fields[key] = n
          }
          for (const [name, key] of [['bedtime', 'bedtime'], ['woke', 'wake']]) {
            if (!given(input[name])) continue
            if (!isValidTime(input[name])) throw new Problem(`${name} must be like 23:30. Nothing was saved.`)
            fields[key] = input[name]
          }
          if (given(input.run_time)) {
            fields.runSeconds = runTime(String(input.run_time))
            if (!fields.runSeconds) throw new Problem('run_time must be like 27:30. Nothing was saved.')
          }
          if (input.workout_done === true) {
            if (day === today) throw new Problem('For today’s workout use planner_command with “I did my workout”. Leave workout_done out here. Nothing was saved.')
            fields.workoutDone = true
          }
          const log = logBody(copy, { day, fields, note: asTitle(String(input.note ?? '').trim()) }, now)
          if (log.problem) throw new Problem(log.problem)
          if (!log.words.length) throw new Problem('There is nothing in it to save.')
          oneMore()
          make(log.make(copy), `In ${log.where}: ${log.words.join(', ')}`)
          return { saved: log.words, in: log.where, day, ...(log.replaced.length ? { took_the_place_of: log.replaced } : {}) }
        },
      },
    }),
    ...(allow.papers &&
      papers?.list.length > 0 && {
        read_papers: {
          label: ({ about, paper }) => `Your papers${paper ? `, ${paper}` : ''}: “${about}”`,
          description: 'Finds what their papers say: documents they added on this device, like a lease or an insurance policy (your instructions name them). Give the words that the paper itself would use: “at-will employment, termination” finds more than “can they fire me”. You get the closest passages, each with a mark, and they may still not answer it. If they don’t, try once more with other words, and then say that you didn’t find it.',
          input_schema: shape({ about: text('What to look for, in a few words or a sentence'), paper: text('The name of one paper, to look only in that one') }, ['about']),
          async run({ about, paper }) {
            const words = String(about ?? '').trim().slice(0, 500)
            if (!words) throw new Problem('about is empty.')
            const which = given(paper) ? matching(String(paper), papers.list) : []
            if (given(paper) && which.length !== 1) throw new Problem(`Which one? They have: ${papers.list.map((p) => p.name).join(', ')}. Or leave paper out.`)
            outside = true
            const found = await papers.search(words, { only: which[0]?.id ?? null, most: PASSAGES })
            const passages = found.map((p) => {
              const same = [...read].find(([, r]) => r.text === p.text && r.paper === p.paper && r.page === p.page)?.[0]
              const mark = same ?? `P${read.size + 1}`
              read.set(mark, p)
              return { mark, paper: p.paper, ...(p.page ? { page: p.page } : {}), text: p.text }
            })
            return passages.length ? { passages } : { passages: [], note: 'Nothing in them is close to that.' }
          },
        },
      }),
    open_page: {
      label: ({ page }) => `Opening ${page}`,
      description: 'Opens a page of the planner after your answer, and JARVIS closes. Only when they ask to see or go somewhere.',
      input_schema: shape({ page: text('Its name, like budget, calendar, recipes or settings') }, ['page']),
      run({ page }) {
        const found = findPage(simplify(String(page ?? '')).trim(), places)
        if (!found?.view) throw new Problem(`No page has exactly that name. Some are: ${places.slice(0, 40).map((p) => p.label).join(', ')}.`)
        out.go = found.view
        return { opening: found.label }
      },
    },
    undo_last: {
      label: () => 'Undo',
      description: 'Takes back the last thing you changed for them. Not together with another change.',
      input_schema: shape(),
      run() {
        if (did.length) throw new Problem('You already changed something in this answer. Undo works on its own.')
        if (!last) throw new Problem('There is nothing of yours to undo.')
        out.undo = true
        return { undone: last.hidden ? 'the last change, which you weren’t told about' : last.back, note: 'It is put back as soon as you answer. Looking it up now still shows it as it was.' }
      },
    },
    remember: {
      label: () => 'Something to remember',
      description: 'Keeps one short fact or wish they asked you to remember. You get it with every later question. Only when they ask, or say yes to your offer. Never passwords, card numbers or anything else that should stay secret.',
      input_schema: shape({ fact: text(), about: { type: 'array', items: { type: 'string', enum: ['money', 'health'] }, description: 'If it touches either of these' } }, ['fact']),
      run({ fact, about }) {
        const f = String(fact ?? '').trim()
        if (!f) throw new Problem('fact is empty.')
        oneMore()
        make(remember(copy, f, now, { about }), `Will remember: ${f}`)
        return { remembered: f }
      },
    },
    forget: {
      label: () => 'Something to forget',
      description: 'Takes one thing you remember away: a fact, or the note of an earlier conversation. Only when they ask.',
      input_schema: shape({ fact: text('Its words, as you were given them') }, ['fact']),
      run({ fact }) {
        const all = [...allowed(memoryOf(copy), allow), ...(learn ? allowed(talksOf(copy), allow) : [])]
        const found = matching(String(fact ?? ''), all, (m) => m.text)
        if (found.length !== 1) throw new Problem(found.length ? `That could be any of these: ${found.slice(0, 5).map((m) => m.text).join(' / ')}. Give the whole text of the one they mean.` : 'Nothing you remember matches that.')
        oneMore()
        make(forget(copy, [found[0].id]), `Forgot: ${found[0].text}`)
        return { forgotten: found[0].text }
      },
    },
    ...(learn && {
      look_back: {
        label: ({ about, from }) => `Earlier conversations${about ? ` about “${about}”` : from ? ` from ${from}` : ''}`,
        description: 'Finds your notes of earlier conversations with them, by a word or two or by day. For “what did we decide about …?” or “what did we talk about on Tuesday?”.',
        input_schema: shape({ about: text('One to three words'), from: text('A day, like 2027-03-05'), to: text('A day') }),
        run({ about, from, to }) {
          for (const d of [from, to]) if (given(d) && !isValidDateKey(d)) throw new Problem('from and to must be real dates, like 2027-03-05.')
          const { found, more } = lookBack(copy, { about: String(about ?? ''), from: given(from), to: given(to) }, allow)
          return found.length ? { conversations: found, ...(more ? { more_not_shown: more } : {}) } : { conversations: [], note: 'You have no note of that.' }
        },
      },
    }),
    ...(overheard && {
      stay_quiet: {
        label: () => 'Nothing',
        description: 'Say nothing. Use it when these words were clearly not meant for you, like talk with someone else or a TV.',
        input_schema: shape(),
        run() {
          out.quiet = true
          return {}
        },
      },
    }),
  }

  /** The question with a Yes and a No, for everything that waits. */
  function offered() {
    const lines = [...waiting.values()].flatMap((w) => w.lines.map((l, i) => [l, w.said[i]]))
    const all = (d) => [...waiting.values()].reduce((x, w) => w.apply(x), d)
    const run = (ctx) => {
      try {
        all(ctx.data)
      } catch {
        return { say: ['Something there has changed since, so I have left it all as it was.'] }
      }
      return { say: lines.length > MOST_TOLD ? [`Done, all ${lines.length} of them.`] : ['Done.', ...lines.map(([l, said]) => [`${l}.`, `${said}.`])], change: { make: all, back: 'That is all back as it was.' }, it: null }
    }
    return { panel: { title: 'If you say yes', rows: lines.map(([l]) => [l, '']) }, choices: yesOrNo({ yes: 'Yes', run, no: 'No', stay: 'I have changed nothing.' }), reply: null }
  }

  /** What a new or moved item runs into. */
  function overlaps({ item }) {
    const all = item.kind === 'task' ? copy.tasks : calendarOf(copy).events
    const x = all.find((i) => i.id === item.id)
    const day = x?.dueDate ?? x?.date
    if (!x?.time || !isOpen({ ...x, completed: x.completed ?? false })) return null
    const start = toMinutes(x.time)
    const end = x.endTime ? toMinutes(x.endTime) : start + (x.duration ?? (item.kind === 'event' ? 60 : SHOWN_DURATION))
    const d = view()
    const others = [
      ...calendarOf(d).events.filter((e) => e.id !== x.id && e.time && eventItems({ ...d.calendar, events: [e] }, day, day)[day]?.length).map((e) => ({ title: e.title, from: toMinutes(e.time), to: e.endTime ? toMinutes(e.endTime) : toMinutes(e.time) + 60 })),
      ...d.tasks.filter((t) => t.id !== x.id && isOpen(t) && t.dueDate === day && t.time).map((t) => ({ title: t.title, from: toMinutes(t.time), to: toMinutes(t.time) + (t.duration ?? SHOWN_DURATION) })),
    ].filter((o) => o.from < end && o.to > start)
    return others.length ? { overlaps: others.map((o) => `${o.title}, ${sayTime(toClock(o.from))} to ${sayTime(toClock(Math.min(o.to, 1439)))}`) } : null
  }

  return {
    tools: Object.entries(TOOLS).map(([name, { description, input_schema }]) => ({ name, description, input_schema })),
    /** Runs one tool. What went wrong goes back to Claude, so it can try another way or tell you. */
    async run(name, input) {
      const tool = Object.hasOwn(TOOLS, name) ? TOOLS[name] : null
      let words
      let wrong = false
      const asked = input && typeof input === 'object' ? input : {}
      try {
        if (!tool) throw new Problem('There is no such tool.')
        for (const need of tool.input_schema.required) if (asked[need] == null) throw new Problem(`"${need}" is missing.`)
        words = JSON.stringify(await tool.run(asked))
      } catch (e) {
        if (!(e instanceof Problem)) console.error(e)
        words = e instanceof Problem ? e.message : 'The planner could not do that. Nothing was changed by it.'
        wrong = true
      }
      const given = [tool ? tool.label(asked) : name, words]
      if (!sent.some((s) => s[0] === given[0] && s[1] === given[1])) sent.push(given) // the same twice is shown once
      return { text: words, wrong }
    },
    /** Claude has read web pages for this question. words: what it looked for. */
    fromWeb(words) {
      outside = true
      sent.push(['Looked up on the web', words])
    },
    /** What all of it comes to: { did, sent, read, change, offer, cook, go, undo, quiet }. */
    result() {
      const changes = changesBetween(data, copy)
      return {
        ...out,
        did,
        sent,
        read,
        change: changes.length ? { make: (d) => makeChanges(d, changes), back: 'That is all back as it was.' } : null,
        ...(waiting.size && { offer: offered() }),
      }
    },
  }
}
