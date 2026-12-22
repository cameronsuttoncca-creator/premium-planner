// Bank files never count money twice (Step 180). Run with: npm test

import { describe, expect, it } from 'vitest'
import { emptyBudget, normalizeBudget } from './budget'
import { addBankTransactions, addBillPayment, planBankImport, sharesWord, undoBillPayment } from './bankImport'
import { addTransaction, editTransaction, flowTotals, readBankRows, readCsv } from './transactions'

const accounts = { totals: [], cardOfMonth: null, list: [{ name: 'Checking', group: 'cash', balance: 0 }, { name: 'Savings', group: 'cash', balance: 0 }, { name: 'Test Card', group: 'cards', balance: 0 }] }
const start = (fields = {}) => normalizeBudget({ ...emptyBudget(), accounts, ...fields })
const read = (account, ...lines) => readBankRows(readCsv(['Date,Description,Amount', ...lines].join('\n')), 0, { date: 0, description: 1, amount: 2, out: -1, in: -1 }, { account }).transactions
const add = (b, rows, ordinary) => normalizeBudget(addBankTransactions(b, planBankImport(b, rows, ordinary), null, null))
const totals = (b) => flowTotals(b.transactions)

const checking = read('Checking', '2026-12-01,ACME PAYROLL,3000', '2026-12-05,CARD AUTOPAY,-500', '2026-12-06,TO SAVINGS,-1000')
const card = read('Test Card', '2026-12-02,CORNER GROCER,-500', '2026-12-06,PAYMENT THANK YOU,500')
const savings = read('Savings', '2026-12-07,DEPOSIT FROM CHECKING,1000')

describe('moves between your own accounts', () => {
  it('the audit example: income 3,000 and spending 500, in any order of files', () => {
    for (const files of [[checking, card, savings], [savings, card, checking], [card, checking, savings]]) {
      const b = files.reduce((x, f) => add(x, f), start())
      expect(totals(b)).toMatchObject({ moneyIn: 3000, moneyOut: 500 })
      const moves = b.transactions.filter((t) => t.type === 'transfer')
      expect(moves).toHaveLength(4)
      expect(new Set(moves.map((t) => t.pairId)).size).toBe(2) // two linked moves
      expect(moves.find((t) => t.account === 'Checking' && t.amount === -1000).toAccount).toBe('Savings')
      expect(moves.filter((t) => t.category === 'Credit Card Payment')).toHaveLength(2)
      // The same files again add nothing.
      for (const f of files) expect(planBankImport(b, f)).toMatchObject({ fresh: [], links: [] })
    }
  })

  it('links two halves whose wording says nothing, and unlinks what you untick', () => {
    const b = add(start(), read('Checking', '2026-12-05,ONLINE REF 991,-250'))
    const other = read('Savings', '2026-12-06,INCOMING 17,250')
    expect(totals(add(b, other))).toMatchObject({ moneyIn: 0, moneyOut: 0 })
    expect(totals(add(b, other, new Set([0])))).toMatchObject({ moneyIn: 250, moneyOut: 250 })
  })

  it("doesn't mistake ordinary rows for moves", () => {
    const rows = read('Checking', '2026-12-01,ELECTRIC CO AUTOPAY,-80', '2026-12-02,ZELLE TRANSFER TO SAM,-40', '2026-12-03,GIFT CARD SHOP,-25', '2026-12-04,CORNER GROCER,-60')
    expect(planBankImport(start(), rows).moves).toEqual([])
    // A refund on a card isn't a payment, and spending you typed isn't the other half of a deposit.
    expect(planBankImport(start(), read('Test Card', '2026-12-04,SHOE SHOP REFUND,60')).moves).toEqual([])
    const typed = addTransaction(start(), { type: 'expense', amount: 60, description: 'Dinner', account: 'Test Card', date: '2026-12-04' })
    expect(planBankImport(typed, read('Checking', '2026-12-04,MOBILE DEPOSIT,60')).moves).toEqual([])
  })

  it('a move you entered yourself is not added again', () => {
    const b = addTransaction(start(), { type: 'transfer', pair: true, amount: 1000, from: 'Checking', to: 'Savings', date: '2026-12-06' })
    const plan = planBankImport(b, checking)
    expect(plan.already).toBe(1)
    const after = add(add(b, checking), savings)
    expect(after.transactions.filter((t) => Math.abs(t.amount) === 1000)).toHaveLength(2)
  })
})

describe('bills already paid in the app', () => {
  const bill = { name: 'Electric' }
  const payment = { id: 'p1', paidOn: '2026-12-10', amount: 120, account: 'Checking' }
  const bank = read('Checking', '2026-12-12,CITY ELEC CO 8841,-120')

  it('links the bank row to the payment instead of adding it, and remembers it', () => {
    const paid = addBillPayment(start(), bill, payment, 'Utilities')
    const plan = planBankImport(paid, bank)
    expect(plan.links).toMatchObject([{ row: 0, id: 'bill-p1', name: 'Electric' }])
    const b = add(paid, bank)
    expect(totals(b).moneyOut).toBe(120)
    expect(planBankImport(b, bank)).toMatchObject({ already: 1, fresh: [], links: [] })
    // Changing the row keeps the link; undoing the payment keeps the bank's row, once.
    const renamed = editTransaction(b, 'bill-p1', { description: 'Power' })
    expect(planBankImport(renamed, bank).already).toBe(1)
    const undone = undoBillPayment(renamed, 'p1')
    expect(undone.transactions).toMatchObject([{ origin: 'bank', type: 'expense', amount: -120, category: 'Utilities' }])
    expect(planBankImport(undone, bank).already).toBe(1)
  })

  it('unticked, the row is added as spending', () => {
    const paid = addBillPayment(start(), bill, payment)
    expect(totals(add(paid, bank, new Set([0]))).moneyOut).toBe(240)
  })

  it('leaves a known place alone, and other accounts and days', () => {
    let b = addTransaction(start(), { type: 'expense', amount: 9, description: 'Corner Grocer', category: 'Groceries', date: '2026-11-01' })
    b = addBillPayment(b, bill, payment, 'Utilities')
    expect(planBankImport(b, read('Checking', '2026-12-11,CORNER GROCER,-120')).links).toEqual([])
    expect(planBankImport(b, read('Test Card', '2026-12-11,CITY ELEC CO,-120')).links).toEqual([])
    expect(planBankImport(b, read('Checking', '2026-12-20,CITY ELEC CO,-120')).links).toEqual([])
  })

  it('works the other way round: imported first, then marked paid, then undone', () => {
    const b = add(start(), bank)
    const paid = addBillPayment(b, bill, payment, 'Utilities')
    expect(paid.transactions).toHaveLength(1)
    expect(paid.transactions[0]).toMatchObject({ type: 'bill', category: 'Utilities', billPayment: 'p1' })
    expect(addBillPayment(paid, bill, payment)).toBe(paid)
    expect(normalizeBudget(paid).transactions[0].billPayment).toBe('p1')
    expect(undoBillPayment(paid, 'p1').transactions[0]).toMatchObject({ type: 'expense', amount: -120 })
    // Nothing in common with the bill's name: added as before.
    expect(addBillPayment(add(start(), read('Checking', '2026-12-12,SHOE SHOP,-120')), bill, payment).transactions).toHaveLength(2)
  })

  it('compares names by their telling words', () => {
    expect(sharesWord('Electric', 'CITY ELEC CO')).toBe(true)
    expect(sharesWord('Phone bill', 'ONLINE BILL PAYMENT')).toBe(false)
  })
})

describe('rows already in the app', () => {
  it('tells checks apart by number, and knows a row you renamed', () => {
    const rows = read('Checking', '2026-12-03,CHECK 1001,-50', '2026-12-03,CHECK 1002,-50')
    const one = add(start(), rows.slice(0, 1))
    expect(planBankImport(one, rows)).toMatchObject({ already: 1, fresh: [{ description: 'CHECK 1002' }] })
    const both = add(one, rows)
    const renamed = editTransaction(both, both.transactions[0].id, { description: 'Piano lesson' })
    expect(planBankImport(renamed, rows).fresh).toEqual([])
  })
  it('leaves transactions without a bank row exactly as they were saved', () => {
    const b = addTransaction(start(), { type: 'expense', amount: 5, description: 'Coffee', date: '2026-12-01' })
    expect(Object.keys(normalizeBudget(b).transactions[0])).not.toContain('bankText')
  })
})
