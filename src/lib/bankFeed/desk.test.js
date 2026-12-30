// The Bank feed page's rules and its practice bank (Step 276). Run with: npm test

import { describe, expect, it } from 'vitest'
import { normalizeBudget } from '../budget'
import { undoBillPayment } from '../bankImport'
import { mergeData } from '../syncMerge'
import { deleteTransaction, editTransaction } from '../transactions'
import { countNeeds, freeAccounts, leaveOut, linkAccount, linkedAccounts, needsYou, newsByDay, sayFine, takeReport, toLink } from './desk'
import { LAST_DAY, nextDay, practiceDay, readAgain, startPractice, STORY } from './practice'

const linkAll = (b, n = 1) => readAgain(toLink(b).reduce((x, a) => linkAccount(x, a.id, a.looksLike, practiceDay(n)), b), n)
const saved = (s) => ({ ...s, budget: normalizeBudget(JSON.parse(JSON.stringify(s.budget))) })
const until = (n, s = { n: 1, budget: linkAll(startPractice().budget) }) => {
  let now = saved(s)
  while (now.n < n) now = saved(nextDay(now))
  return now.budget
}
const needs = (b, n) => needsYou(b, practiceDay(n))

describe('linking', () => {
  it('takes nothing in until an account is linked, and suggests which', () => {
    const { budget } = startPractice()
    expect(toLink(budget).map((a) => a.looksLike)).toEqual(['Checking', 'Savings', 'Harbor Card'])
    expect(budget.transactions.some((t) => t.bankId)).toBe(false)
    expect(budget.bankFeed.news).toEqual([])
    const after = linkAll(budget)
    expect(needs(after, 1).link).toEqual([])
    expect(newsByDay(after)[0].items.map((n) => [n.kind, n.name])).toEqual([['added', 'Northwind Payroll Dir Dep'], ['yours', 'Fresh Fields'], ['added', 'Gull Coffee']])
  })
  it('gives one of your accounts to one of the bank’s only', () => {
    const { budget } = startPractice()
    const b = linkAccount(budget, 'ACT-checking', 'Checking', practiceDay(1))
    expect(freeAccounts(b)).toEqual(['Savings', 'Harbor Card'])
    expect(linkAccount(b, 'ACT-savings', 'Checking', practiceDay(1))).toBe(b)
    expect(linkAccount(b, 'ACT-savings', 'Nowhere', practiceDay(1))).toBe(b)
  })
  it('an account you leave out brings nothing in, and what came in stays', () => {
    const b = leaveOut(until(2), 'ACT-card')
    expect(b.transactions).toEqual(until(2).transactions.map((t, i) => ({ ...t, id: b.transactions[i].id })))
    const later = until(12, { n: 2, budget: b })
    expect(later.transactions.filter((t) => t.account === 'Harbor Card' && t.date > practiceDay(2))).toEqual([])
    expect(needs(later, 12).link).toEqual([])
    expect(later.transactions.filter((t) => t.description === 'Luna Cantina')).toHaveLength(1)
  })
  it('an account left out and linked again carries on, with nothing twice', () => {
    for (const [off, on] of [[1, 2], [2, 3], [3, 5], [5, 9]]) {
      let b = until(on, { n: off, budget: leaveOut(until(off), 'ACT-card') })
      b = readAgain(linkAccount({ ...b, bankFeed: { ...b.bankFeed, out: [] } }, 'ACT-card', 'Harbor Card', practiceDay(1)), on)
      b = until(12, { n: on, budget: b })
      // (The hotel hold is given up four days after it's first missed, which can be later.)
      const plain = (x) => x.transactions.filter((t) => t.account === 'Harbor Card' && !t.pending).map((t) => `${t.date} ${t.amount}`).sort()
      expect(plain(b), `off on day ${off}, on again on day ${on}`).toEqual(plain(until(12)))
    }
  })
  it('what was pending long ago stays when the account is linked again', () => {
    let b = leaveOut(until(2), 'ACT-card')
    b = linkAccount(b, 'ACT-card', 'Harbor Card', '2027-05-01')
    for (const day of ['2027-05-01', '2027-05-02', '2027-05-09']) b = takeReport(b, { accounts: b.bankFeed.accounts, rows: [], reached: ['ACT-card'], problems: [], since: '2027-04-09' }, day)
    expect(b.transactions.filter((t) => t.date === practiceDay(2) && t.account === 'Harbor Card').map((t) => [t.amount, t.pending])).toEqual([[-42, undefined], [-150, undefined], [-12, undefined]])
  })
  it('linking again under the bank’s new number brings nothing in twice', () => {
    const b = until(12)
    const again = { accounts: [{ id: 'ACT-new', name: 'Harbor Card (3003)', bank: 'Harbor Bank', balance: -365.58, on: practiceDay(12) }], rows: b.bankFeed.seen.filter((s) => s.account === 'ACT-card').map((s, i) => ({ bankAccount: 'ACT-new', bankId: `ACT-new/${i}`, date: s.date, description: s.text, amount: s.amount, pending: false })), reached: ['ACT-new'], problems: [] }
    const seen = takeReport(b, again, practiceDay(12))
    expect(toLink(seen)).toMatchObject([{ id: 'ACT-new', looksLike: 'Harbor Card' }])
    const after = takeReport(linkAccount(seen, 'ACT-new', 'Harbor Card', practiceDay(12)), again, practiceDay(12))
    expect(after.transactions.map((t) => t.id)).toEqual(b.transactions.map((t) => t.id))
  })
})

describe('what waits for you', () => {
  it('a category, a bank that failed, and what the bank never showed', () => {
    expect(needs(until(2), 2).sort.map((t) => t.description)).toEqual(['Luna Cantina', 'Seaside Inn Hold'])
    expect(needs(until(7), 7).problems).toEqual(['Pine Credit Union needs you to sign in again.'])
    expect(needs(until(8), 8).doubt).toEqual([])
    const b = until(9)
    const [t] = needs(b, 9).doubt
    expect(t).toMatchObject({ description: 'Corner Sandwiches', amount: -12 })
    expect(needs(sayFine(b, t.id), 9).doubt).toEqual([])
    expect(countNeeds(needs(deleteTransaction(b, t.id), 9))).toBe(countNeeds(needs(b, 9)) - 1)
  })
  it('says when a bank has gone quiet', () => {
    const b = until(12)
    expect(needsYou(b, practiceDay(12)).quiet).toEqual([])
    expect(needsYou(b, '2027-03-16').quiet).toHaveLength(3)
  })
  it('balances match, but for the sandwich', () => {
    expect(linkedAccounts(until(12), practiceDay(12)).map((a) => [a.account, a.off])).toEqual([['Checking', 0], ['Savings', 0], ['Harbor Card', -12]])
  })
})

describe('what is kept', () => {
  it('a category you choose stays when the tip comes, and the news says it once', () => {
    let b = until(2)
    b = editTransaction(b, b.transactions.find((t) => t.description === 'Luna Cantina').id, { category: 'Eating out' })
    b = until(4, { n: 2, budget: b })
    expect(b.transactions.filter((t) => t.description === 'Luna Cantina')).toMatchObject([{ amount: -50.4, category: 'Eating out' }])
    expect(newsByDay(b)[0].items.filter((n) => n.name === 'Luna Cantina')).toMatchObject([{ kind: 'final', from: -42, amount: -50.4, category: 'Eating out' }])
  })
  it('a bill marked unpaid again keeps the bank’s row, once', () => {
    const b = undoBillPayment(until(5), 'march')
    const later = until(8, { n: 5, budget: b })
    expect(later.transactions.filter((t) => t.amount === -88.2)).toHaveLength(1)
  })
  it('two devices that each read the bank agree after a sync, news included', () => {
    const base = until(3)
    const one = { budget: until(5, { n: 3, budget: base }) }
    const two = { budget: until(5, { n: 3, budget: sayFine(base, 'x') }) }
    // (Each marked the bill paid by itself in this story: that payment has one id.)
    const { budget } = mergeData({ budget: base }, one, two).data
    const plain = (b) => [...normalizeBudget(b).transactions].map((t) => `${t.date} ${t.description} ${t.amount}`).sort()
    expect(plain(budget)).toEqual(plain(one.budget))
    expect(budget.bankFeed.news.map((n) => n.id).sort()).toEqual(one.budget.bankFeed.news.map((n) => n.id).sort())
    expect(budget.bankFeed.fine).toEqual(['x'])
    expect(until(12, { n: 5, budget }).transactions).toHaveLength(until(12).transactions.length)
  })
  it('nothing about it is saved until it’s used', () => {
    expect(normalizeBudget({ transactions: [] })).not.toHaveProperty('bankFeed')
    expect(normalizeBudget({ bankFeed: { on: 'yes', links: { a: 1 }, seen: [null], news: 'x' } }).bankFeed).toMatchObject({ on: false, links: {}, seen: [], news: [] })
  })
})

it('the practice bank has something to say about each of its days', () => {
  expect(STORY).toHaveLength(LAST_DAY)
  const end = { n: LAST_DAY, budget: until(LAST_DAY) }
  expect(nextDay(end)).toEqual(end)
})
