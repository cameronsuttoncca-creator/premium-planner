// Date helpers.
// Due dates are stored as plain "YYYY-MM-DD" text in YOUR local time zone,
// so a task due "today" never shifts to tomorrow because of time zones.

function pad(n) {
  return String(n).padStart(2, '0')
}

/** Turn a JavaScript Date into "YYYY-MM-DD" using local time. */
export function toDateKey(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/** Turn "YYYY-MM-DD" back into a Date at local midnight. */
export function fromDateKey(key) {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(y, m - 1, d)
}

export function todayKey(now = new Date()) {
  return toDateKey(now)
}

export function addDays(key, days) {
  const d = fromDateKey(key)
  d.setDate(d.getDate() + days)
  return toDateKey(d)
}

/** Whole days from `fromKey` to `toKey` (negative if toKey is earlier). */
export function daysBetween(fromKey, toKey) {
  const ms = fromDateKey(toKey) - fromDateKey(fromKey)
  return Math.round(ms / 86400000)
}

export function isValidDateKey(key) {
  if (typeof key !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(key)) return false
  return toDateKey(fromDateKey(key)) === key
}

/** "Good morning" / "Good afternoon" / "Good evening" */
export function greetingFor(now = new Date()) {
  const h = now.getHours()
  if (h < 12) return 'Good morning'
  if (h < 17) return 'Good afternoon'
  return 'Good evening'
}

/** e.g. "Wednesday, December 2" */
export function formatLongDate(now = new Date()) {
  return now.toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  })
}

/** Friendly label for a due date relative to today: "Today", "Tomorrow", "Fri, Dec 4", "3 days overdue". */
export function formatDueLabel(dueKey, today, { finished = false } = {}) {
  if (!dueKey) return 'No date'
  // A finished (done or cancelled) task can't be overdue, so it just shows the date it was due.
  if (finished) return `Due ${shortDate(dueKey, today)}`
  const diff = daysBetween(today, dueKey)
  if (diff === 0) return 'Today'
  if (diff === 1) return 'Tomorrow'
  if (diff === -1) return 'Yesterday'
  if (diff < -1) return `${-diff} days overdue`
  return shortDate(dueKey, today)
}

/** "Tue, Dec 8", with the year added when it isn't this year. */
function shortDate(key, today) {
  const d = fromDateKey(key)
  const sameYear = d.getFullYear() === fromDateKey(today).getFullYear()
  return d.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    ...(sameYear ? {} : { year: 'numeric' }),
  })
}

/** How long ago a time was: "just now", "5 min ago", "3 h ago", or a date like "Dec 2". */
export function timeAgo(iso, now) {
  const mins = Math.floor((now - new Date(iso)) / 60000)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins} min ago`
  if (mins < 24 * 60) return `${Math.floor(mins / 60)} h ago`
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}
