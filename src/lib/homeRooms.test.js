import { describe, expect, it } from 'vitest'
import { homeBrief, homeComing, homeFigures, homeToday, nextSevenDays, savingsRoom, wealthRoom } from './homeRooms'
import { homeNeeds, needsCover } from './homeNeeds'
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

describe('Meridian Home: the brief', () => {
  const tasks = [
    { id: 'a', title: 'Late one', dueDate: '2026-12-19' },
    { id: 'b', title: 'Stand-up', dueDate: TODAY, time: '10:00' },
    { id: 'c', title: 'Early call', dueDate: TODAY, time: '08:00' },
    { id: 'd', title: 'Any time', dueDate: TODAY },
    { id: 'e', title: 'Done', dueDate: TODAY, completed: true, completedAt: `${TODAY}T08:00:00.000Z` },
    { id: 'w', title: 'Waiting', dueDate: TODAY, status: 'waiting' },
  ]

  it('splits today from overdue and finds the next task with a time still to come', () => {
    const day = homeToday(tasks, TODAY, '09:40')
    expect(day.overdue.map((t) => t.id)).toEqual(['a'])
    expect(day.open.map((t) => t.id).sort()).toEqual(['b', 'c', 'd'])
    expect(day.nextTimed.id).toBe('b')
    expect(homeToday(tasks, TODAY, '11:00').nextTimed).toBeNull()
    expect(homeToday(tasks, TODAY).nextTimed.id).toBe('c')
  })

  it('works out left to spend, net worth and the next payday, or nothing', () => {
    const empty = emptyBudget()
    const cat = empty.categories.find((c) => c.group !== 'income') ?? empty.categories[0]
    const budget = {
      ...empty,
      plans: { '2026-12': { [cat.id]: 400 } },
      transactions: [{ id: 'b', date: '2026-12-03', amount: -150, type: 'expense', category: cat.name }],
      netWorth: { netWorth: 5000, history: [{ month: 'Nov 2026', netWorth: 4000 }] },
    }
    const paychecks = { months: { '2026-12': { checks: [{ id: 'c', name: 'Job', date: '2026-12-25', projected: 1400 }] } } }
    const f = homeFigures({ budget, paychecks }, TODAY)
    expect(f.left).toEqual({ remaining: 250, planned: 400, pct: 63, daysLeft: 11, perDay: 22.72 })
    expect(f.netWorth).toBe(5000)
    expect(f.change).toEqual({ change: 1000, since: 'Nov 2026' })
    expect(f.payday).toMatchObject({ name: 'Job', date: '2026-12-25', amount: 1400, days: 4 })
    expect(homeFigures({}, TODAY)).toEqual({ left: null, netWorth: null, change: null, payday: null })
  })

  it('writes one sentence, most pressing part first', () => {
    const text = (parts) => parts.map((p) => p.text).join(' ')
    const full = homeBrief(
      {
        needs: 3,
        left: { remaining: 412.4 },
        tasks: { left: 3, overdue: 1, total: 5 },
        nextTimed: { title: 'Stand-up', time: '10:00' },
        routinesLeft: 1,
        payday: { date: '2026-12-25', days: 4 },
      },
      TODAY,
    )
    expect(text(full)).toBe('3 things need you. $412 left for December. 3 tasks to go, 1 overdue; next is Stand-up at 10:00 AM. 1 routine to finish. Payday is on Friday.')
    expect(full.map((p) => p.tone)).toEqual(['bad', 'plain', 'quiet', 'quiet', 'quiet'])
    expect(text(homeBrief({ tasks: { left: 0, overdue: 0, total: 0 } }, TODAY))).toBe('No tasks due today.')
    expect(text(homeBrief({ needs: 1, tasks: { left: 0, overdue: 0, total: 2 }, payday: { date: '2026-12-22', days: 1 } }, TODAY))).toBe('1 thing needs you. Every task for today is done. Payday is tomorrow.')
    expect(text(homeBrief({ left: { remaining: -30 }, tasks: { left: 1, overdue: 0, total: 1 }, payday: { date: '2027-01-08', days: 18 } }, TODAY))).toBe('$30 over plan for December. 1 task to go.')
  })

  it('lists what is coming once: not tasks, and not what Needs you already has', () => {
    const bills = [
      { id: 'hand', name: 'Rent', dueDate: '2026-12-22', amount: 900, payments: [] },
      { id: 'auto', name: 'Phone', dueDate: '2026-12-22', amount: 40, autopay: true, payments: [] },
      { id: 'later', name: 'Water', dueDate: '2026-12-26', amount: 30, payments: [] },
      { id: 'late', name: 'Power', dueDate: '2026-12-18', amount: 60, payments: [] },
    ]
    const dates = [
      { id: 'd1', title: 'Renew passport', date: '2026-12-23', category: 'Renewal', remindDays: 30 },
      { id: 'd2', title: 'Birthday', date: '2026-12-27', category: 'Birthday', remindDays: 14 },
    ]
    const input = {
      tasks,
      bills,
      dates,
      paychecks: { months: { '2026-12': { checks: [{ id: 'c', name: 'Job', date: '2026-12-25', projected: 1400 }] } } },
      travel: { trips: [{ id: 'tr', name: 'Cruise', destination: 'Bahamas', startDate: '2027-01-05', endDate: '2027-01-09', status: 'booked' }], bucket: [] },
    }
    const cover = needsCover(input, TODAY)
    expect([...cover.bills]).toEqual(['hand@2026-12-22'])
    expect([...cover.dates]).toEqual(['d1'])
    const rows = homeComing(input, TODAY, { cover })
    expect(rows.map((r) => `${r.kind}:${r.title}:${r.days}`)).toEqual(['bill:Phone:1', 'payday:Job:4', 'bill:Water:5', 'date:Birthday:6', 'trip:Cruise:15'])
    expect(rows[0]).toMatchObject({ autopay: true, amount: 40 })
    expect(rows.at(-1)).toMatchObject({ place: 'Bahamas', date: '2027-01-05' })
    // Without the cover everything in the week is listed; a trip too far off is not.
    expect(homeComing(input, TODAY, { tripDays: 10 }).map((r) => r.title)).toEqual(['Phone', 'Rent', 'Renew passport', 'Job', 'Water', 'Birthday'])
  })

  it('covers exactly the bills and dates the Needs you list names', () => {
    const bills = [
      { id: 'hand', name: 'Rent', dueDate: '2026-12-22', amount: 900, payments: [] },
      { id: 'auto', name: 'Phone', dueDate: '2026-12-22', amount: 40, autopay: true, payments: [] },
    ]
    const dates = [{ id: 'd1', title: 'Renew passport', date: '2026-12-23', category: 'Renewal', remindDays: 30 }]
    const ids = homeNeeds({ bills, dates }, TODAY).map((n) => n.id)
    const cover = needsCover({ bills, dates }, TODAY)
    expect(ids).toEqual([...cover.bills].map((k) => `bill-${k}`).concat([...cover.dates].map((id) => `date-${id}@2026-12-23`)))
  })
})
