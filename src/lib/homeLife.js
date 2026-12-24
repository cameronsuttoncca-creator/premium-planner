// Home's two small lines (Step 212): the book you're reading and your latest health entry.
// Each is null when there's nothing to say, and Home then leaves the line out.

import { sortBooks } from './books'
import { addDays, fromDateKey } from './dates'
import { entryHighlights } from './health'

/** Health older than this isn't news. */
const RECENT_DAYS = 7

/** The book you're furthest into: { title, value: '62%' | null }. */
export function readingLine(books) {
  const [book] = sortBooks((books?.items ?? []).filter((b) => b.status === 'reading'))
  if (!book) return null
  return { title: book.title, value: book.progress == null ? null : `${book.progress}%` }
}

/** Your latest entry this week: { day: 'today', value: '7h 15m sleep · Energy 7' }. Weight stays on the Health page. */
export function healthLine(health, today) {
  const from = addDays(today, 1 - RECENT_DAYS)
  const recent = (health?.entries ?? []).filter((e) => e.date >= from && e.date <= today).sort((a, b) => b.date.localeCompare(a.date))
  if (!recent.length) return null
  const [entry] = recent
  const day =
    entry.date === today ? 'today' : entry.date === addDays(today, -1) ? 'yesterday' : fromDateKey(entry.date).toLocaleDateString('en-US', { weekday: 'long' })
  return { day, value: entryHighlights({ ...entry, weight: null }).slice(0, 2).join(' · ') || 'Logged' }
}
