// Step 243: what the Heirloom's Money pages say in words and drawings (the adding-machine tape, the envelopes, the
// pay slip, the jars, the certificate, the newspaper). Pure and tested; nothing here is saved.

import { billsBetween, billsThisMonth } from './bills'
import { addDays, daysBetween, fromDateKey } from './dates'
import { isOwed, registerTotals } from './financeOverview'
import { checkAmount, nextPayday } from './paychecks'

const cents = (n) => Math.round((n ?? 0) * 100)

/** 2418.4 is "2,418.40", as on a till roll (no sign, no $). */
export const plain = (n) => Math.abs(n ?? 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/** The adding-machine tape: every open account with money in it or owed on it, and the three totals. Null with no accounts. */
export function tapeOf(accounts) {
  const list = (accounts?.list ?? []).filter((a) => !a.closed)
  if (!list.length) return null
  const used = list.filter((a) => cents(a.balance) !== 0)
  const { own, owe, net } = registerTotals(list)
  return { own: used.filter((a) => !isOwed(a)), owe: used.filter(isOwed), totalOwn: own, totalOwe: owe, net }
}

/** The unfinished goal with the least left to save: { name, left }, or null. */
export function nearestGoal(items = []) {
  const open = items
    .filter((g) => g.target > 0 && g.current > 0 && g.current < g.target)
    .map((g) => ({ name: g.name, left: (cents(g.target) - cents(g.current)) / 100 }))
  return open.sort((a, b) => a.left - b.left)[0] ?? null
}

/**
 * The envelopes on the Bills page: the next bills to pay (late ones first, then the coming 30 days), each once.
 * One paid today keeps its place, stamped; with too few to pay, the last ones paid this month fill up the page.
 */
export function billEnvelopes(bills, today, count = 3) {
  const due = billsBetween(bills, today, addDays(today, 30), today)
    .filter((i) => !i.preview)
    .map((i) => ({ id: i.id, bill: i.bill, date: i.date, amount: i.amount, paid: false }))
  const paid = billsThisMonth(bills, today)
    .rows.filter((r) => r.status === 'paid')
    .map((r) => ({ id: r.id, bill: r.bill, date: r.date, amount: r.amount, paid: true }))
    .reverse()
  const justPaid = paid.filter((p) => p.date === today).slice(0, 1)
  const first = due.slice(0, count - justPaid.length)
  const rest = paid.filter((p) => !justPaid.includes(p)).slice(0, count - justPaid.length - first.length)
  return [...first, ...justPaid, ...rest]
}

/** "2 days late", "Due today", "Due Monday", "Due Friday, January 1". */
export function dueWords(date, today) {
  const days = daysBetween(today, date)
  if (days < 0) return `${-days} ${days === -1 ? 'day' : 'days'} late`
  if (days === 0) return 'Due today'
  if (days === 1) return 'Due tomorrow'
  const at = fromDateKey(date)
  return `Due ${at.toLocaleDateString('en-US', days < 7 ? { weekday: 'long' } : { weekday: 'long', month: 'long', day: 'numeric' })}`
}

/** The next paycheck as a pay slip: { name, date, days, amount, lines, left }, or null when none is planned. */
export function nextPaySlip(paychecks, today) {
  const next = nextPayday(paychecks, today)
  const check = next && paychecks.months[next.month].checks.find((c) => c.date === next.date && c.name === next.name)
  if (!check) return null
  const amount = checkAmount(check)
  const left = (cents(amount) - check.lines.reduce((sum, l) => sum + cents(l.amount), 0)) / 100
  return { name: check.name, date: check.date, days: next.days, amount, lines: check.lines, left }
}

/** How net worth has moved since the first month-end of this year: { change, since: 'January' }, or null. */
export function sinceStart(history = [], net, today) {
  const year = today.slice(0, 4)
  const first = history.find((h) => String(h.month).endsWith(year) && h.netWorth != null)
  if (!first || net == null) return null
  const change = (cents(net) - cents(first.netWorth)) / 100
  const month = new Date(`${first.month.replace(' ', ' 1, ')} 12:00`)
  return change === 0 || Number.isNaN(month.getTime()) ? null : { change, since: month.toLocaleDateString('en-US', { month: 'long' }) }
}

/** When each debt is gone, as a part of the whole time until debt-free: [{ name, label, percent }]. */
export function payoffTimeline(plan) {
  const gone = plan?.paidOff ?? []
  const last = Math.max(1, ...gone.map((p) => p.month))
  return gone.map((p) => ({ name: p.name, label: p.label, percent: Math.max(4, Math.round((p.month / last) * 100)) }))
}

const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten']
const count = (n, one) => `${WORDS[n] ?? n} ${one}${n === 1 ? '' : 's'}`

/** "in two accounts and four holdings", for the certificate. */
export const holdingWords = (accounts, holdings) => `in ${count(accounts, 'account')}${holdings ? ` and ${count(holdings, 'holding')}` : ''}`

/**
 * What was kept each month, for the hatched bars: { bars, zero, best, worst }. Heights are parts of the whole
 * drawing (0 to 100), measured from the line at zero; months with no figures stay empty.
 */
export function keptBars(months) {
  const known = months.filter((m) => m.kept != null)
  if (!known.length) return null
  const hi = Math.max(0, ...known.map((m) => m.kept))
  const lo = Math.min(0, ...known.map((m) => m.kept))
  const part = (n) => (Math.abs(n) / (hi - lo || 1)) * 100
  const order = [...known].sort((a, b) => b.kept - a.kept)
  return {
    bars: months.map((m) => ({ month: m.month, kept: m.kept, height: m.kept == null ? 0 : part(m.kept) })),
    zero: part(lo),
    best: known.length > 1 && order[0].kept > 0 ? order[0].month : null,
    worst: known.length > 2 ? order.at(-1).month : null,
  }
}

/** Is this the month most was kept, of at least three this year? For the newspaper's headline. */
export function isBestMonth(months, key) {
  const known = months.filter((m) => m.kept != null)
  const mine = known.find((m) => m.month === fromDateKey(`${key}-01`).toLocaleDateString('en-US', { month: 'short' }))
  return Boolean(mine) && known.length >= 3 && mine.kept > 0 && known.every((m) => m === mine || m.kept < mine.kept)
}
