import { describe, expect, it } from 'vitest'
import {
  addLine,
  addLines,
  leftoverLines,
  leftoverNames,
  leftoverRuleProblem,
  normalizeLeftoverRule,
  setLeftoverRule,
  latestCheck,
  monthStrip,
  planMonth,
  plannedPaydays,
  removeMonth,
  appDistribution,
  distributionFor,
  trackerNames,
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

describe('Distribution accounts kept in the app (Steps 114–115)', () => {
  const month = {
    checks: [
      { id: 'p1', name: 'Paycheck 1', projected: 1000, actual: 1000, date: '2027-01-02', lines: [
        { id: 'a', name: 'Travel Fund', amount: 100, kind: 'savings', note: '' },
        { id: 'b', name: 'Main Checking', amount: 500, kind: 'savings', note: '' },
      ] },
    ],
  }
  const twelve = (v) => Array.from({ length: 12 }, (_, i) => (i === 11 ? v : null))
  const savings = {
    flowsYear: 2026,
    flows: [
      { name: 'General Savings', planned: twelve(null), actual: twelve(null) },
      { name: 'Travel Fund', planned: twelve(1864.23), actual: twelve(null) },
      { name: 'Fidelity Roth IRA', planned: twelve(null), actual: twelve(null) },
    ],
  }
  let n = 0
  const tx = (o) => ({ id: `t${n++}`, type: 'transfer', category: 'Account Transfer', account: 'Main Checking', toAccount: '', origin: 'sheet', description: '', date: '2026-12-03', ...o })
  it('uses only the tracker accounts, its planned amounts, and transfers with Main Checking', () => {
    const d = appDistribution('2026-12', null, [
      tx({ account: 'Travel Fund', amount: 442, description: 'Transfer from Main Checking' }),
      tx({ account: 'Main Checking', amount: -442, description: 'Transfer to Travel Fund' }), // checking side: not a tracker account
      tx({ account: 'General Savings', amount: -300, description: 'Transfer to Travel Fund' }), // savings to savings
      tx({ account: 'Travel Fund', amount: 300, description: 'Transfer from General Savings' }),
      tx({ account: 'Card A', amount: 50, category: 'Credit Card Payment', description: 'Payment' }),
      tx({ account: 'Travel Fund', amount: 99, description: 'Transfer from Main Checking', date: '2027-01-02' }), // next month
    ], savings)
    expect(d.rows).toEqual([{ name: 'Travel Fund', planned: 1864.23, actual: 442, diff: -1422.23 }])
  })
  it('counts a move made in the app with a To account once, and money taken back out as −', () => {
    const d = appDistribution('2026-12', null, [
      tx({ origin: 'manual', amount: -100, toAccount: 'Travel Fund', description: 'To travel' }),
      tx({ origin: 'manual', account: 'Travel Fund', amount: 100, description: 'From checking' }), // other half
      tx({ origin: 'manual', account: 'General Savings', amount: -40, toAccount: 'Main Checking' }),
      tx({ origin: 'manual', account: 'General Savings', amount: -25, toAccount: 'Travel Fund' }), // savings to savings
    ], savings)
    expect(d.rows).toEqual([
      { name: 'General Savings', planned: null, actual: -40, diff: -40 },
      { name: 'Travel Fund', planned: 1864.23, actual: 100, diff: -1764.23 },
    ])
  })
  it('in other years plans from paycheck Savings lines, but only for tracker accounts', () => {
    const d = appDistribution('2027-01', month, [], savings)
    expect(d.rows).toEqual([{ name: 'Travel Fund', planned: 100, actual: null, diff: -100 }])
    expect(appDistribution('2027-01', month, [], null)).toBeNull()
  })
  it('offers the tracker accounts for the To account box', () => {
    expect(trackerNames(savings)).toEqual(['General Savings', 'Travel Fund', 'Fidelity Roth IRA'])
    expect(trackerNames(null)).toEqual([])
  })
  it('only shows the spreadsheet’s months for the year they were read', () => {
    const savings = { flows: [{ name: 'Emergency Fund', planned: [100, ...Array(11).fill(null)], actual: Array(12).fill(null) }], flowsYear: 2026 }
    expect(distributionFor(savings, '2026-01', '2027-01-05')).not.toBeNull()
    expect(distributionFor(savings, '2027-01', '2027-01-05')).toBeNull()
  })
})

// ---------- Step 130: planning months ahead ----------

describe('planning paychecks ahead (Step 130)', () => {
  const pc = normalizePaychecks({
    months: {
      '2026-12': {
        checks: [
          { id: 'a', name: 'Paycheck 1', projected: 900, actual: 910, date: '2026-12-04', lines: [{ id: 'x', name: 'Card A bill', amount: 400, kind: 'bills' }] },
          { id: 'b', name: 'Paycheck 2', projected: 900, actual: 0, date: '2026-12-11', lines: [{ id: 'y', name: 'Travel Fund', amount: 300, kind: 'savings' }] },
        ],
      },
    },
  })

  it('counts paydays on a week at a time from the latest paycheck', () => {
    expect(latestCheck(pc, '2027-01').id).toBe('b')
    expect(plannedPaydays(pc, '2027-01')).toEqual(['2027-01-01', '2027-01-08', '2027-01-15', '2027-01-22', '2027-01-29'])
    expect(plannedPaydays(normalizePaychecks({}), '2027-01')).toEqual([])
  })

  it('plans a month like the latest paycheck, kept as edited and planned', () => {
    const next = planMonth(pc, '2027-01')
    const m = next.months['2027-01']
    expect([m.planned, m.edited, m.checks.length]).toEqual([true, true, 5])
    expect(m.checks[0]).toMatchObject({ name: 'Paycheck 1', projected: 900, actual: 0, date: '2027-01-01' })
    expect(m.checks.every((c) => c.lines[0].name === 'Travel Fund' && c.lines[0].kind === 'savings')).toBe(true)
    expect(m.checks[0].lines[0].id).not.toBe('y')
    expect(normalizePaychecks(next).months['2027-01'].planned).toBe(true)
  })

  it('copies last month paycheck by paycheck, and can be removed', () => {
    const jan = planMonth(pc, '2027-01')
    const feb = planMonth(jan, '2027-02', 'copy')
    expect(feb.months['2027-02'].checks.map((c) => c.date)).toEqual(['2027-02-05', '2027-02-12', '2027-02-19', '2027-02-26'])
    expect(removeMonth(feb, '2027-02').months['2027-02']).toBeUndefined()
  })

  it('lists this month and the next six for the row of months', () => {
    const s = monthStrip(planMonth(pc, '2027-01'), '2026-12')
    expect(s.map((x) => x.key)).toEqual(['2026-12', '2027-01', '2027-02', '2027-03', '2027-04', '2027-05', '2027-06'])
    expect(s[0]).toMatchObject({ has: true, planned: false, count: 2, total: 1810 })
    expect(s[1]).toMatchObject({ has: true, planned: true, count: 5, total: 4500 })
    expect(s[2]).toMatchObject({ has: false, count: 0 })
  })
})

describe('leftover rule (Batch 2)', () => {
  const pc = normalizePaychecks({ months: { '2026-12': { checks: [{ id: 'a', name: 'Paycheck 1', projected: 600, actual: 0, date: '2026-12-04', lines: [{ id: 'l1', name: 'Card bill', amount: 400, kind: 'bills' }] }] } } })

  it('cleans rules and drops ones that make no sense', () => {
    expect(normalizeLeftoverRule({ mode: 'one', to: ' Test Savings ' })).toEqual({ mode: 'one', to: 'Test Savings', parts: [] })
    expect(normalizeLeftoverRule({ mode: 'one', to: '' })).toBe(null)
    expect(normalizeLeftoverRule({ mode: 'nope', to: 'X' })).toBe(null)
    expect(normalizeLeftoverRule({ mode: 'percent', parts: [{ name: 'A', percent: 0 }] })).toBe(null)
    expect(normalizeLeftoverRule({ mode: 'fixed', to: 'Rest', parts: [{ name: 'A', amount: 25 }, { name: '', amount: 5 }] }).parts).toEqual([{ name: 'A', amount: 25 }])
  })

  it('says what is wrong before saving', () => {
    expect(leftoverRuleProblem({ mode: 'one', to: '' })).toMatch(/account/)
    expect(leftoverRuleProblem({ mode: 'percent', parts: [{ name: 'A', percent: 50 }, { name: 'B', percent: 30 }] })).toMatch(/80%/)
    expect(leftoverRuleProblem({ mode: 'percent', parts: [{ name: 'A', percent: 50 }, { name: 'B', percent: 50 }] })).toBe('')
    expect(leftoverRuleProblem({ mode: 'fixed', to: 'Rest', parts: [] })).toBe('')
  })

  it('suggests lines that always add up to the leftover', () => {
    expect(leftoverLines({ mode: 'one', to: 'Test Savings' }, 200)).toEqual([{ name: 'Test Savings', amount: 200, kind: 'savings', note: 'Leftover' }])
    const thirds = leftoverLines({ mode: 'percent', parts: [{ name: 'A', percent: 33.33 }, { name: 'B', percent: 33.33 }, { name: 'C', percent: 33.34 }] }, 100.01)
    expect(thirds.reduce((t, l) => t + l.amount, 0)).toBeCloseTo(100.01, 2)
    const fixed = leftoverLines({ mode: 'fixed', to: 'Test Savings', parts: [{ name: 'Emergency Fund', amount: 50 }, { name: 'Travel Fund', amount: 200 }] }, 120)
    expect(fixed.map((l) => [l.name, l.amount])).toEqual([['Emergency Fund', 50], ['Travel Fund', 70]]) // money ran out: nothing left for the rest
    expect(leftoverLines({ mode: 'fixed', to: 'Test Savings', parts: [{ name: 'Emergency Fund', amount: 50 }] }, 120).map((l) => l.amount)).toEqual([50, 70])
    expect(leftoverLines({ mode: 'one', to: 'X' }, 0)).toEqual([])
    expect(leftoverLines(null, 50)).toEqual([])
  })

  it('saves the rule with your paychecks and adds the lines you confirmed', () => {
    const withRule = setLeftoverRule(pc, { mode: 'one', to: 'Test Savings' })
    expect(normalizePaychecks(withRule).leftoverRule.to).toBe('Test Savings')
    expect(setLeftoverRule(withRule, null).leftoverRule).toBeUndefined()
    const left = paycheckMonth(withRule.months['2026-12'], '2026-12-01').checks[0].unassigned
    const next = addLines(withRule, '2026-12', 'a', leftoverLines(withRule.leftoverRule, left))
    const c = paycheckMonth(next.months['2026-12'], '2026-12-01').checks[0]
    expect([c.unassigned, c.lines.length, next.months['2026-12'].edited]).toEqual([0, 2, true])
    expect(new Set(c.lines.map((l) => l.id)).size).toBe(2)
  })

  it('offers your Savings Tracker accounts and savings lines you have used', () => {
    const p2 = addLine(pc, '2026-12', 'a', { name: 'Travel Fund', amount: 10, kind: 'savings' })
    expect(leftoverNames(p2, { accounts: [{ name: 'Test Savings' }] })).toEqual(['Test Savings', 'Travel Fund'])
  })
})
