// A trip day by day (Step 261): the ship's stops and times, spending, packing and a journal, made to be used ashore
// with no signal. Everything is kept on the trip itself:
// trip.voyage = { ship, money (to spend, or null), clock (the ship's clock: minutes from UTC, or null = this phone's),
//   clockOk (the day you last said the ship's clock is right),
//   stops: { day: { place, arrive, leave, aboard, notes } },   times are "17:00"; no `aboard` = an hour before `leave`
//   spending: [{ id, day, amount, kind, paid, what }], packing: [{ id, group, text, done }],
//   journal: { day: { text, rating, photo } } }

import { addDays, daysBetween, fromDateKey, isValidDateKey } from './dates'
import { normalizeAmount } from './money'
import { makeId } from './tasks'
import { findPort } from './ports'

export const SPEND_KINDS = ['Food and drink', 'Casino', 'Shopping', 'Tips', 'Taxi', 'Other']
export const PAID_WITH = ['Ship account', 'Card', 'Cash']
export const RATINGS = ['Fine', 'Good', 'Loved it']
/** Cruise lines want everyone back an hour before the ship leaves. */
export const ABOARD_BEFORE = 60
const CLOSE_CALL = 30
/** The most a day's photo may weigh, as text: a few hundred KB. */
export const MAX_PHOTO = 400_000

const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {})
const text = (v, max = 200) => (typeof v === 'string' ? v.slice(0, max) : '')
const clockTime = (v) => (typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : '')
const rowId = (r) => (typeof r.id === 'string' && r.id ? r.id : makeId())
const list = (v, clean, max) => (Array.isArray(v) ? v : []).slice(0, max).map((r) => clean(obj(r))).filter(Boolean)
const byDay = (v, clean) => Object.fromEntries(Object.entries(obj(v)).flatMap(([day, r]) => { const c = isValidDateKey(day) && clean(obj(r)); return c ? [[day, c]] : [] })) // prettier-ignore

const cleanStop = (r) => {
  const s = { place: text(r.place), arrive: clockTime(r.arrive), leave: clockTime(r.leave), aboard: clockTime(r.aboard), notes: text(r.notes, 2000) }
  return Object.values(s).some(Boolean) ? s : null
}
const cleanSpend = (r) => {
  const amount = normalizeAmount(r.amount)
  if (!amount || !isValidDateKey(r.day)) return null
  return { id: rowId(r), day: r.day, amount, kind: SPEND_KINDS.includes(r.kind) ? r.kind : 'Other', paid: PAID_WITH.includes(r.paid) ? r.paid : 'Card', what: text(r.what, 100) }
}
const cleanPack = (r) => (text(r.text).trim() ? { id: rowId(r), group: text(r.group, 60).trim() || 'Everything else', text: text(r.text).trim(), done: r.done === true } : null)
const cleanDay = (r) => {
  const photo = typeof r.photo === 'string' && r.photo.length < MAX_PHOTO && /^data:image\/(jpeg|png|webp);base64,/.test(r.photo) ? r.photo : ''
  const d = { text: text(r.text, 4000), rating: RATINGS.includes(r.rating) ? r.rating : '', photo }
  return d.text || d.rating || d.photo ? d : null
}

export function normalizeVoyage(raw) {
  if (!raw || typeof raw !== 'object') return null
  const clock = Number.isInteger(raw.clock) && Math.abs(raw.clock) <= 14 * 60 ? raw.clock : null
  return {
    ship: text(raw.ship),
    money: normalizeAmount(raw.money),
    clock,
    clockOk: isValidDateKey(raw.clockOk) ? raw.clockOk : null,
    stops: byDay(raw.stops, cleanStop),
    spending: list(raw.spending, cleanSpend, 1000),
    packing: list(raw.packing, cleanPack, 300),
    journal: byDay(raw.journal, cleanDay),
  }
}
/** A new one. The ship's clock starts as this phone's on the day the trip begins (so summer time is right). */
export const newVoyage = (trip) => normalizeVoyage({ clock: trip.startDate ? phoneOffset(new Date(`${trip.startDate}T12:00:00`)) : null })
export const hasStops = (trip) => Object.values(trip?.voyage?.stops ?? {}).some((s) => s.place)

// ---------- Clocks ----------

/** "4:00 PM" for minutes after midnight (or a saved "16:00"). */
export function showTime(t) {
  const m = typeof t === 'string' ? toMinutes(t) : ((t % 1440) + 1440) % 1440
  if (m === null) return ''
  return `${Math.floor(m / 60) % 12 || 12}:${String(m % 60).padStart(2, '0')} ${m < 720 ? 'AM' : 'PM'}`
}
const toMinutes = (t) => (clockTime(t) ? Number(t.slice(0, 2)) * 60 + Number(t.slice(3)) : null)

/** The first time in something typed ("12:00 PM - 12:30 PM", "7:30 am"), in minutes, or null. */
export function readTime(typed) {
  const m = /(\d{1,2})(?::(\d\d))?\s*(?:([ap])\.?\s?m)?/i.exec(typed ?? '')
  if (!m || (!m[2] && !m[3]) || Number(m[1]) > 23 || Number(m[2] ?? 0) > 59) return null
  const at = (h, half) => (half ? (h % 12) + (half === 'p' ? 12 : 0) : h) * 60 + Number(m[2] ?? 0)
  if (m[3]) return at(Number(m[1]), m[3].toLowerCase())
  // "1:00 - 3:30 PM": the first time takes the second's PM, unless it would then come after it ("11:00 - 1:30 PM").
  const later = /(\d{1,2}(?::\d\d)?\s*[ap]\.?\s?m.*)$/i.exec(typed.slice(m.index + m[0].length))
  const until = later && readTime(later[1])
  const same = until !== null && at(Number(m[1]), until < 720 ? 'a' : 'p')
  return until === null ? at(Number(m[1])) : same <= until ? same : at(Number(m[1]), 'a')
}

/** "3.5 hrs", "3h 30m" or "45 min" in minutes, or null. */
export function readLength(typed) {
  const s = typed ?? ''
  const h = /(\d+(?:\.\d+)?)\s*h/i.exec(s)
  const m = /(\d+)\s*m/i.exec(s)
  return h || m ? Math.round(Number(h?.[1] ?? 0) * 60) + Number(m?.[1] ?? 0) : null
}

/** "5 h 12 min", "45 min" */
export function showLength(min) {
  const [h, m] = [Math.floor(min / 60), min % 60]
  return [h && `${h} h`, (m || !h) && `${m} min`].filter(Boolean).join(' ')
}

/** How far a place's clocks are from UTC at a moment, in minutes. */
export function zoneOffset(zone, at) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }).formatToParts(at).map((x) => [x.type, Number(x.value)])) // prettier-ignore
  return Math.round((Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - Math.floor(at.getTime() / 60000) * 60000) / 60000)
}
const phoneOffset = (now) => 0 - now.getTimezoneOffset()
export const shipOffset = (voyage, now) => voyage?.clock ?? phoneOffset(now)

/** The day and time on the ship's clock, whatever the phone says: { day, minutes }. */
export function shipNow(voyage, now) {
  const t = new Date(now.getTime() + shipOffset(voyage, now) * 60000)
  return { day: t.toISOString().slice(0, 10), minutes: t.getUTCHours() * 60 + t.getUTCMinutes() }
}

// ---------- Days ----------

/** Every day of the trip, as keys. */
export function voyageDays(trip) {
  if (!trip.startDate) return []
  const n = Math.min(trip.endDate ? daysBetween(trip.startDate, trip.endDate) + 1 : 1, 60)
  return Array.from({ length: n }, (_, i) => addDays(trip.startDate, i))
}
export const isAtSea = (stop) => /\bat sea\b|\bsea day\b/i.test(stop?.place ?? '')
export const isUnderWay = (trip, now) => voyageDays(trip).includes(shipNow(trip.voyage, now).day)

/** The day to open on: today on the trip, the first day before it, the last one after. */
export function openingDay(trip, now) {
  const days = voyageDays(trip)
  const { day } = shipNow(trip.voyage, now)
  return days.includes(day) ? day : day < days[0] ? days[0] : days.at(-1)
}

/** What to call a day: its port, or the trip when nothing is filled in. */
export function dayTitle(trip, day) {
  const stop = trip.voyage?.stops[day]
  return (findPort(stop?.place)?.name ?? stop?.place.trim()) || trip.name
}

/** When you're due aboard that day, in minutes, or null. */
export function aboardAt(stop) {
  const set = toMinutes(stop?.aboard)
  if (set !== null) return set
  const leave = toMinutes(stop?.leave)
  return leave === null ? null : Math.max(0, leave - ABOARD_BEFORE)
}

/**
 * How a day stands. { place, port, stop, isToday, aboard, leave, arrive, left, askClock, portAhead, next }
 * `left`: minutes until you're due aboard (today only, below zero once late). `portAhead`: minutes the port's clocks
 * are ahead of the ship's. While you haven't said the ship's clock is right there (`askClock`), `left` is the
 * shorter of the two, so a wrong clock never makes you late.
 */
export function dayState(trip, day, now) {
  const { voyage } = trip
  const stop = voyage?.stops[day] ?? null
  const port = findPort(stop?.place)
  const ship = shipNow(voyage, now)
  const isToday = ship.day === day
  const aboard = aboardAt(stop)
  const portAhead = port ? zoneOffset(port.zone, new Date(`${day}T18:00:00Z`)) - shipOffset(voyage, now) : 0
  const askClock = isToday && portAhead !== 0 && voyage.clockOk !== day
  const left = isToday && aboard !== null ? aboard - ship.minutes - (askClock ? Math.max(0, portAhead) : 0) : null
  const next = voyageDays(trip).filter((d) => d > day).map((d) => ({ day: d, stop: voyage?.stops[d] })).find((x) => x.stop?.place && !isAtSea(x.stop)) ?? null // prettier-ignore
  return { place: dayTitle(trip, day), port, stop, isToday, aboard, leave: toMinutes(stop?.leave), arrive: toMinutes(stop?.arrive), left, askClock, portAhead, shipMinutes: ship.minutes, next }
}

/**
 * The day's plan in order: its schedule, its activities and when to be aboard.
 * [{ id, at, time, title, sub, warning: null | 'late' | 'close', ends, past }]
 */
export function dayPlan(trip, day, now) {
  const { aboard, isToday, shipMinutes } = dayState(trip, day, now)
  const rows = (trip.itinerary?.days?.[day] ?? []).filter((x) => x.text.trim()).map((x) => ({ id: x.id, at: readTime(x.time), typed: x.time.trim(), title: x.text.trim(), sub: '' }))
  for (const x of trip.excursions) {
    if (x.day !== day || !x.name.trim()) continue
    const at = readTime(x.time)
    const length = readLength(x.duration)
    const ends = at !== null && length ? at + length : null
    const spare = ends !== null && aboard !== null && at < aboard + ABOARD_BEFORE ? aboard - ends : null
    rows.push({ id: x.id, at, typed: x.time.trim(), title: x.name.trim(), sub: [x.duration.trim(), x.booked && 'booked'].filter(Boolean).join(', '), ends, warning: spare === null || spare > CLOSE_CALL ? null : spare < 0 ? 'late' : 'close' })
  }
  if (aboard !== null && !rows.some((r) => r.at === aboard && /aboard|on board/i.test(r.title))) rows.push({ id: 'aboard', at: aboard, typed: '', title: 'Be aboard', sub: '' })
  return rows
    .map((r) => ({ sub: '', warning: null, ends: null, ...r, time: r.at === null ? r.typed : showTime(r.at), past: isToday && (r.ends ?? r.at) !== null && (r.ends ?? r.at) < shipMinutes }))
    .sort((a, b) => (a.at ?? 9999) - (b.at ?? 9999))
}

// ---------- Changing it ----------

/** Change one day's stop or journal; an emptied one is dropped when it's saved. */
export const withStop = (v, day, changes) => ({ ...v, stops: { ...v.stops, [day]: { place: '', arrive: '', leave: '', aboard: '', notes: '', ...v.stops[day], ...changes } } })
export const withDay = (v, day, changes) => ({ ...v, journal: { ...v.journal, [day]: { text: '', rating: '', photo: '', ...v.journal[day], ...changes } } })

export const spentOn = (voyage, day = null) => Math.round((voyage?.spending ?? []).reduce((n, s) => n + (day === null || s.day === day ? s.amount : 0), 0) * 100) / 100

/** A list to start packing from: [group, items]. */
const STARTER = [
  ['Carry on yourself', ['Passport or birth certificate and photo ID', 'Boarding pass and luggage tags', 'Medicine', 'Credit card and some small bills', 'Phone charger']],
  ['For excursions', ['Closed-toe shoes', 'Swimsuit', 'Sunscreen', 'Bug spray', 'Dry bag or zip bag for your phone', 'Hat and sunglasses']],
  ['On the ship', ['Something nicer for dinner', 'A light jacket', 'Toiletries', 'Motion sickness tablets']],
]
export const starterPacking = () => STARTER.flatMap(([group, items]) => items.map((t) => ({ id: makeId(), group, text: t, done: false })))
/** Packing in its groups: [{ name, items }]. */
export function packingGroups(voyage) {
  const groups = []
  for (const item of voyage?.packing ?? []) {
    const g = groups.find((x) => x.name === item.group)
    if (g) g.items.push(item)
    else groups.push({ name: item.group, items: [item] })
  }
  return groups
}

/** The journal as text for the Travel Log: "Mon, Jan 11, Cozumel (loved it): …", a day to a paragraph. */
export function journalText(trip) {
  return Object.entries(trip?.voyage?.journal ?? {})
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .filter(([, d]) => d.text.trim() || d.rating)
    .map(([day, d]) => {
      const head = [fromDateKey(day).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }), trip.voyage.stops[day]?.place.trim()].filter(Boolean).join(', ')
      return `${head}${d.rating ? ` (${d.rating.toLowerCase()})` : ''}${d.text.trim() ? `: ${d.text.trim()}` : ''}`
    })
    .join('\n\n')
}
