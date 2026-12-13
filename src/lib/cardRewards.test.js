import { describe, expect, it } from 'vitest'
import { bestByCategory, cardInfo, catalogueFor, currentQuarter, normalizeCardRewards, quarterMonths, rateText, setCardRates, setRotating } from './cardRewards'

const TODAY = '2026-12-13'
const empty = normalizeCardRewards(null)

describe('which card (Step 100)', () => {
  it('works out quarters', () => {
    expect(currentQuarter(TODAY)).toBe('2026-Q4')
    expect(currentQuarter('2027-01-01')).toBe('2027-Q1')
    expect(quarterMonths('2026-Q4')).toBe('Oct – Dec')
  })

  it('matches common cards by name and falls back to 1% for unknown ones', () => {
    expect(catalogueFor('Chase Freedom Unlimited')?.match).toBe('freedom unlimited')
    expect(catalogueFor('My Mystery Card')).toBe(null)
    const info = cardInfo('My Mystery Card', empty, TODAY)
    expect(info.known).toBe(false)
    expect(info.rates.groceries).toBe(1)
    expect(cardInfo('Active Cash', empty, TODAY).rates.dining).toBe(2)
  })

  it('uses your own rates over the standard ones, and blanks go back', () => {
    let saved = setCardRates(empty, 'My Mystery Card', { groceries: '4', dining: '' , other: 'x' })
    expect(saved.cards['my mystery card'].rates).toEqual({ groceries: 4 })
    expect(cardInfo('My Mystery Card', saved, TODAY).rates.groceries).toBe(4)
    saved = setCardRates(saved, 'My Mystery Card', {})
    expect(cardInfo('My Mystery Card', saved, TODAY).rates.groceries).toBe(1)
  })

  it('applies a rotating card\'s 5% only in the quarter it was set for', () => {
    const saved = setRotating(empty, 'Discover it', '2026-Q4', ['gas', 'online', 'nonsense'])
    expect(saved.cards['discover it'].rotating).toEqual(['gas', 'online'])
    const now = cardInfo('Discover it', saved, TODAY)
    expect(now.rotatingSet).toBe(true)
    expect(now.rates.gas).toBe(5)
    expect(now.notes.gas).toMatch(/activate/)
    expect(cardInfo('Discover it', saved, '2027-01-02').rates.gas).toBe(1)
  })

  it('picks the best card per category, ties keeping the list order', () => {
    const sheet = bestByCategory(['Quicksilver', 'Active Cash', 'Blue Cash Everyday', 'Autograph'], empty, TODAY)
    const by = Object.fromEntries(sheet.map((c) => [c.id, c.best]))
    expect(by.groceries.card).toBe('Blue Cash Everyday')
    expect(by.groceries.note).toMatch(/6,000/)
    expect(by.dining.card).toBe('Autograph')
    expect(rateText(by.dining.rate, by.dining.unit)).toBe('3x')
    expect(by.other.card).toBe('Active Cash')
    expect(rateText(1.5)).toBe('1.5%')
    expect(bestByCategory([], empty, TODAY)[0].best).toBe(null)
  })

  it('cleans saved data', () => {
    const s = normalizeCardRewards({ cards: { 'Card A': { rates: { dining: 3, bogus: 9, gas: -1 }, quarter: 'Q9', rotating: 'x' } }, checkedAt: '2026-12-01T10:00' })
    expect(s).toEqual({ cards: { 'card a': { rates: { dining: 3 }, quarter: null, rotating: [] } }, checkedAt: '2026-12-01' })
  })
})
