import { describe, expect, it } from 'vitest'
import { nextSevenDays, savingsRoom, wealthRoom } from './homeRooms'
import { emptyBudget } from './budget'

const TODAY = '2026-12-21'

describe('Wealth room (Step 154)', () => {
  it('shows net worth, its change, a 12-point line, this month and the next bills', () => {
    const budget = {
      ...emptyBudget(),
      netWorth: {
        netWorth: 5000,
        history: Array.from({ length: 14 }, (_, i) => ({ month: `m${i}`, netWorth: 1000 + i * 100 })),
      },
      transactions: [
        { id: 'a', date: '2026-12-02', amount: 2000, type: 'income', category: 'Paycheck' },
        { id: 'b', date: '2026-12-03', amount: -150, type: 'expense', category: 'Groceries' },
      ],
    }
    const bills = [
      { id: 'p', name: 'Phone', dueDate: '2026-12-24', amount: 40, payments: [] },
      { id: 'r', name: 'Rent', dueDate: '2026-12-30', amount: 900, payments: [] },
      { id: 'i', name: 'Insurance', dueDate: '2027-01-05', amount: 120, payments: [] },
      { id: 'x', name: 'Later', dueDate: '2027-03-01', amount: 5, payments: [] },
    ]
    const w = wealthRoom({ budget, bills }, TODAY)
    expect(w.netWorth).toBe(5000)
    expect(w.change.change).toBe(5000 - 2300)
    expect(w.spark).toHaveLength(12)
    expect(w.spark.at(-1)).toBe(5000)
    expect(w.month).toEqual({ income: 2000, spent: 150, kept: 1850 })
    expect(w.bills.map((b) => b.name)).toEqual(['Phone', 'Rent', 'Insurance'])
  })

  it('has nothing to show without money data', () => {
    const w = wealthRoom({ budget: emptyBudget(), bills: [] }, TODAY)
    expect(w).toMatchObject({ netWorth: null, change: null, spark: [], month: null, bills: [], payday: null })
  })
})

describe('Savings room', () => {
  it('lists the first three goals and counts them all', () => {
    const goals = { items: [1, 2, 3, 4].map((n) => ({ name: `G${n}`, target: 100, current: n * 20 })) }
    const s = savingsRoom({ goals })
    expect(s.total).toBe(4)
    expect(s.goals.map((g) => [g.name, g.percent])).toEqual([
      ['G1', 20],
      ['G2', 40],
      ['G3', 60],
    ])
    expect(savingsRoom(null)).toEqual({ total: 0, goals: [] })
  })
})

describe('Next 7 days', () => {
  it('puts tasks, bills, paydays, dates and a trip start on their days, in a fixed order', () => {
    const days = nextSevenDays(
      {
        tasks: [
          { id: 't1', title: 'Call', dueDate: TODAY },
          { id: 't2', title: 'Done one', dueDate: TODAY, completed: true },
          { id: 't3', title: 'Late', dueDate: '2026-12-20' },
          { id: 't4', title: 'Waiting', dueDate: TODAY, status: 'waiting' },
          { id: 't5', title: 'Far', dueDate: '2027-01-30' },
        ],
        bills: [{ id: 'b', name: 'Phone', dueDate: TODAY, amount: 40, payments: [] }],
        dates: [{ id: 'd', title: 'Birthday', date: '2026-12-22' }],
        paychecks: { months: { '2026-12': { checks: [{ id: 'c', name: 'Payday', date: '2026-12-25', projected: 1400 }] } } },
        travel: { trips: [{ id: 'tr', name: 'Cruise', startDate: '2026-12-27', endDate: '2026-12-30', status: 'booked' }], bucket: [] },
      },
      TODAY,
    )
    expect(days.map((d) => d.key)).toEqual(['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26', '2026-12-27'])
    expect(days[0].items.map((i) => `${i.kind}:${i.title}`)).toEqual(['bill:Phone', 'task:Call'])
    expect(days[1].items.map((i) => i.kind)).toEqual(['date'])
    expect(days[4].items[0]).toMatchObject({ kind: 'payday', amount: 1400 })
    expect(days[6].items[0]).toMatchObject({ kind: 'trip', title: 'Cruise' })
    expect(days[2].items).toEqual([])
  })
})
