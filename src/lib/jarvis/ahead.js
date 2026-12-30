// Looking things up before Claude asks for them (Step 279). Each time Claude looks something up, the question goes
// there and back once more, and you wait for it. When a question names a day, or something in the planner, it's plain
// what it will look up first, so that goes along with the question. Only what the question itself is about.

import { addDays, fromDateKey, todayKey } from '../dates'
import { matching, plainWords } from './words'

const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']
/** About something else than plans, even with a day in it. */
const ELSEWHERE = /\b(weather|forecast|rain|umbrella|snow|sunny|temperature|news|score|traffic|spend|spent|spending|cost|budget|bills?|owe|paid|payday|money|slept|sleep|sleeping|weigh|weight|recipe|note|notes|wrote|write)\b/
const COMMON = new Set('about after again also anything around because been before book books breakfast lunch dinner call cancel change could delete does done down event evening every find finish finished from give going have help here into just know last late later like look make many maybe meeting minutes more morning move much need next noon nothing please plan plans push really remind remove schedule shall should shove something still task tasks than that them then there these they thing things think this time today tomorrow tonight until want week weekend what when where which will with work would your'.split(' '))

/** The days a question is about, [from, to], or null. */
export function daysIn(said, now) {
  const t = plainWords(said)
  if (ELSEWHERE.test(t) || /\b(yesterday|last|ago|month|year)\b/.test(t)) return null
  const today = todayKey(now)
  const weekday = fromDateKey(today).getDay()
  const days = []
  if (/\b(today|tonight|this (morning|afternoon|evening)|my day|right now)\b/.test(t)) days.push(today)
  if (/\btomorrow\b/.test(t)) days.push(today, addDays(today, 1))
  if (/\b(tired|wiped|exhausted|beat|can wait|too much)\b/.test(t)) days.push(today, addDays(today, 1))
  if (/\bnext week\b/.test(t)) {
    const monday = addDays(today, ((8 - weekday) % 7) || 7)
    days.push(monday, addDays(monday, 6))
  } else if (/\b(this|my|the|rest of the) week\b/.test(t)) days.push(today, addDays(today, 6))
  if (/\bweekend\b/.test(t) && !/\bnext weekend\b/.test(t)) {
    const saturday = weekday === 0 ? today : addDays(today, 6 - weekday)
    days.push(saturday, weekday === 0 ? today : addDays(saturday, 1))
  }
  WEEKDAYS.forEach((name, i) => {
    if (!new RegExp(`\\b${name}s?\\b`).test(t)) return
    const day = addDays(today, (i - weekday + 7) % 7 || 7)
    days.push(day, ...(new RegExp(`\\bnext ${name}\\b`).test(t) ? [addDays(day, 7)] : []))
  })
  if (!days.length) return null
  days.sort()
  return [days[0], days.at(-1)]
}

/** Up to two words of it that are in the name of only a few open tasks or coming events. data: as Claude may see it. */
export function namesIn(said, data, now) {
  const today = todayKey(now)
  const items = [...(data.tasks ?? []).filter((t) => !t.completed && t.status !== 'cancelled'), ...(data.calendar?.events ?? []).filter((e) => e.repeat || (e.endDate ?? e.date) >= today)]
  const seen = new Set()
  const words = []
  for (const word of plainWords(said).split(' ')) {
    if (word.length < 4 || COMMON.has(word) || WEEKDAYS.includes(word)) continue
    const hits = matching(word, items, (x) => x.title)
    if (!hits.length || hits.length > 3 || hits.every((x) => seen.has(x.id))) continue
    hits.forEach((x) => seen.add(x.id))
    words.push(word)
  }
  return words.slice(0, 2)
}

/** What to look up for it already: [[tool, input]]. */
export function lookAhead(said, data, now) {
  const days = daysIn(said, now)
  return [...(days ? [['look_at_days', { from: days[0], to: days[1] }]] : []), ...namesIn(said, data, now).map((words) => ['find', { words }])]
}
