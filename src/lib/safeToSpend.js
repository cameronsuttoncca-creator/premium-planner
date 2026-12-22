// Safe to spend (Step 182): how much of your cash isn't spoken for before the next payday, and what
// the next five weeks look like. Nothing here changes a saved balance (D129: balances come from the
// check-in); it starts from the last check-in and brings it up to date with what's been recorded since.
//
//   cash now − cards − bills before payday − held back for later − cushion = safe to spend
//
// "Held back for later" is there because a big bill can come soon after payday: the figure is the
// lowest your cash gets on any day of the next five weeks, not just the day before payday. After
// payday it also takes off your usual everyday spending.

import { addDays, daysBetween } from './dates'
import { amountDue, billsBetween, lastPayAccount } from './bills'
import { budgetMonth, addMonths } from './budget'
import { budgetHeadline } from './budgetDesk'
import { checkAmount, latestCheck, plannedPaydays } from './paychecks'
import { sharesWord } from './bankImport'
import { billTxId } from './transactions'

export const DAYS_AHEAD = 35
/** Balances older than this make the figure a rough one. */
export const ROUGH_AFTER_DAYS = 30

const c = (n) => Math.round((n ?? 0) * 100)
const d = (n) => n / 100
const lower = (s) => String(s ?? '').trim().toLowerCase()
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`

// ---------- Your choices ----------

/** { accounts: [ids] | null (worked out), cushion, holdCards } */
export function safeSettings(raw) {
  const s = raw && typeof raw === 'object' ? raw : {}
  const cushion = Number(s.cushion)
  return {
    accounts: Array.isArray(s.accounts) ? [...new Set(s.accounts.filter((x) => typeof x === 'string' && x))].slice(0, 50) : null,
    cushion: Number.isFinite(cushion) && cushion > 0 ? Math.min(1e7, d(c(cushion))) : 0,
    holdCards: s.holdCards !== false,
  }
}

const SAVING = /saving|emergency|\bfund\b|\bhsa\b|\bhysa\b|high.?yield|money market|\bcds?\b|certificate|vault|reserve/i

/** The accounts you spend from, until you choose: open cash accounts that don't look like savings and aren't tied to a goal. */
export function defaultAccounts(budget) {
  const goals = new Set((budget?.moneyPlans?.goals ?? []).map((g) => g.accountId).filter(Boolean))
  return cashAccounts(budget)
    .filter((a) => !goals.has(a.id) && !SAVING.test(a.name) && !(a.type !== 'Cash or savings' && SAVING.test(a.type ?? '')))
    .map((a) => a.id)
}
export const cashAccounts = (budget) => (budget?.accounts?.list ?? []).filter((a) => !a.closed && a.group === 'cash')

// ---------- Everyday spending ----------

/** Usual everyday spending a day: the larger of this month's plan and the last three full months' average. */
export function everydayPerDay(budget, today) {
  const month = today.slice(0, 7)
  const plan = c(budgetHeadline(budgetMonth(budget, month), today).everydayPlanned)
  const fixed = new Set((budget.categories ?? []).filter((x) => x.group === 'fixed').map((x) => lower(x.name)))
  const months = [1, 2, 3].map((n) => addMonths(month, -n))
  const spent = new Map()
  for (const t of budget.transactions) {
    const m = t.date.slice(0, 7)
    if (t.type === 'expense' && months.includes(m) && !fixed.has(lower(t.category))) spent.set(m, (spent.get(m) ?? 0) - c(t.amount))
  }
  const average = spent.size ? [...spent.values()].reduce((n, x) => n + x, 0) / spent.size : 0
  return d(Math.max(0, Math.round((Math.max(plan, average) * 12) / 365)))
}

// ---------- What you have now ----------

/** The day a balance is from (null when it isn't known, so nothing is added to it). */
const balanceDay = (a, today) => a.updatedOn ?? (Number.isFinite(a.daysSince) ? addDays(today, -a.daysSince) : null)

/** The balances you spend from and what you owe on cards, brought up to today. Amounts in cents. */
function whereYouAre({ budget, bills, paychecks }, chosen, today) {
  const open = (budget.accounts?.list ?? []).filter((a) => !a.closed)
  const byName = new Map(open.map((a) => [lower(a.name), a]))
  const spend = new Map(open.filter((a) => chosen.has(a.id)).map((a) => [a.id, { id: a.id, name: a.name, since: balanceDay(a, today), balance: c(a.balance), change: 0 }]))
  const cards = new Map(open.filter((a) => a.group === 'cards').map((a) => [a.id, { since: balanceDay(a, today), owed: c(a.balance) }]))
  const days = [...spend.values()].map((a) => a.since).filter(Boolean).sort()
  const since = days.at(-1) ?? null
  let loose = 0 // recorded without saying which account
  const newer = (date, from) => from && date > from && date <= today
  const apply = (name, amount, date) => {
    const a = byName.get(lower(name))
    if (!a) {
      // Better to count spending that may have been on a card than to miss it.
      if (amount < 0 && newer(date, since)) loose += amount
      return
    }
    const s = spend.get(a.id)
    const card = cards.get(a.id)
    if (s && newer(date, s.since)) s.change += amount
    else if (card && newer(date, card.since)) card.owed -= amount
  }
  const recorded = budget.transactions.filter((t) => t.date <= today)
  for (const t of recorded) {
    if (t.type === 'transfer' && !byName.has(lower(t.account))) continue
    apply(t.account, c(t.amount), t.date)
  }
  const near = (t, amount, date) => c(t.amount) === amount && Math.abs(daysBetween(t.date, date)) <= 5
  // A paycheck you marked as in, when it isn't among the transactions of a known account.
  let pay = 0
  for (const m of Object.values(paychecks?.months ?? {}))
    for (const x of m.checks) {
      if (!(x.actual > 0) || !x.date || !newer(x.date, since)) continue
      if (recorded.some((t) => t.type === 'income' && near(t, c(x.actual), x.date) && byName.has(lower(t.account)))) continue
      pay += c(x.actual)
    }
  // A bill you marked paid that has no transaction (money kept in the spreadsheet).
  for (const b of bills)
    for (const p of b.payments ?? []) {
      if (!(p.amount > 0) || !newer(p.paidOn, since)) continue
      const id = billTxId(p.id)
      if (recorded.some((t) => t.id === id || t.billPayment === p.id || ((t.type === 'bill' || t.type === 'expense') && near(t, -c(p.amount), p.paidOn)))) continue
      apply(p.account || b.subscription?.account, -c(p.amount), p.paidOn)
    }
  const accounts = [...spend.values()]
  return {
    accounts,
    since,
    loose,
    pay,
    cash: accounts.reduce((n, a) => n + a.balance + a.change, 0) + loose + pay,
    owed: [...cards.values()].reduce((n, x) => n + Math.max(0, x.owed), 0),
    byName,
  }
}

// ---------- What's coming ----------

const NOT_A_CARD = /loan|mortgage|\bauto\b|\bcar\b|insurance|gift/i
const CARD_WORDS = /\bcard\b|\bvisa\b|mastercard|\bamex\b|american express|capital one|\bciti\b|synchrony|barclay/i

/** Is this bill the payment of one of your cards? */
function paysCard(bill, cards) {
  const name = lower(bill.name)
  if (NOT_A_CARD.test(name)) return false
  return CARD_WORDS.test(name) || cards.some((a) => name.includes(lower(a.name)))
}

/** Paydays after today: the ones in the Paycheck Log, then a week at a time for months not planned yet. */
function paydays(paychecks, today, end) {
  const out = []
  for (let m = today.slice(0, 7); m <= end.slice(0, 7); m = addMonths(m, 1)) {
    const planned = paychecks?.months?.[m]
    if (planned) {
      for (const x of planned.checks) if (x.date && !(x.actual > 0) && x.projected > 0) out.push({ date: x.date, name: x.name, amount: x.projected, lines: x.lines, guess: false })
      continue
    }
    const last = latestCheck(paychecks, m)
    // An old log says nothing about the paychecks to come.
    if (!last || daysBetween(last.date, today) > 35 || !(checkAmount(last) > 0)) continue
    for (const date of plannedPaydays(paychecks, m)) out.push({ date, name: 'Paycheck', amount: checkAmount(last), lines: last.lines, guess: true })
  }
  return out.filter((x) => x.date > today && x.date <= end).sort((a, b) => a.date.localeCompare(b.date))
}

const plainLoan = (s) => String(s).replace(/\b(student|auto|car|personal)?\s*loans?\b/gi, (w) => w.replace(/loans?/i, ''))

// ---------- The answer ----------

/**
 * Returns { ready: false } when there's no account to start from, or everything the page shows:
 * safe, perDay, until, days, rows (they add up to `left`), short, low, points, events, notes…
 */
export function safeToSpend({ budget, bills = [], paychecks = null, settings = null }, today) {
  const choice = safeSettings(settings)
  const cash = cashAccounts(budget)
  let ids = (choice.accounts ?? defaultAccounts(budget)).filter((id) => cash.some((a) => a.id === id))
  if (!ids.length && choice.accounts?.length) ids = defaultAccounts(budget)
  if (!ids.length) return { ready: false, hasCash: cash.length > 0, choice, chosen: [] }

  const chosen = new Set(ids)
  const now = whereYouAre({ budget, bills, paychecks }, chosen, today)
  const end = addDays(today, DAYS_AHEAD)
  const notes = []
  const events = []

  // Bills. One paid by card is still owed; one paid from an account you left out isn't yours to hold back for.
  const cards = (budget.accounts?.list ?? []).filter((a) => !a.closed && a.group === 'cards')
  const held = choice.holdCards ? now.owed : 0
  let covered = held
  const missing = new Set()
  const elsewhere = new Set()
  const takenAsPaid = new Set()
  for (const item of billsBetween(bills, today, end, today)) {
    const { bill } = item
    if (item.date < today && bill.autopay && now.since && item.date <= now.since) {
      takenAsPaid.add(bill.name)
      continue
    }
    const amount = item.preview ? bill.amount : amountDue(bill)
    if (amount == null) {
      missing.add(bill.name)
      continue
    }
    const from = now.byName.get(lower(lastPayAccount(bill) || bill.subscription?.account))
    if (from && !chosen.has(from.id) && (from.group !== 'cards' || !choice.holdCards)) {
      elsewhere.add(bill.name)
      continue
    }
    let out = c(amount)
    if (covered > 0 && paysCard(bill, cards)) {
      const part = Math.min(covered, out)
      covered -= part
      out -= part
    }
    if (out > 0) events.push({ id: item.id, date: item.date < today ? today : item.date, kind: 'bill', name: bill.name, amount: -out, late: item.date < today })
  }

  // Paydays, and the money each one already sends to savings or a loan that isn't among your bills.
  const pays = paydays(paychecks, today, end)
  pays.forEach((p, i) => {
    events.push({ id: `pay-${i}`, date: p.date, kind: 'pay', name: p.name, amount: c(p.amount), guess: p.guess })
    for (const l of p.lines ?? []) {
      const own = now.accounts.some((a) => lower(a.name) === lower(l.name))
      const billed = l.kind === 'loans' && bills.some((b) => !b.done && sharesWord(plainLoan(b.name), plainLoan(l.name)))
      if (l.amount > 0 && !own && !billed && (l.kind === 'savings' || l.kind === 'loans')) events.push({ id: `pay-${i}-${l.id}`, date: p.date, kind: 'save', name: l.name, amount: -c(l.amount) })
    }
  })

  // Day by day.
  const payday = pays[0]?.date ?? null
  const daily = c(everydayPerDay(budget, today))
  const rank = { pay: 0, bill: 1, save: 2 }
  events.sort((a, b) => a.date.localeCompare(b.date) || rank[a.kind] - rank[b.kind])
  let balance = now.cash - held
  let before = null // the least there is before payday
  const points = []
  for (let i = 0; i <= DAYS_AHEAD; i++) {
    const date = addDays(today, i)
    if (date === payday) before = balance
    for (const e of events) if (e.date === date) balance += e.amount
    if (payday && date >= payday) balance -= daily
    points.push({ date, balance })
  }
  before ??= balance
  const low = points.reduce((best, p) => (p.balance < best.balance ? p : best))
  const later = before - low.balance
  const billsBefore = events.filter((e) => e.kind === 'bill' && (!payday || e.date < payday))
  const left = low.balance - c(choice.cushion)
  const days = payday ? daysBetween(today, payday) : DAYS_AHEAD
  const age = now.since ? Math.max(0, daysBetween(now.since, today)) : null

  if (missing.size) notes.push(`Not counted, because there's no amount yet: ${[...missing].join(', ')}.`)
  if (elsewhere.size) notes.push(`Not counted, because you pay ${elsewhere.size === 1 ? 'it' : 'them'} from another account: ${[...elsewhere].join(', ')}.`)
  if (takenAsPaid.size) notes.push(`Taken as paid, because autopay was due before your last check-in: ${[...takenAsPaid].join(', ')}.`)
  const waiting = Object.values(paychecks?.months ?? {}).flatMap((m) => m.checks.filter((x) => x.date && x.date <= today && daysBetween(x.date, today) <= 7 && !(x.actual > 0) && x.projected > 0))
  if (waiting.length) notes.push(`${plural(waiting.length, 'paycheck')} not marked as in yet, so not counted.`)
  if (!payday) notes.push('No payday is planned, so this covers the next five weeks with no money coming in.')
  else if (pays.some((p) => p.guess)) notes.push('Months you haven’t planned use your latest paycheck, once a week.')
  if (payday && daily) notes.push(`From payday on, it takes off your usual everyday spending: about $${Math.round(d(daily)).toLocaleString('en-US')} a day.`)
  else if (payday) notes.push('It doesn’t know your everyday spending yet, so the weeks after payday may look better than they will be.')

  return {
    ready: true,
    choice,
    chosen: ids,
    safe: d(Math.max(0, left)),
    left: d(left),
    perDay: d(Math.max(0, Math.floor(left / Math.max(1, days)))),
    until: payday,
    days,
    age,
    rough: age == null || age > ROUGH_AFTER_DAYS,
    since: now.since,
    accounts: now.accounts.map((a) => ({ id: a.id, name: a.name, balance: d(a.balance), change: d(a.change), now: d(a.balance + a.change) })),
    loose: d(now.loose),
    pay: d(now.pay),
    owed: d(now.owed),
    // These add up to `left`, line by line.
    rows: [
      { id: 'cash', amount: d(now.cash) },
      ...(held ? [{ id: 'cards', amount: -d(held) }] : []),
      { id: 'bills', amount: d(billsBefore.reduce((n, e) => n + e.amount, 0)), count: billsBefore.length },
      ...(later > 0 ? [{ id: 'later', amount: -d(later), date: low.date }] : []),
      ...(choice.cushion ? [{ id: 'cushion', amount: -choice.cushion }] : []),
    ],
    low: { date: low.date, balance: d(low.balance) },
    // Cash runs out: the first day below zero and how far it falls.
    short: low.balance < 0 ? { date: points.find((p) => p.balance < 0).date, by: d(-low.balance) } : null,
    points: points.map((p) => ({ date: p.date, balance: d(p.balance) })),
    events: events.map((e) => ({ ...e, amount: d(e.amount) })),
    notes,
  }
}
