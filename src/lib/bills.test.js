// Automatic checks for bills. Run with: npm test

import { describe, expect, it } from 'vitest'
import {
  amountDue,
  lastPayAccount,
  dueIn,
  nextMonths,
  applyBillMove,
  applyBillsImport,
  billsBetween,
  billsThisMonth,
  billsComingUp,
  createBill,
  monthSummary,
  monthlyEstimate,
  normalizeBill,
  paidHistory,
  parseBillsFile,
  payBill,
  planBillMove,
  planBillsImport,
  recurringBills,
  tidyBillName,
  undoLastPayment,
  updateBill,
  isCancelled,
  normalizeSubscription,
  priceChanges,
  priceHistory,
  subscriptionSummary,
  yearlyEstimate,
} from './bills'
import { formatMoney, normalizeAmount, parseAmount } from './money'
import { createTask, normalizeTask } from './tasks'

const TODAY = '2026-12-03'
const NOW = new Date(2026, 11, 3, 9)
const MONTHLY = { unit: 'month', interval: 1 }
const bill = (o) => ({ ...createBill({ name: o.name ?? 'Bill', ...o }, NOW), ...o })
const task = (o) => ({ ...createTask({ category: 'finance', ...o }), ...o })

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
  it('a new bill is cleaned up; a repeating bill keeps its day of the month', () => {
    const b = createBill({ name: '  Phone  ', amount: '12.999', dueDate: '2026-12-31', repeat: MONTHLY, autopay: true }, NOW)
    expect(b).toMatchObject({ name: 'Phone', amount: 13, dueDate: '2026-12-31', autopay: true, done: false, payments: [] })
    expect(b.repeat).toMatchObject({ unit: 'month', interval: 1, anchorDay: 31 })
    expect(normalizeBill({ id: 'x', name: '' })).toBeNull()
    expect(normalizeBill({ id: 'x', name: 'Old', repeat: MONTHLY })).toMatchObject({ repeat: null, payments: [], notes: '' })
  })
  it('editing only the amount keeps the schedule', () => {
    const b = bill({ dueDate: '2026-12-31', repeat: { ...MONTHLY, anchorDay: 31 } })
    const after = updateBill(b, { amount: 20 }, NOW)
    expect(after).toMatchObject({ amount: 20, dueDate: '2026-12-31', repeat: { anchorDay: 31 } })
  })
  it('Paid: a repeating bill moves to its next date; Undo puts it back', () => {
    const b = bill({ name: 'Phone', dueDate: '2026-12-10', amount: 40, repeat: MONTHLY })
    const paid = payBill(b, TODAY, NOW)
    expect(paid).toMatchObject({ dueDate: '2027-01-10', done: false })
    expect(paid.payments).toEqual([expect.objectContaining({ paidOn: TODAY, dueDate: '2026-12-10', amount: 40 })])
    const twice = payBill(paid, TODAY, NOW)
    expect(twice.dueDate).toBe('2027-02-10')
    const undone = undoLastPayment(twice, NOW)
    expect(undone).toMatchObject({ dueDate: '2027-01-10', done: false })
    expect(undone.payments).toHaveLength(1)
    expect(undoLastPayment(bill({}), NOW).payments).toEqual([])
  })
  it('Paid: a one-time bill is done (and leaves the lists); Undo brings it back', () => {
    const b = bill({ name: 'Repair', dueDate: '2026-12-05', amount: 90 })
    const paid = payBill(b, TODAY, NOW)
    expect(paid).toMatchObject({ done: true, dueDate: '2026-12-05' })
    expect(payBill(paid, TODAY, NOW)).toBe(paid) // can't pay twice
    expect(billsBetween([paid], TODAY, '2026-12-31', TODAY)).toEqual([])
    expect(undoLastPayment(paid, NOW)).toMatchObject({ done: false, payments: [] })
  })
  it('monthly estimate: weekly $20 ≈ $86.67; yearly $24.75 ≈ $2.06', () => {
    expect(monthlyEstimate(bill({ amount: 20, dueDate: TODAY, repeat: { unit: 'week', interval: 1 } }))).toBe(86.67)
    expect(monthlyEstimate(bill({ amount: 24.75, dueDate: TODAY, repeat: { unit: 'year', interval: 1 } }))).toBe(2.06)
    expect(monthlyEstimate(bill({ amount: 15, dueDate: TODAY, repeat: { unit: 'month', interval: 6 } }))).toBe(2.5)
    expect(monthlyEstimate(bill({ dueDate: TODAY, repeat: MONTHLY }))).toBeNull()
  })
  it('coming up: overdue + due soon + repeat previews, by date', () => {
    const bills = [
      bill({ id: 'late', name: 'Late', dueDate: '2026-11-28', amount: 10 }),
      bill({ id: 'wk', name: 'Weekly', dueDate: '2026-12-05', amount: 20, repeat: { unit: 'week', interval: 1 } }),
      bill({ id: 'far', name: 'Far', dueDate: '2027-02-01', amount: 99 }),
      bill({ id: 'done', name: 'Done', dueDate: '2026-12-05', done: true }),
    ]
    const items = billsBetween(bills, TODAY, '2027-01-02', TODAY)
    expect(items.map((i) => [i.date, i.bill.id, i.preview])).toEqual([
      ['2026-11-28', 'late', false],
      ['2026-12-05', 'wk', false],
      ['2026-12-12', 'wk', true],
      ['2026-12-19', 'wk', true],
      ['2026-12-26', 'wk', true],
      ['2027-01-02', 'wk', true],
    ])
    expect(billsComingUp(bills, TODAY).map((i) => i.date)).toEqual(['2026-11-28', '2026-12-05', '2026-12-12'])
  })
  it('this month: paid + still to pay = total; counts bills with no amount', () => {
    const bills = [
      bill({ id: 'p', dueDate: '2027-01-02', amount: 130, repeat: MONTHLY, payments: [
        { id: 'p1', paidOn: '2026-11-02', dueDate: '2026-11-02', amount: 130 },
        { id: 'p2', paidOn: '2026-12-02', dueDate: '2026-12-02', amount: 130 },
      ] }),
      bill({ id: 'a', dueDate: '2026-12-10', amount: 11.49 }),
      bill({ id: 'b', dueDate: '2026-12-23', amount: 400 }),
      bill({ id: 'c', dueDate: '2026-12-29' }),
      bill({ id: 'd', dueDate: '2027-01-05', amount: 50 }),
    ]
    expect(monthSummary(bills, TODAY)).toMatchObject({ paid: 130, toPay: 411.49, total: 541.49, unknown: 1 })
    const hist = paidHistory(bills, TODAY)
    expect(hist.map((g) => [g.month, g.items.length, g.total])).toEqual([
      ['2026-12-01', 1, 130],
      ['2026-11-01', 1, 130],
      ['2026-10-01', 0, 0],
    ])
    // Only the latest payment of a bill can be undone.
    expect(hist[0].items[0].canUndo).toBe(true)
    expect(hist[1].items[0].canUndo).toBe(false)
  })
  it('recurring list: open repeating bills, biggest monthly cost first, with a monthly total', () => {
    const bills = [
      bill({ name: 'Music', dueDate: '2026-12-10', amount: 11.49, repeat: MONTHLY }),
      bill({ name: 'Car', dueDate: '2026-12-23', amount: 400, repeat: MONTHLY }),
      bill({ name: 'One-off', dueDate: '2026-12-23', amount: 500 }),
    ]
    const { rows, monthlyTotal } = recurringBills(bills)
    expect(rows.map((r) => r.bill.name)).toEqual(['Car', 'Music'])
    expect(rows[0].schedule).toBe('Monthly')
    expect(monthlyTotal).toBe(411.49)
  })
})

describe('moving bills out of tasks', () => {
  it('tidies names', () => {
    expect(tidyBillName('Log music streaming payment')).toBe('Music streaming')
    expect(tidyBillName('Log car payment (Example Auto)')).toBe('Car (Example Auto)')
    expect(tidyBillName('log gym payments')).toBe('Gym')
    expect(tidyBillName('Pay off store card')).toBe('Pay off store card')
    expect(tidyBillName('Log payment')).toBe('Payment')
  })
  const tasks = () => [
    task({ id: 'm', title: 'Log music streaming payment', dueDate: '2026-12-10', amount: 11.49, autopay: true, repeat: MONTHLY }),
    task({ id: 'old', title: 'Log music streaming payment', dueDate: '2026-11-10', amount: 11.49, completed: true, completedAt: new Date(2026, 10, 9, 8).toISOString() }),
    task({ id: 'todo', title: 'Upload bank statement', dueDate: '2026-12-15' }),
    task({ id: 'gym', title: 'Go to the gym', category: 'health', dueDate: TODAY }),
  ]
  it('lists open Finance tasks; the ones with an amount are ticked', () => {
    const plan = planBillMove(tasks())
    expect(plan.map((c) => [c.task.id, c.name, c.selected, c.paidCount])).toEqual([
      ['m', 'Music streaming', true, 1],
      ['todo', 'Upload bank statement', false, 0],
    ])
  })
  it('moves only the chosen tasks; paid copies become payment history', () => {
    const { tasks: left, bills } = applyBillMove(tasks(), [], ['m'], NOW)
    expect(left.map((t) => t.id)).toEqual(['todo', 'gym'])
    expect(bills).toHaveLength(1)
    expect(bills[0]).toMatchObject({ name: 'Music streaming', amount: 11.49, autopay: true, dueDate: '2026-12-10', repeat: MONTHLY })
    expect(bills[0].payments).toEqual([expect.objectContaining({ paidOn: '2026-11-09', dueDate: '2026-11-10', amount: 11.49 })])
    expect(applyBillMove(tasks(), [], [], NOW).tasks).toHaveLength(4)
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
    expect(parseBillsFile(file).bills.map((b) => b.name)).toEqual(['Music streaming', 'Cloud backup'])
  })
  it('fills in matching unpaid bills (capitals ignored) and adds the rest as new bills', () => {
    const existing = bill({ id: 'm', name: 'MUSIC Streaming', dueDate: '2026-12-10', repeat: MONTHLY })
    const done = bill({ id: 'old', name: 'Music streaming', dueDate: '2026-11-10', done: true })
    const plan = planBillsImport([existing, done], parseBillsFile(file).bills)
    expect(plan.updates.map((u) => u.bill.id)).toEqual(['m'])
    expect(plan.additions.map((b) => b.name)).toEqual(['Cloud backup'])
    const result = applyBillsImport([existing, done], plan, NOW)
    expect(result).toHaveLength(3)
    expect(result[0]).toMatchObject({ id: 'm', amount: 11.49, autopay: true, repeat: existing.repeat })
    expect(result[1].amount).toBeNull() // the paid one isn't changed
    expect(result[2]).toMatchObject({ name: 'Cloud backup', amount: 24.75, autopay: true, dueDate: '2027-04-24', notes: 'Yearly' })
    expect(result[2].repeat).toMatchObject({ unit: 'year', interval: 1 })
  })
})

describe('bills on the computer Bills page', () => {
  it('adds up the next 6 months, this month counting what is paid and still due', () => {
    const rent = payBill(createBill({ name: 'Test rent', amount: 900, dueDate: '2026-12-01', repeat: { unit: 'month', interval: 1 } }), '2026-12-01')
    const phone = createBill({ name: 'Test phone', amount: 40, dueDate: '2026-12-08', repeat: { unit: 'month', interval: 1 } })
    const yearly = createBill({ name: 'Test yearly', amount: 120, dueDate: '2027-02-15', repeat: { unit: 'year', interval: 1 } })
    const once = createBill({ name: 'Test one-off', dueDate: '2027-01-10' }) // no amount
    const list = nextMonths([rent, phone, yearly, once], '2026-12-05')
    expect(list.map((m) => [m.month, m.total, m.unknown])).toEqual([
      ['2026-12-01', 940, 0],
      ['2027-01-01', 940, 1],
      ['2027-02-01', 1060, 0],
      ['2027-03-01', 940, 0],
      ['2027-04-01', 940, 0],
      ['2027-05-01', 940, 0],
    ])
  })

  it('says how soon a bill is due', () => {
    expect(dueIn('2026-12-03', '2026-12-05')).toEqual({ label: 'Overdue 2 days', tone: 'overdue' })
    expect(dueIn('2026-12-04', '2026-12-05')).toEqual({ label: 'Overdue 1 day', tone: 'overdue' })
    expect(dueIn('2026-12-05', '2026-12-05')).toEqual({ label: 'Today', tone: 'soon' })
    expect(dueIn('2026-12-06', '2026-12-05')).toEqual({ label: 'Tomorrow', tone: 'soon' })
    expect(dueIn('2026-12-12', '2026-12-05')).toEqual({ label: 'In 7 days', tone: 'week' })
    expect(dueIn('2026-12-20', '2026-12-05')).toEqual({ label: 'In 15 days', tone: 'later' })
  })
})

describe('subscriptions (Step 40)', () => {
  const sub = (fields = {}) => ({ category: 'Streaming', account: 'Test Card', started: 'Jan 2026', ...fields })
  const stream = () => createBill({ name: 'Movie stream', amount: 10, dueDate: '2026-12-10', repeat: MONTHLY, subscription: sub() }, NOW)

  it('cleans subscription details, and older bills are not subscriptions', () => {
    expect(normalizeSubscription(null)).toBe(null)
    const s = normalizeSubscription({ category: ' Music ', endedOn: 'nope', prices: [{ date: '2026-02-01', amount: '5' }, { date: 'bad', amount: 1 }, { date: '2026-01-01', amount: 4 }] })
    expect(s.category).toBe('Music')
    expect(s.endedOn).toBe(null)
    expect(s.prices.map((p) => p.amount)).toEqual([4, 5])
    expect(normalizeBill({ id: 'a', name: 'Old bill' }).subscription).toBe(null)
    expect(normalizeBill({ ...stream(), id: 'b' }).subscription.account).toBe('Test Card')
  })

  it('a new amount is noted in the price history, with the old price and % change', () => {
    const changed = updateBill(stream(), { amount: 12 }, NOW)
    expect(changed.subscription.prices).toHaveLength(1)
    const [entry] = priceHistory(changed, TODAY)
    expect(entry).toMatchObject({ date: TODAY, amount: 12, change: 2, percent: 20 })
    // The same amount, or a plain bill, records nothing.
    expect(updateBill(stream(), { amount: 10 }, NOW).subscription.prices).toHaveLength(0)
    expect(updateBill(createBill({ name: 'Rent', amount: 900 }), { amount: 950 }, NOW).subscription).toBe(null)
    // Saving the form keeps the price list (the form doesn't send it).
    const edited = updateBill(changed, { subscription: sub({ account: 'Other Card' }) }, NOW)
    expect(edited.subscription.prices).toHaveLength(1)
    expect(edited.subscription.account).toBe('Other Card')
    // Turning it off makes it a plain bill.
    expect(updateBill(changed, { subscription: null }, NOW).subscription).toBe(null)
  })

  it('every payment joins the price history; Undo takes it back out', () => {
    let b = payBill(stream(), '2026-12-10', NOW)
    b = updateBill(b, { amount: 11 }, new Date(2026, 11, 20))
    b = payBill(b, '2027-01-10', NOW)
    const h = priceHistory(b, '2027-01-15')
    expect(h.map((p) => [p.date, p.amount, p.change])).toEqual([
      ['2026-12-10', 10, null],
      ['2026-12-20', 11, 1],
      ['2027-01-10', 11, 0],
    ])
    expect(priceChanges(b, '2027-01-15')).toHaveLength(1)
    expect(priceHistory(undoLastPayment(b), '2027-01-15')).toHaveLength(2)
  })

  it('paying, then changing the price the same day, reads as a rise', () => {
    const b = updateBill(payBill(stream(), TODAY, NOW), { amount: 12 }, NOW)
    expect(priceHistory(b, TODAY).map((p) => [p.amount, p.change])).toEqual([
      [10, null],
      [12, 2],
    ])
  })

  it('a price coming up later is marked planned', () => {
    const b = updateBill(stream(), { subscription: sub({ prices: [{ date: '2026-11-10', amount: 10 }, { date: '2027-01-10', amount: 15 }] }) }, NOW)
    const h = priceHistory(b, TODAY)
    expect(h.at(-1)).toMatchObject({ planned: true, change: 5, percent: 50 })
  })

  it('a cancelled subscription has nothing due from the day it ended, and moves to past', () => {
    const b = updateBill(stream(), { subscription: sub({ endedOn: '2027-01-05' }) }, NOW)
    const due = billsBetween([b], TODAY, '2027-03-31', TODAY)
    expect(due.map((d) => d.date)).toEqual(['2026-12-10'])
    expect(isCancelled(b, TODAY)).toBe(false)
    expect(isCancelled(b, '2027-01-05')).toBe(true)
    const later = subscriptionSummary([b], '2027-02-01')
    expect(later.active).toHaveLength(0)
    expect(later.past[0].bill.name).toBe('Movie stream')
  })

  it('sums the monthly and yearly cost of active subscriptions; they leave Recurring bills', () => {
    const half = createBill({ name: 'Tool', amount: 18, dueDate: '2027-01-02', repeat: { unit: 'month', interval: 6 }, subscription: sub() }, NOW)
    const rent = createBill({ name: 'Rent', amount: 900, dueDate: '2026-12-14', repeat: MONTHLY }, NOW)
    expect(yearlyEstimate(half)).toBe(36)
    const s = subscriptionSummary([stream(), half, rent], TODAY)
    expect(s.active.map((r) => r.bill.name)).toEqual(['Movie stream', 'Tool'])
    expect(s.monthlyTotal).toBe(13)
    expect(s.yearlyTotal).toBe(156)
    expect(recurringBills([stream(), half, rent]).rows.map((r) => r.bill.name)).toEqual(['Rent'])
  })

  it('lists the latest price changes, newest first', () => {
    const a = updateBill(stream(), { amount: 12 }, new Date(2026, 10, 1))
    const b = updateBill(createBill({ name: 'Cloud', amount: 2, dueDate: '2026-12-20', repeat: MONTHLY, subscription: sub() }), { amount: 3 }, new Date(2026, 11, 1))
    expect(subscriptionSummary([a, b], TODAY).recentChanges.map((c) => c.bill.name)).toEqual(['Cloud', 'Movie stream'])
  })

  it('an import adds subscription details and past prices without doubling them', () => {
    const file = JSON.stringify({
      app: 'premium-planner',
      kind: 'bills',
      bills: [
        { title: 'Movie stream', amount: 12, subscription: { category: 'Movies', account: 'Card A', started: 'Jan 2026', prices: [{ date: '2026-01-10', amount: 9 }, { date: '2026-12-10', amount: 12 }] } },
        { title: 'Old radio', amount: 5, subscription: { category: 'Music', endedOn: '2026-06-01', prices: [{ date: '2026-05-01', amount: 5 }] } },
      ],
    })
    const existing = payBill(stream(), '2026-12-10', NOW) // paid $10 on Dec 10
    const entries = parseBillsFile(file).bills
    const plan = planBillsImport([existing], entries)
    expect(plan.updates).toHaveLength(1)
    let result = applyBillsImport([existing], plan, NOW)
    // Importing the same file again adds nothing new.
    result = applyBillsImport(result, planBillsImport(result, entries), NOW)
    const movie = result.find((b) => b.name === 'Movie stream')
    expect(movie.amount).toBe(12)
    expect(movie.subscription.category).toBe('Movies')
    expect(movie.subscription.prices).toHaveLength(2) // no "Price changed" entry from the import itself
    const radio = result.filter((b) => b.name === 'Old radio')
    expect(radio).toHaveLength(1) // a cancelled one matches too, so it isn't added twice
    expect(isCancelled(radio[0], TODAY)).toBe(true)
  })

  it('an import without an amount or autopay leaves the bill alone', () => {
    const own = updateBill(stream(), { autopay: true }, NOW)
    const entries = parseBillsFile(JSON.stringify({ app: 'premium-planner', kind: 'bills', bills: [{ title: 'Movie stream', subscription: { category: 'Films' } }] })).bills
    const [after] = applyBillsImport([own], planBillsImport([own], entries), NOW)
    expect(after.amount).toBe(10)
    expect(after.autopay).toBe(true)
    expect(after.subscription.category).toBe('Films')
  })
})

describe('bills this month (Dashboard table, Step 50; made-up bills)', () => {
  const today = '2026-12-07'
  it('lists what is still due with a status, then what was paid, and the totals', () => {
    const bills = [
      bill({ id: 'late', name: 'Late fee', amount: 10, dueDate: '2026-12-02' }),
      bill({ id: 'auto', name: 'Phone', amount: 40, dueDate: '2026-12-09', autopay: true }),
      bill({ id: 'soon', name: 'Music', amount: 12.5, dueDate: '2026-12-11' }),
      bill({ id: 'later', name: 'Rent', amount: 900, dueDate: '2026-12-20' }),
      bill({ id: 'nextmonth', name: 'Gym', amount: 30, dueDate: '2027-01-03' }),
      bill({ id: 'paid', name: 'Storage', amount: 130, dueDate: '2027-01-02', payments: [{ id: 'p1', paidOn: '2026-12-02', dueDate: '2026-12-02', amount: 130 }] }),
      bill({ id: 'noamount', name: 'Water', amount: null, dueDate: '2026-12-28' }),
    ]
    const t = billsThisMonth(bills, today)
    expect(t.rows.map((r) => [r.bill.name, r.status])).toEqual([
      ['Late fee', 'overdue'],
      ['Phone', 'due-soon'], // on autopay, but still due soon
      ['Music', 'due-soon'],
      ['Rent', 'scheduled'],
      ['Water', 'scheduled'],
      ['Storage', 'paid'],
    ])
    expect(t.stillToPay).toBe(962.5)
    expect(t.paid).toBe(130)
    expect(t.unknown).toBe(1)
  })

  it('a repeating bill paid this month shows as paid, with its later dates this month still to pay', () => {
    const weekly = bill({ name: 'Cleaner', amount: 20, dueDate: '2026-12-14', repeat: { unit: 'week', interval: 1 }, payments: [{ id: 'p', paidOn: '2026-12-07', dueDate: '2026-12-07', amount: 20 }] })
    const t = billsThisMonth([weekly], today)
    expect(t.rows.map((r) => [r.date, r.status])).toEqual([
      ['2026-12-14', 'due-soon'], // 7 days away
      ['2026-12-21', 'scheduled'],
      ['2026-12-28', 'scheduled'],
      ['2026-12-07', 'paid'],
    ])
    expect(billsThisMonth([], today)).toEqual({ rows: [], stillToPay: 0, paid: 0, unknown: 0 })
  })
})

describe('Batch 1 (item 15): paying with an amount, date and account', () => {
  const base = () => createBill({ name: 'Test water', amount: 60, dueDate: '2026-12-10', repeat: { unit: 'month', interval: 1 } })
  it('a part payment keeps the bill due with the rest left, then the rest pays it', () => {
    const part = payBill(base(), '2026-12-05', new Date(), { amount: 20, date: '2026-12-04', account: 'Test Checking' })
    expect(part.dueDate).toBe('2026-12-10')
    expect(part.done).toBe(false)
    expect(part.payments.at(-1)).toMatchObject({ amount: 20, paidOn: '2026-12-04', partial: true, account: 'Test Checking' })
    expect(amountDue(part)).toBe(40)
    expect(lastPayAccount(part)).toBe('Test Checking')
    const full = payBill(part, '2026-12-06')
    expect(full.payments.at(-1)).toMatchObject({ amount: 40, paidOn: '2026-12-06' })
    expect(full.payments.at(-1).partial).toBeUndefined()
    expect(full.dueDate).toBe('2027-01-10')
    expect(amountDue(full)).toBe(60)
  })
  it('undoing a part payment puts the full amount back', () => {
    const part = payBill(base(), '2026-12-05', new Date(), { amount: 20 })
    const undone = undoLastPayment(part)
    expect(undone.dueDate).toBe('2026-12-10')
    expect(amountDue(undone)).toBe(60)
  })
  it('paying without details works as before', () => {
    const paid = payBill(base(), '2026-12-05')
    expect(paid.payments.at(-1)).toMatchObject({ amount: 60, paidOn: '2026-12-05' })
    expect(paid.dueDate).toBe('2027-01-10')
  })
})
