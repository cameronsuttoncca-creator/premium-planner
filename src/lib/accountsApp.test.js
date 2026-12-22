import { describe, expect, it } from 'vitest'
import { emptyBudget, normalizeBudget } from './budget'
import { netWorthChange } from './dashMoney'
import { withRewards } from './moneyTabs'
import { addAccount, applyCheckIn, balancesAge, checkInGroups, editAccount, liveNetWorth, monthLabelOf, needsCheckIn, previewNet, setBalances, setClosed, totalsOf } from './accountsApp'

const base = () =>
  normalizeBudget({
    ...emptyBudget(),
    accounts: { totals: [], list: [{ name: 'Checking', group: 'cash', balance: 2000, daysSince: 40 }, { name: 'Card A', group: 'cards', balance: 400, limit: 2000 }] },
    netWorth: { assets: 2000, liabilities: 400, netWorth: 1600, assetItems: [], liabilityItems: [], history: [{ month: 'Nov 2026', assets: 1900, liabilities: 500, netWorth: 1400, change: null }] },
  })

describe('accounts kept in the app', () => {
  it('updates only the balances you give, without recording a month-end (Step 183)', () => {
    const b0 = base()
    const [cash, card] = b0.accounts.list
    const b = setBalances(b0, { [card.id]: 512.349, nobody: 5, [cash.id]: 'x' }, '2026-12-14')
    expect(b.accounts.list[1]).toMatchObject({ balance: 512.35, updatedOn: '2026-12-14', used: 26 })
    expect(b.accounts.list[0]).toEqual(cash)
    expect(b.netWorth).toEqual(b0.netWorth)
  })

  it('adds, changes and closes accounts, with names checked', () => {
    let b = addAccount(base(), { name: 'Savings', group: 'cash', balance: '6200', institution: 'Bank A' }, '2026-12-14').budget
    const s = b.accounts.list.at(-1)
    expect(s).toMatchObject({ name: 'Savings', group: 'cash', balance: 6200, updatedOn: '2026-12-14', type: 'Cash or savings', closed: false })
    expect(addAccount(b, { name: 'savings' }, '2026-12-14').error).toMatch(/already/)
    expect(addAccount(b, { name: ' ' }, '2026-12-14').error).toMatch(/name/)
    const card = b.accounts.list.find((a) => a.name === 'Card A')
    b = editAccount(b, card.id, { balance: 300 }, '2026-12-14').budget
    expect(b.accounts.list.find((a) => a.id === card.id)).toMatchObject({ balance: 300, used: 15, updatedOn: '2026-12-14' })
    b = setClosed(b, s.id, true)
    expect(withRewards(b.accounts, null).list.map((a) => a.name)).toEqual(['Checking', 'Card A'])
    expect(normalizeBudget(b).accounts.list.find((a) => a.id === s.id).closed).toBe(true)
    expect(totalsOf(b.accounts.list)).toEqual({ own: 2000, owe: 300, net: 1700 })
  })
})

describe('the monthly check-in', () => {
  it('updates balances, records the month and works out the change', () => {
    const b0 = base()
    const [cash, card] = b0.accounts.list
    expect(checkInGroups(b0).map((g) => g.group)).toEqual(['cash', 'cards'])
    expect(previewNet(b0, { [cash.id]: '2500' })).toEqual({ own: 2500, owe: 400, net: 2100 })
    const b = applyCheckIn(b0, { [cash.id]: 2500, [card.id]: 350 }, '2026-12-14')
    expect(b.accounts.list.map((a) => [a.balance, a.updatedOn])).toEqual([
      [2500, '2026-12-14'],
      [350, '2026-12-14'],
    ])
    expect(b.netWorth.netWorth).toBe(2150)
    expect(b.netWorth.history.at(-1)).toEqual({ month: 'Dec 2026', assets: 2500, liabilities: 350, netWorth: 2150, change: 750, checkIn: '2026-12-14' })
    // A second check-in the same month replaces it.
    const again = applyCheckIn(b, { [cash.id]: 2600 }, '2026-12-20')
    expect(again.netWorth.history.map((h) => h.month)).toEqual(['Nov 2026', 'Dec 2026'])
    expect(normalizeBudget(again).netWorth.history.at(-1).checkIn).toBe('2026-12-20')
    expect(monthLabelOf('2027-01-03')).toBe('Jan 2027')
  })
  it('knows when balances are over 30 days old', () => {
    const b0 = base()
    expect(balancesAge(b0, '2026-12-14')).toBe(40)
    expect(needsCheckIn(b0, '2026-12-14')).toBe(true)
    const b = applyCheckIn(b0, {}, '2026-12-14')
    expect(balancesAge(b, '2027-01-10')).toBe(27)
    expect(needsCheckIn(b, '2027-01-10')).toBe(false)
    expect(needsCheckIn(b, '2027-01-20')).toBe(true)
    expect(needsCheckIn(emptyBudget(), '2027-01-20')).toBe(false)
  })
})

describe('one net worth on every page (Step 180)', () => {
  it('follows the accounts, with or without a check-in', () => {
    let b = base()
    const cash = b.accounts.list[0]
    b = editAccount(b, cash.id, { balance: 5000 }, '2026-12-14').budget
    expect(b.netWorth.netWorth).toBe(1600) // the saved snapshot is left alone
    expect(liveNetWorth(b, '2026-12-14')).toMatchObject({ assets: 5000, liabilities: 400, netWorth: 4600, ratio: 8 })
    expect(liveNetWorth({ ...b, netWorth: null }, '2026-12-14')).toMatchObject({ netWorth: 4600, history: [] })
    expect(liveNetWorth({ ...b, accounts: null }, '2026-12-14')).toBe(b.netWorth)
  })
  it("this month's line follows too, so the change is always against the month before", () => {
    let b = applyCheckIn(base(), {}, '2026-12-01')
    b = editAccount(b, b.accounts.list[0].id, { balance: 2100 }, '2026-12-14').budget
    const nw = liveNetWorth(b, '2026-12-14')
    expect(nw.history.map((h) => [h.month, h.netWorth, h.change])).toEqual([['Nov 2026', 1400, null], ['Dec 2026', 1700, 300]])
    expect(netWorthChange(nw)).toEqual({ change: 300, since: 'Nov 2026' })
  })
  it('debt to assets is what you owe as a share of what you own', () => {
    const b = applyCheckIn(base(), { [base().accounts.list[0].id]: 0 }, '2026-12-14')
    expect(b.netWorth.ratio).toBe(20)
  })
})
