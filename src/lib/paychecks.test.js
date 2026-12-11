import { describe, expect, it } from 'vitest'
import {
  addLine,
  deleteLine,
  editCheck,
  editLine,
  guessKind,
  mergeSheetMonth,
  nextPayday,
  normalizePaychecks,
  parseLine,
  parsePaycheckRows,
  paycheckMonth,
  paycheckTab,
} from './paychecks'

// Made-up rows shaped like a month tab (the block sits to the right of other columns).
const rows = [
  ['', 'Expenses', '', '', '', '', '', '', 'Income', 'Projected Amount', 'Actual Amount', 'Date', 'Notes'],
  ['Shop', '-$5.00', '', '', '', '', '', '', 'Paycheck 1', '$600.00', '$640.50', '12/2/2026', '- $550.25: Card A Bill\n- $90.25: Travel Fund'],
  ['Shop', '-$5.00', '', '', '', '', '', '', 'Paycheck 2', '$600.00', '$0.00', '12/16/2026', '- $350: Car Loan\n- $250: Travel Fund ($50 planned + $200 extra)'],
  ['', '', '', '', '', '', '', '', 'Paycheck 3', '$600.00', '$0.00', '12/30/2026', ''],
  ['', '', '', '', '', '', '', '', 'Other Income', '$0.00', '$9.25'],
  ['', '', '', '', '', '', '', '', '', '$1,800.00', '$649.75'],
  [],
  ['', '', '', '', '', '', '', '', 'Distribution Accounts', 'Projected Distribution', 'Actual Distribution', 'Additional Contributions', 'Time Period'],
  ['', '', '', '', '', '', '', '', 'Travel Fund', '$340.25', '$90.25', '$0.00', 'Dec'],
  ['', '', '', '', '', '', '', '', 'Roth IRA', '$9.00', '$0.00', '$0.00', 'Dec'],
  ['', '', '', '', '', '', '', '', '', '$349.25', '$90.25'],
]

describe('paychecks: reading a month tab', () => {
  it('reads paychecks, their lines, other income and distribution accounts', () => {
    const r = parsePaycheckRows(rows)
    expect(r.checks).toHaveLength(3)
    expect(r.checks[0]).toMatchObject({ name: 'Paycheck 1', projected: 600, actual: 640.5, date: '2026-12-02' })
    expect(r.checks[0].lines.map((l) => [l.name, l.amount, l.kind])).toEqual([
      ['Card A Bill', 550.25, 'bills'],
      ['Travel Fund', 90.25, 'savings'],
    ])
    expect(r.checks[1].lines[1]).toMatchObject({ name: 'Travel Fund', amount: 250, note: '$50 planned + $200 extra' })
    expect(r.checks[1].lines[0].kind).toBe('loans')
    expect(r.checks[2].lines).toEqual([])
    expect(r.other).toEqual({ projected: 0, actual: 9.25 })
    expect(r.distribution).toEqual([
      { name: 'Travel Fund', projected: 340.25, actual: 90.25, extra: 0 },
      { name: 'Roth IRA', projected: 9, actual: 0, extra: 0 },
    ])
  })

  it('explains when the block is missing', () => {
    expect(parsePaycheckRows([['a', 'b']]).error).toMatch(/No paychecks/)
    expect(parsePaycheckRows([['Income', 'Projected Amount'], ['Bonus', '$1']]).error).toMatch(/No “Paycheck” rows/)
  })

  it('reads single lines and guesses kinds', () => {
    expect(parseLine('- $1,040: Rent')).toEqual({ amount: 1040, name: 'Rent', note: '' })
    expect(parseLine('just words')).toBeNull()
    expect(guessKind('Mom')).toBe('other')
    expect(guessKind('Emergency Fund')).toBe('savings')
    expect(paycheckTab('2026-03')).toBe('March')
  })
})

describe('paychecks: saving and editing', () => {
  const read = parsePaycheckRows(rows)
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
  const pc = mergeSheetMonth(normalizePaychecks(null), '2026-12', parsePaycheckRows(rows), 'x')

  it('works out statuses and totals', () => {
    const m = paycheckMonth(pc.months['2026-12'], '2026-12-11')
    expect(m.checks.map((c) => c.status)).toEqual(['received', 'next', 'expected'])
    expect(m.checks[0]).toMatchObject({ amount: 640.5, assigned: 640.5, unassigned: 0 })
    expect(m.checks[1]).toMatchObject({ amount: 600, unassigned: 0, days: 5 })
    expect(m.checks[2]).toMatchObject({ unassigned: 600 })
    expect(m).toMatchObject({ cameIn: 649.75, receivedCount: 1, overProjected: 40.5, stillToCome: 1200, toComeCount: 2, planned: 1840.5 })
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
