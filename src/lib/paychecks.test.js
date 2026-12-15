import { describe, expect, it } from 'vitest'
import {
  addLine,
  appDistribution,
  distributionFor,
  savingsLineNames,
  deleteLine,
  editCheck,
  editLine,
  guessKind,
  mergeSheetMonth,
  nextPayday,
  normalizePaychecks,
  parseLine,
  parsePaycheckLog,
  monthKeyOf,
  mergeSheetLog,
  paycheckMonth,
} from './paychecks'

// Made-up rows shaped like the Income Tracker tab: other tables above, then the Paycheck Log.
const rows = [
  ['  INCOME TRACKER'],
  ['Month', 'Projected', 'Paychecks', 'Interest'],
  ['December', '$1,800.00', '$640.50', '$9.25'],
  [],
  ['  PAYCHECK LOG  ·  PROJECTED VS ACTUAL, WITH YOUR ALLOCATION NOTES'],
  ['Month', 'Pay #', 'Pay Date', 'Projected', 'Actual', 'Variance', 'Allocation Notes'],
  ['Nov 2026', 'Paycheck 1', '11/04/2026', '$500.00', '$510.00', '$10.00', '- $510 - Card Z Bill'],
  ['Dec 2026', 'Paycheck 1', '12/02/2026', '$600.00', '$640.50', '$40.50', '- $550.25: Card A Bill\n-$90.25:Travel Fund\n'],
  ['Dec 2026', 'Paycheck 2', '12/16/2026', '$600.00', '', '', '- $350: Car Loan\n- $250: Travel Fund ($50 planned + $200 extra)'],
  ['Dec 2026', 'Paycheck 3', '12/30/2026', '$600.00', '', '', ''],
]

describe('paychecks: reading the Paycheck Log', () => {
  it('reads each month’s paychecks and their lines', () => {
    const { months } = parsePaycheckLog(rows)
    expect(Object.keys(months)).toEqual(['2026-11', '2026-12'])
    const r = months['2026-12']
    expect(r.checks).toHaveLength(3)
    expect(r.checks[0]).toMatchObject({ name: 'Paycheck 1', projected: 600, actual: 640.5, date: '2026-12-02' })
    expect(r.checks[0].lines.map((l) => [l.name, l.amount, l.kind])).toEqual([
      ['Card A Bill', 550.25, 'bills'],
      ['Travel Fund', 90.25, 'savings'],
    ])
    expect(r.checks[1]).toMatchObject({ actual: 0 })
    expect(r.checks[1].lines[1]).toMatchObject({ name: 'Travel Fund', amount: 250, note: '$50 planned + $200 extra' })
    expect(r.checks[1].lines[0].kind).toBe('loans')
    expect(r.checks[2].lines).toEqual([])
    expect(months['2026-11'].checks[0].lines[0]).toMatchObject({ name: 'Card Z Bill', amount: 510 })
  })

  it('explains when the log is missing or empty', () => {
    expect(parsePaycheckLog([['a', 'b']]).error).toMatch(/No Paycheck Log/)
    expect(parsePaycheckLog([['Month', 'Pay #', 'Pay Date']]).error).toMatch(/no paychecks yet/)
  })

  it('reads single lines with ":" or "-" and guesses kinds', () => {
    expect(parseLine('- $1,040: Rent')).toEqual({ amount: 1040, name: 'Rent', note: '' })
    expect(parseLine('- $165 - Family')).toEqual({ amount: 165, name: 'Family', note: '' })
    expect(parseLine('- $31.37 - Card Q Bill')).toMatchObject({ amount: 31.37, name: 'Card Q Bill' })
    expect(parseLine('just words')).toBeNull()
    expect(guessKind('Family')).toBe('other')
    expect(guessKind('Emergency Fund')).toBe('savings')
    expect(monthKeyOf('Dec 2026')).toBe('2026-12')
    expect(monthKeyOf('September 2026')).toBe('2026-09')
    expect(monthKeyOf('Total')).toBeNull()
  })
})

describe('paychecks: saving and editing', () => {
  const read = parsePaycheckLog(rows).months['2026-12']
  const base = mergeSheetMonth(normalizePaychecks(null), '2026-12', read, '2026-12-11T10:00:00Z')

  it('keeps a month you edited unless forced', () => {
    expect(base.months['2026-12'].edited).toBe(false)
    const edited = editLine(base, '2026-12', 'p1', 'l1-1', { amount: 500, kind: 'other' })
    expect(edited.months['2026-12'].edited).toBe(true)
    expect(edited.months['2026-12'].checks[0].lines[0]).toMatchObject({ amount: 500, kind: 'other', name: 'Card A Bill' })
    const changedSheet = { ...read, checks: read.checks.slice(0, 1) }
    expect(mergeSheetMonth(edited, '2026-12', changedSheet, 'x')).toBe(edited)
    expect(mergeSheetMonth(edited, '2026-12', changedSheet, 'x', { force: true }).months['2026-12'].checks).toHaveLength(1)
  })

  it('a whole log keeps edited months; forceMonth replaces just that one', () => {
    const edited = editLine(base, '2026-12', 'p1', 'l1-1', { amount: 500 })
    const all = parsePaycheckLog(rows).months
    const kept = mergeSheetLog(edited, all, 'y')
    expect(kept.months['2026-12'].checks[0].lines[0].amount).toBe(500)
    expect(kept.months['2026-11'].checks).toHaveLength(1)
    expect(mergeSheetLog(edited, all, 'y', { forceMonth: '2026-12' }).months['2026-12'].checks[0].lines[0].amount).toBe(550.25)
  })

  it('adds, deletes lines and edits a paycheck', () => {
    let pc = addLine(base, '2026-12', 'p3', { name: 'Gym', amount: 25, kind: 'bills' })
    const line = pc.months['2026-12'].checks[2].lines[0]
    expect(line).toMatchObject({ name: 'Gym', amount: 25, kind: 'bills' })
    pc = deleteLine(pc, '2026-12', 'p3', line.id)
    expect(pc.months['2026-12'].checks[2].lines).toEqual([])
    pc = editCheck(pc, '2026-12', 'p2', { actual: 610 })
    expect(pc.months['2026-12'].checks[1].actual).toBe(610)
    expect(pc.months['2026-12'].checks[1].lines).toHaveLength(2)
  })

  it('cleans saved data', () => {
    const pc = normalizePaychecks({ months: { bad: {}, '2026-13': { checks: [] }, '2026-11': { checks: [{ lines: [{ name: 'X', amount: -3, kind: 'nope' }] }] } } })
    expect(Object.keys(pc.months)).toEqual(['2026-11'])
    expect(pc.months['2026-11'].checks[0]).toMatchObject({ name: 'Paycheck 1', projected: 0, date: null })
    expect(pc.months['2026-11'].checks[0].lines[0]).toMatchObject({ amount: 0, kind: 'other' })
  })
})

describe('paychecks: the month view', () => {
  const pc = mergeSheetLog(normalizePaychecks(null), parsePaycheckLog(rows).months, 'x')

  it('works out statuses and totals', () => {
    const m = paycheckMonth(pc.months['2026-12'], '2026-12-11')
    expect(m.checks.map((c) => c.status)).toEqual(['received', 'next', 'expected'])
    expect(m.checks[0]).toMatchObject({ amount: 640.5, assigned: 640.5, unassigned: 0 })
    expect(m.checks[1]).toMatchObject({ amount: 600, unassigned: 0, days: 5 })
    expect(m.checks[2]).toMatchObject({ unassigned: 600 })
    expect(m).toMatchObject({ cameIn: 640.5, receivedCount: 1, overProjected: 40.5, stillToCome: 1200, toComeCount: 2, planned: 1840.5 })
    expect(m.byKind).toEqual({ bills: 550.25, savings: 340.25, loans: 350, other: 0 })
  })

  it('marks a missed payday as late', () => {
    expect(paycheckMonth(pc.months['2026-12'], '2026-12-20').checks.map((c) => c.status)).toEqual(['received', 'late', 'next'])
  })

  it('finds the next payday', () => {
    expect(nextPayday(pc, '2026-12-11')).toEqual({ month: '2026-12', name: 'Paycheck 2', date: '2026-12-16', amount: 600, days: 5 })
    expect(nextPayday(pc, '2026-12-31')).toBeNull()
    expect(nextPayday(null, '2026-12-11')).toBeNull()
  })
})

describe('paychecks: distribution accounts from the Savings Tracker', () => {
  const none = Array(12).fill(null)
  const at = (i, v) => none.map((x, j) => (j === i ? v : x))
  const savings = {
    flows: [
      { name: 'Trip Fund', planned: at(11, 1864), actual: at(11, 442) },
      { name: 'Retirement', planned: at(0, 9), actual: none },
      { name: 'Rainy Day', planned: none, actual: at(11, -50) },
    ],
  }
  it('lists the month’s planned vs actual with the difference', () => {
    expect(distributionFor(savings, '2026-12', '2026-12-11')).toEqual({
      rows: [
        { name: 'Trip Fund', planned: 1864, actual: 442, diff: -1422 },
        { name: 'Rainy Day', planned: null, actual: -50, diff: -50 },
      ],
      planned: 1864,
      actual: 392,
    })
  })
  it('is null for another year, an empty month or no data', () => {
    expect(distributionFor(savings, '2025-12', '2026-12-11')).toBeNull()
    expect(distributionFor(savings, '2026-05', '2026-12-11')).toBeNull()
    expect(distributionFor(null, '2026-12', '2026-12-11')).toBeNull()
  })
})

describe('Distribution accounts kept in the app (Step 114)', () => {
  const month = {
    checks: [
      { id: 'p1', name: 'Paycheck 1', projected: 1000, actual: 1000, date: '2027-01-02', lines: [
        { id: 'a', name: 'Emergency Fund', amount: 100, kind: 'savings', note: '' },
        { id: 'b', name: 'Rent', amount: 500, kind: 'bills', note: '' },
      ] },
      { id: 'p2', name: 'Paycheck 2', projected: 1000, actual: 1000, date: '2027-01-16', lines: [
        { id: 'c', name: 'emergency fund', amount: 50, kind: 'savings', note: '' },
        { id: 'd', name: 'Travel Fund', amount: 75, kind: 'savings', note: '' },
      ] },
    ],
  }
  const tx = (o) => ({ id: Math.random().toString(36), type: 'transfer', category: 'Account Transfer', account: 'Checking', toAccount: '', date: '2027-01-03', ...o })
  it('plans from Savings lines and counts moves, with both halves of a move counted once', () => {
    const d = appDistribution('2027-01', month, [
      tx({ amount: -100, toAccount: 'Emergency Fund' }),
      tx({ amount: 100, account: 'Emergency Fund' }), // the other half of the same move
      tx({ amount: 40, account: 'Travel Fund', date: '2027-01-20' }), // moved in, logged on its own
      tx({ amount: -300, toAccount: 'Card A', category: 'Credit Card Payment' }), // left out
      tx({ amount: -60, toAccount: 'Emergency Fund', date: '2027-02-01' }), // another month
    ])
    expect(d.rows).toEqual([
      { name: 'Emergency Fund', planned: 150, actual: 100, diff: -50 },
      { name: 'Travel Fund', planned: 75, actual: 40, diff: -35 },
    ])
    expect(d.planned).toBe(225)
    expect(d.actual).toBe(140)
    expect(appDistribution('2027-03', null, [])).toBeNull()
  })
  it('lists Savings line names for the To account box', () => {
    expect(savingsLineNames({ months: { '2027-01': month } })).toEqual(['Emergency Fund', 'Travel Fund'])
  })
  it('only shows the spreadsheet’s months for the year they were read', () => {
    const savings = { flows: [{ name: 'Emergency Fund', planned: [100, ...Array(11).fill(null)], actual: Array(12).fill(null) }], flowsYear: 2026 }
    expect(distributionFor(savings, '2026-01', '2027-01-05')).not.toBeNull()
    expect(distributionFor(savings, '2027-01', '2027-01-05')).toBeNull()
  })
})
