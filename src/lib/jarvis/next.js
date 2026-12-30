// "What's next?" (Step 268): the next thing today, what's left, and what's late, in a sentence or two.
// It reads the planner's own lists and rules, so the answer always matches Today and the Calendar.

import { homeName, homeToday } from '../airforce/home'
import { carryOver } from '../airforce/plan'
import { schedule } from '../airforce/schedule'
import { eventItems } from '../calendarEvents'
import { clockKey } from '../dashboard'
import { addDays, daysBetween, fromDateKey, todayKey } from '../dates'
import { datesByDay } from '../importantDates'
import { getTodayGroups, isOpen } from '../tasks'
import { endTimeOf, formatTime } from '../time'

const LOOK_AHEAD = 30
const SOON = 180 // minutes
const minutes = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3))
export const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`

/** "3 PM", "3:30 PM". */
export const sayTime = (t) => formatTime(t).replace(':00', '')

/** 130 → "2 hours and 10 minutes". */
export function sayMinutes(n) {
  const h = Math.floor(n / 60)
  const m = n % 60
  return [h && plural(h, 'hour'), m && plural(m, 'minute')].filter(Boolean).join(' and ')
}

/** "today", "tomorrow", "on Thursday", "on March 9". */
export function sayDay(day, today) {
  const away = daysBetween(today, day)
  if (away === 0) return 'today'
  if (away === 1) return 'tomorrow'
  return `on ${fromDateKey(day).toLocaleDateString('en-US', away > 0 && away < 7 ? { weekday: 'long' } : { month: 'long', day: 'numeric', ...(Math.abs(away) > 180 && day.slice(0, 4) !== today.slice(0, 4) ? { year: 'numeric' } : {}) })}`
}

export const listed = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`)
export const someOf = (names, most = 3) => (names.length > most ? listed([...names.slice(0, most - 1), `${names.length - most + 1} more`]) : listed(names))

/** An amount in a title is shown, never said out loud. */
export const quiet = (text) => text.replace(/[−-]?[$€£¥]\s*\d[\d,]*(\.\d+)?|\d[\d,]*(\.\d+)?\s*(dollars?|bucks|usd)\b/gi, 'an amount')

/** Everything with a time today, earliest first: { title, at, end }. `done` ones are left out. */
export function timedToday({ tasks, calendar }, today) {
  const events = new Map((calendar?.events ?? []).map((e) => [e.id, e]))
  return [
    ...tasks.filter((t) => isOpen(t) && t.status !== 'waiting' && t.dueDate === today && t.time).map((t) => ({ title: t.title, at: t.time, end: t.duration ? endTimeOf(t.time, t.duration) : null, task: true })),
    ...(eventItems(calendar, today, today)[today] ?? []).filter((e) => e.at).map((e) => ({ title: e.title, at: e.at, end: events.get(e.own)?.endTime ?? null, task: false })),
  ].sort((a, b) => a.at.localeCompare(b.at))
}

/** The first thing after today: { title, day, at }. */
function firstAhead({ tasks, calendar, dates }, today) {
  const from = addDays(today, 1)
  const to = addDays(today, LOOK_AHEAD)
  const found = [
    ...tasks.filter((t) => isOpen(t) && t.status !== 'waiting' && t.dueDate >= from && t.dueDate <= to).map((t) => ({ title: t.title, day: t.dueDate, at: t.time })),
    ...Object.entries(eventItems(calendar, from, to)).flatMap(([day, list]) => list.map((e) => ({ title: e.title, day, at: e.at || null }))),
    ...Object.entries(datesByDay(dates ?? [], from, to)).flatMap(([day, list]) => list.map((d) => ({ title: d.title, day, at: null }))),
  ]
  // On the same day, something with a time is more useful to hear about.
  return found.sort((a, b) => a.day.localeCompare(b.day) || (a.at ?? '99').localeCompare(b.at ?? '99'))[0] ?? null
}

/** Today's part of the Air Force plan, by name: { left, done }. */
export function studyToday(airforce, today) {
  if (!airforce?.start) return { left: [], done: [] }
  const af = carryOver(airforce)
  const plan = schedule(af, today)
  return { left: homeToday(af, plan, today).left.map(homeName), done: (plan.days.get(today) ?? []).filter((e) => e.done).map(homeName) }
}

/** { say: [sentences], panel: { title, rows: [[name, detail]] } } */
export function whatsNext(data, now = new Date()) {
  const today = todayKey(now)
  const clock = clockKey(now)
  const timed = timedToday(data, today)
  // An end before the start is after midnight.
  const during = timed.filter((x) => x.at <= clock && x.end && (x.end > clock || x.end < x.at)).at(-1)
  const next = timed.find((x) => x.at >= clock && x !== during)
  const { overdue, dueToday } = getTodayGroups(data.tasks, today)
  // Timed tasks whose time has gone by are still to do.
  const missed = timed.filter((x) => x.task && x.at < clock && x !== during)
  const anytime = [...missed.map((x) => x.title), ...dueToday.filter((t) => !t.time).map((t) => t.title), ...studyToday(data.airforce, today).left]

  const say = []
  if (during) say.push(`You are in the middle of ${during.title}, until ${sayTime(during.end)}.`)
  if (next) {
    const left = minutes(next.at) - minutes(clock)
    say.push(left ? `${during ? 'After that' : 'Next'} is ${next.title}, at ${sayTime(next.at)}.` : `${next.title} is now.`)
    if (left && !during && left <= SOON) say.push(`That leaves you ${sayMinutes(left)}.`)
    // With hours to spare, what has no time is more use than how many.
    if (left > SOON && !during && anytime.length) say.push(`Until then, there is still ${someOf(anytime)}.`)
  } else if (anytime.length) {
    say.push(`${during ? 'After that' : timed.length ? 'Nothing else has a time today' : 'Nothing has a time today'}, ${during ? 'there is' : 'but there is still'} ${someOf(anytime)}.`)
  } else if (!during) {
    const ahead = overdue.length ? null : firstAhead(data, today)
    say.push(overdue.length ? 'Nothing else is planned for today.' : timed.length || dueToday.length ? 'That is everything for today.' : 'Your day is clear.')
    if (ahead) say.push(`The next thing is ${ahead.title}, ${sayDay(ahead.day, today)}${ahead.at ? ` at ${sayTime(ahead.at)}` : ''}.`)
  }
  if (overdue.length) say.push(overdue.length === 1 ? `${overdue[0].title} is late.` : `${overdue.length} things are late.`)

  const rows = [
    ...overdue.map((t) => [t.title, 'late']),
    ...timed.filter((x) => x === during || x.at >= clock).map((x) => [x.title, x === during ? 'now' : formatTime(x.at)]),
    ...anytime.map((title) => [title, 'today']),
  ]
  return { say: say.map(quiet), panel: rows.length ? { title: 'Still today', rows } : null }
}
