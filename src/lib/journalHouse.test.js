import { describe, expect, it } from 'vitest'
import { inWords, milesByWeek, nextWorkout, panBits, plannedRecipes, servingsOf, shelfWords, spinesOf, starCounts, weekDinners, weightTape } from './journalHouse'
import { DAYS, MEALS } from './recipes'

const book = (id, title, finishedOn, rating = null) => ({ id, title, status: finishedOn ? 'finished' : 'want', finishedOn, rating })

describe('the shelf', () => {
  it('writes the headline', () => {
    expect(inWords(9)).toBe('Nine')
    expect(inWords(31)).toBe('31')
    expect(shelfWords({ done: 9, goal: 12 })).toBe('Nine of twelve')
    expect(shelfWords({ done: 1, goal: null })).toBe('One book read')
    expect(shelfWords({ done: 0, goal: null })).toBe('The first shelf')
  })
  it('stands this year’s books oldest first, with a gap for each one to go', () => {
    const books = [book('b', 'Dune', '2026-10-20'), book('a', 'Shoe Dog', '2026-02-15'), book('c', 'Old', '2025-02-15'), book('d', 'Wanted', null)]
    const { spines, gaps } = spinesOf(books, '2026', 5)
    expect(spines.map((s) => s.book.id)).toEqual(['a', 'b'])
    expect(gaps).toBe(3)
    expect(spinesOf(books, '2026', 5).spines).toEqual(spines) // the same book, the same spine
    expect(spinesOf(books, '2026', null).gaps).toBe(0)
  })
  it('keeps to one shelf’s worth of places', () => {
    const many = Array.from({ length: 40 }, (_, i) => book(`m${i}`, `Book ${i}`, '2026-03-01'))
    expect(spinesOf(many, '2026', 60)).toMatchObject({ gaps: 0 })
    expect(spinesOf(many, '2026', 60).spines).toHaveLength(32)
    expect(spinesOf(many.slice(0, 5), '2026', 100).gaps).toBe(27)
  })
  it('counts the stars down to the lowest one given', () => {
    expect(starCounts([book('a', 'A', '2026-01-01', 5), book('b', 'B', '2026-01-01', 3), book('c', 'C', '2026-01-01')])).toEqual([
      { stars: 5, count: 1 },
      { stars: 4, count: 0 },
      { stars: 3, count: 1 },
    ])
    expect(starCounts([book('c', 'C', '2026-01-01')])).toEqual([])
  })
})

describe('the kitchen', () => {
  it('draws what the recipe names, each once', () => {
    expect(panBits(['2 lb ground beef', '1 lb beef', '2 cans black beans', 'Salt']).map((b) => b.shape)).toEqual(['bean', 'bean'])
    expect(panBits(['Salt'])).toEqual([])
  })
  it('reads one plain number of servings, and no ranges', () => {
    expect(servingsOf('6')).toBe(6)
    expect(servingsOf('About 12 muffins')).toBe(12)
    expect(servingsOf('4-6')).toBeNull()
    expect(servingsOf('4 to 6')).toBeNull()
    expect(servingsOf('')).toBeNull()
    expect(servingsOf(null)).toBeNull()
  })
  it('lists the planned recipes once each, and the week’s dinners', () => {
    const plan = Object.fromEntries(DAYS.map((d) => [d.id, Object.fromEntries(MEALS.map((m) => [m.id, { recipeId: null, text: '' }]))]))
    const chili = { id: 'c', name: 'Chili' }
    const byId = new Map([['c', chili]])
    plan.mon.dinner = { recipeId: 'c', text: '' }
    plan.sat.dinner = { recipeId: 'c', text: '' }
    plan.sat.lunch = { recipeId: 'c', text: '' }
    plan.tue.dinner = { recipeId: null, text: 'Out' }
    expect(plannedRecipes(plan, byId)).toEqual([{ recipe: chili, when: 'Sat lunch; Mon and Sat dinner' }])
    const week = weekDinners(plan, byId, '2026-12-26') // a Saturday
    expect(week.map((d) => d.text)).toEqual(['Chili', 'Out', '', '', '', 'Chili', ''])
    expect(week.filter((d) => d.today).map((d) => d.label)).toEqual(['Sat'])
  })
})

describe('health', () => {
  it('puts the latest weight in the middle of the tape', () => {
    const tape = weightTape([{ date: '2026-12-20', weight: 178 }, { date: '2026-01-04', weight: 186 }, { date: '2026-12-22', weight: null }], '2026-12-26')
    expect(tape).toMatchObject({ latest: 178, first: 186, firstOn: '2026-01-04', at: 50 })
    expect(tape.marks).toEqual([174, 175, 176, 177, 178, 179, 180, 181, 182])
    expect(weightTape([{ date: '2026-12-20', weight: 178 }], '2026-12-26').first).toBeNull()
    expect(weightTape([], '2026-12-26')).toBeNull()
  })
  it('adds up the miles of each week, Monday first', () => {
    const weeks = milesByWeek([{ date: '2026-12-21', runMiles: 2 }, { date: '2026-12-26', runMiles: 3.1 }, { date: '2026-12-20', runMiles: 4 }], '2026-12-26')
    expect(weeks).toHaveLength(8)
    expect(weeks.slice(-2)).toEqual([{ week: '2026-12-14', miles: 4, now: false }, { week: '2026-12-21', miles: 5.1, now: true }])
    expect(milesByWeek([{ date: '2026-12-21', runMiles: null }], '2026-12-26')).toEqual([])
  })
  it('finds the next workout after today, past the rest days', () => {
    const day = (title) => ({ title, run: '', exercises: title === 'Rest' ? [] : ['Squat'] })
    const workout = { enabled: true, days: ['Run', 'Push', 'Rest', 'Run', 'Pull', 'Legs', 'Rest'].map(day) }
    expect(nextWorkout(workout, '2026-12-26')).toMatchObject({ date: '2026-12-28', day: { title: 'Run' } })
    expect(nextWorkout({ ...workout, enabled: false }, '2026-12-26')).toBeNull()
  })
})
