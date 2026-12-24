// Charge alerts (Step 212). Run with: npm test

import { describe, expect, it } from 'vitest'
import { billFromFound, chargeAlerts, setChargeOk } from './chargeAlerts'
import { createBill, updateBill } from './bills'
import { normalizeBudget } from './budget'
import { emptyData, normalizeData } from './storage'
import { mergeData } from './syncMerge'

const today = '2026-12-24'
let n = 0
const tx = (date, description, amount, extra = {}) => ({ id: `t${n++}`, date, description, amount: -amount, category: 'Dining', account: 'Card A', type: 'expense', origin: 'manual', ...extra })
const run = (transactions, bills = [], extra = {}) => chargeAlerts({ transactions, categories: [], ...extra }, bills, today)
const kinds = (r) => r.alerts.map((a) => a.kind)
const months = (name, amounts, day = '05', from = 12 - amounts.length + 1) => amounts.map((a, i) => tx(`2026-${String(from + i).padStart(2, '0')}-${day}`, name, a))
const sub = (name, amount, extra = {}) => createBill({ name, amount, dueDate: '2027-01-05', repeat: { unit: 'month', interval: 1 }, subscription: { account: 'Card A' }, ...extra })

describe('possible double charges', () => {
  it('flags the same place, amount and account on one day or the next', () => {
    const r = run([tx('2026-12-22', 'Corner Bistro', 48.2), tx('2026-12-22', 'CORNER BISTRO #12', 48.2)])
    expect(r.alerts).toHaveLength(1)
    expect(r.alerts[0]).toMatchObject({ kind: 'double', title: 'CORNER BISTRO #12 · $48.20 twice'.replace('CORNER BISTRO #12', 'Corner Bistro'), see: 'See both' })
    expect(r.alerts[0].ids).toHaveLength(2)
    expect(kinds(run([tx('2026-12-21', 'Corner Bistro', 48.2), tx('2026-12-22', 'Corner Bistro', 48.2)]))).toEqual(['double'])
  })
  it('stays quiet for another amount, account, or two days between, and for old or small ones', () => {
    const quiet = [
      [tx('2026-12-22', 'Bistro', 48.2), tx('2026-12-22', 'Bistro', 48.3)],
      [tx('2026-12-22', 'Bistro', 48.2), tx('2026-12-22', 'Bistro', 48.2, { account: 'Card B' })],
      [tx('2026-12-20', 'Bistro', 48.2), tx('2026-12-22', 'Bistro', 48.2)],
      [tx('2026-10-20', 'Bistro', 48.2), tx('2026-10-20', 'Bistro', 48.2)],
      [tx('2026-12-22', 'Metro Bus', 2.75), tx('2026-12-22', 'Metro Bus', 2.75)],
      [tx('2026-12-22', '', 48.2), tx('2026-12-22', '', 48.2)],
      [tx('2026-12-22', 'To savings', 48.2, { type: 'transfer' }), tx('2026-12-22', 'To savings', 48.2, { type: 'transfer' })],
    ]
    for (const list of quiet) expect(run(list).alerts).toEqual([])
  })
  it('knows a habit from a mistake, and a refund settles it', () => {
    const coffee = ['14', '15', '16', '17', '18', '21', '22', '23'].map((d) => tx(`2026-12-${d}`, 'Coffee Bar', 6.5))
    expect(run(coffee).alerts).toEqual([])
    const pairs = ['2026-10-03', '2026-12-22'].flatMap((d) => [tx(d, 'Parking', 9), tx(d, 'Parking', 9)])
    expect(run(pairs).alerts).toEqual([])
    const back = { ...tx('2026-12-23', 'Corner Bistro', 0), amount: 48.2 }
    expect(run([tx('2026-12-22', 'Corner Bistro', 48.2), tx('2026-12-22', 'Corner Bistro', 48.2), back]).alerts).toEqual([])
  })
})

describe('price went up', () => {
  it('compares a repeating charge with last time', () => {
    const r = run(months('StreamBox', [15.49, 15.49, 17.99]))
    expect(r.alerts).toHaveLength(1)
    expect(r.alerts[0]).toMatchObject({ kind: 'price', title: 'StreamBox · $15.49 → $17.99', note: 'About $30 more a year.' })
    expect(r.alerts[0].billId).toBeUndefined()
  })
  it('compares with your subscription, and updating the bill settles it', () => {
    const list = [tx('2026-12-22', 'STREAMBOX.COM', 17.99)]
    const bill = sub('StreamBox', 15.49)
    const [a] = run(list, [bill]).alerts
    expect(a).toMatchObject({ kind: 'price', billId: bill.id, amount: 17.99 })
    const updated = updateBill(bill, { amount: a.amount })
    expect(updated.subscription.prices.at(-1)).toMatchObject({ from: 15.49, amount: 17.99 })
    expect(updated.repeat).toEqual(bill.repeat)
    expect(run(list, [updated]).alerts).toEqual([])
  })
  it('stays quiet for a drop, a few cents, bills that vary, cancelled ones and another plan', () => {
    expect(run(months('StreamBox', [17.99, 17.99, 15.49])).alerts).toEqual([])
    expect(run(months('StreamBox', [15.49, 15.49, 15.6])).alerts).toEqual([])
    expect(run([tx('2026-12-22', 'City Power', 90)], [createBill({ name: 'City Power', amount: 70, dueDate: '2027-01-05', repeat: { unit: 'month', interval: 1 } })]).alerts).toEqual([])
    expect(run([tx('2026-12-22', 'StreamBox', 17.99)], [sub('StreamBox', 15.49, { subscription: { endedOn: '2026-11-01' } })]).alerts).toEqual([])
    expect(run([tx('2026-12-18', 'Apps', 9.99), tx('2026-12-22', 'Apps', 12.99)], [sub('Apps', 9.99)]).alerts).toEqual([])
  })
})

describe('more than usual', () => {
  it('flags a charge well above what you pay there', () => {
    const r = run(months('City Power', [95, 130, 110, 214.6]))
    expect(r.alerts).toHaveLength(1)
    expect(r.alerts[0]).toMatchObject({ kind: 'odd', title: 'City Power · $214.60', note: 'It’s usually $95 to $130.' })
  })
  it('stays quiet where amounts vary, with little history, or a small difference', () => {
    expect(run(months('Big Store', [12, 140, 60, 260])).alerts).toEqual([])
    expect(run(months('City Power', [95, 130, 214.6])).alerts).toEqual([])
    expect(run(months('Lunch Spot', [9, 10, 11, 19])).alerts).toEqual([])
  })
})

describe('found subscriptions', () => {
  it('finds monthly and yearly charges that are not on the list', () => {
    const yearly = [tx('2025-01-08', 'Fit Studio App', 59.99), tx('2026-01-08', 'Fit Studio App', 59.99)]
    const { found } = run([...months('PhotoVault Pro', [9.99, 9.99, 9.99, 9.99, 9.99]), ...yearly])
    expect(found.map((f) => [f.name, f.amount, f.unit])).toEqual([['Fit Studio App', 59.99, 'year'], ['PhotoVault Pro', 9.99, 'month']])
    expect(found[1].note).toBe('Card A · about every month since August')
    expect(found[0].note).toBe('Card A · once a year, last on Jan 8')
  })
  it('finds one plan among several charges from the same company, and survives a double charge', () => {
    const shop = [...months('App Store', [2.99, 2.99, 2.99]), tx('2026-12-09', 'App Store', 14), tx('2026-11-20', 'App Store', 31)]
    expect(run(shop).found.map((f) => f.amount)).toEqual([2.99])
    const twice = [...months('PhotoVault', [9.99, 9.99, 9.99]), tx('2026-12-05', 'PhotoVault', 9.99)]
    expect(run(twice).found).toHaveLength(1)
    expect(kinds(run(twice))).toEqual(['double'])
  })
  it('leaves out what you have, what stopped, what varies and everyday places', () => {
    const list = months('PHOTOVAULT.COM', [9.99, 9.99, 9.99])
    expect(run(list, [sub('PhotoVault', 9.99)]).found).toEqual([])
    expect(run(months('OAK APARTMENTS', [1200, 1200, 1200]), [createBill({ name: 'Rent', amount: 1200, dueDate: '2027-01-05', repeat: { unit: 'month', interval: 1 } })]).found).toEqual([])
    expect(run(months('Old Gym', [30, 30, 30], '05', 6)).found).toEqual([])
    expect(run(months('City Power', [95, 130, 110])).found).toEqual([])
    expect(run(['01', '08', '15', '22'].map((d) => tx(`2026-12-${d}`, 'Market', 50))).found).toEqual([])
  })
  it('becomes a subscription due next on the same day, and is then off the found list', () => {
    const list = months('PhotoVault Pro', [9.99, 9.99, 9.99], '30', 9)
    const [f] = run(list).found
    const bill = createBill(billFromFound(f, [{ id: 'fun', name: 'dining' }], today))
    expect(bill).toMatchObject({ name: 'PhotoVault Pro', amount: 9.99, dueDate: '2026-12-30', autopay: true, budgetCategory: 'fun', subscription: { account: 'Card A', started: 'Sep 2026' } })
    expect(run(list, [bill]).found).toEqual([])
  })
})

describe('dismissing', () => {
  const list = [tx('2026-12-22', 'Corner Bistro', 48.2), tx('2026-12-22', 'Corner Bistro', 48.2)]
  it('keeps an alert away, and can be taken back', () => {
    const budget = { ...normalizeBudget(null), transactions: list }
    const [a] = chargeAlerts(budget, [], today).alerts
    const after = setChargeOk(budget, a.id)
    expect(chargeAlerts(normalizeBudget(after), [], today).alerts).toEqual([])
    expect('chargesOk' in setChargeOk(after, a.id, false)).toBe(false)
    expect('chargesOk' in normalizeBudget(budget)).toBe(false)
  })
  it('joins what two devices dismissed', () => {
    const base = normalizeData({ ...emptyData(), budget: { ...normalizeBudget(null), chargesOk: ['a'] } })
    const add = (...ids) => ({ ...base, budget: ids.reduce((b, id) => setChargeOk(b, id), base.budget) })
    const { data } = mergeData(base, add('b', 'both'), add('c', 'both'))
    expect(normalizeData(data).budget.chargesOk.sort()).toEqual(['a', 'b', 'both', 'c'])
  })
})

it('is quick with ten years of transactions', () => {
  const many = Array.from({ length: 12000 }, (_, i) => tx(`20${17 + (i % 10)}-${String((i % 12) + 1).padStart(2, '0')}-${String((i % 28) + 1).padStart(2, '0')}`, `Shop ${String.fromCharCode(97 + (i % 26))}${String.fromCharCode(97 + (i % 23))}x`, 5 + (i % 90)))
  const t0 = performance.now()
  run(many)
  expect(performance.now() - t0).toBeLessThan(500)
})
