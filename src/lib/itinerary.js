// Trip itineraries (Step 86): laid out like the Google Docs itineraries, with the same
// sections in the same order: General information, Transportation, Flight information,
// Hotel information, Prices, Activities and Daily schedule. Saved on the trip itself.
// Prices, activities and schedule items can be marked booked; booked ones print in bold.

import { addDays, daysBetween, fromDateKey, isValidDateKey } from './dates'
import { normalizeAmount } from './money'
import { makeId } from './tasks'

const MAX = 300
const MAX_LONG = 2000
const MAX_ROWS = 60
const MAX_DAYS = 31

const text = (v, max = MAX) => (typeof v === 'string' ? v.slice(0, max) : '')
const rows = (v, clean) => (Array.isArray(v) ? v : []).slice(0, MAX_ROWS).map(clean).filter(Boolean)
const id = (r) => (typeof r?.id === 'string' && r.id ? r.id : makeId())
const obj = (r) => (r && typeof r === 'object' ? r : null)

export const SECTIONS = ['General information', 'Transportation', 'Flight information', 'Hotel information', 'Prices', 'Activities', 'Daily schedule']

const cleanGroup = (r) => obj(r) && { id: id(r), heading: text(r.heading), lines: text(r.lines, MAX_LONG) }
const cleanFlight = (r) =>
  obj(r) && { id: id(r), date: isValidDateKey(r.date) ? r.date : null, route: text(r.route), depart: text(r.depart, 40), arrive: text(r.arrive, 40), seat: text(r.seat, 40), reservation: text(r.reservation, 60) }
const cleanPrice = (r) => obj(r) && { id: id(r), name: text(r.name), amount: normalizeAmount(r.amount), booked: r.booked === true }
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
    location: text(r.location),
    airline: text(r.airline),
    hotel: text(r.hotel),
    modes: text(r.modes),
    transport: rows(r.transport, cleanGroup),
    flights: rows(r.flights, cleanFlight),
    checkIn: text(r.checkIn, 40),
    checkOut: text(r.checkOut, 40),
    amenities: text(r.amenities, MAX_LONG),
    prices: rows(r.prices, cleanPrice),
    activities: rows(r.activities, cleanItem),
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

/** A new itinerary for a trip: the location, where you're staying and how you're getting there come from the trip. */
export function newItinerary(trip, now = new Date()) {
  return normalizeItinerary({
    location: trip.destination,
    hotel: trip.stay,
    modes: trip.transport,
    transport: [
      { heading: 'Leaving home', lines: '' },
      { heading: 'Coming home', lines: '' },
    ],
    updatedAt: now.toISOString(),
  })
}

/** The trip's days (up to 31), plus any other day that has schedule items. Each: { key, items }. */
export function scheduleDays(it, trip) {
  const keys = new Set()
  if (trip.startDate) {
    const n = Math.min(trip.endDate ? daysBetween(trip.startDate, trip.endDate) + 1 : 1, MAX_DAYS)
    for (let i = 0; i < n; i++) keys.add(addDays(trip.startDate, i))
  }
  for (const k of Object.keys(it?.days ?? {})) keys.add(k)
  return [...keys].sort().map((key) => ({ key, items: it?.days?.[key] ?? [] }))
}

/** Total of the price lines that have an amount. */
export const priceTotal = (it) => Math.round((it?.prices ?? []).reduce((n, p) => n + (p.amount ?? 0), 0) * 100) / 100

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

/** Which sections have something in them (for the page and the PDF, empty sections are left out). */
export function filledSections(it, trip) {
  const has = {
    'General information': Boolean(it.location || it.airline || it.hotel || it.modes || trip.startDate || it.activities.length),
    Transportation: it.transport.some((g) => linesOf(g.lines).length),
    'Flight information': it.flights.some((f) => f.route || f.depart || f.arrive),
    'Hotel information': Boolean(it.hotel && (it.checkIn || it.checkOut || linesOf(it.amenities).length)),
    Prices: it.prices.some((p) => p.name),
    Activities: it.activities.some((a) => a.text),
    'Daily schedule': scheduleDays(it, trip).some((d) => d.items.some((x) => x.text)),
  }
  return SECTIONS.filter((s) => has[s])
}

/** The itinerary's file name: "Mar 2027 Seattle Trip Itinerary" */
export const itineraryTitle = (trip) => `${trip.name} Itinerary`
