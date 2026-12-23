// Rules for important dates (Step 41): renewals, deadlines, birthdays and events,
// kept apart from tasks. Each one can remind you a number of days before.
//
// An important date: { id, title, date, endDate, category, remindDays, yearly, notes, done, doneOn, prevDate, prevEndDate, createdAt, updatedAt }
// - date: "YYYY-MM-DD", or null when you don't know it yet ("Needs a date")
// - endDate: optional last day, for something that lasts more than a day (a trip, a conference).
//   Always after `date`; null for a one-day date. Reminders count down to the first day.
// - remindDays: how many days before it starts showing on Today (0 = only on the day)
// - yearly: comes back every year (a birthday, a yearly renewal)
// - done / doneOn: a one-time date you've handled. A yearly one moves to next year instead,
//   and prevDate remembers where it was so Undo can put it back.

import { addDays, daysBetween, fromDateKey, isValidDateKey, toDateKey } from './dates'
import { addMonthsToKey } from './planner'
import { makeId } from './tasks'

const MAX_TITLE = 200
const MAX_NOTES = 2000
const MAX_LABEL = 60
export const DEFAULT_REMIND_DAYS = 14
export const MAX_REMIND_DAYS = 365
/** The most days a date with an end date fills on the Planner. */
const MAX_SPAN_DAYS = 366

/** Suggestions for the Category box (you can type anything). */
export const DATE_CATEGORIES = ['Birthday', 'Renewal', 'Subscription', 'Deadline', 'Appointment', 'Tax', 'Military', 'Travel', 'Event', 'Milestone']

function remind(value) {
  const n = Number(value)
  return Number.isInteger(n) && n >= 0 && n <= MAX_REMIND_DAYS ? n : DEFAULT_REMIND_DAYS
}

/** The end date, kept only when there's a start date and it comes after it. */
const endOf = (date, end) => (date && isValidDateKey(end) && end > date ? end : null)

/** The last day of a date (its end date, or the day itself). */
export const lastDay = (item) => item.endDate ?? item.date

function fields(raw) {
  const date = isValidDateKey(raw.date) ? raw.date : null
  return {
    title: String(raw.title ?? '').trim().slice(0, MAX_TITLE),
    date,
    endDate: endOf(date, raw.endDate),
    category: typeof raw.category === 'string' ? raw.category.trim().slice(0, MAX_LABEL) : '',
    remindDays: remind(raw.remindDays),
    yearly: raw.yearly === true,
    notes: typeof raw.notes === 'string' ? raw.notes.slice(0, MAX_NOTES) : '',
  }
}

export function createDate(raw, now = new Date()) {
  const stamp = now.toISOString()
  return { id: makeId(), ...fields(raw), done: false, doneOn: null, prevDate: null, prevEndDate: null, createdAt: stamp, updatedAt: stamp }
}

export function updateDate(item, changes, now = new Date()) {
  const next = { ...item, ...fields({ ...item, ...changes }), updatedAt: now.toISOString() }
  if (next.date === item.date) return next
  // Step 207: moved to another day: "Undo" must not bring the old one back.
  const { leapDay: _was, ...rest } = next
  return { ...rest, prevDate: null, prevEndDate: null, doneOn: next.done ? next.doneOn : null }
}

/** Check and clean a saved date; null if it can't be used. */
export function normalizeDate(raw) {
  if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string' || !raw.id) return null
  const f = fields(raw)
  if (!f.title) return null
  const stamp = typeof raw.createdAt === 'string' ? raw.createdAt : new Date().toISOString()
  return {
    id: raw.id,
    ...f,
    done: raw.done === true,
    doneOn: isValidDateKey(raw.doneOn) ? raw.doneOn : null,
    prevDate: isValidDateKey(raw.prevDate) ? raw.prevDate : null,
    prevEndDate: isValidDateKey(raw.prevEndDate) ? raw.prevEndDate : null,
    // Step 207: really February 29, shown on the 28th in a normal year.
    ...(raw.leapDay === true && f.yearly && f.date?.endsWith('-02-28') ? { leapDay: true } : {}),
    createdAt: stamp,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : stamp,
  }
}

/** The same day next year (Feb 29 becomes Feb 28). */
export function nextYear(key) {
  const d = fromDateKey(key)
  const next = new Date(d.getFullYear() + 1, d.getMonth(), d.getDate())
  // Feb 29 → Mar 1 in a normal year; use Feb 28 instead.
  return next.getMonth() === d.getMonth() ? toDateKey(next) : toDateKey(new Date(d.getFullYear() + 1, d.getMonth() + 1, 0))
}

/** The day a yearly date falls on in `year` (Feb 29 is Feb 28 in a normal year). */
const inYear = (key, year) => {
  const md = key.slice(5)
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0
  return `${year}-${md === '02-29' && !leap ? '02-28' : md}`
}

/** The day a yearly date is kept on: February 29 stays February 29, whatever year it was moved to. */
const yearlyDay = (item) => (item.leapDay && item.date.endsWith('-02-28') ? `${item.date.slice(0, 4)}-02-29` : item.date)

/**
 * Step 188: a yearly date whose day has passed, shown on its next one, without waiting for Done. The
 * saved date isn't changed (`firstDate` keeps it), so a birth year stays and every device agrees.
 */
export function rollDate(item, today) {
  if (!item.yearly || item.done || !item.date || lastDay(item) >= today) return item
  const span = item.endDate ? daysBetween(item.date, item.endDate) : 0
  const from = addDays(today, -span)
  let year = Number(from.slice(0, 4))
  const day = yearlyDay(item)
  if (inYear(day, year) < from) year += 1
  const date = inYear(day, year)
  return { ...item, date, endDate: item.endDate ? addDays(date, span) : null, firstDate: item.date }
}

/** Every date as the app shows it today. */
export const datesNow = (dates, today) => dates.map((d) => rollDate(d, today))

/** Mark a date handled. A yearly one moves to next year; a one-time one is done. */
export function markDone(item, today, now = new Date()) {
  if (item.done || !item.date) return item
  if (item.yearly) {
    // Move past today, so a birthday handled late doesn't come straight back as overdue.
    const day = yearlyDay(item)
    let year = Number(day.slice(0, 4)) + 1
    while (inYear(day, year) < today) year += 1
    const next = inYear(day, year)
    // An end date moves with it, keeping the same number of days.
    const endDate = item.endDate ? addDays(next, daysBetween(item.date, item.endDate)) : null
    const { firstDate: _shown, leapDay: _was, ...saved } = item
    const leap = day.endsWith('-02-29') && next.endsWith('-02-28') ? { leapDay: true } : {}
    return { ...saved, ...leap, date: next, endDate, prevDate: item.date, prevEndDate: item.endDate ?? null, doneOn: today, updatedAt: now.toISOString() }
  }
  return { ...item, done: true, doneOn: today, updatedAt: now.toISOString() }
}

/** Take back the last Done. */
export function undoDone(item, now = new Date()) {
  if (item.done) return { ...item, done: false, doneOn: null, updatedAt: now.toISOString() }
  if (item.yearly && item.prevDate)
    return { ...item, ...(item.leapDay && !item.prevDate.endsWith('-02-28') ? { leapDay: false } : {}), date: item.prevDate, endDate: item.prevEndDate ?? null, prevDate: null, prevEndDate: null, doneOn: null, updatedAt: now.toISOString() }
  return item
}

/** Can the last Done be taken back? */
export const canUndo = (item) => item.done || Boolean(item.yearly && item.prevDate)

/**
 * Where a date stands today: { key, label }.
 * key: 'done' | 'needs-date' | 'overdue' | 'today' (or on now, between its first and last day) | 'soon' (inside its reminder) | 'later'
 * A date with an end date is "On now" until its last day, and only past after that.
 */
export function dateStatus(item, today) {
  if (item.done) return { key: 'done', label: 'Done' }
  if (!item.date) return { key: 'needs-date', label: 'Needs a date' }
  const days = daysBetween(today, item.date)
  if (item.endDate && days <= 0 && today <= item.endDate) {
    const left = daysBetween(today, item.endDate)
    return { key: 'today', label: days === 0 ? 'Starts today' : left === 0 ? 'Ends today' : left === 1 ? 'Ends tomorrow' : `On now · ends in ${left} days` }
  }
  const past = daysBetween(today, lastDay(item))
  if (past < 0) return { key: 'overdue', label: past === -1 ? '1 day ago' : `${-past} days ago` }
  if (days === 0) return { key: 'today', label: 'Today' }
  const label = days === 1 ? 'Tomorrow' : `In ${days} days`
  return { key: days <= item.remindDays ? 'soon' : 'later', label }
}

const byDate = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.title.localeCompare(b.title))

/**
 * The Important Dates page: { upcoming, needsDate, done }.
 * upcoming: open dates by date (past ones first, since they still need handling);
 * done: handled one-time dates, latest first.
 */
export function groupDates(dates) {
  const open = dates.filter((d) => !d.done)
  return {
    upcoming: open.filter((d) => d.date).sort(byDate),
    needsDate: open.filter((d) => !d.date).sort((a, b) => a.title.localeCompare(b.title)),
    done: dates.filter((d) => d.done).sort((a, b) => ((a.doneOn ?? '') < (b.doneOn ?? '') ? 1 : -1)),
  }
}

/** Dates to show on Today: open ones whose reminder has started (past ones included), soonest first. */
export const remindersFor = (dates, today) =>
  dates.filter((d) => !d.done && d.date && daysBetween(today, d.date) <= d.remindDays).sort(byDate)

/** The next `count` open dates (past ones still open come first), for the Dashboard. */
export const nextDates = (dates, count = 5) => groupDates(dates).upcoming.slice(0, count)

/**
 * For the Planner: open dates by day between two days, { 'YYYY-MM-DD': [date, …] }. Yearly ones repeat.
 * A date with an end date shows on every day from its first to its last.
 */
export function datesByDay(dates, from, to) {
  const map = {}
  const put = (key, d) => (map[key] ??= []).push(d)
  for (const d of dates) {
    if (d.done || !d.date) continue
    const span = d.endDate ? Math.min(daysBetween(d.date, d.endDate), MAX_SPAN_DAYS) : 0
    const first = yearlyDay(d.firstDate ? { ...d, date: d.firstDate } : d)
    // Yearly: start from the last one before these days, however long ago the first was (a birth year).
    let year = Math.max(Number(first.slice(0, 4)), Number(from.slice(0, 4)) - 1)
    let key = d.yearly ? inYear(first, year) : first
    while (key <= to) {
      for (let i = 0; i <= span; i++) {
        const day = i ? addDays(key, i) : key
        if (day > to) break
        if (day >= from) put(day, d)
      }
      if (!d.yearly) break
      key = inYear(first, ++year)
    }
  }
  for (const list of Object.values(map)) list.sort((a, b) => a.title.localeCompare(b.title))
  return map
}

/** The page's at-a-glance numbers. */
export function datesGlance(dates, today) {
  const open = dates.filter((d) => !d.done)
  const monthEnd = addDays(addMonthsToKey(today, 1), -1)
  return {
    reminding: remindersFor(dates, today).length,
    needsDate: open.filter((d) => !d.date).length,
    thisMonth: open.filter((d) => d.date && d.date >= today && d.date <= monthEnd).length,
    overdue: open.filter((d) => d.date && lastDay(d) < today).length,
  }
}

// ---------- Import (a one-time file from your spreadsheet) ----------
//
// { "app": "premium-planner", "kind": "dates", "dates": [
//     { "title": "Tax forms arrive", "date": "2027-01-31", "category": "Tax", "remindDays": 14, "yearly": false, "notes": "" },
//     { "title": "Conference", "date": "2027-03-08", "endDate": "2027-03-10", … } ] }

/** Read an important-dates import file. Returns { dates } or { error }. */
export function parseDatesFile(text) {
  let raw
  try {
    raw = JSON.parse(text)
  } catch {
    return { error: 'This file could not be read. Choose an important dates import (.json) file.' }
  }
  if (!raw || raw.app !== 'premium-planner' || raw.kind !== 'dates' || !Array.isArray(raw.dates)) {
    return { error: 'This is not a Premium Planner important dates import file.' }
  }
  const dates = raw.dates.filter((d) => d && typeof d.title === 'string' && d.title.trim()).map(fields)
  if (dates.length === 0) return { error: 'This file has no dates in it.' }
  return { dates }
}

const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase()

/** What an import would do: { updates: [{ entry, item }], additions: [entry] }. Matches by title (capitals ignored). */
export function planDatesImport(dates, entries) {
  const updates = []
  const additions = []
  for (const entry of entries) {
    const match = dates.find((d) => same(d.title, entry.title))
    if (match) updates.push({ entry, item: match })
    else additions.push(entry)
  }
  return { updates, additions }
}

/** Apply a planned import. A matching date keeps its name, and its date if the file has none. */
export function applyDatesImport(dates, plan, now = new Date()) {
  const changes = new Map(plan.updates.map(({ entry, item }) => [item.id, entry]))
  const updated = dates.map((d) => {
    if (!changes.has(d.id)) return d
    const entry = changes.get(d.id)
    // Keep your own spelling of the name and, if the file has no date, your date.
    return updateDate(d, { ...entry, title: d.title, date: entry.date ?? d.date, endDate: entry.date ? entry.endDate : d.endDate }, now)
  })
  return [...updated, ...plan.additions.map((e) => createDate(e, now))]
}

// ---------- The page as a month-by-month agenda (Step 74) ----------

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/**
 * Open dated items under headings: "Past, still open" first, then one per month ("Dec 2026").
 * A date that started earlier but is still on now goes under this month. Returns [{ key, label, items }].
 */
export function agendaGroups(dates, today) {
  const groups = []
  for (const item of groupDates(dates).upcoming) {
    const past = lastDay(item) < today
    const month = (item.date < today ? today : item.date).slice(0, 7)
    const key = past ? 'past' : month
    let group = groups.find((g) => g.key === key)
    if (!group) {
      group = { key, label: past ? 'Past, still open' : `${MONTH_NAMES[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`, items: [] }
      groups.push(group)
    }
    group.items.push(item)
  }
  return groups
}

/**
 * When a date's reminder starts and how far along it is: { start, started, progress (0–1) }.
 * progress is 0 until the reminder starts, then fills to 1 on the day itself.
 */
export function reminderWindow(item, today) {
  const start = addDays(item.date, -item.remindDays)
  const daysLeft = daysBetween(today, item.date)
  const started = today >= start
  let progress = 0
  if (daysLeft <= 0) progress = 1
  else if (started) progress = (item.remindDays - daysLeft) / item.remindDays
  return { start, started, progress: Math.max(0, Math.min(1, progress)) }
}
