// Travel's Map (Step 289): your trips and the places on them, ready to be drawn. Past trips come from the Travel Log;
// a completed trip that isn't in it yet, and the trips ahead, come from Travel. What you set on the map itself is
// in saved.js.

import { experienceTrips, journal, whenLabel } from '../travelLog'
import { groupTrips } from '../travel'
import { isAtSea } from '../voyage'
import { countryKey, isUS, plainName } from './names'

/** "March 2020 Lakes Trip" → "Lakes Trip": its date is always written beside it. */
export const shortTrip = (name) => {
  const rest = name.replace(/^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? \d{4}\s*[-–:,]?\s*/i, '').trim()
  return rest || name
}

const noNotes = (v) => String(v ?? '').replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim()
const isHome = (s) => !s.start && /\bhome\b/i.test(`${s.trip} ${s.destination}`)

/** Where a trip ahead goes: its ship's stops in order, or else the places in its Destination. */
function writtenPlaces(trip) {
  const stops = Object.entries(trip.voyage?.stops ?? {})
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([, s]) => s)
    .filter((s) => s.place && !isAtSea(s))
    .map((s) => s.place)
  if (stops.length) return stops
  return String(trip.destination ?? '').split(/\s*[·•;|/→]\s*|\s+-\s+/).map((t) => t.trim()).filter(Boolean)
}

/**
 * { places, trips, home, since } with no positions yet, so it can be counted before the map is read in.
 * place: { key, name, where, state, country, city, visits: [{ trip, name, when, start, rating }], next: [trip ids], experiences, again }
 * trip: { id, name, when, start, rating, places: [keys], ahead, plan (its id in Travel) }
 */
export function readTrips(travel, today) {
  const places = new Map()
  const trips = []
  let homeStop = null
  const placeFor = (name, { city = '', state = '', country = '' }) => {
    const us = isUS(country) || (!country && Boolean(state))
    const key = [plainName(name), country ? countryKey(country) : us ? 'united states' : '', us ? plainName(state) : ''].join('|')
    if (!places.has(key)) places.set(key, { key, name, city, state, country, where: us ? state : country || state, visits: [], next: [], experiences: [], again: false })
    return places.get(key)
  }
  /** A place only known by its words: the one you've been to with that name, or a new one. */
  const wordsFor = (text) => {
    const [name, ...rest] = text.split(',').map((t) => t.trim())
    const known = [...places.values()].filter((p) => plainName(p.name) === plainName(name))
    if (known.length === 1) return known[0]
    const where = rest.join(', ')
    const key = [plainName(name), plainName(where), 'written'].join('|')
    if (!places.has(key)) places.set(key, { key, name: name || text, city: '', state: '', country: '', where, written: text, visits: [], next: [], experiences: [], again: false })
    return places.get(key)
  }

  const logged = journal(travel.stops ?? [], travel.experiences ?? [])
  for (const t of logged) {
    const id = `log:${plainName(t.trip)}`
    const keys = []
    const inOrder = [...t.stops].sort((a, b) => (a.start.length === 10 && b.start.length === 10 ? (a.start < b.start ? -1 : a.start > b.start ? 1 : 0) : 0))
    for (const s of inOrder) {
      if (isHome(s)) {
        homeStop ??= s
        continue
      }
      const name = noNotes(s.destination) || s.city || s.state || s.country
      const p = placeFor(name, s)
      p.city ||= s.city
      p.visits.push({ trip: id, name: shortTrip(t.trip), when: whenLabel((s.start || t.start).slice(0, 7)), start: s.start || t.start, rating: s.rating })
      if (s.visitAgain === 'yes') p.again = true
      if (keys.at(-1) !== p.key) keys.push(p.key)
    }
    if (keys.length) trips.push({ id, name: shortTrip(t.trip), full: t.trip, when: whenLabel(t.start.slice(0, 7)), start: t.start, rating: t.rating, places: keys, ahead: false, plan: null })
  }

  const inLog = new Set(logged.map((t) => plainName(t.trip)))
  const { upcoming, past } = groupTrips(travel.trips ?? [])
  const fromPlan = (t, ahead) => {
    const id = `trip:${t.id}`
    const start = t.startDate ?? ''
    const keys = []
    for (const text of writtenPlaces(t)) {
      const p = wordsFor(text)
      if (ahead) p.next.includes(id) || p.next.push(id)
      else p.visits.push({ trip: id, name: shortTrip(t.name), when: whenLabel(start.slice(0, 7)), start, rating: null })
      if (keys.at(-1) !== p.key) keys.push(p.key)
    }
    if (keys.length) trips.push({ id, name: shortTrip(t.name), full: t.name, when: whenLabel(start.slice(0, 7)), start, rating: null, places: keys, ahead, plan: t.id })
  }
  for (const t of past) if (t.status === 'completed' && !inLog.has(plainName(t.name))) fromPlan(t, false)
  // (A trip whose dates have passed but isn't marked completed is still ahead, as it is on Trips.)
  for (const t of upcoming) if (!inLog.has(plainName(t.name))) fromPlan(t, true)

  // What you did there: in the same town, or on a trip that only went there.
  for (const e of travel.experiences ?? []) {
    const on = experienceTrips(e).map((n) => `log:${plainName(n)}`)
    for (const p of places.values()) {
      if (!p.visits.length) continue
      const town = plainName(e.city)
      const here = town
        ? [p.city, p.name].some((n) => plainName(n) === town) && (!e.country || !p.country || countryKey(e.country) === countryKey(p.country)) && (!e.state || !p.state || plainName(e.state) === plainName(p.state))
        : p.visits.some((v) => on.includes(v.trip) && trips.find((t) => t.id === v.trip)?.places.length === 1)
      if (here) p.experiences.push(e)
    }
  }
  for (const p of places.values()) {
    p.visits.sort((a, b) => (a.start < b.start ? 1 : -1))
    p.experiences.sort((a, b) => Number(b.favorite) - Number(a.favorite) || (b.rating ?? 0) - (a.rating ?? 0) || a.name.localeCompare(b.name))
  }
  // Ahead first (the soonest on top, ideas without dates after it), then the newest; no date at the end.
  trips.sort((a, b) => Number(b.ahead) - Number(a.ahead) || Number(!a.start) - Number(!b.start) || (a.ahead ? 1 : -1) * (a.start < b.start ? -1 : a.start > b.start ? 1 : 0) || a.name.localeCompare(b.name))
  const starts = trips.filter((t) => !t.ahead && t.start).map((t) => t.start).sort()
  const list = [...places.values()]
  return { places: list, trips, homeStop, been: list.filter((p) => p.visits.length).length, since: starts[0]?.slice(0, 4) ?? '', today }
}

/** "17 places since 2015" */
export const beenWords = ({ been, since }) => `${been} ${been === 1 ? 'place' : 'places'}${since ? ` since ${since}` : ''}`

/** The same with every place's position: `at`, or null where the map doesn't know it. */
export function placeAll(read, saved, atlas) {
  const { homeStop } = read
  const guess = homeStop && atlas.find(homeStop.city, homeStop)
  const home = saved.home ? { ...saved.home, rough: false } : guess ? { name: guess.name, at: guess.at, rough: true } : null
  const places = read.places.map((p) => {
    const pin = saved.pins[p.key]
    if (pin) return { ...p, at: pin.at, rough: false }
    const hit = p.written ? atlas.findWritten(p.written) : [p.name, p.city].filter(Boolean).reduce((best, n) => (best && !best.rough ? best : (atlas.find(n, p) ?? best)), null)
    return hit ? { ...p, at: hit.at, rough: hit.rough, where: p.where || hit.state || hit.country } : { ...p, at: null, rough: false }
  })
  return { ...read, places, home, lost: places.filter((p) => !p.at) }
}

/** What's shown when the years are slid back to `month` ("2019-06"); all of it when it's null. */
export function upTo({ places, trips }, month) {
  if (month === null) return { places, trips }
  const shown = trips.filter((t) => !t.ahead && t.start && t.start.slice(0, 7) <= month)
  const ids = new Set(shown.map((t) => t.id))
  return {
    trips: shown,
    places: places.map((p) => ({ ...p, next: [], visits: p.visits.filter((v) => ids.has(v.trip)) })).filter((p) => p.visits.length),
  }
}

/** A trip's line: from home, along its places and back. [] when there's nothing to join. */
export function tripLine(trip, placeAt, home) {
  const points = trip.places.map((k) => placeAt.get(k)).filter(Boolean)
  const line = home && points.length ? [home.at, ...points, home.at] : points
  return line.length > 1 ? line : []
}

const monthNo = (m) => Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7)) - 1
const monthKey = (n) => `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, '0')}`
/** The slider under the globe: { from, to, stops: [{ at, month, name }] } in months, or null with fewer than two dated trips. */
export function yearLine(trips) {
  const dated = trips.filter((t) => !t.ahead && t.start).map((t) => ({ at: monthNo(t.start), month: t.start.slice(0, 7), name: t.name })).reverse()
  if (dated.length < 2) return null
  const first = Math.floor(dated[0].at / 12) * 12
  const last = dated.at(-1).at + 1 // one past the newest trip is "now": everything, with what's ahead
  return { from: first, to: last, stops: dated, years: Array.from({ length: Math.floor(last / 12) - first / 12 + 1 }, (_, i) => first / 12 + i) }
}
export const monthAt = (line, n) => (n >= line.to ? null : monthKey(n))

/** The names of the states and countries to colour in, as `plainName`s. */
export function visited(travel, places) {
  const states = new Set(travel.places.states.map(plainName))
  const countries = new Set(travel.places.countries.map((c) => countryKey(c.name)))
  for (const p of places) if (p.visits.length) (isUS(p.country) ? (p.state && states.add(plainName(p.state))) : p.country && countries.add(countryKey(p.country))) // prettier-ignore
  countries.delete('united states') // it's coloured state by state
  return { states, countries }
}
