import { describe, expect, it } from 'vitest'
import { healthLine, readingLine } from './homeLife'
import { normalizeBooks } from './books'
import { normalizeEntry } from './health'

const T = '2026-12-24' // a Thursday
const books = (...items) => normalizeBooks({ items: items.map((b, i) => ({ id: `b${i}`, ...b })) })
const health = (...entries) => ({ entries: entries.map(normalizeEntry) })

describe('Home: the reading line (Step 212)', () => {
  it('shows the book you are furthest into', () => {
    expect(readingLine(books({ title: 'A', status: 'reading', progress: 10 }, { title: 'B', status: 'reading', progress: 62 }, { title: 'C', status: 'want' }))).toEqual({ title: 'B', value: '62%' })
    expect(readingLine(books({ title: 'A', status: 'reading' }))).toEqual({ title: 'A', value: null })
  })

  it('is left out when no book is being read', () => {
    expect(readingLine(books({ title: 'A', status: 'finished' }, { title: 'C', status: 'want' }))).toBe(null)
    expect(readingLine(null)).toBe(null)
  })
})

describe('Home: the health line (Step 212)', () => {
  it('shows two things from the latest entry, and never your weight', () => {
    const h = health({ date: '2026-12-23', energy: 4 }, { date: T, bedtime: '23:00', wake: '06:15', energy: 7, weight: 170, pushups: 30 })
    expect(healthLine(h, T)).toEqual({ day: 'today', value: '7h 15m sleep · Energy 7' })
    expect(healthLine(health({ date: '2026-12-23', weight: 170 }), T)).toEqual({ day: 'yesterday', value: 'Logged' })
    expect(healthLine(health({ date: '2026-12-21', workoutDone: true }), T)).toEqual({ day: 'Monday', value: 'Workout done' })
  })

  it('is left out after a week, for later dates, and with no entries', () => {
    expect(healthLine(health({ date: '2026-12-18', energy: 5 }), T)?.day).toBe('Friday')
    expect(healthLine(health({ date: '2026-12-17', energy: 5 }), T)).toBe(null)
    expect(healthLine(health({ date: '2026-12-25', energy: 5 }), T)).toBe(null)
    expect(healthLine(null, T)).toBe(null)
  })
})
