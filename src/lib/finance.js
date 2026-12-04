// Debt payoff and savings, read from your spreadsheet's "Debt Payoff Planner" and
// "Savings Tracker" tabs. The spreadsheet does all the math (strategy, payoff dates,
// interest); the app only shows it. Tables are found by their column names, so
// moving rows or columns around in the spreadsheet doesn't break anything.

import { parseSignedAmount } from './money'

export const DEBT_TAB = 'Debt Payoff Planner'
export const SAVINGS_TAB = 'Savings Tracker'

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

  return { debt: { summary, debts, milestones } }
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
  return {
    savings: {
      accounts,
      total: total(accounts.map((a) => a.balance)),
      interest: total(accounts.map((a) => a.interest)),
    },
  }
}

/** Adds up amounts in cents (skipping empty ones). */
function total(list) {
  return list.reduce((cents, a) => cents + Math.round((a ?? 0) * 100), 0) / 100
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
      })),
    milestones: list(raw.milestones)
      .filter((m) => str(m.loan))
      .map((m) => ({ loan: str(m.loan), movesTo: str(m.movesTo), when: str(m.when), amount: num(m.amount), newPayment: num(m.newPayment) })),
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
  }
}
