// Rules for Travel (Step 44): trips with their budgets (cost lines and planned excursions),
// the general bucket list, and the places you've been (U.S. states, countries, continents).
//
// Saved as data.travel = { trips: [trip], bucket: [item], places: { states: [name], countries: [country] } }
// trip:    { id, name, destination, startDate, endDate, status, companions, transport, stay, budget,
//            costs: [{ id, category, amount, notes, kind: 'booking' | 'budget', booked }],  (a budget is never booked, Step 292)
//            excursions: [{ id, port, name, listPrice, discount, duration, day, time, booked }],
//            finalCost, nextStep, notes, itinerary, voyage (day by day, see voyage.js), createdAt, updatedAt }
// Step 88: the trip plan (the itinerary page) edits all of these except name, status and final
// cost. Rows can be blank while you type; blank ones are left out wherever they're shown.
// item:    { id, title, category, priority, status, location, doneOn, notes, createdAt }
// country: { name, continent, territory }

import { normalizeAtlas } from './atlas/saved'
import { daysBetween, isValidDateKey } from './dates'
import { normalizeAmount } from './money'
import { makeId } from './tasks'
import { normalizeItinerary } from './itinerary'
import { normalizeTripSpending } from './tripSpending'
import { normalizeVoyage } from './voyage'
import { applyLogImport, normalizeExperience, normalizeExperiences, normalizeStop, normalizeStops, planLogImport } from './travelLog'

const MAX_TEXT = 200
const MAX_NOTES = 2000
const text = (v, max = MAX_TEXT) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase()
const cents = (n) => Math.round(n * 100) / 100

export const TRIP_STATUSES = [
  { id: 'idea', label: 'Idea' },
  { id: 'researching', label: 'Researching' },
  { id: 'booked', label: 'Booked' },
  { id: 'completed', label: 'Completed' },
  { id: 'cancelled', label: 'Cancelled' },
]
const TRIP_STATUS_IDS = TRIP_STATUSES.map((s) => s.id)

export const BUCKET_PRIORITIES = [
  { id: 'high', label: 'High' },
  { id: 'medium', label: 'Medium' },
  { id: 'low', label: 'Low' },
]
export const BUCKET_STATUSES = [
  { id: 'not-started', label: 'Not started' },
  { id: 'in-progress', label: 'In progress' },
  { id: 'done', label: 'Done' },
]

/** Suggestions for the bucket list Category box (you can type anything). */
export const BUCKET_CATEGORIES = [
  'Adventure & Thrill-Seeking',
  'Travel & Unique Journeys',
  'Entertainment & Events',
  'Major Life Milestones & Career',
  'Health & Personal Growth',
]

export const CONTINENTS = ['North America', 'South America', 'Europe', 'Asia', 'Africa', 'Oceania', 'Antarctica']

export const US_STATES = [
  'Alabama', 'Alaska', 'Arizona', 'Arkansas', 'California', 'Colorado', 'Connecticut', 'Delaware', 'Florida', 'Georgia',
  'Hawaii', 'Idaho', 'Illinois', 'Indiana', 'Iowa', 'Kansas', 'Kentucky', 'Louisiana', 'Maine', 'Maryland',
  'Massachusetts', 'Michigan', 'Minnesota', 'Mississippi', 'Missouri', 'Montana', 'Nebraska', 'Nevada', 'New Hampshire', 'New Jersey',
  'New Mexico', 'New York', 'North Carolina', 'North Dakota', 'Ohio', 'Oklahoma', 'Oregon', 'Pennsylvania', 'Rhode Island', 'South Carolina',
  'South Dakota', 'Tennessee', 'Texas', 'Utah', 'Vermont', 'Virginia', 'Washington', 'West Virginia', 'Wisconsin', 'Wyoming',
]
export const SOVEREIGN_COUNTRIES = 195

// ---------- Trips ----------

// Step 88: rows are kept while blank (so a new row can be typed into), and text the trip plan
// edits as you type isn't trimmed (trimming would swallow the space between two words).
const raw_ = (v, max = MAX_TEXT) => (typeof v === 'string' ? v.slice(0, max) : '')

const BOOKED_WORDS = /\b(?:flights?|air(?:fare|line|bnb)?|planes?|hotels?|motels?|hostels?|resorts?|lodg(?:e|ing)|cabins?|cruises?|rentals?|rent|cars?|trains?|bus|ferry|tickets?|tours?|excursions?|reserv\w*|book\w*|deposit|campsites?|shuttle|transfers?|insurance|pass(?:es)?)\b/i
const BUDGET_WORDS = /\b(?:budget\w*|allowance|estimated?|spending|cash|money|food|meals?|groceries|snacks?|drinks?|dining|restaurants?|breakfasts?|lunch(?:es)?|dinners?|coffee|gas|fuel|tolls?|tips?|gratuit\w*|souvenirs?|gifts?|shopping|casino|entertainment|fun|misc\w*|extras?|other|emergency|laundry|taxis?|uber|lyft)\b/i
/**
 * What a cost is when nobody has said (Step 292): a booking, unless it was never booked and its name is for something
 * nobody books, like food, gas or souvenirs. You can move it to the other list.
 */
export const costKind = (c) => (c?.kind === 'booking' || c?.kind === 'budget' ? c.kind : c?.booked !== true && BUDGET_WORDS.test(c?.category ?? '') && !BOOKED_WORDS.test(c.category) ? 'budget' : 'booking')

function cleanCost(raw) {
  if (!raw || typeof raw !== 'object') return null
  const kind = costKind(raw)
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : makeId(),
    category: raw_(raw.category),
    amount: normalizeAmount(raw.amount) ?? 0,
    notes: raw_(raw.notes, 500),
    kind,
    booked: kind === 'booking' && raw.booked === true,
  }
}

function cleanExcursion(raw) {
  if (!raw || typeof raw !== 'object') return null
  const listPrice = normalizeAmount(raw.listPrice) ?? 0
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : makeId(),
    port: raw_(raw.port),
    name: raw_(raw.name),
    listPrice,
    discount: Math.min(normalizeAmount(raw.discount) ?? 0, listPrice),
    duration: raw_(raw.duration, 40),
    day: isValidDateKey(raw.day) ? raw.day : null,
    time: raw_(raw.time, 40),
    booked: raw.booked === true,
  }
}

/** A cost or excursion row with something in it (blank rows are left out of totals and lists). */
export const filledCost = (c) => Boolean(c.category.trim() || c.amount)
export const filledExcursion = (x) => Boolean(x.name.trim() || x.listPrice)

/**
 * Step 88: before, an itinerary kept its own location, hotel, transport, prices and activities.
 * Now the trip holds them, so move them over once (the itinerary's are newer, so they win).
 */
function fromOldItinerary(raw) {
  const it = raw.itinerary && typeof raw.itinerary === 'object' ? raw.itinerary : {}
  const costs = (Array.isArray(raw.costs) ? raw.costs : []).map(cleanCost).filter(Boolean)
  const excursions = (Array.isArray(raw.excursions) ? raw.excursions : []).map(cleanExcursion).filter(Boolean)
  for (const p of Array.isArray(it.prices) ? it.prices : []) {
    const name = text(p?.name)
    if (!name) continue
    const match = costs.find((c) => same(c.category, name))
    if (match && p.booked === true) Object.assign(match, { kind: 'booking', booked: true })
    else if (!match) costs.push(cleanCost({ id: p.id, category: name, amount: p.amount, booked: p.booked }))
  }
  for (const a of Array.isArray(it.activities) ? it.activities : []) {
    const name = text(a?.text)
    if (name && !excursions.some((x) => same(x.name, name))) excursions.push(cleanExcursion({ id: a.id, name, time: a.time, booked: a.booked }))
  }
  return {
    destination: text(it.location) || raw_(raw.destination),
    stay: text(it.hotel) || raw_(raw.stay),
    transport: text(it.modes) || raw_(raw.transport),
    costs,
    excursions,
  }
}

function tripFields(raw) {
  const start = isValidDateKey(raw.startDate) ? raw.startDate : null
  const end = isValidDateKey(raw.endDate) && (!start || raw.endDate >= start) ? raw.endDate : null
  const moved = fromOldItinerary(raw)
  return {
    name: text(raw.name),
    destination: moved.destination,
    startDate: start,
    endDate: end,
    status: TRIP_STATUS_IDS.includes(raw.status) ? raw.status : 'idea',
    companions: raw_(raw.companions),
    transport: moved.transport,
    stay: moved.stay,
    budget: normalizeAmount(raw.budget),
    costs: moved.costs,
    excursions: moved.excursions,
    finalCost: normalizeAmount(raw.finalCost),
    nextStep: raw_(raw.nextStep),
    notes: raw_(raw.notes, MAX_NOTES),
    itinerary: normalizeItinerary(raw.itinerary), // Step 86
    spending: normalizeTripSpending(raw.spending), // Step 129: linked transactions
    voyage: normalizeVoyage(raw.voyage), // Step 261: the trip day by day
  }
}

export function createTrip(raw, now = new Date()) {
  const stamp = now.toISOString()
  const id = typeof raw.id === 'string' && /^[\w-]{4,80}$/.test(raw.id) ? raw.id : makeId() // Step 88: so a new trip's plan can open
  return { id, ...tripFields(raw), createdAt: stamp, updatedAt: stamp }
}

export function updateTrip(trip, changes, now = new Date()) {
  return { ...trip, ...tripFields({ ...trip, ...changes }), updatedAt: now.toISOString() }
}

export function normalizeTrip(raw) {
  if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string' || !raw.id) return null
  const f = tripFields(raw)
  if (!f.name) return null
  const stamp = typeof raw.createdAt === 'string' ? raw.createdAt : new Date().toISOString()
  return { id: raw.id, ...f, createdAt: stamp, updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : stamp }
}

/** What an excursion costs you after its discount. */
export const excursionCost = (x) => cents(x.listPrice - x.discount)

/**
 * A trip's money, like the Trip Costs sheet:
 * { costsTotal, excursions: { list, discount, cost }, estimated, left, final, leftAtFinal }
 * estimated = cost lines + excursions; left = budget − estimated (null with no budget);
 * leftAtFinal = budget − final cost (once the final cost is known).
 */
export function tripMoney(trip, spent = 0) {
  const costsTotal = cents(trip.costs.reduce((n, c) => n + c.amount, 0)) // blank rows add 0
  const list = cents(trip.excursions.reduce((n, x) => n + x.listPrice, 0))
  const discount = cents(trip.excursions.reduce((n, x) => n + x.discount, 0))
  const excursions = { list, discount, cost: cents(list - discount) }
  const estimated = cents(costsTotal + excursions.cost)
  const left = trip.budget === null ? null : cents(trip.budget - estimated)
  // Step 129: a finished trip with no final cost typed in uses what its linked transactions add up to.
  const final = trip.finalCost ?? (trip.status === 'completed' && spent > 0 ? spent : null)
  return { costsTotal, excursions, estimated, left, final, leftAtFinal: final === null || trip.budget === null ? null : cents(trip.budget - final) }
}

/** Nights/days: a trip from Jan 23 to Jan 30 is 8 days. */
export const tripDays = (trip) => (trip.startDate && trip.endDate ? daysBetween(trip.startDate, trip.endDate) + 1 : null)

/**
 * Where a trip stands today: { key, label }.
 * key: 'cancelled' | 'done' | 'now' (on the trip) | 'soon' (within 60 days) | 'later' | 'no-date' | 'past'
 */
export function tripCountdown(trip, today) {
  if (trip.status === 'cancelled') return { key: 'cancelled', label: 'Cancelled' }
  if (trip.status === 'completed') return { key: 'done', label: 'Completed' }
  if (!trip.startDate) return { key: 'no-date', label: 'No dates yet' }
  const until = daysBetween(today, trip.startDate)
  const end = trip.endDate ?? trip.startDate
  if (until <= 0 && today <= end) return { key: 'now', label: 'On the trip' }
  if (until < 0) return { key: 'past', label: 'Dates have passed' }
  if (until === 0) return { key: 'now', label: 'Today' }
  return { key: until <= 60 ? 'soon' : 'later', label: until === 1 ? 'Tomorrow' : `In ${until} days` }
}

const isUpcoming = (t) => t.status !== 'completed' && t.status !== 'cancelled'

/** The Trips tab: { upcoming (soonest first, undated last), past (completed and cancelled, latest first) }. */
export function groupTrips(trips) {
  const byStart = (a, b) => {
    if (a.startDate && b.startDate) return a.startDate < b.startDate ? -1 : a.startDate > b.startDate ? 1 : a.name.localeCompare(b.name)
    if (a.startDate) return -1
    if (b.startDate) return 1
    return a.name.localeCompare(b.name)
  }
  return {
    upcoming: trips.filter(isUpcoming).sort(byStart),
    past: trips.filter((t) => !isUpcoming(t)).sort((a, b) => -byStart(a, b)),
  }
}

/** The next trip that hasn't ended (for the Dashboard), or null. */
export function nextTrip(trips, today) {
  return groupTrips(trips).upcoming.find((t) => t.startDate && (t.endDate ?? t.startDate) >= today) ?? null
}

// ---------- Bucket list ----------

function bucketFields(raw) {
  const status = BUCKET_STATUSES.some((s) => s.id === raw.status) ? raw.status : 'not-started'
  return {
    title: text(raw.title),
    category: text(raw.category, 60),
    priority: BUCKET_PRIORITIES.some((p) => p.id === raw.priority) ? raw.priority : 'medium',
    status,
    location: text(raw.location),
    doneOn: status === 'done' && isValidDateKey(raw.doneOn) ? raw.doneOn : null,
    notes: text(raw.notes, MAX_NOTES),
  }
}

export function createBucketItem(raw, now = new Date()) {
  return { id: makeId(), ...bucketFields(raw), createdAt: now.toISOString() }
}

export const updateBucketItem = (item, changes) => ({ ...item, ...bucketFields({ ...item, ...changes }) })

/** Tick or untick Done (ticking records today unless a date is already set). */
export function toggleBucketDone(item, today) {
  if (item.status === 'done') return { ...item, status: 'not-started', doneOn: null }
  return { ...item, status: 'done', doneOn: item.doneOn ?? today }
}

export function normalizeBucketItem(raw) {
  if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string' || !raw.id) return null
  const f = bucketFields(raw)
  if (!f.title) return null
  return { id: raw.id, ...f, createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : new Date().toISOString() }
}

/**
 * Step 68: the bucket list has its own page under Life. Goals whose category mentions travel
 * (like "Travel & Unique Journeys") are travel goals: they stay on the bucket list and also
 * show on the Travel page. Open ones first, then by priority (same order as the list).
 */
export const isTravelGoal = (item) => /travel/i.test(item.category ?? '')
export const travelGoals = (items) =>
  items
    .filter(isTravelGoal)
    .sort((a, b) => (a.status === 'done') - (b.status === 'done') || PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority])

/** { total, done, inProgress, notStarted, percent } */
export function bucketSummary(items) {
  const done = items.filter((i) => i.status === 'done').length
  const inProgress = items.filter((i) => i.status === 'in-progress').length
  return { total: items.length, done, inProgress, notStarted: items.length - done - inProgress, percent: items.length ? Math.round((done / items.length) * 100) : 0 }
}

const PRIORITY_ORDER = { high: 0, medium: 1, low: 2 }
/** Grouped by category (in the order they first appear); open goals first, then by priority. */
export function groupBucket(items) {
  const groups = []
  for (const item of items) {
    const name = item.category || 'Other'
    let g = groups.find((x) => x.name === name)
    if (!g) groups.push((g = { name, items: [] }))
    g.items.push(item)
  }
  const rank = (i) => (i.status === 'done' ? 1 : 0)
  for (const g of groups) g.items.sort((a, b) => rank(a) - rank(b) || PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority])
  return groups
}

// ---------- Places ----------

function cleanCountry(raw) {
  const r = raw && typeof raw === 'object' ? raw : {}
  const name = text(r.name, 80)
  if (!name) return null
  return { name, continent: CONTINENTS.includes(r.continent) ? r.continent : 'North America', territory: r.territory === true }
}

export function normalizePlaces(raw) {
  const r = raw && typeof raw === 'object' ? raw : {}
  const states = US_STATES.filter((s) => Array.isArray(r.states) && r.states.some((x) => typeof x === 'string' && same(x, s)))
  const countries = []
  for (const c of (Array.isArray(r.countries) ? r.countries : []).map(cleanCountry).filter(Boolean)) {
    if (!countries.some((x) => same(x.name, c.name))) countries.push(c)
  }
  countries.sort((a, b) => a.name.localeCompare(b.name))
  return { states, countries }
}

export const toggleState = (places, state) =>
  normalizePlaces({ ...places, states: places.states.includes(state) ? places.states.filter((s) => s !== state) : [...places.states, state] })

export const addCountry = (places, country) => normalizePlaces({ ...places, countries: [...places.countries, country] })
export const removeCountry = (places, name) => ({ ...places, countries: places.countries.filter((c) => c.name !== name) })

/** { states, countries (sovereign only), territories, continents: [names] } */
export function placesSummary(places) {
  return {
    states: places.states.length,
    countries: places.countries.filter((c) => !c.territory).length,
    territories: places.countries.filter((c) => c.territory).length,
    continents: CONTINENTS.filter((k) => places.countries.some((c) => c.continent === k)),
  }
}

// ---------- Everything ----------

export function emptyTravel() {
  return { trips: [], bucket: [], places: { states: [], countries: [] }, stops: [], experiences: [], atlas: normalizeAtlas(null) }
}

export function normalizeTravel(raw) {
  const r = raw && typeof raw === 'object' ? raw : {}
  const list = (rawList, normalize) => {
    const seen = new Set()
    const out = []
    for (const x of Array.isArray(rawList) ? rawList : []) {
      const clean = normalize(x)
      if (clean && !seen.has(clean.id)) {
        seen.add(clean.id)
        out.push(clean)
      }
    }
    return out
  }
  return {
    trips: list(r.trips, normalizeTrip),
    bucket: list(r.bucket, normalizeBucketItem),
    places: normalizePlaces(r.places),
    stops: normalizeStops(r.stops), // Step 131: the Travel Log's Travel History
    experiences: normalizeExperiences(r.experiences), // Step 131: and its Experiences
    atlas: normalizeAtlas(r.atlas), // Step 289: what you set on the Map
  }
}

// ---------- Import (a one-time file from your travel spreadsheets) ----------
//
// { "app": "premium-planner", "kind": "travel",
//   "trips": [{ "name": "Jan 2027 Cruise", "startDate": "2027-01-23", "budget": 3000, "costs": [...], "excursions": [...] }],
//   "bucket": [{ "title": "Ride a Zip Line", "category": "…", "priority": "medium", "status": "not-started" }],
//   "places": { "states": ["Texas"], "countries": [{ "name": "Mexico", "continent": "North America" }] } }

/** Read a travel import file. Returns { trips, bucket, places } or { error }. */
export function parseTravelFile(raw) {
  let file
  try {
    file = JSON.parse(raw)
  } catch {
    return { error: 'This file could not be read. Choose a travel import (.json) file.' }
  }
  if (!file || file.app !== 'premium-planner' || file.kind !== 'travel') return { error: 'This is not a Premium Planner travel import file.' }
  // Step 88: `given` remembers which details the file has, so updating a trip leaves the rest of its plan alone.
  const trips = (Array.isArray(file.trips) ? file.trips : []).filter((t) => t && text(t.name)).map((t) => ({ ...tripFields(t), given: Object.keys(tripFields({})).filter((k) => k in t) }))
  const bucket = (Array.isArray(file.bucket) ? file.bucket : []).filter((b) => b && text(b.title)).map(bucketFields)
  const places = normalizePlaces(file.places)
  // Step 131: stops and experiences from the Travel Log (cleaned, but ids are given when added).
  const stops = (Array.isArray(file.stops) ? file.stops : []).map((x) => normalizeStop({ ...x, id: 'file' })).filter(Boolean)
  const experiences = (Array.isArray(file.experiences) ? file.experiences : []).map((x) => normalizeExperience({ ...x, id: 'file' })).filter(Boolean)
  if (trips.length + bucket.length + places.states.length + places.countries.length + stops.length + experiences.length === 0) return { error: 'This file has nothing to import.' }
  return { trips, bucket, places, stops, experiences }
}

/**
 * What an import would do: { trips: { add, update: [{ entry, trip }] }, bucket: { add, skip }, states: [new], countries: [new] }.
 * A trip with the same name is updated; a bucket list goal with the same title is skipped; places are added.
 */
export function planTravelImport(travel, file) {
  const update = []
  const add = []
  for (const entry of file.trips) {
    const trip = travel.trips.find((t) => same(t.name, entry.name))
    if (trip) update.push({ entry, trip })
    else if (!add.some((a) => same(a.name, entry.name))) add.push(entry)
  }
  const bucketAdd = []
  const skip = []
  for (const entry of file.bucket) {
    if (travel.bucket.some((b) => same(b.title, entry.title)) || bucketAdd.some((b) => same(b.title, entry.title))) skip.push(entry.title)
    else bucketAdd.push(entry)
  }
  return {
    trips: { add, update },
    bucket: { add: bucketAdd, skip },
    states: file.places.states.filter((s) => !travel.places.states.includes(s)),
    countries: file.places.countries.filter((c) => !travel.places.countries.some((x) => same(x.name, c.name))),
    log: planLogImport(travel, file),
  }
}

/** Apply a planned import. An updated trip keeps its own name and id. */
export function applyTravelImport(travel, plan, now = new Date()) {
  const changes = new Map(plan.trips.update.map(({ entry, trip }) => [trip.id, entry]))
  // Step 88: only the details the file has are updated; the rest of the trip plan (and its
  // itinerary, which a file never has) is kept.
  const picked = (entry) => Object.fromEntries((entry.given ?? Object.keys(entry)).filter((k) => k !== 'name' && k !== 'itinerary').map((k) => [k, entry[k]]))
  const trips = travel.trips.map((t) => (changes.has(t.id) ? updateTrip(t, picked(changes.get(t.id)), now) : t))
  return {
    ...(plan.log ? applyLogImport(travel, plan.log) : travel),
    trips: [...trips, ...plan.trips.add.map((e) => createTrip(e, now))],
    bucket: [...travel.bucket, ...plan.bucket.add.map((e) => createBucketItem(e, now))],
    places: normalizePlaces({ states: [...travel.places.states, ...plan.states], countries: [...travel.places.countries, ...plan.countries] }),
  }
}

/** True when an import would change nothing. */
export const isEmptyTravelPlan = (plan) =>
  plan.trips.add.length + plan.trips.update.length + plan.bucket.add.length + plan.states.length + plan.countries.length + (plan.log?.stops.length ?? 0) + (plan.log?.experiences.length ?? 0) === 0

// ---------- The Travel page as a passport (Step 69) ----------

/** Short marks for the passport's continent circles. */
export const CONTINENT_CODES = { 'North America': 'NA', 'South America': 'SA', Europe: 'EU', Asia: 'AS', Africa: 'AF', Oceania: 'OC', Antarctica: 'AN' }

/**
 * A trip's planned costs as pieces of one bar: [{ label, amount, kind }], then what's left of the budget.
 * kind: 'cost' | 'excursions' | 'left' | 'over'. Returns { pieces, total, budget, left }.
 * Once the final cost is in, the bar is just that final cost against the budget.
 */
export function tripCostBar(trip, spent = 0) {
  const m = tripMoney(trip, spent)
  const pieces = []
  if (m.final !== null) {
    pieces.push({ label: 'Final cost', amount: m.final, kind: 'cost' })
  } else {
    for (const c of trip.costs) if (c.amount > 0) pieces.push({ label: c.category.trim() || 'Other', amount: c.amount, kind: 'cost' })
    if (m.excursions.cost > 0) pieces.push({ label: 'Activities', amount: m.excursions.cost, kind: 'excursions' })
  }
  const total = m.final ?? m.estimated
  const left = m.final !== null ? m.leftAtFinal : m.left
  if (left !== null && left > 0) pieces.push({ label: 'Left', amount: left, kind: 'left' })
  return { pieces, total, budget: trip.budget, left }
}

/** Trips finished this year (by their end date, else start date): { completed, spent }. */
export function travelYear(trips, today) {
  const year = today.slice(0, 4)
  const done = trips.filter((t) => t.status === 'completed' && (t.endDate ?? t.startDate ?? '').slice(0, 4) === year)
  const spent = cents(done.reduce((n, t) => { const m = tripMoney(t); return n + (m.final ?? m.estimated) }, 0))
  return { completed: done.length, spent }
}

// ---------- The Bucket List page as category rooms (Step 70) ----------

/**
 * The navy summary's line: { latest (the goal finished most recently, by its done date), next (the first open
 * high-priority goal: in progress first), highOpen (open high-priority goals) }.
 */
export function bucketHeadline(items) {
  const latest = items
    .filter((i) => i.status === 'done' && i.doneOn)
    .sort((a, b) => (a.doneOn < b.doneOn ? 1 : a.doneOn > b.doneOn ? -1 : 0))[0] ?? null
  const high = items.filter((i) => i.status !== 'done' && i.priority === 'high')
  const next = high.find((i) => i.status === 'in-progress') ?? high[0] ?? null
  return { latest, next, highOpen: high.length }
}

// ---------- The Places tab: "what's left" (Step 71) ----------

/** The U.S. Census Bureau's four regions (50 states; D.C. isn't on the list). */
export const US_REGIONS = [
  { name: 'Northeast', states: ['Connecticut', 'Maine', 'Massachusetts', 'New Hampshire', 'New Jersey', 'New York', 'Pennsylvania', 'Rhode Island', 'Vermont'] },
  { name: 'Midwest', states: ['Illinois', 'Indiana', 'Iowa', 'Kansas', 'Michigan', 'Minnesota', 'Missouri', 'Nebraska', 'North Dakota', 'Ohio', 'South Dakota', 'Wisconsin'] },
  { name: 'South', states: ['Alabama', 'Arkansas', 'Delaware', 'Florida', 'Georgia', 'Kentucky', 'Louisiana', 'Maryland', 'Mississippi', 'North Carolina', 'Oklahoma', 'South Carolina', 'Tennessee', 'Texas', 'Virginia', 'West Virginia'] },
  { name: 'West', states: ['Alaska', 'Arizona', 'California', 'Colorado', 'Hawaii', 'Idaho', 'Montana', 'Nevada', 'New Mexico', 'Oregon', 'Utah', 'Washington', 'Wyoming'] },
]

/** Each region: { name, been: [state], left: [state], total, percent } (states A–Z). */
export function regionProgress(visited) {
  return US_REGIONS.map((r) => {
    const been = r.states.filter((s) => visited.includes(s))
    return { name: r.name, been, left: r.states.filter((s) => !visited.includes(s)), total: r.states.length, percent: Math.round((been.length / r.states.length) * 100) }
  })
}

/** Each of the 7 continents: { name, code, countries, territories } (sovereign countries and territories counted apart). */
export function continentCounts(countries) {
  return CONTINENTS.map((name) => ({
    name,
    code: CONTINENT_CODES[name],
    countries: countries.filter((c) => c.continent === name && !c.territory).length,
    territories: countries.filter((c) => c.continent === name && c.territory).length,
  }))
}

// ---------- Phone Life pages (Step 99) ----------

/** BK1: one row per category: { name, total, done, percent, next } (next = an in-progress goal, else the first open one). */
export function bucketCategoryRows(items) {
  return groupBucket(items).map((g) => {
    const done = g.items.filter((i) => i.status === 'done').length
    return {
      name: g.name,
      total: g.items.length,
      done,
      percent: g.items.length ? Math.round((done / g.items.length) * 100) : 0,
      next: (g.items.find((i) => i.status === 'in-progress') ?? g.items.find((i) => i.status !== 'done'))?.title ?? null,
    }
  })
}

/** BK1 "Up next": open goals that are in progress or high priority (in progress first), up to `limit`. */
export function bucketUpNext(items, limit = 4) {
  const rank = (i) => (i.status === 'in-progress' ? 0 : 1)
  return items
    .filter((i) => i.status !== 'done' && (i.status === 'in-progress' || i.priority === 'high'))
    .sort((a, b) => rank(a) - rank(b) || PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority])
    .slice(0, limit)
}

/** TR1: the trips under the next-trip card: other upcoming trips, then the latest `pastLimit` past ones. */
export function otherTrips(trips, next, pastLimit = 3) {
  const { upcoming, past } = groupTrips(trips)
  return [...upcoming.filter((t) => t.id !== next?.id), ...past.slice(0, pastLimit)]
}

// ---------- Step 108 (PL2): each place's own page on the phone ----------

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/**
 * The trips and bucket list goals that mention a place. A state or country matches by its name in
 * the trip's destination or name, or the goal's location or title; a continent matches its own name
 * and the names of the countries you've marked in it.
 */
export function placeLinks(kind, name, { trips = [], bucket = [], countries = [] } = {}) {
  const names = [name, ...(kind === 'continent' ? countries.filter((c) => c.continent === name).map((c) => c.name) : [])]
  const res = names.filter(Boolean).map((n) => new RegExp(`(^|[^a-z])${escapeRe(n.toLowerCase())}([^a-z]|$)`))
  const has = (...texts) => texts.some((t) => typeof t === 'string' && res.some((re) => re.test(t.toLowerCase())))
  return {
    trips: trips.filter((t) => has(t.destination, t.name)),
    goals: bucket.filter((b) => has(b.location, b.title)),
  }
}

/** Which U.S. region a state is in ("South"), or null. */
export const regionOf = (state) => US_REGIONS.find((r) => r.states.includes(state))?.name ?? null
