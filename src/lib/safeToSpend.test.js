// Safe to spend (Step 182). Run with: npm test

import { describe, expect, it } from 'vitest'
import { normalizeBill } from './bills'
import { emptyBudget, normalizeBudget } from './budget'
import { normalizePaychecks } from './paychecks'
import { defaultAccounts, everydayPerDay, nextDueDay, safeSettings, safeToSpend } from './safeToSpend'

const TODAY = '2026-12-10'
const acc = (id, name, group, balance, updatedOn = TODAY) => ({ id, name, group, balance, updatedOn, type: group === 'cash' ? 'Cash or savings' : null })
const budgetOf = (list, transactions = [], more = {}) =>
  normalizeBudget({ ...emptyBudget(), categories: [], accounts: { totals: [], cardOfMonth: null, list }, transactions: transactions.map((t, i) => ({ id: `t${i}`, origin: 'manual', type: t.amount < 0 ? 'expense' : 'income', description: '', category: '', account: '', ...t })), ...more })
const bill = (name, amount, dueDate, more = {}) => normalizeBill({ id: name, name, amount, dueDate, repeat: { unit: 'month', interval: 1 }, ...more })
const pay = (...checks) => {
  const months = {}
  checks.forEach((x, i) => ((months[x.date.slice(0, 7)] ??= { checks: [] }).checks.push({ id: `p${i}`, name: 'Pay', projected: 1000, actual: 0, lines: [], ...x })))
  return normalizePaychecks({ months })
}
const run = (data, settings) => safeToSpend({ ...data, settings }, TODAY)
const checking = (balance = 2000, on) => acc('c', 'Checking', 'cash', balance, on)
/** Every month in the window planned, so no weekly paychecks are assumed. */
const oneCheck = pay({ date: '2026-12-18' }, { date: '2027-01-29', projected: 0 })

/** The lines shown must always add up to the answer, and the answer to the lowest day. */
const addsUp = (r) => {
  expect(Math.round(r.rows.reduce((n, x) => n + x.amount, 0) * 100)).toBe(Math.round(r.left * 100))
  expect(Math.round((r.low.balance - r.choice.cushion) * 100)).toBe(Math.round(r.left * 100))
  return r
}

describe('safe to spend', () => {
  it('takes off the bills due before payday, and the cushion', () => {
    const r = addsUp(run({ budget: budgetOf([checking()]), bills: [bill('Electric', 120.5, '2026-12-12', { repeat: null }), bill('Phone', 40, '2026-12-20', { repeat: null })], paychecks: oneCheck }, { cushion: 200 }))
    expect(r).toMatchObject({ ready: true, until: '2026-12-18', days: 8, safe: 1679.5, perDay: 209.93, short: null, rough: false })
  })

  it('holds money back for a big bill soon after payday', () => {
    const r = addsUp(run({ budget: budgetOf([checking(1000)]), bills: [bill('Rent', 1800, '2027-01-01')], paychecks: oneCheck }))
    // 1000 + 1000 − 1800 = 200 on January 1, although 1000 is there until payday.
    expect(r.safe).toBe(200)
    expect(r.rows.find((x) => x.id === 'later')).toMatchObject({ amount: -800, date: '2027-01-01' })
  })

  it('warns when the money runs out, and never shows a negative amount as safe', () => {
    const r = addsUp(run({ budget: budgetOf([checking(500)]), bills: [bill('Rent', 1800, '2027-01-01')], paychecks: oneCheck }))
    expect(r).toMatchObject({ safe: 0, perDay: 0, left: -300, short: { date: '2027-01-01', by: 300 } })
  })

  it('brings the last check-in up to date without counting anything twice', () => {
    const tx = [
      { date: '2026-12-01', amount: -50, account: 'Checking' }, // the check-in day itself is in the balance
      { date: '2026-12-03', amount: -100, account: 'checking' },
      { date: '2026-12-04', amount: -30 }, // no account: counted
      { date: '2026-12-05', amount: -60, account: 'Test Card' }, // owed on the card instead
      { date: '2026-12-06', amount: -200, account: 'Checking', type: 'transfer' },
      { date: '2026-12-07', amount: 700, account: 'Checking' }, // the paycheck below, imported
      { date: '2026-12-08', amount: -45, account: 'Checking', type: 'bill', origin: 'bill', id: 'bill-x1' },
    ]
    const water = { ...bill('Water', 45, '2027-02-08'), payments: [{ id: 'x1', paidOn: '2026-12-08', dueDate: '2026-12-08', amount: 45, account: 'Checking' }] }
    const gas = { ...bill('Gas', 20, '2027-02-09'), payments: [{ id: 'x2', paidOn: '2026-12-09', dueDate: '2026-12-09', amount: 20 }] }
    const checks = pay({ date: '2026-12-07', actual: 700 }, { date: '2026-12-09', actual: 300 }, { date: '2026-12-18' }, { date: '2027-01-29', projected: 0 })
    const r = addsUp(run({ budget: budgetOf([checking(2000, '2026-12-01'), acc('k', 'Test Card', 'cards', 100, '2026-12-01')], tx), bills: [water, gas], paychecks: checks }))
    expect(r.accounts).toMatchObject([{ balance: 2000, change: 355, now: 2355 }])
    expect(r).toMatchObject({ loose: -50, pay: 300, owed: 160, age: 9 })
    expect(r.rows[0].amount).toBe(2605)
    expect(r.safe).toBe(2445)
  })

  it('sets card debt aside once, even with a bill for the card payment', () => {
    const list = [checking(), acc('k', 'Test Card', 'cards', 600)]
    const bills = [bill('Test Card payment', 600, '2026-12-15', { repeat: null }), bill('Test Card auto loan', 100, '2026-12-15', { repeat: null })]
    expect(addsUp(run({ budget: budgetOf(list), bills, paychecks: oneCheck })).safe).toBe(1300)
    // Not set aside: only the payment you planned.
    const small = [bill('Test Card payment', 50, '2026-12-15', { repeat: null })]
    expect(addsUp(run({ budget: budgetOf(list), bills: small, paychecks: oneCheck }, { holdCards: false })).safe).toBe(1950)
  })

  it('takes each card out on its due day, so paychecks before then help (Step 183)', () => {
    const budget = budgetOf([checking(1000), acc('k', 'Test Card', 'cards', 1500)])
    // No due day: everything counts as due today, and the page asks for the day instead of raising an alarm.
    expect(addsUp(run({ budget, paychecks: oneCheck }))).toMatchObject({ safe: 0, left: -500, short: null, needDays: true })
    const r = addsUp(run({ budget, paychecks: oneCheck }, { dueDays: { k: 5 } }))
    expect(r).toMatchObject({ safe: 500, needDays: false, short: null, low: { date: '2027-01-05' }, cards: [{ owed: 1500, due: '2027-01-05' }] })
    expect(r.rows.find((x) => x.id === 'help').amount).toBe(1000)
    // The bill that pays the card gives the day too, and isn't counted again.
    expect(addsUp(run({ budget, bills: [bill('Test Card payment', 1500, '2027-01-05', { repeat: null })], paychecks: oneCheck }))).toMatchObject({ safe: 500, cards: [{ due: '2027-01-05' }] })
    // Due before the paycheck: a real shortfall.
    expect(addsUp(run({ budget, paychecks: oneCheck }, { dueDays: { k: 15 } }))).toMatchObject({ short: { date: '2026-12-15', by: 500 } })
  })

  it('knows the next due day at the end of a month', () => {
    expect(nextDueDay(31, '2026-02-10')).toBe('2026-02-28')
    expect(nextDueDay(10, TODAY)).toBe(TODAY)
    expect(nextDueDay(9, TODAY)).toBe('2027-01-09')
  })

  it('a card payment you recorded comes off the card as well as your cash', () => {
    const list = [checking(2000, '2026-12-01'), acc('k', 'Bank A Visa', 'cards', 600, '2026-12-01')]
    const paid = { ...bill('Bank A Visa', 600, '2027-01-08'), payments: [{ id: 'p', paidOn: '2026-12-08', dueDate: '2026-12-08', amount: 600, account: 'Checking' }] }
    const side = (description, account, amount, more) => ({ date: '2026-12-08', type: 'transfer', description, account, amount, ...more })
    const is1400 = (data) => expect(addsUp(run({ paychecks: oneCheck, ...data }))).toMatchObject({ safe: 1400, owed: 0 })
    is1400({ budget: budgetOf(list), bills: [paid] })
    is1400({ budget: budgetOf(list, [side('BANK A VISA ONLINE PMT', 'Checking', -600)]) })
    is1400({ budget: budgetOf(list, [side('BANK A VISA ONLINE PMT', 'Checking', -600), side('PAYMENT THANK YOU', 'Bank A Visa', 600)]) })
    is1400({ budget: budgetOf(list, [side('BANK A VISA ONLINE PMT', 'Checking', -600, { billPayment: 'p' })]), bills: [paid] })
  })

  it('shows what each paycheck covers in any order, and the bills nothing covers', () => {
    const line = (id, name, amount, kind = 'bills') => ({ id, name, amount, kind })
    const checks = pay(
      { date: '2026-12-04', actual: 900, lines: [line('a', 'Rent', 500), line('b', 'Water', 45)] },
      { date: '2026-12-18', lines: [line('c', 'Rent', 1000), line('d', 'Card bill', 100), line('e', 'Storage', 60), line('f', 'Electric', 80)] },
      { date: '2027-01-29', projected: 0 },
    )
    const water = { ...bill('Water', 45, '2027-01-08'), payments: [{ id: 'w', paidOn: '2026-12-08', dueDate: '2026-12-08', amount: 45 }] }
    const bills = [bill('Rent', 1500, '2027-01-01'), bill('Electric', 80, '2026-12-14', { repeat: null }), water, bill('Internet', 70, '2026-12-20', { repeat: null }), bill('Music', 10, '2026-12-22', { repeat: null, subscription: { account: 'Test Card' } })]
    const r = addsUp(run({ budget: budgetOf([checking(5000, '2026-12-09'), acc('k', 'Test Card', 'cards', 0)]), bills, paychecks: checks }))
    expect(r.plan.checks).toMatchObject([
      { date: '2026-12-18', left: -240, lines: [{ name: 'Rent', due: '2027-01-01', late: false }, { name: 'Card bill', card: true }, { name: 'Storage', known: false }, { name: 'Electric', due: '2026-12-14', late: true }] },
    ])
    // Rent is split over two paychecks; Water was paid, so December's line doesn't cover January's; Music goes on the card.
    expect(r.plan.open.map((x) => [x.name, x.amount])).toEqual([['Internet', 70], ['Water', 45]])
    expect(r.events.filter((e) => e.name === 'Storage')).toMatchObject([{ date: '2026-12-18', amount: -60 }])
  })

  it('leaves out bills paid from elsewhere, and says what it could not count', () => {
    const from = (account) => ({ subscription: { account } })
    const list = [checking(), acc('s', 'Savings', 'cash', 9000), acc('k', 'Test Card', 'cards', 0)]
    const bills = [bill('Gym', 30, '2026-12-12', from('Savings')), bill('Music', 10, '2026-12-12', from('Test Card')), bill('Water', null, '2026-12-13'), bill('Internet', 70, '2026-12-01', { autopay: true })]
    const r = addsUp(run({ budget: budgetOf(list), bills: bills.map((b) => ({ ...b, repeat: null })), paychecks: oneCheck }))
    expect(r.chosen).toEqual(['c'])
    expect(r.safe).toBe(1990) // the card will need paying, so Music counts
    expect(r.notes.join(' ')).toMatch(/no amount yet: Water\..*another account: Gym\..*last check-in: Internet\./)
  })

  it('late bills come off today; savings and unbilled loans come off each paycheck', () => {
    const lines = [{ id: 'a', name: 'Travel Fund', amount: 100, kind: 'savings' }, { id: 'b', name: 'Nelnet loan', amount: 50, kind: 'loans' }, { id: 'c', name: 'Honda car loan', amount: 80, kind: 'loans' }, { id: 'd', name: 'Card bill', amount: 500, kind: 'bills' }]
    const checks = pay({ date: '2026-12-18', projected: 700, lines }, { date: '2027-01-29', projected: 0 })
    const r = addsUp(run({ budget: budgetOf([checking()]), bills: [bill('Phone', 40, '2026-12-05', { repeat: null }), bill('Nelnet', 50, '2026-12-28', { repeat: null })], paychecks: checks }))
    expect(r.events.map((e) => [e.date, e.name, e.amount])).toEqual([
      [TODAY, 'Phone', -40],
      ['2026-12-18', 'Pay', 700],
      ['2026-12-18', 'Travel Fund', -100],
      ['2026-12-18', 'Honda car loan', -80],
      ['2026-12-28', 'Nelnet', -50],
    ])
  })

  it('plans a weekly paycheck for months not in the log, but not from an old log', () => {
    const r = run({ budget: budgetOf([checking()]), paychecks: pay({ date: '2026-12-04', actual: 900 }, { date: '2026-12-11' }) })
    expect(r.events.filter((e) => e.kind === 'pay').map((e) => e.date)).toEqual(['2026-12-11', '2027-01-01', '2027-01-08'])
    const old = run({ budget: budgetOf([checking()]), paychecks: pay({ date: '2026-08-07', actual: 900 }) })
    expect(old).toMatchObject({ until: null, days: 35, safe: 2000 })
  })

  it('after payday it takes off everyday spending: the plan or what you really spend', () => {
    const budget = budgetOf([checking()], [{ date: '2026-11-05', amount: -365, category: 'Dining' }, { date: '2026-11-06', amount: -900, category: 'Rent' }], { categories: [{ id: 'rent', name: 'Rent', group: 'fixed' }, { id: 'dining', name: 'Dining', group: 'variable' }] })
    expect(everydayPerDay(budget, TODAY)).toBe(12)
    const r = addsUp(run({ budget, paychecks: oneCheck }))
    expect(r.points[7].balance).toBe(2000)
    expect(r.points[8].balance).toBe(2988)
    expect(r.points[9].balance).toBe(2976)
  })

  it('picks the accounts you spend from, keeps your choice, and says when it has none', () => {
    const list = [checking(), acc('s', 'Emergency', 'cash', 1), acc('h', 'Bank B High-Yield', 'cash', 1), acc('g', 'Holiday pot', 'cash', 1), { ...checking(), id: 'x', name: 'Old', closed: true }]
    const b = { ...budgetOf(list), moneyPlans: { goals: [{ accountId: 'g' }] } }
    expect(defaultAccounts(b)).toEqual(['c'])
    expect(run({ budget: budgetOf(list) }, { accounts: ['c', 's'] }).chosen).toEqual(['c', 's'])
    expect(run({ budget: budgetOf(list) }, { accounts: ['gone'] }).chosen).toEqual(['c', 'g'])
    expect(run({ budget: budgetOf([list[1]]) })).toMatchObject({ ready: false, hasCash: true })
    expect(run({ budget: emptyBudget() })).toMatchObject({ ready: false, hasCash: false })
  })

  it('old balances make it a rough figure', () => {
    expect(run({ budget: budgetOf([checking(100, '2026-11-01')]) }).rough).toBe(true)
  })

  it('cleans saved choices', () => {
    expect(safeSettings({ accounts: ['a', 'a', 3], cushion: '250.555', holdCards: false })).toEqual({ accounts: ['a'], cushion: 250.56, holdCards: false })
    expect(safeSettings({ dueDays: { a: 5, b: 32, c: '7' } }).dueDays).toEqual({ a: 5 })
    expect(safeSettings({ cushion: -5 })).toEqual({ accounts: null, cushion: 0, holdCards: true })
  })
})
