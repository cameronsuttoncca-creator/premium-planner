// Step 188: six bugs from the audit that gave wrong information or erased something.
import { describe, expect, it } from 'vitest'
import { addAccount, applyCheckIn, editAccount, previewNet, totalsOf } from './accountsApp'
import { applyBooksImport, normalizeBooks, parseBooksFile, planBooksImport } from './books'
import { addBudgetCategory, editBudgetCategory, emptyBudget, budgetMonth, normalizeBudget, replaceTransactions, sameTransactions } from './budget'
import { renameMatching } from './cardRewards'
import { createHabit, habitHistory, habitStreak, logHabit, normalizeHabit, pastTargets, weekSoFar } from './habits'
import { createDate, dateStatus, datesByDay, datesNow, groupDates, markDone, normalizeDate, remindersFor, rollDate, undoDone } from './importantDates'

const T = '2026-12-22'
const yearly = (date, more = {}) => createDate({ title: 'Birthday', date, yearly: true, remindDays: 7, ...more })

describe('yearly dates', () => {
  it('a birth year long ago shows on the Planner, counts down and reminds', () => {
    const d = yearly('1951-12-25')
    const [now] = datesNow([d], T)
    expect(Object.keys(datesByDay([now], '2026-12-20', '2027-12-31'))).toEqual(['2026-12-25', '2027-12-25'])
    expect(Object.keys(datesByDay([d], '2026-12-20', '2026-12-31'))).toEqual(['2026-12-25'])
    expect(dateStatus(now, T).label).toBe('In 3 days')
    expect(remindersFor([now], T)).toHaveLength(1)
  })

  it('moves to next year the day after, never on the day, and nothing saved changes', () => {
    const d = yearly('2026-12-22')
    expect(rollDate(d, T)).toBe(d)
    const next = rollDate(d, '2026-12-23')
    expect(next.date).toBe('2027-12-22')
    expect(groupDates([next]).upcoming).toHaveLength(1)
    expect(remindersFor([next], '2026-12-23')).toEqual([])
    expect(d.date).toBe('2026-12-22')
    // Last week on the Planner still shows it.
    expect(Object.keys(datesByDay([next], '2026-12-20', '2026-12-26'))).toEqual(['2026-12-22'])
  })

  it('stays put while it is on, across New Year, and keeps its length', () => {
    const d = yearly('2025-12-30', { endDate: '2026-01-02' })
    expect(rollDate(d, '2027-01-01')).toMatchObject({ date: '2026-12-30', endDate: '2027-01-02' })
    expect(rollDate(d, '2027-01-03')).toMatchObject({ date: '2027-12-30', endDate: '2028-01-02' })
  })

  it('Feb 29 comes back in leap years', () => {
    const d = yearly('2024-02-29')
    expect(rollDate(d, '2026-12-22').date).toBe('2027-02-28')
    expect(rollDate(d, '2027-12-22').date).toBe('2028-02-29')
  })

  it('Done on one that already moved goes to the year after, and Undo brings it back', () => {
    const done = markDone(rollDate(yearly('2026-01-10'), T), T)
    expect(done).toMatchObject({ date: '2028-01-10', prevDate: '2027-01-10' })
    expect(normalizeDate(done)).toEqual(done)
    expect(undoDone(done).date).toBe('2027-01-10')
  })

  it('one-time dates still wait for you', () => {
    const d = createDate({ title: 'Renew passport', date: '2026-12-20' })
    expect(rollDate(d, T)).toBe(d)
    expect(dateStatus(d, T).key).toBe('overdue')
  })
})

describe('importing a books file again', () => {
  const have = normalizeBooks({ items: [{ id: 'b', title: 'Dune', author: 'Herbert', status: 'finished', rating: 5, finishedOn: '2026-03-04', notes: 'Great', isbn: '9780441013593' }], goals: { 2026: 12 }, days: ['2026-03-04'] })
  const go = (book, goals) => {
    const file = parseBooksFile(JSON.stringify({ app: 'premium-planner', kind: 'books', books: [{ title: 'dune', author: 'herbert', ...book }], goals }))
    return applyBooksImport(have, planBooksImport(have, file))
  }

  it('keeps what the file leaves out, and the reading days', () => {
    expect(go({})).toEqual(have)
    expect(go({ notes: '', rating: null, status: 'finished' })).toEqual(have)
  })
  it('never takes a finished book back', () => {
    expect(go({ status: 'want' }).items).toEqual(have.items)
    expect(go({ status: 'reading', progress: 40 }).items).toEqual(have.items)
  })
  it('still updates what the file does say', () => {
    expect(go({ rating: 3, notes: 'Again' }, { 2027: 20 })).toMatchObject({ items: [{ rating: 3, notes: 'Again', finishedOn: '2026-03-04' }], goals: { 2026: 12, 2027: 20 } })
  })
})

describe('renaming a budget category', () => {
  const tx = (id, category, more = {}) => ({ id, date: '2026-12-05', description: id, category, type: 'expense', amount: -80, account: '', notes: '', origin: 'manual', ...more })
  const start = { ...emptyBudget(), categories: [{ id: 'g', name: 'Groceries', group: 'variable' }, { id: 'x', name: 'Fun', group: 'variable' }], plans: { '2026-12': { g: 100 } }, transactions: [tx('a', 'groceries'), tx('b', 'Fun')], storeRules: [{ id: 'r', match: 'kroger', name: '', category: 'Groceries', account: '' }] }
  const renamed = editBudgetCategory(start, 'g', { name: 'Food', group: 'variable' }).budget

  it('takes its spending and store rules along', () => {
    expect(renamed.transactions.map((t) => t.category)).toEqual(['Food', 'Fun'])
    expect(renamed.storeRules[0].category).toBe('Food')
    expect(JSON.stringify(budgetMonth(renamed, '2026-12'))).not.toMatch(/groceries/i)
  })
  it('spreadsheet rows with the old name follow it, without reading as changed', () => {
    const rows = [tx('s', 'Groceries', { origin: undefined })]
    const saved = normalizeBudget(JSON.parse(JSON.stringify(replaceTransactions(renamed, rows))))
    expect(saved.transactions[0].category).toBe('Food')
    expect(sameTransactions(rows, saved.transactions, saved.categories)).toBe(true)
    expect(sameTransactions([...rows, ...rows], saved.transactions, saved.categories)).toBe(false)
  })
  it('a new category with the old name gets its own rows; renaming back undoes it', () => {
    const two = addBudgetCategory(renamed, { name: 'Groceries' }).budget
    expect(replaceTransactions(two, [tx('s', 'Groceries')]).transactions[0].category).toBe('Groceries')
    const back = editBudgetCategory(renamed, 'g', { name: 'Groceries', group: 'variable' }).budget
    expect(back.transactions[0].category).toBe('Groceries')
    expect(replaceTransactions(back, [tx('s', 'Food')]).transactions[0].category).toBe('Groceries')
  })
  it('the Card Guide keeps what you said it counts as', () => {
    expect(renameMatching({ matching: { groceries: 'dining' } }, 'Groceries', 'Food').matching).toEqual({ food: 'dining' })
  })
})

describe('overdrawn accounts', () => {
  const add = (b, group, balance) => addAccount(b, { name: `${group}`, group, balance }, T).budget
  const budget = add(add(emptyBudget(), 'cash', '-200'), 'cards', '-50')
  const [cash, card] = budget.accounts.list

  it('count against you; what is owed stays a positive number', () => {
    expect([cash.balance, card.balance]).toEqual([-200, 50])
    expect(totalsOf(budget.accounts.list).net).toBe(-250)
  })
  it('at a check-in, in its preview, and when edited', () => {
    expect(previewNet(budget, { [cash.id]: '-300', [card.id]: '-10' }).net).toBe(-310)
    const after = applyCheckIn(budget, { [cash.id]: '-300' }, T)
    expect(after.netWorth.netWorth).toBe(-350)
    expect(editAccount(after, cash.id, { name: 'Checking' }, T).budget.accounts.list[0].balance).toBe(-300)
  })
})

describe('changing a habit target', () => {
  const change = (h, fields) => normalizeHabit({ ...h, ...fields, was: pastTargets(h, fields, T) })
  const filled = (fields, days) => days.reduce((h, d) => logHabit(h, d, 1, T), { ...createHabit(fields), createdAt: '2026-11-01T12:00:00Z' })

  it('keeps the streak you had; the new target counts from today', () => {
    const h = filled({ name: 'Read', target: 1, period: 'day' }, ['2026-12-18', '2026-12-19', '2026-12-20', '2026-12-21'])
    const more = change(h, { target: 2 })
    expect(habitStreak(more, T)).toBe(4)
    expect(habitHistory(more, T, 4).map((x) => x.state)).toEqual(['hit', 'hit', 'hit', 'hit'])
    expect(weekSoFar(more, '2026-12-14', T).done).toBe(3)
    expect(habitStreak(logHabit(more, T, 1, T), T)).toBe(4) // 1 of 2 today: not yet
    expect(habitStreak(logHabit(more, T, 2, T), T)).toBe(5)
    expect(habitStreak(more, '2026-12-24')).toBe(0) // missed the new target since
    expect(habitStreak(change(more, { target: 5 }), T)).toBe(4) // changed twice in a day
  })
  it('weeks too, and changing the period starts afresh', () => {
    const h = filled({ name: 'Gym', target: 1, period: 'week' }, ['2026-12-08', '2026-12-15'])
    expect(habitStreak(change(h, { target: 3 }), T)).toBe(2)
    expect(change(change(h, { target: 3 }), { period: 'day', target: 3 }).was).toBeUndefined()
  })
})
