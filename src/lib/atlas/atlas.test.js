import { geoArea, geoContains, geoDistance } from 'd3-geo'
import { beforeAll, describe, expect, it } from 'vitest'
import { emptyTravel, normalizeTravel } from '../travel'
import { beenWords, monthAt, placeAll, readTrips, shortTrip, tripLine, upTo, visited, yearLine } from './atlas'
import { loadAtlas } from './find'
import { LANDMARKS } from './landmarks'
import { countryKey, plainName } from './names'
import { normalizeAtlas, setHome, setPin } from './saved'
import { between, cleanView, dragged, facing, placeNames, projectionFor, spotAt, viewOf } from './view'

const TODAY = '2026-06-15'
let atlas
beforeAll(async () => {
  atlas = await loadAtlas()
})
const near = (at, want, degrees = 0.3) => expect(geoDistance(at, want) * (180 / Math.PI)).toBeLessThan(degrees)

const stop = (trip, destination, more = {}) => ({ trip, destination, city: '', state: '', country: 'United States', start: '', ...more })
const travel = normalizeTravel({
  trips: [
    { name: 'Spring Island Cruise', status: 'booked', startDate: '2026-09-01', endDate: '2026-09-08', destination: 'Aruba · Curaçao · Nowhereville' },
    { name: 'Boston Weekend', status: 'completed', startDate: '2024-05-03', endDate: '2024-05-05', destination: 'Boston, Massachusetts' },
    { name: 'March 2020 Lakes Trip', status: 'completed', startDate: '2020-03-02', destination: 'Elsewhere' }, // in the log already
    { name: 'Called off', status: 'cancelled', startDate: '2025-01-01', destination: 'Rome' },
    { name: 'One day', status: 'idea', destination: 'Kyoto, Japan' },
  ].map((t, i) => ({ id: `t${i}`, ...t })),
  stops: [
    stop('March 2020 Lakes Trip', 'Milwaukee', { city: 'Milwaukee', state: 'Wisconsin', start: '2020-03', rating: 8 }),
    stop('March 2020 Lakes Trip', 'Duluth', { city: 'Duluth', state: 'Minnesota', start: '2020-03', visitAgain: 'yes' }),
    stop('Summer 2022 Islands', 'Oranjestad (cruise port)', { city: 'Oranjestad', country: 'Aruba', start: '2022-07-02' }),
    stop('Summer 2022 Islands', 'Milwaukee', { city: 'Milwaukee', state: 'Wisconsin', start: '2022-07-01' }),
    stop('Day trips in my home state', '(various cities)', { state: 'Ohio' }),
  ],
  experiences: [
    { name: 'Lakefront walk', city: 'Milwaukee', state: 'Wisconsin', country: 'United States', rating: 9 },
    { name: 'Harbor tour', trip: 'Boston Weekend', city: 'Boston', state: 'Massachusetts', favorite: true },
  ],
  places: { states: ['Wisconsin', 'Minnesota'], countries: [{ name: 'United States' }, { name: 'Aruba' }] },
})

describe('finding a place', () => {
  it('compares names without accents, points or "The"', () => {
    expect(plainName('St. John’s & the Bay')).toBe('saint johns and the bay')
    expect(countryKey('The Bahamas')).toBe(countryKey('Bahamas'))
    expect(countryKey('USA')).toBe('united states')
  })
  it('finds towns, by state and country when they are given', () => {
    near(atlas.find('Paris').at, [2.35, 48.85])
    near(atlas.find('Paris', { state: 'Texas', country: 'United States' }).at, [-95.56, 33.66])
    near(atlas.findWritten('Paris, TX').at, [-95.56, 33.66])
    near(atlas.findWritten('Curaçao').at, [-68.95, 12.15], 0.5)
    near(atlas.find('St. Louis', { state: 'Missouri' }).at, [-90.2, 38.63])
  })
  it('finds a sight inside a longer name, in the right state only', () => {
    near(atlas.find('Yellowstone National Park, north gate', { state: 'Wyoming' }).at, [-110.6, 44.6], 1)
    expect(atlas.find('Statue of Liberty Ferry', { state: 'Ohio' }).rough).toBe(true)
  })
  it('falls back to the middle of the state or country, and says so', () => {
    expect(atlas.find('Tinyplace', { state: 'Ohio' })).toMatchObject({ rough: true, name: 'Ohio' })
    expect(atlas.find('Tinyplace', { country: 'Japan' })).toMatchObject({ rough: true, name: 'Japan' })
    expect(atlas.find('Tinyplace')).toBeNull()
    expect(atlas.find('')).toBeNull()
  })
  it('suggests places while you type', () => {
    expect(atlas.search('dal')[0]).toMatchObject({ name: 'Dallas', where: 'Texas' })
    expect(atlas.search('portland, me')[0]).toMatchObject({ where: 'Maine' })
    expect(atlas.search('x')).toEqual([])
  })
  it('has simpler outlines for turning the globe, and none of them covers it', () => {
    const count = (o) => JSON.stringify(o.countries.map((c) => c.shape.geometry.coordinates)).split('],[').length
    const [fine, middling, simple] = [0, 0.2, 1].map((slack) => atlas.outlines(slack))
    expect(fine.countries).toBe(atlas.countries)
    expect(count(middling)).toBeLessThan(count(fine) * 0.6)
    expect(count(simple)).toBeLessThan(count(middling) * 0.6)
    expect(simple.countries.length).toBeGreaterThan(150)
    for (const o of [middling, simple]) for (const x of [...o.countries, ...o.states]) expect(geoArea(x.shape), x.name).toBeLessThan(1)
  })
  it('has every sight in the country it is said to be in, or just off its coast', () => {
    const shape = new Map(atlas.countries.map((c) => [countryKey(c.name), c.shape]))
    const PART_OF = { Martinique: 'France', Guadeloupe: 'France', 'Caribbean Netherlands': 'Netherlands' } // drawn as part of these
    const wrong = LANDMARKS.filter(([, country, lon, lat]) => {
      const s = shape.get(countryKey(PART_OF[country] ?? country))
      if (!s) return true
      if (geoContains(s, [lon, lat])) return false
      const parts = s.geometry.type === 'Polygon' ? [s.geometry.coordinates] : s.geometry.coordinates
      return !parts.some((p) => p[0].some((c) => geoDistance(c, [lon, lat]) * (180 / Math.PI) < 1))
    })
    expect(wrong.map((x) => x.slice(0, 4))).toEqual([])
  })
})

describe('your trips on the map', () => {
  it('reads the log, completed trips that are not in it, and trips ahead', () => {
    const read = readTrips(travel, TODAY)
    expect(read.trips.map((t) => [t.name, t.ahead])).toEqual([
      ['Spring Island Cruise', true],
      ['One day', true],
      ['Boston Weekend', false],
      ['Summer 2022 Islands', false],
      ['Lakes Trip', false],
    ])
    expect(read.been).toBe(4) // Milwaukee, Duluth, Oranjestad, Boston: not home, and not what's ahead
    expect(beenWords(read)).toBe('4 places since 2020')
    expect(read.homeStop.state).toBe('Ohio')
    const milwaukee = read.places.find((p) => p.name === 'Milwaukee')
    expect(milwaukee.visits.map((v) => v.when)).toEqual(['Jul 2022', 'Mar 2020'])
    expect(milwaukee.experiences.map((e) => e.name)).toEqual(['Lakefront walk'])
    expect(read.places.find((p) => p.name === 'Oranjestad')).toBeTruthy()
    expect(read.trips[3].places).toHaveLength(2)
    expect(read.trips[3].places[0]).toContain('milwaukee') // by day, when the days are known
  })
  it('uses a ship’s stops before the words in Destination', () => {
    const t = normalizeTravel({ trips: [{ id: 's', name: 'Sailing', status: 'booked', startDate: '2026-08-01', endDate: '2026-08-04', destination: 'Somewhere', voyage: { stops: { '2026-08-03': { place: 'Nassau' }, '2026-08-02': { place: 'Key West' } } } }] })
    expect(readTrips(t, TODAY).places.map((p) => p.name)).toEqual(['Key West', 'Nassau'])
  })
  it('places them, and lists what it cannot place', () => {
    const all = placeAll(readTrips(travel, TODAY), travel.atlas, atlas)
    expect(all.lost.map((p) => p.name)).toEqual(['Nowhereville'])
    expect(all.home).toMatchObject({ name: 'Ohio', rough: true })
    const lost = all.lost[0]
    const saved = setPin(setHome(travel.atlas, { name: 'Dayton', at: [-84.19, 39.76] }), lost.key, [-60, 13])
    const again = placeAll(readTrips(travel, TODAY), saved, atlas)
    expect(again.lost).toEqual([])
    expect(again.home).toEqual({ name: 'Dayton', at: [-84.19, 39.76], rough: false })
  })
  it('has nothing on it before the first trip', () => {
    const read = readTrips(emptyTravel(), TODAY)
    expect(read).toMatchObject({ places: [], trips: [], been: 0, since: '' })
    expect(placeAll(read, emptyTravel().atlas, atlas).home).toBeNull()
    expect(yearLine(read.trips)).toBeNull()
  })
  it('slides back through the years', () => {
    const all = placeAll(readTrips(travel, TODAY), travel.atlas, atlas)
    const line = yearLine(all.trips)
    expect([line.years[0], line.years.at(-1)]).toEqual([2020, 2024])
    expect(monthAt(line, line.to)).toBeNull()
    const then = upTo(all, monthAt(line, line.stops[0].at))
    expect(then.trips.map((t) => t.name)).toEqual(['Lakes Trip'])
    expect(then.places.map((p) => p.name).sort()).toEqual(['Duluth', 'Milwaukee'])
    expect(then.places.every((p) => p.visits.length === 1 && !p.next.length)).toBe(true)
    expect(upTo(all, null).trips).toHaveLength(5)
  })
  it('joins a trip’s places from home and back', () => {
    const at = new Map([['a', [0, 0]], ['b', [1, 1]]]) // prettier-ignore
    expect(tripLine({ places: ['a', 'b', 'c'] }, at, { at: [5, 5] })).toEqual([[5, 5], [0, 0], [1, 1], [5, 5]])
    expect(tripLine({ places: ['a'] }, at, null)).toEqual([])
  })
  it('colours the states and countries you have been to', () => {
    const { states, countries } = visited(travel, readTrips(travel, TODAY).places)
    expect([...states].sort()).toEqual(['minnesota', 'wisconsin'])
    expect([...countries]).toEqual(['aruba'])
  })
  it('leaves the month out of a trip’s name, unless that is all of it', () => {
    expect(shortTrip('March 2020 Lakes Trip')).toBe('Lakes Trip')
    expect(shortTrip('Mayfair 2020')).toBe('Mayfair 2020')
    expect(shortTrip('May 2020')).toBe('May 2020')
  })
})

describe('what is saved', () => {
  it('keeps only real positions', () => {
    expect(normalizeAtlas(null)).toEqual({ home: null, pins: {} })
    expect(normalizeAtlas({ home: { name: 'X', at: [200, 0] }, pins: { a: { at: [1, 2] }, b: { at: ['1', 2] }, c: null } })).toEqual({ home: null, pins: { a: { at: [1, 2] } } })
    expect(normalizeTravel({ atlas: { home: { name: ' Dayton ', at: [-84.19123, 39.76] } } }).atlas.home).toEqual({ name: 'Dayton', at: [-84.191, 39.76] })
  })
})

describe('looking at the globe', () => {
  const size = { w: 760, h: 520 }
  it('opens close in on your part of the world, with every place in sight', () => {
    const spots = [[-87.9, 43], [-92.1, 46.8], [-70, 12.5], [-71, 42.3]] // prettier-ignore
    for (const s of [size, { w: 340, h: 340 }]) {
      const v = viewOf(spots, s)
      expect(v.zoom).toBeGreaterThan(1.8)
      const p = projectionFor(v, s)
      for (const at of spots) {
        const [x, y] = p(at)
        expect(facing(v, at) && x > 0 && x < s.w && y > 0 && y < s.h).toBe(true)
      }
    }
    expect(viewOf([], size).zoom).toBe(1)
    expect(viewOf([[0, 0], [170, 0]], size).zoom).toBe(1) // prettier-ignore
  })
  it('works across the date line', () => {
    const v = viewOf([[178, -18], [-172, -14]], size) // prettier-ignore
    expect(Math.abs(v.lon)).toBeGreaterThan(170)
    expect(v.zoom).toBeGreaterThan(3)
  })
  it('keeps the spot under your finger while you drag', () => {
    const v = { lon: -90, lat: 30, zoom: 3 }
    const at = spotAt(v, size, [380, 260])
    const [x, y] = projectionFor(dragged(v, 40, -30, size), size)(at)
    expect(Math.hypot(x - 420, y - 230)).toBeLessThan(6)
    expect(spotAt({ lon: 0, lat: 0, zoom: 1 }, size, [5, 5])).toBeNull() // off the globe
  })
  it('stays between the whole globe and close up', () => {
    expect(cleanView({ lon: 190, lat: 99, zoom: 0.2 })).toEqual({ lon: -170, lat: 85, zoom: 1 })
    expect(between({ lon: 170, lat: 0, zoom: 1 }, { lon: -170, lat: 0, zoom: 4 }, 0.5)).toEqual({ lon: -180, lat: 0, zoom: 2 })
  })
  it('never lays one name over another, a dot or a button', () => {
    const pins = [0, 1, 2, 3, 4, 5].map((i) => ({ id: `p${i}`, x: 100 + i * 6, y: 100, r: 6, w: 60, h: 14 }))
    const sides = placeNames(pins, size)
    expect(Object.values(sides).filter(Boolean).length).toBeGreaterThan(1)
    expect(Object.values(sides)).toContain('')
    expect(placeNames([pins[0]], size)).toEqual({ p0: 'right' })
    expect(placeNames([pins[0]], size, [[105, 80, 200, 120]])).toEqual({ p0: 'left' })
  })
})
