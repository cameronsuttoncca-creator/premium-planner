// Automatic checks for the redesigned Bills page's numbers (Step 56). Made-up bills only.

import { describe, expect, it } from 'vitest'
import { createBill, payBill, subscriptionSummary } from './bills'
import { billLedger, filterCounts, filterLedger, howPaid, nextUp, priceRises } from './billsOverview'

const TODAY = '2026-12-08'
const NOW = new Date(2026, 11, 8, 9)
const MONTHLY = { unit: 'month', interval: 1 }
const bill = (o) => ({ ...createBill({ name: o.name ?? 'Bill', ...o }, NOW), ...o })

// Rent was paid on the 1st; Electric is 2 days late; Phone is due in 3 days; Gym later this month
// (autopay); Water is due in February (every 2 months); an old one-time bill was paid in November.
const rent = payBill(bill({ id: 'rent', name: 'Rent', amount: 1500, dueDate: '2026-12-01', repeat: MONTHLY }), '2026-12-01', NOW)
const electric = bill({ id: 'el', name: 'Electric', amount: 96.4, dueDate: '2026-12-06', repeat: MONTHLY })
const phone = bill({ id: 'ph', name: 'Phone', amount: 40, dueDate: '2026-12-11', repeat: MONTHLY })
const gym = bill({ id: 'gym', name: 'Gym', amount: 35, dueDate: '2026-12-18', repeat: MONTHLY, autopay: true })
const water = bill({ id: 'wa', name: 'Water', amount: 38.2, dueDate: '2027-02-26', repeat: { unit: 'month', interval: 2 } })
const oldOne = payBill(bill({ id: 'old', name: 'Old one', amount: 10, dueDate: '2026-11-10' }), '2026-11-10', NOW)
const BILLS = [rent, electric, phone, gym, water, oldOne]

describe('the Bills page numbers (Step 56)', () => {
  it('next up: the overdue bill first, then the next few (later repeats included)', () => {
    const n = nextUp(BILLS, TODAY)
    expect(n.first.bill.name).toBe('Electric')
    expect(n.after.map((i) => i.bill.name)).toEqual(['Phone', 'Gym', 'Rent', 'Electric'])
    expect(n.after[2]).toMatchObject({ date: '2027-01-01', preview: false }) // Rent's own next date
    expect(n.after[3]).toMatchObject({ date: '2027-01-06', preview: true }) // a later Electric repeat
    expect(nextUp([], TODAY)).toBeNull()
    expect(nextUp([water], TODAY)).toBeNull() // nothing in the next 30 days
  })

  it('how bills are paid: autopay vs by hand, and what the by-hand ones still need this month', () => {
    expect(howPaid(BILLS, TODAY)).toEqual({ autopay: 1, byHand: 4, byHandDue: 136.4 })
  })

  it('the All bills table: one row per bill with this month’s status', () => {
    const l = billLedger(BILLS, TODAY)
    expect(l.rows.map((r) => [r.bill.name, r.status, r.date])).toEqual([
      ['Rent', 'paid', '2026-12-01'],
      ['Electric', 'overdue', '2026-12-06'],
      ['Phone', 'due-soon', '2026-12-11'],
      ['Gym', 'scheduled', '2026-12-18'],
      ['Water', 'later', '2027-02-26'],
    ])
    expect(l.rows[0]).toMatchObject({ canUndo: true, schedule: 'Monthly', monthly: 1500 })
    expect(l).toMatchObject({ paid: 1500, toPay: 171.4, overdue: 96.4, total: 1671.4 })
    // 1500 + 96.40 + 40 + 35 + 19.10 (water every 2 months)
    expect(l.monthly).toBe(1690.5)
  })

  it('a one-time bill paid this month stays in the table as paid', () => {
    const oneOff = payBill(bill({ id: 'x', name: 'Repair', amount: 80, dueDate: '2026-12-02' }), '2026-12-02', NOW)
    expect(billLedger([oneOff], TODAY).rows[0]).toMatchObject({ status: 'paid', schedule: 'One time', monthly: null })
  })

  it('filters and search', () => {
    const { rows } = billLedger(BILLS, TODAY)
    const names = (list) => list.map((r) => r.bill.name)
    expect(names(filterLedger(rows, 'to-pay'))).toEqual(['Electric', 'Phone', 'Gym'])
    expect(names(filterLedger(rows, 'autopay'))).toEqual(['Gym'])
    expect(names(filterLedger(rows, 'paid'))).toEqual(['Rent'])
    expect(names(filterLedger(rows, 'all', ' PHO '))).toEqual(['Phone'])
    expect(filterCounts(rows)).toEqual({ all: 5, 'to-pay': 3, autopay: 1, subscriptions: 0, paid: 1 })
  })

  it('price rises coming up on subscriptions', () => {
    const sub = (o) => bill({ repeat: MONTHLY, subscription: { category: '', account: '', started: '', endedOn: null, prices: o.prices }, ...o })
    const music = sub({ id: 'm', name: 'Music', amount: 10, dueDate: '2026-12-20', prices: [{ id: 'p1', date: '2027-01-20', amount: 12, note: '', from: 10 }] })
    const video = sub({ id: 'v', name: 'Video', amount: 9, dueDate: '2026-12-21', prices: [] })
    expect(priceRises(subscriptionSummary([music, video], TODAY))).toEqual([{ bill: music, change: 2, date: '2027-01-20' }])
  })
})
