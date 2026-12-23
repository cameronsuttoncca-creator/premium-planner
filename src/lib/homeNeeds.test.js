// Automatic checks for Home's "Needs you" list. Run with: npm test

import { describe, expect, it } from 'vitest'
import { homeNeeds, normalizeLater, putOff, splitLater } from './homeNeeds'
import { createBill } from './bills'
import { createTask } from './tasks'
import { createDate } from './importantDates'

const today = '2026-12-23'
const bill = (name, dueDate, more) => ({ ...createBill({ name, dueDate, amount: 20, ...more }), id: name })
const task = (title, dueDate, more) => ({ ...createTask({ title, dueDate, ...more }), id: title })
const date = (title, day, category, more) => ({ ...createDate({ title, date: day, category, remindDays: 14, ...more }), id: title })
const labels = (data) => homeNeeds(data, today).map((n) => n.label)

describe('what needs you', () => {
  it('is empty when nothing does', () => {
    expect(homeNeeds({}, today)).toEqual([])
    expect(labels({ bills: [bill('Rent', '2026-12-27')], tasks: [task('A', today), task('B', null)] })).toEqual([])
  })
  it('lists late bills first, then ones you pay yourself that are nearly due; autopay only when it should have gone through', () => {
    const bills = [bill('Soon', '2026-12-24'), bill('Today', today), bill('Auto soon', '2026-12-24', { autopay: true }), bill('Auto late', '2026-12-20', { autopay: true }), bill('Late', '2026-12-22')]
    expect(labels({ bills })).toEqual(['Late is 1 day late', 'Today is due today', 'Soon is due tomorrow', 'Check that Auto late was paid'])
  })
  it('counts a repeating bill once, and leaves out a cancelled subscription', () => {
    const weekly = bill('Weekly', '2026-12-01', { repeat: { every: 1, unit: 'week' } })
    const ended = bill('Ended', '2026-12-20', { subscription: { endedOn: '2026-12-10' } })
    expect(labels({ bills: [weekly, ended] })).toEqual(['Weekly is 22 days late'])
  })
  it('makes one line of many', () => {
    const bills = ['A', 'B', 'C'].map((n) => bill(n, '2026-12-20'))
    const tasks = [task('One', '2026-12-13'), task('Two', '2026-12-22')]
    const got = homeNeeds({ bills, tasks }, today)
    expect(got.map((n) => [n.label, n.value, n.note, n.billId])).toEqual([
      ['3 bills are late', 60, undefined, undefined],
      ['2 tasks are overdue', undefined, 'oldest 10 days', undefined],
    ])
  })
  it('shows what is left on a part-paid bill', () => {
    const part = { ...bill('Part', '2026-12-22'), payments: [{ id: 'p', paidOn: '2026-12-22', dueDate: '2026-12-22', amount: 5, partial: true }] }
    expect(homeNeeds({ bills: [part] }, today)[0].value).toBe(15)
  })
  it('shows passed dates, ones to act on from their reminder, and other dates only when close', () => {
    const dates = [
      date('Old', '2026-12-20', 'Event'),
      date('Renew', '2027-01-04', 'Renewal'),
      date('Renew later', '2027-02-04', 'Renewal'),
      date('Birthday', '2027-01-04', 'Birthday', { yearly: true }),
      date('Party', '2026-12-25', 'Event'),
      date('On now', '2026-12-22', 'Travel', { endDate: '2026-12-26' }),
      { ...date('Done', '2026-12-20', 'Event'), done: true },
    ]
    expect(homeNeeds({ dates }, today).map((n) => [n.label, n.note])).toEqual([['Old', '3 days ago'], ['Party', 'in 2 days'], ['Renew', 'in 12 days']])
  })
  it('follows up on waiting tasks only from their day', () => {
    expect(labels({ tasks: [task('Refund', today, { status: 'waiting' }), task('Reply', '2026-12-30', { status: 'waiting' })] })).toEqual(['Follow up: Refund'])
  })
  it('includes sync, balances, the card and the year in review', () => {
    const got = labels({ sync: 'sign-in', balancesDue: { age: 40 }, cardDue: { label: 'Activate Card 5%', value: 'Jan–Mar' }, reviewReady: { year: 2026, line: '3 tasks' } })
    expect(got).toEqual(['Sync is paused: sign in to Google', 'Balances not checked in 40 days', 'Activate Card 5%', 'Your 2026 in review is ready'])
  })
})

describe('Later', () => {
  it('hides one until its day, and next month’s bill is a new item', () => {
    const [need] = homeNeeds({ bills: [bill('Rent', '2026-12-22')] }, today)
    const later = putOff({ old: '2026-12-01' }, need, today)
    expect(later).toEqual({ 'bill-Rent@2026-12-22': '2026-12-24' })
    expect(splitLater([need], later, today)).toEqual({ showing: [], hidden: [need] })
    expect(splitLater([need], later, '2026-12-24').showing).toEqual([need])
    expect(splitLater([{ ...need, id: 'bill-Rent@2027-01-22' }], later, today).showing.length).toBe(1)
  })
  it('keeps only real days', () => {
    expect(normalizeLater({ a: '2026-12-24', b: 'soon', c: 5 })).toEqual({ a: '2026-12-24' })
    expect([normalizeLater({}), normalizeLater(null), normalizeLater(['x'])]).toEqual([null, null, null])
  })
})
