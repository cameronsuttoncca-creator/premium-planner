// Entering money in the app (Step 102): adding, changing and deleting transactions, guessing a
// category from where you spent before, bills adding their payment when marked paid, and reading
// a bank's downloaded file of transactions (CSV).
//
// Money out is a negative amount, money in positive (the same as the spreadsheet's transactions).

import { bankLink } from './bankFeed/saved'
import { makeId } from './tasks'
import { parseCsv, parseDate, rowText, SKIPPED_SHOWN, TYPES } from './budget'
import { parseSignedAmount } from './money'
import { toDateKey } from './dates'

const round = (n) => Math.round(n * 100) / 100

// ---------- Adding, changing, deleting ----------

/** The quick-add kinds: Spent, Came in, Moved. */
export const KINDS = [
  { id: 'expense', label: 'Spent' },
  { id: 'income', label: 'Came in' },
  { id: 'transfer', label: 'Moved' },
]

/**
 * The signed amount for a kind: spending and bills are money out (negative). `back` is money
 * back on spending (a refund or a reimbursement, like a friend paying you back): it stays in its
 * category as a + amount and takes that much off the spending (Step 107).
 */
export function signedAmount(type, amount, back = false) {
  const a = Math.abs(Number(amount) || 0)
  return round(type === 'income' || (back && type !== 'income') ? a : -a)
}

/** Money back on spending: an expense or bill with a + amount. */
export const isMoneyBack = (t) => (t.type === 'expense' || t.type === 'bill') && t.amount > 0

/** The kinds of money moved between your own accounts (as your spreadsheet names them). */
export const TRANSFER_KINDS = ['Credit Card Payment', 'Account Transfer']

/**
 * What came in and went out, worked out the same way as the Budget and the Financial Dashboard:
 * in = income; out = spending and bills, less any money back. Transfers are left out.
 */
export function flowTotals(list) {
  let inC = 0
  let outC = 0
  for (const t of list) {
    const c = Math.round(t.amount * 100)
    if (t.type === 'income') inC += c
    else if (t.type === 'expense' || t.type === 'bill') outC -= c
  }
  return { moneyIn: inC / 100, moneyOut: outC / 100, back: round(list.filter(isMoneyBack).reduce((n, t) => n + t.amount, 0)) }
}

/**
 * Build a transaction from form fields { type, amount (positive), date, description, category,
 * account, notes }. Returns null if the amount isn't more than $0.
 */
export function makeTransaction(fields, origin = 'manual') {
  const amount = Math.abs(Number(fields.amount))
  if (!Number.isFinite(amount) || amount <= 0) return null
  const type = TYPES.includes(fields.type) ? fields.type : 'expense'
  return {
    date: fields.date || toDateKey(new Date()),
    description: String(fields.description ?? '').trim().slice(0, 120),
    category: type === 'transfer' ? String(fields.category ?? '').trim() : String(fields.category ?? '').trim().slice(0, 60),
    type,
    amount: signedAmount(type, amount, fields.back === true),
    account: String(fields.account ?? '').trim().slice(0, 60),
    notes: String(fields.notes ?? '').trim().slice(0, 300),
    toAccount: type === 'transfer' && fields.back !== true ? String(fields.toAccount ?? '').trim().slice(0, 60) : '',
    pairId: type === 'transfer' && typeof fields.pairId === 'string' ? fields.pairId : '',
    id: fields.id || makeId(),
    origin,
  }
}

/** Step 207: a spreadsheet row changed here is marked, so the next read of the spreadsheet leaves it alone. */
function markEdited(before, after) {
  const old = new Map(before.transactions.map((t) => [t.id, t]))
  return {
    ...after,
    transactions: after.transactions.map((t) => {
      if (t.origin !== 'sheet' || old.get(t.id) === t) return t
      // The other half of a move made from it isn't in the spreadsheet: it belongs to the app.
      return old.has(t.id) ? { ...t, edited: true } : { ...t, origin: 'manual' }
    }),
  }
}

/** Step 180: changing a transaction keeps what links it to a bank file or a bill payment. */
function keepLinks(before, after) {
  const old = new Map(before.transactions.filter((t) => t.bankText || t.billPayment || t.bankId).map((t) => [t.id, t]))
  if (!old.size) return after
  return {
    ...after,
    transactions: after.transactions.map((t) => {
      const was = old.get(t.id)
      if (!was || was === t) return t
      return { ...t, ...(was.bankText ? { bankText: was.bankText, bankDate: was.bankDate || was.date } : {}), ...(was.billPayment ? { billPayment: was.billPayment } : {}), ...bankLink(was) }
    }),
  }
}

// The phone's number pad.
/** Typing on the keypad: at most 2 numbers after the point and 7 before it. */
export function pressKey(text, key) {
  if (key === '⌫') return text.slice(0, -1)
  if (key === '.') return text.includes('.') ? text : `${text || '0'}.`
  const [whole, cents] = text.split('.')
  if (cents !== undefined && cents.length >= 2) return text
  if (cents === undefined && whole.length >= 7) return text
  return text === '0' ? key : text + key
}

// ---------- Moves entered once, saved as two linked rows (Step 116) ----------

/**
 * A move { amount, from, to, date, category, description, notes } → its two rows, like your
 * spreadsheet records them: "Transfer to <to>" (−) on the From account and "Transfer from <from>" (+)
 * on the To account. A description you typed is used on both. ids: [fromId, toId] to keep them.
 */
export function makeTransferPair(fields, ids = [], origin = 'manual') {
  const amount = Math.abs(Number(fields.amount))
  const from = String(fields.from ?? '').trim().slice(0, 60)
  const to = String(fields.to ?? '').trim().slice(0, 60)
  if (!Number.isFinite(amount) || amount <= 0 || !from || !to || from.toLowerCase() === to.toLowerCase()) return null
  const pairId = fields.pairId || makeId()
  const typed = String(fields.description ?? '').trim()
  const base = { type: 'transfer', amount, date: fields.date, category: fields.category || 'Account Transfer', notes: fields.notes, pairId }
  return [
    makeTransaction({ ...base, id: ids[0], account: from, toAccount: to, description: typed || `Transfer to ${to}` }, origin),
    makeTransaction({ ...base, id: ids[1], account: to, back: true, description: typed || `Transfer from ${from}` }, origin),
  ]
}

/** The two rows of a linked move, from side first ([row] if it isn't linked). */
export function pairOf(budget, tx) {
  if (!tx?.pairId) return [tx]
  const both = budget.transactions.filter((t) => t.pairId === tx.pairId)
  return both.sort((a, b) => a.amount - b.amount)
}

const isPairFields = (f) => f.type === 'transfer' && f.pair === true

export function addTransaction(budget, fields) {
  if (isPairFields(fields)) {
    const rows = makeTransferPair(fields)
    return rows ? { ...budget, transactions: [...budget.transactions, ...rows] } : budget
  }
  const t = makeTransaction(fields)
  return t ? { ...budget, transactions: [...budget.transactions, t] } : budget
}

/** Change one transaction (it keeps its id and where it came from). A linked move changes both rows. */
export const editTransaction = (budget, id, fields) => keepLinks(budget, markEdited(budget, changeTransaction(budget, id, fields)))

function changeTransaction(budget, id, fields) {
  const t = budget.transactions.find((x) => x.id === id)
  if (t?.pairId) {
    const [a, b] = pairOf(budget, t)
    if (isPairFields(fields)) {
      const rows = makeTransferPair({ ...fields, pairId: t.pairId }, [a.id, b?.id], t.origin)
      if (!rows) return budget
      const byId = new Map(rows.map((r) => [r.id, r]))
      return { ...budget, transactions: budget.transactions.map((x) => byId.get(x.id) ?? x) }
    }
    // No longer a move: this row changes, its other half goes.
    const other = a.id === id ? b : a
    const next = makeTransaction({ ...fields, id }, t.origin)
    if (!next) return budget
    return { ...budget, transactions: budget.transactions.filter((x) => x.id !== other?.id).map((x) => (x.id === id ? next : x)) }
  }
  if (t && isPairFields(fields)) {
    // Something else turned into a move: it becomes a linked pair (keeping its id on the From side).
    const rows = makeTransferPair(fields, [id], t.origin)
    if (!rows) return budget
    return { ...budget, transactions: budget.transactions.flatMap((x) => (x.id === id ? rows : [x])) }
  }
  return {
    ...budget,
    transactions: budget.transactions.map((t) => {
      if (t.id !== id) return t
      const next = makeTransaction({ ...t, back: t.amount > 0 && t.type !== 'income', ...fields, amount: fields.amount ?? Math.abs(t.amount), id }, t.origin)
      return next ?? t
    }),
  }
}

/** Delete a transaction (both rows of a linked move). */
export function deleteTransaction(budget, id) {
  const t = budget.transactions.find((x) => x.id === id)
  const goes = (x) => x.id === id || Boolean(t?.pairId && x.pairId === t.pairId)
  const next = { ...budget, transactions: budget.transactions.filter((x) => !goes(x)) }
  // Step 207: a spreadsheet row stays deleted when the spreadsheet is read again.
  const rows = budget.transactions.filter((x) => goes(x) && x.id.startsWith('sheet-')).map((x) => x.id)
  return rows.length ? { ...next, sheetDeleted: [...(budget.sheetDeleted ?? []), ...rows] } : next
}

// ---------- Guessing categories ----------

/** "AMAZON MKTPLACE #4421 SEATTLE" → "amazon mktplace seattle": ignore numbers, symbols and capitals. */
export function placeKey(description) {
  return String(description ?? '')
    .toLowerCase()
    .replace(/[0-9#*]+/g, ' ')
    .replace(/[^a-z& ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * The category (and account) last used for the same place, or for a place that starts with the
 * same words. Returns { category, account } or null.
 */
export function guessCategory(transactions, description) {
  const key = placeKey(description)
  if (!key) return null
  const places = lastUses(transactions)
  const said = (t) => ({ category: t.category, account: t.account })
  if (places.has(key)) return said(places.get(key))
  const first = key.split(' ').slice(0, 2).join(' ')
  if (first.length < 4) return null
  for (const [k, t] of places) if (k.startsWith(first)) return said(t)
  return null
}

// Step 216: each place's latest transaction, latest first, worked out once for a list. A bank file asks
// about hundreds of rows, and going through years of transactions for each one took seconds.
const usesOf = new WeakMap()
function lastUses(transactions) {
  let places = usesOf.get(transactions)
  if (places) return places
  places = new Map()
  for (let i = transactions.length - 1; i >= 0; i--) {
    const t = transactions[i]
    if (!t.category || t.type === 'transfer') continue
    const k = placeKey(t.description)
    if (!places.has(k)) places.set(k, t)
  }
  usesOf.set(transactions, places)
  return places
}

/** Categories for the quick-add chips: most used in the last 90 days first, then the rest of the plan's. */
export function categoryChoices(budget, type, today) {
  const since = shiftDate(today, -90)
  const wanted = type === 'income' ? (t) => t.amount > 0 : (t) => t.amount < 0
  const counts = new Map()
  for (const t of budget.transactions) {
    if (t.date < since || !t.category || t.type === 'transfer' || !wanted(t)) continue
    const k = t.category.toLowerCase()
    const c = counts.get(k) ?? { name: t.category, n: 0 }
    c.n++
    counts.set(k, c)
  }
  const used = [...counts.values()].sort((a, b) => b.n - a.n || a.name.localeCompare(b.name)).map((c) => c.name)
  const plan = type === 'income' ? ['Income'] : budget.categories.map((c) => c.name)
  const seen = new Set(used.map((n) => n.toLowerCase()))
  return [...used, ...plan.filter((n) => !seen.has(n.toLowerCase()) && seen.add(n.toLowerCase()))]
}

/** Every open account (from Accounts), then any other account used before, most recent first. */
export function accountChoices(budget) {
  const seen = new Map()
  for (const a of budget.accounts?.list ?? []) if (!a.closed && a.name && !seen.has(a.name.toLowerCase())) seen.set(a.name.toLowerCase(), a.name)
  for (let i = budget.transactions.length - 1; i >= 0; i--) {
    const a = budget.transactions[i].account
    if (a && !seen.has(a.toLowerCase())) seen.set(a.toLowerCase(), a)
  }
  return [...seen.values()]
}

/** Spending and bills that have no category yet ("need a category"). */
export const needsCategory = (list) => list.filter((t) => t.type !== 'transfer' && t.amount < 0 && !t.category)

function shiftDate(key, days) {
  const d = new Date(`${key}T12:00:00`)
  d.setDate(d.getDate() + days)
  return toDateKey(d)
}

// ---------- The Transactions page ----------

/** A list grouped by day, newest first: [{ date, total, items }]. */
export function byDay(list) {
  const days = new Map()
  for (const t of list) {
    if (!days.has(t.date)) days.set(t.date, [])
    days.get(t.date).push(t)
  }
  return [...days.entries()]
    .sort((a, b) => (a[0] < b[0] ? 1 : -1))
    .map(([date, items]) => ({ date, items: [...items].reverse(), total: round(items.reduce((n, t) => n + (t.type === 'transfer' ? 0 : t.amount), 0)) }))
}

// ---------- Bills add their payment ----------

/** The id of the transaction a bill payment adds (so Undo can find it). */
export const billTxId = (paymentId) => `bill-${paymentId}`

/** The transaction for a bill payment, or null if the bill has no amount. */
export function billTransaction(bill, payment, categoryName = '') {
  if (payment.amount == null || payment.amount <= 0) return null
  return makeTransaction(
    { type: 'bill', amount: payment.amount, date: payment.paidOn, description: bill.name, category: categoryName, account: payment.account ?? '', id: billTxId(payment.id) },
    'bill',
  )
}

// ---------- Bank files ----------

/** A file's heading row as one key, so a bank's layout can be remembered. */
export const headerKey = (header) => header.map((h) => String(h ?? '').trim().toLowerCase()).join('|')

/**
 * Find the heading row of a bank file and guess which column is which.
 * Returns { headerAt, header, map: { date, amount, out, in, description } } (−1 = none) or { error }.
 */
export function guessBankColumns(rows) {
  const norm = (c) => String(c ?? '').trim().toLowerCase()
  const headerAt = rows.slice(0, 15).findIndex((r) => r.some((c) => /date/.test(norm(c))) && r.some((c) => /amount|debit|credit|withdraw|deposit/.test(norm(c))))
  if (headerAt === -1) return { error: 'This file has no Date and Amount columns. Download your transactions from your bank as a CSV file and try again.' }
  const header = rows[headerAt].map((c) => String(c ?? '').trim())
  const h = header.map(norm)
  const find = (...tests) => {
    for (const test of tests) {
      const i = h.findIndex((x) => test.test(x))
      if (i !== -1) return i
    }
    return -1
  }
  const date = find(/^(transaction |trans\.? |posted |posting )?date$/, /date/)
  const amount = find(/^amount$/, /amount/)
  const out = amount === -1 ? find(/debit/, /withdraw/, /money out/) : -1
  const inn = amount === -1 ? find(/credit/, /deposit/, /money in/) : -1
  const description = find(/^description$/, /description|payee|merchant|name|memo|details/)
  return { headerAt, header, map: { date, amount, out, in: inn, description } }
}

/**
 * Read a bank file with a column map. `flip` is for banks that show spending as a positive amount
 * (credit cards). Returns { transactions, skipped } (amounts signed, no category yet).
 */
export function readBankRows(rows, headerAt, map, { account = '', flip = false } = {}) {
  const transactions = []
  let skipped = 0
  const skippedRows = []
  for (const r of rows.slice(headerAt + 1)) {
    if (r.every((c) => !String(c ?? '').trim())) continue
    const date = parseDate(r[map.date])
    let amount
    if (map.amount >= 0) amount = parseSignedAmount(r[map.amount]) * (flip ? -1 : 1)
    else {
      const o = parseSignedAmount(r[map.out] || '0')
      const i = parseSignedAmount(r[map.in] || '0')
      amount = (Number.isFinite(i) ? Math.abs(i) : 0) - (Number.isFinite(o) ? Math.abs(o) : 0)
    }
    if (!date || !Number.isFinite(amount) || amount === 0) {
      skipped++
      if (skippedRows.length < SKIPPED_SHOWN) skippedRows.push(rowText(r))
      continue
    }
    transactions.push({
      date,
      description: map.description >= 0 ? String(r[map.description] ?? '').trim().slice(0, 120) : '',
      category: '',
      type: amount > 0 ? 'income' : 'expense',
      amount: round(amount),
      account,
      notes: '',
    })
  }
  return { transactions, skipped, skippedRows }
}

/** Parse CSV text into rows (re-exported for the import screen). */
export const readCsv = (text) => parseCsv(String(text ?? ''))

// ---------- Step 157 (TR1): the side panel ----------

/**
 * A list's five figures: money in (income), spending (everyday expenses, before money back),
 * money back (refunds), bills, and kept (in minus spending minus bills plus money back).
 * Transfers are left out. Spending and bills are returned as positive amounts.
 */
export function monthFigures(list) {
  let inC = 0
  let spendC = 0
  let backC = 0
  let billC = 0
  for (const t of list) {
    const c = Math.round(t.amount * 100)
    if (t.type === 'income') inC += c
    else if (t.type === 'bill') billC -= c
    else if (t.type === 'expense') {
      if (c > 0) backC += c
      else spendC -= c
    }
  }
  return { moneyIn: inC / 100, spending: spendC / 100, moneyBack: backC / 100, bills: billC / 100, kept: (inC - spendC - billC + backC) / 100 }
}

/** The places where the most was spent (expenses and bills, money back taken off), biggest first. */
export function topPlaces(list, count = 3) {
  const places = new Map()
  for (const t of list) {
    if ((t.type !== 'expense' && t.type !== 'bill') || !t.description) continue
    const key = t.description.trim().toLowerCase()
    const p = places.get(key) ?? { name: t.description.trim(), cents: 0 }
    p.cents -= Math.round(t.amount * 100)
    places.set(key, p)
  }
  return [...places.values()]
    .filter((p) => p.cents > 0)
    .sort((a, b) => b.cents - a.cents || a.name.localeCompare(b.name))
    .slice(0, count)
    .map((p) => ({ name: p.name, amount: p.cents / 100 }))
}
