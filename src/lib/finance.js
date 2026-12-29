// Other financials, read from your spreadsheet's "Net Worth Tracker", "Debt Payoff Planner",
// "Savings Tracker", "Financial Goals", "Investment Tracker" and "Monthly Reports" tabs. The spreadsheet does all the math
// (strategy, payoff dates, interest, goal status); the app only shows it. Tables are found by their column names, so
// moving rows or columns around in the spreadsheet doesn't break anything.

import { parseSignedAmount } from './money'

export const DEBT_TAB = 'Debt Payoff Planner'
export const SAVINGS_TAB = 'Savings Tracker'
export const GOALS_TAB = 'Financial Goals'
export const NET_WORTH_TAB = 'Net Worth Tracker'
export const INVESTMENTS_TAB = 'Investment Tracker'
export const REPORT_TAB = 'Monthly Reports'

const clean = (cell) => String(cell ?? '').trim()
const key = (cell) => clean(cell).toLowerCase().replace(/\s+/g, ' ')

/** A dollar amount, or null for empty cells and dashes ("–"). */
export function money(cell) {
  const n = parseSignedAmount(cell)
  return Number.isNaN(n) ? null : n
}

/** "3.99%" → 3.99 (null if not a number). */
export function percent(cell) {
  const s = clean(cell).replace(/[%,\s]/g, '')
  return /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : null
}

/** Plain text, or null for empty cells and dashes. */
const text = (cell) => {
  const s = clean(cell)
  return s && !/^[–—-]+$/.test(s) ? s : null
}

/** Finds the row holding all these column names; returns { at, col(name) } or null. */
function findTable(rows, required) {
  const at = rows.findIndex((row) => required.every((name) => row.some((c) => key(c) === name)))
  if (at < 0) return null
  const header = rows[at].map(key)
  const col = (...names) => {
    for (const n of names) {
      const i = header.indexOf(n)
      if (i >= 0) return i
    }
    return -1
  }
  return { at, col }
}

/** The rows under a table's header, up to its "Total" row or the first empty row. */
function tableBody(rows, at, firstCol) {
  const body = []
  for (const row of rows.slice(at + 1)) {
    const first = key(row[firstCol])
    if (first === 'total') break
    if (!row.some((c) => clean(c) && !/^[–—-]+$/.test(clean(c)))) break
    body.push(row)
  }
  return body
}

const cell = (row, i) => (i >= 0 ? row[i] : undefined)

// ---------- Debt Payoff Planner ----------

const MONTH_NAMES = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']

/** "Dec 12, 2027" (or "12/12/2027") → "2027-12-12", or null. */
export function dayOf(cell) {
  const s = clean(cell)
  const words = /^([a-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})$/i.exec(s)
  const slashes = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s)
  const month = words ? MONTH_NAMES.indexOf(words[1].toLowerCase()) + 1 : Number(slashes?.[1])
  const day = Number(words?.[2] ?? slashes?.[2])
  if (!(month >= 1 && month <= 12 && day >= 1 && day <= 31)) return null
  return `${words?.[3] ?? slashes[3]}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

/** The month after a day's month: "2028-07-01" → "2028-08" (the first payment at the later rate). */
function monthAfterDay(day) {
  if (!day) return null
  const n = Number(day.slice(0, 4)) * 12 + Number(day.slice(5, 7))
  return `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, '0')}`
}

/**
 * Step 202: the spreadsheet's own month-by-month table, as the chart draws it (what's owed at the
 * start of each month). null if there is no table or it doesn't reach zero.
 */
function payoffCurve(rows, debts) {
  const table = findTable(rows, ['month #', 'month', 'total balance'])
  if (!table) return null
  const month = table.col('month')
  const balance = table.col('total balance')
  const body = tableBody(rows, table.at, table.col('month #'))
  const months = []
  for (let i = 0; i < body.length; i++) {
    const owed = money(cell(body[i], balance))
    if (!(owed > 0)) break
    const label = text(cell(body[i + 1] ?? [], month))
    if (!label) return null
    months.push({ label, total: owed })
  }
  if (!months.length) return null
  const paidOff = debts
    .filter((d) => d.payoffDate && /^\d+$/.test(d.months ?? ''))
    .map((d) => ({ name: d.name, month: Number(d.months) - 1, label: d.payoffDate }))
    .sort((a, b) => a.month - b.month)
  return { months, paidOff }
}

/** Reads the Debt Payoff Planner tab. Returns { debt } or { error }. */
export function parseDebtRows(rows) {
  const table = findTable(rows, ['debt', 'current balance'])
  if (!table) return { error: `The "${DEBT_TAB}" tab has no table with Debt and Current Balance columns.` }
  const { at, col } = table
  const c = {
    name: col('debt'),
    lender: col('lender'),
    type: col('type'),
    balance: col('current balance'),
    apr: col('apr'),
    minimum: col('minimum payment'),
    extra: col('extra (now)', 'extra'),
    payment: col('total monthly payment'),
    priority: col('priority'),
    months: col('months to payoff'),
    payoffDate: col('est. payoff date', 'payoff date'),
    interest: col('projected interest'),
    notes: col('notes'),
    nextDue: col('next payment due'),
    laterApr: col('apr after discount drops'),
  }
  // Step 202: when the auto debit discount drops, each student loan's rate goes up.
  const discountRow = rows.slice(0, at).find((row) => key(row[0]) === 'auto debit discount drops')
  const discountEnds = dayOf(discountRow?.[1])
  const laterRate = (row) => {
    const later = percent(cell(row, c.laterApr))
    return discountEnds && later != null && later !== percent(cell(row, c.apr)) ? later : null
  }
  const debts = tableBody(rows, at, c.name)
    .filter((row) => text(cell(row, c.name)))
    .map((row) => ({
      name: text(cell(row, c.name)),
      lender: text(cell(row, c.lender)),
      type: text(cell(row, c.type)),
      balance: money(cell(row, c.balance)),
      apr: percent(cell(row, c.apr)),
      minimum: money(cell(row, c.minimum)),
      extra: money(cell(row, c.extra)),
      payment: money(cell(row, c.payment)),
      priority: Number(clean(cell(row, c.priority)).replace(/\D/g, '')) || null,
      months: text(cell(row, c.months)),
      payoffDate: text(cell(row, c.payoffDate)),
      interest: money(cell(row, c.interest)),
      notes: text(cell(row, c.notes)),
      nextDue: dayOf(cell(row, c.nextDue)),
      laterApr: laterRate(row),
      laterFrom: laterRate(row) != null ? monthAfterDay(discountEnds) : null,
    }))
    .sort((a, b) => (a.priority ?? 99) - (b.priority ?? 99))

  // The summary boxes at the top: a row of labels with the numbers in the row below.
  const summary = {
    totalDebt: null,
    monthlyPayment: null,
    debtFreeDate: null,
    projectedInterest: null,
    monthsLeft: null,
    strategy: null,
    extraPayment: null,
    projectionStarts: null,
    discountEnds,
  }
  const labels = { 'total debt': 'totalDebt', 'monthly payment': 'monthlyPayment', 'debt-free date': 'debtFreeDate', 'projected interest': 'projectedInterest', 'months to debt-free': 'monthsLeft' }
  rows.slice(0, at).forEach((row, r) => {
    row.forEach((c, i) => {
      const field = labels[key(c)]
      if (field && summary[field] == null) {
        const value = rows[r + 1]?.[i]
        summary[field] = field === 'debtFreeDate' || field === 'monthsLeft' ? text(value) : money(value)
      }
    })
    const label = key(row[0])
    if (label === 'payoff strategy') summary.strategy = text(row[1])
    if (label === 'extra monthly payment') summary.extraPayment = money(row[1])
    if (label === 'projection starts') summary.projectionStarts = text(row[1])
  })
  // Totals come from the table itself (to the cent); the summary boxes show rounded numbers.
  if (debts.length) {
    summary.totalDebt = total(debts.map((d) => d.balance))
    summary.monthlyPayment = total(debts.map((d) => d.payment))
    summary.projectedInterest = total(debts.map((d) => d.interest))
  }

  // Payoff milestones: which loan is paid off when, and where its payment moves.
  const milestones = []
  const ms = findTable(rows, ['loan paid off', 'when'])
  if (ms) {
    const m = { loan: ms.col('loan paid off'), movesTo: ms.col('payment moves to'), when: ms.col('when'), amount: ms.col('amount that moves'), newPayment: ms.col('new monthly payment on that loan') }
    for (const row of tableBody(rows, ms.at, m.loan)) {
      if (!text(cell(row, m.loan))) continue
      milestones.push({
        loan: text(cell(row, m.loan)),
        movesTo: text(cell(row, m.movesTo)),
        when: text(cell(row, m.when)),
        amount: money(cell(row, m.amount)),
        newPayment: money(cell(row, m.newPayment)),
      })
    }
  }

  const curve = payoffCurve(rows, debts)
  return { debt: { summary, debts, milestones, ...(curve && { curve }) } }
}

// ---------- Savings Tracker ----------

/** Reads the Savings Tracker tab. Returns { savings } or { error }. */
export function parseSavingsRows(rows) {
  const table = findTable(rows, ['account', 'current balance'])
  if (!table) return { error: `The "${SAVINGS_TAB}" tab has no table with Account and Current Balance columns.` }
  const { at, col } = table
  const c = {
    name: col('account'),
    balance: col('current balance'),
    contributions: col('ytd contributions'),
    interest: col('ytd interest'),
    perMonth: col('avg / month', 'avg/month'),
    goal: col('linked goal'),
    goalTarget: col('goal target'),
    goalPercent: col('% of goal'),
  }
  const accounts = tableBody(rows, at, c.name)
    .map((row) => ({
      name: text(cell(row, c.name)),
      balance: money(cell(row, c.balance)),
      contributions: money(cell(row, c.contributions)),
      interest: money(cell(row, c.interest)),
      perMonth: money(cell(row, c.perMonth)),
      goal: text(cell(row, c.goal)),
      goalTarget: money(cell(row, c.goalTarget)),
      goalPercent: percent(cell(row, c.goalPercent)),
    }))
    // Leave out accounts with nothing in them at all (no balance, no activity, no goal).
    .filter((a) => a.name && (a.balance != null || a.contributions != null || a.interest != null || a.goal))
  const flows = savingsFlows(rows)
  return {
    savings: {
      accounts,
      total: total(accounts.map((a) => a.balance)),
      interest: total(accounts.map((a) => a.interest)),
      flows,
      flowsYear: yearOfFlows(flows, new Date()),
    },
  }
}

/**
 * The tab's month columns have no year, so they count as the year they are read in (Step 114).
 * Unless money already went in during a month that is still well ahead: then the tab still holds
 * last year's columns (Step 258). One month ahead is let through, as you may enter it early.
 */
export function yearOfFlows(flows, now) {
  const last = Math.max(-1, ...flows.map((f) => f.actual.findLastIndex((x) => x)))
  return now.getFullYear() - (last > now.getMonth() + 1 ? 1 : 0)
}

/** Read again with the same amounts as an earlier year: they are still that year's (Step 258). */
export function keepFlowsYear(old, next) {
  if (!old?.flowsYear || !next || !(old.flowsYear < next.flowsYear)) return next
  const moved = next.flows.some((f) => f.actual.some((x) => x))
  return moved && JSON.stringify(old.flows) === JSON.stringify(next.flows) ? { ...next, flowsYear: old.flowsYear } : next
}

const MONTH_COLS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']

/** One "… CONTRIBUTIONS BY MONTH" table: { name: [12 amounts or null] } (empty if it isn't there). */
function contributionTable(rows, title) {
  const start = rows.findIndex((row) => row.some((c) => key(c).includes(title)))
  if (start < 0) return {}
  const rest = rows.slice(start + 1)
  const table = findTable(rest, ['destination', 'jan'])
  if (!table || table.at > 2) return {}
  const name = table.col('destination')
  const months = MONTH_COLS.map((m) => table.col(m))
  const out = {}
  for (const row of tableBody(rest, table.at, name)) {
    const n = text(cell(row, name))
    if (n) out[n] = months.map((i) => money(cell(row, i)))
  }
  return out
}

/**
 * Step 85.2: the Savings Tracker's planned ("projected distribution") and actual ("actual
 * distribution") contributions by month: [{ name, planned: [12], actual: [12] }].
 */
function savingsFlows(rows) {
  const actual = contributionTable(rows, 'actual contributions by month')
  const planned = contributionTable(rows, 'planned contributions by month')
  const names = [...new Set([...Object.keys(planned), ...Object.keys(actual)])]
  const none = Array(12).fill(null)
  return names.map((name) => ({ name, planned: planned[name] ?? none, actual: actual[name] ?? none }))
}

/** Adds up amounts in cents (skipping empty ones). */
function total(list) {
  return list.reduce((cents, a) => cents + Math.round((a ?? 0) * 100), 0) / 100
}

// ---------- Investment Tracker ----------

/** "21.0140" → 21.014 (null if not a number). */
function shares(cell) {
  const v = clean(cell).replace(/,/g, '')
  return /^\d+(\.\d+)?$/.test(v) ? Number(v) : null
}

/** Reads the Investment Tracker tab: each account and what it holds. Returns { investments } or { error }. */
export function parseInvestmentRows(rows) {
  const table = findTable(rows, ['account', 'institution'])
  if (!table) return { error: `The "${INVESTMENTS_TAB}" tab has no table with Account and Institution columns.` }
  const { at, col } = table
  const c = {
    name: col('account'),
    institution: col('institution'),
    type: col('type'),
    balance: col('balance (you enter)', 'balance', 'current balance'),
    contributions: col('contributions ytd', 'ytd contributions'),
    updated: col('last updated'),
    notes: col('notes'),
  }
  const accounts = tableBody(rows, at, c.name)
    .map((row) => ({
      name: text(cell(row, c.name)),
      institution: text(cell(row, c.institution)),
      type: text(cell(row, c.type)),
      balance: money(cell(row, c.balance)),
      contributions: money(cell(row, c.contributions)),
      updated: text(cell(row, c.updated)),
      notes: text(cell(row, c.notes)),
    }))
    .filter((a) => a.name)

  // The holdings table (which funds each account holds) is optional.
  const h = findTable(rows, ['account', 'ticker'])
  const holdings = h
    ? tableBody(rows, h.at, h.col('account'))
        .map((row) => ({
          account: text(cell(row, h.col('account'))),
          ticker: text(cell(row, h.col('ticker'))),
          name: text(cell(row, h.col('name'))),
          shares: shares(cell(row, h.col('shares'))),
          notes: text(cell(row, h.col('notes'))),
        }))
        .filter((x) => x.account && (x.ticker || x.name))
    : []
  return { investments: { accounts, holdings, total: total(accounts.map((a) => a.balance)) } }
}

// ---------- Monthly Reports ----------
//
// The tab is a printable report: a title ("MONTHLY FINANCIAL REPORT — DECEMBER 2026"), a "Prepared …" line,
// then numbered sections ("1 · INCOME SUMMARY"). Each section is a small table (a header row, then a label and
// values per row) or, for Insights, a list of "• …" lines. The values are kept exactly as the spreadsheet shows them.

const SECTION = /^\d+\s*[·.)-]\s*(.+)$/

/** "-$0.00" → "$0.00"; dashes and blanks → "". */
const shown = (c) => {
  const v = clean(c)
  if (/^[–—-]+$/.test(v)) return ''
  return /^-\$?0(\.0+)?%?$/.test(v) ? v.slice(1) : v
}

/** "INCOME SUMMARY" → "Income summary" (keeps short words like "&" and "vs"). */
const sentence = (v) => v.charAt(0).toUpperCase() + v.slice(1).toLowerCase()

/** Reads the Monthly Reports tab. Returns { report } or { error }. */
export function parseReportRows(rows) {
  const titleAt = rows.findIndex((r) => r.some((c) => /monthly .*report/i.test(clean(c))))
  if (titleAt < 0) return { error: `The "${REPORT_TAB}" tab has no "Monthly Financial Report" title.` }
  const base = rows[titleAt].findIndex((c) => clean(c))
  const title = clean(rows[titleAt][base])
  const month = title.split(/[—–-]\s*/).slice(1).join(' ').trim()
  const preparedLine = rows.slice(titleAt + 1, titleAt + 3).map((r) => clean(r[base])).find((v) => /^prepared/i.test(v))
  const prepared = preparedLine ? preparedLine.split('·')[0].trim() : null

  const sections = []
  let current = null
  for (const raw of rows.slice(titleAt + 1)) {
    const r = raw.slice(base).map(shown)
    if (!r.some(Boolean)) continue
    const heading = r[0].match(SECTION)
    if (heading && !r.slice(1).some(Boolean)) {
      current = { title: sentence(heading[1].trim()), columns: null, rows: [], bullets: [] }
      sections.push(current)
      continue
    }
    if (!current) continue
    if (/^[•·*-]\s*/.test(r[0]) && !r.slice(1).some(Boolean)) {
      current.bullets.push(r[0].replace(/^[•·*-]\s*/, ''))
    } else if (!current.columns) {
      // The header row: the first cell names the label column (often empty).
      current.columns = r.slice(1).filter((x, i, all) => x || all.slice(i + 1).some(Boolean))
      current.labelHeading = r[0]
    } else {
      current.rows.push({ label: r[0], values: r.slice(1, 1 + current.columns.length) })
    }
  }
  if (!sections.length) return { error: `The "${REPORT_TAB}" tab has no numbered sections (like "1 · Income summary").` }
  return {
    report: {
      month: month ? sentence(month) : null,
      prepared,
      sections: sections.map((x) => ({ title: x.title, labelHeading: x.labelHeading ?? '', columns: x.columns ?? [], rows: x.rows, bullets: x.bullets })),
    },
  }
}

/** Finds a figure in the report by its row label (e.g. "Total income") and column (default: the first). */
export function reportFigure(report, label, column = 0) {
  for (const s of report?.sections ?? []) {
    const row = s.rows.find((r) => r.label.toLowerCase().startsWith(label.toLowerCase()))
    if (row) return row.values[column] || null
  }
  return null
}

// ---------- Financial Goals ----------

/** Reads the Financial Goals tab. Returns { goals } or { error }. */
export function parseGoalsRows(rows) {
  const table = findTable(rows, ['goal', 'target amount'])
  if (!table) return { error: `The "${GOALS_TAB}" tab has no table with Goal and Target Amount columns.` }
  const { at, col } = table
  const c = {
    name: col('goal'),
    account: col('linked account'),
    target: col('target amount'),
    current: col('current savings'),
    remaining: col('remaining'),
    monthly: col('monthly used', 'planned monthly'),
    targetDate: col('target date'),
    percent: col('complete'),
    estimate: col('est. completion'),
    needed: col('needed / month', 'needed/month'),
    status: col('status'),
    notes: col('notes'),
  }
  const items = tableBody(rows, at, c.name)
    .filter((row) => text(cell(row, c.name)))
    .map((row) => ({
      name: text(cell(row, c.name)),
      account: text(cell(row, c.account)),
      target: money(cell(row, c.target)),
      current: money(cell(row, c.current)),
      remaining: money(cell(row, c.remaining)),
      monthly: money(cell(row, c.monthly)),
      targetDate: text(cell(row, c.targetDate)),
      percent: percent(cell(row, c.percent)),
      estimate: text(cell(row, c.estimate)),
      needed: money(cell(row, c.needed)),
      status: text(cell(row, c.status)),
      notes: text(cell(row, c.notes)),
    }))
  const target = total(items.map((g) => g.target))
  const saved = total(items.map((g) => g.current))
  return {
    goals: {
      items,
      target,
      saved,
      percent: target > 0 ? Math.round((saved / target) * 100) : null,
      behind: items.filter((g) => /behind/i.test(g.status ?? '')).length,
    },
  }
}

// ---------- Net Worth Tracker ----------

/** Reads the Net Worth Tracker tab: the live statement and the month-end history. Returns { netWorth } or { error }. */
export function parseNetWorthRows(rows) {
  const table = findTable(rows, ['item', 'amount'])
  if (!table) return { error: `The "${NET_WORTH_TAB}" tab has no table with Item and Amount columns.` }
  const assets = []
  const liabilities = []
  let section = null
  const totals = { assets: null, liabilities: null, netWorth: null, ratio: null }
  for (const row of rows.slice(table.at + 1)) {
    const label = text(row[0])
    if (!label) continue
    const k = key(label)
    if (k.startsWith('month-end') || label.length > 60) break // past the statement
    if (k === 'assets' || k === 'liabilities') section = k
    else if (k === 'total assets') totals.assets = money(row[1])
    else if (k === 'total liabilities') totals.liabilities = money(row[1])
    else if (k === 'net worth') totals.netWorth = money(row[1])
    else if (k === 'debt-to-asset ratio') {
      totals.ratio = percent(row[1])
      break
    } else if (section) (section === 'assets' ? assets : liabilities).push({ name: label, amount: money(row[1]) })
  }
  if (totals.assets == null) totals.assets = total(assets.map((a) => a.amount))
  if (totals.liabilities == null) totals.liabilities = total(liabilities.map((a) => a.amount))
  if (totals.netWorth == null) totals.netWorth = Math.round((totals.assets - totals.liabilities) * 100) / 100

  // Month-end history (months with a net worth only).
  const history = []
  const h = findTable(rows, ['month-end', 'net worth'])
  if (h) {
    const c = { month: h.col('month-end'), assets: h.col('assets'), liabilities: h.col('liabilities'), netWorth: h.col('net worth'), change: h.col('change') }
    for (const row of rows.slice(h.at + 1)) {
      const netWorth = money(cell(row, c.netWorth))
      const month = text(cell(row, c.month))
      if (!month || netWorth == null) continue
      history.push({ month, assets: money(cell(row, c.assets)), liabilities: money(cell(row, c.liabilities)), netWorth, change: money(cell(row, c.change)) })
    }
  }
  return { netWorth: { ...totals, assetItems: assets, liabilityItems: liabilities, history } }
}

// ---------- Saved data ----------

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null)
const str = (v) => (typeof v === 'string' && v ? v.slice(0, 500) : null)
const list = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : [])

/** Cleans saved debt data (from storage, sync or a backup). null if there is none. */
export function normalizeDebt(raw) {
  if (!raw || typeof raw !== 'object') return null
  const s = raw.summary && typeof raw.summary === 'object' ? raw.summary : {}
  return {
    summary: {
      totalDebt: num(s.totalDebt),
      monthlyPayment: num(s.monthlyPayment),
      debtFreeDate: str(s.debtFreeDate),
      projectedInterest: num(s.projectedInterest),
      monthsLeft: str(s.monthsLeft),
      strategy: str(s.strategy),
      extraPayment: num(s.extraPayment),
      projectionStarts: str(s.projectionStarts),
      discountEnds: str(s.discountEnds),
    },
    debts: list(raw.debts)
      .filter((d) => str(d.name))
      .map((d) => ({
        name: str(d.name),
        lender: str(d.lender),
        type: str(d.type),
        balance: num(d.balance),
        apr: num(d.apr),
        minimum: num(d.minimum),
        extra: num(d.extra),
        payment: num(d.payment),
        priority: num(d.priority),
        months: str(d.months),
        payoffDate: str(d.payoffDate),
        interest: num(d.interest),
        notes: str(d.notes),
        nextDue: str(d.nextDue),
        laterApr: num(d.laterApr),
        laterFrom: str(d.laterFrom),
      })),
    milestones: list(raw.milestones)
      .filter((m) => str(m.loan))
      .map((m) => ({ loan: str(m.loan), movesTo: str(m.movesTo), when: str(m.when), amount: num(m.amount), newPayment: num(m.newPayment) })),
    // Only there when the spreadsheet has its month-by-month table (else the chart is worked out).
    ...(list(raw.curve?.months).length && {
      curve: {
        months: list(raw.curve.months).map((m) => ({ label: str(m.label), total: num(m.total) ?? 0 })),
        paidOff: list(raw.curve.paidOff).map((p) => ({ name: str(p.name), month: num(p.month), label: str(p.label) })),
      },
    }),
  }
}

/** Cleans saved savings data. null if there is none. */
export function normalizeSavings(raw) {
  if (!raw || typeof raw !== 'object') return null
  return {
    accounts: list(raw.accounts)
      .filter((a) => str(a.name))
      .map((a) => ({
        name: str(a.name),
        balance: num(a.balance),
        contributions: num(a.contributions),
        interest: num(a.interest),
        perMonth: num(a.perMonth),
        goal: str(a.goal),
        goalTarget: num(a.goalTarget),
        goalPercent: num(a.goalPercent),
      })),
    total: num(raw.total) ?? 0,
    interest: num(raw.interest) ?? 0,
    flows: list(raw.flows)
      .filter((f) => str(f.name))
      .map((f) => ({ name: str(f.name), planned: twelve(f.planned), actual: twelve(f.actual) })),
    flowsYear: Number.isInteger(raw.flowsYear) ? raw.flowsYear : null,
  }
}

/** Exactly 12 monthly amounts (null where empty). */
const twelve = (xs) => Array.from({ length: 12 }, (_, i) => (Array.isArray(xs) ? num(xs[i]) : null))

/** Cleans saved goals data. null if there is none. */
export function normalizeGoals(raw) {
  if (!raw || typeof raw !== 'object') return null
  return {
    items: list(raw.items)
      .filter((g) => str(g.name))
      .map((g) => ({
        name: str(g.name),
        account: str(g.account),
        target: num(g.target),
        current: num(g.current),
        remaining: num(g.remaining),
        monthly: num(g.monthly),
        targetDate: str(g.targetDate),
        percent: num(g.percent),
        estimate: str(g.estimate),
        needed: num(g.needed),
        status: str(g.status),
        notes: str(g.notes),
      })),
    target: num(raw.target) ?? 0,
    saved: num(raw.saved) ?? 0,
    percent: num(raw.percent),
    behind: num(raw.behind) ?? 0,
  }
}

/** Cleans saved net worth data. null if there is none. */
export function normalizeNetWorth(raw) {
  if (!raw || typeof raw !== 'object') return null
  const items = (v) => list(v).filter((i) => str(i.name)).map((i) => ({ name: str(i.name), amount: num(i.amount) }))
  return {
    assets: num(raw.assets),
    liabilities: num(raw.liabilities),
    netWorth: num(raw.netWorth),
    ratio: num(raw.ratio),
    assetItems: items(raw.assetItems),
    liabilityItems: items(raw.liabilityItems),
    history: list(raw.history)
      .filter((m) => str(m.month) && num(m.netWorth) != null)
      .map((m) => ({ month: str(m.month), assets: num(m.assets), liabilities: num(m.liabilities), netWorth: num(m.netWorth), change: num(m.change), ...(/^\d{4}-\d{2}-\d{2}$/.test(m.checkIn ?? '') ? { checkIn: m.checkIn } : {}) })),
  }
}

/** Cleans saved investments data. null if there is none. */
export function normalizeInvestments(raw) {
  if (!raw || typeof raw !== 'object') return null
  return {
    accounts: list(raw.accounts)
      .filter((a) => str(a.name))
      .map((a) => ({
        name: str(a.name),
        institution: str(a.institution),
        type: str(a.type),
        balance: num(a.balance),
        contributions: num(a.contributions),
        updated: str(a.updated),
        notes: str(a.notes),
      })),
    holdings: list(raw.holdings)
      .filter((x) => str(x.account))
      .map((x) => ({ account: str(x.account), ticker: str(x.ticker), name: str(x.name), shares: num(x.shares), notes: str(x.notes) })),
    total: num(raw.total) ?? 0,
  }
}

/** Cleans a saved monthly report. null if there is none. */
export function normalizeReport(raw) {
  if (!raw || typeof raw !== 'object') return null
  const words = (v) => (Array.isArray(v) ? v.map((x) => (typeof x === 'string' ? x.slice(0, 500) : '')) : [])
  return {
    month: str(raw.month),
    prepared: str(raw.prepared),
    sections: list(raw.sections)
      .filter((x) => str(x.title))
      .map((x) => ({
        title: str(x.title),
        labelHeading: typeof x.labelHeading === 'string' ? x.labelHeading.slice(0, 100) : '',
        columns: words(x.columns),
        rows: list(x.rows).map((r) => ({ label: typeof r.label === 'string' ? r.label.slice(0, 200) : '', values: words(r.values) })),
        bullets: words(x.bullets).filter(Boolean),
      })),
  }
}
