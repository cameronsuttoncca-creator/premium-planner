import { describe, expect, it } from 'vitest'
import { billEnvelopes, dueWords, holdingWords, isBestMonth, keptBars, nearestGoal, nextPaySlip, payoffTimeline, plain, sinceStart, tapeOf } from './journalMoney'

const today = '2026-12-26' // a Saturday
const bill = (id, dueDate, payments = [], more = {}) => ({ id, name: id, amount: 10, dueDate, repeat: { unit: 'month', interval: 1 }, payments, ...more })

describe('the Heirloom’s Money pages', () => {
  it('adds up the tape: what you own, what you owe, and what it leaves', () => {
    const t = tapeOf({
      list: [
        { name: 'Checking', group: 'cash', balance: 2418.4 },
        { name: 'Old', group: 'cash', balance: 99, closed: true },
        { name: 'Empty', group: 'cards', balance: 0 },
        { name: 'Car loan', group: 'loans', balance: 1000.15 },
      ],
    })
    expect(t.own.map((a) => a.name)).toEqual(['Checking'])
    expect(t.owe.map((a) => a.name)).toEqual(['Car loan'])
    expect([t.totalOwn, t.totalOwe, t.net]).toEqual([2418.4, 1000.15, 1418.25])
    expect(tapeOf({ list: [] })).toBeNull()
    expect(plain(-2418.4)).toBe('2,418.40')
  })

  it('finds the goal that is nearly there', () => {
    const goals = [
      { name: 'Fund', target: 6000, current: 4380 },
      { name: 'Utah', target: 1500, current: 1447 },
      { name: 'Done', target: 900, current: 900 },
      { name: 'Not begun', target: 5, current: 0 },
    ]
    expect(nearestGoal(goals)).toEqual({ name: 'Utah', left: 53 })
    expect(nearestGoal([])).toBeNull()
  })

  it('puts late bills in the first envelope, and keeps one paid today, stamped', () => {
    const paidOn = (day) => [{ id: `p${day}`, amount: 10, paidOn: day }]
    const bills = [bill('Phone', '2026-12-28'), bill('Internet', '2026-12-24'), bill('Rent', '2027-01-01', paidOn('2026-12-01')), bill('Water', '2027-01-20')]
    expect(billEnvelopes(bills, today).map((e) => [e.bill.name, e.paid])).toEqual([['Internet', false], ['Phone', false], ['Rent', false]])
    const after = bills.map((b) => (b.name === 'Internet' ? bill('Internet', '2027-01-24', paidOn(today)) : b))
    expect(billEnvelopes(after, today).map((e) => [e.bill.name, e.paid])).toEqual([['Phone', false], ['Rent', false], ['Internet', true]])
    const quiet = [bill('Rent', '2027-03-01', paidOn('2026-12-01')), bill('Gym', '2027-03-02', paidOn('2026-12-05'))]
    expect(billEnvelopes(quiet, today).map((e) => [e.bill.name, e.paid])).toEqual([['Gym', true], ['Rent', true]])
  })

  it('says when a bill is due', () => {
    expect(['2026-12-24', '2026-12-25', today, '2026-12-27', '2026-12-28', '2027-01-08'].map((d) => dueWords(d, today))).toEqual([
      '2 days late',
      '1 day late',
      'Due today',
      'Due tomorrow',
      'Due Monday',
      'Due Friday, January 8',
    ])
  })

  it('writes the next pay slip, with what is left after its jobs', () => {
    const check = (date, actual, lines) => ({ name: 'Paycheck', date, projected: 820, actual, lines })
    const paychecks = { months: { '2026-12': { checks: [check('2026-12-17', 820, []), check('2026-12-31', 0, [{ name: 'Rent', amount: 400.1 }, { name: 'Fund', amount: 150 }])] } } }
    expect(nextPaySlip(paychecks, today)).toMatchObject({ date: '2026-12-31', days: 5, amount: 820, left: 269.9 })
    expect(nextPaySlip({ months: {} }, today)).toBeNull()
    expect(nextPaySlip(null, today)).toBeNull()
  })

  it('compares net worth with the start of this year', () => {
    const history = [{ month: 'Dec 2025', netWorth: 1 }, { month: 'Jan 2026', netWorth: 7000 }, { month: 'Nov 2026', netWorth: 12000 }]
    expect(sinceStart(history, 13787.65, today)).toEqual({ change: 6787.65, since: 'January' })
    expect(sinceStart([], 5, today)).toBeNull()
  })

  it('draws each debt’s end as a part of the way to debt-free', () => {
    expect(payoffTimeline({ paidOff: [{ name: 'Car', month: 10, label: 'Oct 2027' }, { name: 'School', month: 40, label: 'Apr 2030' }] })).toEqual([
      { name: 'Car', label: 'Oct 2027', percent: 25 },
      { name: 'School', label: 'Apr 2030', percent: 100 },
    ])
    expect(payoffTimeline(null)).toEqual([])
  })

  it('words the certificate', () => {
    expect(holdingWords(2, 4)).toBe('in two accounts and four holdings')
    expect(holdingWords(1, 0)).toBe('in one account')
    expect(holdingWords(12, 1)).toBe('in 12 accounts and one holding')
  })

  it('measures the bars from the line at zero', () => {
    const months = [{ month: 'Jan', kept: 300 }, { month: 'Feb', kept: -100 }, { month: 'Mar', kept: 100 }, { month: 'Apr', kept: null }]
    const k = keptBars(months)
    expect(k.bars.map((b) => b.height)).toEqual([75, 25, 25, 0])
    expect([k.zero, k.best, k.worst]).toEqual([25, 'Jan', 'Feb'])
    expect(keptBars([{ month: 'Jan', kept: null }])).toBeNull()
    expect(isBestMonth(months, '2026-01')).toBe(true)
    expect(isBestMonth(months, '2026-03')).toBe(false)
    expect(isBestMonth(months.slice(0, 1), '2026-01')).toBe(false)
  })
})
