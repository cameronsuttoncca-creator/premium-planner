import { describe, expect, it } from 'vitest'
import {
  addExperience,
  addStop,
  deleteStop,
  editExperience,
  experienceChips,
  filterExperiences,
  goBack,
  tripWhen,
  journal,
  logFigures,
  normalizeStop,
  placePage,
  whenLabel,
  whereLabel,
  EXPERIENCE_KINDS,
  experienceTrips,
  journalDraft,
  addTripToLog,
  normalizeExperience,
} from './travelLog'
import { applyTravelImport, emptyTravel, normalizeTravel, parseTravelFile, planTravelImport } from './travel'

const stops = [
  { id: 's1', trip: 'Mountain Weekend', city: 'Denver', state: 'Colorado', country: 'United States', start: '2026-03-06', rating: 8, cost: 300, type: 'Road trip', transport: 'Car' },
  { id: 's2', trip: 'Mountain Weekend', city: 'Estes Park', state: 'Colorado', country: 'United States', start: '2026-03-07', end: '2026-03-08', rating: 9, cost: 320, visitAgain: 'yes' },
  { id: 's3', trip: 'Summer Islands', city: 'Sand Cay', country: 'Bahamas', start: '2026-08', rating: 10, visitAgain: 'Yes' },
  { id: 's4', trip: 'Home state', destination: 'Test State (various)', state: 'Texas', country: 'United States', rating: 10 },
].map(normalizeStop)
const exps = [
  { id: 'e1', name: 'Park hike', trip: 'Mountain Weekend', city: 'Estes Park', state: 'Colorado', country: 'United States', category: 'Nature', rating: 9, favorite: true, recommend: 'Yes' },
  { id: 'e2', name: 'Brewery tour', trip: 'Mountain Weekend', city: 'Denver', state: 'Colorado', country: 'United States', category: 'Food', rating: 6 },
  { id: 'e3', name: 'Snorkel tour', trip: 'Summer Islands', country: 'Bahamas', category: 'Tour', rating: 10 },
]
const travel = normalizeTravel({ trips: [], bucket: [], places: {}, stops, experiences: exps })

describe('the Travel Log (Step 131)', () => {
  it('cleans stops and experiences: dates, ratings, answers', () => {
    expect(normalizeStop({ trip: 'X' })).toBe(null) // no place
    const s = normalizeStop({ trip: 'X', city: 'Y', start: '2016-03', end: '2015-01', rating: 11, visitAgain: 'MAYBE', cost: '12.5' })
    expect([s.start, s.end, s.rating, s.visitAgain, s.cost]).toEqual(['2016-03', '', null, 'maybe', 12.5])
    expect(travel.experiences.map((e) => e.recommend)).toEqual(['yes', '', ''])
    expect(emptyTravel()).toMatchObject({ stops: [], experiences: [] })
    expect([whenLabel('2016-03'), whenLabel('2016-03-05'), whenLabel('')]).toEqual(['Mar 2016', 'Mar 5, 2016', ''])
    expect([whereLabel(travel.stops[0]), whereLabel(travel.stops[2]), whereLabel(travel.stops[3])]).toEqual(['Denver, Colorado', 'Sand Cay, Bahamas', 'Test State (various), Texas'])
  })

  it('groups stops into trips, newest first and undated last, with experiences and an average rating', () => {
    const j = journal(travel.stops, travel.experiences)
    expect(j.map((t) => t.trip)).toEqual(['Summer Islands', 'Mountain Weekend', 'Home state'])
    const mw = j[1]
    expect([mw.start, mw.end, mw.year, mw.rating, mw.cost, mw.stops.length, mw.experiences.length]).toEqual(['2026-03-06', '2026-03-08', '2026', 8.5, 620, 2, 2])
    expect(mw.facts).toEqual(['Road trip', 'Car'])
  })

  it('works out the figures and the places you would go back to', () => {
    expect(logFigures(travel.stops, travel.experiences)).toMatchObject({ trips: 3, places: 4, countries: 2, states: 2, since: '2026', rating: 9.3, high: 3, experiences: 3, favorites: 1, spent: 620, costTrips: 1 })
    expect(goBack(travel.stops).map((s) => s.id)).toEqual(['s3', 's4', 's2'])
  })

  it('filters experiences by favourite and kind', () => {
    expect(experienceChips(travel.experiences).map((c) => `${c.id} ${c.count}`)).toEqual(['all 3', 'fav 1', 'kind:Food 1', 'kind:Nature 1', 'kind:Tour 1'])
    expect(filterExperiences(travel.experiences).map((e) => e.id)).toEqual(['e1', 'e3', 'e2'])
    expect(filterExperiences(travel.experiences, 'kind:Food').map((e) => e.id)).toEqual(['e2'])
  })

  it('builds a place page from stops, experiences, planned trips and bucket goals', () => {
    const t = { ...travel, trips: [{ id: 't', name: 'Back to Colorado', destination: '', status: 'booked' }], bucket: [{ id: 'b', title: 'Ski in Colorado', status: 'not-started' }] }
    const p = placePage(t, { kind: 'state', name: 'colorado' })
    expect([p.stops.length, p.experiences.length, p.trips, p.rating, p.planned.length, p.bucket.length]).toEqual([2, 2, 1, 8.5, 1, 1])
    expect(placePage(t, { kind: 'country', name: 'Bahamas' }).stops.map((s) => s.id)).toEqual(['s3'])
    const noPlace = { ...t, experiences: [...t.experiences, { id: 'e4', name: 'Pie shop', trip: 'mountain weekend', state: '', country: '' }] }
    expect(placePage(noPlace, { kind: 'state', name: 'Colorado' }).experiences.map((e) => e.id)).toEqual(['e1', 'e2', 'e4'])
    expect(placePage(noPlace, { kind: 'country', name: 'Bahamas' }).experiences.map((e) => e.id)).toEqual(['e3'])
  })

  it('adds, changes and deletes', () => {
    let t = addStop(travel, { trip: 'New', city: 'Town' })
    expect(t.stops).toHaveLength(5)
    t = deleteStop(t, t.stops[4].id)
    expect(t.stops).toHaveLength(4)
    t = addExperience(t, { name: 'Museum' })
    t = editExperience(t, 'e2', { favorite: true, name: '' }) // a blank name keeps the old one
    expect([t.experiences.length, t.experiences[1].favorite, t.experiences[1].name]).toEqual([4, false, 'Brewery tour'])
    t = editExperience(t, 'e2', { favorite: true })
    expect(t.experiences[1].favorite).toBe(true)
  })

  it('imports stops and experiences from the travel file, once', () => {
    const file = parseTravelFile(JSON.stringify({ app: 'premium-planner', kind: 'travel', stops: [stops[0], { trip: 'A', city: 'B', start: '2020-01' }], experiences: [exps[0]] }))
    expect([file.stops.length, file.experiences.length]).toEqual([2, 1])
    const empty = normalizeTravel({})
    const once = applyTravelImport(empty, planTravelImport(empty, file))
    expect([once.stops.length, once.experiences.length]).toEqual([2, 1])
    const plan = planTravelImport(once, file)
    expect([plan.log.stops.length, plan.log.experiences.length, plan.log.skip]).toEqual([0, 0, 3])
  })
})

describe('Batch 1 (items 5 and 7)', () => {
  it('lists a place you would go back to once, with its number of visits', () => {
    const stops = [
      { id: 'a', city: 'Test Beach', state: 'Florida', country: 'United States', rating: 10, visitAgain: 'yes', start: '2025-03-01' },
      { id: 'b', city: 'Test Beach', state: 'Florida', country: 'United States', rating: 9, visitAgain: 'yes', start: '2023-07-01' },
      { id: 'c', city: 'Test Hills', state: 'Ohio', country: 'United States', rating: 9, visitAgain: 'yes', start: '2024-05-01' },
    ]
    const back = goBack(stops)
    expect(back.map((s) => s.id)).toEqual(['a', 'c'])
    expect(back[0].visits).toBe(2)
  })
  it('shows a trip\'s date once', () => {
    expect(tripWhen('Spring trip Mar 2025', '2025-03-04')).toBe('Spring trip Mar 2025')
    expect(tripWhen('Beach week 2023', '2023-07-01')).toBe('Beach week 2023')
    expect(tripWhen('Family week', '2023-07-01')).toBe('Family week · Jul 2023')
    expect(tripWhen('', '2023-07-01')).toBe('Jul 2023')
  })
})

describe('Travel Log changes (Batch 2)', () => {
  it('has the kinds list, with the three new ones', () => {
    expect(EXPERIENCE_KINDS).toEqual(expect.arrayContaining(['Beach', 'Museum', 'Shopping', 'Sports & Events', 'Cruise', 'Other']))
    expect(EXPERIENCE_KINDS).not.toContain('Spa & Wellness')
  })

  it('links an experience to more than one trip, without repeats', () => {
    const e = normalizeExperience({ name: 'Ballpark', trips: ['Trip A', 'trip a', 'Trip B'], trip: 'Trip C' })
    expect([e.trips, e.trip]).toEqual([['Trip A', 'Trip B', 'Trip C'], 'Trip A'])
    expect(experienceTrips({ trip: 'Old single' })).toEqual(['Old single'])
    const t = normalizeTravel({ trips: [], bucket: [], places: {}, stops, experiences: [...exps, { id: 'e9', name: 'Ballpark', trips: ['Mountain Weekend', 'Summer Islands'] }] })
    const j = journal(t.stops, t.experiences)
    const names = (trip) => j.find((x) => x.trip === trip).experiences.map((x) => x.name)
    expect(names('Mountain Weekend')).toContain('Ballpark')
    expect(names('Summer Islands')).toContain('Ballpark')
  })

  it('offers a completed trip to the Journal once, with its activities', () => {
    const trip = { name: 'Lake Week', destination: 'Test Lake', startDate: '2026-07-01', endDate: '2026-07-05', excursions: [{ id: 'x1', name: 'Kayak tour', day: '2026-07-02' }, { id: 'x2', name: '' }] }
    const draft = journalDraft(travel, trip)
    expect(draft.stop).toMatchObject({ trip: 'Lake Week', destination: 'Test Lake', start: '2026-07-01', end: '2026-07-05' })
    expect(draft.activities.map((a) => a.name)).toEqual(['Kayak tour'])
    const next = addTripToLog(travel, draft.stop, [{ name: 'Kayak tour', date: '2026-07-02' }])
    expect(next.stops.length).toBe(travel.stops.length + 1)
    expect(next.experiences.at(-1)).toMatchObject({ name: 'Kayak tour', trip: 'Lake Week', trips: ['Lake Week'] })
    expect(journalDraft(next, trip)).toBe(null)
    expect(addTripToLog(next, draft.stop, [])).toBe(next)
    expect(journalDraft(travel, { name: 'Mountain Weekend' })).toBe(null)
  })
})
