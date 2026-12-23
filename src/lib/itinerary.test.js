import { describe, expect, it } from 'vitest'
import { activitySlot, activityText, filledSections, firstFlight, generalLines, itineraryTitle, linesOf, newItinerary, normalizeItinerary, priceLines, scheduleDays, travelDates, typedMinutes } from './itinerary'
import { normalizeTrip } from './travel'
import { SCHEMA_VERSION, emptyData, normalizeData } from './storage'

const trip = normalizeTrip({ id: 't1', name: 'Test Trip', destination: 'Test City', startDate: '2027-03-12', endDate: '2027-03-15', stay: 'Test Hotel', transport: 'Plane' })

describe('itineraries (Step 86)', () => {
  it('starts with two transportation groups and cleans what is typed', () => {
    const it0 = newItinerary(trip)
    expect(it0).toMatchObject({ airline: '', flights: [] })
    expect(it0.transport.map((g) => g.heading)).toEqual(['Leaving home', 'Coming home'])
    const it1 = normalizeItinerary({
      airline: 'X'.repeat(400),
      flights: [{ date: 'not a date', route: 'A → B' }],
      days: { '2027-03-13': [{ time: '10:00 AM', text: 'Museum', booked: true }], bad: [{ text: 'x' }], '2027-03-14': [] },
    })
    expect(it1.airline).toHaveLength(300)
    expect(it1.flights[0].date).toBeNull()
    expect(Object.keys(it1.days)).toEqual(['2027-03-13'])
    expect(normalizeItinerary(null)).toBeNull()
  })

  it('lists every day of the trip, plus other days that have items', () => {
    const it1 = normalizeItinerary({ days: { '2027-03-13': [{ text: 'Museum' }], '2027-03-20': [{ text: 'Extra' }] } })
    const days = scheduleDays(it1, trip)
    expect(days.map((d) => d.key)).toEqual(['2027-03-12', '2027-03-13', '2027-03-14', '2027-03-15', '2027-03-20'])
    expect(days[1].items[0].text).toBe('Museum')
    expect(scheduleDays(it1, { ...trip, startDate: null, endDate: null }).map((d) => d.key)).toEqual(['2027-03-13', '2027-03-20'])
  })

  it('formats dates and lines like the Google Docs, and leaves empty sections out', () => {
    expect(travelDates(trip)).toBe('March 12, 2027 – March 15, 2027')
    expect(linesOf('- Uber to airport\n\n• Walk\n  ')).toEqual(['Uber to airport', 'Walk'])
    expect(itineraryTitle(trip)).toBe('Test Trip Itinerary')
    const it1 = normalizeItinerary({})
    expect(filledSections(it1, trip)).toEqual(['General information'])
    const withCosts = normalizeTrip({ ...trip, costs: [{ category: 'Hotel', amount: 100 }], notes: 'Pack light' })
    expect(filledSections(it1, withCosts)).toEqual(['General information', 'Prices', 'Notes'])
  })

  it('is kept on the trip and in saved data', () => {
    const t = normalizeTrip({ ...trip, itinerary: { airline: 'Test Air' } })
    expect(t.itinerary.airline).toBe('Test Air')
    expect(normalizeTrip({ ...trip, itinerary: undefined }).itinerary).toBeNull()
    const d = normalizeData({ ...emptyData(), travel: { trips: [t], bucket: [], places: { states: [], countries: [] } } })
    expect(d.travel.trips[0].itinerary.airline).toBe('Test Air')
  })
})

describe('the trip plan is the source (Step 88)', () => {
  it('moves an old itinerary’s location, hotel, transport, prices and activities onto the trip (saved data v20)', () => {
    expect(SCHEMA_VERSION).toBeGreaterThanOrEqual(20)
    const old = {
      id: 't2',
      name: 'Old Trip',
      destination: 'Old place',
      costs: [{ category: 'Hotel', amount: 400 }],
      excursions: [{ name: 'Snorkel tour', listPrice: 60 }],
      itinerary: {
        location: 'New place',
        hotel: 'Test Inn',
        modes: 'Plane, Uber',
        prices: [{ name: 'hotel', amount: 380, booked: true }, { name: 'Food', amount: 90 }, { name: '' }],
        activities: [{ text: 'Museum', time: '10:00 AM', booked: true }, { text: 'snorkel tour' }],
        airline: 'Test Air',
      },
    }
    const t = normalizeData({ ...emptyData(), version: 19, travel: { trips: [old], bucket: [], places: { states: [], countries: [] } } }).travel.trips[0]
    expect(t).toMatchObject({ destination: 'New place', stay: 'Test Inn', transport: 'Plane, Uber' })
    // The trip's own Hotel line is kept (its amount), and gets the itinerary's "booked".
    expect(t.costs.map((c) => [c.category, c.amount, c.booked])).toEqual([['Hotel', 400, true], ['Food', 90, false]])
    expect(t.excursions.map((x) => [x.name, x.time, x.booked])).toEqual([['Snorkel tour', '', false], ['Museum', '10:00 AM', true]])
    expect(t.itinerary.airline).toBe('Test Air')
    expect(t.itinerary.location).toBeUndefined()
    // Doing it again changes nothing.
    expect(normalizeTrip(t).costs).toEqual(t.costs)
  })

  it('keeps blank rows while typing, and text with spaces', () => {
    const t = normalizeTrip({ ...trip, destination: 'New ', costs: [{ category: '', amount: 0 }], excursions: [{ name: '' }] })
    expect(t.destination).toBe('New ')
    expect(t.costs).toHaveLength(1)
    expect(t.excursions).toHaveLength(1)
    expect(priceLines(t).map((p) => p.text)).toEqual(['Total = $0.00'])
  })

  it('builds the page lines from the trip', () => {
    const t = normalizeTrip({
      ...trip,
      companions: 'Alex',
      budget: 1000,
      costs: [{ category: 'Hotel', amount: 450.5, booked: true }, { category: 'Food', amount: 100 }],
      excursions: [{ name: 'Ferry ride', day: '2027-03-13', time: '10:00 AM', port: 'Port B', listPrice: 60, discount: 15, booked: true }, { name: 'Walk' }],
    })
    const it1 = normalizeItinerary({ airline: 'Test Air', flights: [{ route: 'AAA to BBB', date: '2027-03-12', depart: '9:00 AM' }] })
    expect(generalLines(it1, t)).toEqual([
      ['Location', 'Test City'],
      ['Travel dates', 'March 12, 2027 – March 15, 2027'],
      ["Who's going", 'Alex'],
      ['Flight airline', 'Test Air'],
      ['Hotel', 'Test Hotel'],
      ['Activities', 'Ferry ride, Walk'],
      ['Mode of transportation', 'Plane'],
    ])
    expect(priceLines(t)).toEqual([
      { key: t.costs[0].id, text: 'Hotel: $450.50', booked: true },
      { key: t.costs[1].id, text: 'Food: $100.00', booked: false },
      { key: 'activities', text: 'Activities: $45.00', booked: true },
      { key: 'total', text: 'Total = $595.50 (budget $1,000.00)', booked: true },
    ])
    expect(activityText(t.excursions[0])).toBe('Ferry ride – Sat, Mar 13, 10:00 AM (Port B): $45.00')
    expect(activityText(t.excursions[1])).toBe('Walk')
    expect(firstFlight(it1)).toBe('AAA to BBB · Mar 12, 9:00 AM')
    expect(firstFlight(null)).toBe('')
  })
})

describe('where an activity sits in its day', () => {
  it('reads the times people type', () => {
    expect(['9:30 AM', '12:15 am', '12 pm', '7pm', '14:05', '8:00 p.m.'].map(typedMinutes)).toEqual([570, 15, 720, 1140, 845, 1200])
    expect(['', 'Morning', '9', '25:00', '13 pm', '9:75 AM', null].map(typedMinutes)).toEqual([null, null, null, null, null, null, null])
  })
  it('puts it after the times before it, and first when it has no time', () => {
    const day = [{ time: '11:00 AM' }, { time: '' }, { time: '8:00 PM' }]
    expect(activitySlot(day, { time: '9:00 AM' })).toBe(0)
    expect(activitySlot(day, { time: '3:00 PM' })).toBe(1)
    expect(activitySlot(day, { time: '8:00 PM' })).toBe(3)
    expect(activitySlot(day, { time: '' })).toBe(0)
    expect(activitySlot([], { time: '8:00 PM' })).toBe(0)
  })
})
