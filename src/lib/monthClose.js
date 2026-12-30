// Month close (Step 284): what doesn't add up in a month, what changed most, and closing it once it's right.
//
// Everything is worked out from what the planner already has (transactions, bills, paychecks, balances); there is no
// bank connection. Saved, in budget.closes['2026-12']:
//   ok        the questions you answered with "leave it" (their ids)
//   balances  what your bank showed for an account: { [account id]: { bank, on, ok } }
//   closed    { at, in, out, count, rows }: the month as it was when you closed it, to tell what changed since

import { balancesNow, followTransactions, startNow, startOf } from './accountBalances'
import { editAccount } from './accountsApp'
import { addBillPayment, payBillIn, sharesWord } from './bankImport'
import { billsBetween } from './bills'
import { normalizeCloses } from './closes'
import { chargeAlerts, setChargeOk } from './chargeAlerts'
import { addDays, daysBetween, fromDateKey } from './dates'
import { findDoubles } from './doubles'
import { formatMoney } from './money'
import { loansFollowAccounts } from './moneyPlans'
import { editCheck } from './paychecks'
import { billTxId, flowTotals, makeTransaction, placeKey } from './transactions'

const PAY_DAYS = 4 // a paycheck's deposit may land this many days from its payday
const BILL_DAYS = 5 // and a bill's payment this many days from its date
const MOVE_DAYS = 3 // the two sides of a move
export const BIG = 50 // a purchase under Miscellaneous with no note is asked about from this many dollars

const cents = (n) => Math.round(n * 100)
const round = (n) => Math.round(n * 100) / 100
const sum = (list) => list.reduce((n, x) => n + cents(x), 0) / 100
const lower = (s) => String(s ?? '').trim().toLowerCase()
const apart = (a, b) => Math.abs(daysBetween(a, b))

export const monthBefore = (month, n = 1) => {
  const d = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1 - n, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}
const firstDay = (month) => `${month}-01`
const lastDay = (month) => addDays(firstDay(monthBefore(month, -1)), -1)
const nearEnd = (month, today) => daysBetween(today, lastDay(month)) < 5
/** "December", or "December 2025" when that isn't clear from today. */
export const monthWord = (month, today = month) => fromDateKey(firstDay(month)).toLocaleDateString('en-US', { month: 'long', year: today.slice(0, 4) === month.slice(0, 4) || monthBefore(today.slice(0, 7)) === month ? undefined : 'numeric' })
export const dayWord = (day) => fromDateKey(day).toLocaleDateString('en-US', { month: 'long', day: 'numeric' })
const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten']
export const numberWord = (n) => WORDS[n] ?? String(n)
const Capital = (s) => s[0].toUpperCase() + s.slice(1)
const listed = (list) => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`)
const NTH = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth']

// ---------- Saved ----------

const changeClose = (budget, month, fn) => {
  const { closes, ...rest } = budget
  const next = normalizeCloses({ ...closes, [month]: fn(closes?.[month] ?? {}) })
  return next ? { ...rest, closes: next } : rest
}

// ---------- The months ----------

/** The first and last month that can be looked at: from your first transaction to this month. */
export function monthsRange(budget, today) {
  const now = today.slice(0, 7)
  let first = now
  for (const t of budget.transactions) if (t.date.slice(0, 7) < first) first = t.date.slice(0, 7)
  return { first, last: now }
}

/**
 * The month to open on: the one that ended last. Near the end of a month it's that month, once the one
 * before it is closed, or when you've never closed any.
 */
export function startMonth(budget, today) {
  const now = today.slice(0, 7)
  const before = monthBefore(now)
  const closed = Object.values(budget.closes ?? {}).some((c) => c.closed)
  const ending = nearEnd(now, today)
  return (ending && (!closed || budget.closes?.[before]?.closed)) || monthsRange(budget, today).first === now ? now : before
}

// ---------- Closed, and what changed since ----------

const TAB = '\t'
const counts = (t) => t.type !== 'transfer'
const rowOf = (t) => [t.date, cents(t.amount), String(t.description ?? '').replace(/\s+/g, ' ').slice(0, 60), String(t.category ?? '').replace(/\s+/g, ' ').slice(0, 60)].join(TAB)
const readRow = (r) => {
  const [date, amount, name, category] = r.split(TAB)
  return { date, amount: Number(amount) / 100, name, category }
}
const monthRows = (budget, month) => budget.transactions.filter((t) => t.date.slice(0, 7) === month && counts(t))

function snapshot(budget, month, at) {
  const list = monthRows(budget, month)
  const { moneyIn, moneyOut } = flowTotals(list)
  return { at, in: moneyIn, out: moneyOut, count: list.length, rows: list.map(rowOf).sort() }
}

/** What's different in a closed month: [{ kind: 'added' | 'gone' | 'changed' | 'total', text }]. */
export function changedSince(budget, month) {
  const was = budget.closes?.[month]?.closed
  if (!was) return []
  const now = snapshot(budget, month, was.at)
  if (!was.rows) {
    const parts = [['in', 'Money in'], ['out', 'Money out']].filter(([k]) => cents(was[k]) !== cents(now[k]))
    return parts.map(([k, name]) => ({ kind: 'total', text: `${name} was ${formatMoney(was[k])} and is now ${formatMoney(now[k])}.` }))
  }
  const left = new Map()
  for (const r of was.rows) left.set(r, (left.get(r) ?? 0) + 1)
  const added = []
  for (const r of now.rows) {
    if (left.get(r)) left.set(r, left.get(r) - 1)
    else added.push(readRow(r))
  }
  let gone = [...left].flatMap(([r, n]) => Array.from({ length: n }, () => readRow(r)))
  const say = (x) => `${x.name || 'No name'}, ${dayWord(x.date)}, ${formatMoney(Math.abs(x.amount))}`
  const out = []
  for (const a of added) {
    // The same purchase, said differently: two of its day, amount and name are still the same.
    const alike = (g) => (g.date === a.date) + (g.amount === a.amount) + (g.name === a.name) >= 2
    const g = gone.find(alike)
    if (!g) {
      out.push({ kind: 'added', text: `Added: ${say(a)}` })
      continue
    }
    gone = gone.filter((x) => x !== g)
    const diffs = [
      g.amount !== a.amount && `${formatMoney(Math.abs(g.amount))} is now ${formatMoney(Math.abs(a.amount))}`,
      g.name !== a.name && `it was called ${g.name || 'nothing'}`,
      g.date !== a.date && `it was on ${dayWord(g.date)}`,
      g.category !== a.category && `it was under ${g.category || 'no category'}, now ${a.category || 'no category'}`,
    ].filter(Boolean)
    out.push({ kind: 'changed', text: `Changed: ${say(a)}. ${Capital(listed(diffs))}.` })
  }
  return [...out, ...gone.map((g) => ({ kind: 'gone', text: `Gone: ${say(g)}` }))]
}

// ---------- The questions ----------

const PAY = /\bpay ?(check|roll|day)?s?\b|\bsalary\b|\bwages?\b/i
const MISC = /^(misc|other\b|uncategori)/i

/** Paychecks: ones that never came in, and ones that did but aren't in Transactions. */
function payQuestions(data, month, today) {
  const checks = (data.paychecks?.months?.[month]?.checks ?? []).filter((c) => c.date)
  const from = addDays(firstDay(month), -PAY_DAYS)
  const to = addDays(lastDay(month), PAY_DAYS)
  const incomes = data.budget.transactions.filter((t) => t.type === 'income' && t.amount > 0 && t.date >= from && t.date <= to)
  const used = new Set()
  // The neighbouring months' paychecks have their own deposits.
  const others = [monthBefore(month), monthBefore(month, -1)].flatMap((m) => data.paychecks?.months?.[m]?.checks ?? []).filter((c) => c.date && c.actual > 0)
  const nearest = (c, fits) =>
    incomes.filter((t) => !used.has(t.id) && apart(t.date, c.date) <= PAY_DAYS && fits(t)).sort((a, b) => apart(a.date, c.date) - apart(b.date, c.date))[0]
  const took = (c) => {
    const one = nearest(c, (t) => cents(t.amount) === cents(c.actual))
    if (one) return used.add(one.id), one
    // One paycheck, put into two accounts on the same day.
    for (const day of new Set(incomes.map((t) => t.date))) {
      const parts = incomes.filter((t) => t.date === day && !used.has(t.id))
      if (apart(day, c.date) <= PAY_DAYS && parts.length > 1 && cents(sum(parts.map((t) => t.amount))) === cents(c.actual)) {
        for (const t of parts) used.add(t.id)
        return parts[0]
      }
    }
    return null
  }
  const received = checks.filter((c) => c.actual > 0)
  const rows = received.map((c) => [c, took(c)])
  others.forEach(took)
  const places = new Set(rows.flatMap(([, t]) => (t ? [placeKey(t.description)] : [])))
  const known = rows.map(([, t]) => t).findLast(Boolean) ?? data.budget.transactions.filter((t) => t.type === 'income' && PAY.test(`${t.category} ${t.description}`)).sort((a, b) => (a.date < b.date ? -1 : 1)).at(-1)
  const deposit = { description: known?.description || 'Paycheck', category: known?.category || 'Paycheck', account: known?.account || '' }
  const called = (c) => {
    const n = c.name.match(/^paycheck (\d)$/i)?.[1]
    return NTH[n - 1] ? `your ${NTH[n - 1]} paycheck` : c.name
  }
  const questions = []
  for (const [c, row] of rows) {
    if (row) continue
    questions.push({ id: `payrow|${c.id}|${cents(c.actual)}`, kind: 'payrow', title: `Where is ${called(c)}?`, amount: c.actual, note: `Paychecks says it came in on ${dayWord(c.date)}, but it isn’t in your transactions.`, check: c, deposit })
  }
  for (const c of checks) {
    if (c.actual > 0 || c.date >= today) continue
    const guess = nearest(c, (t) => places.has(placeKey(t.description)) || PAY.test(`${t.category} ${t.description}`))
    if (guess) used.add(guess.id)
    questions.push({
      id: `pay|${c.id}|${c.date}`,
      kind: 'pay',
      title: `Did ${called(c)} come in?`,
      amount: guess?.amount ?? c.projected,
      note: guess ? `${guess.description || 'A deposit'} put this in${guess.account ? ` ${guess.account}` : ''} on ${dayWord(guess.date)}. Is that it?` : `You expected it on ${dayWord(c.date)}.${received.length ? ` Your other ${received.length === 1 ? 'one' : numberWord(received.length)} came in.` : ''}`,
      check: c,
      guess: guess ?? null,
      deposit,
    })
  }
  return { questions, received }
}

/** Is this row a bill's payment? By its whole name when the amount moved a little, by one word of it when it's about the same. */
function looksPaid(name, about, t) {
  const [bill, row] = [placeKey(name), placeKey(t.description)]
  const off = about ? Math.abs(-t.amount - about) / about : 0
  const whole = bill.length >= 3 && row.length >= 3 && (` ${row} `.includes(` ${bill} `) || ` ${bill} `.includes(` ${row} `))
  return whole ? off <= 0.5 : about != null && off <= 0.05 && sharesWord(name, t.description)
}

/** Bills: ones due with no payment, and payments that aren't in Transactions. */
function billQuestions(data, month, today) {
  const [from, to] = [firstDay(month), lastDay(month)]
  const near = data.budget.transactions.filter((t) => counts(t) && t.type !== 'income' && t.amount < 0 && t.date >= addDays(from, -BILL_DAYS) && t.date <= addDays(to, BILL_DAYS))
  const used = new Set()
  const paid = data.bills.flatMap((b) => b.payments.filter((p) => p.paidOn >= from && p.paidOn <= to && p.amount > 0).map((p) => ({ bill: b, p, tx: null })))
  const linked = new Map(near.map((t) => [t.billPayment || t.id, t]))
  const take = (x, list) => {
    if (x.tx || !list.length) return
    x.tx = list
    for (const t of list) used.add(t.id)
  }
  const free = (x, fits) => near.filter((t) => !used.has(t.id) && apart(t.date, x.p.paidOn) <= BILL_DAYS && fits(t)).sort((a, b) => apart(a.date, x.p.paidOn) - apart(b.date, x.p.paidOn))
  // The surest first, so one payment can't take another's row: linked, then by name and amount, then paid in parts, then by amount.
  for (const x of paid) take(x, [linked.get(x.p.id) ?? linked.get(billTxId(x.p.id))].filter(Boolean))
  for (const x of paid) if (!x.tx) take(x, free(x, (t) => cents(t.amount) === -cents(x.p.amount) && sharesWord(x.bill.name, t.description)).slice(0, 1))
  for (const x of paid) {
    if (x.tx) continue
    const parts = free(x, (t) => sharesWord(x.bill.name, t.description))
    if (parts.length > 1 && cents(sum(parts.map((t) => t.amount))) === -cents(x.p.amount)) take(x, parts)
  }
  for (const x of paid) if (!x.tx) take(x, free(x, (t) => cents(t.amount) === -cents(x.p.amount)).slice(0, 1))

  const questions = paid
    .filter((x) => !x.tx)
    .map((x) => ({ id: `billrow|${x.p.id}`, kind: 'billrow', title: `Where is the ${x.bill.name} payment?`, amount: x.p.amount, note: `Bills says it was paid on ${dayWord(x.p.paidOn)}, but it isn’t in your transactions.`, bill: x.bill, payment: x.p }))
  for (const item of billsBetween(data.bills, from, to, today, { includeOverdue: false })) {
    if (item.date >= today) continue
    const about = item.amount ?? item.bill.amount
    const row = item.preview
      ? null
      : near
          .filter((t) => !used.has(t.id) && !t.billPayment && t.origin !== 'bill' && apart(t.date, item.date) <= BILL_DAYS && looksPaid(item.bill.name, about, t))
          .sort((a, b) => apart(a.date, item.date) - apart(b.date, item.date))[0]
    if (row) used.add(row.id)
    questions.push({
      id: `bill|${item.bill.id}|${item.date}`,
      kind: 'bill',
      title: `Was ${item.bill.name} paid?`,
      amount: row ? -row.amount : about,
      note: row
        ? `${row.description} took this${row.account ? ` from ${row.account}` : ''} on ${dayWord(row.date)}. Is that it?`
        : `It was due ${dayWord(item.date)}, and there’s no payment for it yet.${item.preview ? ' An earlier one is still open too, and that one is marked first.' : item.bill.autopay ? ' It’s on autopay, so it has probably gone through.' : ''}`,
      bill: item.bill,
      day: item.date,
      row: row ?? null,
    })
  }
  return { questions, paid }
}

/** Charges that look doubled or much higher than usual (the same alerts as on Transactions). */
function chargeQuestions(data, month, today) {
  const end = lastDay(month) < today ? lastDay(month) : today
  const copies = findDoubles(data.budget.transactions)
  const inMonth = copies?.extra.filter((t) => t.date.slice(0, 7) === month) ?? []
  const questions = inMonth.length
    ? [{ id: 'copies', kind: 'copies', title: 'Are these in twice?', note: `${inMonth.length} of this month’s rows look like extra copies from the spreadsheet. The Transactions page can take them out.`, must: true }]
    : []
  for (const a of chargeAlerts(data.budget, data.bills, end).alerts) {
    if (a.kind === 'price' || a.date.slice(0, 7) !== month) continue
    questions.push({ id: a.id, kind: 'charge', title: a.kind === 'double' ? 'Was this charged twice?' : 'Is this amount right?', note: `${a.title}. ${a.note}`, alert: a })
  }
  return questions
}

/** Purchases nobody could explain later: no category, or a big one under Miscellaneous with no note. (A bill's name says it all.) */
function sortQuestion(data, month) {
  const rows = monthRows(data.budget, month)
    .filter((t) => t.type === 'expense' && t.amount < 0 && (!t.category || (MISC.test(t.category) && !t.notes && -t.amount >= BIG)))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.amount - b.amount))
  return rows.map((t) => ({ id: `sort|${t.id}`, t }))
}

/** Moves between your accounts where only one account has it. */
function loneMoves(data, month) {
  const near = data.budget.transactions.filter((t) => t.type === 'transfer' && t.date >= addDays(firstDay(month), -MOVE_DAYS) && t.date <= addDays(lastDay(month), MOVE_DAYS))
  const used = new Set()
  const lone = []
  const mine = near.filter((t) => t.date.slice(0, 7) === month)
  const other = (t, fits) => near.filter((x) => x !== t && !used.has(x.id) && cents(x.amount) === -cents(t.amount) && apart(x.date, t.date) <= MOVE_DAYS && fits(x)).sort((a, b) => apart(a.date, t.date) - apart(b.date, t.date))[0]
  for (const t of mine) {
    if (used.has(t.id)) continue
    const pair = (t.pairId && near.find((x) => x !== t && x.pairId === t.pairId)) || other(t, (x) => lower(x.account) !== lower(t.account))
    if (pair) {
      used.add(t.id)
      used.add(pair.id)
    } else if (!t.toAccount) lone.push({ id: `move|${t.id}`, t })
  }
  return { lone, count: mine.length }
}

/**
 * A bank account nobody has given a balance: what's shown elsewhere is only the money that moved since, not what's in
 * it. (A card left blank in the spreadsheet is one that was paid off, so for cards that is the balance.)
 */
const noBalance = (a) => a.group === 'cash' && a.balance == null && !a.start

/** The accounts to compare with your bank, each with where it stands. Only for the month before, and this one near its end. */
function balanceRows(data, month, today) {
  if (month < monthBefore(today.slice(0, 7)) || (month >= today.slice(0, 7) && !nearEnd(month, today))) return []
  const saved = data.budget.closes?.[month]?.balances ?? {}
  const shown = followTransactions(data.budget, today).accounts?.list ?? []
  const busy = new Set(data.budget.transactions.filter((t) => t.date.slice(0, 7) >= month).flatMap((t) => [lower(t.account), lower(t.toAccount)]))
  return shown
    .filter((a) => !a.closed && (a.group === 'cash' || a.group === 'cards'))
    .map((a) => {
      const typed = saved[a.id] ?? null
      const raw = data.budget.accounts.list.find((x) => x.id === a.id)
      let ours = noBalance(raw) ? null : a.balance
      let settled = Boolean(typed?.ok)
      if (typed && !typed.ok) {
        // Compared as of the day you typed it, so what you bought since doesn't count. Typed over since: settled.
        ours = balancesNow(data.budget, typed.on).get(a.id)?.balance ?? null
        if (a.group === 'cards' && ours != null) ours = Math.max(0, ours)
        settled = (ours != null && cents(ours) === cents(typed.bank)) || (startOf(data.budget, raw)?.on ?? '') > typed.on
      }
      return { id: a.id, name: a.name, owed: a.group === 'cards', ours, typed, settled, main: Boolean(typed) || Boolean(ours) || (ours == null && a.group === 'cash' && busy.has(lower(a.name))) }
    })
}

/**
 * Where a difference with the bank may come from: [{ text, ids }], the likeliest first. `need` is the amount of the
 * transaction that would put it right: below zero is spending that's missing.
 */
export function explainGap(data, row, questions) {
  const need = row.owed ? round(row.ours - row.typed.bank) : round(row.typed.bank - row.ours)
  const c = cents(need)
  const raw = data.budget.accounts.list.find((a) => a.id === row.id)
  const names = new Set([raw.name, ...(raw.was ?? [])].map(lower))
  const recent = data.budget.transactions.filter((t) => t.date >= addDays(row.typed.on, -45) && t.date <= row.typed.on).sort((a, b) => (a.date < b.date ? 1 : -1))
  const here = recent.filter((t) => names.has(lower(t.account)))
  const say = (t) => `${t.description || 'A row with no name'} on ${dayWord(t.date)}`
  const out = []
  for (const q of questions) {
    if (q.amount == null || cents(q.amount) !== Math.abs(c)) continue
    if (c < 0 && (q.kind === 'bill' || q.kind === 'billrow')) out.push({ text: `It’s the same amount as ${q.bill.name}, which is one of the questions here.`, ids: [] })
    if (c > 0 && (q.kind === 'pay' || q.kind === 'payrow')) out.push({ text: 'It’s the same amount as the paycheck asked about here.', ids: [] })
  }
  for (const t of here.filter((x) => cents(x.amount) === -c).slice(0, 2)) out.push({ text: `${say(t)} is that amount. Your bank may not have it yet, or it’s in here twice.`, ids: [t.id] })
  for (const t of recent.filter((x) => cents(x.amount) === c && x.account && !names.has(lower(x.account)) && !names.has(lower(x.toAccount)) && counts(x)).slice(0, 2)) out.push({ text: `${say(t)} is that amount, but it’s under ${t.account}. Was it this account?`, ids: [t.id] })
  for (const t of here.filter((x) => cents(x.amount) * 2 === -c).slice(0, 1)) out.push({ text: `${say(t)} may be the wrong way round: money in instead of out, or out instead of in.`, ids: [t.id] })
  return { need, hints: out.slice(0, 3) }
}

// ---------- What changed most ----------

function changes(data, month) {
  const list = monthRows(data.budget, month).filter((t) => t.type !== 'income')
  const spent = (m) => {
    const by = new Map()
    for (const t of m === month ? list : monthRows(data.budget, m).filter((x) => x.type !== 'income')) {
      const name = t.category || 'No category'
      const had = by.get(lower(name)) ?? { name, c: 0 }
      had.c -= cents(t.amount)
      by.set(lower(name), had)
    }
    return by
  }
  const { moneyOut } = flowTotals(list)
  const before = [3, 2, 1].map((n) => monthBefore(month, n)).filter((m) => monthRows(data.budget, m).length)
  if (!before.length) return { out: moneyOut, usual: null, movers: [], span: '' }
  const now = spent(month)
  const past = before.map(spent)
  const name = (k) => (now.get(k) ?? past.find((p) => p.has(k)).get(k)).name
  const usual = (k) => past.reduce((n, p) => n + (p.get(k)?.c ?? 0), 0) / before.length / 100
  const movers = [...new Set([...now.keys(), ...past.flatMap((p) => [...p.keys()])])]
    .map((k) => {
      const at = (now.get(k)?.c ?? 0) / 100
      // The places behind it, the biggest first.
      const places = new Map()
      for (const t of list.filter((x) => lower(x.category || 'No category') === k)) {
        const p = placeKey(t.description) || lower(t.description)
        const had = places.get(p) ?? { name: t.description || 'No name', c: 0, n: 0 }
        places.set(p, { ...had, c: had.c - cents(t.amount), n: had.n + 1 })
      }
      const top = [...places.values()].filter((p) => p.c > 0).sort((a, b) => b.c - a.c).slice(0, 2).map((p) => ({ name: p.name, amount: p.c / 100, times: p.n }))
      return { name: name(k), now: at, usual: round(usual(k)), diff: round(at - usual(k)), top }
    })
    .filter((x) => Math.abs(x.diff) >= 20)
    .sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff))
  const word = (m) => fromDateKey(firstDay(m)).toLocaleDateString('en-US', { month: 'long' })
  return {
    out: moneyOut,
    usual: round(past.reduce((n, p) => n + [...p.values()].reduce((s, x) => s + x.c, 0), 0) / before.length / 100),
    span: before.length === 1 ? word(before[0]) : `${word(before[0])} to ${word(before.at(-1))}`,
    average: before.length > 1,
    movers,
  }
}

/** "You spent $300.00, about $90 more than your March to May average. Food accounts for most of that." */
export function changeWords(change, over = true) {
  const spent = `You ${over ? 'spent' : 'have spent'} ${formatMoney(change.out)}${over ? '' : ' so far'}`
  if (change.usual == null) return `${spent}. There’s no earlier month to compare it with.`
  const diff = change.out - change.usual
  const than = `your ${change.span} ${change.average ? 'average' : 'total'}`
  if (Math.abs(diff) < 25) return `${spent}, about the same as ${than}.`
  const about = formatMoney(Math.max(10, Math.round(Math.abs(diff) / 10) * 10), { whole: true })
  const same = change.movers.filter((m) => Math.sign(m.diff) === Math.sign(diff))
  let why = ''
  let part = 0
  for (let i = 0; i < Math.min(3, same.length); i++) {
    part += same[i].diff
    if (part / diff < 0.85) continue
    why = ` ${listed(same.slice(0, i + 1).map((m) => m.name))} ${i ? 'account' : 'accounts'} for ${part / diff >= 0.98 ? 'all' : 'most'} of that.`
    break
  }
  return `${spent}, about ${about} ${diff > 0 ? 'more' : 'less'} than ${than}.${why}`
}

// ---------- The whole month ----------

/**
 * Everything the page shows for a month. `questions` are still open; `answered` are the ones you said to leave.
 */
export function monthClose(data, month, today) {
  const { budget } = data
  const over = month < today.slice(0, 7)
  const saved = budget.closes?.[month] ?? {}
  const ok = new Set(saved.ok ?? [])
  const list = monthRows(budget, month)
  const flow = flowTotals(list)
  const pay = payQuestions(data, month, today)
  const bills = billQuestions(data, month, today)
  const charges = chargeQuestions(data, month, today)
  const all = [...pay.questions, ...bills.questions, ...charges]
  const answered = all.filter((q) => ok.has(q.id) && !q.must).map((q) => ({ ids: [q.id], text: q.title, amount: q.amount ?? null }))
  const questions = all.filter((q) => !ok.has(q.id) || q.must)

  const group = (rows, make) => {
    const open = rows.filter((r) => !ok.has(r.id))
    const left = rows.filter((r) => ok.has(r.id))
    if (open.length) questions.push({ ...make(open), ids: open.map((r) => r.id), rows: open.map((r) => r.t) })
    if (left.length) answered.push({ ids: left.map((r) => r.id), text: left.length === 1 ? `${left[0].t.description || 'A row with no name'}, ${dayWord(left[0].t.date)}` : `${Capital(numberWord(left.length))} rows left as they are`, amount: sum(left.map((r) => Math.abs(r.t.amount))) })
  }
  const sorting = sortQuestion(data, month)
  group(sorting, (open) => {
    const bare = open.filter((r) => !r.t.category).length
    const [they, have] = open.length === 1 ? ['It', 'has'] : ['They', 'have']
    return {
      id: 'sort',
      kind: 'sort',
      title: open.length === 1 ? 'What was this?' : `What were these ${numberWord(open.length)}?`,
      amount: sum(open.map((r) => -r.t.amount)),
      note: bare === open.length ? `${they} ${have} no category yet.` : bare ? `They have no category, or are over ${formatMoney(BIG, { whole: true })} under Miscellaneous with no note.` : `${they} ${open.length === 1 ? 'is' : 'are'} over ${formatMoney(BIG, { whole: true })}, under ${open[0].t.category}, with no note to say what for.`,
    }
  })
  const moves = loneMoves(data, month)
  group(moves.lone, (open) => ({
    id: 'moves',
    kind: 'moves',
    title: open.length === 1 ? 'Where did this move go?' : `Where did these ${numberWord(open.length)} moves go?`,
    note: `${open.length === 1 ? 'It’s' : 'They’re'} in only one of your accounts. The other side is missing.`,
  }))
  const balances = balanceRows(data, month, today)
  const main = balances.filter((b) => b.main)
  const settled = balances.filter((b) => b.settled)
  if (main.some((b) => !b.settled)) {
    if (ok.has('balances')) answered.push({ ids: ['balances'], text: 'Comparing with your bank', amount: null })
    else questions.push({ id: 'balances', kind: 'balances', title: main.length === 1 ? 'Does this match your bank?' : 'Do these match your bank?', note: 'Type what your bank shows today. If it’s different, you’ll see where to look.' })
  }

  const checked = []
  const say = (n, one, many) => `${Capital(numberWord(n))} ${n === 1 ? one : many}`
  if (pay.received.length) checked.push(`${say(pay.received.length, 'paycheck', 'paychecks')} came in, ${formatMoney(sum(pay.received.map((c) => c.actual)))}${pay.received.length > 1 ? ' in all' : ''}`)
  const billNames = new Set(bills.paid.map((x) => x.bill.id))
  if (billNames.size) checked.push(`${say(billNames.size, 'bill was', 'bills were')} paid, ${formatMoney(sum(bills.paid.map((x) => x.p.amount)))}${billNames.size > 1 ? ' in all' : ''}`)
  if (list.length && !charges.length) checked.push('Nothing looks charged twice')
  if (list.some((t) => t.amount < 0) && !sorting.some((r) => !r.t.category)) checked.push('Every purchase has a category')
  if (moves.count && !moves.lone.length) checked.push('Every move between accounts has both sides')
  if (settled.length) checked.push(`${say(settled.length, 'balance matches', 'balances match')} your bank`)

  return {
    month, over, flow, count: list.length, questions, answered, checked, balances,
    closed: saved.closed ?? null,
    since: changedSince(budget, month),
    change: changes(data, month),
  }
}

// ---------- Changing things: each takes ({ data, today, now }, …) and gives the planner's data back ----------

const inBudget = (data, fn) => ({ ...data, budget: fn(data.budget) })
const answer = (budget, month, ids, on) => changeClose(budget, month, (c) => ({ ...c, ok: [...(c.ok ?? []).filter((x) => !ids.includes(x)), ...(on ? ids : [])] }))

export const closeActions = {
  /** Leave a question as it is, or ask it again. */
  leave: ({ data }, month, ids, on = true) => inBudget(data, (b) => answer(b, month, ids, on)),

  chargeOk: ({ data }, id, on = true) => inBudget(data, (b) => setChargeOk(b, id, on)),

  /** Undo of `paid`: the paycheck as it was, without the row that was added. */
  unpaid: ({ data }, month, check, rowId) => ({
    ...data,
    paychecks: editCheck(data.paychecks, month, check.id, { actual: check.actual, date: check.date }),
    budget: { ...data.budget, transactions: data.budget.transactions.filter((t) => t.id !== rowId) },
  }),

  /** A paycheck came in. With `guess`, its deposit is in Transactions already; otherwise it's added. */
  paid: ({ data }, month, checkId, { amount, date, account = '', guess = null, deposit, rowId }) => {
    const row = guess ? null : makeTransaction({ type: 'income', amount, date, account, description: deposit.description, category: deposit.category, id: rowId })
    return {
      ...data,
      paychecks: editCheck(data.paychecks, month, checkId, { actual: amount, date }),
      ...(row ? { budget: { ...data.budget, transactions: [...data.budget.transactions, row] } } : {}),
    }
  },

  /** Put a paycheck that came in into Transactions. */
  addPay: ({ data }, check, deposit, rowId) => {
    const row = makeTransaction({ type: 'income', amount: check.actual, date: check.date, ...deposit, id: rowId })
    return row ? inBudget(data, (b) => ({ ...b, transactions: [...b.transactions, row] })) : data
  },

  /** A bill was paid, and its payment is this transaction already. */
  paidBy: ({ data, today, now }, billId, rowId) => {
    const row = data.budget.transactions.find((t) => t.id === rowId)
    if (!row || row.billPayment) return data
    const pay = { amount: -row.amount, date: row.date, account: row.account }
    const next = payBillIn({ ...data, settings: { ...data.settings, moneySource: 'sheet' } }, billId, pay, today, now)
    const bill = next.bills.find((b) => b.id === billId)
    const payment = bill?.payments.at(-1)
    if (!payment || bill.payments.length === data.bills.find((b) => b.id === billId).payments.length) return data
    return { ...next, settings: data.settings, budget: { ...data.budget, transactions: data.budget.transactions.map((t) => (t.id === rowId ? { ...t, type: 'bill', billPayment: payment.id } : t)) } }
  },

  /** Put a bill payment that was marked paid into Transactions. */
  addBill: ({ data }, bill, payment) => inBudget(data, (b) => addBillPayment(b, bill, payment, b.categories.find((c) => c.id === bill.budgetCategory)?.name ?? '')),

  /** What your bank shows. The same as the planner's, or the first balance for this account: settled. */
  bank: ({ data, today }, month, accountId, bank) => {
    const shown = followTransactions(data.budget, today).accounts?.list.find((a) => a.id === accountId)
    if (!shown) return data
    if (shown.balance == null || noBalance(data.budget.accounts.list.find((a) => a.id === accountId))) return closeActions.useBank({ data, today }, month, accountId, bank)
    return inBudget(data, (b) => changeClose(b, month, (c) => ({ ...c, balances: { ...c.balances, [accountId]: { bank, on: today, ok: cents(shown.balance) === cents(bank) } } })))
  },

  /** Take your bank's number as the account's balance from today. */
  useBank: ({ data, today }, month, accountId, bank) => {
    const r = editAccount(data.budget, accountId, { balance: bank }, today)
    if (!r.budget) return data
    // $0 in an account that had no balance reads as no change there: it's a first balance all the same.
    const list = r.budget.accounts.list.map((a) => (a.id === accountId && a.balance == null ? { ...a, balance: bank, updatedOn: today, start: startNow(data.budget, a, bank, today) } : a))
    return { ...data, budget: changeClose(loansFollowAccounts({ ...r.budget, accounts: { ...r.budget.accounts, list } }, [accountId], today), month, (c) => ({ ...c, balances: { ...c.balances, [accountId]: { bank, on: today, ok: true } } })) }
  },

  /** Undo of the two above: the account and what was typed for it, as they were. */
  putBack: ({ data, today }, month, account, typed) =>
    inBudget(data, (b) => {
      const { [account.id]: _, ...balances } = b.closes?.[month]?.balances ?? {}
      const list = b.accounts.list.map((a) => (a.id === account.id ? account : a))
      return changeClose(loansFollowAccounts({ ...b, accounts: { ...b.accounts, list } }, [account.id], today), month, (c) => ({ ...c, balances: typed ? { ...balances, [account.id]: typed } : balances }))
    }),

  /** Type a balance again. */
  retype: ({ data }, month, accountId) =>
    inBudget(data, (b) =>
      changeClose(b, month, (c) => {
        const { [accountId]: _, ...balances } = c.balances ?? {}
        return { ...c, balances }
      }),
    ),

  close: ({ data, now }, month) => inBudget(data, (b) => changeClose(b, month, (c) => ({ ...c, closed: snapshot(b, month, now.toISOString()) }))),
  reopen: ({ data }, month) => inBudget(data, (b) => changeClose(b, month, (c) => ({ ...c, closed: null }))),
}
