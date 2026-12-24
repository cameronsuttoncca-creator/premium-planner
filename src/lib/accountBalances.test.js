import { describe, expect, it } from 'vitest'
import { followTransactions } from './accountBalances'
import { addAccount, applyCheckIn, editAccount } from './accountsApp'
import { addTransaction, deleteTransaction, editTransaction } from './transactions'
import { emptyBudget, normalizeBudget } from './budget'
import { appMoneyView } from './moneyPlans'
import { mergeData } from './syncMerge'
import { emptyData, normalizeData } from './storage'

const T = '2026-12-14'
const account = (id, name, group, balance, more) => ({ id, name, group, balance, updatedOn: '2026-12-10', ...more })
const budget = (list, transactions = []) => normalizeBudget({ ...emptyBudget(), accounts: { totals: [], cardOfMonth: null, list }, transactions })
const tx = (date, amount, acct, more) => ({ id: `${date}${amount}${acct}`, date, amount, type: amount < 0 ? 'expense' : 'income', description: 'x', category: '', account: acct, origin: 'manual', ...more })
const shown = (b, day = T) => Object.fromEntries(followTransactions(b, day).accounts.list.map((a) => [a.name, a.balance]))
const both = [account('a', 'Checking', 'cash', 1000), account('b', 'Visa', 'cards', 200, { limit: 1000 })]
const idOf = (b, name) => b.accounts.list.find((a) => a.name === name).id

describe('balances follow transactions (Step 210)', () => {
  it('spending, income and refunds move cash one way and cards the other', () => {
    const b = budget(both, [tx('2026-12-11', -50, 'checking'), tx('2026-12-12', 300, 'Checking'), tx('2026-12-12', -80.1, 'Visa'), tx('2026-12-13', 30, 'Visa', { type: 'expense' })])
    expect(shown(b)).toEqual({ Checking: 1250, Visa: 250.1 })
    const visa = followTransactions(b, T).accounts.list[1]
    expect(visa.used).toBe(25)
    expect(visa.since).toEqual({ count: 2, change: -50.1, from: 200, on: '2026-12-10' })
  })

  it('leaves out what came before the check-in, and what is dated later than today until its day', () => {
    const b = budget(both, [tx('2026-12-09', -10, 'Checking'), tx('2026-12-10', -20, 'Checking'), tx('2026-12-20', -40, 'Checking'), tx('2026-12-12', -5, '')])
    expect(shown(b).Checking).toBe(1000)
    expect(shown(b, '2026-12-20').Checking).toBe(960)
  })

  it('a move and a card payment change both accounts, once', () => {
    const pair = addTransaction(budget(both), { type: 'transfer', pair: true, amount: 150, from: 'Checking', to: 'Visa', date: '2026-12-12' })
    expect(shown(pair)).toEqual({ Checking: 850, Visa: 50 })
    const oneRow = tx('2026-12-12', -150, 'Checking', { type: 'transfer', toAccount: 'Visa' })
    expect(shown(budget(both, [oneRow]))).toEqual({ Checking: 850, Visa: 50 })
    // Its other half came in on its own, a day later.
    expect(shown(budget(both, [oneRow, tx('2026-12-13', 150, 'Visa', { type: 'transfer' })]))).toEqual({ Checking: 850, Visa: 50 })
  })

  it('changing, moving to another account and deleting a transaction correct themselves', () => {
    let b = addTransaction(budget(both), { type: 'expense', amount: 60, account: 'Checking', date: '2026-12-12' })
    const { id } = b.transactions[0]
    expect(shown(b).Checking).toBe(940)
    b = editTransaction(b, id, { type: 'expense', amount: 75, account: 'Checking', date: '2026-12-12' })
    expect(shown(b).Checking).toBe(925)
    b = editTransaction(b, id, { type: 'expense', amount: 75, account: 'Visa', date: '2026-12-12' })
    expect(shown(b)).toEqual({ Checking: 1000, Visa: 275 })
    expect(shown(deleteTransaction(b, id))).toEqual({ Checking: 1000, Visa: 200 })
  })

  it('loans and investments keep the balance from the check-in', () => {
    const b = budget([account('l', 'Car', 'loans', 5000), account('i', 'IRA', 'investments', 900)], [tx('2026-12-12', 100, 'Car', { type: 'transfer' }), tx('2026-12-12', 100, 'IRA', { type: 'transfer' })])
    expect(shown(b)).toEqual({ Car: 5000, IRA: 900 })
  })

  it('a card paid past zero owes nothing, and later spending uses up the extra', () => {
    const rows = [tx('2026-12-11', 250, 'Visa', { type: 'transfer' })]
    expect(shown(budget(both, rows)).Visa).toBe(0)
    expect(shown(budget(both, [...rows, tx('2026-12-12', -70, 'Visa')])).Visa).toBe(20)
  })
})

describe('starting again from a typed balance', () => {
  it('the same day: what was entered already is part of it, what comes after counts, bank rows do not', () => {
    let b = budget(both, [tx(T, -30, 'Checking')])
    b = applyCheckIn(b, { [idOf(b, 'Checking')]: 970 }, T)
    expect(shown(b).Checking).toBe(970)
    b = addTransaction(b, { type: 'expense', amount: 20, account: 'Checking', date: T })
    expect(shown(b).Checking).toBe(950)
    expect(shown({ ...b, transactions: [...b.transactions, tx(T, -99, 'Checking', { origin: 'bank' })] }).Checking).toBe(950)
    // Saving and opening the app again changes nothing.
    expect(shown(normalizeBudget(JSON.parse(JSON.stringify(b)))).Checking).toBe(950)
  })

  it('an account left out of the check-in goes on following, and the month records what is there now', () => {
    let b = budget(both, [tx('2026-12-12', -100, 'Checking')])
    b = applyCheckIn(b, { [idOf(b, 'Visa')]: 300 }, T)
    expect(shown(b)).toEqual({ Checking: 900, Visa: 300 })
    expect(b.netWorth.history.at(-1)).toMatchObject({ assets: 900, liabilities: 300, netWorth: 600 })
    expect(shown(deleteTransaction(b, b.transactions[0].id)).Checking).toBe(1000)
    expect(appMoneyView(b, T).netWorth.netWorth).toBe(600)
  })

  it('changing the name alone keeps following, under the old name and the new one', () => {
    let b = budget(both, [tx('2026-12-12', -100, 'Checking')])
    b = editAccount(b, 'a', { name: 'Everyday', group: 'cash', balance: '900' }, T).budget
    b = addTransaction(b, { type: 'expense', amount: 10, account: 'Everyday', date: T })
    expect(shown(normalizeBudget(b)).Everyday).toBe(890)
    // A new account may take the old name; the old rows then belong to it.
    b = addAccount(b, { name: 'Checking', group: 'cash', balance: '5' }, T).budget
    expect(shown(b).Checking).toBe(5)
  })

  it('typing another balance in the account starts from it', () => {
    let b = budget(both, [tx('2026-12-12', -100, 'Checking')])
    b = editAccount(b, 'a', { name: 'Checking', group: 'cash', balance: '880' }, T).budget
    expect(shown(b).Checking).toBe(880)
  })

  it('an account copied from the spreadsheet starts from the day it was updated there', () => {
    const rows = [tx('2026-12-05', -10, 'Checking'), tx('2026-12-07', -10, 'Checking')]
    expect(shown(budget([account('a', 'Checking', 'cash', 100, { updatedOn: null, updated: '12/6/2026' })], rows)).Checking).toBe(90)
    expect(shown({ ...budget([account('a', 'Checking', 'cash', 100, { updatedOn: null, daysSince: 2 })], rows), copiedAt: '2026-12-08T18:00:00Z' }).Checking).toBe(90)
    expect(shown(budget([account('a', 'Checking', 'cash', 100, { updatedOn: null })], rows)).Checking).toBe(100) // no day known
  })
})

describe('two devices', () => {
  const data = (b) => normalizeData({ ...emptyData(), settings: { ...emptyData().settings, moneySource: 'app' }, budget: b })
  const merged = (base, l, r) => mergeData(data(base), data(l), data(r)).data.budget

  it('spending on both is counted once each', () => {
    const base = budget(both)
    const add = (amount) => addTransaction(base, { type: 'expense', amount, account: 'Checking', date: '2026-12-12' })
    expect(shown(merged(base, add(10), add(25))).Checking).toBe(965)
  })

  it('a check-in on one and spending on the other', () => {
    const base = budget(both, [tx('2026-12-12', -100, 'Checking')])
    const out = merged(base, applyCheckIn(base, { a: 850 }, T), addTransaction(base, { type: 'expense', amount: 10, account: 'Checking', date: T }))
    expect(shown(out).Checking).toBe(840)
  })
})
