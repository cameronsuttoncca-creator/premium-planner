// Your own calendar events and their categories (Step 232), kept in the planner so Google Calendar isn't
// needed. data.calendar, only there once used:
//   { categories: [{ id, name, color }], events: [event], googleOff, copiedAt }
//   event: { id, title, category (or null), date, endDate, time, endTime, repeat, until, skip, notes, createdAt, updatedAt }
//   - date / endDate: the first day it happens and, for one lasting several days, its last ("YYYY-MM-DD")
//   - time / endTime: "HH:MM", or null for all day
//   - repeat: null, or { unit: 'day' | 'week' | 'month' | 'year', interval } with, where the date alone doesn't say it:
//       weekdays: [0…6] (weeks; 0 = Sunday)
//       nth: { n: 1…5 or -1 (last), day: 0…6 } (months, years): "the second Thursday"
//       day: 1…31 or -1 (last) (months, years): when it isn't the first date's own day
//       exact: true (months, years): a month without that day is left out; otherwise its last day is used
//   - until: the last day it can happen on; skip: days it doesn't happen on
// Nothing here is a task or a bill: events are only shown.

import { addDays, daysBetween, fromDateKey, isValidDateKey, toDateKey } from './dates'
import { isMoneyCalendar, isMoneyEvent } from './moneyNames'
import { makeId } from './tasks'

export const EVENT_COLOR = '#4f6d9a'
const MAX_TITLE = 200
const MAX_NOTES = 2000
const MAX_NAME = 60
const MAX_SPAN = 366
const MAX_SKIP = 500
const UNITS = ['day', 'week', 'month', 'year']

export const emptyCalendar = () => ({ categories: [], events: [], googleOff: false, copiedAt: null })

const isTime = (v) => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v)
const isDay = (n) => Number.isInteger(n) && n >= 0 && n <= 6
const isColor = (v) => /^#[0-9a-f]{6}$/i.test(v ?? '')

/** Check a repeat; null if it can't be used. */
export function cleanRepeat(raw) {
  if (!raw || typeof raw !== 'object' || !UNITS.includes(raw.unit)) return null
  const interval = Number(raw.interval ?? 1)
  if (!Number.isInteger(interval) || interval < 1 || interval > 365) return null
  const out = { unit: raw.unit, interval }
  if (raw.unit === 'week' && Array.isArray(raw.weekdays)) {
    const days = [...new Set(raw.weekdays.filter(isDay))].sort()
    if (days.length) out.weekdays = days
  }
  if (raw.unit === 'month' || raw.unit === 'year') {
    const { nth, day } = raw
    if (nth && isDay(nth.day) && (nth.n === -1 || (Number.isInteger(nth.n) && nth.n >= 1 && nth.n <= 5))) out.nth = { n: nth.n, day: nth.day }
    else if (day === -1 || (Number.isInteger(day) && day >= 1 && day <= 31)) out.day = day
    if (raw.exact === true && !out.nth) out.exact = true
  }
  return out
}

function fields(raw) {
  const { date } = raw
  const time = isTime(raw.time) ? raw.time : null
  const repeat = cleanRepeat(raw.repeat)
  return {
    title: String(raw.title ?? '').trim().slice(0, MAX_TITLE),
    category: typeof raw.category === 'string' && raw.category ? raw.category : null,
    date,
    endDate: isValidDateKey(raw.endDate) && raw.endDate > date ? (daysBetween(date, raw.endDate) > MAX_SPAN ? addDays(date, MAX_SPAN) : raw.endDate) : null,
    time,
    endTime: time && isTime(raw.endTime) ? raw.endTime : null,
    repeat,
    until: repeat && isValidDateKey(raw.until) ? raw.until : null,
    skip: repeat && Array.isArray(raw.skip) ? [...new Set(raw.skip.filter(isValidDateKey))].sort().slice(-MAX_SKIP) : [],
    notes: typeof raw.notes === 'string' ? raw.notes.slice(0, MAX_NOTES) : '',
  }
}

export function createEvent(raw, now = new Date()) {
  const stamp = now.toISOString()
  return { id: raw.id ?? makeId(), ...fields(raw), createdAt: stamp, updatedAt: stamp }
}

export const updateEvent = (event, changes, now = new Date()) => ({ ...event, ...fields({ ...event, ...changes }), updatedAt: now.toISOString() })

export const createCategory = ({ name, color }) => ({ id: makeId(), name: name.trim().slice(0, MAX_NAME), color: isColor(color) ? color : EVENT_COLOR })

/** Check and clean the saved calendar; null when there is none (it's only there once used). */
export function normalizeCalendar(raw) {
  if (!raw || typeof raw !== 'object') return null
  const unique = (list, clean) => {
    const seen = new Set()
    return (Array.isArray(list) ? list : []).flatMap((x) => {
      if (!x || typeof x !== 'object' || typeof x.id !== 'string' || !x.id || seen.has(x.id)) return []
      const out = clean(x)
      if (!out) return []
      seen.add(x.id)
      return [out]
    })
  }
  const categories = unique(raw.categories, (c) => {
    const name = String(c.name ?? '').trim().slice(0, MAX_NAME)
    return name ? { id: c.id, name, color: isColor(c.color) ? c.color : EVENT_COLOR } : null
  })
  const known = new Set(categories.map((c) => c.id))
  const events = unique(raw.events, (e) => {
    if (!isValidDateKey(e.date)) return null
    const f = fields(e)
    if (!f.title) return null
    const stamp = typeof e.createdAt === 'string' ? e.createdAt : new Date().toISOString()
    return { id: e.id, ...f, category: known.has(f.category) ? f.category : null, createdAt: stamp, updatedAt: typeof e.updatedAt === 'string' ? e.updatedAt : stamp }
  })
  return { categories, events, googleOff: raw.googleOff === true, copiedAt: typeof raw.copiedAt === 'string' ? raw.copiedAt : null }
}

// ---------- The days an event happens on ----------

const pad = (n) => String(n).padStart(2, '0')
const monthIndex = (key) => Number(key.slice(0, 4)) * 12 + Number(key.slice(5, 7)) - 1
const lengthOf = (m) => new Date(Math.floor(m / 12), (m % 12) + 1, 0).getDate()
const keyIn = (m, day) => `${Math.floor(m / 12)}-${pad((m % 12) + 1)}-${pad(day)}`

/** The day a monthly or yearly repeat falls on in month `m`, or null when that month has none. */
function dayInMonth(repeat, m, own) {
  const length = lengthOf(m)
  if (repeat.nth) {
    const { n, day } = repeat.nth
    const first = 1 + ((day - fromDateKey(keyIn(m, 1)).getDay() + 7) % 7)
    const at = n === -1 ? first + 7 * Math.floor((length - first) / 7) : first + 7 * (n - 1)
    return at <= length ? keyIn(m, at) : null
  }
  const day = repeat.day ?? own
  if (day === -1) return keyIn(m, length)
  if (day > length) return repeat.exact ? null : keyIn(m, length)
  return keyIn(m, day)
}

/** The first days it happens on, from `from` to `to` (both included), in order. */
export function startsBetween(event, from, to) {
  const { date, repeat } = event
  const skip = new Set(event.skip)
  const last = event.until && event.until < to ? event.until : to
  const ok = (key) => key >= from && key <= to && !skip.has(key)
  if (!repeat) return ok(date) ? [date] : []
  const out = new Set(ok(date) && date <= last ? [date] : []) // the first day always counts
  const add = (key) => key && key >= date && key <= last && ok(key) && out.add(key)
  const { unit, interval } = repeat
  const start = from > date ? from : date
  if (unit === 'day' || unit === 'week') {
    const size = unit === 'day' ? interval : 7 * interval
    // Weeks are counted from their Monday, as Google does.
    const weekdays = unit === 'week' ? (repeat.weekdays ?? [fromDateKey(date).getDay()]) : null
    const base = weekdays ? addDays(date, -((fromDateKey(date).getDay() + 6) % 7)) : date
    let at = addDays(base, Math.max(0, Math.floor(daysBetween(base, start) / size)) * size)
    for (; at <= last; at = addDays(at, size)) {
      if (weekdays) for (const d of weekdays) add(addDays(at, (d + 6) % 7))
      else add(at)
    }
  } else {
    const size = unit === 'month' ? interval : 12 * interval
    const base = monthIndex(date)
    const own = Number(date.slice(8))
    let m = base + Math.max(0, Math.floor((monthIndex(start) - base) / size)) * size
    for (const end = monthIndex(last); m <= end; m += size) add(dayInMonth(repeat, m, own))
  }
  return [...out].sort()
}

/** The next day it starts on or after `day`, looking `years` ahead; null when it's over. */
export function nextStart(event, day, years = 12) {
  for (let y = 0, from = day; y < years; y++, from = addDays(from, 366)) {
    const [first] = startsBetween(event, from, addDays(from, 365))
    if (first) return first
    if (!event.repeat && event.date < from) return null
    if (event.until && event.until < from) return null
  }
  return null
}

const clock = (time) => {
  const [h, m] = time.split(':').map(Number)
  return `${h % 12 || 12}${m ? `:${pad(m)}` : ''}${h < 12 ? 'am' : 'pm'}`
}

/**
 * Your events by day between two days, as calendar items beside bills and trips: all-day ones first, then by
 * time. `hidden` is a Set of category ids to leave out.
 */
export function eventItems(calendar, from, to, hidden = new Set()) {
  const map = {}
  if (!calendar) return map
  const cats = new Map(calendar.categories.map((c) => [c.id, c]))
  for (const event of calendar.events) {
    if (hidden.has(event.category)) continue
    const cat = cats.get(event.category)
    const span = event.endDate ? daysBetween(event.date, event.endDate) : 0
    for (const start of startsBetween(event, addDays(from, -span), to)) {
      for (let i = 0; i <= span; i++) {
        const key = addDays(start, i)
        if (key < from || key > to) continue
        ;(map[key] ??= []).push({
          kind: 'event',
          id: `e${event.id}@${start}+${i}`,
          own: event.id,
          start,
          title: event.title,
          money: isMoneyEvent(event.title) || isMoneyCalendar(cat?.name),
          time: event.time && !i ? clock(event.time) : null,
          at: event.time && !i ? event.time : '',
          category: cat?.name ?? null,
          color: cat?.color ?? EVENT_COLOR,
        })
      }
    }
  }
  for (const list of Object.values(map)) list.sort((a, b) => a.at.localeCompare(b.at) || a.title.localeCompare(b.title))
  return map
}

// ---------- In words ----------

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const NTH = { 1: 'first', 2: 'second', 3: 'third', 4: 'fourth', 5: 'fifth', [-1]: 'last' }
const ordinal = (n) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')}`

/** "Every month on the second Thursday", "Every week on Wednesday", "Every 2 years on April 24". */
export function repeatText(repeat, date) {
  if (!repeat) return ''
  const { unit, interval } = repeat
  const every = interval === 1 ? `Every ${unit}` : `Every ${interval} ${unit}s`
  if (unit === 'day') return every
  if (unit === 'week') {
    const names = (repeat.weekdays ?? [fromDateKey(date).getDay()]).map((d) => DAY_NAMES[d])
    return `${every} on ${names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0]}`
  }
  const month = MONTH_NAMES[Number(date.slice(5, 7)) - 1]
  if (repeat.nth) return `${every} on the ${NTH[repeat.nth.n]} ${DAY_NAMES[repeat.nth.day]}${unit === 'year' ? ` of ${month}` : ''}`
  const day = repeat.day ?? Number(date.slice(8))
  if (day === -1) return `${every} on the last day${unit === 'year' ? ` of ${month}` : ''}`
  if (unit === 'year') return `${every} on ${month} ${day}`
  return `${every} on the ${ordinal(day)}${day > 28 ? (repeat.exact ? ', in months that have one' : ' or the last day') : ''}`
}

/** The repeats the form offers for a date: [{ id, label, repeat }]. */
export function repeatChoices(date) {
  const day = Number(date.slice(8))
  const weekday = fromDateKey(date).getDay()
  const list = [
    ['none', null],
    ['day', { unit: 'day' }],
    ['week', { unit: 'week' }],
    ['month', { unit: 'month' }],
    ['month-nth', { unit: 'month', nth: { n: Math.ceil(day / 7), day: weekday } }],
    ...(day === lengthOf(monthIndex(date)) ? [['month-last', { unit: 'month', day: -1 }]] : []),
    ['year', { unit: 'year' }],
  ]
  return list.map(([id, r]) => {
    const repeat = r && { ...r, interval: 1 }
    return { id, repeat, label: repeat ? repeatText(repeat, date) : 'Doesn’t repeat' }
  })
}

/** Which of those choices a saved repeat is; 'keep' for one the form can't build (it's kept as it is). */
export function choiceFor(repeat, date) {
  if (!repeat) return 'none'
  const plain = { ...repeat, interval: 1 }
  // Its own weekday or day of the month, spelled out, is the same as leaving it to the date.
  if (plain.weekdays?.length === 1 && plain.weekdays[0] === fromDateKey(date).getDay()) delete plain.weekdays
  if (plain.day === Number(date.slice(8))) delete plain.day
  const text = (r) => JSON.stringify(Object.entries(r).sort())
  return repeatChoices(date).find((c) => c.repeat && text(c.repeat) === text(plain))?.id ?? 'keep'
}

// ---------- Deleting part of a repeat ----------

/** Not on this day; the rest stays. */
export const skipDay = (event, day, now) => updateEvent(event, { skip: [...event.skip, day] }, now)
/** Not from this day on. */
export const endBefore = (event, day, now) => updateEvent(event, { until: addDays(day, -1) }, now)

// ---------- Copying from Google Calendar ----------

const GOOGLE_DAYS = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 }

/** "20260609" or "20260609T045959Z" → its day here, or null. */
function googleDay(text, time) {
  const m = /^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)(\d\d)(Z?))?$/.exec(text)
  if (!m) return null
  const day = `${m[1]}-${m[2]}-${m[3]}`
  if (!isValidDateKey(day)) return null
  if (!m[7] || !time) return day // an all-day event's days have no time zone
  const at = new Date(Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6]))
  const here = toDateKey(at)
  // An end earlier in the day than the event starts leaves that day out.
  return `${pad(at.getHours())}:${pad(at.getMinutes())}` < time ? addDays(here, -1) : here
}

/**
 * Google's repeat lines (["RRULE:FREQ=MONTHLY;BYDAY=2TH", "EXDATE;VALUE=DATE:…"]) as { repeat, until, skip },
 * or null for a repeat the planner can't follow exactly.
 */
export function readGoogleRepeat(lines, date, time = null) {
  let repeat = null
  let until = null
  let count = null
  const skip = []
  for (const line of lines) {
    const at = line.indexOf(':')
    const name = line.slice(0, at).split(';')[0].toUpperCase()
    const value = line.slice(at + 1)
    if (name === 'EXDATE') {
      for (const x of value.split(',')) {
        const m = /^(\d{4})(\d\d)(\d\d)/.exec(x)
        // With a time zone's "Z" the day here can differ; without, the day is as written.
        const day = /Z$/.test(x) && time ? toDateKey(new Date(x.replace(/^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z$/, '$1-$2-$3T$4:$5:$6Z'))) : m && `${m[1]}-${m[2]}-${m[3]}`
        if (!isValidDateKey(day)) return null
        skip.push(day)
      }
      continue
    }
    if (name !== 'RRULE' || repeat) return null
    const rule = Object.fromEntries(value.split(';').map((p) => p.split('=')))
    const { FREQ, INTERVAL = '1', UNTIL, COUNT, BYDAY, BYMONTHDAY, BYMONTH, BYSETPOS, WKST = 'MO', ...other } = rule
    const unit = { DAILY: 'day', WEEKLY: 'week', MONTHLY: 'month', YEARLY: 'year' }[FREQ]
    if (!unit || Object.keys(other).length) return null
    repeat = { unit, interval: Number(INTERVAL) }
    const days = BYDAY?.split(',')
    if (unit === 'day' && (days || BYMONTHDAY || BYMONTH || BYSETPOS)) return null
    if (unit === 'week') {
      if (BYMONTHDAY || BYMONTH || BYSETPOS) return null
      if (days) {
        repeat.weekdays = days.map((d) => GOOGLE_DAYS[d])
        if (repeat.weekdays.some((d) => d === undefined)) return null
        // Which week a Sunday belongs to only matters every 2 weeks or more, with other days beside it.
        if (repeat.interval > 1 && days.length > 1 && WKST !== 'MO' && repeat.weekdays.includes(0)) return null
      }
    }
    if (unit === 'month' || unit === 'year') {
      if (BYMONTH && (unit === 'month' || Number(BYMONTH) !== Number(date.slice(5, 7)))) return null
      if (days) {
        // "2TH", or "TH" with BYSETPOS=2
        const m = days.length === 1 && !BYMONTHDAY && /^(-?\d)?([A-Z]{2})$/.exec(days[0])
        const n = Number(m?.[1] ?? BYSETPOS)
        if (!m || (m[1] && BYSETPOS) || GOOGLE_DAYS[m[2]] === undefined || !(n === -1 || (n >= 1 && n <= 5))) return null
        if (unit === 'year' && !BYMONTH) return null
        repeat.nth = { n, day: GOOGLE_DAYS[m[2]] }
      } else if (BYMONTHDAY) {
        const list = BYMONTHDAY.split(',').map(Number).sort((a, b) => a - b)
        const top = list.at(-1)
        if (list.length === 1 && !BYSETPOS && (top === -1 || top >= 1)) {
          repeat.day = top
          if (top > 28) repeat.exact = true
        } else if (BYSETPOS === '-1' && list[0] >= 1 && list[0] <= 28 && list.every((d, i) => d === list[0] + i)) repeat.day = top // the 29th, or the last day of a shorter month
        else return null
      } else if (BYSETPOS) return null
      else if (Number(date.slice(8)) > 28) repeat.exact = true // Google leaves out a month without that day
      if (repeat.day === Number(date.slice(8))) delete repeat.day
    }
    if (UNTIL) {
      until = googleDay(UNTIL, time)
      if (!until) return null
    }
    if (COUNT) count = Number(COUNT)
  }
  repeat = cleanRepeat(repeat)
  if (!repeat) return null
  if (count !== null) {
    if (!(count >= 1 && count <= 5000)) return null
    let to = date
    let starts = []
    for (let i = 0; i < 60 && starts.length < count; i++) {
      to = addDays(to, 366 * repeat.interval)
      starts = startsBetween({ date, repeat, until: null, skip: [] }, date, to)
    }
    until = starts[count - 1] ?? starts.at(-1)
  }
  return { repeat, until, skip }
}

const plainText = (html) =>
  String(html ?? '')
    .replace(/<br\s*\/?>|<\/(p|div|li)>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .trim()

/** A Google event's own fields for a planner event (without its repeat), or null. */
function fromGoogle(g, category) {
  const title = String(g.summary ?? '').trim() || '(No title)'
  const notes = [g.location && `Where: ${g.location}`, plainText(g.description)].filter(Boolean).join('\n')
  const base = { id: `g-${g.id}`, title, category, notes }
  if (g.start?.date) {
    const { date } = g.start
    return { ...base, date, endDate: g.end?.date > date ? addDays(g.end.date, -1) : null, time: null, endTime: null } // Google's end day is the day after
  }
  const at = new Date(g.start?.dateTime ?? NaN)
  if (Number.isNaN(at.getTime())) return null
  const end = new Date(g.end?.dateTime ?? g.start.dateTime)
  const hm = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`
  const date = toDateKey(at)
  const endDate = end > at ? toDateKey(new Date(end.getTime() - 1)) : date
  return { ...base, date, endDate: endDate > date ? endDate : null, time: hm(at), endTime: end > at ? hm(end) : null }
}

/**
 * What can be copied from one Google calendar, given everything in it (repeats not spelled out): one entry
 * per event that still has a day to come, [{ event, next, changes, broken }]. `changes` are single days of a
 * repeat that were moved or renamed in Google. `broken` is true for a repeat the planner can't follow.
 */
export function readGoogleCalendar(items, calendarId, today, now = new Date()) {
  const single = new Map()
  for (const g of items) if (g.recurringEventId) single.set(g.recurringEventId, [...(single.get(g.recurringEventId) ?? []), g])
  const out = []
  for (const g of items) {
    if (g.recurringEventId || g.status === 'cancelled' || g.eventType === 'workingLocation') continue
    const base = fromGoogle(g, calendarId)
    if (!base) continue
    if (!g.recurrence?.length) {
      if ((base.endDate ?? base.date) >= today) out.push({ event: createEvent(base, now), next: base.date, changes: [], broken: false })
      continue
    }
    const rule = readGoogleRepeat(g.recurrence, base.date, base.time)
    if (!rule) {
      const ended = /UNTIL=(\d{4})(\d\d)(\d\d)/.exec(g.recurrence.join(' '))
      if (!ended || `${ended[1]}-${ended[2]}-${ended[3]}` >= today) out.push({ event: createEvent(base, now), next: null, changes: [], broken: true })
      continue
    }
    const skip = [...rule.skip]
    const changes = []
    for (const x of single.get(g.id) ?? []) {
      const was = x.originalStartTime?.date ?? (x.originalStartTime?.dateTime ? toDateKey(new Date(x.originalStartTime.dateTime)) : null)
      if (!was) continue
      if (x.status === 'cancelled') {
        skip.push(was)
        continue
      }
      const moved = fromGoogle(x, calendarId)
      if (!moved || ((moved.endDate ?? moved.date) < today && was < today)) continue // over already
      skip.push(was)
      if ((moved.endDate ?? moved.date) >= today) changes.push(createEvent(moved, now))
    }
    const event = createEvent({ ...base, ...rule, skip }, now)
    const next = nextStart(event, event.endDate ? addDays(today, -daysBetween(event.date, event.endDate)) : today)
    if (next || changes.length) out.push({ event, next: next ?? changes[0].date, changes, broken: false })
  }
  return out.sort((a, b) => (a.next ?? '9').localeCompare(b.next ?? '9') || a.event.title.localeCompare(b.event.title))
}

const NOISE = new Set('a an and the my of for on to date day due dates payment payments pay paid bill bills subscription renews renewal renew credit card cards rewards repayment autopay account monthly current previous month dd'.split(' '))
const words = (text) => new Set((String(text ?? '').toLowerCase().match(/[a-z0-9]+/g) ?? []).filter((w) => !NOISE.has(w)))
const inside = (a, b) => a.size > 0 && [...a].every((w) => b.has(w))

/** What the planner already has that an event looks like: "Bills: Test Phone", "Paychecks", or null. */
export function alreadyHere(event, { bills = [], paychecks = null, dates = [] }) {
  // The day a statement closes or posts isn't the day its bill is due.
  if (/\bstatement/i.test(event.title)) return null
  const mine = words(event.title)
  const match = (name) => {
    const theirs = words(name)
    return inside(theirs, mine) || inside(mine, theirs)
  }
  const bill = bills.find((b) => match(b.name))
  if (bill) return `Bills: ${bill.name}`
  if (/\b(pay ?checks?|pay ?days?|direct deposit)\b/i.test(event.title) && Object.values(paychecks?.months ?? {}).some((m) => m.checks?.length)) return 'Paychecks'
  const date = dates.find((d) => !d.done && match(d.title))
  return date ? `Important dates: ${date.title}` : null
}

/**
 * Put the chosen entries into the planner, with a category for each Google calendar they come from, and stop
 * reading Google. What was copied before is left as it is here.
 */
export function copyFromGoogle(calendar, googleCalendars, entries, now = new Date()) {
  const have = new Set(calendar.events.map((e) => e.id))
  const events = entries.flatMap((x) => [x.event, ...x.changes]).filter((e) => !have.has(e.id) && have.add(e.id))
  const used = new Set(events.map((e) => e.category))
  const known = new Set(calendar.categories.map((c) => c.id))
  const added = googleCalendars.filter((c) => used.has(c.id) && !known.has(c.id)).map((c) => ({ id: c.id, name: c.name.slice(0, MAX_NAME), color: isColor(c.color) ? c.color : EVENT_COLOR }))
  return { ...calendar, categories: [...calendar.categories, ...added], events: [...calendar.events, ...events], googleOff: true, copiedAt: now.toISOString() }
}

/** Is this Google event (one day of a repeat, or a single one) already copied? Then it isn't shown twice. */
export function copiedAlready(calendar) {
  const ids = new Set((calendar?.events ?? []).map((e) => e.id))
  return (googleId) => ids.has(`g-${googleId}`) || ids.has(`g-${googleId.replace(/_\d{8}(T\d{6}Z)?$/, '')}`)
}
