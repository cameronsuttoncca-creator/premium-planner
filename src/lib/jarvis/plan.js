// JARVIS and the planner itself (Step 270): adding, moving, finishing and finding tasks, events, notes, dates and
// habits, what's on a day, what's late, and when you're free. How a command is written is in commands.js.

import { billsBetween } from '../bills'
import { createEvent, emptyCalendar, eventItems, nextStart, updateEvent } from '../calendarEvents'
import { clockKey } from '../dashboard'
import { addDays, daysBetween, fromDateKey, todayKey } from '../dates'
import { createHabit, describeStreak, habitProgress, habitStreak, logHabit, tickedToday } from '../habits'
import { createDate, dateStatus, datesByDay, datesNow, markDone, updateDate } from '../importantDates'
import { createNote } from '../notes'
import { getPlannerDays, moveTasks } from '../planner'
import { dayProgress, isScheduled, stepsOn, toggleRoutineStep } from '../routines'
import { createTask, getTodayGroups, isOpen, toggleTaskCompletion } from '../tasks'
import { endTimeOf, formatTime } from '../time'
import { SHOWN_DURATION, rescheduleTask } from '../timegrid'
import { nextTrip } from '../travel'
import { finishStudy } from './force'
import { finishBook, groceryItems, tickGroceries } from './life'
import { listed, plural, sayDay, sayTime, someOf } from './next'
import { dayFor, lengthOf, minutesOf, numberOf, readWhen } from './when'
import { asTitle, matching, plainWords, withOne, yesOrNo } from './words'

const calendarOf = (d) => d.calendar ?? emptyCalendar()
const at = (time) => (time ? ` at ${sayTime(time)}` : '')
const clock = (n) => `${String(Math.floor(n / 60) % 24).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`
const repeats = (r) => (r.weekdays ? ', every weekday' : `, every ${r.interval === 1 ? '' : r.interval === 2 ? 'other ' : `${r.interval} `}${r.unit}${r.interval > 2 ? 's' : ''}`)

/** Money is Step 5. Until then it says so, instead of making a task of it. */
const MONEY = /^(?:i |we )?(?:just )?(?:spent|paid)\b.*\d|^(?:add|log|record|enter)\b (?:an? |my )?(?:\$\s?\d|\d[\d.]* (?:dollars|bucks)\b|(?:new )?(?:expense|transaction|purchase|spending|bill|subscription|paycheck)\b)/i

// ---------- Adding ----------

const EVENT = /\b(?:event|appointment|appt|meeting)\b/i
const ADD = [
  // [what was said, what kind when it's certain]
  [/^(?:remind me)(?: about| of)? (.+)$/i, 'task'],
  [/^(?:remember|don't let me forget) to (.+)$/i, 'task'],
  [/^(?:schedule|book) (?:an? |my )?(.+)$/i, 'event'],
  [/^(?:put|add) (.+?) (?:on|to|in) (?:my |the )?(?:calendar|schedule)( .+)?$/i, 'event'],
  [/^(?:put|add) (.+?) (?:on|to) (?:my |the )?(?:to ?-?do list|to ?-?dos|tasks?|task list|list)( .+)?$/i, 'task'],
  [/^(?:add|create|make|set|new)(?: me)? (?:up )?(?:an? |my |the )?(?:new )?(?:task|to ?-?do|reminder)(?: (?:called|named|to|for|that says))?[: ]+(.+)$/i, 'task'],
  [/^(?:add|create|make|new)(?: me)? (?:an? |my |the )?(?:new )?(?:calendar )?event(?: (?:called|named|for))?[: ]+(.+)$/i, 'event'],
  [/^(?:add|create|make|new) (?:an? |my )?(?:new )?(task|to ?-?do|reminder|event|appointment)$/i, null],
  [/^add (?:an? |my )?(.+)$/i, null],
]

/** "tomorrow to call the bank" → the title after the day ("remind me tomorrow to call the bank"). */
function dayFirst(words, now) {
  const m = words.match(/^(.+?) to (.+)$/i)
  if (!m) return null
  const early = readWhen(m[1], now)
  return early.rest === '' && (early.day || early.time) ? { ...early, rest: m[2] } : null
}

function addTask(when, now, data) {
  if (when.repeat?.weekdays) return { say: ['Tasks can’t repeat on weekdays only.', 'Say “schedule” instead of “add”, and it goes on the calendar.'] }
  const day = dayFor(when, now)
  const title = asTitle(when.rest)
  const minutes = when.minutes ?? (when.endTime ? minutesOf(when.endTime) - minutesOf(when.time) : null)
  const task = createTask({ title, dueDate: day, time: when.time, duration: minutes > 0 ? minutes : null, repeat: when.repeat, category: data.settings?.defaultCategory }, now)
  return {
    say: [`${task.title} is on your list for ${sayDay(day, todayKey(now)).replace(/^on /, '')}${at(task.time)}${when.repeat ? repeats(when.repeat) : ''}.`],
    change: { make: (d) => ({ ...d, tasks: [...d.tasks, task] }), back: `${task.title} is off your list.` },
    it: { kind: 'task', id: task.id },
  }
}

function addEvent(when, now) {
  const title = asTitle(when.rest)
  if (!when.day && !when.time)
    return {
      say: [`What day is ${title}?`],
      reply: (_, ctx) => {
        const more = readWhen(ctx.said, ctx.now)
        return more.rest === '' && (more.day || more.time) ? addEvent({ ...when, ...Object.fromEntries(Object.entries(more).filter(([, v]) => v)), rest: title }, ctx.now) : null
      },
    }
  const day = dayFor(when, now)
  const endTime = when.endTime ?? (when.time && when.minutes && minutesOf(when.time) + when.minutes < 1440 ? endTimeOf(when.time, when.minutes) : null)
  const event = createEvent({ title, date: day, time: when.time, endTime, repeat: when.repeat }, now)
  return {
    say: [`${event.title} is on your calendar for ${sayDay(day, todayKey(now)).replace(/^on /, '')}${at(event.time)}${endTime ? ` until ${sayTime(endTime)}` : ''}${when.repeat ? repeats(when.repeat) : ''}.`],
    change: { make: (d) => ({ ...d, calendar: { ...calendarOf(d), events: [...calendarOf(d).events, event] } }), back: `${event.title} is off your calendar.` },
    it: { kind: 'event', id: event.id },
  }
}

function addDateOrAsk({ title, yearly, category }, words, now) {
  const when = readWhen(words, now)
  if (!when.day)
    return {
      say: [`What day is ${title}?`],
      reply: (_, ctx) => (readWhen(ctx.said, ctx.now).day ? addDateOrAsk({ title, yearly, category }, ctx.said, ctx.now) : null),
    }
  const item = createDate({ title, date: when.day, yearly, category }, now)
  return {
    say: [`${item.title} is in your important dates, ${sayDay(item.date, todayKey(now))}${yearly ? ', every year' : ''}.`],
    change: { make: (d) => ({ ...d, dates: [...d.dates, item] }), back: `${item.title} is off your important dates.` },
    it: { kind: 'date', id: item.id },
  }
}

// ---------- Finding what a name means ----------

const KIND = /^(?:the |my |a |an )?(?:task|event|appointment|reminder|habit|routine|date) (?:called |named )?|\s+(?:task|event|appointment|reminder|habit|routine)$/gi

/** Tasks, events and dates by name, soonest first: { kind, id, name, day, time, repeat }. */
function planned(data, today) {
  return [
    ...data.tasks.filter(isOpen).map((t) => ({ kind: 'task', id: t.id, name: t.title, day: t.dueDate, time: t.time, repeat: Boolean(t.repeat) })),
    ...calendarOf(data).events.flatMap((e) => {
      const day = e.endDate && e.date <= today && e.endDate >= today ? e.date : nextStart(e, today, 2)
      return day ? [{ kind: 'event', id: e.id, name: e.title, day, time: e.time, repeat: Boolean(e.repeat || e.endDate) }] : []
    }),
    ...datesNow(data.dates ?? [], today).filter((d) => !d.done).map((d) => ({ kind: 'date', id: d.id, name: d.title, day: d.date, time: null, repeat: d.yearly })),
  ].sort((a, b) => (a.day ?? '9').localeCompare(b.day ?? '9'))
}
const where = (x, today) => (x.day ? `${sayDay(x.day, today)}${at(x.time)}` : 'no date')
const named = (today) => (x) => `${x.name}, ${where(x, today)}`
const search = (words, data, today) => matching(words.replace(KIND, ''), planned(data, today))
const missing = (words) => ({ say: [`I can’t find “${words}”.`], lookUp: words })

/** What "it" means: the last thing added, moved or asked about, as it is now. */
const theLast = ({ it, data, now }) => (it ? (planned(data, todayKey(now)).find((x) => x.kind === it.kind && x.id === it.id) ?? null) : null)
const IT = /^(?:it|that|that one|this|them)$/i

// ---------- Moving ----------

function move(x, when, { now }) {
  const today = todayKey(now)
  if (when.repeat) return { say: ['I can’t change how often something repeats.', 'You can do that on its page.'], choices: [{ label: 'Open the calendar', view: 'planner' }] }
  if (x.kind === 'event' && x.repeat)
    return { say: [`${x.name} repeats or lasts several days, so please move that one on the calendar.`], choices: [{ label: 'Open the calendar', view: 'planner' }] }
  if (x.kind === 'date' && x.repeat) return { say: [`${x.name} is the same day every year, so I have left it.`], choices: [{ label: 'Open Important dates', view: 'dates' }] }
  // Only a time was said: the day stays, unless it's late and would still be in the past.
  const day = when.day ?? (x.day && x.day >= today ? x.day : dayFor(when, now))
  if (day < today) return { say: ['That day has gone by, so I have left it where it is.'] }
  const time = when.time ?? x.time
  if (day === x.day && time === x.time) return { say: [`${x.name} is already ${where(x, today)}.`] }
  if (x.kind === 'date' && when.time && !when.day) return { say: ['Important dates have no time of day.'] }
  const act = () => ({
    say: [`${x.name} is now ${sayDay(day, today)}${x.kind === 'date' ? '' : at(time)}.`],
    change: {
      back: `${x.name} is back ${x.day ? `${x.day < today ? 'where it was' : where(x, today)}` : 'without a date'}.`,
      make: (d) => {
        if (x.kind === 'task') return { ...d, tasks: rescheduleTask(d.tasks, x.id, day, when.time ? { time } : {}, now) }
        if (x.kind === 'date') return { ...d, dates: d.dates.map((i) => (i.id === x.id ? updateDate(i, { date: day, endDate: i.endDate ? addDays(day, daysBetween(i.date, i.endDate)) : null }, now) : i)) }
        const events = calendarOf(d).events.map((e) => {
          if (e.id !== x.id) return e
          const long = e.time && e.endTime ? minutesOf(e.endTime) - minutesOf(e.time) : 0
          const endTime = when.endTime ?? (when.time && long > 0 && minutesOf(time) + long < 1440 ? clock(minutesOf(time) + long) : when.time ? null : e.endTime)
          return updateEvent(e, { date: day, time, endTime }, now)
        })
        return { ...d, calendar: { ...calendarOf(d), events } }
      },
    },
    it: { kind: x.kind, id: x.id },
  })
  if (x.repeat && day !== x.day)
    return { say: [`${x.name} repeats, so all the later ones move along with it.`, 'Shall I?'], choices: yesOrNo({ yes: 'Move it', run: act, no: 'Leave it', stay: 'It stays where it is.' }) }
  return act()
}

/** "an hour later", "by two days", "back a week". */
function shift(words, x, now) {
  const m = words.match(/^(?:by |back |back by |forward )?(.+?)(?: (later|earlier|sooner))?$/i)
  const back = /earlier|sooner/i.test(m?.[2] ?? '') || /^forward/i.test(words) ? -1 : 1
  const days = m?.[1].match(/^(\S+) (day|week)s?$/i)
  const today = todayKey(now)
  if (days && numberOf(days[1])) return { day: addDays(x.day && x.day > today ? x.day : today, back * numberOf(days[1]) * (/week/i.test(days[2]) ? 7 : 1)), time: null }
  const minutes = m && lengthOf(m[1])
  if (!minutes || !x.time) return null
  const next = minutesOf(x.time) + back * minutes
  return next >= 0 && next < 1440 ? { day: null, time: clock(next) } : null
}

const MOVE = /^(?:move|reschedule|push|postpone|shift|change|switch|bump|make|set|put off|delay) (.+)$/i

function hearMove(t, { said, now, it }) {
  const words = said.match(MOVE)?.[1]
  if (!words) return null
  const follow = /^(?:it|that)\b/i.test(words) && it
  if (/^(?:make|set|change)\b/i.test(said) && !follow && !/ to /i.test(words)) return null
  const by = words.match(/^(.+?) ((?:by|back|forward)\b.+|(?:an?|one|two|three|four|five|\d+|half an) (?:hour|minute|min|day|week)s? (?:later|earlier|sooner))$/i)
  if (by) return { words: by[1], by: by[2] }
  // "to 7" and "make it 7" are times, though nothing says so.
  const bare = readWhen(words, now).day ? null : words.match(/^(.+?)(?: to| for| at)? (\d{1,2}(?::\d\d)?)$/i)
  const when = readWhen(bare ? `${bare[1]} at ${bare[2]}` : words.replace(/ to ((?:at |half |quarter |a quarter )?(?:\d|noon|midnight).*)$/i, ' $1').replace(/ (?:to|until|till) (?=\S+( \S+){0,4}$)/i, ' on '), now)
  const rest = when.rest.replace(/ (?:to|on|for|until|till|at)$/i, '')
  if (!when.day && !when.time) return /^(?:make|set|change|switch|put off|delay)\b/i.test(said) && !follow ? null : { words: rest, when: null }
  return { words: rest, when, bare: bare?.[2] ?? null }
}

const ALL = /^(?:everything|all of (?:it|them)|the rest|what's left|(?:all )?(?:of )?(?:my |the |today's )*tasks)$/i
/** "Move everything to tomorrow": today's and the late ones, after a yes. */
function moveAll({ day }, { data, now }) {
  const today = todayKey(now)
  const { overdue, dueToday } = getTodayGroups(data.tasks, today)
  const once = [...overdue, ...dueToday].filter((t) => !t.repeat && t.dueDate !== day)
  if (!day || day < today) return { say: ['What day should they go to?'], reply: (_, ctx) => (readWhen(ctx.said, ctx.now).day ? moveAll(readWhen(ctx.said, ctx.now), ctx) : null) }
  if (!once.length) return { say: ['There is nothing left to move.', ...(dueToday.length + overdue.length ? ['The ones that repeat stay where they are.'] : [])] }
  const names = someOf(once.map((t) => t.title))
  const [is, was] = once.length === 1 ? ['is', 'it was'] : ['are', 'they were']
  return {
    say: [`That is ${names}. Shall I move ${once.length === 1 ? 'it' : 'them'} to ${sayDay(day, today).replace(/^on /, '')}?`],
    choices: yesOrNo({
      yes: once.length === 1 ? 'Move it' : 'Move them',
      no: once.length === 1 ? 'Leave it' : 'Leave them',
      stay: once.length === 1 ? 'It stays where it is.' : 'They stay where they are.',
      run: () => ({ say: ['Done.', `${names} ${is} now ${sayDay(day, today)}.`], change: { make: (d) => ({ ...d, tasks: moveTasks(d.tasks, once.map((t) => ({ id: t.id, from: t.dueDate, to: day })), now) }), back: `${names} ${is} back where ${was}.` } }),
    }),
  }
}

function runMove({ words, when, by }, ctx) {
  const today = todayKey(ctx.now)
  if (ALL.test(words)) return moveAll(when ?? (by && /^(?:by |back |forward )*(?:a|one) day/i.test(by) ? { day: addDays(today, 1) } : {}), ctx)
  const go = (x, c = ctx) => {
    if (by) {
      const to = shift(by, x, c.now)
      return to ? move(x, { ...to, endTime: null, repeat: null }, c) : { say: [x.time ? 'I can’t move it by that much.' : `${x.name} has no time to move.`] }
    }
    if (!when) {
      return {
        say: [`When should ${x.name} be?`],
        it: { kind: x.kind, id: x.id },
        reply: (_, next) => {
          const more = readWhen(/^\d{1,2}(:\d\d)?$/.test(next.said) ? `at ${next.said}` : next.said, next.now, { near: x.time, isToday: x.day === today })
          return more.rest === '' && (more.day || more.time) ? move(x, more, next) : null
        },
      }
    }
    // Said again knowing what it is, so "make it 7" stays in the evening.
    const near = x.time && when.time && !when.day ? readWhen(ctx.said.replace(/ to (\d{1,2}(?::\d\d)?)$/i, ' at $1').replace(/ (\d{1,2}(?::\d\d)?)$/i, ' at $1').replace(/ at at /i, ' at '), c.now, { near: x.time, isToday: x.day === today }).time : null
    return move(x, { ...when, time: near ?? when.time }, c)
  }
  if (IT.test(words)) {
    const x = theLast(ctx)
    return x ? go(x) : { say: ['What would you like me to move?'] }
  }
  return withOne(search(words, ctx.data, today), { label: named(today), run: go, none: missing(words) })
}

// ---------- Finishing ----------

/** Everything that can be ticked off now: { kind, id, name, day, tick(data) }. */
function toTick(data, today, now) {
  return [
    ...data.tasks.filter(isOpen).map((t) => ({ kind: 'task', id: t.id, name: t.title, day: t.dueDate, tick: (d) => ({ ...d, tasks: toggleTaskCompletion(d.tasks, t.id, today, now) }) })),
    ...(data.habits ?? [])
      .filter((h) => !h.archived && !(h.period === 'day' && tickedToday(h, today)))
      .map((h) => ({ kind: 'habit', id: h.id, name: h.name, day: today, tick: (d) => ({ ...d, habits: d.habits.map((x) => (x.id === h.id ? logHabit(x, today, 1, today) : x)) }) })),
    ...(data.routines ?? []).filter((r) => isScheduled(r, today)).flatMap((r) => {
      const ticked = new Set(r.checks[today] ?? [])
      const steps = stepsOn(r, today).filter((s) => !ticked.has(s.id))
      const tick = (ids) => (d) => ({ ...d, routines: d.routines.map((x) => (x.id === r.id ? ids.reduce((y, id) => toggleRoutineStep(y, today, id), x) : x)) })
      return [
        ...(steps.length ? [{ kind: 'routine', id: r.id, name: r.name, day: today, tick: tick(steps.map((s) => s.id)) }] : []),
        ...steps.map((s) => ({ kind: 'step', id: s.id, name: s.title ?? s.name, day: today, tick: tick([s.id]) })),
      ]
    }),
    ...datesNow(data.dates ?? [], today)
      .filter((d) => !d.done && (!d.yearly || ['soon', 'today', 'overdue'].includes(dateStatus(d, today).key)))
      .map((d) => ({ kind: 'date', id: d.id, name: d.title, day: d.date, tick: (x) => ({ ...x, dates: x.dates.map((i) => (i.id === d.id ? markDone(datesNow([i], today)[0], today, now) : i)) }) })),
  ]
}

function finish(x, { data, now }) {
  const today = todayKey(now)
  const task = x.kind === 'task' && data.tasks.find((t) => t.id === x.id)
  const next = task?.repeat ? x.tick(data).tasks.find((t) => !data.tasks.some((o) => o.id === t.id)) : null
  const habit = x.kind === 'habit' && data.habits.find((h) => h.id === x.id)
  const after = habit ? habitProgress(logHabit(habit, today, 1, today), today) : null
  const say = [habit && !after.met ? `${x.name}: that makes ${after.done} of ${after.target}.` : `Done. ${x.name} is ticked off.`]
  if (next) say.push(`The next one is ${sayDay(next.dueDate, today)}.`)
  return { say: say.flatMap((s) => (s.startsWith('Done. ') ? ['Done.', s.slice(6)] : [s])), change: { make: x.tick, back: `${x.name} is open again.` }, it: x.kind === 'task' || x.kind === 'date' ? { kind: x.kind, id: x.id } : null }
}

const FINISH = [
  /^mark (.+?) (?:off|(?:as |is )?(?:done|complete|completed|finished))$/i,
  /^(?:check|tick|cross) (?:off )?(.+?)(?: off)?$/i,
  /^(?:i(?:'ve| have)? )?(?:just |already )?(?:finished|completed|complete|finish|did|done with|am done with) (?:with )?(.+)$/i,
  /^i'm (?:done|finished) with (.+)$/i,
  /^i(?:'ve| have)? (?:just |already )?(paid .+)$/i,
  /^log (?:my )?(.+)$/i,
  /^(.+?) (?:is|are) (?:all )?(?:done|finished|complete|completed)$/i,
]
/** "I called the bank" finishes "Call the bank", when that's exactly what a task or habit is called. */
const DID = /^i(?:'ve| have)? (?:just |already )?(\w+ .+)$/i

function runFinish({ words }, ctx) {
  const { data, now, it } = ctx
  const today = todayKey(now)
  const all = toTick(data, today, now)
  if (IT.test(words)) {
    const x = it && all.find((i) => i.kind === it.kind && i.id === it.id)
    return x ? finish(x, ctx) : { say: ['Which one do you mean?'], reply: (_, next) => (next.said ? runFinish({ words: next.said }, next) : null) }
  }
  const name = words.replace(KIND, '').replace(/ (?:for )?today$/i, '')
  let found = matching(name, all)
  const exact = found.some((x) => plainWords(x.name) === plainWords(name))
  const study = exact ? null : finishStudy(name, ctx)
  if (study) return study
  // The one that's due comes before next week's of the same name.
  const due = found.filter((x) => x.day && x.day <= today)
  if (found.length > 1 && due.length === 1) found = due
  if (!found.length) {
    const book = finishBook(name, ctx)
    if (book) return book
    const food = matching(name, groceryItems(data).filter((g) => !g.done), (g) => g.text)
    if (food.length === 1) return tickGroceries(food)
    const already = matching(name, [...getTodayGroups(data.tasks, today).doneToday.map((t) => ({ name: t.title })), ...(data.habits ?? []).filter((h) => tickedToday(h, today))])
    if (already.length) return { say: [`${already[0].name} is already ticked off.`] }
    if (matching(name, data.bills ?? []).length) return { say: ['That is a bill, and I don’t touch money yet.'], choices: [{ label: 'Open Bills', view: 'bills' }] }
  }
  return withOne(found, { label: (x) => `${x.name}, ${x.kind === 'habit' ? 'the habit' : x.kind === 'step' || x.kind === 'routine' ? 'in your routine' : where(x, today)}`, run: (x, c = ctx) => finish(x, c), none: missing(name) })
}

// ---------- A day, and free time ----------

const OPENS = 8 * 60
const CLOSES = 22 * 60
const LEAST = 30
const AN_EVENT = 60 // how long an event with no end is counted for

/** Everything on a day: { timed: [{ title, at, end }], allDay: [title], bills: [name], trip }. */
export function onDay(data, day, today) {
  const { tasks, previews } = getPlannerDays(data.tasks, day < today ? day : today, day, today)[day]
  const events = new Map(calendarOf(data).events.map((e) => [e.id, e]))
  const all = [
    ...[...tasks, ...previews.map((p) => p.task)].filter((t) => isOpen(t) && t.status !== 'waiting').map((t) => ({ title: t.title, at: t.time || '', end: t.time ? minutesOf(t.time) + (t.duration ?? SHOWN_DURATION) : 0 })),
    ...(eventItems(data.calendar, day, day)[day] ?? []).map((e) => {
      const until = events.get(e.own)?.endTime
      const start = e.at ? minutesOf(e.at) : 0
      return { title: e.title, at: e.at, end: until ? (minutesOf(until) > start ? minutesOf(until) : 1440) : start + AN_EVENT, event: true, money: e.money }
    }),
    ...(datesByDay(datesNow(data.dates ?? [], today), day, day)[day] ?? []).map((d) => ({ title: d.title, at: '', end: 0, event: true })),
  ]
  const trip = nextTrip(data.travel?.trips ?? [], day)
  return {
    timed: all.filter((x) => x.at).sort((a, b) => a.at.localeCompare(b.at)),
    allDay: all.filter((x) => !x.at),
    bills: billsBetween(data.bills ?? [], day, day, today).map((b) => b.bill.name),
    trip: trip && trip.startDate <= day ? trip : null,
  }
}

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1)

function tellDay(data, day, now) {
  const today = todayKey(now)
  const { timed, allDay, bills, trip } = onDay(data, day, today)
  const say = []
  const when = cap(sayDay(day, today))
  const n = timed.length + allDay.length
  if (trip) say.push(`${when} you are on ${trip.name}.`)
  if (!n) say.push(`${trip ? 'Nothing else' : 'Nothing'} is planned ${sayDay(day, today)}.`)
  else if (timed.length) {
    say.push(n === 1 ? `${when} you have ${timed[0].title} at ${sayTime(timed[0].at)}.` : `${when} you have ${n} things, starting with ${timed[0].title} at ${sayTime(timed[0].at)}.`)
    if (timed.length > 1) say.push(`Then ${someOf(timed.slice(1).map((x) => `${x.title} at ${sayTime(x.at)}`))}.`)
    if (allDay.length) say.push(`At any time: ${someOf(allDay.map((x) => x.title))}.`)
  } else say.push(`${when} you have ${someOf(allDay.map((x) => x.title))}.`)
  if (bills.length) say.push(`${someOf(bills)} ${bills.length === 1 ? 'is' : 'are'} due.`)
  const rows = [...timed.map((x) => [x.title, formatTime(x.at)]), ...allDay.map((x) => [x.title, '']), ...bills.map((b) => [b, 'bill'])]
  return { say, panel: rows.length ? { title: fromDateKey(day).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' }), rows } : null }
}

const nameOfWeek = (week) => (week === 'weekend' ? 'this weekend' : week ? 'next week' : 'this week')
/** The days of this week that are left, of next week (Sunday to Saturday), or of the weekend. */
function daysOf(week, today) {
  const weekday = fromDateKey(today).getDay()
  const sunday = addDays(today, -weekday)
  if (week === 'weekend') return weekday === 0 ? [today] : weekday === 6 ? [today, addDays(today, 1)] : [addDays(sunday, 6), addDays(sunday, 7)]
  return Array.from({ length: 7 }, (_, i) => addDays(sunday, week + i)).filter((d) => d >= today)
}

function tellWeek(data, days, name, now) {
  const today = todayKey(now)
  const list = days.map((day) => ({ day, ...onDay(data, day, today) }))
  const groups = list.flatMap(({ day, timed, allDay, bills }) => {
    const rows = [...timed.map((x) => [x.title, formatTime(x.at)]), ...allDay.map((x) => [x.title, '']), ...bills.map((b) => [b, 'bill'])]
    return rows.length ? [{ id: day, title: fromDateKey(day).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' }), rows }] : []
  })
  const n = list.reduce((a, d) => a + d.timed.length + d.allDay.length, 0)
  if (!groups.length) return { say: [`Nothing is planned ${name}.`] }
  const first = list.flatMap((d) => d.timed.map((x) => ({ ...x, day: d.day })))[0]
  const busy = [...list].sort((a, b) => b.timed.length + b.allDay.length - a.timed.length - a.allDay.length)[0]
  return {
    say: [`You have ${plural(n, 'thing')} ${name}.`, ...(first ? [`The first with a time is ${first.title}, ${sayDay(first.day, today)} at ${sayTime(first.at)}.`] : []), ...(n > 4 ? [`The busiest day is ${fromDateKey(busy.day).toLocaleDateString('en-US', { weekday: 'long' })}.`] : [])],
    panel: { title: cap(name), groups },
  }
}

/** The gaps in a day, in minutes: [[from, to]]. */
export function freeTimes(timed, from = OPENS, to = CLOSES) {
  const out = []
  let open = from
  for (const x of [...timed].sort((a, b) => minutesOf(a.at) - minutesOf(b.at))) {
    if (minutesOf(x.at) - open >= LEAST) out.push([open, Math.min(minutesOf(x.at), to)])
    open = Math.max(open, x.end)
  }
  if (to - open >= LEAST) out.push([open, to])
  return out.filter(([a, b]) => b - a >= LEAST)
}

function tellFree({ day, time, endTime, minutes, part }, data, now) {
  const today = todayKey(now)
  const { timed: every, allDay, trip } = onDay(data, day, today)
  const timed = every.filter((x) => !x.money)
  const when = sayDay(day, today)
  const notes = [
    ...(trip ? [`You are on ${trip.name} that day.`] : []),
    ...(allDay.some((x) => x.event && !x.money) ? [`${someOf(allDay.filter((x) => x.event && !x.money).map((x) => x.title))} is on all day.`] : []),
  ]
  const rows = timed.map((x) => [x.title, `${formatTime(x.at)}, until ${formatTime(clock(Math.min(x.end, 1439)))}`])
  const panel = rows.length ? { title: 'What takes time', rows } : null
  if (time) {
    const from = minutesOf(time)
    const to = endTime ? minutesOf(endTime) : from + (minutes ?? 60)
    const clash = timed.filter((x) => minutesOf(x.at) < to && x.end > from)
    return { say: [clash.length ? `No, you have ${listed(clash.map((x) => `${x.title} at ${sayTime(x.at)}`))}.` : `Yes, you are free ${when} at ${sayTime(time)}.`, ...notes], panel }
  }
  const [a, b] = { morning: [OPENS, 720], afternoon: [720, 1020], evening: [1020, CLOSES], night: [1080, CLOSES] }[part] ?? [OPENS, CLOSES]
  const from = day === today ? Math.max(a, Math.ceil((minutesOf(clockKey(now)) + 1) / 15) * 15) : a
  const gaps = freeTimes(timed, from, b)
  const say = (n) => sayTime(clock(n))
  const told = gaps.map(([x, y]) => (x === from && y === b ? null : x === from ? `until ${say(y)}` : y === b ? `from ${say(x)} on` : `from ${say(x)} to ${say(y)}`))
  const first = !gaps.length ? `You have no free half hour ${when}, between ${say(a)} and ${say(b)}.` : told[0] === null ? `You are free all ${part ?? 'day'} ${when}.`.replace(/all day today/, 'for the rest of today').replace(/all (morning|afternoon|evening|night) today/, 'this $1') : `You are free ${when} ${listed(told)}.`
  return { say: [first, ...notes], panel }
}

const dayName = (day) => fromDateKey(day).toLocaleDateString('en-US', { weekday: 'long' })
function tellFreeWeek(week, data, now) {
  const today = todayKey(now)
  const list = daysOf(week, today).map((day) => ({ day, timed: onDay(data, day, today).timed.filter((x) => !x.money) }))
  const clear = list.filter((d) => !d.timed.length)
  const name = nameOfWeek(week)
  const rows = list.map(({ day, timed }) => [dayName(day), timed.length ? timed.map((x) => `${formatTime(x.at)} ${x.title}`).join(', ') : 'free'])
  if (clear.length === list.length) return { say: [`Nothing has a time ${name}, so you are free throughout.`] }
  return { say: [clear.length ? `${cap(name)}, nothing has a time on ${listed(clear.map((d) => dayName(d.day)))}.` : `Every day has something ${name}.`, 'Ask me about a day for the hours.'], panel: { title: cap(name), rows } }
}

const DAYS = '(?:on |for |this |next |coming )*'
/** "tomorrow", "on Friday" and nothing else, or null. */
const onlyDay = (words, now) => {
  const when = readWhen(words, now)
  return when.rest === '' && when.day ? when : null
}

const WEEKS = { 'this week': 0, 'the week': 0, 'my week': 0, 'next week': 7, 'this weekend': 'weekend', 'the weekend': 'weekend', 'my weekend': 'weekend' }

export const PLAN = [
  {
    id: 'money-later',
    group: 'Planner',
    examples: [],
    changes: false,
    hear: (_, { said }) => (MONEY.test(said) && !/ (?:on|to) (?:my |the )?(?:to ?-?do|task|calendar|grocery)/i.test(said) ? {} : null),
    run: () => ({ say: ['Money is my next set of duties, so I have saved nothing.'], choices: [{ label: 'Open Transactions', view: 'transactions' }] }),
  },
  {
    id: 'add-habit',
    group: 'Planner',
    examples: ['New habit: stretch every day'],
    changes: true,
    hear: (_, { said }) => {
      const m = said.match(/^(?:add|create|make|start|new)(?: me)? (?:an? |my )?(?:new )?(daily |weekly |monthly )?habit(?: (?:called|named|to|of|for))?[: ]+(.+)$/i)
      return m ? { words: m[2], period: m[1]?.trim().toLowerCase() } : null
    },
    run: ({ words, period }, { now }) => {
      const often = words.match(/^(.+?),? (\d+|once|twice|one|two|three|four|five|six) ?(?:times? |x )?(?:a|per|every|each) (day|week|month)$/i)
      const when = readWhen(often ? often[1] : words, now)
      const unit = often?.[3].toLowerCase() ?? when.repeat?.unit ?? { daily: 'day', weekly: 'week', monthly: 'month' }[period] ?? 'day'
      const target = often ? ({ once: 1, twice: 2 }[often[2].toLowerCase()] ?? numberOf(often[2])) : 1
      const habit = createHabit({ name: asTitle(when.repeat || often ? when.rest : words), period: unit === 'year' ? 'month' : unit, target }, now)
      return { say: [`${habit.name} is a new habit, ${target === 1 ? 'once' : target === 2 ? 'twice' : `${target} times`} a ${habit.period}.`], change: { make: (d) => ({ ...d, habits: [...d.habits, habit] }), back: `${habit.name} is off your habits.` } }
    },
  },
  {
    id: 'add-note',
    group: 'Planner',
    examples: ['Note that the filter is size 20'],
    changes: true,
    hear: (_, { said }) => {
      const words = said.match(/^(?:(?:take|make|add|create|write|new)(?: me)? (?:an? |my )?(?:new |quick )?note(?: (?:that says|saying|that|to self|to|about|called))?|note(?: to self| down)?(?: that)?|write down(?: that)?|jot down(?: that)?|remember(?: that)?(?! to\b))(?:[:, ]+(.+))?$/i)
      return words ? { words: words[1] } : null
    },
    run: function save({ words }, { now }) {
      if (!words) return { say: ['What should it say?'], reply: (_, ctx) => save({ words: ctx.said }, ctx) }
      const note = createNote({ body: asTitle(words) }, now)
      return { say: ['Noted.', `“${note.body}” is in your notes.`], change: { make: (d) => ({ ...d, notes: [...(d.notes ?? []), note] }), back: 'The note is gone.' } }
    },
  },
  {
    id: 'add-date',
    group: 'Planner',
    examples: ['Pat’s birthday is May 4'],
    changes: true,
    hear: (_, { said, now }) => {
      const own = said.match(/^(?:add |remember )?((?!(?:move|change|push|reschedule|find|open|is|when|what) ).+?'s? (birthday|anniversary)|my (?:birthday|anniversary)|our anniversary)(?: (?:is|on|for|as))* (.+)$/i)
      if (own && readWhen(own[3], now).day) return { title: asTitle(own[1]), yearly: true, category: /anniversary/i.test(own[1]) ? 'Event' : 'Birthday', words: own[3] }
      const m = said.match(/^(?:add|create|new) (?:an? |my )?(?:new )?important date(?: (?:called|named|for))?[: ]+(.+)$/i)
      if (!m) return null
      const when = readWhen(m[1], now)
      return { title: asTitle(when.day ? when.rest : m[1]), yearly: when.repeat?.unit === 'year', category: '', words: when.day ? when.day : '' }
    },
    run: ({ words, ...more }, { now }) => addDateOrAsk(more, words, now),
  },
  {
    id: 'finish',
    group: 'Planner',
    examples: ['I finished the laundry'],
    changes: true,
    hear: (_, { said, data, now }) => {
      for (const re of FINISH) {
        const words = said.match(re)?.[1]
        if (words && /^log/i.test(said) && !matching(words, toTick(data, todayKey(now), now), (x) => x.name, true).length) continue
        if (words && !/^(?:what|which|how|i|is|are|everything|all)\b/i.test(words)) return { words }
      }
      const studied = said.match(/^i(?:'ve| have)? (?:just |already )?(read|watched) (?:the |my )?((?:chapter|ch|notes?|videos?|grammar hero)\b.*)$/i)
      if (studied) return { words: /^(?:ch|vid|gram)/i.test(studied[2]) && /^read/i.test(studied[1]) ? `reading ${studied[2]}` : studied[2] }
      const did = said.match(DID)?.[1]
      return did && matching(did, toTick(data, todayKey(now), now), (x) => x.name, true).length ? { words: did } : null
    },
    run: runFinish,
  },
  {
    id: 'add',
    group: 'Planner',
    examples: ['Add dentist Tuesday at 3', 'Remind me to call the bank tomorrow', 'Schedule lunch with Pat Friday at noon'],
    changes: true,
    days: true,
    hear: (_, { said }) => {
      for (const [re, kind] of ADD) {
        const m = said.match(re)
        if (!m) continue
        const words = [m[1], m[2]].filter(Boolean).join(' ').replace(/^to (?:my |the )?(?:to ?-?do |task )?list$/i, '').replace(/^(\d{1,2}(?::\d\d)? ?[ap]m) (.+)$/i, '$2 at $1')
        if (!words) return { words, kind: kind ?? 'task' }
        if (/^(?:task|to ?-?do|reminder|event|appointment)$/i.test(words) || /^(?:to|it|that|this)$/i.test(words)) return { words: '', kind: kind ?? (EVENT.test(words) ? 'event' : 'task') }
        return { words, kind: kind ?? (EVENT.test(words) ? 'maybe' : 'task'), remind: /^remind/i.test(said) }
      }
      return null
    },
    run: function add({ words, kind, remind }, { now, data }) {
      const when = (remind && dayFirst(words, now)) || readWhen(words, now)
      const rest = when.rest.replace(remind ? /^(?:to|the|my) /i : /^to /i, '').replace(/ (?:on|at|for|to)$/i, '')
      if (!asTitle(rest)) return { say: ['What should I call it?'], reply: (_, ctx) => add({ words: `${ctx.said} ${words}`.trim(), kind }, ctx) }
      // "Meeting notes" with no day is something to do, not a meeting.
      return kind === 'event' || (kind === 'maybe' && (when.day || when.time)) ? addEvent({ ...when, rest }, now) : addTask({ ...when, rest }, now, data)
    },
  },
  {
    id: 'move',
    group: 'Planner',
    examples: ['Move the dentist to Friday', 'Make it 7'],
    changes: true,
    days: true,
    hear: hearMove,
    run: runMove,
  },
  {
    id: 'late',
    group: 'Planner',
    examples: ['What’s late?'],
    changes: false,
    hear: (t) => (/^(what('s| is|s)?|what (tasks|things) are|show me what's|anything|is anything) (late|overdue|past due)( today)?$/.test(t) ? {} : null),
    run: (_, { data, now }) => {
      const today = todayKey(now)
      const { overdue } = getTodayGroups(data.tasks, today)
      if (!overdue.length) return { say: ['Nothing is late.'] }
      const once = overdue.filter((t) => !t.repeat)
      const moves = once.map((t) => ({ id: t.id, from: t.dueDate, to: today }))
      const panel = { title: 'Late', rows: overdue.map((t) => [t.title, `since ${fromDateKey(t.dueDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`]) }
      const say = [`${someOf(overdue.map((t) => t.title))} ${overdue.length === 1 ? 'is' : 'are'} late.`]
      if (!once.length) return { say, panel }
      const them = once.length === overdue.length ? (once.length === 1 ? 'it' : 'them') : once.length === 1 ? once[0].title : `the ${once.length} that don’t repeat`
      return {
        say: [...say, `Shall I move ${them} to today?`],
        panel,
        choices: yesOrNo({
          yes: 'Move to today',
          no: once.length === 1 ? 'Leave it' : 'Leave them',
          stay: once.length === 1 ? 'It stays where it is.' : 'They stay where they are.',
          run: () => ({ say: ['Done.', `${someOf(once.map((t) => t.title))} ${once.length === 1 ? 'is' : 'are'} on today’s list.`], change: { make: (d) => ({ ...d, tasks: moveTasks(d.tasks, moves, now) }), back: once.length === 1 ? `${once[0].title} is back where it was.` : 'They are back where they were.' } }),
        }),
      }
    },
  },
  {
    id: 'free',
    group: 'Planner',
    examples: ['When am I free Thursday?'],
    changes: false,
    days: true,
    hear: (_, { said, now }) => {
      const m = said.match(/^(?:when am i|when i'm|am i|what time am i|do i have (?:any )?(?:free )?time|when do i have (?:any )?(?:free )?time) ?(?:free|available|open|busy)?(?: (.*))?$/i)
      if (!m || !/free|available|open|busy|time/i.test(said)) return null
      const week = WEEKS[(m[1] ?? '').toLowerCase()]
      if (week !== undefined) return { week }
      const when = readWhen(m[1] ?? '', now)
      return when.rest ? null : { ...when, day: dayFor(when, now) }
    },
    run: (asked, { data, now }) => (asked.week === undefined ? tellFree(asked, data, now) : tellFreeWeek(asked.week, data, now)),
  },
  {
    id: 'day',
    group: 'Planner',
    examples: ['What’s on tomorrow?', 'What’s on this week?'],
    changes: false,
    days: true,
    hear: (_, { said, now }) => {
      const words = said.match(new RegExp(`^(?:what (?:do|have) i (?:have|got)(?: (?:on|planned|going on|to do|scheduled|due))?|what am i doing|how(?:'s| is| does) (?:my )?|do i have (?:anything|plans)(?: on)?|show me|what does|(?:and )?(?:what|how) about|and|what(?:'s| is|s)?(?: (?:on|happening|planned|due|up|scheduled|my schedule|my day|my plan))?) ${DAYS}(.+?)(?: look(?:ing)?(?: like)?)?$`, 'i'))?.[1]
      if (!words) return null
      const week = WEEKS[said.match(/(?:this|the|my|next) week(?:end)?/i)?.[0].toLowerCase()]
      if (week !== undefined && /^(?:my |the |this |next )?(?:week|weekend)$/i.test(words)) return { week }
      // The words before it can take "this" or "next" off the day, so it's read from what was said.
      const asked = said.replace(/ look(?:ing)?(?: like)?$/i, '')
      const rough = onlyDay(words, now)
      const when = rough && (onlyDay(asked.match(/(?:\b(?:this|next|last|day after|the)\s)?\S+(?: \d+(?:st|nd|rd|th)?)?$/i)?.[0] ?? '', now) ?? rough)
      return when && when.day !== todayKey(now) ? { day: when.day } : null
    },
    run: ({ day, week }, { data, now }) => {
      if (day) return tellDay(data, day, now)
      return tellWeek(data, daysOf(week, todayKey(now)), nameOfWeek(week), now)
    },
  },
  {
    id: 'habits',
    group: 'Planner',
    examples: ['How are my habits?'],
    changes: false,
    hear: (t) => (/^(how are my habits( doing| going)?( today)?|how am i doing (with|on) my habits|what habits (are|do i have) (left|open|to do)( today)?|(what are )?my habits( for)? today|habit check)$/.test(t) ? {} : null),
    run: (_, { data, now }) => {
      const today = todayKey(now)
      const list = (data.habits ?? []).filter((h) => !h.archived)
      const routines = (data.routines ?? []).filter((r) => isScheduled(r, today))
      if (!list.length && !routines.length) return { say: ['You have no habits yet.'], choices: [{ label: 'Open Habits', view: 'habits' }] }
      const rows = [...list.map((h) => ({ name: h.name, met: habitProgress(h, today).met, ...habitProgress(h, today), streak: habitStreak(h, today), h })), ...routines.map((r) => ({ name: r.name, ...dayProgress(r, today), target: dayProgress(r, today).total, met: dayProgress(r, today).complete, streak: 0 }))]
      const open = rows.filter((r) => !r.met)
      const best = rows.filter((r) => r.h && r.streak > 1).sort((a, b) => b.streak - a.streak)[0]
      return {
        say: [open.length ? `${open.length < rows.length ? `${rows.length - open.length} of ${rows.length} ${rows.length - open.length === 1 ? 'is' : 'are'} on track. ` : ''}Still open: ${someOf(open.map((r) => r.name))}.` : 'All of your habits are on track.', ...(best ? [`${best.name} has the longest streak, ${describeStreak(best.h, best.streak)}.`] : [])],
        panel: { title: 'Habits', rows: rows.map((r) => [r.name, r.met ? '✓' : `${r.done} of ${r.target}`]) },
      }
    },
  },
  {
    id: 'when-is',
    group: 'Planner',
    examples: ['When is the dentist?'],
    changes: false,
    hear: (_, { said, data, now }) => {
      const words = said.match(/^(?:when(?:'s| is| do i have| does)|what (?:day|time) is) (?:the |my )?(.+?)(?: (?:due|start|again))?$/i)?.[1]
      const found = words ? search(words, data, todayKey(now)) : []
      return found.length ? { found } : null
    },
    run: ({ found }, { now }) => {
      const today = todayKey(now)
      const [x] = found
      if (!x.day) return { say: [`${x.name} has no date yet.`], it: { kind: x.kind, id: x.id } }
      return {
        say: [`${x.name} ${x.day < today ? 'was due' : 'is'} ${where(x, today)}.`, ...(x.day > addDays(today, 1) ? [`That is in ${daysBetween(today, x.day)} days.`] : [])],
        ...(found.length > 1 ? { panel: { title: 'All of them', rows: found.slice(0, 12).map((f) => [f.name, f.day ? `${fromDateKey(f.day).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}${f.time ? `, ${formatTime(f.time)}` : ''}` : 'no date']) } } : {}),
        it: { kind: x.kind, id: x.id },
      }
    },
  },
]
