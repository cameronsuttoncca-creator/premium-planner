import { describe, expect, it } from 'vitest'
import { filledSections, itineraryTitle, linesOf, newItinerary, normalizeItinerary, priceTotal, scheduleDays, travelDates } from './itinerary'
import { normalizeTrip } from './travel'
import { SCHEMA_VERSION, emptyData, normalizeData } from './storage'

const trip = { id: 't1', name: 'Test Trip', destination: 'Test City', startDate: '2027-03-12', endDate: '2027-03-15', stay: 'Test Hotel', transport: 'Plane' }

describe('itineraries (Step 86)', () => {
  it('starts from the trip and cleans what is typed', () => {
    const it0 = newItinerary(trip)
    expect(it0).toMatchObject({ location: 'Test City', hotel: 'Test Hotel', modes: 'Plane', flights: [], prices: [] })
    expect(it0.transport.map((g) => g.heading)).toEqual(['Leaving home', 'Coming home'])
    const it1 = normalizeItinerary({
      location: 'X'.repeat(400),
      prices: [{ name: 'Flights', amount: '412.60', booked: true }, { name: 'Food', amount: 'abc' }, 'junk'],
      flights: [{ date: 'not a date', route: 'A → B' }],
      days: { '2027-03-13': [{ time: '10:00 AM', text: 'Museum', booked: true }], bad: [{ text: 'x' }], '2027-03-14': [] },
    })
    expect(it1.location).toHaveLength(300)
    expect(it1.prices).toMatchObject([{ name: 'Flights', amount: 412.6, booked: true }, { name: 'Food', amount: null, booked: false }])
    expect(it1.flights[0].date).toBeNull()
    expect(Object.keys(it1.days)).toEqual(['2027-03-13'])
    expect(normalizeItinerary(null)).toBeNull()
    expect(priceTotal(it1)).toBe(412.6)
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
    const it1 = normalizeItinerary({ location: 'Test City', prices: [{ name: 'Hotel', amount: 100 }] })
    expect(filledSections(it1, trip)).toEqual(['General information', 'Prices'])
  })

  it('is kept on the trip and in saved data (v19)', () => {
    const t = normalizeTrip({ ...trip, itinerary: { location: 'Test City', prices: [{ name: 'Hotel', amount: 100 }] } })
    expect(t.itinerary.prices[0].amount).toBe(100)
    expect(normalizeTrip(trip).itinerary).toBeNull()
    expect(SCHEMA_VERSION).toBe(19)
    const d = normalizeData({ ...emptyData(), travel: { trips: [t], bucket: [], places: { states: [], countries: [] } } })
    expect(d.travel.trips[0].itinerary.location).toBe('Test City')
  })
})
