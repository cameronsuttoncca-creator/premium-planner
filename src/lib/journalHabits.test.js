import { describe, expect, it } from 'vitest'
import { bookShelf, monthDays, monthEnergy, monthSleep, sleepScale } from './journalHabits'

const e = (date, more) => ({ date, bedtime: null, wake: null, energy: null, ...more })

describe('the Journal look’s Habits page', () => {
  it('lists every day of a month', () => {
    expect(monthDays('2026-12')).toHaveLength(31)
    expect(monthDays('2028-02').at(-1)).toBe('2028-02-29')
  })
  it('reads the month’s sleep from the Health log, oldest first', () => {
    const list = [e('2026-12-03', { bedtime: '23:00', wake: '07:00' }), e('2026-12-01', { bedtime: '00:30', wake: '06:30' }), e('2026-12-02', { bedtime: '23:00' }), e('2026-11-30', { bedtime: '22:00', wake: '08:00' })]
    const s = monthSleep(list, '2026-12')
    expect(s.nights.map((n) => [n.day, n.hours])).toEqual([[1, 6], [3, 8]])
    expect([s.average, s.last.day]).toEqual([7, 3])
    expect(monthSleep(list, '2026-10')).toBeNull()
  })
  it('keeps the chart at 6 to 9 hours unless a night falls outside', () => {
    expect(sleepScale([{ hours: 7.5 }])).toEqual({ low: 6, high: 9 })
    expect(sleepScale([{ hours: 4.25 }, { hours: 10.5 }])).toEqual({ low: 4, high: 11 })
  })
  it('lays energy out as a calendar from Monday, in five shades', () => {
    const m = monthEnergy([e('2026-12-01', { energy: 1 }), e('2026-12-02', { energy: 10 }), e('2026-12-03', { energy: 5 })], '2026-12')
    expect(m.lead).toBe(1) // December 1, 2026 is a Tuesday
    expect(m.days.slice(0, 4).map((d) => d.level)).toEqual([1, 5, 3, null])
    expect(m.logged).toBe(3)
  })
  it('puts a book on the shelf for each one in the goal', () => {
    expect(bookShelf(2, 12).filter(Boolean)).toHaveLength(2)
    expect(bookShelf(2, 12)).toHaveLength(12)
    expect(bookShelf(14, 12)).toHaveLength(14)
    expect(bookShelf(0, null)).toHaveLength(12)
    expect(bookShelf(50, 100)).toHaveLength(60)
    expect(bookShelf(50, 100).filter(Boolean)).toHaveLength(30)
  })
})
