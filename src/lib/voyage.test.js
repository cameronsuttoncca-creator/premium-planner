import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { applyTravelImport, createTrip, normalizeTrip, parseTravelFile, planTravelImport, updateTrip } from './travel'
import { addTripToLog, journalDraft } from './travelLog'
import { PORTS, findPort, isOn, spotOn } from './ports'
import { aboardAt, dayPlan, dayState, hasStops, isUnderWay, journalText, newVoyage, normalizeVoyage, openingDay, packingGroups, readLength, readTime, shipNow, showLength, showTime, spentOn, starterPacking, voyageDays, withDay, withStop, zoneOffset } from './voyage'

// A made-up cruise. The ship keeps Central time (six hours behind UTC in winter).
const CENTRAL = -360
const trip = (voyage = {}, more = {}) =>
  createTrip({
    name: 'Test Cruise',
    startDate: '2028-02-05',
    endDate: '2028-02-09',
    status: 'booked',
    excursions: [
      { name: 'Reef Snorkel', day: '2028-02-07', time: '9:00 AM', duration: '2.5 hrs', booked: true },
      { name: 'River Boat', day: '2028-02-07', time: '1:00 PM', duration: '3h 30m' },
    ],
    itinerary: { days: { '2028-02-05': [{ time: '2:00 PM', text: 'Deadline to be aboard' }, { time: '12:00 PM - 12:30 PM', text: 'Port arrival time' }] } },
    voyage: {
      clock: CENTRAL,
      stops: {
        '2028-02-05': { place: 'Galveston', leave: '16:00', aboard: '14:00' },
        '2028-02-06': { place: 'At sea' },
        '2028-02-07': { place: 'Harvest Caye, Belize', arrive: '07:00', leave: '17:00' },
        '2028-02-08': { place: 'Cozumel, Mexico', arrive: '08:00', leave: '17:00' },
        '2028-02-09': { place: 'Galveston', arrive: '08:00' },
      },
      ...voyage,
    },
    ...more,
  })
const at = (day, time) => new Date(`${day}T${time}:00-06:00`)

describe('reading times', () => {
  it('reads the first time in what was typed', () => {
    expect(['1:00 PM', '7:30 am', '12:00 PM - 12:30 PM', '12:15 AM', '14:20', '7 pm', '1:00 - 3:30 PM', '11:00 - 1:30 PM'].map(readTime)).toEqual([780, 450, 720, 15, 860, 1140, 780, 660])
    expect(['', undefined, 'after lunch', 'Deck 11', '99:00'].map(readTime)).toEqual([null, null, null, null, null])
  })
  it('reads lengths and writes both back', () => {
    expect(['3.5 hrs', '3h 30m', '1 hr', '45 min', '2 hours 15 minutes', '', 'all day'].map(readLength)).toEqual([210, 210, 60, 45, 135, null, null])
    expect([showTime('17:00'), showTime(0), showTime(725), showTime('')]).toEqual(['5:00 PM', '12:00 AM', '12:05 PM', ''])
    expect([showLength(312), showLength(60), showLength(0)]).toEqual(['5 h 12 min', '1 h', '0 min'])
  })
})

describe('the ship’s clock', () => {
  it('is its own, whatever the phone says', () => {
    expect(shipNow({ clock: CENTRAL }, new Date('2028-02-08T04:30:00Z'))).toEqual({ day: '2028-02-07', minutes: 22 * 60 + 30 })
    expect(shipNow({ clock: -300 }, new Date('2028-02-08T05:30:00Z')).day).toBe('2028-02-08')
  })
  it('knows the ports’ clocks', () => {
    const winter = new Date('2028-02-08T18:00:00Z')
    expect(PORTS.map((p) => [p.id, zoneOffset(p.zone, winter)])).toEqual([['galveston', -360], ['cozumel', -300], ['roatan', -360], ['harvest-caye', -360], ['costa-maya', -300]])
  })
  it('starts as the phone’s on the day the trip begins', () => {
    expect(newVoyage({ startDate: '2028-02-05' }).clock).toBe(0 - new Date('2028-02-05T12:00:00').getTimezoneOffset())
  })
  it('counts the shorter time until you say which clock is right', () => {
    const now = at('2028-02-08', '12:00')
    // Cozumel is an hour ahead. If the ship changed its clocks too, it's already 1:00 there.
    expect(dayState(trip(), '2028-02-08', now)).toMatchObject({ aboard: 960, left: 180, askClock: true, portAhead: 60 })
    expect(dayState(trip({ clockOk: '2028-02-08' }), '2028-02-08', now)).toMatchObject({ left: 240, askClock: false })
    expect(dayState(trip({ clock: -300, clockOk: '2028-02-08' }), '2028-02-08', now)).toMatchObject({ left: 180, askClock: false, portAhead: 0 })
    // On port time already, a port that's behind can't make you late, so nothing is taken off.
    expect(dayState(trip({ clock: -300 }), '2028-02-07', at('2028-02-07', '11:00'))).toMatchObject({ left: 240, askClock: true, portAhead: -60 })
  })
})

describe('a day', () => {
  it('opens on today, or the nearest day', () => {
    const t = trip()
    expect(voyageDays(t)).toHaveLength(5)
    expect(openingDay(t, at('2028-01-20', '12:00'))).toBe('2028-02-05')
    expect(openingDay(t, at('2028-02-07', '23:30'))).toBe('2028-02-07')
    expect(openingDay(t, at('2028-03-01', '12:00'))).toBe('2028-02-09')
    expect([isUnderWay(t, at('2028-02-04', '23:00')), isUnderWay(t, at('2028-02-05', '01:00'))]).toEqual([false, true])
    expect(voyageDays({ startDate: null })).toEqual([])
  })
  it('knows when you’re due aboard: an hour before it leaves, or the time you set', () => {
    expect([aboardAt({ leave: '17:00' }), aboardAt({ leave: '16:00', aboard: '14:00' }), aboardAt({ arrive: '08:00' }), aboardAt(null)]).toEqual([960, 840, null, null])
  })
  it('says what’s next at sea', () => {
    expect(dayState(trip(), '2028-02-06', at('2028-02-06', '10:00'))).toMatchObject({ place: 'At sea', aboard: null, left: null, next: { day: '2028-02-07' } })
  })
  it('warns about a tour that ends after you’re due aboard', () => {
    const plan = dayPlan(trip(), '2028-02-07', at('2028-02-07', '12:00'))
    expect(plan.map((r) => [r.time, r.title, r.warning, r.past])).toEqual([
      ['9:00 AM', 'Reef Snorkel', null, true],
      ['1:00 PM', 'River Boat', 'late', false],
      ['4:00 PM', 'Be aboard', null, false],
    ])
    expect(plan[1].ends).toBe(16 * 60 + 30)
    const close = trip({}, { excursions: [{ name: 'Ruins', day: '2028-02-07', time: '12:00 PM', duration: '3.5 hrs' }] })
    expect(dayPlan(close, '2028-02-07', at('2028-02-07', '08:00'))[0].warning).toBe('close')
  })
  it('puts the schedule in order and doesn’t repeat a boarding time you wrote yourself', () => {
    expect(dayPlan(trip(), '2028-02-05', at('2028-02-01', '12:00')).map((r) => r.title)).toEqual(['Port arrival time', 'Deadline to be aboard'])
  })
  it('works for a trip with no ship', () => {
    const t = createTrip({ name: 'Road Trip', startDate: '2028-05-01', endDate: '2028-05-02' })
    expect(hasStops(t)).toBe(false)
    expect(dayState(t, '2028-05-01', at('2028-05-01', '12:00'))).toMatchObject({ place: 'Road Trip', aboard: null, left: null, askClock: false })
    expect(dayPlan(t, '2028-05-01', at('2028-05-01', '12:00'))).toEqual([])
  })
})

describe('what’s saved', () => {
  it('cleans it, and keeps a trip without one as it was', () => {
    expect(normalizeVoyage(undefined)).toBe(null)
    expect(normalizeTrip({ id: 'trip1', name: 'Old trip' }).voyage).toBe(null)
    const v = normalizeVoyage({
      money: '300',
      clock: 9999,
      stops: { '2028-02-05': { place: 'Cozumel', leave: '25:00' }, nonsense: { place: 'X' }, '2028-02-06': {} },
      spending: [{ day: '2028-02-05', amount: 12.5, kind: 'Bribes', paid: 'Cash' }, { day: '2028-02-05', amount: 0 }],
      packing: [{ text: 'Hat' }, { text: ' ' }],
      journal: { '2028-02-05': { text: 'Hi', photo: 'https://example.com/x.jpg' }, '2028-02-06': { text: '' } },
    })
    expect(v).toMatchObject({ money: 300, clock: null, stops: { '2028-02-05': { place: 'Cozumel', leave: '' } }, journal: { '2028-02-05': { text: 'Hi', photo: '' } } })
    expect([Object.keys(v.stops).length, v.spending.length, v.spending[0].kind, v.packing.length, Object.keys(v.journal).length]).toEqual([1, 1, 'Other', 1, 1])
    expect(normalizeVoyage(JSON.parse(JSON.stringify(v)))).toEqual(v)
  })
  it('stays when something else about the trip changes', () => {
    const t = trip({ spending: [{ day: '2028-02-06', amount: 10.1 }, { day: '2028-02-07', amount: 20.2 }] })
    const after = updateTrip(t, { notes: 'New note' })
    expect(after.voyage).toEqual(t.voyage)
    expect([spentOn(after.voyage), spentOn(after.voyage, '2028-02-07'), spentOn(null)]).toEqual([30.3, 20.2, 0])
  })
  it('changes one day at a time', () => {
    const v = withDay(withStop(trip().voyage, '2028-02-06', { notes: 'Trivia at 2' }), '2028-02-06', { rating: 'Good' })
    expect(normalizeVoyage(v)).toMatchObject({ stops: { '2028-02-06': { place: 'At sea', notes: 'Trivia at 2' }, '2028-02-07': { leave: '17:00' } }, journal: { '2028-02-06': { rating: 'Good' } } })
  })
  it('groups the packing list', () => {
    expect(packingGroups({ packing: starterPacking() }).map((g) => g.name)).toEqual(['Carry on yourself', 'For excursions', 'On the ship'])
  })
  it('comes in with a travel file, leaving the rest of the trip alone', () => {
    const travel = { trips: [trip(null, { voyage: null })], bucket: [], places: { states: [], countries: [] }, stops: [], experiences: [] }
    const file = parseTravelFile(JSON.stringify({ app: 'premium-planner', kind: 'travel', trips: [{ name: 'test cruise', voyage: trip().voyage }] }))
    const [t] = applyTravelImport(travel, planTravelImport(travel, file)).trips
    expect(t.voyage).toEqual(trip().voyage)
    expect([t.name, t.excursions.length, t.startDate, t.itinerary.days['2028-02-05'].length]).toEqual(['Test Cruise', 2, '2028-02-05', 2])
  })
  it('goes into the Travel Log when the trip is done', () => {
    const t = trip({ journal: { '2028-02-07': { text: 'Loud monkeys.', rating: 'Loved it' }, '2028-02-06': { rating: 'Good' } } })
    expect(journalText(t)).toBe('Sun, Feb 6, At sea (good)\n\nMon, Feb 7, Harvest Caye, Belize (loved it): Loud monkeys.')
    const travel = { trips: [t], stops: [], experiences: [] }
    expect(addTripToLog(travel, journalDraft(travel, t).stop).stops[0].notes).toBe(journalText(t))
    // A long trip's journal isn't cut short.
    const long = trip({ journal: Object.fromEntries(voyageDays(t).map((d) => [d, { text: 'word '.repeat(400) }])) })
    expect(addTripToLog(travel, journalDraft(travel, long).stop).stops[0].notes).toBe(journalText(long).trim())
  })
})

describe('the port guides', () => {
  it('finds a port however it’s written', () => {
    expect(['Cozumel, Mexico', 'Roatán (Bay Islands), Honduras', 'ROATAN', 'Harvest Caye, Belize', 'Mahahual', 'Port of Galveston', 'At sea', ''].map((p) => findPort(p)?.id ?? null)).toEqual(['cozumel', 'roatan', 'roatan', 'harvest-caye', 'costa-maya', 'galveston', null, null])
  })
  it.each(PORTS.map((p) => [p.id, p]))('%s has a map with every pin on it, an emergency number and its sources', (id, port) => {
    const map = JSON.parse(readFileSync(new URL(`./ports/${id}.json`, import.meta.url), 'utf8'))
    expect(map.layers.land.length).toBeGreaterThan(50)
    for (const [name, lon, lat] of port.pins) expect([name, isOn(spotOn(map, lon, lat))]).toEqual([name, true])
    expect(port.about.find(([label]) => label === 'Emergency')[1]).toMatch(/^911/)
    expect(port.sources.every((x) => x.link.startsWith('https://'))).toBe(true)
  })
})
