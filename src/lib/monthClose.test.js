import { describe, expect, it } from 'vitest'
import { changedSince, changeWords, closeActions, explainGap, monthClose, startMonth } from './monthClose'
import { normalizeCloses } from './closes'
import { normalizeData } from './storage'
import { mergeData } from './syncMerge'

const today = '2031-04-02'
const now = new Date('2031-04-02T12:00:00Z')
let n = 0
const tx = (date, description, amount, more = {}) => ({ id: `t${++n}`, date, description, amount, category: 'Food', account: 'Test Card', type: 'expense', notes: '', origin: 'manual', toAccount: '', pairId: '', ...more })
const pay = (date, amount, more = {}) => tx(date, 'Test Works', amount, { type: 'income', category: 'Paycheck', account: 'Test Checking', ...more })
const check = (id, date, projected, actual = 0) => ({ id, name: `Paycheck ${id.slice(1)}`, projected, actual, date, lines: [] })
const bill = (id, name, amount, dueDate, payments = [], more = {}) => ({ id, name, amount, dueDate, repeat: { unit: 'month', every: 1 }, payments, ...more })
const plan = ({ transactions = [], bills = [], checks = [], accounts = null, closes } = {}) =>
  normalizeData({
    version: 59, tasks: [], projects: [], settings: { moneySource: 'app' }, bills,
    paychecks: { months: { '2031-03': { checks } } },
    budget: { transactions, closes, accounts: accounts && { totals: [], cardOfMonth: null, list: accounts } },
  })
const at = (data) => ({ data, today, now })
const see = (data, month = '2031-03', day = today) => monthClose(data, month, day)
const kinds = (r) => r.questions.map((q) => q.kind)

describe('paychecks', () => {
  it('asks about one that never came in, and adding it settles it', () => {
    const data = plan({ transactions: [pay('2031-03-07', 500)], checks: [check('c1', '2031-03-07', 500, 500), check('c2', '2031-03-21', 510)] })
    const r = see(data)
    expect(r.questions).toMatchObject([{ kind: 'pay', title: 'Did your second paycheck come in?', amount: 510, note: 'You expected it on March 21. Your other one came in.', guess: null, deposit: { description: 'Test Works', account: 'Test Checking' } }])
    expect(r.checked[0]).toBe('One paycheck came in, $500.00')
    const q = r.questions[0]
    const done = closeActions.paid(at(data), '2031-03', 'c2', { amount: 505, date: '2031-03-21', account: 'Test Checking', deposit: q.deposit, rowId: 'new' })
    expect(see(done).questions).toEqual([])
    expect(done.budget.transactions.at(-1)).toMatchObject({ id: 'new', type: 'income', amount: 505, description: 'Test Works', category: 'Paycheck' })
    expect(kinds(see(closeActions.unpaid(at(done), '2031-03', q.check, 'new')))).toEqual(['pay'])
  })

  it('finds the deposit when it is in Transactions already', () => {
    const data = plan({ transactions: [pay('2031-03-07', 500), pay('2031-03-22', 512)], checks: [check('c1', '2031-03-07', 500, 500), check('c2', '2031-03-21', 510)] })
    const [q] = see(data).questions
    expect(q).toMatchObject({ amount: 512, note: 'Test Works put this in Test Checking on March 22. Is that it?' })
    const done = closeActions.paid(at(data), '2031-03', 'c2', { amount: 512, date: q.guess.date, guess: q.guess, deposit: q.deposit })
    expect(done.budget.transactions).toHaveLength(2)
    expect(see(done).questions).toEqual([])
  })

  it('notices one that came in but isn’t in Transactions, and knows one split over two accounts', () => {
    const split = plan({ transactions: [pay('2031-03-07', 400), pay('2031-03-07', 100, { account: 'Test Savings' })], checks: [check('c1', '2031-03-07', 500, 500)] })
    expect(see(split).questions).toEqual([])
    const data = plan({ checks: [check('c1', '2031-03-07', 500, 500)] })
    const [q] = see(data).questions
    expect(q).toMatchObject({ kind: 'payrow', title: 'Where is your first paycheck?' })
    expect(see(closeActions.addPay(at(data), q.check, q.deposit, 'x')).questions).toEqual([])
  })

  it('doesn’t ask before payday', () => {
    expect(see(plan({ checks: [check('c1', '2031-03-28', 500)] }), '2031-03', '2031-03-28').questions).toEqual([])
  })
})

describe('bills', () => {
  it('asks about one with no payment, and links the one already in Transactions', () => {
    const bills = [bill('b1', 'Test Electric', 80, '2031-03-20'), bill('b2', 'Test Gym', 30, '2031-03-25')]
    const data = plan({ bills, transactions: [tx('2031-03-21', 'TEST ELECTRIC CO 4471', -84.5)] })
    const [a, b] = see(data).questions
    expect(a).toMatchObject({ title: 'Was Test Electric paid?', amount: 84.5, note: 'TEST ELECTRIC CO 4471 took this from Test Card on March 21. Is that it?' })
    expect(b).toMatchObject({ title: 'Was Test Gym paid?', amount: 30, row: null })
    const done = closeActions.paidBy(at(data), 'b1', a.row.id)
    expect(done.budget.transactions).toHaveLength(1)
    expect(done.budget.transactions[0]).toMatchObject({ type: 'bill', billPayment: done.bills[0].payments[0].id })
    expect(done.bills[0].payments[0]).toMatchObject({ amount: 84.5, paidOn: '2031-03-21' })
    expect(done.settings.moneySource).toBe('app')
    expect(see(done).questions.map((q) => q.id)).toEqual(['bill|b2|2031-03-25'])
    const left = closeActions.leave(at(done), '2031-03', ['bill|b2|2031-03-25'])
    expect(see(left)).toMatchObject({ questions: [], answered: [{ text: 'Was Test Gym paid?' }] })
    expect(see(closeActions.leave(at(left), '2031-03', ['bill|b2|2031-03-25'], false)).questions).toHaveLength(1)
  })

  it('doesn’t take another place’s row that only shares a word and isn’t the amount', () => {
    const bills = [bill('b1', 'Test Internet', 60, '2031-03-20')]
    expect(see(plan({ bills, transactions: [tx('2031-03-19', 'Test Diner', -45)] })).questions[0].row).toBe(null)
    expect(see(plan({ bills, transactions: [tx('2031-03-19', 'TEST FIBER 22', -61)] })).questions[0].row).toMatchObject({ amount: -61 })
  })

  it('matches payments to their rows: by name, in two parts, or by amount; and adds one that is missing', () => {
    const paid = (id, name, amount, day) => bill(id, name, amount, '2031-04-20', [{ id: `p${id}`, paidOn: day, dueDate: day, amount }])
    const bills = [paid('b1', 'Test Loan', 180, '2031-03-05'), paid('b2', 'Test Phone', 45, '2031-03-06'), paid('b3', 'Insurance', 90, '2031-03-07'), paid('b4', 'Test Water', 20, '2031-03-08')]
    const data = plan({ bills, transactions: [tx('2031-03-05', 'Test Loan', -130), tx('2031-03-05', 'Test Loan', -50), tx('2031-03-06', 'Test Phone', -45), tx('2031-03-08', 'ACME 0091', -90)] })
    const r = see(data)
    expect(r.questions).toMatchObject([{ kind: 'billrow', title: 'Where is the Test Water payment?', amount: 20 }])
    expect(r.checked).toContain('Four bills were paid, $335.00 in all')
    expect(see(closeActions.addBill(at(data), r.questions[0].bill, r.questions[0].payment)).questions).toEqual([])
  })
})

describe('purchases, charges and moves', () => {
  it('asks what big Miscellaneous purchases were, and ones with no category', () => {
    const misc = { category: 'Miscellaneous' }
    const data = plan({ transactions: [tx('2031-03-02', 'Shop A', -70, misc), tx('2031-03-03', 'Shop B', -12, misc), tx('2031-03-04', 'Shop C', -90, { ...misc, notes: 'Coat' }), tx('2031-03-05', 'Shop D', -5, { category: '' })] })
    const r = see(data)
    expect(r.questions).toMatchObject([{ kind: 'sort', title: 'What were these two?', amount: 75, rows: [{ description: 'Shop A' }, { description: 'Shop D' }] }])
    expect(r.checked).not.toContain('Every purchase has a category')
    const left = closeActions.leave(at(data), '2031-03', [r.questions[0].ids[0]])
    expect(see(left).questions[0]).toMatchObject({ title: 'What was this?', amount: 5, note: 'It has no category yet.' })
    expect(see(left).answered[0]).toMatchObject({ text: 'Shop A, March 2', amount: 70 })
  })

  it('asks about a charge that is in twice, also in a month long past', () => {
    const data = plan({ transactions: [tx('2031-01-10', 'Shop A', -41), tx('2031-01-10', 'Shop A', -41)] })
    const [q] = see(data, '2031-01').questions
    expect(q).toMatchObject({ kind: 'charge', title: 'Was this charged twice?' })
    expect(see(closeActions.chargeOk(at(data), q.alert.id), '2031-01').questions).toEqual([])
  })

  it('asks where a move went when only one account has it', () => {
    const move = (date, amount, account, more) => tx(date, 'Transfer', amount, { type: 'transfer', category: 'Account Transfer', account, ...more })
    const data = plan({ transactions: [move('2031-03-31', -100, 'A'), move('2031-04-01', 100, 'B'), move('2031-03-09', -60, 'A', { toAccount: 'B' })] })
    expect(see(data)).toMatchObject({ questions: [], checked: ['Every move between accounts has both sides'] })
    const lone = plan({ transactions: [move('2031-03-31', -100, 'A')] })
    expect(kinds(see(lone))).toEqual(['moves'])
  })
})

describe('balances', () => {
  const acct = (id, name, group, balance, more = {}) => ({ id, name, group, balance, updatedOn: '2031-03-10', start: balance == null ? null : { balance, on: '2031-03-10', seen: [] }, ...more })
  const accounts = [acct('a1', 'Test Checking', 'cash', 900), acct('a2', 'Test Card', 'cards', 100), acct('a3', 'New Checking', 'cash', null), acct('a4', 'Old Savings', 'cash', 0)]
  const base = () => plan({ accounts, transactions: [tx('2031-03-15', 'Shop A', -40), tx('2031-03-16', 'Shop B', -25, { account: 'Test Checking' }), tx('2031-03-17', 'Shop C', -1, { account: 'New Checking' })] })

  it('compares each, with one that has no balance asked for, and settles when they match', () => {
    let data = base()
    const r = see(data)
    expect(r.balances.map((b) => [b.name, b.ours, b.main])).toEqual([['Test Checking', 875, true], ['Test Card', 140, true], ['New Checking', null, true], ['Old Savings', 0, false]])
    expect(kinds(r)).toEqual(['balances'])
    data = closeActions.bank(at(data), '2031-03', 'a1', 875)
    data = closeActions.bank(at(data), '2031-03', 'a2', 140)
    expect(kinds(see(data))).toEqual(['balances'])
    data = closeActions.bank(at(data), '2031-03', 'a3', 0)
    expect(see(data)).toMatchObject({ questions: [], checked: ['Every purchase has a category', 'Nothing looks charged twice', 'Three balances match your bank'].sort((a) => (a.startsWith('Nothing') ? -1 : 1)) })
    expect(data.budget.accounts.list[2]).toMatchObject({ balance: 0, start: { balance: 0, on: today } })
  })

  it('says where a difference may come from, and settles once that is put right', () => {
    let data = closeActions.bank(at(base()), '2031-03', 'a2', 115)
    const row = see(data).balances[1]
    expect(row).toMatchObject({ settled: false, ours: 140, typed: { bank: 115 } })
    expect(explainGap(data, row, [])).toMatchObject({ need: 25, hints: [] })
    // $40 less owed than the planner thinks: that purchase is in twice, or was on another account.
    data = closeActions.bank(at(base()), '2031-03', 'a2', 100)
    expect(explainGap(data, see(data).balances[1], []).hints[0].text).toBe('Shop A on March 15 is that amount. Your bank may not have it yet, or it’s in here twice.')
    // $25 more owed: it's under the other account.
    data = closeActions.bank(at(base()), '2031-03', 'a2', 165)
    expect(explainGap(data, see(data).balances[1], []).hints[0].text).toBe('Shop B on March 16 is that amount, but it’s under Test Checking. Was it this account?')
    const fixed = { ...data, budget: { ...data.budget, transactions: data.budget.transactions.map((t) => (t.description === 'Shop B' ? { ...t, account: 'Test Card' } : t)) } }
    expect(see(fixed).balances[1].settled).toBe(true)
    // Something bought after comparing doesn't open it again.
    const later = { ...fixed, budget: { ...fixed.budget, transactions: [...fixed.budget.transactions, tx('2031-04-05', 'Shop A', -9)] } }
    expect(see(later, '2031-03', '2031-04-06').balances[1].settled).toBe(true)
  })

  it('takes the bank’s number, and puts it back', () => {
    const data = closeActions.bank(at(base()), '2031-03', 'a2', 115)
    const used = closeActions.useBank(at(data), '2031-03', 'a2', 115)
    expect(see(used).balances[1]).toMatchObject({ settled: true, ours: 115 })
    const back = closeActions.putBack(at(used), '2031-03', data.budget.accounts.list[1], data.budget.closes['2031-03'].balances.a2)
    expect(back.budget).toEqual(data.budget)
    expect(see(closeActions.retype(at(data), '2031-03', 'a2')).balances[1].typed).toBe(null)
  })

  it('isn’t asked for months long past, or one that has only begun', () => {
    expect(see(base(), '2031-01').balances).toEqual([])
    expect(see(base(), '2031-04').balances).toEqual([])
    expect(see(base(), '2031-04', '2031-04-27').balances).toHaveLength(4)
  })
})

describe('closing', () => {
  const data = () => plan({ transactions: [tx('2031-03-02', 'Shop A', -20), tx('2031-03-03', 'Shop B', -30), tx('2031-03-04', 'Shop C', -40), pay('2031-03-07', 500)] })

  it('remembers the month and tells what changed since', () => {
    const closed = closeActions.close(at(data()), '2031-03')
    expect(see(closed).closed).toMatchObject({ in: 500, out: 90, count: 4 })
    expect(changedSince(closed.budget, '2031-03')).toEqual([])
    const [a, b, , p] = closed.budget.transactions
    const budget = { ...closed.budget, transactions: [{ ...a, amount: -22 }, { ...b, category: 'Fun' }, p, tx('2031-03-30', 'Shop D', -5), tx('2031-04-01', 'Shop E', -5)] }
    expect(changedSince(budget, '2031-03').map((c) => c.text)).toEqual([
      'Changed: Shop A, March 2, $22.00. $20.00 is now $22.00.',
      'Changed: Shop B, March 3, $30.00. It was under Food, now Fun.',
      'Added: Shop D, March 30, $5.00',
      'Gone: Shop C, March 4, $40.00',
    ])
    expect(changedSince(closeActions.close(at({ ...closed, budget }), '2031-03').budget, '2031-03')).toEqual([])
    expect(closeActions.reopen(at(closed), '2031-03').budget.closes).toBe(undefined)
  })

  it('keeps the rows of a year of months, and the totals of older ones', () => {
    const c = { at: now.toISOString(), in: 1, out: 2, count: 1, rows: ['x'] }
    const raw = Object.fromEntries(Array.from({ length: 14 }, (_, i) => [`20${30 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`, { closed: c }]))
    const kept = normalizeCloses(raw)
    expect(Object.values(kept).map((x) => Boolean(x.closed.rows))).toEqual([false, false, ...Array(12).fill(true)])
    const budget = { ...data().budget, closes: { '2031-03': { closed: { at: c.at, in: 500, out: 80, count: 4 } } } }
    expect(changedSince(budget, '2031-03')).toEqual([{ kind: 'total', text: 'Money out was $80.00 and is now $90.00.' }])
  })

  it('leaves out anything that isn’t right', () => {
    expect(normalizeCloses({ '2031-13': { ok: ['a'] }, '2031-01': { ok: [3] }, '2031-02': { closed: { at: 'no' }, balances: { a: { bank: 'x', on: '2031-02-01' } } } })).toBe(null)
    expect(normalizeCloses([])).toBe(null)
  })

  it('merges two devices: answers from both, and one closed month whole', () => {
    const base = data()
    const one = closeActions.close(at(closeActions.leave(at(base), '2031-03', ['a'])), '2031-03')
    const two = closeActions.leave(at(base), '2031-03', ['b'])
    const merged = mergeData(base, one, two).data.budget.closes['2031-03']
    expect([...merged.ok].sort()).toEqual(['a', 'b'])
    expect(merged.closed).toEqual(one.budget.closes['2031-03'].closed)
  })

  it('opens on the month that ended last, or this one when it is nearly over', () => {
    const { budget } = plan({ transactions: [tx('2030-12-02', 'Shop A', -20)] })
    expect(startMonth(budget, '2031-04-02')).toBe('2031-03')
    expect(startMonth(budget, '2031-03-29')).toBe('2031-03')
    expect(startMonth(budget, '2031-03-20')).toBe('2031-02')
    const closed = { ...budget, closes: { '2031-01': { closed: { at: now.toISOString(), in: 0, out: 0, count: 0 } } } }
    expect(startMonth(closed, '2031-03-29')).toBe('2031-02')
    expect(startMonth(plan().budget, '2031-04-02')).toBe('2031-04')
  })
})

describe('what changed', () => {
  it('compares with the three months before and names what is behind it', () => {
    const months = ['2030-12', '2031-01', '2031-02'].flatMap((m) => [tx(`${m}-05`, 'Shop A', -100), tx(`${m}-06`, 'Test Air', -30, { category: 'Travel' })])
    const { change } = see(plan({ transactions: [...months, tx('2031-03-05', 'Shop A', -95), tx('2031-03-06', 'Test Air', -400, { category: 'Travel' }), tx('2031-03-08', 'Test Inn', -90, { category: 'Travel' }), tx('2031-03-09', 'Test Inn', 10, { category: 'Travel' })] }))
    expect(change).toMatchObject({ out: 575, usual: 130, span: 'December to February', movers: [{ name: 'Travel', now: 480, usual: 30, diff: 450, top: [{ name: 'Test Air', amount: 400, times: 1 }, { name: 'Test Inn', amount: 80, times: 2 }] }] })
    expect(changeWords(change)).toBe('You spent $575.00, about $450 more than your December to February average. Travel accounts for all of that.')
    expect(changeWords({ out: 50, usual: null, movers: [] })).toBe('You spent $50.00. There’s no earlier month to compare it with.')
  })
})
