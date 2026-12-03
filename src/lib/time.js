// Rules for task times and durations.
//
// A task can have:
//   time     — when you plan to start it, as "HH:MM" (24-hour, e.g. "14:30"), or null
//   duration — how long it should take, in minutes (e.g. 90), or null
// The end time is worked out from the two; it is never stored.

export const MAX_DURATION = 24 * 60 // one full day

/** Quick choices in the form (minutes). */
export const DURATION_PRESETS = [15, 30, 45, 60, 90, 120]

export function isValidTime(t) {
  if (typeof t !== 'string' || !/^\d{2}:\d{2}$/.test(t)) return false
  const [h, m] = t.split(':').map(Number)
  return h <= 23 && m <= 59
}

export function normalizeTime(t) {
  return isValidTime(t) ? t : null
}

export function normalizeDuration(d) {
  const n = Number(d)
  return d !== null && d !== '' && Number.isInteger(n) && n >= 1 && n <= MAX_DURATION ? n : null
}

function toMinutes(t) {
  const [h, m] = t.split(':').map(Number)
  return h * 60 + m
}

function parts(minutes) {
  const total = ((minutes % 1440) + 1440) % 1440
  const h = Math.floor(total / 60)
  return { h12: h % 12 === 0 ? 12 : h % 12, m: total % 60, pm: h >= 12 }
}

/** "14:30" → "2:30 PM" */
export function formatTime(t) {
  const { h12, m, pm } = parts(toMinutes(t))
  return `${h12}:${String(m).padStart(2, '0')} ${pm ? 'PM' : 'AM'}`
}

/** Short form for small spaces: "14:30" → "2:30p", "09:00" → "9a" */
export function formatTimeShort(t) {
  const { h12, m, pm } = parts(toMinutes(t))
  return `${h12}${m ? `:${String(m).padStart(2, '0')}` : ''}${pm ? 'p' : 'a'}`
}

/** 90 → "1h 30m", 45 → "45m", 120 → "2h" */
export function formatDuration(minutes) {
  if (!minutes) return '0m'
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  if (!h) return `${m}m`
  return m ? `${h}h ${m}m` : `${h}h`
}

/**
 * The time shown on a task:
 *   time + duration → "9:00 – 10:30 AM"  (or "11:00 AM – 12:30 PM")
 *   time only       → "9:00 AM"
 *   duration only   → null (shown separately as "1h 30m")
 */
export function formatTimeRange(time, duration) {
  if (!time) return null
  const start = formatTime(time)
  if (!duration) return start
  const end = formatTime(endTimeOf(time, duration))
  const [startClock, startHalf] = start.split(' ')
  const endHalf = end.split(' ')[1]
  return startHalf === endHalf && duration < 720 ? `${startClock} – ${end}` : `${start} – ${end}`
}

/** "09:00" + 90 → "10:30" (wraps past midnight). */
export function endTimeOf(time, duration) {
  const total = (toMinutes(time) + duration) % 1440
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`
}

/** Everything shown on a task: "9:00 – 10:30 AM · 1h 30m", "9:00 AM", "45m", or null. */
export function describeTime(task) {
  const parts = [formatTimeRange(task.time, task.duration), task.duration ? formatDuration(task.duration) : null]
  return parts.filter(Boolean).join(' · ') || null
}

/** Total planned minutes, and how much of it is done. Cancelled tasks don't count. */
export function plannedTime(tasks) {
  let planned = 0
  let done = 0
  for (const t of tasks) {
    if (!t.duration || t.status === 'cancelled') continue
    planned += t.duration
    if (t.completed) done += t.duration
  }
  return { planned, done }
}

/** Order inside one day: tasks with a time first (earliest first); 0 = no preference. */
export function compareByTime(a, b) {
  if (a.time && b.time) return a.time === b.time ? 0 : a.time < b.time ? -1 : 1
  if (a.time) return -1
  if (b.time) return 1
  return 0
}
