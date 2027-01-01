// Trip itineraries (Step 86): laid out like the Google Docs itineraries, with the same
// sections in the same order: General information, Transportation, Flight information,
// Hotel information, Prices, Activities and Daily schedule. Saved on the trip itself.
// Prices and activities can be marked booked; booked ones print in bold. (A schedule item could too until Step 247;
// what was ticked then is kept in the data and shown nowhere.)
// Step 88: the itinerary page is now the "trip plan" and the trip is the one place its details
// live: destination, dates, who's going, hotel, transport, costs (the Prices) and activities
// (the trip's excursions) are trip fields. The itinerary keeps only what the trip doesn't have.

import { addDays, daysBetween, fromDateKey, isValidDateKey } from './dates'
import { makeId } from './tasks'
import { formatMoney } from './money'
import { readTime } from './voyage'

const MAX = 300
const MAX_LONG = 2000
const MAX_ROWS = 60
const MAX_DAYS = 31

const text = (v, max = MAX) => (typeof v === 'string' ? v.slice(0, max) : '')
const rows = (v, clean) => (Array.isArray(v) ? v : []).slice(0, MAX_ROWS).map(clean).filter(Boolean)
const id = (r) => (typeof r?.id === 'string' && r.id ? r.id : makeId())
const obj = (r) => (r && typeof r === 'object' ? r : null)

export const SECTIONS = ['General information', 'Transportation', 'Flight information', 'Hotel information', 'Prices', 'Activities', 'Daily schedule', 'Notes']

const cleanGroup = (r) => obj(r) && { id: id(r), heading: text(r.heading), lines: text(r.lines, MAX_LONG) }
const cleanFlight = (r) =>
  obj(r) && { id: id(r), date: isValidDateKey(r.date) ? r.date : null, route: text(r.route), depart: text(r.depart, 40), arrive: text(r.arrive, 40), seat: text(r.seat, 40), reservation: text(r.reservation, 60) }
const cleanItem = (r) => obj(r) && { id: id(r), time: text(r.time, 40), text: text(r.text), booked: r.booked === true }

/** A clean itinerary, or null when there's none. */
export function normalizeItinerary(raw) {
  const r = obj(raw)
  if (!r) return null
  const days = {}
  for (const [key, list] of Object.entries(obj(r.days) ?? {})) {
    if (!isValidDateKey(key)) continue
    const items = rows(list, cleanItem)
    if (items.length) days[key] = items
  }
  return {
    airline: text(r.airline),
    transport: rows(r.transport, cleanGroup),
    flights: rows(r.flights, cleanFlight),
    hotelFrom: isValidDateKey(r.hotelFrom) ? r.hotelFrom : null, // Step 223: only when the stay isn't the whole trip
    hotelTo: isValidDateKey(r.hotelTo) ? r.hotelTo : null,
    checkIn: text(r.checkIn, 40),
    checkOut: text(r.checkOut, 40),
    amenities: text(r.amenities, MAX_LONG),
    days,
    drive: cleanDrive(r.drive), // Step 87: the Google Doc it was saved to
    updatedAt: typeof r.updatedAt === 'string' ? r.updatedAt : null,
  }
}

/** Where the itinerary was saved in Google Drive: { fileId, folderId, link, savedAt }, or null. */
function cleanDrive(d) {
  if (!obj(d) || typeof d.fileId !== 'string' || !/^[\w-]{5,200}$/.test(d.fileId)) return null
  const link = typeof d.link === 'string' && d.link.startsWith('https://docs.google.com/') ? d.link : `https://docs.google.com/document/d/${d.fileId}/edit`
  return {
    fileId: d.fileId,
    folderId: typeof d.folderId === 'string' && /^[\w-]{5,200}$/.test(d.folderId) ? d.folderId : null,
    link,
    savedAt: typeof d.savedAt === 'string' && !Number.isNaN(Date.parse(d.savedAt)) ? d.savedAt : null,
  }
}

/** True when the itinerary changed after it was last saved to Drive. */
export const changedSinceDrive = (it) => Boolean(it?.drive?.savedAt && it.updatedAt && it.updatedAt > it.drive.savedAt)

/** A new itinerary: two empty transportation groups to start from. */
export function newItinerary(trip, now = new Date()) {
  return normalizeItinerary({
    transport: [
      { heading: 'Leaving home', lines: '' },
      { heading: 'Coming home', lines: '' },
    ],
    updatedAt: now.toISOString(),
  })
}

/** "12:00 PM - 12:30 PM" as "12:00–12:30 PM", short enough for one line. Anything else stays as it was written. */
export function shortTimes(time) {
  const m = /^\s*(\d{1,2}(?::\d\d)?)\s*([ap]m)?\s*(?:[-–—]|to)\s*(\d{1,2}(?::\d\d)?)\s*([ap]m)?\s*$/i.exec(time ?? '')
  if (!m) return time
  const [, from, half, to, half2] = m
  return `${from}${half && half.toLowerCase() !== half2?.toLowerCase() ? ` ${half}` : ''}–${to}${half2 ? ` ${half2}` : ''}`
}

const low = (s) => s.trim().toLowerCase()
/** True when the day's own times already say this activity: its name, or words with its name in them at the same time. */
const alreadyThere = (own, x) => {
  const at = readTime(x.time)
  return own.some((i) => {
    const then = readTime(i.time)
    return low(i.text) === low(x.name) ? then === at || then === null || at === null : low(i.text).includes(low(x.name)) && at !== null && then === at
  })
}

/**
 * A day's own times with its activities put among them (Step 292): each before the first thing that is later, and one
 * without a time at the end. Your own times stay in the order you put them.
 */
function withActivities(own, activities) {
  const items = [...own]
  const timed = activities.map((x) => ({ x, at: readTime(x.time) })).sort((a, b) => (a.at ?? 9999) - (b.at ?? 9999))
  for (const { x, at } of timed) {
    if (alreadyThere(own, x)) continue
    const later = at === null ? -1 : items.findIndex((i) => (readTime(i.time) ?? -1) > at)
    items.splice(later < 0 ? items.length : later, 0, { id: x.id, time: x.time.trim(), text: x.name.trim(), booked: x.booked, activity: true })
  }
  return items
}

/**
 * The trip's days (up to 31), plus any other day that has something on it. Each: { key, own, items }: `own` is what was
 * typed on the schedule, and `items` has the activities with that day too (`activity: true`; they're changed where they are).
 */
export function scheduleDays(it, trip) {
  const activities = planActivities(trip).filter((x) => x.day)
  const keys = new Set(activities.map((x) => x.day))
  if (trip.startDate) {
    const n = Math.min(trip.endDate ? daysBetween(trip.startDate, trip.endDate) + 1 : 1, MAX_DAYS)
    for (let i = 0; i < n; i++) keys.add(addDays(trip.startDate, i))
  }
  for (const k of Object.keys(it?.days ?? {})) keys.add(k)
  return [...keys].sort().map((key) => {
    const own = it?.days?.[key] ?? []
    return { key, own, items: withActivities(own, activities.filter((x) => x.day === key)) }
  })
}

/** The trip's cost lines and activities that have something in them (for the page and the Doc). */
export const planCosts = (trip) => trip.costs.filter((c) => c.category.trim() || c.amount)
export const planActivities = (trip) => (trip.excursions ?? []).filter((x) => x.name.trim())
/** What an activity costs after its discount. */
export const activityCost = (x) => Math.round((x.listPrice - x.discount) * 100) / 100

/** "Ferry ride – Sat, Mar 13, 10:00 AM (Port B): $45.00" for the page and the Doc. */
export function activityText(x) {
  const when = [x.day && fromDateKey(x.day).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }), x.time.trim()].filter(Boolean).join(', ')
  const extra = [x.port.trim(), x.duration.trim()].filter(Boolean).join(', ')
  return `${x.name.trim()}${when ? ` – ${when}` : ''}${extra ? ` (${extra})` : ''}${x.listPrice ? `: ${formatMoney(activityCost(x))}` : ''}`
}

/**
 * The Prices list: each cost line, then the activities' total, then the total.
 * [{ key, text, booked }]; the total is always bold, like the Google Docs.
 */
export function priceLines(trip) {
  const lines = planCosts(trip).map((c) => ({ key: c.id, text: `${c.category.trim() || 'Other'}: ${formatMoney(c.amount)}`, booked: c.booked }))
  const priced = planActivities(trip).filter((x) => x.listPrice)
  if (priced.length) {
    const sum = Math.round(priced.reduce((n, x) => n + activityCost(x), 0) * 100) / 100
    lines.push({ key: 'activities', text: `Activities: ${formatMoney(sum)}`, booked: priced.every((x) => x.booked) })
  }
  const total = Math.round((planCosts(trip).reduce((n, c) => n + c.amount, 0) + priced.reduce((n, x) => n + activityCost(x), 0)) * 100) / 100
  lines.push({ key: 'total', text: `Total = ${formatMoney(total)}${trip.budget !== null ? ` (budget ${formatMoney(trip.budget)})` : ''}`, booked: true })
  return lines
}

/** The General information lines: [label, value]. */
export function generalLines(it, trip) {
  return [
    ['Location', trip.destination.trim()],
    ['Travel dates', trip.startDate ? travelDates(trip) : ''],
    ["Who's going", trip.companions.trim()],
    ['Flight airline', it.airline],
    ['Hotel', trip.stay.trim()],
    ['Activities', planActivities(trip).map((x) => x.name.trim()).join(', ')],
    ['Mode of transportation', trip.transport.trim()],
  ].filter(([, v]) => v)
}

/** Non-empty lines of a text box. */
export const linesOf = (s) =>
  (s ?? '')
    .split('\n')
    .map((l) => l.replace(/^\s*[-•*]\s*/, '').trim())
    .filter(Boolean)

/** "Friday, March 12, 2027" */
export const longDay = (key) => fromDateKey(key).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })

/** "March 12, 2027 – March 15, 2027" (the style of the Google Docs itineraries) */
export function travelDates(trip) {
  if (!trip.startDate) return ''
  const f = (k) => fromDateKey(k).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })
  return trip.endDate && trip.endDate !== trip.startDate ? `${f(trip.startDate)} – ${f(trip.endDate)}` : f(trip.startDate)
}

/** The hotel's nights: the trip's dates unless the stay has its own. `own` says it does; `bad` that they're the wrong way round. */
export function hotelDates(it, trip) {
  const startDate = it.hotelFrom ?? trip.startDate
  const endDate = it.hotelTo ?? trip.endDate
  const bad = Boolean(startDate && endDate && endDate < startDate)
  return { startDate, endDate, own: Boolean(it.hotelFrom || it.hotelTo), bad, nights: startDate && endDate && !bad ? daysBetween(startDate, endDate) : null }
}

/** The stay's dates for the page and the Doc: "March 12, 2027 – March 15, 2027", or '' when there's nothing sensible to say. */
export function hotelDatesText(it, trip) {
  const d = hotelDates(it, trip)
  return d.bad ? '' : travelDates(d)
}

/** Which sections have something in them (for the page and the PDF, empty sections are left out). */
export function filledSections(it, trip) {
  const has = {
    'General information': Boolean(trip.destination.trim() || it.airline || trip.stay.trim() || trip.transport.trim() || trip.companions.trim() || trip.startDate || planActivities(trip).length),
    Transportation: it.transport.some((g) => linesOf(g.lines).length),
    'Flight information': it.flights.some((f) => f.route || f.depart || f.arrive),
    'Hotel information': Boolean(trip.stay.trim() && (hotelDates(it, trip).own || it.checkIn || it.checkOut || linesOf(it.amenities).length)),
    Prices: planCosts(trip).length > 0 || planActivities(trip).some((x) => x.listPrice),
    Activities: planActivities(trip).length > 0,
    'Daily schedule': scheduleDays(it, trip).some((d) => d.items.some((x) => x.text)),
    Notes: Boolean(trip.notes.trim()),
  }
  return SECTIONS.filter((s) => has[s])
}

/** "Mar 12 – 15" style flight line for the trip card: the first flight with a route. */
export function firstFlight(it) {
  const f = (it?.flights ?? []).find((x) => x.route.trim())
  if (!f) return ''
  const when = [f.date && fromDateKey(f.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }), f.depart].filter(Boolean).join(', ')
  return when ? `${f.route} · ${when}` : f.route
}

/** The itinerary's file name: "Mar 2027 Seattle Trip Itinerary" */
export const itineraryTitle = (trip) => `${trip.name} Itinerary`
