import { describe, expect, it } from 'vitest'
import { freezeYear, hasReflection, normalizeYearReviews, reviewReadyYear, reviewYear, reviewYears, saveReflection, setReflection, shownSix, yearReview, yearsToFreeze } from './yearReview'
import { SCHEMA_VERSION, emptyData, normalizeData } from './storage'

const today = '2026-12-16'
const tx = (date, amount, extra = {}) => ({ id: date + amount, date, amount, type: amount > 0 ? 'income' : 'expense', category: 'Groceries', account: 'Card A', ...extra })

function sample() {
  const d = emptyData()
  d.budget = {
    ...d.budget,
    transactions: [
      tx('2026-01-05', 3000),
      tx('2026-01-09', -500),
      tx('2026-02-05', 3000),
      tx('2026-02-10', -3500, { category: 'Rent' }),
      tx('2026-02-11', 40, { type: 'expense', back: true }),
      tx('2026-03-01', -200, { type: 'transfer' }),
      tx('2025-06-01', 2000),
      tx('2025-06-02', -1000),
    ],
    netWorth: { history: [
      { month: 'Jan 2026', assets: 10000, liabilities: 8000, netWorth: 2000 },
      { month: 'Nov 2026', assets: 13000, liabilities: 6500, netWorth: 6500 },
    ] },
  }
  d.tasks = [
    { id: 't1', title: 'A', completed: true, completedAt: '2026-03-04T12:00:00' },
    { id: 't2', title: 'B', completed: true, completedAt: '2026-03-08T12:00:00' },
    { id: 't3', title: 'C', completed: true, completedAt: '2025-05-08T12:00:00' },
    { id: 't4', title: 'D', completed: false, completedAt: null },
  ]
  d.habits = [{ id: 'h', name: 'Walk', period: 'day', target: 1, log: { '2026-04-01': 1, '2026-04-02': 1, '2026-04-03': 1, '2026-04-05': 1 } }]
  d.books = { goals: {}, items: [
    { id: 'b1', title: 'Old Sea', status: 'finished', finishedOn: '2026-02-01', rating: 4 },
    { id: 'b2', title: 'Blue Hill', status: 'finished', finishedOn: '2026-07-01', rating: 5 },
    { id: 'b3', title: 'Later', status: 'reading', finishedOn: null },
  ] }
  d.travel = {
    ...d.travel,
    stops: [
      { id: 's0', trip: 'Old trip', city: 'Austin', state: 'Texas', country: 'United States', start: '2024-05', rating: 8 },
      { id: 's1', trip: 'Spring trip', city: 'Dallas', state: 'Texas', country: 'United States', start: '2026-04', rating: 7 },
      { id: 's2', trip: 'Spring trip', city: 'Denver', state: 'Colorado', country: 'United States', start: '2026-04', rating: 9 },
      { id: 's3', trip: 'Cruise', city: 'Nassau', state: '', country: 'Bahamas', start: '2026-09-02', rating: null },
    ],
    bucket: [{ id: 'g', title: 'Zip line', status: 'done', doneOn: '2026-05-01' }],
    experiences: [{ id: 'e', name: 'Sunset tour', date: '2026-09-03' }],
  }
  d.health = { entries: [
    { date: '2026-05-01', bedtime: '23:00', wake: '07:00', workoutDone: true },
    { date: '2026-05-02', bedtime: '22:00', wake: '07:00', runMiles: 2 },
  ], workout: { enabled: false, days: [] } }
  // Saved by the Learning section, which was removed: it no longer counts for anything.
  d.learning = { subjects: [{ id: 'sub', name: 'Anatomy' }], sessions: [{ id: 'x', subjectId: 'sub', date: '2023-06-01', minutes: 90 }] }
  return d
}

describe('reviewYear', () => {
  const r = reviewYear(sample(), 2026, today)
  it('adds up money from transactions, leaving out transfers and taking off money back', () => {
    expect(r.money.income).toBe(6000)
    expect(r.money.spent).toBe(3960)
    expect(r.money.kept).toBe(2040)
    expect(r.money.best).toEqual({ name: 'Jan', kept: 2500 })
    expect(r.money.topCategory).toEqual({ name: 'Rent', amount: 3500 })
    expect(r.money.months[1].kept).toBe(-460)
  })
  it('works out net worth growth and debt paid from check-ins', () => {
    expect(r.money.netWorthChange).toBe(4500)
    expect(r.money.debtPaid).toBe(1500)
  })
  it('counts tasks, the busiest month and the longest habit run', () => {
    expect(r.planner.tasksDone).toBe(2)
    expect(r.planner.busiestMonth).toBe('Mar')
    expect(r.planner.longestStreak).toEqual({ name: 'Walk', days: 3 })
    expect(r.planner.mostKeptHabit).toEqual({ name: 'Walk', days: 4 })
  })
  it('counts trips, new states and countries (not ones seen in earlier years)', () => {
    expect(r.travel.trips).toBe(2)
    expect(r.travel.newStates).toBe(1)
    expect(r.travel.newCountries).toBe(1)
    expect(r.travel.goalsDone).toBe(1)
    expect(r.travel.experiences).toBe(1)
    expect(r.travel.topStop).toEqual({ name: 'Denver', rating: 9 })
  })
  it('counts books, sleep and workouts, and nothing from the removed Learning section', () => {
    expect(Object.keys(r.growth).sort()).toEqual(['avgSleep', 'booksFinished', 'favouriteBook', 'has', 'workouts'])
    expect(r.growth.booksFinished).toBe(2)
    expect(r.growth.favouriteBook).toEqual({ title: 'Blue Hill', rating: 5 })
    expect(r.growth.avgSleep).toBe(8.5)
    expect(r.growth.workouts).toBe(2)
  })
  it('is empty for a year with nothing', () => {
    expect(reviewYear(sample(), 2019, today).has).toBe(false)
  })
})

describe('yearReview', () => {
  it('compares the six numbers with last year', () => {
    const y = yearReview(sample(), 2026, today)
    expect(y.last).not.toBeNull()
    expect(y.six.find((s) => s.key === 'kept')).toMatchObject({ value: 2040, change: 1040 })
    expect(y.six.find((s) => s.key === 'tasks')).toMatchObject({ value: 2, change: 1 })
    expect(y.six.map((s) => s.key)).toEqual(['kept', 'worth', 'tasks', 'trips', 'books', 'workouts'])
    expect(y.six.find((s) => s.key === 'workouts')).toMatchObject({ value: 2, label: 'workouts logged' })
  })
  it('shows a year frozen with the old study figure without it, with the workouts the copy holds', () => {
    const live = yearReview(sample(), 2026, today)
    expect(shownSix(live)).toEqual(live.six)
    const old = JSON.parse(JSON.stringify(live))
    old.six = [...old.six.filter((s) => s.key !== 'workouts'), { key: 'study', label: 'hours studied', kind: 'count', value: 12.5, change: 2 }]
    old.now.growth = { ...old.now.growth, studyHours: 12.5, cardsReviewed: 40, examsPassed: 1, topSubject: { name: 'Anatomy', hours: 9 } }
    const before = JSON.stringify(old)
    const six = shownSix(old)
    expect(six.map((s) => s.key)).toEqual(['kept', 'worth', 'tasks', 'trips', 'books', 'workouts'])
    expect(six.at(-1)).toMatchObject({ value: 2, kind: 'count' })
    expect(JSON.stringify(old)).toBe(before) // the saved copy is not changed
    // It still loads from saved data as it was.
    const d = normalizeData({ ...emptyData(), yearReviews: { 2025: { frozen: { at: '2026-01-15T12:00:00.000Z', review: old } } } })
    expect(JSON.stringify(d.yearReviews['2025'].frozen.review)).toBe(before)
    expect(shownSix(null)).toEqual([])
  })
  it('has no changes when last year is empty', () => {
    const y = yearReview(sample(), 2024, today)
    expect(y.last).toBeNull()
    expect(y.six.every((s) => s.change === null)).toBe(true)
  })
  it('only compares areas that had data last year', () => {
    const y = yearReview(sample(), 2025, today)
    expect(y.last).not.toBeNull()
    expect(y.six.find((s) => s.key === 'kept').change).toBeNull()
    expect(y.six.find((s) => s.key === 'trips').change).toBe(-1)
  })
  it('lists years with data, newest first', () => {
    expect(reviewYears(sample(), today)).toEqual([2026, 2025, 2024])
  })
})

describe('reviewReadyYear', () => {
  it('shows from Dec 15 to Jan 15', () => {
    expect(reviewReadyYear('2026-12-14')).toBeNull()
    expect(reviewReadyYear('2026-12-15')).toBe(2026)
    expect(reviewReadyYear('2027-01-15')).toBe(2026)
    expect(reviewReadyYear('2027-01-16')).toBeNull()
  })
})

describe('reflection', () => {
  it('saves and cleans, dropping empty years', () => {
    let r = setReflection({}, 2026, 'highlights', 'A good year', new Date('2026-12-16T10:00:00Z'))
    expect(r['2026']).toMatchObject({ highlights: 'A good year', lessons: '', goals: '' })
    r = setReflection(r, 2026, 'highlights', '')
    expect(r).toEqual({})
    expect(setReflection({}, 2026, 'bogus', 'x')).toEqual({})
    expect(normalizeYearReviews({ abc: { highlights: 'x' }, 2025: 'no' })).toEqual({})
  })
  it('is kept in saved data', () => {
    const d = normalizeData({ ...emptyData(), yearReviews: { 2026: { goals: 'Run a 10k' } } })
    expect(d.yearReviews['2026'].goals).toBe('Run a 10k')
    expect(d.version).toBe(SCHEMA_VERSION)
  })
})

describe('Batch 1 (items 16 and 17)', () => {
  it('saves all three reflection boxes at once', () => {
    const r = saveReflection({}, 2026, { highlights: 'A', lessons: '', goals: 'C' })
    expect(r['2026']).toMatchObject({ highlights: 'A', lessons: '', goals: 'C' })
    expect(hasReflection(r['2026'])).toBe(true)
    expect(saveReflection(r, 2026, { highlights: '', lessons: '', goals: '' })['2026']).toBeUndefined()
  })
  it('freezes finished years from Jan 15 of the next year and keeps the copy', () => {
    expect(yearsToFreeze({}, [2026, 2025, 2024], '2026-12-16')).toEqual([2025, 2024])
    expect(yearsToFreeze({}, [2026, 2025], '2026-01-10')).toEqual([])
    expect(yearsToFreeze({}, [2026, 2025], '2026-01-15')).toEqual([2025])
    const d = sample()
    const review = yearReview(d, 2025, today)
    const frozen = freezeYear({ 2025: { highlights: 'Kept', lessons: '', goals: '' } }, 2025, review, new Date('2026-01-15T12:00:00Z'))
    expect(frozen['2025'].highlights).toBe('Kept')
    expect(frozen['2025'].frozen.at).toBe('2026-01-15T12:00:00.000Z')
    expect(frozen['2025'].frozen.review.six).toEqual(review.six)
    expect(yearsToFreeze(frozen, [2026, 2025], '2026-12-16')).toEqual([])
    // A frozen year with no words is still kept; text changes don't lose the copy.
    const only = normalizeYearReviews({ 2024: { frozen: frozen['2025'].frozen } })
    expect(only['2024'].frozen.review.year).toBe(2025)
    expect(setReflection(frozen, 2025, 'lessons', 'More')['2025'].frozen).toBeTruthy()
  })
})
