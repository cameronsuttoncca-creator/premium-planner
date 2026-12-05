// Rules for repeating tasks.
//
// A repeat is stored on a task like:  { unit: 'month', interval: 1, anchorDay: 31 }
//   unit      — 'day' | 'week' | 'month' | 'year'
//   interval  — every how many units (1 = every month, 6 = every 6 months)
//   anchorDay — (months/years only) the day of the month it's meant to land on,
//               so a task on the 31st goes to Feb 28 and then back to Mar 31.
//   fromDone  — (optional, Step 42) count from the day it's done instead of the due date,
//               so a chore done late is next due one interval after you did it.

import { addDays, fromDateKey, toDateKey } from './dates'

export const REPEAT_UNITS = ['day', 'week', 'month', 'year']
export const MAX_INTERVAL = 365

/** The quick choices shown in the form. "custom" opens the "Every ___" option. */
export const REPEAT_PRESETS = [
  { id: 'none', label: "Doesn't repeat" },
  { id: 'daily', label: 'Daily', repeat: { unit: 'day', interval: 1 } },
  { id: 'weekly', label: 'Weekly', repeat: { unit: 'week', interval: 1 } },
  { id: 'monthly', label: 'Monthly', repeat: { unit: 'month', interval: 1 } },
  { id: 'yearly', label: 'Yearly', repeat: { unit: 'year', interval: 1 } },
  { id: 'custom', label: 'Custom…' },
]

/** Which preset matches a stored repeat (used to fill in the form). */
export function presetFor(repeat) {
  if (!repeat) return 'none'
  if (repeat.interval !== 1) return 'custom'
  return { day: 'daily', week: 'weekly', month: 'monthly', year: 'yearly' }[repeat.unit] ?? 'custom'
}

/** Check a repeat read from storage. Returns a clean repeat or null. */
export function normalizeRepeat(raw) {
  if (!raw || typeof raw !== 'object' || !REPEAT_UNITS.includes(raw.unit)) return null
  const interval = Number(raw.interval)
  if (!Number.isInteger(interval) || interval < 1 || interval > MAX_INTERVAL) return null
  const out = { unit: raw.unit, interval }
  if (raw.fromDone === true) out.fromDone = true
  const anchor = Number(raw.anchorDay)
  if ((raw.unit === 'month' || raw.unit === 'year') && Number.isInteger(anchor) && anchor >= 1 && anchor <= 31) {
    out.anchorDay = anchor
  }
  return out
}

/** Give a repeat its anchor day from the task's due date (months/years only). */
export function withAnchor(repeat, dueDate) {
  if (!repeat) return null
  const { unit, interval } = repeat
  const extra = repeat.fromDone ? { fromDone: true } : {}
  if ((unit === 'month' || unit === 'year') && dueDate) {
    return { unit, interval, anchorDay: fromDateKey(dueDate).getDate(), ...extra }
  }
  return { unit, interval, ...extra }
}

function addMonths(key, months, anchorDay) {
  const d = fromDateKey(key)
  const day = anchorDay ?? d.getDate()
  const target = new Date(d.getFullYear(), d.getMonth() + months, 1)
  const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate()
  target.setDate(Math.min(day, lastDay))
  return toDateKey(target)
}

/** One step forward from a date, e.g. "2026-12-10" + monthly → "2027-01-10". */
export function stepDate(key, repeat) {
  switch (repeat.unit) {
    case 'day':
      return addDays(key, repeat.interval)
    case 'week':
      return addDays(key, 7 * repeat.interval)
    case 'month':
      return addMonths(key, repeat.interval, repeat.anchorDay)
    case 'year':
      return addMonths(key, 12 * repeat.interval, repeat.anchorDay)
    default:
      throw new Error(`Unknown repeat unit: ${repeat.unit}`)
  }
}

/**
 * The due date for the next copy: one step after the current due date
 * (sticking to the schedule), skipping forward past any dates already gone.
 * With `fromDone`, it is one step after `today` (the day it was finished) instead.
 */
export function nextDueDate(dueDate, repeat, today) {
  // "From when it's done": one interval after the day you finished it.
  if (repeat.fromDone) return stepDate(today, withAnchor(repeat, today))
  let next = stepDate(dueDate, repeat)
  let guard = 0
  while (next < today && guard++ < 10000) next = stepDate(next, repeat)
  return next
}

/** Short label shown on the task, e.g. "Monthly" or "Every 6 months". */
export function describeRepeat(repeat) {
  if (!repeat) return ''
  const { unit, interval } = repeat
  const base = interval === 1 ? { day: 'Daily', week: 'Weekly', month: 'Monthly', year: 'Yearly' }[unit] : `Every ${interval} ${unit}s`
  return repeat.fromDone ? `${base} after done` : base
}
