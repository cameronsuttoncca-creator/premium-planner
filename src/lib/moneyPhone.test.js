// Automatic checks for the phone's Money pages (Step 93). Run with: npm test

import { describe, expect, it } from 'vitest'
import { agendaDays, billsDue, finSnapshot } from './moneyPhone'
import { createBill } from './bills'
import { emptyBudget } from './budget'
import { normalizePaychecks } from './paychecks'

const TODAY = '2026-12-10'
const NOW = new Date(`${TODAY}T12:00:00`)
const bill = (o) => ({ ...createBill({ name: o.name, amount: o.amount ?? 10, dueDate: o.dueDate, repeat: o.repeat ?? null, autopay: o.autopay ?? false }, NOW), ...o })
const paychecks = normalizePaychecks({
  months: { '2026-12': { checks: [{ id: 'p', name: 'Paycheck 3', date: '2026-12-16', projected: 620, actual: 0, lines: [] }] } },
})

describe('the phone Financial Dashboard (FD1)', () => {
  it('adds up the month, bills in the next 14 days (late ones counted) and the next payday', () => {
    const budget = {
      ...emptyBudget(),
      transactions: [
        { id: 'a', date: '2026-12-02', amount: 2000, type: 'income', category: 'Paycheck', description: '' },
        { id: 'b', date: '2026-12-03', amount: -1200, type: 'expense', category: 'Rent', description: '' },
        { id: 'c', date: '2026-11-03', amount: 1500, type: 'income', category: 'Paycheck', description: '' },
        { id: 'd', date: '2026-11-04', amount: -900, type: 'expense', category: 'Rent', description: '' },
      ],
      netWorth: { netWorth: -1000, assets: 4000, liabilities: 5000, history: [{ month: 'Nov', netWorth: -1500 }, { month: 'Dec', netWorth: -1000 }], assetItems: [], liabilityItems: [] },
      insights: { bullets: ['One.', 'Two.', 'Three.'] },
    }
    const bills = [bill({ name: 'Late', dueDate: '2026-12-08', amount: 96 }), bill({ name: 'Phone', dueDate: '2026-12-15', amount: 40 }), bill({ name: 'Far', dueDate: '2027-01-20' })]
    const s = finSnapshot({ budget, bills, paychecks }, TODAY)
    expect(s).toMatchObject({ cameIn: 2000, wentOut: 1200, kept: 800, vsLast: 200 })
    expect(s.bills).toEqual({ count: 2, total: 136, overdue: 1 })
    expect(s.netWorth).toEqual({ value: -1000, own: 4000, owe: 5000, change: 500 })
    expect(s.payday).toMatchObject({ name: 'Paycheck 3', amount: 620, days: 6 })
    expect(s.insights).toEqual(['One.', 'Two.'])
    expect(s.budget).toBe(null) // no plan for December
  })
})

describe('the phone Bills page (BL1)', () => {
  it('puts the late bill up next, then this week and later this month', () => {
    const bills = [
      bill({ name: 'Electric', dueDate: '2026-12-08', amount: 96.4 }),
      bill({ name: 'Rent', dueDate: '2026-12-01', amount: 900, repeat: { every: 1, unit: 'month' } }),
      bill({ name: 'Phone', dueDate: '2026-12-15', amount: 40 }),
      bill({ name: 'Movie club', dueDate: '2026-12-28', amount: 10 }),
    ]
    const d = billsDue(bills, TODAY)
    expect(d.next.bill.name).toBe('Rent') // the oldest late bill comes first
    expect(d.overdue.map((i) => i.bill.name)).toEqual(['Electric'])
    expect(d.week.map((i) => i.bill.name)).toEqual(['Phone'])
    expect(d.later.map((i) => i.bill.name)).toEqual(['Movie club'])
    expect(d.toPay).toBe(1046.4)
  })
})

describe('the phone Financial Calendar (FC2)', () => {
  it('lists the next 14 days that have something, with money out, money in and events', () => {
    const bills = [bill({ name: 'Phone', dueDate: '2026-12-15', amount: 40 }), bill({ name: 'Later', dueDate: '2026-12-30', amount: 5 })]
    const a = agendaDays(
      {
        bills,
        paychecks,
        datesMap: { '2026-12-12': [{ id: 'x', title: 'Mom’s birthday' }] },
        eventsMap: { '2026-12-15': [{ id: 'e', calendarId: 'c', title: 'Dentist', time: '2:30 pm', allDay: false }] },
      },
      TODAY,
    )
    expect(a.days.map((d) => d.date)).toEqual(['2026-12-10', '2026-12-12', '2026-12-15', '2026-12-16'])
    expect(a.days[0].items).toEqual([])
    expect(a.days[2].items.map((i) => i.text)).toEqual(['Phone', 'Dentist · 2:30 pm'])
    expect(a.days[3].items[0]).toMatchObject({ kind: 'pay', text: 'Payday · Paycheck 3', amount: 620 })
    expect(a).toMatchObject({ out: 40, incoming: 620, events: 2 })
  })
})
