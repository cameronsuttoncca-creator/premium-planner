import { describe, expect, it } from 'vitest'
import { lastSpendingAccount, placesFor, placesUsed, tidyPlace } from './usualPlaces'

const T = '2026-12-23'
let n = 0
const tx = (date, description, more = {}) => ({ id: `t${n++}`, date, description, type: 'expense', amount: -10, category: 'Groceries', account: 'Card A', origin: 'manual', ...more })
const budget = (transactions, list = []) => ({ transactions, accounts: { list } })
const names = (list) => list.map((p) => p.name)

describe('usual places', () => {
  it('puts the places you go most lately first, and leaves out one-off ones', () => {
    const b = budget([
      ...['2026-02-01', '2026-02-02', '2026-02-03', '2026-02-04'].map((d) => tx(d, 'Old Gym')),
      tx('2026-12-01', 'Kroger'), tx('2026-12-10', 'Kroger'), tx('2026-12-20', 'Kroger'),
      tx('2026-12-02', 'Shell'), tx('2026-12-15', 'Shell'),
      tx('2026-12-22', 'Once Only'),
      tx('2025-01-01', 'Long Ago'), tx('2025-01-02', 'Long Ago'),
    ])
    expect(names(placesFor(placesUsed(b, T)))).toEqual(['Kroger', 'Shell', 'Old Gym'])
  })

  it('remembers the category and card from the last visit, by date and then by order added', () => {
    const b = budget([
      tx('2026-12-20', 'Target', { category: 'Clothes', account: 'Card B' }),
      tx('2026-12-05', 'Target'),
      tx('2026-12-20', 'TARGET', { category: 'Household', account: '' }),
    ])
    expect(placesUsed(b, T)).toEqual([{ key: 'target', name: 'Target', category: 'Household', account: 'Card B', visits: 3 }])
  })

  it('never fills in a closed account', () => {
    const b = budget([tx('2026-12-20', 'Target', { account: 'Old Card' }), tx('2026-12-01', 'Target')], [{ name: 'old card', closed: true }])
    expect(placesUsed(b, T)[0].account).toBe('Card A')
  })

  it('ignores bills, moves, money back and money in', () => {
    const b = budget([
      tx('2026-12-20', 'Rent', { origin: 'bill' }), tx('2026-12-20', 'Power', { type: 'bill' }),
      tx('2026-12-20', 'Card payment', { type: 'transfer' }), tx('2026-12-20', 'Refund Shop', { amount: 5 }), tx('2026-12-20', 'Pay', { type: 'income', amount: 900 }),
    ])
    expect(placesUsed(b, T)).toEqual([])
  })

  it('counts a bank’s wording and yours as one place, shown the way you typed it', () => {
    const b = budget([tx('2026-12-20', 'KROGER #0423', { origin: 'bank' }), tx('2026-12-10', 'Kroger')])
    expect(placesUsed(b, T)).toMatchObject([{ name: 'Kroger', visits: 2 }])
    expect(tidyPlace('KROGER #0423')).toBe('Kroger')
    expect(tidyPlace('TEST GROCER #12')).toBe('Test Grocer')
    expect(tidyPlace("TRADER JOE'S 512")).toBe("Trader Joe's")
    expect(tidyPlace('7-Eleven')).toBe('7-Eleven')
    expect(tidyPlace('BP')).toBe('BP')
    expect(tidyPlace('#12345')).toBe('#12345')
  })

  it('finds any place while you type, and keeps the picked one in the list', () => {
    const places = placesUsed(budget([tx('2026-12-20', 'Trader Joe'), tx('2026-12-01', 'Kroger'), tx('2026-12-02', 'Kroger')]), T)
    expect(names(placesFor(places, 'jo'))).toEqual(['Trader Joe'])
    expect(names(placesFor(places, 'rade'))).toEqual([])
    expect(names(placesFor(places, 'Trader Joe'))).toEqual(['Trader Joe', 'Kroger'])
    expect(names(placesFor(places, 'Kroger'))).toEqual(['Kroger'])
  })
})

describe('the account new spending starts on', () => {
  const accounts = ['Checking', 'Card A', 'Card B']
  it('is the one you last typed spending for', () => {
    const b = budget([tx('2026-12-20', 'a', { account: 'card b' }), tx('2026-12-21', 'b', { account: 'Checking', origin: 'bank' }), tx('2026-12-21', 'c', { account: 'Checking', type: 'income', amount: 9 })])
    expect(lastSpendingAccount(b, accounts)).toBe('Card B')
    expect(lastSpendingAccount({ ...b, accounts: { list: [{ name: 'Card B', closed: true }] } }, accounts)).toBe('Checking')
  })
  it('is the first account when there is none', () => {
    expect(lastSpendingAccount(budget([]), accounts)).toBe('Checking')
    expect(lastSpendingAccount(budget([]), [])).toBe('')
  })
})
