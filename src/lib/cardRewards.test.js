import { describe, expect, it } from 'vitest'
import { bestByCategory, cardInfo, catalogueFor, normalizeCardRewards, rateText, setCardRates, rewardTypeFor, setMatching, rewardsEarned, limitFor } from './cardRewards'

const TODAY = '2026-12-13'
const empty = normalizeCardRewards(null)

describe('which card (Step 100)', () => {
  it('matches common cards by name and falls back to 1% for unknown ones', () => {
    expect(catalogueFor('Chase Freedom Unlimited')?.match).toBe('freedom unlimited')
    expect(catalogueFor('My Mystery Card')).toBe(null)
    const info = cardInfo('My Mystery Card', empty)
    expect(info.known).toBe(false)
    expect(info.rates.groceries).toBe(1)
    expect(cardInfo('Active Cash', empty).rates.dining).toBe(2)
  })

  it('uses your own rates over the standard ones, and blanks go back', () => {
    let saved = setCardRates(empty, 'My Mystery Card', { groceries: '4', dining: '' , other: 'x' })
    expect(saved.cards['my mystery card'].rates).toEqual({ groceries: 4 })
    expect(cardInfo('My Mystery Card', saved).rates.groceries).toBe(4)
    saved = setCardRates(saved, 'My Mystery Card', {})
    expect(cardInfo('My Mystery Card', saved).rates.groceries).toBe(1)
  })

  it('has no categories that change each quarter; what was saved for them is kept, unread (Step 222)', () => {
    const old = { rates: {}, byQuarter: { '2026-Q4': ['gas'] }, activated: ['2026-Q4'] }
    const saved = normalizeCardRewards({ cards: { 'discover it': old }, showRotating: true })
    expect(saved).toEqual({ cards: { 'discover it': old }, checkedAt: null, matching: {} })
    expect(setCardRates(saved, 'Discover it', { gas: 2 }).cards['discover it']).toEqual({ ...old, rates: { gas: 2 } })
    expect(cardInfo('Discover it', saved).rates.gas).toBe(1)
  })

  it('picks the best card per category, ties keeping the list order', () => {
    const sheet = bestByCategory(['Quicksilver', 'Active Cash', 'Blue Cash Everyday', 'Autograph'], empty)
    const by = Object.fromEntries(sheet.map((c) => [c.id, c.best]))
    expect(by.groceries.card).toBe('Blue Cash Everyday')
    expect(by.groceries.note).toMatch(/6,000/)
    expect(by.dining.card).toBe('Autograph')
    expect(rateText(by.dining.rate, by.dining.unit)).toBe('3x')
    expect(by.other.card).toBe('Active Cash')
    expect(rateText(1.5)).toBe('1.5%')
    expect(bestByCategory([], empty)[0].best).toBe(null)
  })

  it('cleans saved data', () => {
    const s = normalizeCardRewards({ cards: { 'Card A': { rates: { dining: 3, bogus: 9, gas: -1 }, quarter: 'Q9', rotating: 'x' } }, checkedAt: '2026-12-01T10:00' })
    expect(s).toEqual({ cards: { 'card a': { rates: { dining: 3 }, rotating: 'x', quarter: 'Q9' } }, checkedAt: '2026-12-01', matching: {} })
  })

})

describe('rewards earned and limits (Step 128)', () => {
  const tx = (date, amount, category, account, extra = {}) => ({ id: date + amount + category, date, amount, category, account, type: 'expense', ...extra })

  it('guesses what a budget category counts as, and you can change it', () => {
    const s = normalizeCardRewards(null)
    expect(rewardTypeFor('Groceries', s)).toBe('groceries')
    expect(rewardTypeFor('Restaurants', s)).toBe('dining')
    expect(rewardTypeFor('Gas', s)).toBe('gas')
    expect(rewardTypeFor('Gas & Electric', s)).toBe('other')
    expect(rewardTypeFor('Amazon', s)).toBe('online')
    const changed = setMatching(s, 'Amazon', 'other')
    expect(rewardTypeFor('amazon', changed)).toBe('other')
    expect(rewardTypeFor('amazon', setMatching(changed, 'Amazon', null))).toBe('online')
  })

  it('works out each card with its rate, and money back takes it down', () => {
    const s = normalizeCardRewards(null)
    const names = ['Freedom Flex', 'Active Cash']
    const txs = [
      tx('2026-10-05', -1000, 'Amazon', 'Freedom Flex'), // 1% → $10
      tx('2026-11-05', -1000, 'Amazon', 'freedom flex'), // $10
      tx('2026-09-05', -100, 'Amazon', 'Freedom Flex'), // $1
      tx('2026-11-06', -200, 'Restaurants', 'Active Cash'), // 2% → $4
      tx('2026-11-07', 50, 'Restaurants', 'Active Cash', { back: true }), // money back → -$1
      tx('2026-11-08', -500, 'Savings', 'Active Cash', { type: 'transfer' }),
      tx('2025-12-01', -900, 'Restaurants', 'Active Cash'),
      tx('2026-11-09', -80, 'Gifts', 'Checking'),
    ]
    const r = rewardsEarned(txs, names, s, '2026-12-16')
    expect(r.cards).toEqual([
      { name: 'Freedom Flex', spent: 2100, earned: 21 },
      { name: 'Active Cash', spent: 150, earned: 3 },
    ])
    expect(r.total).toBe(24)
    expect(r.limits).toEqual([])
  })

  it('a yearly limit like 3% groceries up to $6,000', () => {
    const r = rewardsEarned([tx('2026-03-01', -2500, 'Groceries', 'Blue Cash Everyday')], ['Blue Cash Everyday'], normalizeCardRewards(null), '2026-12-16')
    expect(r.cards[0].earned).toBe(75)
    expect(r.limits.find((l) => l.key === 'groceries')).toMatchObject({ used: 2500, amount: 6000, per: 'year', label: '3% groceries' })
    expect(limitFor(r.limits, 'Blue Cash Everyday', 'groceries').used).toBe(2500)
    expect(limitFor(r.limits, 'Blue Cash Everyday', 'dining')).toBe(null)
  })
})
