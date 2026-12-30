// What JARVIS brings up by himself (Step 283): a bill due tomorrow, two things at once, a string of short nights.
// Fixed rules over the planner's own lists, on the device, so it costs nothing and nothing is sent to work it out.
// The card that shows it is JarvisNudge.jsx; "What should I know?" gives the same list; and the evening before, a
// reminder brings the part about tomorrow to a phone while the app is closed (reminders.js).

import { billsBetween } from '../bills'
import { clockKey } from '../dashboard'
import { addDays, daysBetween, todayKey } from '../dates'
import { habitStreak, tickedToday } from '../habits'
import { entryFor, sleepHours } from '../health'
import { datesNow } from '../importantDates'
import { getTodayGroups } from '../tasks'
import { nextTrip } from '../travel'
import { plural, sayTime, someOf, timedToday } from './next'

const SOON = 20 // minutes before an event
const SHORT_NIGHT = 6 // hours
const NIGHTS = 3
const EARLY = { from: '04:00', to: '07:00' } // before that it still belongs to the night
const MANY_LATE = 3
const STREAK = 5
const DATE_DAYS = [7, 3, 1, 0]
const EVENING = 18
const LONG = 60

const clip = (t) => (t.length > LONG ? `${t.slice(0, LONG).trim()}…` : t)
const minutes = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3))
const away = (n) => (n === 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n} days`)
const are = (n) => (n === 1 ? 'is' : 'are')

/** Two things at the same time that day, from `clock` on: [first, second], or null. */
export function clashOn(data, day, clock = '') {
  const list = timedToday(data, day)
  for (const [i, a] of list.entries()) {
    const b = list.slice(i + 1).find((x) => x.at >= clock && (x.at === a.at || (a.end && (a.end < a.at || x.at < a.end))))
    if (b) return [a, b]
  }
  return null
}
const inWords = ([a, b], when) => (a.at === b.at ? `You have two things at ${sayTime(a.at)} ${when}: ${clip(a.title)} and ${clip(b.title)}.` : `${clip(b.title)} at ${sayTime(b.at)} ${when} starts before ${clip(a.title)} ends.`)

const owedOn = (data, day, today) => billsBetween(data.bills ?? [], day, day, today, { includeOverdue: false }).filter((b) => b.date === day && !b.bill.autopay)
const earlyOn = (data, day) => timedToday(data, day).find((x) => x.at >= EARLY.from && x.at < EARLY.to) ?? null

/** What to know the evening before `day`, in short lines for a phone. today: which bills are owed is counted from here. */
export function linesFor(data, day, today) {
  const bills = owedOn(data, day, today).map((b) => b.bill.name)
  const clash = clashOn(data, day)
  const early = earlyOn(data, day)
  return [
    bills.length && `${someOf(bills.map(clip))} ${are(bills.length)} due tomorrow`,
    clash && `Two things at once tomorrow: ${clip(clash[0].title)} and ${clip(clash[1].title)}`,
    early && `An early start: ${clip(early.title)} at ${sayTime(early.at)}`,
  ].filter(Boolean)
}

/**
 * Everything worth bringing up now, the most pressing first:
 *   { id, kind, again, show, say, view, label }
 *   id, again   the same thing isn't brought up again for this many days
 *   show, say   the sentence, and what's said out loud when nobody asked: without what's private
 *   view, label the page it's about, and its button
 * parts: what a briefing may tell (prefs.js).
 */
export function headsUp(data, now, parts = ['tasks', 'money', 'airforce', 'habits', 'dates']) {
  const today = todayKey(now)
  const tomorrow = addDays(today, 1)
  const clock = clockKey(now)
  const hour = now.getHours()
  const out = []
  const add = (kind, id, show, more) => out.push({ kind, id: `${kind}:${id}`, again: 1, show, say: show, ...more })
  const has = (part) => parts.includes(part)
  const planner = { view: 'planner', label: 'Open the calendar' }

  if (has('tasks')) {
    for (const e of timedToday(data, today)) {
      const left = minutes(e.at) - minutes(clock)
      // (A task with a time has its own reminder.)
      if (!e.task && left > 0 && left <= SOON) add('soon', `${today} ${e.at} ${e.title}`, `${clip(e.title)} is in ${plural(left, 'minute')}, at ${sayTime(e.at)}.`, planner)
    }
    for (const [day, from, when] of [[today, clock, 'today'], [tomorrow, '', 'tomorrow']]) {
      const clash = clashOn(data, day, from)
      if (clash) add('clash', `${day} ${clash.map((x) => `${x.at} ${x.title}`).join(' / ')}`, inWords(clash, when), planner)
    }
  }
  if (has('money')) {
    const page = { view: 'bills', label: 'Open bills' }
    const late = billsBetween(data.bills ?? [], today, today, today).filter((b) => b.date < today && !b.bill.autopay)
    const names = [...new Set(late.map((b) => b.bill.name))]
    if (names.length) add('owed', names.join(' / '), `${someOf(names.map(clip))} ${are(names.length)} overdue.`, { again: 3, say: `${names.length === 1 ? 'One bill is' : `${names.length} bills are`} overdue.`, ...page })
    for (const [day, when] of [[today, 'today'], [tomorrow, 'tomorrow']]) {
      const due = owedOn(data, day, today)
      if (due.length) add('bill', `${day} ${when} ${due.map((b) => b.id).join(' ')}`, `${someOf(due.map((b) => clip(b.bill.name)))} ${are(due.length)} due ${when}.`, { say: `${due.length === 1 ? 'A bill is' : `${due.length} bills are`} due ${when}.`, ...page })
    }
  }
  if (has('dates')) {
    const soon = datesNow(data.dates ?? [], today)
      .filter((d) => !d.done && d.date && d.date >= today)
      .map((d) => ({ ...d, days: daysBetween(today, d.date) }))
      .filter((d) => d.days <= d.remindDays && (d.days === d.remindDays || DATE_DAYS.includes(d.days)))
      .sort((a, b) => a.days - b.days)
    for (const d of soon.slice(0, 2)) add('date', `${d.id} ${d.date} ${d.days}`, `${clip(d.title)} is ${away(d.days)}.`, { view: 'dates', label: 'Open dates' })
    const trip = nextTrip(data.travel?.trips ?? [], today)
    const days = trip ? daysBetween(today, trip.startDate) : null
    if (days === 1 || days === 2) add('trip', `${trip.id} ${trip.startDate}`, `${clip(trip.name)} starts ${away(days)}.`, { again: 7, view: 'travel', label: 'Open trips' })
  }
  const nights = Array.from({ length: NIGHTS }, (_, i) => sleepHours(entryFor(data.health?.entries ?? [], addDays(today, -i))))
  if (has('airforce') && nights.every((h) => h != null && h < SHORT_NIGHT)) add('sleep', 'short', `You have slept under ${SHORT_NIGHT} hours ${NIGHTS} nights running.`, { again: 4, say: 'You could do with some rest.', view: 'health', label: 'Open health' })
  if (has('tasks')) {
    const { overdue, dueToday, doneToday } = getTodayGroups(data.tasks, today)
    if (overdue.length >= MANY_LATE) {
      const oldest = overdue.reduce((a, b) => (a.dueDate < b.dueDate ? a : b))
      add('late', 'many', `${overdue.length} tasks are late, the oldest being ${clip(oldest.title)}.`, { again: 3, view: 'today', label: 'Open Today' })
    }
    if (hour >= EVENING) {
      const early = earlyOn(data, tomorrow)
      if (early) add('early', tomorrow, `Tomorrow starts early: ${clip(early.title)} at ${sayTime(early.at)}.`, planner)
    }
    if (doneToday.length >= 3 && !overdue.length && !dueToday.length) add('done', today, 'Everything on today’s list is done.', { view: 'today', label: 'Open Today' })
  }
  if (has('habits') && hour >= EVENING + 1) {
    const kept = (data.habits ?? [])
      .filter((h) => !h.archived && h.period === 'day' && !tickedToday(h, today))
      .map((h) => ({ name: h.name, n: habitStreak(h, today) }))
      .filter((h) => h.n >= STREAK)
      .sort((a, b) => b.n - a.n)
    if (kept.length) add('streak', today, `${clip(kept[0].name)} is still open today, after ${kept[0].n} days in a row.`, { view: 'habits', label: 'Open habits' })
  }
  return out
}

/** What hasn't been brought up lately. told: { id: the day it was }. */
export const untold = (items, told, today) => items.filter((i) => !(told[i.id] && daysBetween(told[i.id], today) < i.again))

export const TOLD_KEY = 'premium-planner:jarvis-told'
const KEPT_DAYS = 30
export function readTold(storage = globalThis.localStorage) {
  try {
    const all = JSON.parse(storage?.getItem(TOLD_KEY) ?? '{}')
    return all && typeof all === 'object' && !Array.isArray(all) ? all : {}
  } catch {
    return {}
  }
}
/** Each device keeps its own list, so each one brings a thing up once. */
export function markTold(items, today, storage = globalThis.localStorage) {
  const kept = Object.entries(readTold(storage)).filter(([, day]) => typeof day === 'string' && Math.abs(daysBetween(day, today)) < KEPT_DAYS)
  try {
    storage?.setItem(TOLD_KEY, JSON.stringify(Object.fromEntries([...kept, ...items.map((i) => [i.id, today])])))
  } catch {
    // Private windows can block storage: it can then come up again later.
  }
}

const QUESTION = /^(?:(?:is there |do you have |got )?(?:anything|something) (?:else )?(?:(?:that )?i (?:should|need to|ought to) (?:know|worry about|be aware of)|to report|worth knowing|important|urgent)(?: (?:about|for))?(?: (?:today|now|tonight|tomorrow))?|what (?:should|do) i (?:need to )?know(?: about)?(?: (?:today|now|tonight|tomorrow))?|(?:give me (?:a |the )?)?heads up|what did you want to (?:say|tell me)|what were you (?:saying|going to say))$/
const MOST_SAID = 4

export const HEADS_UP = {
  id: 'heads-up',
  examples: ['What should I know?'],
  changes: false,
  hear: (t) => (QUESTION.test(t) ? {} : null),
  run: (_, { data, now, parts }) => {
    const items = headsUp(data, now, parts)
    if (!items.length) return { say: ['Nothing that needs you.', 'All is quiet.'] }
    const pages = [...new Map(items.map((i) => [i.view, { label: i.label, view: i.view }])).values()].slice(0, 2)
    return { say: [...items.slice(0, MOST_SAID).map((i) => i.show), ...(items.length > MOST_SAID ? [`And ${plural(items.length - MOST_SAID, 'more thing')}, on the list.`] : [])], ...(items.length > MOST_SAID ? { panel: { title: 'Worth knowing', rows: items.map((i) => [i.show, '']) } } : {}), choices: pages }
  },
}
