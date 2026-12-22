// Transactions in twice (Step 186). Run with: npm test

import { describe, expect, it } from 'vitest'
import { connectSheet, emptyBudget, replaceTransactions, sameTransactions } from './budget'
import { findDoubles, removeDoubles, sheetIds } from './doubles'
import { mergeData } from './syncMerge'

const rows = (n) =>
  Array.from({ length: n }, (_, i) => ({ date: `2026-12-${String(i + 1).padStart(2, '0')}`, type: 'expense', description: `Shop ${i}`, category: 'Food', account: 'Checking', amount: -(i + 1), notes: '' }))
const coffee = { ...rows(1)[0], description: 'Coffee', amount: -5 }
const doubled = (list) => ['a', 'b'].flatMap((side) => list.map((t, i) => ({ ...t, id: `${side}${i}`, origin: 'sheet' })))
const plain = (list) => list.map((t) => `${t.date} ${t.description} ${t.amount}`).sort()

describe('reading the spreadsheet on two devices', () => {
  const base = { budget: { ...connectSheet(emptyBudget(), { id: 's' }, rows(5)) } }
  // The copy both devices had was read by an older version, with random ids.
  base.budget.transactions = base.budget.transactions.map((t, i) => ({ ...t, id: `old${i}` }))
  const read = (list) => ({ budget: replaceTransactions(base.budget, list) })

  it('does not double the list when they sync', () => {
    const list = [...rows(6), coffee, coffee]
    const merged = mergeData(base, read(list), read(list)).data.budget.transactions
    expect(plain(merged)).toEqual(plain(list))
    expect(new Set(merged.map((t) => t.id)).size).toBe(8)
  })

  it('keeps both devices’ newer rows when they read it at different times', () => {
    const merged = mergeData(base, read(rows(6)), read(rows(7))).data.budget.transactions
    expect(plain(merged)).toEqual(plain(rows(7)))
  })

  it('a doubled list is put right by the next read', () => {
    const budget = { ...base.budget, transactions: doubled(rows(6)) }
    expect(sameTransactions(rows(6), budget.transactions)).toBe(false)
    expect(replaceTransactions(budget, rows(6)).transactions).toHaveLength(6)
  })

  it('ids depend on what a row says', () => {
    const [a, b] = sheetIds([coffee, { ...coffee, amount: -6 }])
    expect(a.id).not.toBe(b.id)
    expect(sheetIds([coffee])[0].id).toBe(a.id)
  })
})

describe('cleaning up a doubled list', () => {
  const app = { ...coffee, id: 'mine', origin: 'manual' }

  it('takes out one of each, and leaves real repeats and what you added', () => {
    const list = [...rows(8), coffee, coffee]
    const budget = { ...emptyBudget(), transactions: [...doubled(list), app, { ...app, id: 'mine2' }] }
    expect(findDoubles(budget.transactions)).toMatchObject({ times: 2, from: '2026-12-01', to: '2026-12-08', unsure: 0 })
    const fixed = removeDoubles(budget)
    expect(plain(fixed.transactions)).toEqual(plain([...list, app, app]))
    expect(removeDoubles(fixed)).toBe(fixed)
  })

  it('leaves a pair alone when you changed one of them, and says so', () => {
    const transactions = doubled(rows(10))
    transactions[3] = { ...transactions[3], category: 'Gifts' }
    const found = findDoubles(transactions)
    expect(found.extra).toHaveLength(9)
    expect(found.unsure).toBe(1)
    expect(removeDoubles({ transactions }).transactions).toHaveLength(11)
  })

  it('handles three copies, and rows only one device had', () => {
    const list = rows(8)
    const transactions = [...doubled(list), ...list.map((t, i) => ({ ...t, id: `c${i}`, origin: 'sheet' })), { ...rows(9)[8], id: 'new', origin: 'sheet' }]
    expect(plain(removeDoubles({ transactions }).transactions)).toEqual(plain(rows(9)))
  })

  it('two devices cleaning up keep the same copies', () => {
    const transactions = doubled(rows(6))
    const ids = (list) => removeDoubles({ transactions: list }).transactions.map((t) => t.id).sort()
    expect(ids([...transactions].reverse())).toEqual(ids(transactions))
  })

  it('never offers it for an ordinary list with a few repeats', () => {
    const list = [...rows(20), ...[1, 2, 3, 4, 5, 6].flatMap((n) => [{ ...coffee, amount: -n - 0.5 }, { ...coffee, amount: -n - 0.5 }])].map((t, i) => ({ ...t, id: `x${i}`, origin: 'sheet' }))
    expect(findDoubles(list)).toBe(null)
    expect(findDoubles([])).toBe(null)
  })
})
