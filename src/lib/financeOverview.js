// Numbers for the redesigned Other Financials page (Step 57, the "Command centre"): the falling
// debt balance month by month, the "Needs a look" list, goal counts, and cash on hand.
// Everything is worked out from what was read from the spreadsheet; nothing is saved.

import { formatMoney } from './money'
import { parseDate } from './budget'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const cents = (n) => Math.round(n * 100) / 100

/** "Jan 2027" (or "January 2027") → { year, month: 0-11 }, or null. */
export function parseMonth(text) {
  const m = /^([a-z]{3})[a-z]*\.?\s+(\d{4})$/i.exec((text ?? '').trim())
  if (!m) return null
  const month = MONTHS.findIndex((n) => n.toLowerCase() === m[1].toLowerCase())
  return month < 0 ? null : { year: Number(m[2]), month }
}

/** The month `i` months after `start` ({ year, month }), as "Jan 2027". */
export function monthAfter(start, i) {
  const n = start.year * 12 + start.month + i
  return `${MONTHS[n % 12]} ${Math.floor(n / 12)}`
}

/**
 * Plays the payoff plan forward a month at a time: each month every debt gets its interest
 * (rate ÷ 12) and its own payment, and whatever a paid-off debt no longer needs goes to the next
 * debt in priority order (that's how snowball and avalanche plans roll payments over).
 * Returns { months: [{ label, total }], paidOff: [{ name, month, label }] }, the total still owed at
 * the start of each month until it's all paid. null if there's nothing to pay, or the payments
 * never clear it (they don't cover the interest), or it takes longer than `maxMonths`.
 */
export function debtPayoff(debt, today, { maxMonths = 600 } = {}) {
  const list = (debt?.debts ?? []).filter((d) => d.balance > 0)
  if (!list.length) return null
  const start = parseMonth(debt.summary?.projectionStarts) ?? { year: Number(today.slice(0, 4)), month: Number(today.slice(5, 7)) - 1 }
  const order = [...list].sort((a, b) => (a.priority ?? 99) - (b.priority ?? 99))
  const left = order.map((d) => d.balance)
  const budget = order.reduce((sum, d) => sum + (d.payment ?? d.minimum ?? 0), 0)
  const months = []
  const paidOff = []
  for (let i = 0; i < maxMonths; i++) {
    const total = cents(left.reduce((a, b) => a + b, 0))
    if (total <= 0) return { months, paidOff }
    if (i === 12 && total >= months[0].total) return null // the payments don't cover the interest
    months.push({ label: monthAfter(start, i), total })
    order.forEach((d, k) => {
      if (left[k] > 0) left[k] = left[k] * (1 + (d.apr ?? 0) / 100 / 12)
    })
    let spare = budget
    order.forEach((d, k) => {
      const pay = Math.min(left[k], d.payment ?? d.minimum ?? 0, spare)
      left[k] -= pay
      spare -= pay
    })
    order.forEach((d, k) => {
      const pay = Math.min(left[k], spare)
      left[k] -= pay
      spare -= pay
    })
    order.forEach((d, k) => {
      if (left[k] < 0.005) {
        if (!paidOff.some((p) => p.name === d.name)) paidOff.push({ name: d.name, month: i, label: monthAfter(start, i) })
        left[k] = 0
      }
    })
  }
  return null
}

const GOAL_TONES = [
  [/behind|off track|overdue/i, 'behind'],
  [/not funded|no contributions|paused/i, 'not-funded'],
  [/complete|done|reached/i, 'reached'],
  [/on track|ahead/i, 'on-track'],
]

/** A goal's state: 'reached' | 'behind' | 'not-funded' | 'on-track' (from its status, else its numbers). */
export function goalState(goal) {
  const pct = goalPercent(goal)
  if (pct != null && pct >= 100) return 'reached'
  return GOAL_TONES.find(([re]) => re.test(goal.status ?? ''))?.[1] ?? 'on-track'
}

/** How far along a goal is, 0-100+, or null if it has no target. */
export function goalPercent(goal) {
  if (goal.percent != null) return goal.percent
  return goal.target ? Math.round(((goal.current ?? 0) / goal.target) * 100) : null
}

/** { behind, notFunded, reached, monthly } for the Goals hero (monthly: what's going in a month). */
export function goalCounts(goals) {
  const items = goals?.items ?? []
  const count = (state) => items.filter((g) => goalState(g) === state).length
  return {
    behind: count('behind'),
    notFunded: count('not-funded'),
    reached: count('reached'),
    monthly: cents(items.reduce((sum, g) => sum + (g.monthly ?? 0), 0)),
  }
}

/** Cash & savings accounts and what they add up to: { list, total }. */
export function cashOnHand(accounts) {
  const list = (accounts?.list ?? []).filter((a) => a.group === 'cash')
  return { list, total: cents(list.reduce((sum, a) => sum + (a.balance ?? 0), 0)) }
}

/**
 * The "Needs a look" list on the Overview: goals that are behind or have nothing going in, and
 * balances that haven't been updated for more than `staleDays` days. [{ id, title, detail, tone }]
 */
export function needsALook({ goals, accounts }, { staleDays = 14, formatMoney = String } = {}) {
  const out = []
  for (const g of goals?.items ?? []) {
    const state = goalState(g)
    if (state === 'behind') {
      const by = g.estimate || g.targetDate
      const parts = [g.needed != null && `needs ${formatMoney(g.needed)} a month`, g.target != null && `to reach ${formatMoney(g.target)}`, by && `by ${by}`]
      out.push({ id: `goal-${g.name}`, title: `${g.name} goal is behind`, detail: parts.filter(Boolean).join(' ') || 'behind schedule', tone: 'bad' })
    } else if (state === 'not-funded') {
      out.push({ id: `goal-${g.name}`, title: `${g.name} has no money going in`, detail: 'not funded yet', tone: 'warn' })
    }
  }
  for (const a of accounts?.list ?? []) {
    if (a.daysSince != null && a.daysSince > staleDays)
      out.push({ id: `acct-${a.name}`, title: `${a.name} balance`, detail: `not updated for ${a.daysSince} days`, tone: 'warn' })
  }
  return out
}

// ---------- The Accounts register (Step 58) ----------

export const ACCOUNT_GROUPS = [
  { id: 'cash', title: 'Cash & savings', filter: 'Cash' },
  { id: 'cards', title: 'Credit cards', filter: 'Cards', owed: true },
  { id: 'investments', title: 'Investments & retirement', filter: 'Investments' },
  { id: 'loans', title: 'Loans', filter: 'Loans', owed: true },
]
export const STALE_DAYS = 14
const isOwed = (a) => a.group === 'cards' || a.group === 'loans'
const total = (list) => cents(list.reduce((c, a) => c + (a.balance ?? 0), 0))

/** The totals strip: { cash, investments, cards, loans, own, owe, net } (cards and loans are what's owed). */
export function registerTotals(list) {
  const of = (g) => total(list.filter((a) => a.group === g))
  const t = { cash: of('cash'), investments: of('investments'), cards: of('cards'), loans: of('loans') }
  t.own = cents(t.cash + t.investments)
  t.owe = cents(t.cards + t.loans)
  t.net = cents(t.own - t.owe)
  return t
}

export const REGISTER_FILTERS = [
  { id: 'all', label: 'All' },
  ...ACCOUNT_GROUPS.map((g) => ({ id: g.id, label: g.filter })),
  { id: 'stale', label: 'Needs updating' },
]
const FILTER_TEST = { all: () => true, stale: (a) => a.daysSince != null && a.daysSince > STALE_DAYS }

/** Accounts that pass a filter chip and contain the search words (name, bank or type; any order, any case). */
export function filterAccounts(list, filter = 'all', search = '') {
  const words = search.toLowerCase().split(/\s+/).filter(Boolean)
  const test = FILTER_TEST[filter] ?? ((a) => a.group === filter)
  return list.filter((a) => {
    const text = [a.name, a.institution, a.type].filter(Boolean).join(' ').toLowerCase()
    return test(a) && words.every((w) => text.includes(w))
  })
}

/** How many accounts each chip would show: { all: 9, cash: 3, ... }. */
export const accountFilterCounts = (list) => Object.fromEntries(REGISTER_FILTERS.map((f) => [f.id, filterAccounts(list, f.id).length]))

/**
 * Sorts accounts within their group. key: 'order' (as in the spreadsheet, card of the month first),
 * 'name', 'balance' or 'updated' (days since); dir: 'asc' | 'desc'. Unknown balances/dates go last.
 */
export function sortAccounts(list, key = 'order', dir = 'asc', cardOfMonth = null) {
  const sign = dir === 'desc' ? -1 : 1
  const value = { name: (a) => a.name.toLowerCase(), balance: (a) => a.balance, updated: (a) => a.daysSince }[key]
  const indexed = list.map((a, i) => ({ a, i }))
  indexed.sort((x, y) => {
    if (!value) return (y.a.name === cardOfMonth) - (x.a.name === cardOfMonth) || x.i - y.i
    const vx = value(x.a)
    const vy = value(y.a)
    if (vx == null || vy == null) return (vx == null) - (vy == null) || x.i - y.i
    return (vx < vy ? -1 : vx > vy ? 1 : x.i - y.i) * sign
  })
  return indexed.map((x) => x.a)
}

/** The register's groups for the accounts shown: [{ ...group, rows, subtotal }] (empty groups left out). */
export const registerGroups = (list) =>
  ACCOUNT_GROUPS.map((g) => {
    const rows = list.filter((a) => a.group === g.id)
    return { ...g, rows, subtotal: total(rows) }
  }).filter((g) => g.rows.length)

export { isOwed }

// ---------- The Net worth tab: "the gap" (Step 59) ----------

const ordinal = (n) => {
  const s = n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'
  return `${n}${s}`
}
const wholeMoney = (n) => formatMoney(Math.abs(n), { whole: true })

/** The month own last passed owe (or owe passed own), from the tracker's history; null when it never did. */
export function gapCrossing(history = []) {
  let found = null
  for (let i = 1; i < history.length; i++) {
    const a = history[i - 1].netWorth
    const b = history[i].netWorth
    if (a == null || b == null) continue
    if (a < 0 && b >= 0) found = { index: i, month: history[i].month, ownPassedOwe: true }
    else if (a >= 0 && b < 0) found = { index: i, month: history[i].month, ownPassedOwe: false }
  }
  return found
}

/** Debt to assets in the first month of the history, for "was X% in Jan", or null. */
export function firstRatio(history = []) {
  if (history.length < 2) return null
  const f = history[0]
  if (!f.assets || f.liabilities == null) return null
  return { month: f.month, ratio: Math.round((f.liabilities / f.assets) * 100) }
}

/** How many month-ends in a row (ending with the latest) net worth went the same way, and which way. */
export function netWorthStreak(history = []) {
  const last = history.at(-1)?.change
  if (last == null || last === 0) return null
  const up = last > 0
  let n = 0
  for (let i = history.length - 1; i >= 0; i--) {
    const c = history[i].change
    if (c == null || c === 0 || c > 0 !== up) break
    n++
  }
  return { months: n, up }
}

/** The plain-English summary of the Net worth tab: a list of sentences, leaving out what doesn't apply. */
export function netWorthStory(nw) {
  if (!nw) return []
  const h = nw.history ?? []
  const last = h.at(-1)
  const prev = h.at(-2)
  const out = []
  if (last && prev && last.change != null) {
    const prevName = prev.month.replace(/\s+\d{4}$/, '')
    out.push(
      last.change === 0
        ? `Your net worth stayed the same as ${prevName}.`
        : `Your net worth is ${last.change > 0 ? 'up' : 'down'} ${wholeMoney(last.change)} from ${prevName}.`,
    )
    if (last.assets != null && prev.assets != null && last.liabilities != null && prev.liabilities != null) {
      const own = last.assets - prev.assets
      const owe = last.liabilities - prev.liabilities
      const ownPart = own === 0 ? `What you own stayed at ${wholeMoney(last.assets)}` : `What you own ${own > 0 ? 'grew' : 'fell'} by ${wholeMoney(own)} to ${wholeMoney(last.assets)}`
      const owePart = owe === 0 ? `what you owe stayed at ${wholeMoney(last.liabilities)}` : `what you owe ${owe < 0 ? 'came down' : 'went up'} by ${wholeMoney(owe)} to ${wholeMoney(last.liabilities)}`
      out.push(`${ownPart}, and ${owePart}.`)
    }
    const streak = netWorthStreak(h)
    if (streak && streak.months >= 2) out.push(`That's the ${ordinal(streak.months)} month in a row it went ${streak.up ? 'up' : 'down'}.`)
  }
  const biggest = (items, sum) => {
    const top = [...(items ?? [])].filter((i) => i.amount > 0).sort((a, b) => b.amount - a.amount)[0]
    return top && sum ? { name: top.name, share: Math.round((top.amount / sum) * 100) } : null
  }
  const own = biggest(nw.assetItems, nw.assets)
  const owe = biggest(nw.liabilityItems, nw.liabilities)
  if (own) out.push(`The biggest part of what you own is ${own.name} (${own.share}%).`)
  if (owe) out.push(`The biggest part of what you owe is ${owe.name} (${owe.share}%).`)
  if (nw.ratio != null && nw.assets > 0) {
    const perDollar = nw.liabilities / nw.assets
    out.push(`For every $1 you own, you owe ${perDollar < 1 ? `${Math.round(perDollar * 100)} cents` : formatMoney(perDollar)}.`)
  }
  return out
}

// ---------- The Savings tab: "where it came from" (Step 60) ----------

/**
 * Each savings balance split into what was already there in January, what you added this year,
 * and interest this year. "Already there" is worked out (balance − added − interest), because the
 * Savings Tracker doesn't hold it. `parts` are the non-negative pieces for the bar; when more came
 * out than went in, `added` is below zero and only what's left shows in the bar.
 * Returns { rows, totals } where totals has the same fields plus each part's share of the bar.
 */
export function savingsSplit(accounts = []) {
  const rows = accounts.map((a) => {
    const known = a.balance != null && (a.contributions != null || a.interest != null)
    const added = a.contributions ?? null
    const interest = a.interest ?? null
    const start = known ? cents(a.balance - (added ?? 0) - (interest ?? 0)) : null
    const parts = known ? { start: Math.max(0, start), added: Math.max(0, added ?? 0), interest: Math.max(0, interest ?? 0) } : null
    if (parts && parts.start + parts.added + parts.interest > a.balance && a.balance >= 0) {
      // More came out than went in: the bar can't show more than the balance, so the start shrinks to fit.
      parts.start = Math.max(0, cents(a.balance - parts.added - parts.interest))
    }
    return { name: a.name, goal: a.goal ?? null, balance: a.balance ?? null, start, added, interest, tookOut: added != null && added < 0, parts }
  })
  const sum = (key) => {
    const have = rows.filter((r) => r[key] != null)
    return have.length ? cents(have.reduce((c, r) => c + r[key], 0)) : null
  }
  const totals = { balance: sum('balance'), start: sum('start'), added: sum('added'), interest: sum('interest') }
  const bar = { start: Math.max(0, totals.start ?? 0), added: Math.max(0, totals.added ?? 0), interest: Math.max(0, totals.interest ?? 0) }
  const whole = bar.start + bar.added + bar.interest
  totals.parts = bar
  totals.shares = whole > 0 ? { start: Math.round((bar.start / whole) * 100), added: Math.round((bar.added / whole) * 100), interest: Math.round((bar.interest / whole) * 100) } : null
  return { rows, totals }
}

// ---------- The Goals tab: a board by status (Step 62) ----------

export const BOARD_COLUMNS = [
  { state: 'behind', title: 'Behind' },
  { state: 'not-funded', title: 'Not funded' },
  { state: 'on-track', title: 'On track' },
  { state: 'reached', title: 'Reached' },
]

/** The goals sorted into columns by status (from the Status column, or reached at 100%), keeping the sheet's order in each. */
export function goalBoard(goals) {
  const items = (goals?.items ?? []).map((g) => ({ ...g, state: goalState(g), pct: goalPercent(g) }))
  return BOARD_COLUMNS.map((c) => ({ ...c, goals: items.filter((g) => g.state === c.state) }))
}

// ---------- The Investments tab: an accordion (Step 63) ----------

const DAY_MS = 24 * 60 * 60 * 1000

/** Whole days from a sheet date ("11/02/2026" or "2026-11-02") to `today` ("YYYY-MM-DD"), or null. */
export function daysFrom(sheetDate, today) {
  const key = parseDate(sheetDate)
  if (!key || !today) return null
  const [y1, m1, d1] = key.split('-').map(Number)
  const [y2, m2, d2] = today.split('-').map(Number)
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / DAY_MS)
}

/**
 * Each investment account with its share of the total, its holdings, and how old its balance is.
 * `openFirst` is the name of the biggest account (the row that starts open).
 */
export function investmentRows(investments, today) {
  const accounts = investments?.accounts ?? []
  const holdings = investments?.holdings ?? []
  const total = investments?.total ?? accounts.reduce((s, a) => s + (a.balance ?? 0), 0)
  const rows = accounts.map((a) => {
    const days = daysFrom(a.updated, today)
    return {
      ...a,
      share: total > 0 && a.balance != null ? Math.round((a.balance / total) * 1000) / 10 : null,
      holdings: holdings.filter((h) => h.account === a.name),
      daysSince: days,
      stale: days != null && days > STALE_DAYS,
    }
  })
  const biggest = rows.filter((r) => r.balance != null).sort((a, b) => b.balance - a.balance)[0]
  const added = rows.some((r) => r.contributions != null) ? cents(rows.reduce((s, r) => s + (r.contributions ?? 0), 0)) : null
  return { rows, total, added, openFirst: biggest?.name ?? null }
}
