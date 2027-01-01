import { describe, expect, it } from 'vitest'
import { activityText, filledSections, firstFlight, generalLines, hotelDates, hotelDatesText, itineraryTitle, linesOf, newItinerary, normalizeItinerary, priceLines, scheduleDays, shortTimes, travelDates } from './itinerary'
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

  it('puts the activities with a day on the schedule, in their place (Step 292)', () => {
    const t = normalizeTrip({
      ...trip,
      excursions: [
        { id: 'a', name: 'Beach walk', day: '2027-03-13' },
        { id: 'b', name: 'Kayak tour', day: '2027-03-13', time: '1:00 PM', booked: true },
        { id: 'c', name: 'Museum', day: '2027-03-13', time: '10:00 AM' },
        { id: 'd', name: 'Some day' },
        { id: 'e', name: 'After the trip', day: '2027-03-20' },
        { id: 'f', name: 'Zoo', day: '2027-03-14', time: '9:00 AM' },
        { id: 'g', name: 'Zoo', day: '2027-03-14', time: '3:00 PM' },
      ],
    })
    const it1 = normalizeItinerary({
      days: { '2027-03-13': [{ time: '8:00 AM', text: 'Breakfast' }, { time: '10:00 AM', text: 'City museum with Dana' }, { time: '6:00 PM', text: 'Dinner' }], '2027-03-14': [{ time: '9:00 AM', text: 'zoo' }] },
    })
    const days = scheduleDays(it1, t)
    expect(days.map((d) => d.key)).toEqual(['2027-03-12', '2027-03-13', '2027-03-14', '2027-03-15', '2027-03-20'])
    expect(days[1].items.map((x) => x.text)).toEqual(['Breakfast', 'City museum with Dana', 'Kayak tour', 'Dinner', 'Beach walk'])
    expect(days[1].items[2]).toEqual({ id: 'b', time: '1:00 PM', text: 'Kayak tour', booked: true, activity: true })
    expect(days[1].own).toHaveLength(3)
    expect(days[2].items.map((x) => x.time)).toEqual(['9:00 AM', '3:00 PM'])
    expect(days[4].items.map((x) => x.text)).toEqual(['After the trip'])
    expect(filledSections(normalizeItinerary({}), t)).toContain('Daily schedule')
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

describe('the hotel’s own dates (Step 223)', () => {
  const plan = (more) => normalizeItinerary({ ...more })
  it('are the trip’s until the stay has its own, and follow the trip when it moves', () => {
    expect(hotelDates(plan(), trip)).toEqual({ startDate: '2027-03-12', endDate: '2027-03-15', own: false, bad: false, nights: 3 })
    expect(hotelDates(plan(), { ...trip, endDate: '2027-03-16' }).nights).toBe(4)
    const it1 = plan({ hotelFrom: '2027-03-13' })
    expect(hotelDates(it1, trip)).toMatchObject({ startDate: '2027-03-13', endDate: '2027-03-15', own: true, nights: 2 })
    expect(hotelDatesText(it1, trip)).toBe('March 13, 2027 – March 15, 2027')
    expect(filledSections(it1, trip)).toContain('Hotel information')
    expect(filledSections(plan(), trip)).not.toContain('Hotel information')
  })
  it('say nothing when they are the wrong way round or not dates', () => {
    const it1 = plan({ hotelFrom: '2027-03-20' })
    expect(hotelDates(it1, trip)).toMatchObject({ bad: true, nights: null })
    expect(hotelDatesText(it1, trip)).toBe('')
    expect(plan({ hotelFrom: 'soon' }).hotelFrom).toBe(null)
  })
})

describe('times on the day-by-day pages (Step 253)', () => {
  it('makes a stretch of time short enough for one line, and leaves the rest alone', () => {
    expect(shortTimes('12:00 PM - 12:30 PM')).toBe('12:00–12:30 PM')
    expect(shortTimes('11:00 AM – 1:15 PM')).toBe('11:00 AM–1:15 PM')
    expect(shortTimes('9 am to 11 am')).toBe('9–11 am')
    expect(shortTimes('14:00-15:30')).toBe('14:00–15:30')
    for (const same of ['11:00 AM', 'After lunch', '', undefined]) expect(shortTimes(same)).toBe(same)
  })
})
