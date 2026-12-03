// Automatic checks for bills. Run with: npm test

import { describe, expect, it } from 'vitest'
import {
  applyBillsImport,
  billsBetween,
  monthSummary,
  monthlyEstimate,
  paidHistory,
  parseBillsFile,
  planBillsImport,
  recurringBills,
} from './bills'
import { formatMoney, normalizeAmount, parseAmount } from './money'
import { createTask, normalizeTask, toggleTaskCompletion } from './tasks'

const TODAY = '2026-12-03'
const bill = (o) => ({ ...createTask({ category: 'finance', title: o.title ?? 'Bill', ...o }), ...o })

describe('money', () => {
  it('reads typed amounts', () => {
    expect(parseAmount('$1,240.50')).toBe(1240.5)
    expect(parseAmount(' 12 ')).toBe(12)
    expect(parseAmount('.5')).toBe(0.5)
    expect(parseAmount('')).toBeNull()
    expect(parseAmount('12.345')).toBeNaN()
    expect(parseAmount('-5')).toBeNaN()
    expect(parseAmount('abc')).toBeNaN()
  })
  it('formats US dollars', () => {
    expect(formatMoney(1240.5)).toBe('$1,240.50')
    expect(formatMoney(1240.5, { whole: true })).toBe('$1,241')
  })
  it('saved amounts are cleaned; old tasks have none', () => {
    expect(normalizeAmount('12.999')).toBe(13)
    expect(normalizeAmount(-1)).toBeNull()
    const t = normalizeTask({ id: 'x', title: 'Old task' })
    expect(t.amount).toBeNull()
    expect(t.autopay).toBe(false)
  })
})

describe('bills', () => {
  it('the next copy of a paid repeating bill keeps its amount and autopay', () => {
    const b = bill({ id: 'b', dueDate: '2026-12-10', amount: 11.49, autopay: true, repeat: { unit: 'month', interval: 1 } })
    const after = toggleTaskCompletion([b], 'b', TODAY)
    expect(after).toHaveLength(2)
    expect(after[1]).toMatchObject({ dueDate: '2027-01-10', amount: 11.49, autopay: true, completed: false })
  })
  it('monthly estimate: weekly $20 ≈ $86.67; yearly $24.75 ≈ $2.06', () => {
    expect(monthlyEstimate(bill({ amount: 20, dueDate: TODAY, repeat: { unit: 'week', interval: 1 } }))).toBe(86.67)
    expect(monthlyEstimate(bill({ amount: 24.75, dueDate: TODAY, repeat: { unit: 'year', interval: 1 } }))).toBe(2.06)
    expect(monthlyEstimate(bill({ amount: 15, dueDate: TODAY, repeat: { unit: 'month', interval: 6 } }))).toBe(2.5)
    expect(monthlyEstimate(bill({ dueDate: TODAY, repeat: { unit: 'month', interval: 1 } }))).toBeNull()
  })
  it('coming up: overdue + due soon + repeat previews, by date; other categories ignored', () => {
    const tasks = [
      bill({ id: 'late', title: 'Late', dueDate: '2026-11-28', amount: 10 }),
      bill({ id: 'wk', title: 'Weekly', dueDate: '2026-12-05', amount: 20, repeat: { unit: 'week', interval: 1 } }),
      bill({ id: 'far', title: 'Far', dueDate: '2027-02-01', amount: 99 }),
      { ...bill({ id: 'other', title: 'Not a bill', dueDate: '2026-12-05' }), category: 'personal' },
    ]
    const items = billsBetween(tasks, TODAY, '2027-01-02', TODAY)
    expect(items.map((i) => [i.date, i.task.id, i.preview])).toEqual([
      ['2026-11-28', 'late', false],
      ['2026-12-05', 'wk', false],
      ['2026-12-12', 'wk', true],
      ['2026-12-19', 'wk', true],
      ['2026-12-26', 'wk', true],
      ['2027-01-02', 'wk', true],
    ])
  })
  it('this month: paid + still to pay = total; counts bills with no amount', () => {
    const paid = { ...bill({ id: 'p', dueDate: '2026-12-02', amount: 130 }), completed: true, completedAt: new Date(2026, 11, 2, 9).toISOString() }
    const lastMonth = { ...bill({ id: 'l', dueDate: '2026-11-02', amount: 130 }), completed: true, completedAt: new Date(2026, 10, 2, 9).toISOString() }
    const tasks = [
      paid,
      lastMonth,
      bill({ id: 'a', dueDate: '2026-12-10', amount: 11.49 }),
      bill({ id: 'b', dueDate: '2026-12-23', amount: 400 }),
      bill({ id: 'c', dueDate: '2026-12-29' }),
      bill({ id: 'd', dueDate: '2027-01-05', amount: 50 }),
    ]
    expect(monthSummary(tasks, TODAY)).toMatchObject({ paid: 130, toPay: 411.49, total: 541.49, unknown: 1 })
    const hist = paidHistory(tasks, TODAY)
    expect(hist.map((g) => [g.month, g.tasks.length, g.total])).toEqual([
      ['2026-12-01', 1, 130],
      ['2026-11-01', 1, 130],
      ['2026-10-01', 0, 0],
    ])
  })
  it('recurring list: open repeating bills, biggest monthly cost first, with a monthly total', () => {
    const tasks = [
      bill({ title: 'Music', dueDate: '2026-12-10', amount: 11.49, repeat: { unit: 'month', interval: 1 } }),
      bill({ title: 'Car', dueDate: '2026-12-23', amount: 400, repeat: { unit: 'month', interval: 1 } }),
      bill({ title: 'One-off', dueDate: '2026-12-23', amount: 500 }),
    ]
    const { rows, monthlyTotal } = recurringBills(tasks)
    expect(rows.map((r) => r.task.title)).toEqual(['Car', 'Music'])
    expect(rows[0].schedule).toBe('Monthly')
    expect(monthlyTotal).toBe(411.49)
  })
})

describe('import bills', () => {
  const file = JSON.stringify({
    app: 'premium-planner',
    kind: 'bills',
    bills: [
      { title: 'Log music streaming payment', amount: 11.49, autopay: true },
      { title: 'Cloud backup', amount: 24.75, autopay: true, dueDate: '2027-04-24', repeat: { unit: 'year', interval: 1 }, notes: 'Yearly' },
    ],
  })
  it('reads the file, or explains what is wrong', () => {
    expect(parseBillsFile('nope').error).toMatch(/could not be read/)
    expect(parseBillsFile('{"app":"premium-planner","tasks":[]}').error).toMatch(/not a Premium Planner bills/)
    expect(parseBillsFile(file).bills).toHaveLength(2)
  })
  it('adds amounts to matching open tasks (capitals ignored) and adds the rest as new bills', () => {
    const existing = bill({ id: 'm', title: 'LOG Music Streaming payment', dueDate: '2026-12-10', repeat: { unit: 'month', interval: 1 } })
    const done = { ...bill({ id: 'old', title: 'Log music streaming payment', dueDate: '2026-11-10' }), completed: true, completedAt: 'x' }
    const plan = planBillsImport([existing, done], parseBillsFile(file).bills)
    expect(plan.updates.map((u) => u.tasks.map((t) => t.id))).toEqual([['m']])
    expect(plan.additions.map((b) => b.title)).toEqual(['Cloud backup'])
    const result = applyBillsImport([existing, done], plan, createTask)
    expect(result).toHaveLength(3)
    expect(result[0]).toMatchObject({ id: 'm', amount: 11.49, autopay: true, repeat: existing.repeat })
    expect(result[1].amount).toBeNull() // the old paid copy isn't changed
    expect(result[2]).toMatchObject({ title: 'Cloud backup', category: 'finance', amount: 24.75, autopay: true, dueDate: '2027-04-24' })
    expect(result[2].repeat).toMatchObject({ unit: 'year', interval: 1 })
  })
})
