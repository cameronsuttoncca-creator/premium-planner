import { describe, expect, it } from 'vitest'
import { emptyBudget, normalizeBudget, replaceTransactions, sameTransactions } from './budget'
import {
  monthFigures,
  topPlaces,
  accountChoices,
  addTransaction,
  flowTotals,
  isMoneyBack,
  makeTransaction,
  pairOf,
  billTransaction,
  byDay,
  categoryChoices,
  deleteTransaction,
  editTransaction,
  guessBankColumns,
  guessCategory,
  headerKey,
  needsCategory,
  placeKey,
  readBankRows,
  readCsv,
} from './transactions'
import { addBankTransactions, planBankImport } from './bankImport'

const tx = (date, description, amount, category = 'Groceries', extra = {}) => ({ date, description, amount, category, type: amount > 0 ? 'income' : 'expense', account: 'Card A', notes: '', ...extra })
const withTx = (list) => normalizeBudget({ ...emptyBudget(), transactions: list })

describe('adding, changing and deleting', () => {
  it('adds spending as money out, with an id and "manual"', () => {
    const b = addTransaction(emptyBudget(), { type: 'expense', amount: '24.6', date: '2026-12-13', description: 'Corner Grocer', category: 'Groceries', account: 'Card A' })
    expect(b.transactions).toHaveLength(1)
    expect(b.transactions[0]).toMatchObject({ amount: -24.6, origin: 'manual', category: 'Groceries' })
    expect(typeof b.transactions[0].id).toBe('string')
    expect(addTransaction(emptyBudget(), { type: 'expense', amount: '0' }).transactions).toHaveLength(0)
    const income = addTransaction(emptyBudget(), { type: 'income', amount: 100, date: '2026-12-13' })
    expect(income.transactions[0].amount).toBe(100)
  })
  it('edits and deletes by id, keeping where it came from', () => {
    const b = withTx([tx('2026-12-01', 'Corner Grocer', -10)])
    const id = b.transactions[0].id
    const e = editTransaction(b, id, { amount: 12, category: 'Dining' })
    expect(e.transactions[0]).toMatchObject({ id, amount: -12, category: 'Dining', origin: 'sheet' })
    expect(deleteTransaction(e, id).transactions).toHaveLength(0)
  })
})

describe('spreadsheet reads keep what was added in the app', () => {
  it('replaces only the spreadsheet ones, and compares without ids', () => {
    let b = withTx([tx('2026-12-01', 'Old', -5)])
    b = addTransaction(b, { type: 'expense', amount: 7, date: '2026-12-02', description: 'Typed' })
    const read = [tx('2026-12-01', 'Old', -5), tx('2026-12-03', 'New', -9)]
    expect(sameTransactions(read.slice(0, 1), b.transactions)).toBe(true)
    const next = replaceTransactions(b, read)
    expect(next.transactions.map((t) => t.description)).toEqual(['Old', 'New', 'Typed'])
    expect(next.transactions.map((t) => t.origin)).toEqual(['sheet', 'sheet', 'manual'])
  })
})

describe('guessing categories', () => {
  it('matches the same place ignoring numbers, and offers most-used categories first', () => {
    expect(placeKey('CORNER GROCER #4421')).toBe('corner grocer')
    const list = withTx([tx('2026-12-01', 'Corner Grocer #12', -5), tx('2026-12-02', 'Pizza Place', -20, 'Dining'), tx('2026-12-05', 'Pizza Place', -18, 'Dining')]).transactions
    expect(guessCategory(list, 'CORNER GROCER #99')).toEqual({ category: 'Groceries', account: 'Card A' })
    expect(guessCategory(list, 'Somewhere new')).toBeNull()
    const b = withTx(list)
    expect(categoryChoices(b, 'expense', '2026-12-13').slice(0, 2)).toEqual(['Dining', 'Groceries'])
    expect(needsCategory([tx('2026-12-01', 'x', -3, ''), tx('2026-12-01', 'y', 3, '')])).toHaveLength(1)
  })
  it('groups by day, newest first, with day totals', () => {
    const days = byDay([tx('2026-12-01', 'a', -5), tx('2026-12-03', 'b', -7), tx('2026-12-03', 'c', 20, 'Income')])
    expect(days.map((d) => [d.date, d.total])).toEqual([
      ['2026-12-03', 13],
      ['2026-12-01', -5],
    ])
  })
})

describe('bills add their payment', () => {
  it('makes a bill transaction with an id Undo can find', () => {
    const t = billTransaction({ name: 'Electric Co' }, { id: 'p1', paidOn: '2026-12-10', amount: 84.2 }, 'Utilities')
    expect(t).toMatchObject({ id: 'bill-p1', origin: 'bill', type: 'bill', amount: -84.2, category: 'Utilities', description: 'Electric Co' })
    expect(billTransaction({ name: 'x' }, { id: 'p2', paidOn: '2026-12-10', amount: null })).toBeNull()
  })
})

describe('bank files', () => {
  const csv = 'Bank A export\nTransaction Date,Description,Amount,Balance\n12/10/2026,CORNER GROCER #12,-24.60,100\n12/11/2026,PAYROLL,1500.00,1600\n12/12/2026,Pizza Place,-18.00,1582\nnot a row,,,'
  it('finds the columns and reads amounts', () => {
    const rows = readCsv(csv)
    const g = guessBankColumns(rows)
    expect(g.headerAt).toBe(1)
    expect(g.map).toMatchObject({ date: 0, description: 1, amount: 2 })
    const r = readBankRows(rows, g.headerAt, g.map, { account: 'Checking' })
    expect(r.transactions.map((t) => t.amount)).toEqual([-24.6, 1500, -18])
    expect(r.skipped).toBe(1)
    expect(headerKey(g.header)).toBe('transaction date|description|amount|balance')
  })
  it('reads separate money-out and money-in columns, and card files with spending as positive', () => {
    const rows = readCsv('Date,Payee,Debit,Credit\n2026-12-01,Shop,12.50,\n2026-12-02,Refund,,4.00')
    const g = guessBankColumns(rows)
    expect(g.map).toMatchObject({ amount: -1, out: 2, in: 3, description: 1 })
    expect(readBankRows(rows, g.headerAt, g.map).transactions.map((t) => t.amount)).toEqual([-12.5, 4])
    const card = readCsv('Date,Description,Amount\n2026-12-01,Shop,12.50')
    const gc = guessBankColumns(card)
    expect(readBankRows(card, gc.headerAt, gc.map, { flip: true }).transactions[0].amount).toBe(-12.5)
    expect(guessBankColumns(readCsv('a,b\n1,2')).error).toBeTruthy()
  })
  it('skips ones already in the app, guesses categories, and remembers the layout', () => {
    const b = withTx([tx('2026-12-10', 'Corner Grocer #12', -24.6), tx('2026-11-02', 'Pizza Place', -20, 'Dining')])
    const rows = readCsv(csv)
    const g = guessBankColumns(rows)
    const incoming = readBankRows(rows, g.headerAt, g.map, { account: 'Checking' }).transactions
    const plan = planBankImport(b, incoming)
    expect(plan.already).toBe(1)
    expect(plan.fresh.map((t) => t.category)).toEqual(['Income', 'Dining'])
    expect(plan.guessed).toBe(1)
    expect(plan.missing).toBe(0)
    const after = addBankTransactions(b, plan, 'k', { name: 'Bank A', date: 0, amount: 2, out: -1, in: -1, description: 1, account: 'Checking' })
    expect(after.transactions).toHaveLength(4)
    expect(after.transactions.at(-1).origin).toBe('bank')
    expect(normalizeBudget(after).bankMaps.k.name).toBe('Bank A')
  })
})

describe('the number pad', () => {
  it('types at most 2 numbers after the point', async () => {
    const { pressKey } = await import('./transactions')
    const typed = ['2', '4', '.', '6', '0', '9'].reduce(pressKey, '')
    expect(typed).toBe('24.60')
    expect(pressKey('24.60', '⌫')).toBe('24.6')
    expect(pressKey('', '.')).toBe('0.')
    expect(pressKey('0', '5')).toBe('5')
  })

  it('keeps money back on spending as a + amount, and totals match the Budget (Step 107)', () => {
    let b = emptyBudget()
    b = addTransaction(b, { type: 'expense', amount: 40, description: 'Test Diner', category: 'Dining', date: '2026-12-10' })
    b = addTransaction(b, { type: 'expense', back: true, amount: 16, description: 'Test Friend paid back', category: 'Dining', date: '2026-12-12' })
    b = addTransaction(b, { type: 'income', amount: 500, description: 'Test Pay', category: 'Income', date: '2026-12-12' })
    b = addTransaction(b, { type: 'transfer', amount: 100, description: 'To savings', date: '2026-12-12' })
    const back = b.transactions.find((t) => t.description === 'Test Friend paid back')
    expect(back.amount).toBe(16)
    expect(isMoneyBack(back)).toBe(true)
    // Changing its note doesn't flip it to −$16.
    b = editTransaction(b, back.id, { notes: 'Gran' })
    expect(b.transactions.find((t) => t.id === back.id).amount).toBe(16)
    // Switching it back to spending does.
    expect(editTransaction(b, back.id, { back: false }).transactions.find((t) => t.id === back.id).amount).toBe(-16)
    // In: income only. Out: spending less money back ($40 − $16). Transfers are left out.
    expect(flowTotals(b.transactions)).toEqual({ moneyIn: 500, moneyOut: 24, back: 16 })
  })

  it('keeps a card payment as two moves: out of checking and into the card, kind kept, never counted (Step 107.1)', () => {
    let b = emptyBudget()
    b = addTransaction(b, { type: 'transfer', amount: 200, description: 'Credit Card Payment', category: 'Credit Card Payment', account: 'Test Checking', date: '2026-12-10' })
    b = addTransaction(b, { type: 'transfer', back: true, amount: 200, description: 'Credit Card Payment', category: 'Credit Card Payment', account: 'Test Card', date: '2026-12-10' })
    const [out, into] = b.transactions
    expect([out.amount, into.amount]).toEqual([-200, 200])
    expect(into.category).toBe('Credit Card Payment')
    // Changing the card's side keeps it + and keeps its kind.
    b = editTransaction(b, into.id, { notes: 'Test note' })
    expect(b.transactions.find((t) => t.id === into.id)).toMatchObject({ amount: 200, category: 'Credit Card Payment' })
    expect(flowTotals(b.transactions)).toEqual({ moneyIn: 0, moneyOut: 0, back: 0 })
  })

  it('offers every open account, then others used before', () => {
    let b = { ...emptyBudget(), accounts: { list: [{ name: 'Test Checking' }, { name: 'Test Card' }, { name: 'Test Old', closed: true }] } }
    b = addTransaction(b, { type: 'expense', amount: 5, account: 'Test Cash Jar', date: '2026-12-01' })
    b = addTransaction(b, { type: 'expense', amount: 5, account: 'test card', date: '2026-12-02' })
    expect(accountChoices(b)).toEqual(['Test Checking', 'Test Card', 'Test Cash Jar'])
  })
})

describe('To account on Moved transactions (Step 114)', () => {
  it('keeps the To account only for money moved out of an account', () => {
    const out = makeTransaction({ type: 'transfer', amount: 50, account: 'Checking', toAccount: 'Emergency Fund', date: '2027-01-02' })
    expect(out.amount).toBe(-50)
    expect(out.toAccount).toBe('Emergency Fund')
    const into = makeTransaction({ type: 'transfer', back: true, amount: 50, account: 'Emergency Fund', toAccount: 'X', date: '2027-01-02' })
    expect(into.toAccount).toBe('')
    expect(makeTransaction({ type: 'expense', amount: 5, toAccount: 'X' }).toAccount).toBe('')
    const kept = normalizeBudget({ ...emptyBudget(), transactions: [out] })
    expect(kept.transactions[0].toAccount).toBe('Emergency Fund')
  })
})

describe('Moves entered once, saved as two linked rows (Step 116)', () => {
  const move = { type: 'transfer', pair: true, amount: 200, from: 'Main Checking', to: 'Travel Fund', date: '2027-01-05', category: 'Account Transfer', description: '', notes: '' }
  it('adds both rows, worded like the spreadsheet', () => {
    const b = addTransaction(emptyBudget(), move)
    const [out, inn] = b.transactions
    expect([out.account, out.amount, out.toAccount, out.description]).toEqual(['Main Checking', -200, 'Travel Fund', 'Transfer to Travel Fund'])
    expect([inn.account, inn.amount, inn.toAccount, inn.description]).toEqual(['Travel Fund', 200, '', 'Transfer from Main Checking'])
    expect(out.pairId).toBeTruthy()
    expect(inn.pairId).toBe(out.pairId)
    expect(addTransaction(emptyBudget(), { ...move, to: 'main checking' }).transactions).toEqual([])
    expect(normalizeBudget(b).transactions.map((t) => t.pairId)).toEqual([out.pairId, out.pairId])
  })
  it('changing or deleting either row changes both', () => {
    let b = addTransaction(emptyBudget(), move)
    const [out, inn] = b.transactions
    b = editTransaction(b, inn.id, { ...move, amount: 250, to: 'General Savings', description: 'Top up' })
    expect(b.transactions.map((t) => [t.id, t.account, t.amount, t.description])).toEqual([
      [out.id, 'Main Checking', -250, 'Top up'],
      [inn.id, 'General Savings', 250, 'Top up'],
    ])
    expect(pairOf(b, b.transactions[1]).map((t) => t.id)).toEqual([out.id, inn.id])
    // Turned into spending: this row stays, its other half goes.
    const spent = editTransaction(b, out.id, { type: 'expense', amount: 9, account: 'Main Checking', category: 'Food', date: '2027-01-05' })
    expect(spent.transactions.map((t) => [t.id, t.type, t.amount])).toEqual([[out.id, 'expense', -9]])
    expect(deleteTransaction(b, inn.id).transactions).toEqual([])
  })
  it('a single copied row stays single, and spending changed into a move becomes a pair', () => {
    let b = addTransaction(emptyBudget(), { type: 'transfer', back: true, amount: 50, account: 'Travel Fund', date: '2027-01-05' })
    const id = b.transactions[0].id
    b = editTransaction(b, id, { type: 'transfer', back: true, amount: 60, account: 'Travel Fund', date: '2027-01-05' })
    expect(b.transactions.map((t) => [t.amount, t.pairId])).toEqual([[60, '']])
    b = addTransaction(b, { type: 'expense', amount: 5, account: 'Main Checking', date: '2027-01-06' })
    const e = b.transactions[1].id
    b = editTransaction(b, e, { ...move, amount: 5 })
    expect(b.transactions.length).toBe(3)
    expect(b.transactions[1].id).toBe(e)
    expect(b.transactions[2].pairId).toBe(b.transactions[1].pairId)
  })
})

describe('monthFigures and topPlaces (Step 157)', () => {
  const list = [
    { type: 'income', amount: 1000, description: 'Pay' },
    { type: 'expense', amount: -60.5, description: 'Test Grocer' },
    { type: 'expense', amount: -20, description: 'test grocer ' },
    { type: 'expense', amount: 10, description: 'Test Grocer' },
    { type: 'bill', amount: -300, description: 'Rent' },
    { type: 'expense', amount: -5, description: 'Cafe' },
    { type: 'transfer', amount: -400, description: 'Card payment' },
  ]
  it('splits a month into in, spending, money back, bills and kept', () => {
    expect(monthFigures(list)).toEqual({ moneyIn: 1000, spending: 85.5, moneyBack: 10, bills: 300, kept: 624.5 })
  })
  it('lists the places with the most spent, money back taken off', () => {
    expect(topPlaces(list)).toEqual([
      { name: 'Rent', amount: 300 },
      { name: 'Test Grocer', amount: 70.5 },
      { name: 'Cafe', amount: 5 },
    ])
    expect(topPlaces(list, 1)).toHaveLength(1)
  })
})
