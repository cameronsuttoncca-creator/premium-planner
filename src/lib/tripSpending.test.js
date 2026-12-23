import { describe, expect, it } from 'vitest'
import { dismissKey, followKeys, linkKey, normalizeTripSpending, tripOf, tripSpent, tripSuggestions, txKey } from './tripSpending'
import { normalizeTrip, tripCostBar, tripMoney } from './travel'

const tx = (id, date, amount, description, extra = {}) => ({ id, date, amount, description, type: 'expense', category: '', account: '', ...extra })
const trip = (id, extra = {}) => normalizeTrip({ id, name: `Trip ${id}`, startDate: '2027-03-10', endDate: '2027-03-14', status: 'booked', budget: 1000, ...extra })

const list = [
  tx('a', '2027-03-11', -40, 'Beach Cafe'),
  tx('b', '2027-02-01', -320, 'Sky Airline #12'),
  tx('c', '2027-02-01', -25, 'Corner Grocer'),
  tx('d', '2027-03-12', 15, 'Beach Cafe refund'),
  tx('e', '2027-03-12', -200, 'Move to savings', { type: 'transfer' }),
  tx('f', '2026-11-20', -500, 'Hotel Sunny'),
]

describe('trip spending (Step 129)', () => {
  it('keys a transaction by day, amount and place, ignoring ids and store numbers', () => {
    expect(txKey(list[1])).toBe('2027-02-01|32000|sky airline')
    expect(txKey({ ...list[1], id: 'other' })).toBe(txKey(list[1]))
  })

  it('cleans saved links and keeps them on a trip', () => {
    expect(normalizeTripSpending({ linked: ['x', 'x', 3, ''], dismissed: 'no' })).toEqual({ linked: ['x'], dismissed: [] })
    expect(trip('t1').spending).toEqual({ linked: [], dismissed: [] })
  })

  it('suggests spending during the trip and travel spending shortly before, never moves', () => {
    const t = trip('t1')
    const ids = tripSuggestions(t, list, [t]).map((x) => x.id)
    expect(ids).toEqual(['d', 'a', 'b']) // newest first; the grocer, the transfer and a hotel 110 days early are left out
    expect(tripSuggestions(trip('t2', { startDate: null }), list)).toEqual([])
  })

  it('adds up linked spending, money back taking it down, and leaves linked and set-aside ones out of suggestions', () => {
    let trips = [trip('t1'), trip('t2')]
    trips = linkKey(trips, txKey(list[0]), 't1')
    trips = linkKey(trips, txKey(list[3]), 't1')
    trips = dismissKey(trips, txKey(list[1]), 't1')
    const t1 = trips[0]
    expect(tripSpent(t1, list)).toMatchObject({ spent: 25 })
    expect(tripSpent(t1, list).items.map((x) => x.id)).toEqual(['d', 'a'])
    expect(tripSuggestions(t1, list, trips)).toEqual([])
    expect(tripOf(trips, list[0]).id).toBe('t1')
    // Linking to another trip moves it; null unlinks.
    trips = linkKey(trips, txKey(list[0]), 't2')
    expect(trips[0].spending.linked).not.toContain(txKey(list[0]))
    expect(tripOf(trips, list[0]).id).toBe('t2')
    trips = linkKey(trips, txKey(list[0]), null)
    expect(tripOf(trips, list[0])).toBe(null)
  })

  it('follows a changed transaction to its new key', () => {
    let trips = linkKey([trip('t1')], txKey(list[0]), 't1')
    const changed = { ...list[0], amount: -45 }
    trips = followKeys(trips, list, [changed, ...list.slice(1)])
    expect(tripOf(trips, changed).id).toBe('t1')
  })

  it('uses what was spent as the final cost of a finished trip with none typed in', () => {
    const done = trip('t1', { status: 'completed' })
    expect(tripMoney(done, 620).final).toBe(620)
    expect(tripCostBar(done, 620).pieces[0]).toMatchObject({ label: 'Final cost', amount: 620 })
    expect(tripMoney({ ...done, finalCost: 700 }, 620).final).toBe(700)
    expect(tripMoney(trip('t2'), 620).final).toBe(null) // not finished yet
  })
})
