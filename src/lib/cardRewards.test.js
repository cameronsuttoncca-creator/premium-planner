import { describe, expect, it } from 'vitest'
import { bestByCategory, cardInfo, catalogueFor, currentQuarter, normalizeCardRewards, quarterMonths, rateText, setCardRates, setRotating, setActivated, rotatingReminders, nextQuarter, quarterStart, rewardTypeFor, setMatching, rewardsEarned, limitFor } from './cardRewards'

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
    expect(saved.cards['discover it'].byQuarter['2026-Q4']).toEqual(['gas', 'online'])
    // Step 194: until it's activated it pays the base rate, and the guide says so.
    expect(cardInfo('Discover it', saved, TODAY).rates.gas).toBe(1)
    const gas = bestByCategory(['Active Cash', 'Discover it'], saved, TODAY).find((c) => c.id === 'gas')
    expect([gas.best.card, gas.waiting]).toEqual(['Active Cash', ['Discover it']])
    const now = cardInfo('Discover it', setActivated(saved, 'Discover it', '2026-Q4', true), TODAY)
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
    expect(s).toEqual({ cards: { 'card a': { rates: { dining: 3 }, byQuarter: {}, activated: [] } }, checkedAt: '2026-12-01', matching: {}, showRotating: false })
    expect(normalizeCardRewards({ showRotating: true }).showRotating).toBe(true)
  })

  it('keeps a 5% calendar for any quarter and switches by itself (Step 122)', () => {
    const old = normalizeCardRewards({ cards: { 'discover it': { quarter: '2026-Q4', rotating: ['gas'] } } })
    expect(old.cards['discover it'].byQuarter).toEqual({ '2026-Q4': ['gas'] })
    let s = setRotating(old, 'Discover it', '2027-Q1', ['groceries'])
    expect(cardInfo('Discover it', s, '2026-12-16').rotatingNow).toEqual(['gas'])
    expect(cardInfo('Discover it', s, '2027-01-02').rotatingNow).toEqual(['groceries'])
    expect(nextQuarter('2026-Q4')).toBe('2027-Q1')
    expect(quarterStart('2027-Q2')).toBe('2027-04-01')
    s = setRotating(s, 'Discover it', '2027-Q1', null)
    expect(s.cards['discover it'].byQuarter['2027-Q1']).toBeUndefined()
  })

  it('reminds you to activate, and to set up the next quarter two weeks ahead (Step 122)', () => {
    let s = setRotating(empty, 'Discover it', '2026-Q4', ['gas'])
    expect(rotatingReminders(['Discover it', 'Card A'], s, '2026-11-01')).toEqual([{ card: 'Discover it', quarter: '2026-Q4', kind: 'activate', soon: false }])
    s = setActivated(s, 'Discover it', '2026-Q4', true)
    expect(cardInfo('Discover it', s, '2026-11-01').activated).toBe(true)
    expect(rotatingReminders(['Discover it'], s, '2026-11-01')).toEqual([])
    expect(rotatingReminders(['Discover it'], s, '2026-12-20')).toEqual([{ card: 'Discover it', quarter: '2027-Q1', kind: 'enter', soon: true, days: 12 }])
    s = setRotating(s, 'Discover it', '2027-Q1', ['groceries'])
    expect(rotatingReminders(['Discover it'], s, '2026-12-20')[0].kind).toBe('activate')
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

  it('works out each card with its rate on the day, the 5% in its quarter and the $1,500 limit', () => {
    const s = setActivated(setRotating(normalizeCardRewards(null), 'Freedom Flex', '2026-Q4', ['online']), 'Freedom Flex', '2026-Q4', true)
    const names = ['Freedom Flex', 'Active Cash']
    const txs = [
      tx('2026-10-05', -1000, 'Amazon', 'Freedom Flex'), // 5% → $50
      tx('2026-11-05', -1000, 'Amazon', 'freedom flex'), // $500 at 5% (limit), $500 at 1% → $30
      tx('2026-09-05', -100, 'Amazon', 'Freedom Flex'), // Q3, no 5% → $1
      tx('2026-11-06', -200, 'Restaurants', 'Active Cash'), // 2% → $4
      tx('2026-11-07', 50, 'Restaurants', 'Active Cash', { back: true }), // money back → -$1
      tx('2026-11-08', -500, 'Savings', 'Active Cash', { type: 'transfer' }),
      tx('2025-12-01', -900, 'Restaurants', 'Active Cash'),
      tx('2026-11-09', -80, 'Gifts', 'Checking'),
    ]
    const r = rewardsEarned(txs, names, s, '2026-12-16')
    expect(r.cards).toEqual([
      { name: 'Freedom Flex', spent: 2100, earned: 81 },
      { name: 'Active Cash', spent: 150, earned: 3 },
    ])
    expect(r.total).toBe(84)
    expect(r.limits).toEqual([{ card: 'Freedom Flex', key: 'rotating', label: '5%', used: 2000, amount: 1500, per: 'quarter' }])
    expect(limitFor(r.limits, 'Freedom Flex', 'online', cardInfo('Freedom Flex', s, '2026-12-16')).used).toBe(2000)
    expect(limitFor(r.limits, 'Freedom Flex', 'dining', cardInfo('Freedom Flex', s, '2026-12-16'))).toBe(null)
  })

  it('a yearly limit like 3% groceries up to $6,000', () => {
    const r = rewardsEarned([tx('2026-03-01', -2500, 'Groceries', 'Blue Cash Everyday')], ['Blue Cash Everyday'], normalizeCardRewards(null), '2026-12-16')
    expect(r.cards[0].earned).toBe(75)
    expect(r.limits.find((l) => l.key === 'groceries')).toMatchObject({ used: 2500, amount: 6000, per: 'year', label: '3% groceries' })
  })
})
