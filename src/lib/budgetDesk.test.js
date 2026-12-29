// Automatic checks for the computer Budget page's numbers (Step 52). Made-up amounts only.

import { describe, expect, it } from 'vitest'
import { budgetMonth, emptyBudget, setPlanned } from './budget'
import { budgetHeadline, envelopes, everydayPace, fixedCosts, monthBar, monthCalendar, monthPosition, notPlanned, spendingByDay, spendingPace, worthKnowing } from './budgetDesk'

const TODAY = '2026-12-07'
const tx = (date, category, amount, description = 'Shop', o = {}) => ({ date, category, amount, description, type: 'expense', account: '', notes: '', ...o })

function sample() {
  let b = emptyBudget()
  for (const [id, n] of [['gas', 100], ['haircuts', 40], ['gifts', 150], ['miscellaneous', 100], ['storage', 120], ['insurance', 90]]) b = setPlanned(b, '2026-12', id, n)
  b = {
    ...b,
    transactions: [
      tx('2026-12-01', 'Miscellaneous', -3, 'Corner Market'),
      tx('2026-12-02', 'Storage', -120, 'Test Storage Co', { type: 'bill' }),
      tx('2026-12-02', 'Miscellaneous', -20, 'Corner Market'),
      tx('2026-12-03', 'Miscellaneous', -50, 'Pizza place'),
      tx('2026-12-03', 'Miscellaneous', 20, 'Friend paid back'),
      tx('2026-12-04', 'Gifts', -130, 'Online store', { notes: 'Holiday gifts' }),
      tx('2026-12-05', 'Gas', -30, 'Fuel stop'),
      tx('2026-12-05', 'Miscellaneous', -12, 'Corner Market'),
      tx('2026-12-06', 'Eating Out', -15, 'Cafe'),
      tx('2026-12-06', 'Pay', 2000, 'Job', { type: 'income' }),
    ],
  }
  return b
}

describe('budget headline numbers', () => {
  it('left to spend, bills still to come, everyday money and a daily allowance', () => {
    const m = budgetMonth(sample(), '2026-12')
    const h = budgetHeadline(m, TODAY)
    expect(h.planned).toBe(600)
    expect(h.spent).toBe(360) // 120 storage + 65 misc + 130 gifts + 30 gas + 15 eating out
    expect(h.left).toBe(240)
    expect(h.billsLeft).toBe(90) // insurance not paid yet; storage covered
    expect(h.everydayPlanned).toBe(390)
    expect(h.everydaySpent).toBe(240)
    expect(h.everydayLeft).toBe(150)
    expect(h.daysLeft).toBe(25)
    expect(h.perDay).toBe(6) // 150 / 25
  })
  it('knows where today sits in a month', () => {
    expect(monthPosition('2026-12', TODAY)).toEqual({ total: 31, day: 7, daysLeft: 25, when: 'current' })
    expect(monthPosition('2026-11', TODAY)).toMatchObject({ day: 30, daysLeft: 0, when: 'past' })
    expect(monthPosition('2027-01', TODAY)).toMatchObject({ day: 0, daysLeft: 31, when: 'future' })
  })
})

describe('everyday envelopes', () => {
  it('one per planned everyday category, plus spending with no plan; last purchase and where it mostly went', () => {
    const m = budgetMonth(sample(), '2026-12')
    const list = envelopes(m, sample().transactions)
    expect(list.map((e) => [e.name, e.left, e.status])).toEqual([
      ['Gas', 70, 'ok'],
      ['Haircuts', 40, 'untouched'],
      ['Gifts', 20, 'near'],
      ['Miscellaneous', 35, 'ok'],
      ['Eating Out', -15, 'unbudgeted'],
    ])
    const misc = list.find((e) => e.name === 'Miscellaneous')
    expect(misc.mostly).toEqual({ name: 'Corner Market', count: 3, total: 35 })
    expect(list.find((e) => e.name === 'Gifts').last).toEqual({ description: 'Online store', date: '2026-12-04', notes: 'Holiday gifts' })
    expect(list.find((e) => e.name === 'Haircuts').fill).toBe(1)
    expect(notPlanned(m).map((r) => r.name)).not.toContain('Eating Out')
    expect(notPlanned(m).map((r) => r.name)).toContain('Groceries')
  })
})

describe('bills & fixed costs', () => {
  const bills = [
    { id: 'b1', name: 'Test Insurer', amount: 90, dueDate: '2026-12-10', repeat: { unit: 'month', interval: 1 }, autopay: true, done: false, payments: [], budgetCategory: 'insurance' },
    { id: 'b2', name: 'Test Loan A', amount: 50, dueDate: '2026-12-12', repeat: null, autopay: false, done: false, payments: [], budgetCategory: 'debt-payments' },
    { id: 'b3', name: 'Test Loan B', amount: 60, dueDate: '2026-12-23', repeat: null, autopay: false, done: false, payments: [], budgetCategory: 'debt-payments' },
    { id: 'b4', name: 'Unlinked', amount: 5, dueDate: '2026-12-09', repeat: null, autopay: false, done: false, payments: [], budgetCategory: null },
  ]
  it('paid when the spending covers the plan; linked bills give names, days and autopay', () => {
    const b = sample()
    const fc = fixedCosts(budgetMonth(b, '2026-12'), bills, b.transactions, TODAY)
    expect(fc.rows.map((r) => [r.name, r.paid, r.amount])).toEqual([
      ['Storage', true, 120],
      ['Insurance', false, 90],
      ['Debt Payments', false, 110],
    ])
    expect(fc.rows[0]).toMatchObject({ paidOn: '2026-12-02', lastPlace: 'Test Storage Co', progress: 1 })
    expect(fc.rows[1].bills).toEqual([{ name: 'Test Insurer', date: '2026-12-10', amount: 90, autopay: true, paid: false }])
    expect(fc.rows[2].bills.map((x) => x.date)).toEqual(['2026-12-12', '2026-12-23'])
    expect(fc.paidCount).toBe(1)
  })
  it('a row with only linked bills is paid once they are all marked paid on the Bills page', () => {
    const b = sample()
    const paid = bills.map((x) =>
      x.id === 'b2' || x.id === 'b3' ? { ...x, done: true, payments: [{ id: 'p', paidOn: '2026-12-05', dueDate: x.dueDate, amount: x.amount }] } : x,
    )
    const row = fixedCosts(budgetMonth(b, '2026-12'), paid, b.transactions, TODAY).rows.find((r) => r.name === 'Debt Payments')
    expect(row.paid).toBe(true)
    expect(row.bills.every((x) => x.paid)).toBe(true)
  })
})

describe('the month as one bar (Step 82)', () => {
  it('splits the plan into bills paid, bills to come, everyday spent and left, and compares with an even pace', () => {
    const b = sample()
    const bar = monthBar(budgetMonth(b, '2026-12'), b.transactions, TODAY)
    expect(bar.parts.map((p) => [p.key, p.value])).toEqual([['paid', 120], ['toCome', 90], ['spent', 240], ['left', 150]])
    expect(bar.total).toBe(600)
    expect(bar.vsPace).toBe(Math.round((390 * 7) / 31 - 240)) // spent more than an even pace: negative
    expect(bar.vsPace).toBeLessThan(0)
  })
  it('shows "over plan" when everyday spending passes its plan, and no pace for a past month', () => {
    let b = sample()
    b = setPlanned(setPlanned(b, '2026-12', 'gifts', 0), '2026-12', 'miscellaneous', 50)
    const bar = monthBar(budgetMonth(b, '2026-12'), b.transactions, '2027-01-05')
    expect(bar.parts.at(-1)).toMatchObject({ key: 'over' })
    expect(bar.vsPace).toBe(null)
  })
})

describe('pace, days and the calendar', () => {
  it('everyday spending added up day by day, against an even pace', () => {
    const b = sample()
    const p = everydayPace(budgetMonth(b, '2026-12'), b.transactions, TODAY)
    expect(p.days.map((d) => d.total)).toEqual([3, 23, 53, 183, 225, 240, 240])
    expect(p.even).toBeCloseTo((390 * 7) / 31, 2)
    expect(p.biggest).toMatchObject({ day: 4, amount: 130, category: 'Gifts' })
  })
  it('groups spending by day, newest first, with refunds taken off', () => {
    const days = spendingByDay(sample().transactions, '2026-12')
    expect(days.map((d) => [d.date, d.total])).toEqual([
      ['2026-12-06', 15],
      ['2026-12-05', 42],
      ['2026-12-04', 130],
      ['2026-12-03', 30],
      ['2026-12-02', 140],
      ['2026-12-01', 3],
    ])
  })
  it('lays the month out Sunday first, with spending and bills on their days', () => {
    const b = sample()
    const bills = [{ id: 'x', name: 'Test Bill', amount: 9, dueDate: '2026-12-15', repeat: null, autopay: false, done: false, payments: [], budgetCategory: null }]
    const weeks = monthCalendar('2026-12', b.transactions, bills, TODAY)
    expect(weeks).toHaveLength(5)
    expect(weeks.every((w) => w.length === 7)).toBe(true)
    expect(weeks[0][0]).toMatchObject({ date: '2026-11-29', inMonth: false })
    expect(weeks[0][2]).toMatchObject({ date: '2026-12-01', spent: 3 })
    expect(weeks.flat().find((d) => d.date === '2026-12-15').bills).toEqual([{ name: 'Test Bill', amount: 9, autopay: false, paid: false }])
    expect(weeks.at(-1).at(-1).date).toBe('2027-01-02')
  })
})

describe('worth knowing', () => {
  it('counts the months in a row over plan, then says how this month is going', () => {
    let b = sample()
    for (const mo of ['2026-10', '2026-11']) b = setPlanned(b, mo, 'gas', 10)
    b = { ...b, transactions: [...b.transactions, tx('2026-10-03', 'Gas', -20), tx('2026-11-03', 'Gas', -20)] }
    expect(worthKnowing(b, '2026-12', TODAY)).toBe('Every month since October went over plan. December is the first on track so far, but only $20 is left across Gifts.')
    expect(worthKnowing(sample(), '2026-12', TODAY)).toBe('December is on track so far, but only $20 is left across Gifts.')
    expect(worthKnowing(emptyBudget(), '2026-12', TODAY)).toBeNull()
    expect(worthKnowing(b, '2027-01', '2027-01-01')).toMatch(/Nothing is spent in January yet\.$/)
  })
})

describe('spendingPace (Step 156)', () => {
  it('compares the share spent with the share of the month gone', () => {
    const pos = { when: 'current', day: 15, total: 30 }
    expect(spendingPace({ planned: 1000, spent: 400 }, pos)).toEqual({ share: 0.4, label: '40% of plan · on pace' })
    expect(spendingPace({ planned: 1000, spent: 700 }, pos).label).toBe('70% of plan · ahead of pace')
    expect(spendingPace({ planned: 1000, spent: 1200 }, pos).label).toBe('120% of plan · over plan')
    expect(spendingPace({ planned: 1000, spent: 500 }, { when: 'past', day: 30, total: 30 }).label).toBe('50% of plan')
    expect(spendingPace({ planned: 0, spent: 50 }, pos)).toBeNull()
  })
})
