// Paychecks (Step 85): each month's paychecks and where every dollar goes.
// Read from the month's tab of your spreadsheet (read-only): the "Income | Projected Amount |
// Actual Amount | Date | Notes" block (Paycheck 1–5, Other Income; the Notes cell holds lines
// like "- $512.40: Card bill") and the "Distribution Accounts" block. Once you edit a month in
// the app, your copy is kept and the spreadsheet no longer replaces it (unless you ask).

import { daysBetween, isValidDateKey } from './dates'
import { normalizeAmount, parseSignedAmount } from './money'
import { parseDate } from './budget'

export const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

/** "2026-12" → "December" (the spreadsheet tab to read). */
export const paycheckTab = (month) => MONTH_NAMES[Number(month.slice(5, 7)) - 1]

export const LINE_KINDS = [
  { id: 'bills', label: 'Bills' },
  { id: 'savings', label: 'Savings' },
  { id: 'loans', label: 'Loans' },
  { id: 'other', label: 'Other' },
]
const KIND_IDS = LINE_KINDS.map((k) => k.id)

const cell = (v) => String(v ?? '').trim()
const low = (v) => cell(v).toLowerCase().replace(/\s+/g, ' ')
const amt = (v) => {
  const n = parseSignedAmount(v)
  return Number.isNaN(n) ? null : n
}
const round = (n) => Math.round(n * 100) / 100
const sum = (xs) => round(xs.reduce((s, x) => s + (x ?? 0), 0))
let seq = 0
const newId = (p) => `${p}${Date.now().toString(36)}${(seq++).toString(36)}${Math.random().toString(36).slice(2, 6)}`

/** A first guess at what a line is, from its name. You can change it in the app. */
export function guessKind(name) {
  const n = low(name)
  if (/fund|saving|ira|brokerage|401|invest|hsa/.test(n)) return 'savings'
  if (/loan|mortgage|auto pay|car note/.test(n)) return 'loans'
  if (/bill|card|insurance|rent|utilit|phone|electric|storage/.test(n)) return 'bills'
  return 'other'
}

/** "- $356.62: Travel Fund ($89.38 planned + $267.24 overtime)" → { amount, name, note } or null. */
export function parseLine(text) {
  const m = cell(text).match(/^[-•*]?\s*\$?\s*([\d,]+(?:\.\d+)?)\s*:\s*(.+)$/)
  if (!m) return null
  const amount = normalizeAmount(Number(m[1].replace(/,/g, '')))
  if (amount === null) return null
  let name = m[2].trim()
  let note = ''
  const paren = name.match(/^(.*?)\s*\(([^()]*)\)\s*$/)
  if (paren && paren[1]) [, name, note] = paren
  return { amount, name: name.slice(0, 80), note: note.slice(0, 120) }
}

/** Find a header cell: [row, col] where the cell reads `label` and the next reads `next`. */
function findHeader(rows, label, next) {
  for (let r = 0; r < rows.length; r++)
    for (let c = 0; c < (rows[r]?.length ?? 0); c++)
      if (low(rows[r][c]) === label && (!next || low(rows[r][c + 1]) === next)) return [r, c]
  return null
}

/**
 * Read a month tab. Returns { checks, other, distribution } or { error }.
 * checks: [{ id, name, projected, actual, date, lines: [{ id, name, amount, kind, note }] }]
 */
export function parsePaycheckRows(rows) {
  const head = findHeader(rows, 'income', 'projected amount')
  if (!head) return { error: 'No paychecks found on this month’s tab (looking for an “Income | Projected Amount” heading).' }
  const [r0, c] = head
  const checks = []
  let other = null
  for (let r = r0 + 1; r < rows.length; r++) {
    const row = rows[r] ?? []
    const name = cell(row[c])
    if (!name) break
    if (/^other income/i.test(name)) {
      other = { projected: amt(row[c + 1]) ?? 0, actual: amt(row[c + 2]) ?? 0 }
      continue
    }
    if (!/paycheck/i.test(name)) continue
    const lines = String(row[c + 4] ?? '')
      .split(/\n/)
      .map(parseLine)
      .filter(Boolean)
      .map((l, i) => ({ id: `l${checks.length + 1}-${i + 1}`, ...l, kind: guessKind(l.name) }))
    checks.push({
      id: `p${checks.length + 1}`,
      name: name.slice(0, 40),
      projected: amt(row[c + 1]) ?? 0,
      actual: amt(row[c + 2]) ?? 0,
      date: parseDate(row[c + 3]),
      lines,
    })
  }
  if (!checks.length) return { error: 'No “Paycheck” rows found under the Income heading on this month’s tab.' }

  const distribution = []
  const dist = findHeader(rows, 'distribution accounts')
  if (dist) {
    const [d0, dc] = dist
    for (let r = d0 + 1; r < rows.length; r++) {
      const row = rows[r] ?? []
      const name = cell(row[dc])
      if (!name) break
      distribution.push({ name: name.slice(0, 60), projected: amt(row[dc + 1]) ?? 0, actual: amt(row[dc + 2]) ?? 0, extra: amt(row[dc + 3]) ?? 0 })
    }
  }
  return { checks, other, distribution }
}

// ---------- Saved data ----------

const num = (v) => (Number.isFinite(Number(v)) ? round(Number(v)) : 0)

function normalizeLine(raw, i) {
  if (!raw || typeof raw !== 'object') return null
  const name = cell(raw.name).slice(0, 80)
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : `l${i + 1}`,
    name,
    amount: normalizeAmount(raw.amount) ?? 0,
    kind: KIND_IDS.includes(raw.kind) ? raw.kind : guessKind(name),
    note: cell(raw.note).slice(0, 120),
  }
}

function normalizeCheck(raw, i) {
  if (!raw || typeof raw !== 'object') return null
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : `p${i + 1}`,
    name: cell(raw.name).slice(0, 40) || `Paycheck ${i + 1}`,
    projected: num(raw.projected),
    actual: num(raw.actual),
    date: typeof raw.date === 'string' && isValidDateKey(raw.date) ? raw.date : null,
    lines: (Array.isArray(raw.lines) ? raw.lines : []).map(normalizeLine).filter(Boolean),
  }
}

export function normalizeMonth(raw) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.checks)) return null
  return {
    checks: raw.checks.map(normalizeCheck).filter(Boolean),
    other: raw.other && typeof raw.other === 'object' ? { projected: num(raw.other.projected), actual: num(raw.other.actual) } : null,
    distribution: (Array.isArray(raw.distribution) ? raw.distribution : [])
      .filter((d) => d && typeof d === 'object' && cell(d.name))
      .map((d) => ({ name: cell(d.name).slice(0, 60), projected: num(d.projected), actual: num(d.actual), extra: num(d.extra) })),
    edited: raw.edited === true,
    readAt: typeof raw.readAt === 'string' ? raw.readAt : null,
  }
}

/** { months: { 'YYYY-MM': month } } */
export function normalizePaychecks(raw) {
  const months = {}
  const src = raw && typeof raw === 'object' && raw.months && typeof raw.months === 'object' ? raw.months : {}
  for (const [k, v] of Object.entries(src)) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(k)) continue
    const m = normalizeMonth(v)
    if (m) months[k] = m
  }
  return { months }
}

/**
 * Put a month read from the spreadsheet into your paychecks. A month you've edited is kept,
 * unless `force` (you pressed "Refresh from spreadsheet" and said yes).
 */
export function mergeSheetMonth(paychecks, month, parsed, readAt, { force = false } = {}) {
  const had = paychecks.months[month]
  if (had?.edited && !force) return paychecks
  const next = normalizeMonth({ ...parsed, edited: false, readAt })
  const body = (m) => JSON.stringify([m.checks, m.other, m.distribution])
  if (had && !had.edited && body(had) === body(next)) return paychecks // nothing new: keep it as it is
  return { ...paychecks, months: { ...paychecks.months, [month]: next } }
}

// ---------- Editing (marks the month as yours) ----------

function editMonth(paychecks, month, fn) {
  const m = paychecks.months[month]
  if (!m) return paychecks
  return { ...paychecks, months: { ...paychecks.months, [month]: { ...fn(m), edited: true } } }
}
const mapCheck = (m, id, fn) => ({ ...m, checks: m.checks.map((c) => (c.id === id ? fn(c) : c)) })

/** Change a paycheck's projected / actual amount or date. */
export const editCheck = (pc, month, id, fields) =>
  editMonth(pc, month, (m) =>
    mapCheck(m, id, (c) => normalizeCheck({ ...c, ...fields, lines: c.lines }, 0)),
  )

export const addLine = (pc, month, checkId, fields) =>
  editMonth(pc, month, (m) =>
    mapCheck(m, checkId, (c) => ({ ...c, lines: [...c.lines, normalizeLine({ ...fields, id: newId('l') }, c.lines.length)] })),
  )

export const editLine = (pc, month, checkId, lineId, fields) =>
  editMonth(pc, month, (m) =>
    mapCheck(m, checkId, (c) => ({ ...c, lines: c.lines.map((l, i) => (l.id === lineId ? normalizeLine({ ...l, ...fields, id: l.id }, i) : l)) })),
  )

export const deleteLine = (pc, month, checkId, lineId) =>
  editMonth(pc, month, (m) => mapCheck(m, checkId, (c) => ({ ...c, lines: c.lines.filter((l) => l.id !== lineId) })))

// ---------- What the page shows ----------

/** A paycheck's amount: what came in if it's arrived, otherwise what's projected. */
export const checkAmount = (c) => (c.actual > 0 ? c.actual : c.projected)

/**
 * The month: totals for the navy strip and a status for each paycheck.
 * status: 'received' | 'next' | 'expected' | 'late' (date passed, nothing in yet)
 */
export function paycheckMonth(m, today) {
  if (!m) return null
  let nextFound = false
  const checks = [...m.checks]
    .sort((a, b) => (a.date ?? '9999').localeCompare(b.date ?? '9999'))
    .map((c) => {
      let status = 'expected'
      if (c.actual > 0) status = 'received'
      else if (c.date && c.date < today) status = 'late'
      else if (!nextFound) {
        status = 'next'
        nextFound = true
      }
      const amount = checkAmount(c)
      const assigned = sum(c.lines.map((l) => l.amount))
      return {
        ...c,
        status,
        amount,
        assigned,
        unassigned: round(amount - assigned),
        days: c.date ? daysBetween(today, c.date) : null,
      }
    })
  const received = checks.filter((c) => c.status === 'received')
  const toCome = checks.filter((c) => c.status !== 'received')
  const lines = checks.flatMap((c) => c.lines)
  const byKind = Object.fromEntries(LINE_KINDS.map((k) => [k.id, sum(lines.filter((l) => l.kind === k.id).map((l) => l.amount))]))
  return {
    checks,
    cameIn: sum(received.map((c) => c.actual)) + (m.other?.actual ?? 0),
    receivedCount: received.length,
    overProjected: round(sum(received.map((c) => c.actual)) - sum(received.map((c) => c.projected))),
    otherIn: m.other?.actual ?? 0,
    stillToCome: sum(toCome.map((c) => c.projected)),
    toComeCount: toCome.length,
    toComeDates: toCome.map((c) => c.date).filter(Boolean),
    planned: sum(checks.map((c) => c.amount)),
    byKind,
    distribution: m.distribution,
  }
}

/** The next paycheck not yet in, from this month or next: { name, date, amount, days } or null. */
export function nextPayday(paychecks, today) {
  const keys = Object.keys(paychecks?.months ?? {})
    .filter((k) => k >= today.slice(0, 7))
    .sort()
  for (const k of keys) {
    const c = paychecks.months[k].checks
      .filter((x) => !(x.actual > 0) && x.date && x.date >= today)
      .sort((a, b) => a.date.localeCompare(b.date))[0]
    if (c) return { month: k, name: c.name, date: c.date, amount: c.projected, days: daysBetween(today, c.date) }
  }
  return null
}
