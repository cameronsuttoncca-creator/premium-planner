// Account balances follow your transactions (Step 210), when money is kept in the app.
//
// Each account keeps its starting point: the balance you last typed, the day, and which of that day's
// transactions were already in the app (`start: { balance, on, seen }`). The balance shown is that
// plus every transaction since. It's worked out each time and never saved, so changing or deleting a
// transaction, or syncing two devices, can't count anything twice.
//
// Only cash and cards follow. Loans grow by interest and investments move with the market, so those
// keep the balance from your check-in.

import { addDays, daysBetween, isValidDateKey, toDateKey } from './dates'
import { parseDate } from './budget'

const round = (n) => Math.round(n * 100) / 100
const lower = (s) => String(s ?? '').trim().toLowerCase()
const follows = (a) => a.group === 'cash' || a.group === 'cards'
/** The two halves of a move usually reach their accounts within three days (as in bankImport.js). */
const MOVE_DAYS = 3
/** Rows copied from a bank or the spreadsheet: on the day you typed a balance, it already had them. */
const COPIED = new Set(['bank', 'sheet'])

/** Every name an account's transactions may carry: its own, and the ones it had before a rename. */
const namesOf = (a) => [a.name, ...(a.was ?? [])].map(lower)

/** Clean a saved starting point, or null. */
export function normalizeStart(raw) {
  if (!raw || typeof raw !== 'object' || !Number.isFinite(raw.balance) || !isValidDateKey(raw.on)) return null
  return { balance: round(raw.balance), on: raw.on, seen: (Array.isArray(raw.seen) ? raw.seen : []).filter((x) => typeof x === 'string').slice(0, 500) }
}

/** The starting point for a balance typed now: what's already entered for today is part of it. */
export function startNow(budget, account, balance, today) {
  const names = new Set(namesOf(account))
  const seen = (budget.transactions ?? []).filter((t) => t.date === today && (names.has(lower(t.account)) || names.has(lower(t.toAccount)))).map((t) => t.id)
  return { balance: round(balance), on: today, seen }
}

/**
 * Where an account's balance starts from, or null when its day isn't known. Accounts from before
 * Step 210 have no `start`: theirs is the last check-in, or the day the spreadsheet was last updated.
 * Which of that day's transactions it had isn't known, so none of them are added (`seen` is null).
 */
export function startOf(budget, a) {
  if (a.start) return a.start
  let on = a.updatedOn ?? null
  if (!on && a.updated) on = parseDate(a.updated)
  if (!on && a.daysSince != null && budget.copiedAt) on = addDays(toDateKey(new Date(budget.copiedAt)), -a.daysSince)
  return isValidDateKey(on) ? { balance: a.balance ?? 0, on, seen: null } : null
}

/** Rows as { account, date, id, origin, amount }: a move typed as one row also reaches its To account. */
function halves(transactions) {
  const out = []
  const moves = transactions.filter((t) => t.type === 'transfer')
  for (const t of transactions) {
    if (t.account) out.push(t)
    if (t.type !== 'transfer' || !t.toAccount) continue
    const other = moves.some(
      (x) => x !== t && ((t.pairId && x.pairId === t.pairId) || (lower(x.account) === lower(t.toAccount) && round(x.amount + t.amount) === 0 && Math.abs(daysBetween(x.date, t.date)) <= MOVE_DAYS)),
    )
    if (!other) out.push({ ...t, account: t.toAccount, amount: -t.amount })
  }
  return out
}

/**
 * What the transactions since each account's starting point add up to: Map(account → { change, count, on }).
 * `change` is money in less money out.
 */
function movesSince(budget, today) {
  const out = new Map()
  const byName = new Map()
  const accounts = budget.accounts.list.filter((a) => !a.closed && follows(a))
  for (const a of accounts) {
    const start = startOf(budget, a)
    if (start) out.set(a, { start, seen: new Set(start.seen ?? []), cents: 0, count: 0 })
  }
  // An account's own name goes before one another account used to have.
  for (const a of accounts) if (!byName.has(lower(a.name))) byName.set(lower(a.name), a)
  for (const a of accounts) for (const n of a.was ?? []) if (!byName.has(lower(n))) byName.set(lower(n), a)
  const starts = [...out.values()].map((m) => m.start.on).sort()
  if (!starts.length) return out
  const recent = budget.transactions.filter((t) => t.date <= today && t.date >= addDays(starts[0], -MOVE_DAYS))
  for (const t of halves(recent)) {
    const m = out.get(byName.get(lower(t.account)))
    if (!m || t.date > today || t.date < m.start.on) continue
    if (t.date === m.start.on && (m.start.seen === null || m.seen.has(t.id) || COPIED.has(t.origin))) continue
    m.cents += Math.round(t.amount * 100)
    m.count++
  }
  return out
}

/** Each account's balance now, unrounded by display: a card you overpaid is below zero. */
export function balancesNow(budget, today) {
  const moves = budget?.accounts?.list && Array.isArray(budget.transactions) ? movesSince(budget, today) : new Map()
  return new Map(
    (budget?.accounts?.list ?? []).map((a) => {
      const m = moves.get(a)
      if (!m) return [a.id, { balance: a.balance, since: null }]
      const change = m.cents / 100
      // Cards hold what's owed, so spending (money out) makes them go up.
      const balance = m.count ? round(m.start.balance + (a.group === 'cards' ? -change : change)) : (a.balance ?? null)
      return [a.id, { balance, since: { count: m.count, change, from: m.start.balance, on: m.start.on } }]
    }),
  )
}

/**
 * The budget with every balance as it is now, for showing (never saved). A card paid past zero
 * shows $0 owed. `since` says how each one was worked out: { count, change, from, on }.
 */
export function followTransactions(budget, today) {
  if (!budget?.accounts?.list?.length) return budget
  const now = balancesNow(budget, today)
  const list = budget.accounts.list.map((a) => {
    const { balance, since } = now.get(a.id) ?? {}
    if (!since) return a
    const shown = a.group === 'cards' && balance != null ? Math.max(0, balance) : balance
    return { ...a, balance: shown, used: a.limit ? Math.round((shown / a.limit) * 100) : a.used, since }
  })
  return { ...budget, accounts: { ...budget.accounts, list } }
}
