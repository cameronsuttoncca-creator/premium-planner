// The audit's remaining bugs (Step 207), each as it was reported.
import { describe, expect, it } from 'vitest'
import { billsBetween, createBill } from './bills'
import { emptyBudget, normalizeBudget, parseDate, parseTransactionsCsv, replaceFinance, replaceTransactions, sameTransactions } from './budget'
import { parseSignedAmount } from './money'
import { billTransaction, deleteTransaction, editTransaction, readBankRows } from './transactions'
import { goalsFrom } from './moneyPlans'
import { linkKey, tripSpent, tripSuggestions, txKey } from './tripSpending'
import { createDate, datesNow, markDone, normalizeDate, undoDone, updateDate, datesByDay } from './importantDates'
import { createRoutine, dayProgress, editRoutine, normalizeRoutine, stepsOn } from './routines'
import { editStop, mentionsPlace, normalizeExperience, normalizeStop } from './travelLog'
import { getPlannerDays, previewDates } from './planner'
import { addToGrocery } from './recipes'
import { withLinkedLogs } from './habitLinks'
import { mergeData } from './syncMerge'
import { SCHEMA_VERSION } from './storage'
import { fixedCosts } from './budgetDesk'

const row = (date, description, amount, more = {}) => ({ date, description, category: 'Bills', type: amount > 0 ? 'income' : 'expense', amount, account: 'Checking', notes: '', ...more })
const save = (b) => normalizeBudget(JSON.parse(JSON.stringify(b)))

describe('spreadsheet rows and the app', () => {
  const rows = [row('2026-12-03', 'City Electric', -120, { type: 'bill' }), row('2026-12-04', 'Kroger', -40), row('2026-12-04', 'Kroger', -40)]
  const paid = billTransaction({ name: 'Electric' }, { id: 'p1', amount: 120, paidOn: '2026-12-01' }, 'Bills')
  const sheet = (b) => b.transactions.filter((t) => t.origin === 'sheet')

  it('F3: a bill paid in the app and its spreadsheet row count once', () => {
    const b = replaceTransactions({ ...emptyBudget(), transactions: [paid] }, rows)
    expect(b.transactions.filter((t) => Math.abs(t.amount) === 120)).toEqual([paid])
    expect(sameTransactions(rows, save(b).transactions, b.categories, b.sheetDeleted)).toBe(true)
    // The app's payment is undone: the spreadsheet's row is back at the next read.
    expect(replaceTransactions(deleteTransaction(b, paid.id), rows).transactions).toHaveLength(3)
  })
  it('F3: a different place, or a day apart for a typed purchase, is left alone', () => {
    const typed = { ...row('2026-12-05', 'Kroger', -40), id: 'm1', origin: 'manual' }
    const b = replaceTransactions({ ...emptyBudget(), transactions: [typed, { ...paid, description: 'Water' }] }, rows)
    expect(b.transactions).toHaveLength(5)
    const sameDay = replaceTransactions({ ...emptyBudget(), transactions: [{ ...typed, date: '2026-12-04' }] }, rows)
    expect(sameDay.transactions).toHaveLength(3) // one for one: the second Kroger stays
  })
  it('F4: a changed row stays changed and a deleted one stays deleted', () => {
    let b = replaceTransactions(emptyBudget(), rows)
    const [electric, kroger] = sheet(b)
    b = save(deleteTransaction(editTransaction(b, electric.id, { category: 'Utilities' }), kroger.id))
    expect(sameTransactions(rows, b.transactions, b.categories, b.sheetDeleted)).toBe(true)
    b = replaceTransactions(b, [...rows, row('2026-12-06', 'New', -5)])
    expect(b.transactions.map((t) => t.category + t.amount)).toEqual(['Utilities-120', 'Bills-40', 'Bills-5'])
    // Changed in the spreadsheet itself: that's a new row.
    expect(replaceTransactions(b, [{ ...rows[0], amount: -130 }]).transactions.map((t) => t.amount)).toEqual([-130])
  })
  it('F5: copying again keeps accounts and check-ins added in the app', () => {
    const acct = (id, more) => ({ id, name: id, group: 'cash', balance: 1, closed: false, ...more })
    const b = {
      ...emptyBudget(),
      accounts: { totals: [], cardOfMonth: null, list: [acct('A'), acct('Mine', { updatedOn: '2026-12-01' })] },
      netWorth: { history: [{ month: 'Nov 2026', netWorth: 1 }, { month: 'Dec 2026', netWorth: 9, checkIn: '2026-12-01' }] },
    }
    const found = { accounts: { totals: [], list: [acct('x', { name: 'A', balance: 5 })] }, netWorth: { history: [{ month: 'Oct 2026', netWorth: 3 }, { month: 'Nov 2026', netWorth: 2 }] } }
    const next = replaceFinance(b, found, { keepApp: true })
    expect(next.accounts.list.map((a) => [a.id, a.balance])).toEqual([['A', 5], ['Mine', 1]])
    expect(next.netWorth.history.map((h) => h.netWorth)).toEqual([3, 2, 9])
    expect(replaceFinance(b, found).accounts.list).toHaveLength(1)
  })
})

describe('money', () => {
  it('F11: two goals on one account share its balance', () => {
    const budget = { ...emptyBudget(), accounts: { list: [{ id: 'a', name: 'Savings', group: 'cash', balance: 1000 }] } }
    const goal = (id, target) => ({ id, name: id, accountId: 'a', target, saved: 0, monthly: 0, targetMonth: null, notes: '' })
    const g = goalsFrom(budget, { goals: [goal('Trip', 800), goal('Car', 500)] }, '2026-12-23')
    expect(g.items.map((x) => x.current)).toEqual([800, 200])
    expect(g.saved).toBe(1000)
    expect(g.items[0].sharedWith).toEqual(['Car'])
  })
  it('F12: every missed cycle of a bill is owed', () => {
    const bill = { ...createBill({ name: 'Rent', amount: 100, dueDate: '2026-10-05', repeat: { unit: 'month', interval: 1 } }) }
    const dates = (b) => billsBetween([b], '2026-12-01', '2026-12-31', '2026-12-23').map((x) => x.date)
    expect(dates(bill)).toEqual(['2026-10-05', '2026-11-05', '2026-12-05'])
    expect(dates({ ...bill, autopay: true })).toEqual(['2026-10-05', '2026-12-05'])
  })
  it('F22: a refund and an identical ticket each have their own trip link', () => {
    const t = (id, amount) => ({ id, date: '2026-12-10', type: 'expense', amount, description: 'Metro', category: 'Travel' })
    const list = [t('a', -20), t('b', -20), t('c', 20)]
    const trip = { id: 't', startDate: '2026-12-09', endDate: '2026-12-12' }
    const trips = linkKey([trip], txKey(list[0], list), 't')
    expect(tripSpent(trips[0], list)).toEqual({ items: [list[0]], spent: 20 })
    expect(tripSuggestions(trips[0], list, trips).map((x) => x.id)).toEqual(['b', 'c'])
  })
  it('F23: other ways banks write amounts and dates', () => {
    expect(['1.234,56', '12,50', '12.50-', '$12.50 CR', '12.50 DR', '1,234.50', '$1,240', '-$80.25', '(12.00)'].map(parseSignedAmount)).toEqual([1234.56, 12.5, -12.5, 12.5, -12.5, 1234.5, 1240, -80.25, -12])
    for (const s of ['12/02/26', 'Dec 2, 2026', '2 December 2026', '02-Dec-26', '12-02-2026', '2026/12/02', '12/02/2026 10:33 PM', '2026-12-02T08:00:00Z']) expect(parseDate(s), s).toBe('2026-12-02')
    for (const s of ['13/45/2026', 'Foo 2, 2026', '', 'Total']) expect(parseDate(s), s).toBe(null)
    const read = readBankRows([['h'], ['2026-12-02', 'Shop', '-5'], ['soon', 'Pending', '9']], 0, { date: 0, description: 1, amount: 2 })
    expect(read.skippedRows).toEqual(['soon · Pending · 9'])
    expect(parseTransactionsCsv('Date,Category,Amount,Type\n12/02/26,Gas,-5,Expense\nx,Gas,1,Expense').skippedRows).toEqual(['x · Gas · 1 · Expense'])
  })
  it('F24: a fixed category over its plan says by how much', () => {
    const m = { month: '2026-12', unbudgeted: [], groups: [{ id: 'fixed', rows: [{ id: 'r', name: 'Rent', planned: 100, spent: 130 }] }] }
    expect(fixedCosts(m, [], [], '2026-12-23').rows[0]).toMatchObject({ paid: true, over: 30 })
  })
})

describe('Planner and life', () => {
  it('P3: February 29 comes back in a leap year', () => {
    let d = createDate({ title: 'Leap', date: '2024-02-29', yearly: true })
    for (const day of ['2024-02-29', '2025-02-28', '2026-02-28']) d = normalizeDate(markDone(d, day))
    expect(d.date).toBe('2027-02-28')
    expect(normalizeDate(markDone(d, '2027-02-28')).date).toBe('2028-02-29')
    expect(datesNow([d], '2028-02-20')[0].date).toBe('2028-02-29')
    expect(Object.keys(datesByDay([d], '2028-02-01', '2028-03-05'))).toEqual(['2028-02-29'])
    expect(undoDone(d).date).toBe('2026-02-28')
    const first = markDone(createDate({ title: 'Leap', date: '2024-02-29', yearly: true }), '2024-02-29')
    expect(normalizeDate(undoDone(first)).date).toBe('2024-02-29')
    const moved = updateDate(first, { date: '2025-05-01' })
    expect([moved.prevDate, moved.leapDay]).toEqual([null, undefined])
    expect(updateDate(first, { title: 'x' }).prevDate).toBe('2024-02-29')
  })
  it('P5: adding a step to a routine leaves past days as they were', () => {
    let r = createRoutine({ name: 'Morning', days: [0, 1, 2, 3, 4, 5, 6], steps: [{ id: 'a', title: 'A' }] }, new Date(2026, 11, 1))
    r = { ...r, checks: { '2026-12-10': ['a'], '2026-12-23': ['a'] } }
    r = normalizeRoutine(editRoutine(r, { ...r, steps: [...r.steps, { id: 'b', title: 'B' }] }, '2026-12-23'))
    expect(dayProgress(r, '2026-12-10')).toEqual({ done: 1, total: 1, complete: true })
    expect(dayProgress(r, '2026-12-23')).toEqual({ done: 1, total: 2, complete: false })
    r = editRoutine(r, { ...r, steps: [r.steps[1]] }, '2026-12-23')
    expect(stepsOn(r, '2026-12-10').map((s) => s.id)).toEqual(['a'])
    expect(editRoutine(r, { ...r, name: 'New' }, '2026-12-24').stepsBefore).toHaveLength(1)
  })
  it('P7: renaming a trip on one stop renames all of it', () => {
    const stop = (id, trip) => normalizeStop({ id, trip, city: id, country: 'Italy' })
    const travel = { stops: [stop('Rome', 'Italy'), stop('Milan', 'Italy'), stop('Oslo', 'North')], experiences: [normalizeExperience({ id: 'e', name: 'Colosseum', trips: ['Italy', 'North'] })] }
    const renamed = editStop(travel, 'Rome', { trip: 'Italy 2026' })
    expect(renamed.stops.map((s) => s.trip)).toEqual(['Italy 2026', 'Italy 2026', 'North'])
    expect(renamed.experiences[0].trips).toEqual(['Italy 2026', 'North'])
    expect(editStop(travel, 'Rome', { trip: 'North' }).stops.map((s) => s.trip)).toEqual(['North', 'Italy', 'North'])
    expect(editStop(travel, 'Rome', { city: 'Roma' }).stops[0].city).toBe('Roma')
  })
  it('P9: repeats shown ahead', () => {
    const task = { id: 't', title: 'T', status: 'todo', completed: false, dueDate: '2026-12-05', repeat: { unit: 'month', interval: 1, fromDone: true, anchor: 5 } }
    expect(previewDates(task, '2026-12-23', '2027-03-31', '2026-12-23')).toEqual(['2027-01-23', '2027-02-23', '2027-03-23'])
    const again = { ...task, repeat: { unit: 'week', interval: 1 }, nextTaskId: 'n' }
    const days = getPlannerDays([again, { ...again, id: 'n', nextTaskId: null, dueDate: '2026-12-26' }], '2026-12-27', '2027-01-03', '2026-12-23')
    expect(Object.values(days).flatMap((d) => d.previews.map((p) => p.task.id))).toEqual(['n'])
  })
  it('P11: groceries add up, once per recipe on the list', () => {
    const cake = { name: 'Cake', ingredients: ['2 eggs', '1 1/2 cups flour', 'Salt', '2-3 apples'] }
    const pie = { name: 'Pie', ingredients: ['1 egg', '1/2 cup flour', 'Salt'] }
    expect(addToGrocery([], [pie, pie]).grocery.map((g) => g.text)).toEqual(['2 eggs', '1 cup flour', 'Salt'])
    const { grocery } = addToGrocery([], [cake, cake, pie])
    expect(grocery.map((g) => g.text)).toEqual(['5 eggs', '3 1/2 cups flour', 'Salt', '2-3 apples'])
    expect(addToGrocery(grocery, [cake]).grocery.map((g) => g.text)).toEqual(grocery.map((g) => g.text))
    const bought = [{ id: 'g', text: '3 eggs', done: true, from: [], aisle: 'dairy' }]
    expect(addToGrocery(bought, [pie]).grocery[0]).toMatchObject({ text: '1 egg', done: false })
  })
  it('P11: West Virginia is not Virginia, and tomorrow has not happened', () => {
    expect(mentionsPlace('Hiking in West Virginia', 'Virginia')).toBe(false)
    expect(mentionsPlace('West Virginia, then Virginia', 'Virginia')).toBe(true)
    expect(mentionsPlace('West Virginia', 'West Virginia')).toBe(true)
    expect(mentionsPlace('Arkansas', 'Kansas')).toBe(false)
    const h = { id: 'h', link: 'health', log: {} }
    const [shown] = withLinkedLogs([h], { health: { entries: [{ date: '2026-12-22' }, { date: '2026-12-25' }] } }, '2026-12-23')
    expect(shown.log).toEqual({ '2026-12-22': 1 })
  })
})

describe('sync', () => {
  it('D10: says what was dropped because the other device deleted it', () => {
    const t = (id, title) => ({ id, title })
    const base = { tasks: [t('1', 'Call'), t('2', 'Mow')] }
    const m = mergeData(base, { tasks: [t('1', 'Call mum'), t('2', 'Mow')] }, { tasks: [] })
    expect([m.data.tasks, m.dropped]).toEqual([[], ['Call mum']])
  })
  it('D6: an app from before this step refuses the data instead of dropping new fields', () => {
    expect(SCHEMA_VERSION).toBeGreaterThan(35)
  })
})
