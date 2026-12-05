// Rules for important dates (Step 41): renewals, deadlines, birthdays and events,
// kept apart from tasks. Each one can remind you a number of days before.
//
// An important date: { id, title, date, category, remindDays, yearly, notes, done, doneOn, prevDate, createdAt, updatedAt }
// - date: "YYYY-MM-DD", or null when you don't know it yet ("Needs a date")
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

/** Suggestions for the Category box (you can type anything). */
export const DATE_CATEGORIES = ['Birthday', 'Renewal', 'Subscription', 'Deadline', 'Appointment', 'Tax', 'Military', 'Travel', 'Event']

function remind(value) {
  const n = Number(value)
  return Number.isInteger(n) && n >= 0 && n <= MAX_REMIND_DAYS ? n : DEFAULT_REMIND_DAYS
}

function fields(raw) {
  return {
    title: String(raw.title ?? '').trim().slice(0, MAX_TITLE),
    date: isValidDateKey(raw.date) ? raw.date : null,
    category: typeof raw.category === 'string' ? raw.category.trim().slice(0, MAX_LABEL) : '',
    remindDays: remind(raw.remindDays),
    yearly: raw.yearly === true,
    notes: typeof raw.notes === 'string' ? raw.notes.slice(0, MAX_NOTES) : '',
  }
}

export function createDate(raw, now = new Date()) {
  const stamp = now.toISOString()
  return { id: makeId(), ...fields(raw), done: false, doneOn: null, prevDate: null, createdAt: stamp, updatedAt: stamp }
}

export function updateDate(item, changes, now = new Date()) {
  return { ...item, ...fields({ ...item, ...changes }), updatedAt: now.toISOString() }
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

/** Mark a date handled. A yearly one moves to next year; a one-time one is done. */
export function markDone(item, today, now = new Date()) {
  if (item.done || !item.date) return item
  if (item.yearly) {
    // Move past today, so a birthday handled late doesn't come straight back as overdue.
    let next = nextYear(item.date)
    while (next < today) next = nextYear(next)
    return { ...item, date: next, prevDate: item.date, doneOn: today, updatedAt: now.toISOString() }
  }
  return { ...item, done: true, doneOn: today, updatedAt: now.toISOString() }
}

/** Take back the last Done. */
export function undoDone(item, now = new Date()) {
  if (item.done) return { ...item, done: false, doneOn: null, updatedAt: now.toISOString() }
  if (item.yearly && item.prevDate) return { ...item, date: item.prevDate, prevDate: null, doneOn: null, updatedAt: now.toISOString() }
  return item
}

/** Can the last Done be taken back? */
export const canUndo = (item) => item.done || Boolean(item.yearly && item.prevDate)

/**
 * Where a date stands today: { key, label }.
 * key: 'done' | 'needs-date' | 'overdue' | 'today' | 'soon' (inside its reminder) | 'later'
 */
export function dateStatus(item, today) {
  if (item.done) return { key: 'done', label: 'Done' }
  if (!item.date) return { key: 'needs-date', label: 'Needs a date' }
  const days = daysBetween(today, item.date)
  if (days < 0) return { key: 'overdue', label: days === -1 ? '1 day ago' : `${-days} days ago` }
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

/** For the Planner: open dates by day between two days, { 'YYYY-MM-DD': [date, …] }. Yearly ones repeat. */
export function datesByDay(dates, from, to) {
  const map = {}
  const put = (key, d) => (map[key] ??= []).push(d)
  for (const d of dates) {
    if (d.done || !d.date) continue
    let key = d.date
    let guard = 0
    while (key <= to && guard++ < 50) {
      if (key >= from) put(key, d)
      if (!d.yearly) break
      key = nextYear(key)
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
    overdue: open.filter((d) => d.date && d.date < today).length,
  }
}

// ---------- Import (a one-time file from your spreadsheet) ----------
//
// { "app": "premium-planner", "kind": "dates", "dates": [
//     { "title": "Tax forms arrive", "date": "2027-01-31", "category": "Tax", "remindDays": 14, "yearly": false, "notes": "" } ] }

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
    return updateDate(d, { ...entry, title: d.title, date: entry.date ?? d.date }, now)
  })
  return [...updated, ...plan.additions.map((e) => createDate(e, now))]
}
