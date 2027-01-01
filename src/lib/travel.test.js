import { describe, expect, it } from 'vitest'
import {
  placeLinks,
  regionOf,
  bucketCategoryRows,
  bucketUpNext,
  otherTrips,
  isTravelGoal,
  travelGoals,
  applyTravelImport,
  filledCost,
  normalizeTrip,
  bucketSummary,
  createBucketItem,
  createTrip,
  emptyTravel,
  groupBucket,
  groupTrips,
  isEmptyTravelPlan,
  nextTrip,
  normalizeTravel,
  parseTravelFile,
  placesSummary,
  planTravelImport,
  toggleBucketDone,
  toggleState,
  addCountry,
  tripCountdown,
  tripDays,
  tripMoney,
  updateTrip,
  CONTINENT_CODES,
  US_REGIONS,
  US_STATES,
  continentCounts,
  regionProgress,
  bucketHeadline,
  CONTINENTS,
  tripCostBar,
  travelYear,
  costKind,
} from './travel'
import { normalizeData } from './storage'

const at = new Date(2026, 11, 6, 9)
const today = '2026-12-06'

const testTrip = (o = {}) =>
  createTrip(
    {
      name: 'Test Island Cruise',
      startDate: '2027-01-23',
      endDate: '2027-01-30',
      status: 'researching',
      budget: 2500,
      costs: [
        { category: 'Cruise', amount: 1000 },
        { category: 'Parking', amount: 150.5, notes: 'Lot B' },
        { category: '', amount: 0 }, // a blank row (kept while typing in the trip plan; adds nothing)
      ],
      excursions: [
        { port: 'Port A', name: 'Ruins tour', listPrice: 80, discount: 20, duration: '3.5 hrs' },
        { port: 'Port B', name: 'Beach day', listPrice: 60, discount: 20 },
      ],
      ...o,
    },
    at,
  )

describe('trips', () => {
  it('adds up costs and excursions like the Trip Costs sheet', () => {
    const t = testTrip()
    expect(t.costs.filter(filledCost)).toHaveLength(2) // Step 88: a blank row is kept, and adds nothing
    expect(tripMoney(t)).toEqual({
      costsTotal: 1150.5,
      excursions: { list: 140, discount: 40, cost: 100 },
      estimated: 1250.5,
      left: 1249.5,
      final: null,
      leftAtFinal: null,
    })
    expect(tripDays(t)).toBe(8)
    const over = updateTrip(t, { status: 'completed', finalCost: 2700 }, at)
    expect(tripMoney(over)).toMatchObject({ final: 2700, leftAtFinal: -200 })
    expect(tripMoney(createTrip({ name: 'No budget' }, at)).left).toBeNull()
  })

  it('keeps a discount from being more than the price, and an end date from being before the start', () => {
    const t = createTrip({ name: 'x', startDate: '2027-01-10', endDate: '2027-01-05', excursions: [{ name: 'Tour', listPrice: 20, discount: 50 }] }, at)
    expect(t.endDate).toBeNull()
    expect(t.excursions[0].discount).toBe(20)
  })

  it('counts down, and knows when you are on the trip', () => {
    const t = testTrip()
    expect(tripCountdown(t, today)).toEqual({ key: 'soon', label: 'In 48 days' })
    expect(tripCountdown(t, '2026-10-01').key).toBe('later')
    expect(tripCountdown(t, '2027-01-25')).toEqual({ key: 'now', label: 'On the trip' })
    expect(tripCountdown(t, '2027-02-01').key).toBe('past')
    expect(tripCountdown({ ...t, status: 'completed' }, today).label).toBe('Completed')
    expect(tripCountdown({ ...t, startDate: null }, today).label).toBe('No dates yet')
  })

  it('groups upcoming and past trips and finds the next one', () => {
    const soon = testTrip()
    const later = testTrip({ name: 'Later trip', startDate: '2027-06-01', endDate: '2027-06-05' })
    const idea = testTrip({ name: 'Someday', startDate: null, endDate: null, status: 'idea' })
    const done = testTrip({ name: 'Old trip', startDate: '2026-08-27', endDate: '2026-08-31', status: 'completed' })
    const g = groupTrips([idea, later, done, soon])
    expect(g.upcoming.map((t) => t.name)).toEqual(['Test Island Cruise', 'Later trip', 'Someday'])
    expect(g.past.map((t) => t.name)).toEqual(['Old trip'])
    expect(nextTrip([idea, later, done, soon], today).name).toBe('Test Island Cruise')
    expect(nextTrip([idea, done], today)).toBeNull()
  })
})

describe('bucket list', () => {
  const items = [
    createBucketItem({ title: 'Ride a zip line', category: 'Adventure', priority: 'medium' }, at),
    createBucketItem({ title: 'Explore a cave', category: 'Adventure', status: 'done', doneOn: 'bad' }, at),
    createBucketItem({ title: 'Go skydiving', category: 'Adventure', priority: 'high' }, at),
    createBucketItem({ title: 'Visit all continents', category: 'Travel', status: 'in-progress' }, at),
  ]

  it('summarises and groups by category, open and high priority first', () => {
    expect(bucketSummary(items)).toEqual({ total: 4, done: 1, inProgress: 1, notStarted: 2, percent: 25 })
    const groups = groupBucket(items)
    expect(groups.map((g) => g.name)).toEqual(['Adventure', 'Travel'])
    expect(groups[0].items.map((i) => i.title)).toEqual(['Go skydiving', 'Ride a zip line', 'Explore a cave'])
    expect(items[1].doneOn).toBeNull()
  })

  it('ticking Done records today; unticking clears it', () => {
    const done = toggleBucketDone(items[0], today)
    expect([done.status, done.doneOn]).toEqual(['done', today])
    expect(toggleBucketDone(done, today)).toMatchObject({ status: 'not-started', doneOn: null })
  })
})

describe('places', () => {
  it('counts states, countries (not territories) and continents', () => {
    let places = toggleState(emptyTravel().places, 'Texas')
    places = toggleState(places, 'Florida')
    places = toggleState(places, 'Texas')
    places = addCountry(places, { name: 'Mexico', continent: 'North America' })
    places = addCountry(places, { name: 'Cayman Islands', continent: 'North America', territory: true })
    places = addCountry(places, { name: 'mexico', continent: 'Europe' }) // already there
    places = addCountry(places, { name: 'France', continent: 'Europe' })
    expect(places.states).toEqual(['Florida'])
    expect(placesSummary(places)).toEqual({ states: 1, countries: 2, territories: 1, continents: ['North America', 'Europe'] })
  })
})

describe('saving and importing', () => {
  it('older data starts empty; travel survives saving and loading', () => {
    expect(normalizeData({ version: 9, tasks: [] }).travel).toEqual(emptyTravel())
    const travel = { trips: [testTrip()], bucket: [], places: { states: ['Texas', 'Atlantis'], countries: [] } }
    const loaded = normalizeData({ version: 10, tasks: [], travel })
    expect(loaded.travel.trips[0]).toEqual(travel.trips[0])
    expect(loaded.travel.places.states).toEqual(['Texas'])
    expect(normalizeTravel({ trips: [{ id: 'x' }] }).trips).toEqual([]) // no name
  })

  it('reads a file, previews it, and importing twice adds nothing', () => {
    expect(parseTravelFile('nope').error).toMatch(/could not be read/)
    expect(parseTravelFile(JSON.stringify({ app: 'premium-planner', kind: 'dates' })).error).toMatch(/not a Premium Planner travel/)
    expect(parseTravelFile(JSON.stringify({ app: 'premium-planner', kind: 'travel' })).error).toMatch(/nothing to import/)
    const file = parseTravelFile(
      JSON.stringify({
        app: 'premium-planner',
        kind: 'travel',
        trips: [{ name: 'test island cruise', budget: 3500 }, { name: 'New trip', status: 'completed', finalCost: 900 }],
        bucket: [{ title: 'Ride a zip line' }, { title: 'Fly first class', status: 'done', doneOn: '2025-05-01' }],
        places: { states: ['Texas'], countries: [{ name: 'Mexico', continent: 'North America' }] },
      }),
    )
    const before = { ...emptyTravel(), trips: [testTrip()], bucket: [createBucketItem({ title: 'Ride a Zip Line' }, at)] }
    const plan = planTravelImport(before, file)
    expect(plan.trips.update.map((u) => u.trip.name)).toEqual(['Test Island Cruise'])
    expect(plan.trips.add.map((t) => t.name)).toEqual(['New trip'])
    expect(plan.bucket.skip).toEqual(['Ride a zip line'])
    const after = applyTravelImport(before, plan, at)
    expect(after.trips.map((t) => [t.name, t.budget])).toEqual([['Test Island Cruise', 3500], ['New trip', null]])
    expect(after.trips[0].costs.filter(filledCost)).toHaveLength(2) // Step 88: only what the file has (the budget) is updated; the plan's costs stay
    expect(after.bucket.map((b) => [b.title, b.status, b.doneOn])).toEqual([['Ride a Zip Line', 'not-started', null], ['Fly first class', 'done', '2025-05-01']])
    expect(after.places).toEqual({ states: ['Texas'], countries: [{ name: 'Mexico', continent: 'North America', territory: false }] })
    const again = planTravelImport(after, file)
    expect(again.trips.update).toHaveLength(2) // trips with the same name are refreshed from the file
    expect(isEmptyTravelPlan({ ...again, trips: { add: [], update: [] } })).toBe(true)
  })

  it('importing a file keeps the itinerary of a trip it updates (Step 87 fix)', () => {
    const file = parseTravelFile(JSON.stringify({ app: 'premium-planner', kind: 'travel', trips: [{ name: 'Test Island Cruise', budget: 3500 }] }))
    const trip = { ...testTrip(), itinerary: { airline: 'Test Air', drive: { fileId: 'doc-12345' } } }
    const before = { ...emptyTravel(), trips: [normalizeTrip(trip)] }
    const after = applyTravelImport(before, planTravelImport(before, file), at)
    expect(after.trips[0].budget).toBe(3500)
    expect(after.trips[0].itinerary.airline).toBe('Test Air')
    expect(after.trips[0].itinerary.drive.fileId).toBe('doc-12345')
  })
})

describe('travel goals (Step 68)', () => {
  it('are bucket list goals whose category mentions travel, open ones first, then by priority', () => {
    const g = (id, category, extra = {}) => ({ id, title: id, category, priority: 'medium', status: 'not-started', ...extra })
    const items = [
      g('done', 'Travel & Unique Journeys', { status: 'done', priority: 'high' }),
      g('low', 'travel', { priority: 'low' }),
      g('high', 'Travel & Unique Journeys', { priority: 'high' }),
      g('marathon', 'Health & Personal Growth', { priority: 'high' }),
      g('none', ''),
    ]
    expect(items.filter(isTravelGoal).map((i) => i.id)).toEqual(['done', 'low', 'high'])
    expect(travelGoals(items).map((i) => i.id)).toEqual(['high', 'low', 'done'])
  })
})

describe('the Travel page as a passport (Step 69)', () => {
  const base = { costs: [], excursions: [], budget: null, finalCost: null, status: 'booked' }
  it('splits planned costs into pieces of one bar, with what is left', () => {
    const trip = { ...base, budget: 1000, costs: [{ category: 'Hotel', amount: 450.5 }, { category: 'Gas', amount: 80 }, { category: 'Free', amount: 0 }], excursions: [{ listPrice: 120, discount: 20 }] }
    const bar = tripCostBar(trip)
    expect(bar.pieces).toEqual([
      { label: 'Hotel', amount: 450.5, kind: 'cost' },
      { label: 'Gas', amount: 80, kind: 'cost' },
      { label: 'Activities', amount: 100, kind: 'excursions' },
      { label: 'Left', amount: 369.5, kind: 'left' },
    ])
    expect([bar.total, bar.budget, bar.left]).toEqual([630.5, 1000, 369.5])
  })
  it('shows the final cost once it is in, and no "left" piece when over budget or with no budget', () => {
    const over = tripCostBar({ ...base, budget: 1000, finalCost: 1050, costs: [{ category: 'Hotel', amount: 400 }] })
    expect(over.pieces).toEqual([{ label: 'Final cost', amount: 1050, kind: 'cost' }])
    expect(over.left).toBe(-50)
    expect(tripCostBar({ ...base, costs: [{ category: 'Gas', amount: 50 }] })).toEqual({ pieces: [{ label: 'Gas', amount: 50, kind: 'cost' }], total: 50, budget: null, left: null })
  })
  it('counts trips finished this year and what they cost', () => {
    const trips = [
      { ...base, status: 'completed', startDate: '2026-09-01', endDate: '2026-09-05', finalCost: 2225.7 },
      { ...base, status: 'completed', startDate: '2026-06-12', endDate: null, costs: [{ category: 'Hotel', amount: 1100 }] },
      { ...base, status: 'completed', startDate: '2025-12-30', endDate: '2026-01-02', finalCost: 500 },
      { ...base, status: 'completed', startDate: '2025-05-01', endDate: '2025-05-03', finalCost: 900 },
      { ...base, status: 'booked', startDate: '2026-12-18', endDate: '2026-12-22', finalCost: null },
    ]
    expect(travelYear(trips, '2026-12-10')).toEqual({ completed: 3, spent: 3825.7 })
  })
  it('has a short mark for every continent', () => {
    expect(Object.keys(CONTINENT_CODES).sort()).toEqual([...CONTINENTS].sort())
  })
})

describe('the Bucket List summary line (Step 70)', () => {
  const g = (title, status, priority, doneOn = null) => ({ title, status, priority, doneOn })
  it('names the latest finished goal and the next high-priority one', () => {
    const items = [
      g('Skydive', 'not-started', 'high'),
      g('Zip line', 'done', 'medium', '2026-03-02'),
      g('Swim', 'done', 'medium', '2026-10-05'),
      g('No date', 'done', 'high'),
      g('Northern lights', 'in-progress', 'high'),
      g('Balloon', 'not-started', 'low'),
    ]
    const h = bucketHeadline(items)
    expect([h.latest.title, h.next.title, h.highOpen]).toEqual(['Swim', 'Northern lights', 2])
  })
  it('has nothing to name on an empty list', () => {
    expect(bucketHeadline([])).toEqual({ latest: null, next: null, highOpen: 0 })
  })
})

describe('the Places tab (Step 71)', () => {
  it('splits the 50 states into the four Census regions, once each', () => {
    const all = US_REGIONS.flatMap((r) => r.states)
    expect(all.length).toBe(50)
    expect([...all].sort()).toEqual([...US_STATES].sort())
  })
  it('shows what has been visited and what is left in each region', () => {
    const r = regionProgress(['Texas', 'Ohio', 'Florida', 'Utah'])
    expect(r.map((x) => [x.name, x.been.length, x.left.length, x.percent])).toEqual([
      ['Northeast', 0, 9, 0],
      ['Midwest', 1, 11, 8],
      ['South', 2, 14, 13],
      ['West', 1, 12, 8],
    ])
    expect(r[2].been).toEqual(['Florida', 'Texas'])
  })
  it('counts countries and territories per continent', () => {
    const c = continentCounts([
      { name: 'Mexico', continent: 'North America', territory: false },
      { name: 'Cayman Islands', continent: 'North America', territory: true },
      { name: 'Italy', continent: 'Europe', territory: false },
    ])
    expect(c.length).toBe(7)
    expect(c[0]).toEqual({ name: 'North America', code: 'NA', countries: 1, territories: 1 })
    expect(c.find((x) => x.name === 'Asia')).toEqual({ name: 'Asia', code: 'AS', countries: 0, territories: 0 })
  })
})

describe('phone Life pages (Step 99)', () => {
  const goal = (id, category, status, priority = 'medium') => ({ id, title: `Goal ${id}`, category, status, priority })
  const items = [
    goal('a', 'Adventure', 'done'),
    goal('b', 'Adventure', 'not-started', 'high'),
    goal('c', 'Travel', 'in-progress', 'low'),
    goal('d', 'Travel', 'not-started'),
    goal('e', '', 'not-started', 'high'),
  ]
  it('makes one row per category with its percent and next open goal', () => {
    expect(bucketCategoryRows(items)).toEqual([
      { name: 'Adventure', total: 2, done: 1, percent: 50, next: 'Goal b' },
      { name: 'Travel', total: 2, done: 0, percent: 0, next: 'Goal c' },
      { name: 'Other', total: 1, done: 0, percent: 0, next: 'Goal e' },
    ])
  })
  it('lists in-progress goals, then high priority ones, as up next', () => {
    expect(bucketUpNext(items).map((i) => i.id)).toEqual(['c', 'b', 'e'])
    expect(bucketUpNext(items, 1).map((i) => i.id)).toEqual(['c'])
  })
  it('lists the other trips under the next one', () => {
    const t = (id, status, startDate) => ({ id, name: id, status, startDate, endDate: startDate })
    const trips = [t('soon', 'booked', '2027-01-10'), t('later', 'idea', null), t('old', 'completed', '2026-05-01'), t('older', 'completed', '2025-05-01')]
    expect(otherTrips(trips, trips[0]).map((x) => x.id)).toEqual(['later', 'old', 'older'])
    expect(otherTrips(trips, trips[0], 1).map((x) => x.id)).toEqual(['later', 'old'])
  })
})

describe('a place\'s own page (Step 108, PL2)', () => {
  const trips = [
    { id: 't1', name: 'Test Beach Week', destination: 'Miami, Florida' },
    { id: 't2', name: 'Test City Trip', destination: 'Testland' },
    { id: 't3', name: 'Test Ski', destination: 'West Virginia' },
  ]
  const bucket = [
    { id: 'b1', title: 'See the Everglades', location: 'Florida' },
    { id: 'b2', title: 'Visit Testland castle', location: '' },
    { id: 'b3', title: 'Learn to bake', location: '' },
  ]
  const countries = [{ name: 'Testland', continent: 'Europe', territory: false }]

  it('finds trips and goals that mention a state or country', () => {
    const fl = placeLinks('state', 'Florida', { trips, bucket })
    expect(fl.trips.map((t) => t.id)).toEqual(['t1'])
    expect(fl.goals.map((g) => g.id)).toEqual(['b1'])
    expect(placeLinks('country', 'Testland', { trips, bucket }).goals.map((g) => g.id)).toEqual(['b2'])
  })

  it('matches whole words only, and a continent through its countries', () => {
    expect(placeLinks('state', 'Virginia', { trips }).trips.map((t) => t.id)).toEqual(['t3'])
    expect(placeLinks('state', 'Texas', { trips }).trips).toEqual([])
    expect(placeLinks('continent', 'Europe', { trips, bucket, countries }).trips.map((t) => t.id)).toEqual(['t2'])
    expect(regionOf('Florida')).toBe('South')
    expect(regionOf('Testland')).toBe(null)
  })
})

describe('what a trip costs: bookings and budgets (Step 292)', () => {
  it('sorts older costs by their name, and keeps what you chose', () => {
    const kinds = (names) => names.map((category) => costKind({ category }))
    expect(kinds(['Food', 'Gas', 'Souvenirs', 'Spending money', 'Tips'])).toEqual(Array(5).fill('budget'))
    expect(kinds(['Flights', 'Hotel', 'Car rental', 'Museum tickets', 'Food tour', 'Something else', ''])).toEqual(Array(7).fill('booking'))
    expect(costKind({ category: 'Gas', booked: true })).toBe('booking')
    expect(costKind({ category: 'Food', kind: 'booking' })).toBe('booking')
  })
  it('a budget is never booked', () => {
    const [a, b] = normalizeTrip({ id: 't', name: 'Test', costs: [{ category: 'Hotel', kind: 'budget', booked: true }, { category: 'Hotel', booked: true }] }).costs
    expect([a.kind, a.booked, b.kind, b.booked]).toEqual(['budget', false, 'booking', true])
  })
})
