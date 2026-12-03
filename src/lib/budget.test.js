// Automatic checks for the monthly budget. Run with: npm test
// (All amounts here are made up.)

import { describe, expect, it } from 'vitest'
import {
  addBudgetCategory,
  addMonths,
  applyPlanFile,
  budgetAlerts,
  budgetMonth,
  deleteBudgetCategory,
  editBudgetCategory,
  emptyBudget,
  normalizeBudget,
  parseCsv,
  parseDate,
  parsePlanFile,
  parseSignedAmount,
  parseTransactionsCsv,
  planFor,
  setPlanned,
  statusOf,
} from './budget'

const CSV = [
  '  TRANSACTIONS',
  '  One ledger for every dollar in or out.',
  '',
  'Records,"3 transactions · latest Dec 2, 2026"',
  'Date,Description,Category,Account,Income,Amount,Notes,Period,Check',
  '12/02/2026,Card payment,Credit Card Payment,Checking,Transfer,-$549.17,,2026-12',
  '12/02/2026,Paycheck,Paycheck,Checking,Income,"$1,641.94",,2026-12',
  '12/02/2026,Storage unit,Storage,Card,Bill,-$144.00,"Rent, monthly",2026-12',
  '12/01/2026,"Snacks, ""big"" bag",Miscellaneous,Card,Expense,-$17.62,,2026-12',
  '12/01/2026,Refund,Miscellaneous,Card,Expense,$5.00,,2026-12',
  '11/20/2026,Groceries run,Groceries,Card,Expense,-$90.00,,2026-11',
  '11/21/2026,Mystery,Pet Care,Card,Expense,-$40.00,,2026-11',
  'not a date,Broken row,Gas,Card,Expense,-$1.00,,',
  '',
].join('\r\n')

describe('reading the Transactions CSV', () => {
  it('splits cells with quotes, commas and doubled quotes', () => {
    expect(parseCsv('a,"b, c","say ""hi"""\n1,2,3')).toEqual([
      ['a', 'b, c', 'say "hi"'],
      ['1', '2', '3'],
    ])
  })
  it('reads money and dates the way the spreadsheet writes them', () => {
    expect(parseSignedAmount('-$549.17')).toBe(-549.17)
    expect(parseSignedAmount('$1,641.94')).toBe(1641.94)
    expect(parseSignedAmount('($12.00)')).toBe(-12)
    expect(parseSignedAmount('abc')).toBeNaN()
    expect(parseDate('12/02/2026')).toBe('2026-12-02')
    expect(parseDate('2026-1-5')).toBe('2026-01-05')
    expect(parseDate('02/30/2026')).toBeNull()
  })
  it('finds the header row and the type column (headed "Income"), skipping bad rows', () => {
    const r = parseTransactionsCsv(CSV)
    expect(r.error).toBeUndefined()
    expect(r.transactions).toHaveLength(7)
    expect(r.skipped).toBe(1)
    expect(r).toMatchObject({ from: '2026-11-20', to: '2026-12-02' })
    expect(r.transactions[0]).toEqual({ date: '2026-12-02', description: 'Card payment', category: 'Credit Card Payment', type: 'transfer', amount: -549.17 })
    expect(r.transactions[3].description).toBe('Snacks, "big" bag')
  })
  it('explains files it cannot use', () => {
    expect(parseTransactionsCsv('hello,world').error).toMatch(/no Date, Category and Amount/)
    expect(parseTransactionsCsv('Date,Category,Amount\n12/01/2026,Gas,-5').error).toMatch(/Income, Expense, Bill or Transfer/)
  })
})

describe('plans', () => {
  it('a month with no plan copies the closest earlier month', () => {
    let b = emptyBudget()
    b = setPlanned(b, '2026-11', 'gas', 100)
    b = setPlanned(b, '2026-11', 'storage', 144)
    expect(planFor(b, '2026-10')).toEqual({})
    expect(planFor(b, '2027-02')).toEqual({ gas: 100, storage: 144 })
    b = setPlanned(b, '2026-12', 'gas', 120) // December starts as a copy of November
    expect(b.plans['2026-12']).toEqual({ gas: 120, storage: 144 })
    expect(b.plans['2026-11'].gas).toBe(100)
    expect(setPlanned(b, '2026-12', 'gas', null).plans['2026-12']).toEqual({ storage: 144 })
    expect(addMonths('2026-12', 1)).toBe('2027-01')
    expect(addMonths('2026-01', -1)).toBe('2025-12')
  })
})

describe('the month at a glance', () => {
  const base = () => {
    let b = { ...emptyBudget(), transactions: parseTransactionsCsv(CSV).transactions }
    b = setPlanned(b, '2026-12', 'storage', 144)
    b = setPlanned(b, '2026-12', 'miscellaneous', 14)
    b = setPlanned(b, '2026-12', 'gas', 100)
    return b
  }
  it('spending = Expense + Bill (refunds reduce it); transfers ignored; income and net', () => {
    const m = budgetMonth(base(), '2026-12')
    const row = (name) => m.groups.flatMap((g) => g.rows).find((r) => r.name === name)
    expect(row('Storage')).toMatchObject({ planned: 144, spent: 144, remaining: 0, status: 'ok' }) // fixed: never "near"
    expect(row('Miscellaneous')).toMatchObject({ spent: 12.62, status: 'near', percent: 90 })
    expect(row('Gas')).toMatchObject({ spent: 0, status: 'ok' })
    expect(row('Groceries')).toMatchObject({ planned: null, spent: 0, lastMonth: 90, status: null })
    expect(m).toMatchObject({ planned: 258, spent: 156.62, remaining: 101.38, income: 1641.94, net: 1485.32, hasData: true })
  })
  it('spending in a category the budget lacks shows as Unbudgeted', () => {
    const m = budgetMonth(base(), '2026-11')
    expect(m.unbudgeted.map((r) => [r.name, r.spent, r.status])).toEqual([['Pet Care', 40, 'unbudgeted']])
    expect(m.spent).toBe(130)
  })
  it('statuses and alerts', () => {
    expect(statusOf(100, 101, 'variable')).toBe('over')
    expect(statusOf(100, 85, 'variable')).toBe('near')
    expect(statusOf(100, 84.99, 'variable')).toBe('ok')
    expect(statusOf(null, 5, 'variable')).toBe('unbudgeted')
    let b = setPlanned(base(), '2026-12', 'storage', 100)
    expect(budgetAlerts(budgetMonth(b, '2026-12')).map((r) => [r.name, r.status])).toEqual([
      ['Storage', 'over'],
      ['Miscellaneous', 'near'],
    ])
  })
})

describe('budget categories', () => {
  it('starts with the 19 spreadsheet categories in two groups', () => {
    const b = emptyBudget()
    expect(b.categories).toHaveLength(19)
    expect(b.categories.filter((c) => c.group === 'fixed').map((c) => c.name)).toEqual([
      'Housing & Phone', 'Storage', 'Utilities', 'Insurance', 'Subscriptions', 'Debt Payments',
    ])
  })
  it('add, rename, regroup and delete (planned amounts go with it)', () => {
    let b = emptyBudget()
    expect(addBudgetCategory(b, { name: ' gas ' }).error).toMatch(/already/)
    b = addBudgetCategory(b, { name: 'Pet Care', group: 'variable' }).budget
    expect(b.categories.at(-1)).toEqual({ id: 'pet-care', name: 'Pet Care', group: 'variable' })
    b = editBudgetCategory(b, 'pet-care', { name: 'Pets', group: 'fixed' }).budget
    expect(b.categories.at(-1)).toMatchObject({ name: 'Pets', group: 'fixed' })
    b = setPlanned(b, '2026-12', 'pet-care', 30)
    b = deleteBudgetCategory(b, 'pet-care')
    expect(b.categories.some((c) => c.id === 'pet-care')).toBe(false)
    expect(b.plans['2026-12']).toEqual({})
  })
  it('saved data is cleaned; older data starts with the defaults', () => {
    expect(normalizeBudget(undefined).categories).toHaveLength(19)
    const b = normalizeBudget({
      categories: [{ id: 'gas', name: 'Gas', group: 'odd' }],
      plans: { '2026-12': { gas: '100', ghost: 5 }, bad: {} },
      transactions: [{ date: '2026-12-01', category: 'Gas', type: 'expense', amount: -5 }, { date: 'x', type: 'expense', amount: 1 }],
    })
    expect(b.categories).toEqual([{ id: 'gas', name: 'Gas', group: 'variable' }])
    expect(b.plans).toEqual({ '2026-12': { gas: 100 } })
    expect(b.transactions).toHaveLength(1)
  })
})

describe('importing a budget plan file', () => {
  it('replaces the plans for the months in the file, adding missing categories', () => {
    const file = parsePlanFile(
      JSON.stringify({
        app: 'premium-planner',
        kind: 'budget-plan',
        categories: [{ name: 'Pet Care', group: 'fixed' }],
        plans: { '2026-12': { gas: 100, 'Pet Care': 30, Travel: 0 }, '2026-08': { Travel: 2000 } },
      }),
    )
    expect(file.months).toEqual(['2026-08', '2026-12'])
    let b = setPlanned(emptyBudget(), '2026-12', 'haircuts', 45)
    b = applyPlanFile(b, file)
    expect(b.categories.at(-1)).toMatchObject({ name: 'Pet Care', group: 'fixed' })
    expect(b.plans['2026-12']).toEqual({ gas: 100, 'pet-care': 30 })
    expect(b.plans['2026-08']).toEqual({ travel: 2000 })
    expect(parsePlanFile('{"app":"premium-planner","kind":"bills"}').error).toMatch(/not a Premium Planner budget plan/)
  })
})

describe('saved data (version 5)', () => {
  it('older data gets the default budget; a backup keeps the budget', async () => {
    const { normalizeData, parseBackupText, toBackupText } = await import('./storage')
    const d = normalizeData({ version: 4, tasks: [] })
    expect(d.version).toBe(5)
    expect(d.budget.categories).toHaveLength(19)
    expect(d.budget.transactions).toEqual([])
    const withPlan = { ...d, budget: setPlanned(d.budget, '2026-12', 'gas', 100) }
    expect(parseBackupText(toBackupText(withPlan)).budget.plans).toEqual({ '2026-12': { gas: 100 } })
  })
})
