// The bank feed, tried on a made-up bank. Run with: npm test

import { describe, expect, it } from 'vitest'
import { mergeData } from '../src/lib/syncMerge'
import { addTransaction, deleteTransaction } from '../src/lib/transactions'
import { compareBalances, notSeen, relink, takeIn } from './feed'
import { bankSays, dayNo, madeUpBudget, ZONE } from './madeUpBank'
import { claim, dayOf, getReport, readReport } from './simplefin'
import { runStory } from './story'

const CARD = 'ACT-card'
const row = (n, day, description, amount, more = {}) => ({ bankAccount: CARD, bankId: `${CARD}/${n}`, date: dayNo(day), description, amount, pending: false, ...more })
const report = (rows, more = {}) => ({ rows, reached: [CARD], accounts: [], problems: [], ...more })
const feed = (budget, day, rows, more) => takeIn(budget, report(rows, more), dayNo(day)).budget
const since = (b) => b.transactions.filter((t) => t.date >= dayNo(1))
const amounts = (b) => since(b).map((t) => t.amount).sort((x, y) => x - y)
const type = (b, day, description, amount, more = {}) => addTransaction(b, { type: 'expense', amount, description, account: 'Harbor Card', date: dayNo(day), ...more })

describe('the made-up bank, twelve days', () => {
  const days = runStory()
  const end = days.at(-1).budget
  const named = (name) => end.transactions.filter((t) => t.description === name && t.date >= dayNo(1))

  it('ends with everything in once, nothing pending, and balances that match', () => {
    expect(amounts(end)).toEqual([-200, -120, -88.2, -64.12, -50.4, -38.16, -31, -5.75, -2.5, -2.5, 1.12, 25, 120, 200, 1850])
    expect(end.transactions.some((t) => t.pending)).toBe(false)
    // The card is off by the coffee that was deleted on purpose.
    expect(days.at(-1).balances.map((b) => b.off)).toEqual([0, 0, 5.75])
  })
  it('keeps your name and category when a tip changes the amount', () => {
    expect(named('Dinner with Sam')).toMatchObject([{ amount: -50.4, category: 'Eating out' }])
  })
  it('sorts by what you did before, and asks about a new place', () => {
    expect(named('Quik Fuel')).toMatchObject([{ category: 'Gas' }])
    expect(named('Cobbler Lane Shoes')).toMatchObject([{ category: 'Shopping', type: 'expense', amount: 25 }])
    expect(named('Zephyr & Co')).toMatchObject([{ category: '' }])
  })
  it('ties a paid bill to the bank, and both sides of a move to each other', () => {
    expect(named('City Electric')).toMatchObject([{ origin: 'bill', bankText: 'CITY ELEC CO AUTOPAY' }])
    const moves = since(end).filter((t) => t.type === 'transfer')
    expect(moves).toHaveLength(4)
    expect(new Set(moves.map((t) => t.pairId)).size).toBe(2)
  })
  it('says which bank failed, and catches up afterwards', () => {
    expect(days[6].report).toMatchObject({ problems: ['Pine Credit Union needs you to sign in again.'], reached: ['ACT-checking', CARD] })
    expect(days[8].news.some((n) => n.amount === 200)).toBe(true)
  })
  it('the same report again changes nothing', () => {
    const again = takeIn(end, readReport(bankSays(12), { zone: ZONE, today: dayNo(12) }), dayNo(12))
    expect(again.news).toEqual([])
    expect(again.budget.transactions).toEqual(end.transactions)
  })
})

describe('never twice', () => {
  const start = madeUpBudget()
  it('typed before or after the bank brings it in', () => {
    const before = feed(type(start, 2, 'Gull Coffee', 6), 3, [row(1, 2, 'SQ *GULL COFFEE', -6)])
    expect(since(before)).toMatchObject([{ origin: 'manual', bankId: `${CARD}/1` }])
    const after = feed(type(feed(start, 3, [row(1, 2, 'SQ *GULL COFFEE', -6)]), 2, 'Gull Coffee', 6, { category: 'Treats' }), 4, [row(1, 2, 'SQ *GULL COFFEE', -6)])
    expect(since(after)).toMatchObject([{ origin: 'manual', category: 'Treats', bankId: `${CARD}/1` }])
  })
  it('two purchases that really are alike are two', () => {
    const two = [row(1, 2, 'METRO FARE', -2.5), row(2, 2, 'METRO FARE', -2.5)]
    expect(amounts(feed(start, 2, two))).toEqual([-2.5, -2.5])
    expect(amounts(feed(type(start, 2, 'Metro Fare', 2.5), 2, two))).toEqual([-2.5, -2.5])
  })
  it('a bill typed without the tip, while it is pending', () => {
    let b = type(start, 2, 'Luna Cantina', 50)
    b = feed(b, 2, [row('p', 2, 'TST* LUNA CANTINA', -42, { pending: true })])
    b = feed(b, 4, [row(1, 2, 'TST* LUNA CANTINA', -50)])
    expect(amounts(b)).toEqual([-50])
  })
  it('a bank that gives weeks of finished charges new numbers', () => {
    const rows = [row(1, 2, 'FRESH FIELDS MKT', -40), row(2, 3, 'METRO FARE', -2.5), row(3, 3, 'METRO FARE', -2.5)]
    const b = deleteTransaction(feed(start, 3, rows), `bank-${CARD}/1`)
    const after = feed(b, 4, rows.map((r) => ({ ...r, bankId: `${r.bankId}-again` })))
    expect(amounts(after)).toEqual([-2.5, -2.5])
  })
  it('an account that gets a new number when you sign in again', () => {
    const b = relink(feed(start, 2, [row(1, 2, 'FRESH FIELDS MKT', -40)]), CARD, 'ACT-new')
    const after = takeIn(b, report([{ ...row(9, 2, 'FRESH FIELDS MKT', -40), bankAccount: 'ACT-new', bankId: 'ACT-new/9' }], { reached: ['ACT-new'] }), dayNo(3)).budget
    expect(amounts(after)).toEqual([-40])
  })
  it('two devices that both read the bank before they sync', () => {
    const says = (n) => readReport(bankSays(n), { zone: ZONE, today: dayNo(n) })
    const base = { budget: takeIn(start, says(1), dayNo(1)).budget }
    const one = { budget: takeIn(base.budget, says(4), dayNo(4)).budget }
    const two = { budget: takeIn(takeIn(base.budget, says(3), dayNo(3)).budget, says(4), dayNo(4)).budget }
    const merged = takeIn(mergeData(base, one, two).data.budget, says(5), dayNo(5)).budget
    expect(amounts(merged)).toEqual(amounts(takeIn(one.budget, says(5), dayNo(5)).budget))
  })
})

describe('never lost', () => {
  const start = madeUpBudget()
  it('a deleted charge stays deleted, but the next one at that place comes in', () => {
    const first = row('p', 2, 'SQ *GULL COFFEE', -6, { pending: true })
    let b = feed(start, 2, [first])
    b = deleteTransaction(b, `bank-${CARD}/p`)
    b = feed(b, 3, [row(1, 2, 'SQ *GULL COFFEE', -6)])
    expect(amounts(b)).toEqual([])
    b = feed(b, 5, [row(1, 2, 'SQ *GULL COFFEE', -6), row(2, 5, 'SQ *GULL COFFEE', -6)])
    expect(amounts(b)).toEqual([-6])
  })
  it('a pending charge given up on comes back if it is charged after all', () => {
    let b = feed(start, 2, [row('p', 2, 'SEASIDE INN', -150, { pending: true })])
    b = feed(b, 3, [])
    expect(amounts(b)).toEqual([-150])
    b = feed(b, 7, [])
    expect(amounts(b)).toEqual([])
    expect(amounts(feed(b, 8, [row('p', 2, 'SEASIDE INN', -150)]))).toEqual([-150])
  })
  it('gives up on nothing while a bank is failing', () => {
    const b = feed(start, 2, [row('p', 2, 'SEASIDE INN', -150, { pending: true })])
    for (const more of [{ reached: [] }, { unsure: true }]) expect(amounts(feed(feed(b, 3, [], more), 9, [], more))).toEqual([-150])
  })
  it('leaves an amount you changed yourself alone', () => {
    let b = feed(start, 2, [row(1, 2, 'FRESH FIELDS MKT', -40)])
    b = { ...b, transactions: b.transactions.map((t) => (t.bankId ? { ...t, amount: -25 } : t)) }
    expect(amounts(feed(b, 3, [row(1, 2, 'FRESH FIELDS MKT', -40)]))).toEqual([-25])
  })
})

describe('thousands of random days', () => {
  // In parts, so that they can run beside each other.
  it.each([0, 1, 2, 3])('ends with what was really bought, once each (part %i)', (part) => {
    let pointedOut = 0
    for (let seed = part * 250 + 1; seed <= (part + 1) * 250; seed++) {
      const { b, truth } = randomMonth(seed)
      // Two days running at one place for one amount, typed late, can't be told apart. Then it says so.
      const doubt = notSeen(b, '2027-04-05')
      pointedOut += doubt.length
      const sure = since(b).filter((t) => !doubt.includes(t))
      expect(sure.map((t) => t.amount).sort((x, y) => x - y), `month ${seed}`).toEqual(truth)
    }
    expect(pointedOut).toBeLessThan(8)
  })
})

/** Four weeks of random charges at a few places with few different amounts, so look-alikes are common. */
function randomMonth(seed) {
  let s = seed
  const rnd = () => ((s = (s * 48271) % 2147483647) - 1) / 2147483646
  const pick = (list) => list[Math.floor(rnd() * list.length)]
  const places = [['SQ *GULL COFFEE', 'Gull Coffee'], ['METRO FARE', 'Metro Fare'], ['FRESH FIELDS MKT #0231', 'Fresh Fields'], ['TST* LUNA CANTINA', 'Luna Cantina']]
  const charges = Array.from({ length: 25 }, (_, i) => {
    const [words, name] = pick(places)
    const day = 1 + Math.floor(rnd() * 20)
    const amount = -pick([2.5, 5.75, 6, 40, 42])
    const pend = rnd() < 0.7
    return { i, words, name, day, amount, pend, hold: pend && rnd() < 0.3 ? Math.round(amount * 80) / 100 : amount, post: day + (pend ? 1 + Math.floor(rnd() * 4) : 0), never: pend && rnd() < 0.1, sameNo: rnd() < 0.3, typed: rnd() < 0.3 ? day + Math.floor(rnd() * 3) : null }
  })
  let b = madeUpBudget()
  let numbers = 0
  for (let n = 1; n <= 31; n++) {
    for (const c of charges) if (c.typed === n && !c.never) b = type(b, c.day, c.name, -c.amount)
    if (rnd() < 0.05) numbers++ // every finished charge gets a new number
    if (rnd() < 0.15 && n < 26) continue // the bank didn't answer
    const rows = charges.flatMap((c) => {
      if (c.day > n) return []
      if (c.post > n) return [row(c.sameNo ? `n${c.i}` : `p${c.i}`, c.day, c.words, c.hold, { pending: true })]
      return c.never ? [] : [row(c.sameNo ? `n${c.i}` : `n${c.i}-${numbers}`, c.day, c.words, c.amount)]
    })
    b = feed(b, n, rows)
  }
  const truth = charges.filter((c) => !c.never).map((c) => c.amount).sort((x, y) => x - y)
  return { b, truth }
}

describe('reading SimpleFIN', () => {
  const at = { zone: ZONE, today: '2027-03-09' }
  it('keeps the day: noon, late evening, midnight in Greenwich, and none for a pending one', () => {
    const s = (t) => Date.parse(t) / 1000
    expect(dayOf(s('2027-03-05T03:30:00Z'), ZONE)).toBe('2027-03-04')
    expect(dayOf(s('2027-03-05T00:00:00Z'), ZONE)).toBe('2027-03-05')
    expect(dayOf(0, ZONE)).toBe(null)
  })
  it("reads the service's own practice data (two of its rows, as sent on Dec 30, 2026)", () => {
    const t = (id, amount, description) => ({ id, posted: Number(id), amount, description, payee: 'You', memo: '', transacted_at: Number(id), mcc: null })
    const account = (id) => ({ id, name: id, conn_id: 'CON-SIMPLEFIN-DEMO', currency: 'USD', balance: '113705.52', 'available-balance': '113705.52', 'balance-date': 1798675200, holdings: [], transactions: [t('1796114333', '1960.00', 'Pay day!'), t('1796128733', '-05.50', 'Fishing bait')] })
    const r = readReport({ errlist: [], connections: [{ conn_id: 'CON-SIMPLEFIN-DEMO', name: 'SimpleFIN Demo' }], accounts: [account('Demo Savings'), account('Demo Checking')] }, at)
    expect(r).toMatchObject({ skipped: 0, problems: [], unsure: false, reached: ['Demo Savings', 'Demo Checking'] })
    expect(r.rows.map((x) => x.amount)).toEqual([1960, -5.5, 1960, -5.5])
    // Its two accounts use the same numbers for their rows.
    expect(new Set(r.rows.map((x) => x.bankId)).size).toBe(4)
  })
  it('refuses what makes no sense instead of guessing', () => {
    const t = (o) => ({ id: 'x', posted: 1804248000, amount: '-1.00', description: 'A', ...o })
    const r = readReport({ errlist: [], accounts: [{ id: 'A', name: 'A', currency: 'USD', balance: '00.01', transactions: [t({}), t({ amount: 'ten' }), t({ id: '' }), t({ posted: null }), t({ id: 'y', posted: 0 })] }, { id: 'B', name: 'Euros', currency: 'EUR' }] }, at)
    expect(r).toMatchObject({ skipped: 3, accounts: [{ id: 'A', balance: 0.01 }], rows: [{ bankId: 'A/x' }, { bankId: 'A/y', pending: true, date: '2027-03-09' }] })
    expect(r.problems).toHaveLength(1)
    expect(readReport(null, at)).toMatchObject({ accounts: [], rows: [] })
  })
  it('knows which bank failed, however its number is written, or says it is unsure', () => {
    const accounts = [{ id: 'A', conn_id: 'MX-1', name: 'A', transactions: [] }, { id: 'B', conn_id: 'MX-2', name: 'B', transactions: [] }]
    const read = (e) => readReport({ errlist: [{ msg: 'Sign in again', ...e }], accounts }, at)
    expect(read({ code: 'con.auth', conn_id: '1' })).toMatchObject({ reached: ['B'], unsure: false })
    expect(read({ code: 'act.failed', account_id: 'B' })).toMatchObject({ reached: ['A'], unsure: false })
    expect(read({ code: 'con.auth' })).toMatchObject({ unsure: true })
    expect(readReport({ errors: ['Connection to Pine may need attention'], accounts: [{ id: 'A', org: { name: 'Pine' } }, { id: 'B', org: { name: 'Harbor' } }] }, at).reached).toEqual(['B'])
  })
  it('swaps a token once and asks with the secret in a header, not in the address', async () => {
    const asked = []
    const fetcher = async (url, init) => (asked.push([url, init]), url.includes('claim') ? new Response('https://me:pass@beta-bridge.simplefin.org/simplefin') : Response.json(bankSays(1)))
    const access = await claim(btoa('https://beta-bridge.simplefin.org/simplefin/claim/abc'), fetcher)
    const r = await getReport(access, { ...at, fetcher })
    expect(r.rows).toHaveLength(3)
    expect(r.since).toBe('2027-02-08')
    expect(asked[1][0]).toMatch(/^https:\/\/beta-bridge\.simplefin\.org\/simplefin\/accounts\?version=2&pending=1&start-date=\d+$/)
    expect(asked[1][1].headers.authorization).toBe(`Basic ${btoa('me:pass')}`)
    for (const bad of ['nonsense!', btoa('https://simplefin.org.evil.test/x'), btoa('http://beta-bridge.simplefin.org/x')]) await expect(claim(bad, fetcher)).rejects.toThrow('SimpleFIN address')
    for (const [status, says] of [[403, 'new setup token'], [402, 'needs paying'], [500, '500']]) await expect(getReport(access, { ...at, fetcher: async () => new Response('', { status }) })).rejects.toThrow(says)
  })
})

it('compares balances without what is still pending', () => {
  const b = feed(madeUpBudget(), 2, [row('p', 2, 'SEASIDE INN', -150, { pending: true }), row(1, 2, 'METRO FARE', -2.5)])
  expect(compareBalances(b, { accounts: [{ id: CARD, balance: -312.9 }] }, dayNo(2))).toEqual([{ account: 'Harbor Card', bank: 312.9, planner: 312.9, off: 0 }])
})
