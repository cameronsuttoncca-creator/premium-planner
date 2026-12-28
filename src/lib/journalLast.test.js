import { describe, expect, it } from 'vitest'
import { dayWords, fromTo, inWords, monthOf, nameOn, needle, passport, scoreChart, strings, studyRoad, twoPages, viewOf, yearAhead, yearWords } from './journalLast'
import { newAirforce } from './airforce'
import { overview } from './airforce/overview'
import { finishItem, schedule } from './airforce/schedule'
import { pastFigures, tripDates } from './tripText'

const stop = (m) => ({ trip: 'T', city: '', destination: '', state: '', country: 'United States', start: '', end: '', rating: null, ...m })

describe('the last chapters’ drawings', () => {
  it('points a gauge’s needle between its two ends', () => {
    expect([needle(0), needle(50), needle(100), needle(140), needle(undefined)]).toEqual([-125, 0, 125, 125, -125])
  })
  it('winds the road back and forth, four stops to a row', () => {
    const chapters = [1, 2, 3, 4, 5].map((n) => ({ n, title: `Chapter ${n}` }))
    const items = chapters.map((c) => ({ id: `ch${c.n}`, chapter: c.n }))
    const { rows, stops } = studyRoad(chapters, [], items, {})
    expect(rows).toBe(2)
    expect(stops.map((s) => s.x)).toEqual([12.5, 37.5, 62.5, 87.5, 87.5])
    expect(stops[4].y).toBeLessThan(stops[0].y)
    expect(stops[0]).toMatchObject({ id: 'ch1', title: 'Chapter 1' })
    for (const s of stops) expect(s.y > 0 && s.y < 100).toBe(true)
  })
  it('has no score chart without a score', () => {
    expect(scoreChart({ sessions: [], scores: [] })).toBe(null)
  })
  it('writes a year in words when it reads that way', () => {
    expect([2026, 2030, 2000, 1999, 'x'].map(yearWords)).toEqual(['Twenty twenty-six', 'Twenty thirty', '2000', 'Nineteen ninety-nine', 'x'])
  })
  it('hangs three moments to a string, whatever their year, and marks where each year begins', () => {
    const year = (y, n) => ({ year: y, events: Array.from({ length: n }, (_, i) => ({ id: `${y}-${i}` })) })
    const rows = strings([year(2026, 4), year(2025, 1), year(2022, 2)])
    expect(rows.map((r) => r.length)).toEqual([3, 3, 1])
    expect(rows.flat().filter((e) => e.first).map((e) => e.id)).toEqual(['2026-0', '2025-0', '2022-0'])
    expect(strings([])).toEqual([])
  })
  it('leaves the month and year out of a name when the card has them', () => {
    expect(nameOn('March 2022 Miami & Caribbean Cruise', '2022-03')).toBe('Miami & Caribbean Cruise')
    expect(nameOn('August 2026 Miami', '2026-08-27')).toBe('Miami')
    for (const same of ['March 2022 Miami', 'March 2021', 'Class of 2021 party']) expect(nameOn(same, '2021-03-02')).toBe(same)
  })
})

describe('Travels', () => {
  it('picks a picture by the words, a city when none fits', () => {
    expect([['Utah'], ['Lake cabin', 'Kentucky'], ['Nashville', 'Tennessee'], ['Denver'], ['Key West'], ['Chicago', ''], []].map((w) => viewOf(...w))).toEqual(['desert', 'lake', 'music', 'mountain', 'beach', 'city', 'city'])
  })
  it('stamps the passport newest first, with where and when', () => {
    const places = { states: ['Ohio', 'Illinois', 'Massachusetts'], countries: [{ name: 'United States', continent: 'North America' }, { name: 'Canada', continent: 'North America' }, { name: 'Puerto Rico', continent: 'North America', territory: true }] }
    const list = passport(places, [stop({ state: 'Illinois', city: 'Chicago', start: '2024-10-08' }), stop({ state: 'Illinois', city: 'Peoria', start: '2020-02' }), stop({ country: 'Canada', city: 'Toronto', start: '2025-08' })])
    expect(list.map((p) => [p.name, p.when, p.line])).toEqual([
      ['Canada', 'August 2025', 'Toronto'],
      ['Illinois', 'October 2024', 'Chicago'],
      ['Puerto Rico', '', 'Territory'],
      ['Ohio', '', ''],
      ['Massachusetts', '', ''],
    ])
    expect(list.filter((p) => p.name.length > 8).every((p) => ['oval', 'box'].includes(p.shape))).toBe(true)
  })
  it('cuts the days in two pages of about the same height', () => {
    expect(twoPages([1, 2, 3, 4])).toEqual([[1, 2], [3, 4]])
    expect(twoPages([1, 2, 3, 4], () => 1, 2)).toEqual([[1], [2, 3, 4]])
    expect(twoPages([9, 1, 1, 1], (n) => n)).toEqual([[9], [1, 1, 1]])
    expect(twoPages([])).toEqual([[], []])
  })
  it('names days, months and a flight’s two ends', () => {
    expect([1, 12, 25, 0, 140].map(dayWords)).toEqual(['Day one', 'Day twelve', 'Day twenty-five', 'Day 0', 'Day 140'])
    expect([monthOf('2026-07'), monthOf('2026-07-06'), monthOf('')]).toEqual(['July 2026', 'July 2026', ''])
    expect(['CMH → SLC', 'Columbus to Denver', 'CMH-SLC', 'Delta 2207', 'A - B - C'].map(fromTo)).toEqual([['CMH', 'SLC'], ['Columbus', 'Denver'], null, null, null])
  })
})

describe('the year ahead', () => {
  it('has twelve months from this one, each day with its dates', () => {
    const year = yearAhead([{ id: 'a', date: '2026-12-31', endDate: '2027-01-02' }, { id: 'b', date: null }], '2026-12-28')
    expect(year.map((m) => m.label)).toEqual(['Dec', 'Jan 2027', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov'])
    expect(year[2].days).toHaveLength(28)
    expect(year[1].from).toBe(6) // 1 January 2027 is a Friday
    expect(year.flatMap((m) => m.days).filter((d) => d.items.length).map((d) => d.key)).toEqual(['2026-12-31', '2027-01-01', '2027-01-02'])
  })
})

describe('figures two looks share', () => {
  it('counts the Air Force plan the same way for the gauges and the Overview', () => {
    const today = '2027-02-01'
    const fresh = { ...newAirforce(), start: today, base: { pushups: 20, situps: 20 } }
    const before = overview(fresh, schedule(fresh, today), today)
    expect(before).toMatchObject({ total: 0, allPct: 0, chapters: 0 })
    expect(before.all).toBe(before.studyAll + before.workoutsAll)
    const af = finishItem(fresh, 'ch01', today)
    const after = overview(af, schedule(af, today), today)
    expect([after.studyDone, after.chapters, after.total]).toEqual([1, 1, 1])
  })
  it('says what a finished trip came to', () => {
    const trip = { id: 't', name: 'Chicago', destination: 'Chicago', startDate: '2026-10-08', endDate: '2026-10-11', status: 'completed', budget: 500, finalCost: 486, costs: [], excursions: [], itinerary: null, notes: '' }
    const spend = { transactions: [], trips: [trip] }
    expect(pastFigures(trip, spend)).toMatchObject({ items: 0, spent: 486, note: 'final cost', left: 14 })
    expect(pastFigures({ ...trip, budget: null }, spend).left).toBe(null)
    expect(pastFigures({ ...trip, finalCost: null }, spend).note).toBe('estimated')
    expect(tripDates(trip)).toBe('Oct 8 – 11, 2026')
  })
})

describe('numbers in words', () => {
  it('writes small ones out', () => {
    expect([0, 1, 7, 12, 13, 32].map(inWords)).toEqual(['none', 'one', 'seven', 'twelve', '13', '32'])
  })
})
