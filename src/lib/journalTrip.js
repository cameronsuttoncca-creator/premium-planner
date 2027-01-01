// What the next trip's scrapbook page shows in the Journal look (Step 240), and the torn edges of its papers.

import { daysBetween, fromDateKey } from './dates'
import { activityCost, planActivities, planCosts, scheduleDays } from './itinerary'

/**
 * What the trip needs booked: its cost lines (not the ones that are only a budget) and activities, the open ones first.
 * [{ id, field, name, amount, booked }]
 * `field` says which list of the trip the line is in, so ticking it can mark it booked there.
 */
export function tripBookings(trip) {
  const lines = [
    ...planCosts(trip)
      .filter((c) => c.kind !== 'budget')
      .map((c) => ({ id: c.id, field: 'costs', name: c.category.trim() || 'Other', amount: c.amount, booked: c.booked })),
    ...planActivities(trip).map((x) => ({ id: x.id, field: 'excursions', name: x.name.trim(), amount: activityCost(x), booked: x.booked })),
  ]
  return [...lines.filter((l) => !l.booked), ...lines.filter((l) => l.booked)]
}

/** The changes that mark one line booked (or not), with the plan's time moved on so its Google Doc shows as out of date. */
export function bookedChange(trip, { field, id }, booked, now = new Date()) {
  const changes = { [field]: trip[field].map((r) => (r.id === id ? { ...r, booked } : r)) }
  return trip.itinerary ? { ...changes, itinerary: { ...trip.itinerary, updatedAt: now.toISOString() } } : changes
}

/** The trip's day to show: today's while you're away, else its first with something planned. { title, items } or null. */
export function tripDay(trip, today) {
  const days = scheduleDays(trip.itinerary, trip)
    .map((d) => ({ ...d, items: d.items.filter((x) => x.text.trim()) }))
    .filter((d) => d.items.length)
  const day = days.find((d) => d.key >= today) ?? days[0]
  if (!day) return null
  const weekday = fromDateKey(day.key).toLocaleDateString('en-US', { weekday: 'long' })
  const n = trip.startDate ? daysBetween(trip.startDate, day.key) + 1 : 0
  return { key: day.key, title: n === 1 ? `${weekday}, first day` : n > 1 ? `${weekday}, day ${n}` : weekday, items: day.items }
}

/** A ruler from $0 to `whole` with four to eight round numbers on it: [0, 200, 400, …], the last one below `whole`. */
export function rulerMarks(whole) {
  if (!(whole > 0)) return []
  const rough = whole / 6
  const ten = 10 ** Math.floor(Math.log10(rough))
  const step = [1, 2, 2.5, 5, 10].map((n) => n * ten).find((n) => n >= rough)
  const marks = []
  for (let n = 0; n < whole * 0.86; n += step) marks.push(Math.round(n * 100) / 100)
  return marks
}

/** A torn paper's outline for `clip-path`, whatever its size: the same `seed` always tears the same way. */
export function torn(seed, depth = 7, across = 34, down = 18) {
  let n = seed * 7919 + 13
  const bit = () => ((n = (n * 48271) % 2147483647) / 2147483647) * depth
  const px = (v) => `${v.toFixed(1)}px`
  const far = (v) => `calc(100% - ${v.toFixed(1)}px)`
  const at = (i, count) => `${((i / count) * 100).toFixed(1)}%`
  const points = []
  for (let i = 0; i < across; i++) points.push(`${at(i, across)} ${px(bit())}`)
  for (let i = 0; i < down; i++) points.push(`${far(bit())} ${at(i, down)}`)
  for (let i = across; i > 0; i--) points.push(`${at(i, across)} ${far(bit())}`)
  for (let i = down; i > 0; i--) points.push(`${px(bit())} ${at(i, down)}`)
  return `polygon(${points.join(',')})`
}
