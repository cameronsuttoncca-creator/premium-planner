// Speed with years of data (Step 221): these count the work done instead of timing it, so a slow
// computer can't fail them. Run with: npm test

import { describe, expect, it } from 'vitest'
import { chargeAlerts } from './chargeAlerts'
import { addDays, daysBetween } from './dates'
import { habitStreak, totalBetween } from './habits'

const T = '2026-12-24'

describe('habit streaks', () => {
  it('never go through the whole log, however long the streak', () => {
    const days = Object.fromEntries(Array.from({ length: 1400 }, (_, i) => [addDays(T, -i), 1]))
    let whole = 0
    const log = new Proxy(days, { ownKeys: (t) => (whole++, Reflect.ownKeys(t)) })
    const createdAt = '2020-01-01T00:00:00Z'
    expect(habitStreak({ period: 'day', target: 1, log, createdAt }, T)).toBe(1400)
    expect(habitStreak({ period: 'week', target: 4, log, createdAt }, T)).toBe(200) // this week so far, and 199 whole ones
    expect(habitStreak({ period: 'month', target: 20, log, createdAt }, T)).toBe(46)
    expect(whole).toBe(0)
  })
  it('add up amounts the same whichever was logged first', () => {
    const log = { '2026-12-23': 0.3, '2026-12-22': 0.2, '2026-12-21': 0.1, '2026-10-01': 5 }
    expect(totalBetween({ log }, '2026-12-21', '2026-12-27')).toBe(0.6)
    expect(totalBetween({ log }, '2026-01-01', '2026-12-31')).toBe(5.6)
    expect(totalBetween({ log }, '2026-12-20', '2026-12-20')).toBe(0)
  })
})

describe('charge alerts', () => {
  it('still finds the odd one at a place with years of visits', () => {
    const transactions = Array.from({ length: 900 }, (_, i) => ({ id: `t${i}`, date: addDays(T, -i), description: 'Corner Cafe', amount: i === 4 ? -80 : -(18 + (i % 7)), type: 'expense', account: 'Card', category: 'Food', origin: 'manual' }))
    const { alerts } = chargeAlerts({ transactions, categories: [] }, [], T)
    expect(alerts.map((a) => [a.kind, a.date])).toEqual([['odd', addDays(T, -4)]])
  })
})

describe('counting days', () => {
  it('is right over leap days, year ends and clock changes', () => {
    expect([addDays('2028-02-28', 1), addDays('2027-02-28', 1), addDays('2026-12-31', 1), addDays('2026-03-08', 1), addDays('2026-11-01', -1)]).toEqual(['2028-02-29', '2027-03-01', '2027-01-01', '2026-03-09', '2026-10-31'])
    expect([daysBetween('2026-03-07', '2026-03-09'), daysBetween('2026-10-31', '2026-11-02'), daysBetween('2027-01-01', '2026-01-01')]).toEqual([2, 2, -365])
  })
})
