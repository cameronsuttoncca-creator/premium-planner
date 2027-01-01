import { describe, expect, it } from 'vitest'
import { bookedChange, rulerMarks, torn, tripBookings, tripDay } from './journalTrip'
import { createTrip } from './travel'

const trip = createTrip({
  id: 'trip-1',
  name: 'Savannah',
  startDate: '2027-01-15',
  endDate: '2027-01-19',
  costs: [
    { id: 'c1', category: 'Gas', amount: 90, booked: true },
    { id: 'c2', category: 'Hotel', amount: 620 },
    { id: 'c3', category: '', amount: 0 },
  ],
  excursions: [{ id: 'x1', name: 'Ghost tour', listPrice: 50, discount: 10 }],
  itinerary: { days: { '2027-01-15': [{ id: 'a', time: '9:00', text: 'Drive down' }], '2027-01-17': [{ id: 'b', time: '', text: 'Lighthouse' }] } },
})

describe('the next trip’s scrapbook page', () => {
  it('lists what still needs booking first, without blank lines', () => {
    expect(tripBookings(trip).map((l) => [l.name, l.amount, l.booked])).toEqual([
      ['Hotel', 620, false],
      ['Ghost tour', 40, false],
      ['Gas', 90, true],
    ])
  })
  it('leaves out what is only a budget (Step 292)', () => {
    const t = createTrip({ id: 't', name: 'Test', costs: [{ id: 'a', category: 'Food', amount: 50 }, { id: 'b', category: 'Flights', amount: 300 }] })
    expect(tripBookings(t).map((l) => l.name)).toEqual(['Flights'])
  })
  it('books one line and leaves the others', () => {
    const now = new Date('2026-12-26T12:00:00Z')
    const c = bookedChange(trip, { field: 'costs', id: 'c2' }, true, now)
    expect(c.costs.map((x) => x.booked)).toEqual([true, true, false])
    expect(c.itinerary.updatedAt).toBe(now.toISOString())
    expect(bookedChange({ ...trip, itinerary: null }, { field: 'excursions', id: 'x1' }, true)).not.toHaveProperty('itinerary')
  })
  it('shows the first day, then the day you are on', () => {
    expect(tripDay(trip, '2026-12-26').title).toBe('Friday, first day')
    expect(tripDay(trip, '2027-01-16').title).toBe('Sunday, day 3')
    expect(tripDay(trip, '2027-01-25').title).toBe('Friday, first day')
    expect(tripDay({ ...trip, itinerary: null }, '2026-12-26')).toBeNull()
  })
  it('marks the ruler in round numbers', () => {
    expect(rulerMarks(1200)).toEqual([0, 200, 400, 600, 800, 1000])
    expect(rulerMarks(0)).toEqual([])
    for (const n of [35, 480, 999, 7350, 125000]) expect(rulerMarks(n).length).toBeGreaterThan(3)
    for (const n of [35, 480, 999, 7350, 125000]) expect(rulerMarks(n).length).toBeLessThan(9)
  })
  it('tears the same paper the same way', () => {
    expect(torn(3)).toBe(torn(3))
    expect(torn(3)).not.toBe(torn(4))
  })
})
