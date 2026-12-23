// Automatic checks for the phone's Money pages (Step 93). Run with: npm test

import { describe, expect, it } from 'vitest'
import { agendaDays, billsDue } from './moneyPhone'
import { createBill } from './bills'
import { normalizePaychecks } from './paychecks'

const TODAY = '2026-12-10'
const NOW = new Date(`${TODAY}T12:00:00`)
const bill = (o) => ({ ...createBill({ name: o.name, amount: o.amount ?? 10, dueDate: o.dueDate, repeat: o.repeat ?? null, autopay: o.autopay ?? false }, NOW), ...o })
const paychecks = normalizePaychecks({
  months: { '2026-12': { checks: [{ id: 'p', name: 'Paycheck 3', date: '2026-12-16', projected: 620, actual: 0, lines: [] }] } },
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
