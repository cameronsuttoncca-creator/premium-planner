// More money tabs, read live from your finance spreadsheet (read-only):
//   "Account Balances", "Financial Overview" (credit card rewards and key ratios), "Income Tracker",
//   "Expense Tracker", "Annual Financial Summary" and the insight lines on "Main Dashboard".
// As with the other tabs, the spreadsheet does the math; tables are found by their column names, and values
// are kept exactly as the spreadsheet shows them (e.g. "$1,670" or "46.4%").

import { money, percent } from './finance'
import { makeId } from './tasks'
import { isValidDateKey } from './dates'
import { normalizeStart } from './accountBalances'

export const ACCOUNTS_TAB = 'Account Balances'
export const OVERVIEW_TAB = 'Financial Overview'
export const INCOME_TAB = 'Income Tracker'
export const EXPENSE_TAB = 'Expense Tracker'
export const ANNUAL_TAB = 'Annual Financial Summary'
export const MAIN_TAB = 'Main Dashboard'

const clean = (c) => String(c ?? '').trim()
const key = (c) => clean(c).toLowerCase().replace(/\s+/g, ' ')
const isDash = (v) => /^[–—-]+$/.test(v)
/** A value as shown, with dashes and blanks as "" and "-$0.00" as "$0.00". */
const shown = (c) => {
  const v = clean(c)
  if (isDash(v)) return ''
  return /^-\$?0(\.0+)?%?$/.test(v) ? v.slice(1) : v
}
const text = (c) => shown(c) || null
/** "AVG MONTHLY INCOME" → "Avg monthly income". */
const sentence = (v) => v.charAt(0).toUpperCase() + v.slice(1).toLowerCase()

/**
 * A small table: the header row is the one whose first filled cell is `first` and that also has a cell `other`.
 * Reads rows below it until an empty row. Returns { labelHeading, columns, rows: [{ label, values }] } or null.
 */
function grid(rows, first, other, { skipEmpty = true } = {}) {
  for (let at = 0; at < rows.length; at++) {
    const r = rows[at]
    const start = r.findIndex((c) => clean(c))
    if (start < 0 || key(r[start]) !== first || !r.some((c) => key(c).startsWith(other))) continue
    const header = r.slice(start).map(clean)
    let end = header.length
    while (end > 1 && !header[end - 1]) end--
    // Stop at the first gap in the header (anything to its right belongs to a different table).
    const gap = header.indexOf('', 1)
    if (gap > 0 && gap < end) end = gap
    const columns = header.slice(1, end)
    const body = []
    for (const row of rows.slice(at + 1)) {
      const cells = row.slice(start, start + end).map(shown)
      if (!cells.some(Boolean)) break
      const values = cells.slice(1)
      while (values.length < columns.length) values.push('')
      if (skipEmpty && !values.some(Boolean)) continue
      body.push({ label: cells[0], values })
    }
    return { labelHeading: header[0], columns, rows: body }
  }
  return null
}

/** Big-number tiles: a row of labels (e.g. "AVAILABLE CASH") with their values in the row below. */
function tiles(rows, firstLabel) {
  const at = rows.findIndex((r) => r.some((c) => key(c) === firstLabel))
  if (at < 0) return []
  const values = rows[at + 1] ?? []
  return rows[at]
    .map((label, i) => ({ label: clean(label), value: shown(values[i]) }))
    .filter((t) => t.label && t.value)
    .map((t) => ({ label: sentence(t.label), value: t.value }))
}

/** A grid's row by its label, e.g. row(table, 'Total income'). */
export const gridRow = (table, label) => table?.rows.find((r) => r.label.toLowerCase().startsWith(label.toLowerCase())) ?? null

// ---------- Showing tables ----------

/** Only the named columns (by how they start), e.g. keep(section, ['ytd', 'monthly avg']). */
export function keep(section, starts) {
  const idx = section.columns.map((c, i) => (starts.some((s) => c.toLowerCase().startsWith(s)) ? i : -1)).filter((i) => i >= 0)
  return {
    ...section,
    columns: idx.map((i) => section.columns[i]),
    rows: section.rows.map((r) => ({ ...r, values: idx.map((i) => r.values[i]) })).filter((r) => r.values.some(Boolean)),
  }
}

/** Leaves out columns with nothing in them (e.g. months that haven't happened yet). */
export function dropEmpty(section) {
  const idx = section.columns.map((_, i) => i).filter((i) => section.rows.some((r) => r.values[i]))
  return { ...section, columns: idx.map((i) => section.columns[i]), rows: section.rows.map((r) => ({ ...r, values: idx.map((i) => r.values[i]) })) }
}

const MONTH = /^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/i

/** Income and spending for each month that has numbers, from the Expense Tracker's cash flow table. */
export function monthlyTotals(cashFlow) {
  const income = gridRow(cashFlow, 'Total income')
  const spending = gridRow(cashFlow, 'Total spending')
  if (!income && !spending) return []
  return cashFlow.columns
    .map((c, i) => ({ month: c, income: money(income?.values[i]), spending: money(spending?.values[i]) }))
    .filter((m) => MONTH.test(m.month) && (m.income != null || m.spending != null))
}

// ---------- Account Balances (+ rewards from Financial Overview) ----------

const GROUPS = [
  ['cash', /checking|savings|cash|money market/i],
  ['cards', /credit/i],
  ['investments', /invest|retire|brokerage|ira|401/i],
  ['loans', /loan|mortgage/i],
]
const groupOf = (type, kind) => GROUPS.find(([, re]) => re.test(type ?? ''))?.[0] ?? (/liab/i.test(kind ?? '') ? 'loans' : 'cash')

/** Reads the Account Balances tab. Returns { accounts } or { error }. */
export function parseAccountRows(rows) {
  const at = rows.findIndex((r) => r.some((c) => key(c) === 'account name') && r.some((c) => key(c) === 'current balance'))
  if (at < 0) return { error: `The "${ACCOUNTS_TAB}" tab has no table with Account Name and Current Balance columns.` }
  const header = rows[at].map(key)
  const col = (name) => header.indexOf(name)
  const c = {
    name: col('account name'),
    institution: col('institution'),
    type: col('account type'),
    kind: col('class'),
    balance: col('current balance'),
    limit: col('credit limit'),
    used: col('utilization'),
    updated: col('last updated'),
    days: col('days since'),
  }
  const cell = (row, i) => (i >= 0 ? row[i] : undefined)
  const list = []
  for (const row of rows.slice(at + 1)) {
    if (!row.some((x) => clean(x) && !isDash(clean(x)))) break
    const name = text(cell(row, c.name))
    if (!name || key(name) === 'total') continue
    const type = text(cell(row, c.type))
    const kind = text(cell(row, c.kind))
    const days = Number(clean(cell(row, c.days)))
    list.push({
      name,
      institution: text(cell(row, c.institution)),
      type,
      group: groupOf(type, kind),
      balance: money(cell(row, c.balance)),
      limit: money(cell(row, c.limit)),
      used: percent(cell(row, c.used)),
      updated: text(cell(row, c.updated)),
      daysSince: clean(cell(row, c.days)) && Number.isFinite(days) ? days : null,
      rewards: null,
    })
  }
  return { accounts: { totals: tiles(rows, 'available cash'), list, cardOfMonth: null } }
}

/** Reads the Financial Overview tab: key ratios, credit card rewards and the card of the month. Returns { overview } or { error }. */
export function parseOverviewRows(rows) {
  const at = rows.findIndex((r) => key(r[0]) === 'card' && r.some((c) => key(c) === 'ledger account'))
  const ratios = tiles(rows, 'net worth')
  if (at < 0 && !ratios.length) return { error: `The "${OVERVIEW_TAB}" tab has no key numbers or credit card table.` }
  const cards = []
  if (at >= 0) {
    const header = rows[at].map(key)
    const col = (name) => header.indexOf(name)
    for (const row of rows.slice(at + 1)) {
      const card = text(row[0])
      if (!card || key(card) === 'total') break
      cards.push({
        card,
        account: text(row[col('ledger account')]),
        type: text(row[col('reward type')]),
        balance: text(row[col('rewards balance')]),
        value: money(row[col('est. $ value')]),
        month: text(row[col('rotation month')]),
      })
    }
  }
  const cardLine = rows.map((r) => clean(r[0])).find((v) => /^card of the month/i.test(v))
  const cardOfMonth = cardLine?.split(':').slice(1).join(':').trim() || null
  return { overview: { ratios, cards, cardOfMonth } }
}

/** Puts each card's rewards (from the Financial Overview) on its account. */
export function withRewards(accounts, overview) {
  if (!accounts) return null
  // Step 103: closed accounts are hidden everywhere (their history is kept).
  if (accounts.list.some((a) => a.closed)) accounts = { ...accounts, list: accounts.list.filter((a) => !a.closed) }
  if (!overview) return accounts
  const find = (a) => overview.cards.find((c) => c.account === a.name) ?? overview.cards.find((c) => a.name.toLowerCase().startsWith(c.card.toLowerCase()))
  const list = accounts.list.map((a) => {
    const c = a.group === 'cards' ? find(a) : null
    return c ? { ...a, rewards: { type: c.type, balance: c.balance, value: c.value, month: c.month, card: c.card } } : a
  })
  const best = overview.cardOfMonth && list.find((a) => a.rewards?.card.toLowerCase() === overview.cardOfMonth.toLowerCase())
  return { ...accounts, list, cardOfMonth: best ? best.name : overview.cardOfMonth }
}

// ---------- Income Tracker and Expense Tracker ----------

/** Reads the Income Tracker tab. Returns { income } or { error }. */
export function parseIncomeRows(rows) {
  const monthly = grid(rows, 'month', 'total income', { skipEmpty: false })
  if (!monthly) return { error: `The "${INCOME_TAB}" tab has no table with Month and Total Income columns.` }
  return { income: { monthly, bySource: grid(rows, 'source', 'this year') } }
}

/** Reads the Expense Tracker tab. Returns { expenses } or { error }. */
export function parseExpenseRows(rows) {
  const cashFlow = grid(rows, 'metric', 'jan', { skipEmpty: false })
  if (!cashFlow) return { error: `The "${EXPENSE_TAB}" tab has no cash flow table (Metric, Jan, Feb, …).` }
  return { expenses: { cashFlow, byCategory: grid(rows, 'category', 'jan') } }
}

// ---------- Annual Financial Summary ----------

/** Reads the Annual Financial Summary tab. Returns { annual } or { error }. */
export function parseAnnualRows(rows) {
  const months = grid(rows, 'metric', 'jan', { skipEmpty: false })
  if (!months) return { error: `The "${ANNUAL_TAB}" tab has no month-by-month table (Metric, Jan, Feb, …).` }
  const compare = grid(rows, 'metric', 'this year')
  const categories = grid(rows, 'category', 'this year')
  const year = compare?.columns.map((c) => c.match(/\b(\d{4})\b/)?.[1]).find(Boolean) ?? null
  // The wealth snapshot: labels in one column, each value further right on the same row.
  const snapshot = []
  const at = rows.findIndex((r) => r.some((c) => key(c) === 'wealth snapshot'))
  if (at >= 0) {
    const col = rows[at].findIndex((c) => key(c) === 'wealth snapshot')
    for (const row of rows.slice(at + 1, at + 15)) {
      const label = clean(row[col])
      if (!label) continue
      const value = row.slice(col + 1).map(shown).filter(Boolean).pop()
      if (value) snapshot.push({ label, value })
    }
  }
  return { annual: { year, months, compare, categories, snapshot } }
}

// ---------- Main Dashboard insights ----------

/** Reads the "Financial insights" lines from the Main Dashboard tab. Returns { insights } or { error }. */
export function parseInsightRows(rows) {
  const at = rows.findIndex((r) => r.some((c) => /financial insights/i.test(clean(c))))
  if (at < 0) return { error: `The "${MAIN_TAB}" tab has no "Financial insights" section.` }
  const bullets = []
  for (const row of rows.slice(at + 1)) {
    const line = row.map(clean).find(Boolean)
    if (!line) {
      if (bullets.length) break
      continue
    }
    if (!/^[•·*-]/.test(line)) break
    bullets.push(line.replace(/^[•·*-]\s*/, ''))
  }
  const monthCell = rows.flat().map(clean).find((v) => /^→\s*\w+ \d{4}$/.test(v))
  return { insights: { month: monthCell ? monthCell.replace(/^→\s*/, '') : null, bullets } }
}

// ---------- Cleaning saved copies (from storage, sync or a backup) ----------

const str = (v, max = 300) => (typeof v === 'string' && v ? v.slice(0, max) : null)
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null)
const objs = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : [])
const words = (v) => (Array.isArray(v) ? v.map((x) => (typeof x === 'string' ? x.slice(0, 300) : '')) : [])
const pairs = (v) => objs(v).filter((t) => str(t.label) && str(t.value)).map((t) => ({ label: str(t.label), value: str(t.value) }))

export function normalizeGrid(raw) {
  if (!raw || typeof raw !== 'object') return null
  return {
    labelHeading: typeof raw.labelHeading === 'string' ? raw.labelHeading.slice(0, 100) : '',
    columns: words(raw.columns),
    rows: objs(raw.rows).map((r) => ({ label: typeof r.label === 'string' ? r.label.slice(0, 200) : '', values: words(r.values) })),
  }
}

const keptIf = (key, value) => (value ? { [key]: value } : {})
const namesBefore = (raw) => {
  const names = words(raw).filter(Boolean).slice(-10)
  return names.length ? names : null
}

export function normalizeAccounts(raw) {
  if (!raw || typeof raw !== 'object') return null
  return {
    totals: pairs(raw.totals),
    list: objs(raw.list)
      .filter((a) => str(a.name))
      .map((a) => ({
        name: str(a.name),
        institution: str(a.institution),
        type: str(a.type),
        group: ['cash', 'cards', 'investments', 'loans'].includes(a.group) ? a.group : 'cash',
        balance: num(a.balance),
        limit: num(a.limit),
        used: num(a.used),
        updated: str(a.updated),
        daysSince: num(a.daysSince),
        // Step 103: accounts kept in the app have an id, the day their balance was last checked in,
        // and can be closed (hidden, history kept).
        id: str(a.id, 80) ?? makeId(),
        updatedOn: isValidDateKey(a.updatedOn) ? a.updatedOn : null,
        closed: a.closed === true,
        // Step 210: what the balance starts from, and names it had before (see lib/accountBalances.js).
        ...keptIf('start', normalizeStart(a.start)),
        ...keptIf('was', namesBefore(a.was)),
        rewards:
          a.rewards && typeof a.rewards === 'object'
            ? { type: str(a.rewards.type), balance: str(a.rewards.balance), value: num(a.rewards.value), month: str(a.rewards.month), card: str(a.rewards.card) ?? '' }
            : null,
      })),
    cardOfMonth: str(raw.cardOfMonth),
  }
}

export function normalizeOverview(raw) {
  if (!raw || typeof raw !== 'object') return null
  return {
    ratios: pairs(raw.ratios),
    cards: objs(raw.cards)
      .filter((c) => str(c.card))
      .map((c) => ({ card: str(c.card), account: str(c.account), type: str(c.type), balance: str(c.balance), value: num(c.value), month: str(c.month) })),
    cardOfMonth: str(raw.cardOfMonth),
  }
}

export function normalizeIncome(raw) {
  if (!raw || typeof raw !== 'object' || !raw.monthly) return null
  return { monthly: normalizeGrid(raw.monthly), bySource: normalizeGrid(raw.bySource) }
}

export function normalizeExpenses(raw) {
  if (!raw || typeof raw !== 'object' || !raw.cashFlow) return null
  return { cashFlow: normalizeGrid(raw.cashFlow), byCategory: normalizeGrid(raw.byCategory) }
}

export function normalizeAnnual(raw) {
  if (!raw || typeof raw !== 'object' || !raw.months) return null
  return {
    year: str(raw.year, 10),
    months: normalizeGrid(raw.months),
    compare: normalizeGrid(raw.compare),
    categories: normalizeGrid(raw.categories),
    snapshot: pairs(raw.snapshot),
  }
}

export function normalizeInsights(raw) {
  if (!raw || typeof raw !== 'object') return null
  return { month: str(raw.month, 40), bullets: words(raw.bullets).filter(Boolean) }
}
