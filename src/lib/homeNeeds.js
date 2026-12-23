// "Needs you" on Home (Step 193): one short list of what's waiting for you across the whole planner,
// most urgent first. Only things you can do something about, and the same kind of thing is one line
// ("30 tasks are overdue"), so the list stays short.
//
// "Later" hides an item for a while (settings.needsLater: { id: the day it comes back }). A bill's or a
// date's id includes its due day, so next month's is a new item.

import { addDays, daysBetween, isValidDateKey } from './dates'
import { billsBetween, totalOf } from './bills'
import { dateStatus, lastDay } from './importantDates'
import { getTodayGroups } from './tasks'
import { needsYou } from './wealthOverview'

const SOON_DAYS = 3 // bills you pay yourself, and any date, this close
const MOST = 2 // more of one kind than this becomes one line
// Dates with something to do beforehand show from the day their reminder starts.
const TO_DO = new Set(['Renewal', 'Subscription', 'Deadline', 'Tax', 'Appointment', 'Military'])

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
const whenDue = (days) => (days === 0 ? 'today' : days === 1 ? 'tomorrow' : `in ${days} days`)

/** A bill you pay yourself that is due within the next few days (and so is on the Needs you list). */
const billIsSoon = (b, today) => !b.preview && b.date >= today && !b.bill.autopay

/** An open date close enough to be on the Needs you list. */
const dateIsComing = (d, today) => {
  const days = daysBetween(today, d.date)
  return days >= 0 && days <= (TO_DO.has(d.category) ? d.remindDays : Math.min(d.remindDays, SOON_DAYS))
}

/**
 * Which coming bills and dates the Needs you list already speaks for (one by one or as a group), so
 * Home's "Coming up" doesn't list them a second time: { bills: Set of "billId@date", dates: Set of ids }.
 */
export function needsCover({ bills = [], dates = [] }, today) {
  const soon = billsBetween(bills, today, addDays(today, SOON_DAYS), today).filter((b) => billIsSoon(b, today))
  const coming = dates.filter((d) => !d.done && d.date && dateIsComing(d, today))
  return { bills: new Set(soon.map((b) => `${b.id}@${b.date}`)), dates: new Set(coming.map((d) => d.id)) }
}

/** The items themselves when there are few, or one line for all of them. */
const few = (items, group) => (items.length > MOST ? [{ ...items[0], ...group(items.length) }] : items)

/**
 * [{ id, tone: 'bad' | 'warn' | 'info', label, value (dollars), note (text), action, view, billId?, taskId?, later: days "Later" hides it }]
 * `sync`: 'sign-in' or 'choice' while sync is waiting for you.
 */
export function homeNeeds({ tasks = [], bills = [], dates = [], budget = null, paychecks = null, balancesDue = null, cardDue = null, reviewReady = null, sync = null }, today) {
  const money = needsYou({ budget, bills: [], paychecks, today, balancesDue })
  const due = billsBetween(bills, today, addDays(today, SOON_DAYS), today).filter((b) => !b.preview)
  const billRow = (b) => ({ billId: b.id, value: b.amount, view: 'bills', later: 1 })
  const billGroup = (id, list, words) => (n) => ({ id, label: `${n} bills ${words}`, value: totalOf(list) || null, billId: undefined, action: 'See bills' })

  const late = due.filter((b) => b.date < today && !b.bill.autopay)
  const lateRows = few(
    late.map((b) => ({ ...billRow(b), id: `bill-${b.id}@${b.date}`, tone: 'bad', label: `${b.bill.name} is ${plural(daysBetween(b.date, today), 'day')} late`, action: 'Pay' })),
    billGroup('bills-late', late, 'are late'),
  )
  // Autopay should have paid these: worth a look, not an alarm.
  const unsure = due.filter((b) => b.date < today && b.bill.autopay)
  const unsureRows = few(
    unsure.map((b) => ({ ...billRow(b), id: `bill-${b.id}@${b.date}`, tone: 'warn', label: `Check that ${b.bill.name} was paid`, note: 'autopay', action: 'Mark paid' })),
    billGroup('bills-autopay', unsure, 'on autopay to check'),
  )
  const soon = due.filter((b) => billIsSoon(b, today))
  const soonRows = few(
    soon.map((b) => ({ ...billRow(b), id: `bill-${b.id}@${b.date}`, tone: 'warn', label: `${b.bill.name} is due ${whenDue(daysBetween(today, b.date))}`, action: 'Pay' })),
    billGroup('bills-soon', soon, `are due in the next ${SOON_DAYS} days`),
  )

  const { overdue, waiting } = getTodayGroups(tasks, today)
  const taskRows = (list, id, tone, one, many) =>
    list.length === 0
      ? []
      : list.length === 1
        ? [{ id: `${id}-${list[0].id}@${list[0].dueDate}`, tone, label: one(list[0]), taskId: list[0].id, action: 'Open', view: 'today', later: 1 }]
        : [{ id, tone, label: many(list.length), note: `oldest ${plural(daysBetween(list[0].dueDate, today), 'day')}`, action: 'See tasks', view: 'today', later: 1 }]
  const overdueRows = taskRows(overdue, 'tasks', 'bad', (t) => `${t.title} is ${plural(daysBetween(t.dueDate, today), 'day')} overdue`, (n) => `${n} tasks are overdue`)
  // Waiting on someone, and the day you set has come.
  const waitingRows = taskRows(waiting, 'waiting', 'info', (t) => `Follow up: ${t.title}`, (n) => `${n} things to follow up on`)
  for (const r of waitingRows) if (r.note === 'oldest 0 days') delete r.note

  const open = dates.filter((d) => !d.done && d.date).sort((a, b) => (a.date < b.date ? -1 : 1))
  const dateRow = (d, tone, action) => ({ id: `date-${d.id}@${d.date}`, tone, label: d.title, note: dateStatus(d, today).label.toLowerCase(), action, view: 'dates', later: 1 })
  const dateGroup = (id, words) => (n) => ({ id, label: `${n} dates ${words}`, note: undefined, action: 'See dates' })
  const passedRows = few(open.filter((d) => lastDay(d) < today).map((d) => dateRow(d, 'warn', 'Mark done')), dateGroup('dates-passed', 'have passed and aren’t marked done'))
  const comingRows = few(
    open
      .filter((d) => dateIsComing(d, today))
      .map((d) => ({ ...dateRow(d, daysBetween(today, d.date) <= SOON_DAYS ? 'warn' : 'info', 'See date'), later: daysBetween(today, d.date) > 7 ? 7 : 1 })),
    dateGroup('dates-soon', 'are coming up'),
  )

  const week = (r) => ({ ...r, later: 7 })
  const over = money.filter((r) => r.id.startsWith('cat-'))
  const month = today.slice(0, 7) // a new month is a new item
  const overRows = few(
    over.map((r) => week({ ...r, id: `${r.id}@${month}`, value: null, note: undefined, action: 'See budget' })),
    (n) => ({ id: `cats@${month}`, label: `${n} budget categories are over plan` }),
  )
  const rest = (test) => money.filter((r) => test.test(r.id)).map(week)

  return [
    ...lateRows,
    ...(sync ? [{ id: 'sync', tone: 'bad', label: sync === 'choice' ? 'Sync is paused: choose which copy to keep' : 'Sync is paused: sign in to Google', action: 'Fix', view: 'settings:devices', later: 1 }] : []),
    ...overdueRows,
    ...soonRows,
    ...unsureRows,
    ...passedRows,
    ...comingRows,
    ...rest(/^pay-/),
    ...rest(/^balances$/),
    ...rest(/^uncategorized$/),
    ...overRows,
    ...waitingRows,
    ...(cardDue ? [{ id: 'card', tone: 'info', label: cardDue.label, note: cardDue.value, action: 'Card Guide', view: 'whichcard', later: 7 }] : []),
    ...(reviewReady ? [{ id: `review-${reviewReady.year}`, tone: 'info', label: `Your ${reviewReady.year} in review is ready`, note: reviewReady.line, action: 'See it', view: 'review', later: 7 }] : []),
  ]
}

/** { showing, hidden } after leaving out what you put off until later. */
export function splitLater(needs, later, today) {
  const off = (n) => (later?.[n.id] ?? '') > today
  return { showing: needs.filter((n) => !off(n)), hidden: needs.filter(off) }
}

/** Put one off. Ones that have come back are cleared away at the same time. */
export function putOff(later, need, today) {
  return { ...tidyLater(later, today), [need.id]: addDays(today, need.later) }
}

const tidyLater = (later, today) => Object.fromEntries(Object.entries(later ?? {}).filter(([, day]) => day > today))

/** Check and clean the saved list; null when there's nothing in it. */
export function normalizeLater(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const ok = Object.entries(raw).filter(([id, day]) => id.length <= 200 && isValidDateKey(day)).slice(-300)
  return ok.length ? Object.fromEntries(ok) : null
}
