// Rules for the monthly budget.
//
// - Budget categories (Groceries, Storage, ...) are separate from task categories.
//   Each is in the "variable" or "fixed" group.
// - Plans: a planned amount per category per month ("2026-12"). A month with no plan
//   of its own uses the closest earlier month's plan, so a new month starts as a copy.
// - Transactions come from the spreadsheet's Transactions tab (a CSV download).
//   Expense and Bill entries are spending (money out is negative; a refund is positive
//   and reduces the total). Income entries are income. Transfers are ignored.
//   Each import replaces the previous one.

import { normalizeStoreRules } from './storeRules'
import { normalizeAmount, parseSignedAmount } from './money'

export { parseSignedAmount }
import { daysBetween, isValidDateKey } from './dates'
import { sheetIds } from './doubles'
import { makeId } from './tasks'
import { normalizeDebt, normalizeGoals, normalizeInvestments, normalizeNetWorth, normalizeReport, normalizeSavings } from './finance'
import { normalizeAccounts, normalizeAnnual, normalizeExpenses, normalizeIncome, normalizeInsights, normalizeOverview } from './moneyTabs'
import { normalizeMoneyPlans } from './moneyPlans'

export const NEAR_LIMIT = 0.85
export const GROUPS = [
  { id: 'variable', name: 'Variable' },
  { id: 'fixed', name: 'Fixed' },
]
export const TYPES = ['income', 'expense', 'bill', 'transfer']
const MAX_NAME = 40

const slug = (name) =>
  name
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')

const DEFAULTS = [
  ['variable', ['Online Shopping', 'Eating Out', 'Groceries', 'Gas', 'Tolls & Parking', 'Rideshare', 'Haircuts', 'Personal Care', 'Household Supplies', 'Entertainment', 'Travel', 'Gifts', 'Miscellaneous']],
  ['fixed', ['Housing & Phone', 'Storage', 'Utilities', 'Insurance', 'Subscriptions', 'Debt Payments']],
]

/** The starting budget categories (the same 19 as the spreadsheet). */
export function defaultBudgetCategories() {
  return DEFAULTS.flatMap(([group, names]) => names.map((name) => ({ id: slug(name), name, group })))
}

/** A spreadsheet link ({ id, title }) cleaned up, or null. */
function cleanSheetLink(link) {
  return link && typeof link.id === 'string' && SHEET_ID.test(link.id)
    ? { id: link.id, title: typeof link.title === 'string' ? link.title : '' }
    : null
}

export function emptyBudget() {
  return { categories: defaultBudgetCategories(), plans: {}, transactions: [], importedAt: null, copiedAt: null, bankMaps: {}, storeRules: [], moneyPlans: null, sheet: null, lastSheet: null, debt: null, savings: null, goals: null, netWorth: null, investments: null, report: null, accounts: null, overview: null, income: null, expenses: null, annual: null, insights: null }
}

const sameName = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase()
const isMonthKey = (m) => typeof m === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(m)

/** Add up amounts in cents (avoids 0.1 + 0.2 rounding errors). */
const sum = (list) => list.reduce((cents, a) => cents + Math.round((a ?? 0) * 100), 0) / 100

/** "2026-12" plus 1 → "2027-01". */
export function addMonths(month, n) {
  const [y, m] = month.split('-').map(Number)
  const d = new Date(y, m - 1 + n, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

export const monthOf = (dateKey) => dateKey.slice(0, 7)

// ---------- Cleaning saved data ----------

// Savings read before Step 114 don't say which year their monthly columns are for: use the year
// of the last spreadsheet read.
function withFlowsYear(savings, importedAt) {
  if (!savings || savings.flowsYear || typeof importedAt !== 'string') return savings
  const y = Number(importedAt.slice(0, 4))
  return Number.isInteger(y) && y > 2000 ? { ...savings, flowsYear: y } : savings
}

function normalizeTransaction(t) {
  if (!t || typeof t !== 'object' || !isValidDateKey(t.date) || !TYPES.includes(t.type)) return null
  const amount = Number(t.amount)
  if (!Number.isFinite(amount)) return null
  return {
    date: t.date,
    description: typeof t.description === 'string' ? t.description : '',
    category: typeof t.category === 'string' ? t.category.trim() : '',
    type: t.type,
    amount: Math.round(amount * 100) / 100,
    account: typeof t.account === 'string' ? t.account.trim() : '',
    notes: typeof t.notes === 'string' ? t.notes.trim() : '',
    // Step 114: where money moved out of this account went (Moved transactions only).
    toAccount: t.type === 'transfer' && amount < 0 && typeof t.toAccount === 'string' ? t.toAccount.trim().slice(0, 60) : '',
    // Step 116: the two rows of one move entered in the app share a pairId.
    pairId: t.type === 'transfer' && typeof t.pairId === 'string' ? t.pairId : '',
    // Step 102: every transaction has an id (so it can be changed or deleted) and says where it
    // came from: 'sheet' (read from the spreadsheet), 'manual' (added in the app), 'bank' (a bank
    // file) or 'bill' (a bill marked paid). Older ones are from the spreadsheet.
    id: typeof t.id === 'string' && t.id ? t.id : makeId(),
    origin: ORIGINS.includes(t.origin) ? t.origin : 'sheet',
    // Step 180: the bank's own words (and day, when it's another one), and the bill payment a bank row stands for (only when there are any).
    ...(typeof t.bankText === 'string' && t.bankText ? { bankText: t.bankText.slice(0, 120) } : {}),
    ...(t.bankText && isValidDateKey(t.bankDate) && t.bankDate !== t.date ? { bankDate: t.bankDate } : {}),
    ...(typeof t.billPayment === 'string' && t.billPayment ? { billPayment: t.billPayment } : {}),
    // Step 207: a spreadsheet row you changed in the app: reading the spreadsheet again leaves it alone.
    ...(t.edited === true && (t.origin ?? 'sheet') === 'sheet' ? { edited: true } : {}),
  }
}

export const ORIGINS = ['sheet', 'manual', 'bank', 'bill']

/** Step 102: remembered bank file layouts, by the file's heading row. */
function normalizeBankMaps(raw) {
  const out = {}
  const col = (v) => (Number.isInteger(v) && v >= 0 && v < 100 ? v : -1)
  for (const [key, m] of Object.entries(raw && typeof raw === 'object' ? raw : {})) {
    if (!m || typeof m !== 'object' || typeof key !== 'string' || key.length > 2000) continue
    out[key] = {
      name: typeof m.name === 'string' ? m.name.trim().slice(0, 60) : '',
      date: col(m.date),
      amount: col(m.amount),
      out: col(m.out),
      in: col(m.in),
      description: col(m.description),
      account: typeof m.account === 'string' ? m.account.trim().slice(0, 60) : '',
      flip: m.flip === true,
    }
  }
  return out
}

/** Check and clean saved budget data. Data from before budgets existed gets the defaults. */
export function normalizeBudget(raw) {
  if (!raw || typeof raw !== 'object') return emptyBudget()
  const categories = []
  const ids = new Set()
  for (const c of Array.isArray(raw.categories) ? raw.categories : []) {
    if (!c || typeof c.id !== 'string' || typeof c.name !== 'string' || !c.name.trim() || ids.has(c.id)) continue
    ids.add(c.id)
    const was = (Array.isArray(c.was) ? c.was : []).filter((n) => typeof n === 'string' && n.trim()).slice(-10)
    categories.push({ id: c.id, name: c.name.trim().slice(0, MAX_NAME), group: c.group === 'fixed' ? 'fixed' : 'variable', ...(was.length ? { was } : {}) })
  }
  const plans = {}
  for (const [month, plan] of Object.entries(raw.plans && typeof raw.plans === 'object' ? raw.plans : {})) {
    if (!isMonthKey(month) || !plan || typeof plan !== 'object') continue
    plans[month] = {}
    for (const [id, amount] of Object.entries(plan)) {
      const clean = normalizeAmount(amount)
      if (ids.has(id) && clean != null) plans[month][id] = clean
    }
  }
  const chargesOk = normalizeChargesOk(raw.chargesOk)
  const sheetDeleted = [...new Set((Array.isArray(raw.sheetDeleted) ? raw.sheetDeleted : []).filter((x) => typeof x === 'string' && x))].slice(-2000)
  return {
    categories: Array.isArray(raw.categories) ? categories : defaultBudgetCategories(),
    plans,
    transactions: (Array.isArray(raw.transactions) ? raw.transactions : []).map(normalizeTransaction).filter(Boolean),
    // Step 207: spreadsheet rows you deleted in the app, so the next read doesn't bring them back.
    ...(sheetDeleted.length ? { sheetDeleted } : {}),
    // Step 212: charge alerts you've dealt with (lib/chargeAlerts.js).
    ...(chargesOk.length ? { chargesOk } : {}),
    importedAt: typeof raw.importedAt === 'string' ? raw.importedAt : null,
    bankMaps: normalizeBankMaps(raw.bankMaps),
    // Step 127: store rules ("Kroger → Groceries, Card A"), see lib/storeRules.js.
    storeRules: normalizeStoreRules(raw.storeRules),
    moneyPlans: normalizeMoneyPlans(raw.moneyPlans),
    // Step 101: when everything was last copied from the spreadsheet ("Copy from spreadsheet").
    copiedAt: typeof raw.copiedAt === 'string' ? raw.copiedAt : null,
    // The linked Google spreadsheet ({ id, title }), or null.
    sheet: cleanSheetLink(raw.sheet),
    // Step 108.3: the last spreadsheet that was linked, kept after unlinking so it can be reconnected in one tap.
    lastSheet: cleanSheetLink(raw.lastSheet) ?? cleanSheetLink(raw.sheet),
    // From the spreadsheet's Debt Payoff Planner, Savings Tracker, Financial Goals and
    // Net Worth Tracker tabs (null until read).
    debt: normalizeDebt(raw.debt),
    savings: withFlowsYear(normalizeSavings(raw.savings), raw.importedAt),
    goals: normalizeGoals(raw.goals),
    netWorth: normalizeNetWorth(raw.netWorth),
    // From the Investment Tracker and Monthly Reports tabs (null until read).
    investments: normalizeInvestments(raw.investments),
    report: normalizeReport(raw.report),
    // From the Account Balances, Financial Overview, Income Tracker, Expense Tracker,
    // Annual Financial Summary and Main Dashboard tabs (null until read).
    accounts: normalizeAccounts(raw.accounts),
    overview: normalizeOverview(raw.overview),
    income: normalizeIncome(raw.income),
    expenses: normalizeExpenses(raw.expenses),
    annual: normalizeAnnual(raw.annual),
    insights: normalizeInsights(raw.insights),
  }
}

// ---------- Plans ----------

/** The charge alerts you've dealt with (Step 212): the last 500 ids. */
export function normalizeChargesOk(raw) {
  return [...new Set((Array.isArray(raw) ? raw : []).filter((x) => typeof x === 'string' && x && x.length < 300))].slice(-500)
}

/** The plan used for a month: its own, or a copy of the closest earlier month's. */
export function planFor(budget, month) {
  if (budget.plans[month]) return budget.plans[month]
  const earlier = Object.keys(budget.plans)
    .filter((m) => m < month)
    .sort()
  return earlier.length ? budget.plans[earlier[earlier.length - 1]] : {}
}

/**
 * Set one category's planned amount for a month (null clears it). Later months without a plan of their
 * own follow along, but (Step 194) changing a month that's over leaves the months after it as they were.
 */
export function setPlanned(budget, month, categoryId, amount, thisMonth = null) {
  const after = addMonths(month, 1)
  const keep = thisMonth && month < thisMonth && !budget.plans[after] ? { [after]: planFor(budget, after) } : {}
  const plan = { ...planFor(budget, month) }
  const clean = normalizeAmount(amount)
  if (clean == null) delete plan[categoryId]
  else plan[categoryId] = clean
  return { ...budget, plans: { ...budget.plans, ...keep, [month]: plan } }
}

// ---------- Categories ----------

/** Returns { budget } or { error }. */
export function addBudgetCategory(budget, { name, group }) {
  const clean = (name ?? '').trim().slice(0, MAX_NAME)
  if (!clean) return { error: 'Type a name for the category.' }
  if (budget.categories.some((c) => sameName(c.name, clean))) return { error: 'There is already a category with that name.' }
  let id = slug(clean) || 'category'
  while (budget.categories.some((c) => c.id === id)) id += '-2'
  const category = { id, name: clean, group: group === 'fixed' ? 'fixed' : 'variable' }
  return { budget: { ...budget, categories: [...budget.categories, category] } }
}

/** Returns { budget } or { error }. */
export function editBudgetCategory(budget, id, { name, group }) {
  const clean = (name ?? '').trim().slice(0, MAX_NAME)
  if (!clean) return { error: 'Type a name for the category.' }
  if (budget.categories.some((c) => c.id !== id && sameName(c.name, clean))) {
    return { error: 'There is already a category with that name.' }
  }
  const old = budget.categories.find((c) => c.id === id)
  const renamed = old && old.name !== clean
  const was = renamed ? [...(old.was ?? []), old.name].filter((n, i, all) => !sameName(n, clean) && all.findIndex((x) => sameName(x, n)) === i) : old?.was
  const categories = budget.categories.map((c) => {
    if (c.id !== id) return c
    const next = { ...c, name: clean, group: group === 'fixed' ? 'fixed' : 'variable', was: was?.slice(-10) }
    if (!next.was?.length) delete next.was
    return next
  })
  if (!renamed) return { budget: { ...budget, categories } }
  // Step 188: transactions and store rules hold the category's name, so a new name goes to them too.
  const move = (x) => (sameName(x.category ?? '', old.name) && x.type !== 'transfer' ? { ...x, category: clean } : x)
  return { budget: { ...budget, categories, transactions: budget.transactions.map(move), storeRules: (budget.storeRules ?? []).map(move) } }
}

/**
 * Step 188: the spreadsheet still says a category's old name after you rename it in the app. Rows read
 * from it get the new one, unless a category has that old name again.
 */
function withNewNames(rows, categories) {
  const to = new Map(categories.flatMap((c) => (c.was ?? []).map((n) => [n.toLowerCase(), c.name])))
  for (const c of categories) to.delete(c.name.toLowerCase())
  if (!to.size) return rows
  return rows.map((t) => {
    const name = t.type === 'transfer' ? null : to.get((t.category ?? '').toLowerCase())
    return name ? { ...t, category: name } : t
  })
}

/** Remove a category and its planned amounts. Its spending then shows as "Unbudgeted". */
export function deleteBudgetCategory(budget, id) {
  const plans = {}
  for (const [month, plan] of Object.entries(budget.plans)) {
    const { [id]: _removed, ...rest } = plan
    plans[month] = rest
  }
  return { ...budget, categories: budget.categories.filter((c) => c.id !== id), plans }
}

// ---------- The month at a glance ----------

const isSpending = (t) => t.type === 'expense' || t.type === 'bill'

/** Spending per category name (lower case) in a month: { name: dollars }. */
function spendingByName(transactions, month) {
  const cents = new Map()
  for (const t of transactions) {
    if (!isSpending(t) || monthOf(t.date) !== month) continue
    const key = t.category.toLowerCase()
    cents.set(key, (cents.get(key) ?? 0) - Math.round(t.amount * 100))
  }
  return cents
}

/**
 * On track / Near limit (85%+) / Over / Unbudgeted (spending with nothing planned).
 * Fixed costs are expected to be used in full, so they are never "Near limit".
 */
export function statusOf(planned, spent, group) {
  if (!planned) return spent > 0 ? 'unbudgeted' : null
  if (spent > planned) return 'over'
  if (group !== 'fixed' && spent >= planned * NEAR_LIMIT) return 'near'
  return 'ok'
}

export const STATUS_LABELS = { ok: 'On track', near: 'Near limit', over: 'Over', unbudgeted: 'Unbudgeted' }

/**
 * Everything the Budget page shows for a month:
 * { month, groups: [{ id, name, rows }], unbudgeted: rows, planned, spent, remaining, income, net, hasData }
 * Each row: { id, name, group, planned, spent, remaining, lastMonth, status, percent }
 */
export function budgetMonth(budget, month) {
  const plan = planFor(budget, month)
  const now = spendingByName(budget.transactions, month)
  const before = spendingByName(budget.transactions, addMonths(month, -1))
  const known = new Set()

  // `key` is given for spending with no category (shown as "No category" but stored as "").
  const makeRow = ({ id, name, group, key: given }, planned) => {
    const key = given ?? name.toLowerCase()
    known.add(key)
    const spent = (now.get(key) ?? 0) / 100
    return {
      id,
      name,
      group,
      planned,
      spent,
      remaining: sum([planned ?? 0, -spent]),
      lastMonth: (before.get(key) ?? 0) / 100,
      status: statusOf(planned, spent, group),
      percent: planned ? Math.round((spent / planned) * 100) : null,
    }
  }

  const groups = GROUPS.map((g) => ({
    ...g,
    rows: budget.categories.filter((c) => c.group === g.id).map((c) => makeRow(c, plan[c.id] ?? null)),
  }))

  // Spending in categories the budget doesn't have (keeps the spreadsheet's spelling).
  const names = new Map()
  for (const t of budget.transactions) {
    if (isSpending(t) && monthOf(t.date) === month && !names.has(t.category.toLowerCase())) names.set(t.category.toLowerCase(), t.category)
  }
  const unbudgeted = [...names.entries()]
    .filter(([key]) => !known.has(key) && (now.get(key) ?? 0) !== 0)
    .map(([key, name]) => makeRow({ id: `unbudgeted:${key}`, name: name || 'No category', group: null, key }, null))
    .sort((a, b) => b.spent - a.spent)

  const allRows = [...groups.flatMap((g) => g.rows), ...unbudgeted]
  const planned = sum(allRows.map((r) => r.planned))
  const spent = sum(allRows.map((r) => r.spent))
  const income = sum(budget.transactions.filter((t) => t.type === 'income' && monthOf(t.date) === month).map((t) => t.amount))
  return {
    month,
    groups,
    unbudgeted,
    planned,
    spent,
    remaining: sum([planned, -spent]),
    income,
    net: sum([income, -spent]),
    percent: planned ? Math.round((spent / planned) * 100) : null,
    hasData: budget.transactions.some((t) => monthOf(t.date) === month),
  }
}

/** Categories needing attention this month (Over first, then Near limit). */
export function budgetAlerts(summary) {
  const rows = [...summary.groups.flatMap((g) => g.rows), ...summary.unbudgeted]
  const rank = { over: 0, unbudgeted: 1, near: 2 }
  return rows.filter((r) => r.status in rank).sort((a, b) => rank[a.status] - rank[b.status] || b.spent - a.spent)
}

// ---------- The Transactions list (Step 45) ----------

/** The Transactions tab's filters with nothing chosen. */
export const NO_FILTERS = { query: '', category: '', account: '', type: '' }

export const TYPE_LABELS = { income: 'Income', expense: 'Expense', bill: 'Bill', transfer: 'Transfer' }

/** A month's transactions, newest first (same-day ones keep the spreadsheet's order). */
export function monthTransactions(budget, month) {
  return budget.transactions
    .map((t, i) => ({ ...t, key: `${t.date}:${i}` }))
    .filter((t) => monthOf(t.date) === month)
    .sort((a, b) => (a.date === b.date ? 0 : a.date < b.date ? 1 : -1))
}

/** The categories and accounts used in a list, A to Z, for the filter menus. */
export function transactionChoices(list) {
  const uniq = (key) => {
    const seen = new Map()
    for (const t of list) if (t[key] && !seen.has(t[key].toLowerCase())) seen.set(t[key].toLowerCase(), t[key])
    return [...seen.values()].sort((a, b) => a.localeCompare(b))
  }
  return { categories: uniq('category'), accounts: uniq('account') }
}

/**
 * Narrow a list. filters: { query, category, account, type }; empty ones are ignored.
 * Category and account match whole names (capitals ignored); the search looks in the
 * description, category, account and notes.
 */
export function filterTransactions(list, { query = '', category = '', account = '', type = '' } = {}) {
  const q = query.trim().toLowerCase()
  const same = (a, b) => a.toLowerCase() === b.toLowerCase()
  return list.filter(
    (t) =>
      (!category || same(t.category, category)) &&
      (!account || same(t.account ?? '', account)) &&
      (!type || t.type === type) &&
      (!q || [t.description, t.category, t.account, t.notes].some((v) => (v ?? '').toLowerCase().includes(q))),
  )
}

/**
 * { count, moneyIn, moneyOut } (money out as a positive number). Step 194: moves between your own
 * accounts are neither, and a refund takes money out down, as everywhere else.
 */
export function transactionTotals(list) {
  let inCents = 0
  let outCents = 0
  for (const t of list) {
    const c = Math.round(t.amount * 100)
    if (t.type === 'transfer') continue
    if (t.type === 'income' || (c > 0 && !isSpending(t))) inCents += c
    else outCents -= c
  }
  return { count: list.length, moneyIn: inCents / 100, moneyOut: outCents / 100 }
}

// ---------- Importing the Transactions tab (CSV) ----------

/** Split CSV text into rows of cells (handles quotes, commas and line breaks inside quotes). */
export function parseCsv(text) {
  const rows = []
  let row = []
  let cell = ''
  let quoted = false
  const src = text.replace(/^\uFEFF/, '')
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') {
        cell += '"'
        i++
      } else if (ch === '"') quoted = false
      else cell += ch
    } else if (ch === '"') quoted = true
    else if (ch === ',') {
      row.push(cell)
      cell = ''
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
    } else cell += ch
  }
  if (cell !== '' || row.length) {
    row.push(cell)
    rows.push(row)
  }
  return rows
}


/** "12/02/2026" or "2026-12-02" → "2026-12-02"; null if not a date. */
export function parseDate(text) {
  // Step 207: a time after the date is ignored.
  const s = String(text ?? '').trim().replace(/[T ]\d{1,2}:\d{2}.*$/i, '')
  const monthNo = (name) => 1 + ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'].indexOf(name.slice(0, 3).toLowerCase())
  let y, m, d
  let match = s.match(/^(\d{1,2})([/-])(\d{1,2})\2(\d{4}|\d{2})$/)
  if (match) [, m, , d, y] = match
  else if ((match = s.match(/^(\d{4})([/-])(\d{1,2})\2(\d{1,2})$/))) [, y, , m, d] = match
  else if ((match = s.match(/^([a-z]{3,9})\.? (\d{1,2}),? (\d{4})$/i))) [, m, d, y] = match
  else if ((match = s.match(/^(\d{1,2})[ -]([a-z]{3,9})\.?,?[ -](\d{4}|\d{2})$/i))) [, d, m, y] = match
  else return null
  if (y.length === 2) y = `20${y}`
  if (/[a-z]/i.test(m)) m = monthNo(m)
  const key = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
  return isValidDateKey(key) ? key : null
}

/**
 * Read a CSV download of the Transactions tab.
 * Returns { transactions, skipped, from, to } or { error }.
 * The header row (Date, Category, Amount, ...) can be anywhere near the top.
 * The type (Income / Expense / Bill / Transfer) is the "Type" column, or whichever
 * column holds those words (your spreadsheet heads it "Income").
 */
export function parseTransactionsCsv(text) {
  return parseTransactionRows(parseCsv(String(text ?? '')), 'csv')
}

/** How many of the rows that couldn't be read are shown, and one of them as a line of text (Step 207). */
export const SKIPPED_SHOWN = 20
export const rowText = (r) => r.map((c) => String(c ?? '').trim()).filter(Boolean).join(' · ').slice(0, 160)

/**
 * Read transactions from rows of cells (a CSV file, or the Transactions tab read
 * straight from Google Sheets). Returns { transactions, skipped, from, to } or { error }.
 */
export function parseTransactionRows(rows, source = 'csv') {
  const norm = (c) => String(c ?? '').trim().toLowerCase()
  const headerAt = rows.findIndex((r) => {
    const cells = r.map(norm)
    return cells.includes('date') && cells.includes('category') && cells.includes('amount')
  })
  if (headerAt === -1) {
    return {
      error:
        source === 'sheet'
          ? 'The Transactions tab has no Date, Category and Amount columns. Check the column headings in your spreadsheet.'
          : 'This file has no Date, Category and Amount columns. Download the Transactions tab as a CSV file and try again.',
    }
  }
  const header = rows[headerAt].map(norm)
  const body = rows.slice(headerAt + 1)
  const col = (name) => header.indexOf(name)
  let typeCol = col('type')
  if (typeCol === -1) {
    // The column where most filled-in cells are Income / Expense / Bill / Transfer.
    let best = -1
    header.forEach((_, i) => {
      const filled = body.map((r) => norm(r[i])).filter(Boolean)
      const hits = filled.filter((v) => TYPES.includes(v)).length
      if (filled.length && hits / filled.length > 0.5 && (best === -1 || hits > best.hits)) best = { i, hits }
    })
    typeCol = best === -1 ? -1 : best.i
  }
  if (typeCol === -1) return { error: `${source === 'sheet' ? 'The Transactions tab' : 'This file'} has no column saying Income, Expense, Bill or Transfer.` }

  const transactions = []
  let skipped = 0
  const skippedRows = []
  for (const r of body) {
    if (r.every((c) => !String(c).trim())) continue
    const date = parseDate(r[col('date')])
    const amount = parseSignedAmount(r[col('amount')])
    const type = norm(r[typeCol])
    if (!date || !Number.isFinite(amount) || !TYPES.includes(type)) {
      skipped++
      if (skippedRows.length < SKIPPED_SHOWN) skippedRows.push(rowText(r))
      continue
    }
    transactions.push({
      date,
      description: col('description') === -1 ? '' : String(r[col('description')] ?? '').trim(),
      category: String(r[col('category')] ?? '').trim(),
      type,
      amount,
      account: col('account') === -1 ? '' : String(r[col('account')] ?? '').trim(),
      notes: col('notes') === -1 ? '' : String(r[col('notes')] ?? '').trim(),
    })
  }
  if (transactions.length === 0) return { error: `No transactions were found in ${source === 'sheet' ? 'the Transactions tab' : 'this file'}.` }
  const dates = transactions.map((t) => t.date).sort()
  return { transactions, skipped, skippedRows, from: dates[0], to: dates[dates.length - 1] }
}

/**
 * Replace the spreadsheet's transactions with a new read or import. Step 102: ones added in the
 * app (typed, from a bank file or from a paid bill) are kept.
 */
export function replaceTransactions(budget, transactions, now = new Date()) {
  const kept = budget.transactions.filter(inApp)
  return { ...budget, transactions: [...sheetRows(budget, transactions), ...kept], importedAt: now.toISOString() }
}
const inApp = (t) => Boolean(t.origin) && t.origin !== 'sheet'

/**
 * The rows just read from the spreadsheet, as the app keeps them. Step 207: one you changed in the app
 * stays changed and one you deleted stays out, and what you added in the app isn't added a second time.
 * If the row itself changes in the spreadsheet, it counts as a new row.
 */
function sheetRows(budget, rows) {
  const deleted = new Set(budget.sheetDeleted ?? [])
  const had = new Map(budget.transactions.filter((t) => !inApp(t)).map((t) => [t.id, t]))
  // Step 186: the same row gets the same id on every device, so syncing can't double the list.
  const read = withNewNames(sheetIds(rows), budget.categories)
    .filter((t) => !deleted.has(t.id))
    .map((t) => {
      const old = had.get(t.id)
      if (old?.edited) return old
      const { bankText, bankDate, billPayment } = old ?? {}
      return { ...t, origin: 'sheet', ...(bankText ? { bankText } : {}), ...(bankDate ? { bankDate } : {}), ...(billPayment ? { billPayment } : {}) }
    })
  const twins = alreadyInApp(read, budget.transactions.filter(inApp))
  return twins.size ? read.filter((t) => !twins.has(t.id)) : read
}

const BILL_DAYS_APART = 5
const words = (s) => new Set(String(s ?? '').toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !/^\d+$/.test(w)))
/** Spreadsheet rows that are something you also added in the app (one for one): a bill you marked paid, or the same purchase on the same day. */
function alreadyInApp(read, own) {
  const out = new Set()
  if (!own.length) return out
  const byAmount = new Map()
  for (const t of read) byAmount.set(t.amount, [...(byAmount.get(t.amount) ?? []), t])
  for (const mine of own) {
    const days = mine.origin === 'bill' ? BILL_DAYS_APART : 0
    const mineWords = [...words(mine.description), ...words(mine.bankText)]
    const apart = (t) => Math.abs(daysBetween(t.date, mine.date))
    const match = (byAmount.get(mine.amount) ?? [])
      .filter((t) => !out.has(t.id) && !t.billPayment && (t.type === 'transfer') === (mine.type === 'transfer') && apart(t) <= days && mineWords.some((w) => words(t.description).has(w)))
      .sort((a, b) => apart(a) - apart(b))[0]
    if (match) out.add(match.id)
  }
  return out
}

// ---------- The live Google Sheets connection ----------

const SHEET_ID = /^[A-Za-z0-9_-]{20,100}$/
export const SHEET_TAB = 'Transactions'

/** The spreadsheet ID from a pasted link (…/spreadsheets/d/<id>/edit…) or a bare ID; null if neither. */
export function parseSheetLink(text) {
  const s = String(text ?? '').trim()
  const m = s.match(/\/spreadsheets\/d\/([A-Za-z0-9_-]+)/)
  const id = m ? m[1] : s
  return SHEET_ID.test(id) ? id : null
}

// Step 102: compares a fresh read with the spreadsheet's transactions already kept (ignoring their
// ids, and the ones added in the app).
const plainTx = ({ date, description, category, type, amount, account, notes }) => ({ date, description, category, type, amount, account, notes })
export function sameTransactions(rows, current, categories = [], sheetDeleted = []) {
  const read = sheetRows({ transactions: current, categories, sheetDeleted }, rows)
  const fromSheet = current.filter((t) => !t.origin || t.origin === 'sheet')
  return read.length === fromSheet.length && JSON.stringify(read.map(plainTx)) === JSON.stringify(fromSheet.map(plainTx))
}

/** Link a spreadsheet and bring in its transactions. */
export function connectSheet(budget, sheet, transactions, now = new Date()) {
  const link = { id: sheet.id, title: sheet.title ?? '' }
  // Linking it afresh starts from the spreadsheet as it is: rows deleted in the app come back.
  return { ...replaceTransactions({ ...budget, sheetDeleted: [] }, transactions, now), sheet: link, lastSheet: link }
}

/** Everything read from the spreadsheet's tabs other than Transactions. */
export const FINANCE_FIELDS = ['debt', 'savings', 'goals', 'netWorth', 'investments', 'report', 'accounts', 'overview', 'income', 'expenses', 'annual', 'insights']

/** New numbers from the spreadsheet's other tabs ({ debt, savings, goals, netWorth, investments, report }); missing ones are left as they were. */
export function replaceFinance(budget, found, { keepApp = false } = {}) {
  const next = { ...budget }
  for (const field of FINANCE_FIELDS) if (found[field]) next[field] = found[field]
  if (found.accounts?.list && budget.accounts?.list) next.accounts = { ...found.accounts, list: keepAccountIds(budget.accounts.list, found.accounts.list) }
  if (!keepApp) return next
  // Step 207: money is kept in the app, so copying again leaves the accounts and check-ins you added there.
  if (found.accounts?.list && budget.accounts?.list) {
    const ids = new Set(next.accounts.list.map((a) => a.id))
    next.accounts = { ...next.accounts, list: [...next.accounts.list, ...budget.accounts.list.filter((a) => a.updatedOn && !ids.has(a.id))] }
  }
  const mine = (budget.netWorth?.history ?? []).filter((h) => h.checkIn)
  if (found.netWorth && mine.length) {
    const months = new Set(mine.map((h) => h.month))
    const at = (h) => Date.parse(`1 ${h.month}`)
    next.netWorth = { ...found.netWorth, history: [...(found.netWorth.history ?? []).filter((h) => !months.has(h.month)), ...mine].sort((a, b) => at(a) - at(b)) }
  }
  return next
}

/**
 * Step 121: an account read again from the spreadsheet keeps the id it already had (matched by
 * name), so goals, debt details and holdings linked to it in App mode stay linked.
 */
export function keepAccountIds(oldList, newList) {
  const key = (name) => String(name ?? '').trim().toLowerCase()
  const free = new Map()
  for (const a of oldList) {
    const k = key(a.name)
    if (!free.has(k)) free.set(k, [])
    free.get(k).push(a)
  }
  return newList.map((a) => {
    const old = free.get(key(a.name))?.shift()
    return old ? { ...a, id: old.id, closed: old.closed ?? a.closed } : a
  })
}

/** Unlink the spreadsheet. The transactions and other numbers already brought in are kept. */
export const disconnectSheet = (budget) => ({ ...budget, sheet: null, lastSheet: budget.sheet ?? budget.lastSheet ?? null })

/** Step 108.3: link the last spreadsheet again (its numbers are then read fresh). */
export const reconnectSheet = (budget) => (budget.lastSheet && !budget.sheet ? { ...budget, sheet: { ...budget.lastSheet } } : budget)
export const markCopied = (budget, when) => ({ ...budget, copiedAt: when })

/** Step 106: the copied report, year summary and tracker tabs, which only describe past months. */
export const SHEET_ONLY_FIELDS = ['report', 'annual', 'insights', 'income', 'expenses']
export const clearSheetCopies = (budget) => ({ ...budget, ...Object.fromEntries(SHEET_ONLY_FIELDS.map((k) => [k, null])) })
export const hasSheetCopies = (budget) => SHEET_ONLY_FIELDS.some((k) => budget?.[k])

// ---------- Importing a budget plan (a private file made from the Monthly Budget tab) ----------
//
// { "app": "premium-planner", "kind": "budget-plan",
//   "categories": [{ "name": "Gas", "group": "variable" }],      (optional: added if missing)
//   "plans": { "2026-12": { "Gas": 100, "Storage": 120 } } }    (by category name)

/** Returns { months, categories, plans } or { error }. */
export function parsePlanFile(text) {
  let raw
  try {
    raw = JSON.parse(text)
  } catch {
    return { error: 'This file could not be read. Choose a budget plan (.json) file.' }
  }
  if (!raw || raw.app !== 'premium-planner' || raw.kind !== 'budget-plan' || !raw.plans || typeof raw.plans !== 'object') {
    return { error: 'This is not a Premium Planner budget plan file.' }
  }
  const months = Object.keys(raw.plans).filter(isMonthKey).sort()
  if (months.length === 0) return { error: 'This file has no monthly plans in it.' }
  const categories = (Array.isArray(raw.categories) ? raw.categories : [])
    .filter((c) => c && typeof c.name === 'string' && c.name.trim())
    .map((c) => ({ name: c.name.trim(), group: c.group === 'fixed' ? 'fixed' : 'variable' }))
  return { months, categories, plans: raw.plans }
}

/** Apply a plan file: adds missing categories, then replaces the plans for the months in the file. */
export function applyPlanFile(budget, file) {
  let next = budget
  const names = new Set([...file.categories.map((c) => c.name), ...file.months.flatMap((m) => Object.keys(file.plans[m] ?? {}))])
  for (const name of names) {
    if (!next.categories.some((c) => sameName(c.name, name))) {
      const group = file.categories.find((c) => sameName(c.name, name))?.group ?? 'variable'
      next = addBudgetCategory(next, { name, group }).budget ?? next
    }
  }
  const plans = { ...next.plans }
  for (const month of file.months) {
    const plan = {}
    for (const [name, amount] of Object.entries(file.plans[month] ?? {})) {
      const cat = next.categories.find((c) => sameName(c.name, name))
      const clean = normalizeAmount(amount)
      if (cat && clean != null && clean > 0) plan[cat.id] = clean
    }
    plans[month] = plan
  }
  return { ...next, plans }
}
