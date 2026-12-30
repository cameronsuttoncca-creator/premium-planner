// The morning briefing and the evening wrap-up (Step 269), from the same lists and rules as the planner's pages.
//
// Both return { say, about, panel, choices? }:
//   say, about   the sentences, and the part of the list beside it each one is about (null for none)
//   panel        { title, groups: [{ id, title, rows: [[name, detail]] }] }: everything, also what isn't said
//   choices      the wrap-up's question: move what's left to tomorrow, or leave it (see words.js)

import { billsBetween } from '../bills'
import { eventItems } from '../calendarEvents'
import { clockKey } from '../dashboard'
import { addDays, daysBetween, fromDateKey, greetingFor, todayKey } from '../dates'
import { tickedToday } from '../habits'
import { isRestDay, plannedWorkout } from '../health'
import { datesNow } from '../importantDates'
import { formatMoney } from '../money'
import { nextPayday } from '../paychecks'
import { getPlannerDays, moveTasks } from '../planner'
import { dayProgress, isScheduled } from '../routines'
import { getTodayGroups, isOpen } from '../tasks'
import { formatTime } from '../time'
import { nextTrip } from '../travel'
import { listed, plural, quiet, sayDay, sayTime, someOf, studyToday, timedToday } from './next'
import { yesOrNo } from './words'

const MOST_WORDS = 105 // about 45 seconds
const LONG_TITLE = 60
const PAYDAY_AHEAD = 7
const TRIP_AHEAD = 60
const DATE_DAYS = [7, 3, 1, 0] // the same days before a date as the morning reminder
const PAYDAY = /\bpay ?(day|check)\b/i

const clip = (t) => (t.length > LONG_TITLE ? `${t.slice(0, t.lastIndexOf(' ', LONG_TITLE) + 1 || LONG_TITLE).trim()}…` : t)
const some = (names) => someOf(names.map(clip))
const are = (n) => (n === 1 ? 'is' : 'are')
/** "Ch 5: read, notes" → "Chapter 5 (read and notes)"; "Workout: run + strength" → "the run and strength workout". */
export const studyWords = (name) =>
  name
    .replace(/^Ch (\d+)(?:–(\d+))?: (.+)$/, (_, from, to, steps) => `${to ? `Chapters ${from} to ${to}` : `Chapter ${from}`} (${listed(steps.split(', '))})`)
    .replace(/^Workout: (.+)$/, (_, kind) => `the ${kind.replace(/ \+ /g, ' and ').replace(/ day$/, '')} workout`)

/** Collects the sentences and the list, and leaves out what you switched off and what's empty. */
function collect(parts) {
  const say = []
  const about = []
  const groups = []
  return {
    say,
    about,
    groups,
    tell(text, id = null) {
      say.push(quiet(text))
      about.push(id)
    },
    group: (id, title, rows) => rows.length && groups.push({ id, title, rows }),
    has: (part) => parts.includes(part),
  }
}

/** Today's habits and routines: { open, done } by name. Weekly and monthly habits aren't owed on any one day. */
function habitsToday({ habits = [], routines = [] }, today) {
  const list = [
    ...habits.filter((h) => !h.archived && h.period === 'day').map((h) => [h.name, tickedToday(h, today)]),
    ...routines.filter((r) => isScheduled(r, today) && r.steps?.length).map((r) => [r.name, dayProgress(r, today).complete]),
  ]
  return { open: list.filter(([, done]) => !done).map(([name]) => name), done: list.filter(([, done]) => done).map(([name]) => name) }
}

/** Study and today's workout, from the Air Force plan or else the Health page's routine. */
function training(data, today) {
  const study = studyToday(data.airforce, today)
  const day = data.airforce?.start || !data.health?.workout ? null : plannedWorkout(data.health.workout, today)
  return day && !isRestDay(day) ? { ...study, left: [...study.left, `Workout: ${(day.title || 'today’s').toLowerCase()}`] } : study
}

/** What there is to pay today and tomorrow, what's late, and the next payday. */
function moneySoon(data, today, events) {
  const tomorrow = addDays(today, 1)
  const row = (b) => ({ name: b.bill.name, date: b.date, late: b.date < today, more: [b.amount ? formatMoney(b.amount) : '', b.bill.autopay ? 'autopay' : ''] })
  const bills = billsBetween(data.bills ?? [], today, tomorrow, today)
    .filter((b) => b.date >= today || !b.bill.autopay)
    .map(row)
  const noted = [today, tomorrow].flatMap((day) => (events[day] ?? []).filter((e) => e.money).map((e) => ({ name: e.title, date: day, late: false, noted: true, more: [] })))
  const pay = nextPayday(data.paychecks, today)
  const said = noted.find((e) => PAYDAY.test(e.name))
  const payday = said && (!pay || said.date < pay.date) ? { date: said.date, amount: null } : pay && pay.days <= PAYDAY_AHEAD ? pay : null
  return { due: [...bills, ...noted.filter((e) => !PAYDAY.test(e.name))], payday }
}

const away = (n) => (n === 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n} days`)

export function morningBriefing(data, now, parts) {
  const today = todayKey(now)
  const tomorrow = addDays(today, 1)
  const clock = clockKey(now)
  const events = eventItems(data.calendar, today, tomorrow)
  const c = collect(parts)
  c.tell(`${greetingFor(now)}.`)
  c.tell(`It is ${fromDateKey(today).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}.`)
  const opening = c.say.length

  if (c.has('tasks')) {
    const { overdue, dueToday } = getTodayGroups(data.tasks, today)
    if (overdue.length) c.tell(`${some(overdue.map((t) => t.title))} ${are(overdue.length)} late.`, 'late')
    c.group('late', 'Late', overdue.map((t) => [t.title, `since ${fromDateKey(t.dueDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`]))
    const money = new Set((events[today] ?? []).filter((e) => e.money).map((e) => e.title))
    const all = timedToday(data, today).filter((x) => x.task || !money.has(x.title))
    const timed = all.filter((x) => x.at >= clock || (x.end && (x.end > clock || x.end < x.at)))
    // A task whose time has gone by is still to do.
    const anytime = [
      ...(events[today] ?? []).filter((e) => !e.at && !e.money).map((e) => e.title),
      ...all.filter((x) => x.task && !timed.includes(x)).map((x) => x.title),
      ...dueToday.filter((t) => !t.time).map((t) => t.title),
    ]
    const n = timed.length + anytime.length
    if (!n) c.tell('Nothing is planned for today.', 'today')
    else if (!timed.length) c.tell(`Today you have ${some(anytime)}.`, 'today')
    else {
      const first = `${clip(timed[0].title)} at ${sayTime(timed[0].at)}`
      c.tell(n === 1 ? `Today you have ${first}.` : `You have ${n} things today, starting with ${first}.`, 'today')
      if (anytime.length) c.tell(`At any time: ${some(anytime)}.`, 'today')
    }
    c.group('today', 'Today', [...timed.map((x) => [x.title, formatTime(x.at)]), ...anytime.map((t) => [t, ''])])
  }

  if (c.has('money')) {
    const { due, payday } = moneySoon(data, today, events)
    const names = (test) => [...new Set(due.filter(test).map((b) => b.name))]
    const late = names((b) => b.late)
    const now_ = names((b) => b.date === today && !b.noted)
    const next = names((b) => b.date === tomorrow && !b.noted)
    // From the calendar: "Blue card statement posts" already says what happens.
    const noted = [today, tomorrow].map((day) => [day, names((b) => b.date === day && b.noted)]).filter(([, list]) => list.length)
    if (late.length) c.tell(`${some(late)} ${are(late.length)} overdue.`, 'money')
    if (now_.length) c.tell(`${some(now_)} ${are(now_.length)} due today.`, 'money')
    if (next.length) c.tell(`${some(next)} ${are(next.length)} due tomorrow.`, 'money')
    for (const [day, list] of noted) c.tell(`On your money calendar ${sayDay(day, today)}: ${some(list)}.`, 'money')
    if (payday) c.tell(`Payday is ${sayDay(payday.date, today)}.`, 'money')
    c.group('money', 'Money', [
      ...due.map((b) => [b.name, [b.late ? 'late' : away(daysBetween(today, b.date)), ...b.more].filter(Boolean).join(' · ')]),
      ...(payday ? [['Payday', [away(daysBetween(today, payday.date)), payday.amount ? formatMoney(payday.amount) : ''].filter(Boolean).join(' · ')]] : []),
    ])
  }

  if (c.has('airforce')) {
    const { left } = training(data, today)
    if (left.length) c.tell(`For training: ${listed(left.slice(0, 3).map(studyWords))}.`, 'airforce')
    c.group('airforce', 'Study and workout', left.map((t) => [t, '']))
  }

  if (c.has('dates')) {
    const soon = datesNow(data.dates ?? [], today)
      .filter((d) => !d.done && d.date && d.date >= today)
      .map((d) => ({ title: d.title, days: daysBetween(today, d.date), from: d.remindDays }))
      .filter((d) => d.days <= d.from)
      .sort((a, b) => a.days - b.days)
    for (const d of soon.filter((d) => d.days === d.from || DATE_DAYS.includes(d.days)).slice(0, 2)) c.tell(`${clip(d.title)} is ${away(d.days)}.`, 'dates')
    const trip = nextTrip(data.travel?.trips ?? [], today)
    const until = trip ? daysBetween(today, trip.startDate) : null
    const going = trip && until <= TRIP_AHEAD
    const day = going && until <= 0 ? `day ${1 - until}` : null
    if (going) c.tell(day ? `It is ${day} of ${clip(trip.name)}.` : `${clip(trip.name)} is ${away(until)}.`, 'dates')
    c.group('dates', 'Coming up', [...soon.map((d) => [d.title, away(d.days)]), ...(going ? [[trip.name, day ?? away(until)]] : [])])
  }

  if (c.has('habits')) {
    const { open } = habitsToday(data, today)
    if (open.length) c.tell(`Habits for today: ${some(open)}.`, 'habits')
    c.group('habits', 'Habits', open.map((h) => [h, '']))
  }

  // The most useful things come first, so what doesn't fit in 45 seconds is the end of it. It's all in the list.
  const count = () => c.say.join(' ').split(/\s+/).length
  let cut = false
  while (count() > MOST_WORDS && c.say.length > opening + 1) {
    c.say.pop()
    c.about.pop()
    cut = true
  }
  if (cut) c.tell('The rest is on the list.')
  return { say: c.say, about: c.about, panel: c.groups.length ? { title: 'Your day', groups: c.groups } : null }
}

/** Tomorrow's first thing: { title, at } or null. Repeats that will land there count too. */
function firstTomorrow(data, today) {
  const day = addDays(today, 1)
  const { tasks, previews } = getPlannerDays(data.tasks, today, day, today)[day]
  const found = [
    ...[...tasks, ...previews.map((p) => p.task)].filter((t) => isOpen(t) && t.status !== 'waiting').map((t) => ({ title: t.title, at: t.time || '' })),
    ...(eventItems(data.calendar, day, day)[day] ?? []).map((e) => ({ title: e.title, at: e.at })),
  ]
  return found.sort((a, b) => (a.at || '99').localeCompare(b.at || '99'))[0] ?? null
}

export function eveningWrapUp(data, now, parts) {
  const today = todayKey(now)
  const tomorrow = addDays(today, 1)
  const clock = clockKey(now)
  const c = collect(parts)
  c.tell(`${greetingFor(now)}.`)
  const { overdue, dueToday, doneToday } = getTodayGroups(data.tasks, today)
  const study = c.has('airforce') ? training(data, today) : { left: [], done: [] }

  const finished = [...(c.has('tasks') ? doneToday.map((t) => t.title) : []), ...study.done.map(studyWords)]
  if (finished.length) c.tell(`You finished ${some(finished)} today.`, 'done')
  else if (c.has('tasks')) c.tell('Nothing was ticked off today.', 'done')
  c.group('done', 'Finished', finished.map((t) => [t, '✓']))

  if (c.has('habits')) {
    const { open, done } = habitsToday(data, today)
    if (open.length) c.tell(`Habits still open: ${some(open)}.`, 'habits')
    else if (done.length) c.tell('Your habits are all done.', 'habits')
    c.group('habits', 'Habits', [...open.map((h) => [h, 'open']), ...done.map((h) => [h, '✓'])])
  }
  if (study.left.length) c.tell(`Not done yet: ${listed(study.left.slice(0, 2).map(studyWords))}.${data.airforce?.start ? ' Your plan will make room for it.' : ''}`, 'airforce')
  c.group('airforce', 'Study and workout', study.left.map((t) => [t, 'open']))

  let offer = null
  if (c.has('tasks')) {
    const first = firstTomorrow(data, today)
    c.tell(first ? `Tomorrow starts with ${clip(first.title)}${first.at ? ` at ${sayTime(first.at)}` : ''}.` : 'Tomorrow has no tasks or events yet.', 'tomorrow')

    const tonight = timedToday(data, today).filter((x) => x.at > clock)
    if (tonight.length) c.tell(`Still to come tonight: ${clip(tonight[0].title)} at ${sayTime(tonight[0].at)}.`, 'tonight')
    const left = [...overdue, ...dueToday.filter((t) => !t.time || t.time <= clock)]
    // Moving one that repeats would move every later one too, so those stay where they are.
    const once = left.filter((t) => !t.repeat)
    c.group('tomorrow', 'Tomorrow', first ? [[first.title, first.at ? formatTime(first.at) : '']] : [])
    c.group('tonight', 'Tonight', tonight.map((x) => [x.title, formatTime(x.at)]))
    c.group('left', 'Left', left.map((t) => [t.title, t.repeat ? 'repeats' : t.dueDate < today ? 'late' : 'open']))
    if (!left.length) c.tell(tonight.length ? 'Nothing else is left.' : 'Nothing is left. A tidy finish.', 'left')
    else c.tell(`${plural(left.length, 'task')} ${are(left.length)} left: ${some(left.map((t) => t.title))}.`, 'left')
    if (once.length) {
      c.tell(`Shall I move ${once.length === left.length ? (left.length === 1 ? 'it' : 'them') : once.length === 1 ? clip(once[0].title) : `the ${once.length} that don’t repeat`} to tomorrow?`, 'left')
      offer = once.map((t) => ({ id: t.id, title: t.title, from: t.dueDate, to: tomorrow }))
    }
  }
  return { say: c.say, about: c.about, panel: c.groups.length ? { title: 'Your day', groups: c.groups } : null, ...(offer ? { choices: moveOrLeave(offer, now) } : {}) }
}

/** The two answers to "Shall I move them to tomorrow?". */
function moveOrLeave(moves, now) {
  const names = some(moves.map((m) => m.title))
  const one = moves.length === 1
  return yesOrNo({
    yes: 'Move to tomorrow',
    hearYes: /^(yes )?move (it|them|those|that)( all)?( to tomorrow)?$/,
    no: one ? 'Leave it' : 'Leave them',
    stay: one ? 'It stays where it is.' : 'They stay where they are.',
    run: () => ({
      say: ['Done.', `${names} ${are(moves.length)} on tomorrow’s list.`],
      change: { make: (d) => ({ ...d, tasks: moveTasks(d.tasks, moves, now) }), back: `${names} ${are(moves.length)} back where ${one ? 'it was' : 'they were'}.` },
    }),
  })
}
