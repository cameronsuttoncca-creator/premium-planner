// What the Journal look's Habits page draws below the month's squares (Step 241): the month's sleep and energy
// from the Health log, and a shelf for the year's reading goal. All of it is worked out from what is saved.

import { addDays, fromDateKey } from './dates'
import { sleepHours } from './health'
import { addMonthsToKey } from './planner'

/** Every day of a month ("2026-12"), as date keys. */
export function monthDays(month) {
  const first = `${month}-01`
  const next = addMonthsToKey(first, 1)
  const out = []
  for (let d = first; d < next; d = addDays(d, 1)) out.push(d)
  return out
}

/**
 * The hours slept each night of a month that were logged, oldest first:
 * { nights: [{ key, day, hours }], average, last } (`last` is the newest night), or null with none.
 */
export function monthSleep(entries, month) {
  const nights = entries
    .filter((e) => e.date.startsWith(month))
    .map((e) => ({ key: e.date, day: Number(e.date.slice(8)), hours: sleepHours(e) }))
    .filter((n) => n.hours !== null)
    .sort((a, b) => a.day - b.day)
  if (!nights.length) return null
  return { nights, average: Math.round((nights.reduce((n, x) => n + x.hours, 0) / nights.length) * 100) / 100, last: nights.at(-1) }
}

/** The whole hours the sleep chart runs between: 6 to 9, wider when a night falls outside. */
export function sleepScale(nights) {
  const hours = nights.map((n) => n.hours)
  return { low: Math.min(6, Math.floor(Math.min(...hours))), high: Math.max(9, Math.ceil(Math.max(...hours))) }
}

/**
 * A month's energy as a small calendar, Monday first: { lead (empty places before the 1st),
 * days: [{ key, day, value (1-10 or null), level (1-5 or null) }], logged }.
 */
export function monthEnergy(entries, month) {
  const by = new Map(entries.filter((e) => e.energy !== null && e.energy !== undefined).map((e) => [e.date, e.energy]))
  const days = monthDays(month).map((key) => {
    const value = by.get(key) ?? null
    return { key, day: Number(key.slice(8)), value, level: value === null ? null : Math.max(1, Math.min(5, Math.ceil(value / 2))) }
  })
  return { lead: (fromDateKey(days[0].key).getDay() + 6) % 7, days, logged: days.filter((d) => d.value !== null).length }
}

const SHELF = 60
/** The books on the shelf: one for each book of the goal, colored in once it is read (60 at most, in the same share). */
export function bookShelf(done, goal) {
  const all = Math.max(goal ?? 0, done, goal ? 1 : 12)
  const places = Math.min(all, SHELF)
  const read = all > SHELF ? Math.floor((done / all) * SHELF) : done
  return Array.from({ length: places }, (_, i) => i < read)
}
