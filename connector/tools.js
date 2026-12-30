// What Claude can do through the connector, and the words it gets back. Every tool works on the window
// (claudeNotes.js) with the notes still waiting added in, so Claude sees its own changes straight away.

import { eventItems } from '../src/lib/calendarEvents'
import { daysBetween, fromDateKey, isValidDateKey } from '../src/lib/dates'
import { getPlannerDays } from '../src/lib/planner'
import { describeRepeat } from '../src/lib/repeat'
import { searchWords, simplify } from '../src/lib/search'
import { compareTasks, isOpen } from '../src/lib/tasks'
import { formatDuration, formatTime } from '../src/lib/time'
import { applyNotes } from '../src/lib/claudeNotes'

const MOST_DAYS = 31
const MOST_FOUND = 25
const MOST_WAITING = 40
const FURTHEST = 400
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

/** Something Claude should tell you, or fix and try again. */
export class Refusal extends Error {}

const weekdayOf = (key) => WEEKDAYS[fromDateKey(key).getDay()]
const longDay = (key) => fromDateKey(key).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })
/** Today where you are: the connector itself runs on another clock. */
export const todayIn = (zone, now) => new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)

const taskLine = (t) => `- [${t.completed ? 'done' : 'to do'}] ${t.title}${t.time ? `, ${formatTime(t.time)}` : ''}${t.duration ? ` for ${formatDuration(t.duration)}` : ''}${t.repeat ? ` (repeats: ${describeRepeat(t.repeat).toLowerCase()})` : ''} {${t.id}}`

function eventLine(e, day) {
  const time = e.time && day === (e.start ?? e.date) ? `, ${formatTime(e.time)}${e.endTime ? ` to ${formatTime(e.endTime)}` : ''}` : ''
  return `- [calendar] ${e.title}${time}${e.repeat ? ' (repeats)' : ''} {${e.id}}`
}

function waitingLine(ctx) {
  const n = ctx.waiting.length
  return n ? `\n${n} ${n === 1 ? 'change is' : 'changes are'} waiting for the planner to be opened. ${n === 1 ? 'It is' : 'They are'} counted here, except undoing something the planner already made.` : ''
}

const DATE = { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$', description: 'YYYY-MM-DD' }
const WEEKDAY = { type: 'string', enum: WEEKDAYS, description: 'The day of the week that date falls on. Checked against the date, to catch mistakes.' }
const TIME = { type: 'string', pattern: '^([01]\\d|2[0-3]):[0-5]\\d$', description: '24-hour HH:MM' }
const TITLE = { type: 'string', minLength: 1, maxLength: 200 }
const ID = { type: 'string', minLength: 1, maxLength: 120, description: 'The code in {curly brackets} from look_at_days or find' }
const shape = (properties, required) => ({ type: 'object', properties, required, additionalProperties: false })
const READS = { readOnlyHint: true, openWorldHint: false }
const CHANGES = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false }

function checkDay(date, weekday, today) {
  if (!isValidDateKey(date)) throw new Refusal(`${date} isn't a real date.`)
  if (weekdayOf(date) !== weekday) throw new Refusal(`${date} is a ${weekdayOf(date)}, not a ${weekday}. Today is ${longDay(today)}. Check which day was meant. Nothing was changed.`)
  if (date < today) throw new Refusal(`${longDay(date)} has already passed. Today is ${longDay(today)}. Nothing was changed.`)
  if (daysBetween(today, date) > FURTHEST) throw new Refusal(`${longDay(date)} is more than a year away. Add that in the planner itself. Nothing was changed.`)
}

const findItem = ({ view }, id) => {
  const task = view.tasks.find((t) => t.id === id)
  const event = task ? null : view.calendar.events.find((e) => e.id === id)
  if (!task && !event) throw new Refusal('There is nothing with that code. Look it up again with find or look_at_days.')
  return { task, event }
}

/** Leaves a note, unless one just like it is already there. */
async function leave(ctx, note) {
  if (ctx.waiting.length >= MOST_WAITING) throw new Refusal('Too many changes are waiting. Open the planner so it can pick them up, then try again.')
  await ctx.store.addNote({ id: ctx.newId(), at: ctx.now.toISOString(), day: ctx.today, ...note })
  return 'It will be in the planner the next time the planner is opened.'
}
const when = (date, time) => `${longDay(date)}${time ? ` at ${formatTime(time)}` : ''}`
const twin = (list, day, { title, date, time }) => list.some((x) => simplify(x.title).trim() === simplify(title).trim() && x[day] === date && (x.time ?? null) === (time ?? null))

export const TOOLS = {
  look_at_days: {
    title: 'Look at days',
    description: "Shows tasks and calendar items for one day or a range of up to 31 days, plus late tasks. Also says what today's date is for the owner, so use it first when they say things like 'Tuesday' or 'tomorrow'. Leave the dates out for today.",
    inputSchema: shape({ from: DATE, to: DATE }, []),
    annotations: READS,
    run(ctx, { from = ctx.today, to = from }) {
      if (!isValidDateKey(from) || !isValidDateKey(to) || to < from) throw new Refusal('Those dates don’t make a range.')
      if (daysBetween(from, to) >= MOST_DAYS) throw new Refusal(`That is more than ${MOST_DAYS} days. Ask for a shorter range.`)
      const { today, view } = ctx
      const days = getPlannerDays(view.tasks, from, to, today)
      const items = eventItems({ ...view.calendar, categories: [] }, from, to)
      const events = new Map(view.calendar.events.map((e) => [e.id, e]))
      const out = [`Today is ${longDay(today)}.`]
      const late = view.tasks.filter((t) => isOpen(t) && t.dueDate && t.dueDate < today).sort(compareTasks)
      if (late.length && from <= today && to >= today) out.push('', 'Late:', ...late.map((t) => `${taskLine(t)} was due ${longDay(t.dueDate)}`))
      for (const [day, { tasks, previews }] of Object.entries(days)) {
        const lines = [...(items[day] ?? []).map((i) => eventLine({ ...events.get(i.own), start: i.start }, day)), ...tasks.map(taskLine), ...previews.map((p) => `- [later repeat] ${p.task.title}${p.task.time ? `, ${formatTime(p.task.time)}` : ''}`)]
        out.push('', `${longDay(day)}:`, ...(lines.length ? lines : ['- nothing']))
      }
      return out.join('\n') + waitingLine(ctx)
    },
  },
  find: {
    title: 'Find',
    description: 'Finds open tasks and coming calendar items whose title contains every word given. Use it to get the code of something before moving or finishing it.',
    inputSchema: shape({ words: { type: 'string', minLength: 2, maxLength: 100 } }, ['words']),
    annotations: READS,
    run(ctx, { words }) {
      const wanted = searchWords(words)
      if (!wanted.length) throw new Refusal('Say at least one word to look for.')
      const has = (x) => wanted.every((w) => simplify(x.title).includes(w))
      const tasks = ctx.view.tasks.filter((t) => isOpen(t) && has(t)).sort(compareTasks)
      const events = ctx.view.calendar.events.filter((e) => has(e) && (e.repeat || (e.endDate ?? e.date) >= ctx.today)).sort((a, b) => a.date.localeCompare(b.date))
      const lines = [...tasks.map((t) => `${taskLine(t)} due ${t.dueDate ? longDay(t.dueDate) : 'any day'}`), ...events.map((e) => `${eventLine(e, e.date)} ${e.repeat ? 'since' : 'on'} ${longDay(e.date)}`)]
      if (!lines.length) return `Nothing found for "${words}".`
      return [...lines.slice(0, MOST_FOUND), ...(lines.length > MOST_FOUND ? [`…and ${lines.length - MOST_FOUND} more. Use more words.`] : [])].join('\n')
    },
  },
  add_task: {
    title: 'Add a task',
    description: 'Adds one task: something to get done. For an appointment or event, use add_calendar_item.',
    inputSchema: shape({ title: TITLE, date: DATE, weekday: WEEKDAY, time: TIME, minutes: { type: 'integer', minimum: 1, maximum: 1440, description: 'How long it should take' } }, ['title', 'date', 'weekday']),
    annotations: CHANGES,
    async run(ctx, { title, date, weekday, time, minutes }) {
      checkDay(date, weekday, ctx.today)
      if (twin(ctx.view.tasks.filter(isOpen), 'dueDate', { title, date, time })) return `"${title}" is already there for ${when(date, time)}. Nothing was added.`
      const what = `Added the task "${title.trim()}" for ${when(date, time)}`
      return `${what}. ${await leave(ctx, { do: 'add-task', what, title, date, time, minutes })}`
    },
  },
  add_calendar_item: {
    title: 'Add to the calendar',
    description: 'Adds one appointment or event to the planner’s own calendar. Leave the time out for all day.',
    inputSchema: shape({ title: TITLE, date: DATE, weekday: WEEKDAY, time: TIME, end_time: TIME }, ['title', 'date', 'weekday']),
    annotations: CHANGES,
    async run(ctx, { title, date, weekday, time, end_time: endTime }) {
      checkDay(date, weekday, ctx.today)
      if (endTime && (!time || endTime <= time)) throw new Refusal('The end time needs a start time before it. Nothing was changed.')
      if (twin(ctx.view.calendar.events, 'date', { title, date, time })) return `"${title}" is already on the calendar for ${when(date, time)}. Nothing was added.`
      const what = `Added "${title.trim()}" to the calendar for ${when(date, time)}`
      return `${what}. ${await leave(ctx, { do: 'add-event', what, title, date, time, endTime })}`
    },
  },
  move: {
    title: 'Move to another day',
    description: 'Moves one task or calendar item to another day, and to another time if one is given.',
    inputSchema: shape({ id: ID, date: DATE, weekday: WEEKDAY, time: TIME }, ['id', 'date', 'weekday']),
    annotations: CHANGES,
    async run(ctx, { id, date, weekday, time }) {
      checkDay(date, weekday, ctx.today)
      const { task, event } = findItem(ctx, id)
      if (task && !isOpen(task)) throw new Refusal(`"${task.title}" is already finished. Nothing was changed.`)
      if (event && (event.repeat || event.endDate)) throw new Refusal(`"${event.title}" repeats or lasts several days, so it can only be moved in the planner itself. Nothing was changed.`)
      const { title, time: had } = task ?? event
      const from = task ? task.dueDate : event.date
      if (from === date && (!time || time === had)) return `"${title}" is already on ${when(date, had)}. Nothing was changed.`
      const what = `Moved "${title}" from ${from ? when(from, had) : 'no date'} to ${when(date, time ?? had)}`
      return `${what}. ${await leave(ctx, { do: 'move', what, item: id, date, time })}`
    },
  },
  finish_task: {
    title: 'Finish a task',
    description: 'Ticks off one task as done today. A repeating task gets its next copy, as in the planner.',
    inputSchema: shape({ id: ID }, ['id']),
    annotations: CHANGES,
    async run(ctx, { id }) {
      const { task } = findItem(ctx, id)
      if (!task) throw new Refusal('That is a calendar item, and only tasks can be finished.')
      if (!isOpen(task)) return `"${task.title}" is already finished. Nothing was changed.`
      const what = `Finished "${task.title}"`
      return `${what}. ${await leave(ctx, { do: 'finish', what, item: id })}`
    },
  },
  recent_changes: {
    title: 'Changes made by Claude',
    description: 'Lists the latest changes Claude made in the planner, newest first, with the code needed to undo each one.',
    inputSchema: shape({}, []),
    annotations: READS,
    run(ctx) {
      const waiting = new Set(ctx.waiting.map((n) => n.id))
      const list = ctx.view.fromClaude.filter((c) => c.state !== 'undo').slice(-20).reverse()
      if (!list.length) return 'Claude hasn’t changed anything.'
      const state = (c) => (c.state === 'undone' ? 'undone' : c.state === 'refused' ? `not made: ${c.why}` : waiting.has(c.id) ? 'waiting for the planner' : 'in the planner')
      return list.map((c) => `- ${c.what} (${state(c)}) {${c.id}}`).join('\n')
    },
  },
  undo_change: {
    title: 'Undo a change by Claude',
    description: 'Undoes one change Claude made. It can’t undo anything the owner did.',
    inputSchema: shape({ change: { ...ID, description: 'The code in {curly brackets} from recent_changes' } }, ['change']),
    annotations: CHANGES,
    async run(ctx, { change }) {
      const target = ctx.view.fromClaude.find((c) => c.id === change)
      if (!target || target.state === 'undo') throw new Refusal('There is no change with that code. Look it up with recent_changes.')
      if (target.state === 'undone') return 'That was already undone.'
      if (target.state === 'refused') throw new Refusal(`That change was never made: ${target.why}.`)
      await leave(ctx, { do: 'undo', change, what: `Undid: ${target.what}` })
      return ctx.waiting.some((n) => n.id === change) ? `Undone: ${target.what}. The planner will leave it as it was.` : `Asked the planner to undo: ${target.what}. It does that the next time it’s opened, unless the item was changed since.`
    },
  },
}

/** Checks what Claude sent against the tool's own description. Returns what is wrong, or null. */
export function problemWith({ properties, required }, given) {
  if (!given || typeof given !== 'object' || Array.isArray(given)) return 'The details are missing.'
  for (const name of required) if (!Object.hasOwn(given, name)) return `"${name}" is missing.`
  for (const [name, value] of Object.entries(given)) {
    const rule = Object.hasOwn(properties, name) ? properties[name] : null
    if (!rule) return `"${name}" isn't something this tool takes.`
    if (rule.type === 'integer' ? !Number.isInteger(value) : typeof value !== 'string') return `"${name}" should be ${rule.type === 'integer' ? 'a whole number' : 'text'}.`
    if (rule.enum && !rule.enum.includes(value)) return `"${name}" should be one of: ${rule.enum.join(', ')}.`
    if (rule.pattern && !new RegExp(rule.pattern).test(value)) return `"${name}" should look like ${rule.description}.`
    if (rule.type === 'integer' ? value < rule.minimum || value > rule.maximum : value.trim().length < (rule.minLength ?? 0) || value.length > (rule.maxLength ?? 200)) return `"${name}" is too short or too long.`
  }
  return null
}

/** Runs one tool. `store` has readWindow(), readNotes() and addNote(note), and nothing that changes the planner. */
export async function runTool(name, given, store, { now = new Date(), newId = () => crypto.randomUUID() } = {}) {
  const tool = TOOLS[name]
  const wrong = problemWith(tool.inputSchema, given)
  if (wrong) throw new Refusal(`${wrong} Nothing was changed.`)
  const [window, notes] = await Promise.all([store.readWindow(), store.readNotes()])
  if (!window) throw new Refusal('The planner isn’t sharing anything with Claude. The owner can switch it on in the planner, under Settings → Claude, and leave the planner open until it has synced.')
  const known = new Set(window.fromClaude.map((c) => c.id))
  const waiting = notes.filter((n) => !known.has(n.id))
  return tool.run({ store, now, newId, waiting, today: todayIn(window.zone, now), view: applyNotes(window, waiting) }, given)
}
