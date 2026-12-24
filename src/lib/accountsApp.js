// Keeping accounts and balances in the app (Step 103): adding, changing and closing accounts, and
// the monthly check-in (design CK1) that updates every balance at once and records the month's
// net worth. Cards and loans hold what's owed, as a positive number (the same as the spreadsheet).

import { makeId } from './tasks'
import { daysBetween } from './dates'
import { followTransactions, startNow, startOf } from './accountBalances'

export const KINDS = [
  { group: 'cash', label: 'Cash or savings' },
  { group: 'cards', label: 'Credit card' },
  { group: 'investments', label: 'Investment or retirement' },
  { group: 'loans', label: 'Loan' },
]
export const CHECK_IN_DAYS = 30
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const round = (n) => Math.round(n * 100) / 100
/** What's owed is always a positive number; money you have can be below zero (overdrawn, Step 188). */
const signed = (group, n) => round(group === 'cards' || group === 'loans' ? Math.abs(n) : n)
const owed = (a) => a.group === 'cards' || a.group === 'loans'
const emptyAccounts = () => ({ totals: [], list: [], cardOfMonth: null })

/** "2026-12-14" → "Dec 2026" (the Net Worth Tracker's month labels). */
export const monthLabelOf = (dateKey) => `${MONTHS[Number(dateKey.slice(5, 7)) - 1]} ${dateKey.slice(0, 4)}`

function clean(fields, today) {
  const balance = Number(fields.balance)
  const limit = fields.limit === '' || fields.limit == null ? null : Number(fields.limit)
  const group = KINDS.some((k) => k.group === fields.group) ? fields.group : 'cash'
  return {
    name: String(fields.name ?? '').trim().slice(0, 80),
    institution: String(fields.institution ?? '').trim().slice(0, 80) || null,
    type: KINDS.find((k) => k.group === group).label,
    group,
    balance: Number.isFinite(balance) ? signed(group, balance) : 0,
    limit: group === 'cards' && Number.isFinite(limit) && limit > 0 ? round(limit) : null,
    updatedOn: today,
  }
}
const withUsed = (a) => ({ ...a, used: a.limit ? Math.round((a.balance / a.limit) * 100) : null, daysSince: 0, updated: null })

/** Add an account. Returns { budget } or { error }. */
export function addAccount(budget, fields, today) {
  const a = clean(fields, today)
  if (!a.name) return { error: 'Give the account a name.' }
  const accounts = budget.accounts ?? emptyAccounts()
  if (accounts.list.some((x) => !x.closed && x.name.toLowerCase() === a.name.toLowerCase())) return { error: `You already have an account called "${a.name}".` }
  const start = startNow(budget, a, a.balance, today)
  return { budget: { ...budget, accounts: { ...accounts, list: [...accounts.list, withUsed({ ...a, id: makeId(), closed: false, rewards: null, start })] } } }
}

/** Change an account. Returns { budget } or { error }. */
export function editAccount(budget, id, fields, today) {
  const accounts = budget.accounts
  const old = accounts?.list.find((x) => x.id === id)
  if (!old) return { error: 'That account is no longer there.' }
  const a = clean({ ...old, ...fields }, today)
  if (!a.name) return { error: 'Give the account a name.' }
  if (accounts.list.some((x) => x.id !== id && !x.closed && x.name.toLowerCase() === a.name.toLowerCase())) return { error: `You already have an account called "${a.name}".` }
  // Step 210: the form shows the balance with your transactions counted in; leaving that alone isn't a change.
  const shown = followTransactions(budget, today).accounts.list.find((x) => x.id === id).balance
  const changedBalance = a.balance !== (shown ?? 0) || a.group !== old.group
  // Transactions keep the name they were entered with, so a renamed account remembers its old one.
  const was = a.name.toLowerCase() === old.name.toLowerCase() ? old.was : [...new Set([...(old.was ?? []), old.name])].slice(-10)
  const named = { ...old, ...a, ...(was?.length ? { was } : {}) }
  const next = changedBalance
    ? withUsed({ ...named, updatedOn: today, start: startNow(budget, named, a.balance, today) })
    : withUsed({ ...named, balance: old.balance, updatedOn: old.updatedOn, start: old.start })
  return { budget: { ...budget, accounts: { ...accounts, list: accounts.list.map((x) => (x.id === id ? next : x)) } } }
}

/** Close (hide) an account or open it again. Its past check-ins stay in the net worth history. */
export const setClosed = (budget, id, closed) =>
  budget.accounts ? { ...budget, accounts: { ...budget.accounts, list: budget.accounts.list.map((x) => (x.id === id ? { ...x, closed } : x)) } } : budget

/** Own, owe and net worth of the open accounts. */
export function totalsOf(list) {
  let own = 0
  let owe = 0
  for (const a of list) {
    if (a.closed) continue
    if (owed(a)) owe += a.balance ?? 0
    else own += a.balance ?? 0
  }
  return { own: round(own), owe: round(owe), net: round(own - owe) }
}

/** Days since balances were last brought up to date (the newest check-in or change), or null. */
export function balancesAge(budget, today) {
  const dates = (budget.accounts?.list ?? []).filter((a) => !a.closed && a.updatedOn).map((a) => a.updatedOn)
  if (!dates.length) {
    // Copied from the spreadsheet only: go by the spreadsheet's own "days since updated".
    const ages = (budget.accounts?.list ?? []).filter((a) => !a.closed && a.daysSince != null).map((a) => a.daysSince)
    return ages.length ? Math.min(...ages) : null
  }
  return daysBetween(dates.sort().at(-1), today)
}

export const needsCheckIn = (budget, today) => {
  const age = balancesAge(budget, today)
  return (budget.accounts?.list ?? []).some((a) => !a.closed) && (age == null || age > CHECK_IN_DAYS)
}

/** Net worth right now, from the open accounts: { assets, liabilities, netWorth, ratio, assetItems, liabilityItems }. */
function netWorthOf(list) {
  const t = totalsOf(list)
  const items = (wantOwed) => list.filter((a) => !a.closed && owed(a) === wantOwed).map((a) => ({ name: a.name, amount: a.balance ?? 0 }))
  return {
    assets: t.own,
    liabilities: t.owe,
    netWorth: t.net,
    // Debt to assets, as a percentage.
    ratio: t.own ? Math.round((t.owe / t.own) * 100) : null,
    assetItems: items(false),
    liabilityItems: items(true),
  }
}
const noNetWorth = () => ({ assets: null, liabilities: null, netWorth: null, ratio: null, assetItems: [], liabilityItems: [], history: [] })

/**
 * Step 180: the net worth every page shows on App, always added up from your accounts as they are now
 * (before, some pages showed the last check-in). This month's line in the history follows it.
 */
export function liveNetWorth(budget, today) {
  const list = budget.accounts?.list ?? []
  if (!list.some((a) => !a.closed)) return budget.netWorth ?? null
  const now = netWorthOf(list)
  const nw = budget.netWorth ?? noNetWorth()
  const month = monthLabelOf(today)
  const history = nw.history.map((h, i) => {
    if (h.month !== month) return h
    const prev = nw.history[i - 1]
    return { ...h, assets: now.assets, liabilities: now.liabilities, netWorth: now.netWorth, change: prev ? round(now.netWorth - prev.netWorth) : null }
  })
  return { ...nw, ...now, history }
}

/**
 * The check-in: `values` is { [account id]: new balance } (accounts left out keep theirs, and go on
 * from where they last started). Every
 * open account counts as checked today, and the month's net worth is recorded (replacing an
 * earlier check-in in the same month).
 */
export function applyCheckIn(budget, values, today) {
  const accounts = budget.accounts
  if (!accounts) return budget
  const list = accounts.list.map((a) => {
    if (a.closed) return a
    const v = Number(values[a.id])
    if (a.id in values && Number.isFinite(v)) {
      const balance = signed(a.group, v)
      return withUsed({ ...a, balance, updatedOn: today, start: startNow(budget, a, balance, today) })
    }
    return withUsed({ ...a, updatedOn: today, start: startOf(budget, a) ?? startNow(budget, a, a.balance ?? 0, today) })
  })
  // Step 210: the month's record is what the accounts hold now, transactions counted in.
  const live = followTransactions({ ...budget, accounts: { ...accounts, list } }, today).accounts.list
  const t = totalsOf(live)
  const month = monthLabelOf(today)
  const nw = budget.netWorth ?? noNetWorth()
  const earlier = nw.history.filter((h) => h.month !== month)
  const prev = earlier.at(-1)
  const entry = { month, assets: t.own, liabilities: t.owe, netWorth: t.net, change: prev ? round(t.net - prev.netWorth) : null, checkIn: today }
  return {
    ...budget,
    accounts: { ...accounts, list },
    netWorth: {
      ...nw,
      ...netWorthOf(live),
      history: [...earlier, entry],
    },
  }
}

/** The check-in list: open accounts by group, with last balance. */
export function checkInGroups(budget) {
  const list = (budget.accounts?.list ?? []).filter((a) => !a.closed)
  return KINDS.map((k) => ({ ...k, accounts: list.filter((a) => a.group === k.group) })).filter((g) => g.accounts.length)
}

/** Net worth if the check-in were saved now (for the panel's live number). */
export function previewNet(budget, values) {
  const list = (budget.accounts?.list ?? []).map((a) => {
    const v = Number(values[a.id])
    return a.id in values && values[a.id] !== '' && Number.isFinite(v) ? { ...a, balance: signed(a.group, v) } : a
  })
  return totalsOf(list)
}
