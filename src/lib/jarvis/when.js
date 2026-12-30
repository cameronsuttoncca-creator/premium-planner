// Reading days, times, lengths and repeats out of what was said (Step 270): "dentist Tuesday at 3" is
// "dentist", on Tuesday, at 15:00. They're taken off the end of the words, one by one, so a title that has a day in
// the middle of it ("Read Friday Night Lights tomorrow") keeps it.

import { addDays, daysBetween, fromDateKey, isValidDateKey, toDateKey, todayKey } from '../dates'
import { clockKey } from '../dashboard'

const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december']
const NUMBERS = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fifteen: 15, twenty: 20, thirty: 30, forty: 40, 'forty-five': 45, sixty: 60, ninety: 90 }
const WEEKDAY = '(?:sun|mon|tues?|wed(?:nes)?|thu(?:rs?)?|fri|sat(?:ur)?)(?:day)?'
const MONTH = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)'
const NUMBER = `(?:\\d+|${Object.keys(NUMBERS).join('|')})`
const PART = '(?:morning|afternoon|evening|night)'

export const numberOf = (word) => (/^\d+(\.\d+)?$/.test(word) ? Number(word) : (NUMBERS[word.toLowerCase()] ?? null))
const weekdayOf = (word) => WEEKDAYS.findIndex((d) => d.startsWith(word.toLowerCase().slice(0, 3)))
const monthOf = (word) => MONTHS.findIndex((m) => m.startsWith(word.toLowerCase().slice(0, 3)))
const pad = (n) => String(n).padStart(2, '0')
const clock = (minutes) => `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`
export const minutesOf = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3))

/** The next one of a weekday. The day itself, said on that day, is a week away ("today" is the word for today). */
const nextWeekday = (n, today) => addDays(today, (n - fromDateKey(today).getDay() + 6) % 7 + 1)
const addMonths = (key, n) => {
  const d = fromDateKey(key)
  const last = new Date(d.getFullYear(), d.getMonth() + n + 1, 0).getDate()
  return toDateKey(new Date(d.getFullYear(), d.getMonth() + n, Math.min(d.getDate(), last)))
}
/** "March 4": this year's, or next year's once it's gone by. */
function monthDay(month, day, year, today) {
  const on = (y) => `${y}-${pad(month + 1)}-${pad(day)}`
  if (year) return on(year < 100 ? 2000 + year : year)
  const y = Number(today.slice(0, 4))
  if (isValidDateKey(on(y)) && on(y) >= today) return on(y)
  return [1, 2, 3, 4].map((n) => on(y + n)).find(isValidDateKey) ?? on(y)
}
/** "the 15th": the next 15th. */
function dayOfMonth(day, today) {
  for (let i = 0; i < 12; i++) {
    const key = `${addMonths(`${today.slice(0, 8)}01`, i).slice(0, 8)}${pad(day)}`
    if (isValidDateKey(key) && key >= today) return key
  }
  return null
}

const DAY_WORDS = [
  [`(\\d{4}-\\d\\d-\\d\\d)`, ([d]) => ({ day: d })],
  [`(?:the )?day after tomorrow`, (_, today) => ({ day: addDays(today, 2) })],
  [`(today|tomorrow|yesterday)(?: (${PART}))?`, ([d, part], today) => ({ day: addDays(today, { today: 0, tomorrow: 1, yesterday: -1 }[d.toLowerCase()]), part })],
  [`(tonight|last night)`, ([d], today) => ({ day: addDays(today, /last/i.test(d) ? -1 : 0), part: 'night' })],
  [`this (${PART})`, ([part], today) => ({ day: today, part })],
  [`(${NUMBER}) (days?|weeks?|months?) from (?:now|today)|in (${NUMBER}) (days?|weeks?|months?)`, ([a, au, b, bu], today) => ahead(a ?? b, au ?? bu, today)],
  [`(?:a|one) week from (${WEEKDAY})`, ([d], today) => ({ day: addDays(nextWeekday(weekdayOf(d), today), 7) })],
  [`(?:next|the following) week`, (_, today) => ({ day: addDays(today, 7) })],
  [`next month`, (_, today) => ({ day: addMonths(today, 1) })],
  [`(last|this|next|coming)? ?(${WEEKDAY})(?: (${PART}))?`, ([which, d, part], today) => {
    const n = weekdayOf(d)
    if (/this/i.test(which ?? '') && fromDateKey(today).getDay() === n) return { day: today, part }
    return { day: addDays(nextWeekday(n, today), /last/i.test(which ?? '') ? -7 : 0), part }
  }],
  [`(${MONTH})\\.? (\\d{1,2})(?:st|nd|rd|th)?(?:,? (\\d{4}))?`, ([m, d, y], today) => ({ day: monthDay(monthOf(m), Number(d), Number(y), today) })],
  [`(?:the )?(\\d{1,2})(?:st|nd|rd|th)? (?:of )?(${MONTH})(?:,? (\\d{4}))?`, ([d, m, y], today) => ({ day: monthDay(monthOf(m), Number(d), Number(y), today) })],
  [`(\\d{1,2})/(\\d{1,2})(?:/(\\d{4}|\\d\\d))?`, ([m, d, y], today) => ({ day: monthDay(Number(m) - 1, Number(d), Number(y), today) })],
  [`the (\\d{1,2})(?:st|nd|rd|th)`, ([d], today) => ({ day: dayOfMonth(Number(d), today) })],
]
function ahead(n, unit, today) {
  const count = numberOf(n)
  return { day: /^month/i.test(unit) ? addMonths(today, count) : addDays(today, count * (/^week/i.test(unit) ? 7 : 1)) }
}

const AMPM = '(?: ?([ap])\\.? ?m\\b\\.?)'
const HOUR = '(\\d{1,2})(?:[:. ](\\d\\d))?'
const TIME_WORDS = [
  [`(?:from |between )?${HOUR}${AMPM}? ?(?:-|–|to|until|till|and) ?${HOUR}${AMPM}`, ([h, m, half, h2, m2, half2]) => ({ at: [h, m, half], until: [h2, m2, half2] })],
  [`(?:from|between) ${HOUR}${AMPM}? ?(?:-|–|to|until|till|and) ?${HOUR}`, ([h, m, half, h2, m2]) => ({ at: [h, m, half], until: [h2, m2] })],
  [`(?:at |@ ?|by |around |about )?(noon|midday|midnight)`, ([w]) => ({ at: [w.toLowerCase() === 'midnight' ? 12 : 12, 0, w.toLowerCase() === 'midnight' ? 'a' : 'p'] })],
  [`(?:at |@ ?|by |around |about )?${HOUR}${AMPM}`, ([h, m, half]) => ({ at: [h, m, half] })],
  [`(?:at |@ ?|by |around |about )?(\\d{1,2}):(\\d\\d)`, ([h, m]) => ({ at: [h, m] })],
  [`(?:at |@ ?|by |around |about )${HOUR}(?: o'?clock)?|(\\d{1,2}) o'?clock`, ([h, m, only]) => ({ at: [h ?? only, m] })],
  [`(?:at )?half past (\\d{1,2})`, ([h]) => ({ at: [h, 30] })],
  [`(?:at )?(?:a )?quarter (past|to) (\\d{1,2})`, ([way, h]) => ({ at: way === 'to' ? [(Number(h) + 10) % 12 + 1, 45] : [h, 15] })],
  [`in the (morning|afternoon|evening)|at (night)`, ([part, night]) => ({ part: part ?? night })],
]
const LENGTH = `(half an hour|an hour and a half|${NUMBER}(?: and a half)?(?:\\.\\d+)? ?(?:hours?|hrs?|minutes?|mins?)(?: (?:and )?${NUMBER} ?(?:minutes?|mins?))?)`
export function lengthOf(words) {
  const s = words.toLowerCase()
  if (s === 'half an hour') return 30
  const m = s.match(new RegExp(`^(${NUMBER}(?:\\.\\d+)?)( and a half)? ?(h|m)\\w*( and a half)?(?: (?:and )?(${NUMBER}) ?m\\w*)?$`))
  if (!m) return null
  const n = numberOf(m[1]) + (m[2] || m[4] ? 0.5 : 0)
  return Math.round(m[3] === 'h' ? n * 60 + (m[5] ? numberOf(m[5]) : 0) : n)
}

const every = (unit, interval = 1, more = {}) => ({ repeat: { unit, interval, ...more } })
const REPEAT_WORDS = [
  [`(?:every weekday|(?:on )?weekdays)`, () => every('week', 1, { weekdays: [1, 2, 3, 4, 5] })],
  [`every other (day|week|month|year)`, ([u]) => every(u.toLowerCase(), 2)],
  [`every (\\d+|two|three|four|six) (day|week|month|year)s`, ([n, u]) => every(u.toLowerCase(), numberOf(n))],
  [`every (day|week|month|year)`, ([u]) => every(u.toLowerCase())],
  [`every (morning|afternoon|evening|night)`, ([part]) => ({ ...every('day'), part })],
  [`(daily|weekly|monthly|yearly|annually)`, ([w]) => every({ d: 'day', w: 'week', m: 'month', y: 'year', a: 'year' }[w[0].toLowerCase()])],
  [`every (other )?(${WEEKDAY})(?: (${PART}))?`, ([other, d, part], today) => ({ ...every('week', other ? 2 : 1), day: nextWeekday(weekdayOf(d), addDays(today, -1)), part })],
]

const atEnd = (words, before = '(?:on |for |by |starting |until )?') => new RegExp(`(?:^|[\\s,]+)${before}(?:${words})$`, 'i')
const DAY = DAY_WORDS.map(([w, read]) => [atEnd(w), read])
const TIME = TIME_WORDS.map(([w, read]) => [atEnd(w, ''), read])
const REPEAT = REPEAT_WORDS.map(([w, read]) => [atEnd(w, ''), read])
const FOR = atEnd(LENGTH, 'for ')
const SOON = new RegExp(`(?:^|[\\s,]+)in ${LENGTH}(?: from now)?$`, 'i')

/** Morning or afternoon, when it wasn't said: the hours people mean, and not one that's gone by today. */
function timeOf([h, m, half], { part, isToday, now, near }) {
  const hour = Number(h)
  const minute = Number(m ?? 0)
  if (hour > 23 || minute > 59 || (half && (hour > 12 || !hour))) return null
  if (half) return clock(((hour % 12) + (half.toLowerCase() === 'p' ? 12 : 0)) * 60 + minute)
  if (hour > 12 || !hour) return clock(hour * 60 + minute)
  const am = clock((hour % 12) * 60 + minute)
  const pm = clock(((hour % 12) + 12) * 60 + minute)
  if (part) return /morning/i.test(part) ? am : hour === 12 && /night/i.test(part) ? am : pm
  if (near >= '17:00' && hour >= 5) return pm
  if (near && near < '08:00' && hour >= 4 && hour < 8) return am
  if (hour === 12 || hour < 7) return pm
  return isToday && am <= clockKey(now) && pm > clockKey(now) ? pm : am
}

const isTime = ([h, m, half]) => Number(h) <= (half ? 12 : 23) && Number(m ?? 0) < 60 && (!half || Number(h) > 0)

/**
 * What was said about when: { rest, day, time, endTime, minutes, repeat }, each null when it wasn't.
 * `rest` is what's left of the words. near: the time it had before, so "make it 7" stays in the evening.
 * A time with no day is today's, or tomorrow's once it has gone by (`day` stays null; use dayFor).
 */
export function readWhen(words, now = new Date(), { near = null, isToday = null } = {}) {
  const today = todayKey(now)
  let rest = words.trim().replace(/[.!?,]+$/, '')
  const got = {}
  const take = (list, has) => {
    if (has()) return false
    for (const [re, read] of list) {
      const m = rest.match(re)
      const found = m && read(m.slice(1), today)
      if (!found || ('day' in found && !isValidDateKey(found.day)) || (found.at && !isTime(found.at)) || (found.until && !isTime(found.until))) continue
      for (const [k, v] of Object.entries(found)) if (v != null && got[k] == null) got[k] = v
      rest = rest.slice(0, m.index).trim()
      // "Tuesday, March 9": the weekday goes with it.
      if (list === DAY) rest = rest.replace(new RegExp(`(?:^|\\s+)(?:on )?(${WEEKDAY}),?$`, 'i'), (all, d) => (weekdayOf(d) === fromDateKey(got.day).getDay() ? '' : all)).trim()
      return true
    }
    return false
  }
  for (let more = true; more; ) {
    more = false
    const soon = !got.at && !got.time && rest.match(SOON)
    if (soon && lengthOf(soon[1])) {
      const then = new Date(now.getTime() + lengthOf(soon[1]) * 60000)
      Object.assign(got, { day: toDateKey(then), time: clockKey(then) })
      rest = rest.slice(0, soon.index).trim()
      more = true
      continue
    }
    const long = got.minutes == null && rest.match(FOR)
    if (long && lengthOf(long[1])) {
      got.minutes = lengthOf(long[1])
      rest = rest.slice(0, long.index).trim()
      more = true
      continue
    }
    more = take(REPEAT, () => got.repeat) || take(TIME, () => got.at || got.time) || take(DAY, () => got.day)
  }
  const how = { part: got.part, now, near, isToday: !got.repeat && (isToday ?? (!got.day || got.day === today)) }
  // "3 to 5 pm": the first takes the second's half of the day, unless it would then come after it.
  const end = got.until ? timeOf(got.until, { ...how, near: null }) : null
  let time = got.time ?? (got.at ? timeOf(got.at, how) : null)
  if (got.until && !got.at[2] && got.until[2]) {
    const same = timeOf([got.at[0], got.at[1], got.until[2]], how)
    time = same && same < end ? same : timeOf([got.at[0], got.at[1], got.until[2].toLowerCase() === 'p' ? 'a' : 'p'], how)
  }
  const endTime = end && time && end <= time && !got.until[2] && minutesOf(end) + 720 < 1440 ? clock(minutesOf(end) + 720) : end
  return { rest, day: got.day ?? null, time, endTime: time ? endTime : null, minutes: got.minutes ?? null, repeat: got.repeat ?? null, part: got.part ?? null }
}

/** The day meant: the one said, or for a time on its own today, or tomorrow once it has gone by. */
export function dayFor(when, now) {
  const day = when.day ?? (when.time && when.time < clockKey(now) ? addDays(todayKey(now), 1) : todayKey(now))
  const on = when.repeat?.weekdays
  return on && !when.day ? [0, 1, 2].map((n) => addDays(day, n)).find((d) => on.includes(fromDateKey(d).getDay())) : day
}

/**
 * "Next Friday" can be two days. Gives them both when the nearest one is still this week, else null:
 * { match, days: [soonest, a week later] }.
 */
export function unsureDay(words, now = new Date()) {
  const m = words.match(new RegExp(`\\bnext (${WEEKDAY})\\b`, 'i'))
  if (!m) return null
  const today = todayKey(now)
  const soon = nextWeekday(weekdayOf(m[1]), today)
  return daysBetween(today, soon) <= 6 - fromDateKey(today).getDay() ? { match: m[0], days: [soon, addDays(soon, 7)] } : null
}

// ---------- Days gone by ----------

const LONG_DAY = '(?:sun|mon|tues|wednes|thurs|fri|satur)day'
const daysBack = (n, today) => (fromDateKey(today).getDay() - n + 7) % 7
const PAST_WORDS = [
  [`(?:the )?night before last`, (_, today) => ({ day: addDays(today, -2), night: true })],
  [`last night`, (_, today) => ({ day: addDays(today, -1), night: true })],
  [`(?:the )?day before yesterday`, (_, today) => ({ day: addDays(today, -2) })],
  [`yesterday(?:'s)?(?: (${PART}))?`, ([part], today) => ({ day: addDays(today, -1), night: /night/i.test(part ?? '') })],
  [`today(?:'s)?|tonight|this ${PART}`, (_, today) => ({ day: today })],
  [`(${NUMBER}) (days?|weeks?) ago`, ([n, unit], today) => ({ day: addDays(today, -numberOf(n) * (/^week/i.test(unit) ? 7 : 1)) })],
  [`(last |this |this past )?(${LONG_DAY})(?:'s)?(?: (${PART}))?`, ([which, d, part], today) => ({ day: addDays(today, -(daysBack(weekdayOf(d), today) || (/last/i.test(which ?? '') ? 7 : 0))), night: /night/i.test(part ?? '') })],
  [`(${MONTH})\\.? (\\d{1,2})(?:st|nd|rd|th)?`, ([m, d], today) => ({ day: gone(`${pad(monthOf(m) + 1)}-${pad(Number(d))}`, today) })],
  [`the (\\d{1,2})(?:st|nd|rd|th)`, ([d], today) => ({ day: [0, -1, -2].map((n) => `${addMonths(`${today.slice(0, 8)}01`, n).slice(0, 8)}${pad(Number(d))}`).find((k) => isValidDateKey(k) && k <= today) })],
].map(([w, read]) => [new RegExp(`(?:^|[\\s,]+)(?:on |for |from )?(?:${w})(?=$|[\\s,:])`, 'i'), read])
const gone = (monthDay, today) => [0, 1].map((n) => `${Number(today.slice(0, 4)) - n}-${monthDay}`).find((k) => isValidDateKey(k) && k <= today)

/**
 * The day something was done, wherever it's said: { day, night, rest }, or null. A weekday is the last one that was
 * ("Monday", or today when it is one). night: it's the night that began that day.
 */
export function pastDay(words, today) {
  for (const [re, read] of PAST_WORDS) {
    const m = words.match(re)
    const found = m && read(m.slice(1), today)
    if (found?.day) return { day: found.day, night: found.night === true, rest: `${words.slice(0, m.index)}${words.slice(m.index + m[0].length)}`.trim() }
  }
  return null
}
