// Safe to spend (Step 182): how much of your cash isn't spoken for before the next payday, and what
// the next five weeks look like. Nothing here changes a saved balance (D129: balances come from the
// check-in); it starts from the last check-in and brings it up to date with what's been recorded since.
//
//   cash now − cards − bills before payday − held back for later − cushion = safe to spend
//
// "Held back for later" is there because a big bill can come soon after payday: the figure is the
// lowest your cash gets on any day of the next five weeks, not just the day before payday. After
// payday it also takes off your usual everyday spending.
//
// Step 183, for paying cards in full and giving paychecks to bills in any order: each card's balance
// leaves your cash on the card's due day (today when the day isn't known), and `plan` lists what each
// paycheck covers and the bills no paycheck covers yet.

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

const cleanDays = (raw) =>
  Object.fromEntries(
    Object.entries(raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {})
      .filter(([id, day]) => id && Number.isInteger(day) && day >= 1 && day <= 31)
      .slice(0, 50),
  )

/** { accounts: [ids] | null (worked out), cushion, holdCards, dueDays?: { [card id]: day of the month } } */
export function safeSettings(raw) {
  const s = raw && typeof raw === 'object' ? raw : {}
  const cushion = Number(s.cushion)
  return {
    accounts: Array.isArray(s.accounts) ? [...new Set(s.accounts.filter((x) => typeof x === 'string' && x))].slice(0, 50) : null,
    cushion: Number.isFinite(cushion) && cushion > 0 ? Math.min(1e7, d(c(cushion))) : 0,
    holdCards: s.holdCards !== false,
    ...(Object.keys(cleanDays(s.dueDays)).length ? { dueDays: cleanDays(s.dueDays) } : {}),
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
  const cards = new Map(open.filter((a) => a.group === 'cards').map((a) => [a.id, { id: a.id, name: a.name, since: balanceDay(a, today), owed: c(a.balance) }]))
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
  // Paying a card takes it off what you owe, when only the bank account's side was recorded.
  const cardNames = new Set([...cards.values()].map((x) => lower(x.name)))
  const cardSide = (amount, date) => recorded.some((t) => t.amount > 0 && cardNames.has(lower(t.account)) && near(t, amount, date))
  const payCard = (text, amount, date) => {
    const card = whichCard(text, [...cards.values()], amount)
    if (card && newer(date, card.since) && !cardSide(amount, date)) card.owed -= amount
  }
  const cardPayments = bills.filter((b) => paysCard(b, [...cards.values()])).flatMap((b) => (b.payments ?? []).filter((p) => p.amount > 0 && p.paidOn <= today).map((p) => ({ ...p, name: b.name })))
  for (const p of cardPayments) payCard(p.name, c(p.amount), p.paidOn)
  for (const t of recorded) {
    if (t.type !== 'transfer' || !(t.amount < 0) || t.billPayment || cardNames.has(lower(t.account))) continue
    if (!paysCard({ name: t.description }, [...cards.values()])) continue
    if (!cardPayments.some((p) => near(t, -c(p.amount), p.paidOn))) payCard(t.description, -c(t.amount), t.date)
  }
  const accounts = [...spend.values()]
  return {
    accounts,
    since,
    loose,
    pay,
    cash: accounts.reduce((n, a) => n + a.balance + a.change, 0) + loose + pay,
    cards: [...cards.values()].map((x) => ({ ...x, owed: Math.max(0, x.owed) })),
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

/** The card a payment is for, from its wording. When several could be, the one owing exactly that, then the one owing most. */
function whichCard(text, cards, amount = null) {
  const named = cards.filter((a) => lower(text).includes(lower(a.name)))
  const like = named.length ? named : cards.filter((a) => sharesWord(a.name, text))
  const from = like.length ? like : cards.length === 1 ? cards : []
  return from.find((a) => a.owed === amount) ?? [...from].sort((a, b) => b.owed - a.owed)[0] ?? null
}

/** The next date (today or later) that falls on this day of the month; the 31st is the last day of a short month. */
export function nextDueDay(day, today) {
  const on = (month) => {
    const [y, m] = month.split('-').map(Number)
    return `${month}-${String(Math.min(day, new Date(y, m, 0).getDate())).padStart(2, '0')}`
  }
  const month = today.slice(0, 7)
  return on(month) >= today ? on(month) : on(addMonths(month, 1))
}

/** When each card has to be paid: its due day, else the date of a bill that pays it, else null (not known). */
function cardDue(card, cards, bills, dueDays, today, end) {
  if (dueDays?.[card.id]) return nextDueDay(dueDays[card.id], today)
  const bill = bills.filter((b) => !b.done && b.dueDate && b.dueDate <= end && paysCard(b, cards) && whichCard(b.name, cards)?.id === card.id).sort((a, b) => a.dueDate.localeCompare(b.dueDate))[0]
  return bill ? (bill.dueDate < today ? today : bill.dueDate) : null
}

/** Paydays after today: the ones in the Paycheck Log, then a week at a time for months not planned yet. */
function paydays(paychecks, today, end) {
  const out = []
  for (let m = today.slice(0, 7); m <= end.slice(0, 7); m = addMonths(m, 1)) {
    const planned = paychecks?.months?.[m]
    if (planned) {
      for (const x of planned.checks) if (x.date && !(x.actual > 0) && x.projected > 0) out.push({ id: x.id, date: x.date, name: x.name, amount: x.projected, lines: x.lines, guess: false })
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

// ---------- Which paycheck covers what ----------

const sameBill = (line, name) => lower(line) === lower(name) || sharesWord(plainLoan(line), plainLoan(name))

/**
 * Match the lines you've put on paychecks with the bills due (`due`: [{ bill, name, date, need }], cents).
 * Paychecks already in count too, unless the bill was paid since. Returns { checks, open }.
 */
function paycheckPlan({ pays, paychecks, bills, cards, due }, today) {
  const left = due.map((x) => ({ ...x }))
  const cover = (line, from) => {
    if (line.kind === 'savings' || !(line.amount > 0)) return null
    if (paysCard({ name: line.name }, cards)) return { card: true }
    const exact = left.filter((x) => lower(x.name) === lower(line.name))
    const could = (exact.length ? exact : left.filter((x) => sameBill(line.name, x.name))).filter((x) => x.need > 0)
    let money = c(line.amount)
    let first = null
    for (const x of could) {
      if (money <= 0) break
      if (from <= today && (x.bill.payments ?? []).some((p) => p.paidOn >= addDays(from, -5))) continue
      const part = Math.min(money, x.need)
      x.need -= part
      money -= part
      first ??= x
    }
    return first ? { due: first.date, late: from > first.date } : null
  }
  const past = Object.values(paychecks?.months ?? {})
    .flatMap((m) => m.checks)
    .filter((x) => x.date && x.date <= today && daysBetween(x.date, today) <= DAYS_AHEAD)
    .sort((a, b) => a.date.localeCompare(b.date))
  for (const x of past) for (const l of x.lines ?? []) cover(l, x.date)
  const checks = pays
    .filter((p) => !p.guess)
    .map((p) => {
      const lines = (p.lines ?? []).filter((l) => l.amount > 0).map((l) => ({ id: l.id, name: l.name, amount: l.amount, kind: l.kind, known: bills.some((b) => !b.done && sameBill(l.name, b.name)), ...cover(l, p.date) }))
      return { id: p.id, date: p.date, name: p.name, amount: p.amount, lines, left: d(c(p.amount) - lines.reduce((n, l) => n + c(l.amount), 0)) }
    })
  return { checks, open: left.filter((x) => x.need > 0).map((x) => ({ id: x.id, name: x.name, date: x.date, amount: d(x.need), part: x.need < c(x.full) })) }
}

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
  const owing = choice.holdCards ? now.cards.filter((x) => x.owed > 0).map((x) => ({ ...x, due: cardDue(x, now.cards, bills, choice.dueDays, today, end) })) : []
  const held = owing.reduce((n, x) => n + x.owed, 0)
  const undated = owing.filter((x) => !x.due).reduce((n, x) => n + x.owed, 0)
  for (const x of owing) if (x.due) events.push({ id: `card-${x.id}`, date: x.due, kind: 'card', name: x.name, amount: -x.owed })
  const daily = c(everydayPerDay(budget, today))
  const due = [] // for the paycheck plan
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
    const toCard = paysCard(bill, cards)
    // Next month's card bill is this month's everyday spending, which is taken off as it happens.
    if (toCard && choice.holdCards && item.preview && daily) continue
    if (covered > 0 && toCard) {
      const part = Math.min(covered, out)
      covered -= part
      out -= part
    }
    if (out > 0 && !(choice.holdCards && (toCard || from?.group === 'cards'))) due.push({ id: item.id, bill, name: bill.name, date: item.date, need: out, full: d(out) })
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

  const plan = paycheckPlan({ pays, paychecks, bills, cards, due }, today)
  // A bill you put on a paycheck that isn't on the Bills page still takes the money.
  for (const p of plan.checks) for (const l of p.lines) if (l.kind === 'bills' && !l.card && !l.known) events.push({ id: `line-${p.date}-${l.id}`, date: p.date, kind: 'bill', name: l.name, amount: -c(l.amount) })

  // Day by day.
  const payday = pays[0]?.date ?? null
  const rank = { pay: 0, card: 1, bill: 2, save: 3 }
  events.sort((a, b) => a.date.localeCompare(b.date) || rank[a.kind] - rank[b.kind])
  let balance = now.cash - undated
  const points = []
  for (let i = 0; i <= DAYS_AHEAD; i++) {
    const date = addDays(today, i)
    for (const e of events) if (e.date === date) balance += e.amount
    if (payday && date >= payday) balance -= daily
    points.push({ date, balance })
  }
  const low = points.reduce((best, p) => (p.balance < best.balance ? p : best))
  const billsBefore = events.filter((e) => e.kind === 'bill' && (!payday || e.date < payday))
  const left = low.balance - c(choice.cushion)
  // What's between today's sums and the lowest day: money to hold back, or paychecks that arrive before the cards are due.
  const later = now.cash - held + billsBefore.reduce((n, e) => n + e.amount, 0) - low.balance
  // With no due day a card counts as due today. If that alone puts you below zero, the days are what's missing.
  const needDays = undated > 0 && low.balance < 0 && low.balance + undated >= 0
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
    owed: d(now.cards.reduce((n, x) => n + x.owed, 0)),
    cards: now.cards.map((x) => ({ id: x.id, name: x.name, owed: d(x.owed), since: x.since, due: cardDue(x, now.cards, bills, choice.dueDays, today, end) })),
    needDays,
    plan,
    // These add up to `left`, line by line.
    rows: [
      { id: 'cash', amount: d(now.cash) },
      ...(held ? [{ id: 'cards', amount: -d(held) }] : []),
      { id: 'bills', amount: d(billsBefore.reduce((n, e) => n + e.amount, 0)), count: billsBefore.length },
      ...(later > 0 ? [{ id: 'later', amount: -d(later), date: low.date }] : later < 0 ? [{ id: 'help', amount: -d(later) }] : []),
      ...(choice.cushion ? [{ id: 'cushion', amount: -choice.cushion }] : []),
    ],
    low: { date: low.date, balance: d(low.balance) },
    // Cash runs out: the first day below zero and how far it falls.
    short: low.balance < 0 && !needDays ? { date: points.find((p) => p.balance < 0).date, by: d(-low.balance) } : null,
    points: points.map((p) => ({ date: p.date, balance: d(p.balance) })),
    events: events.map((e) => ({ ...e, amount: d(e.amount) })),
    notes,
  }
}
