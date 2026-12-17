// Paychecks (Step 85): each month's paychecks and where every dollar goes.
// Read (read-only) from the Paycheck Log on your spreadsheet's Income Tracker tab:
// "Month | Pay # | Pay Date | Projected | Actual | Variance | Allocation Notes", one row per
// paycheck; the Allocation Notes cell holds lines like "- $512.40: Card bill". Once you edit a
// month in the app, your copy is kept and the spreadsheet no longer replaces it (unless you ask).

import { addDays, daysBetween, isValidDateKey } from './dates'
import { normalizeAmount, parseSignedAmount } from './money'
import { parseDate } from './budget'

const MONTH_SHORT = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']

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

/**
 * One allocation line → { amount, name, note } or null. The amount and name can be split by
 * ":" or "-": "- $356.62: Travel Fund ($89 planned + $267 overtime)", "-$40: Card bill", "- $165 - Family".
 */
export function parseLine(text) {
  const m = cell(text).match(/^[-•*–]?\s*\$\s*([\d,]+(?:\.\d+)?)\s*(?::|-|–)\s*(.+)$/) ?? cell(text).match(/^[-•*–]?\s*([\d,]+(?:\.\d+)?)\s*:\s*(.+)$/)
  if (!m) return null
  const amount = normalizeAmount(Number(m[1].replace(/,/g, '')))
  if (amount === null) return null
  let name = m[2].trim()
  let note = ''
  const paren = name.match(/^(.*?)\s*\(([^()]*)\)\s*$/)
  if (paren && paren[1]) [, name, note] = paren
  return { amount, name: name.slice(0, 80), note: note.slice(0, 120) }
}

/** "Dec 2026" / "December 2026" → "2026-12" (null if it isn't a month). */
export function monthKeyOf(text) {
  const m = low(text).match(/^([a-z]+)\.?\s+(\d{4})$/)
  const i = m ? MONTH_SHORT.indexOf(m[1].slice(0, 3)) : -1
  return i >= 0 ? `${m[2]}-${String(i + 1).padStart(2, '0')}` : null
}

/**
 * Read the Income Tracker tab's Paycheck Log. Returns { months: { 'YYYY-MM': { checks, other, distribution } } } or { error }.
 * checks: [{ id, name, projected, actual, date, lines: [{ id, name, amount, kind, note }] }]
 */
export function parsePaycheckLog(rows) {
  let head = null
  for (let r = 0; r < rows.length && !head; r++) {
    const c = (rows[r] ?? []).findIndex((v) => low(v) === 'pay #')
    if (c >= 1 && low(rows[r][c - 1]) === 'month') head = [r, c - 1]
  }
  if (!head) return { error: 'No Paycheck Log found on the Income Tracker tab (looking for a “Month | Pay # | Pay Date” heading).' }
  const [r0, c] = head
  const col = {}
  rows[r0].forEach((v, i) => (col[low(v)] = i))
  const at = (row, name, fallback) => row[col[name] ?? fallback]
  const months = {}
  for (let r = r0 + 1; r < rows.length; r++) {
    const row = rows[r] ?? []
    const name = cell(row[c + 1])
    if (!cell(row[c]) && !name) break
    if (!name) continue
    const date = parseDate(at(row, 'pay date', c + 2))
    const key = monthKeyOf(row[c]) ?? date?.slice(0, 7)
    if (!key) continue
    const month = (months[key] ??= { checks: [], other: null, distribution: [] })
    const n = month.checks.length + 1
    const lines = String(at(row, 'allocation notes', c + 6) ?? '')
      .split(/\n/)
      .map(parseLine)
      .filter(Boolean)
      .map((l, i) => ({ id: `l${n}-${i + 1}`, ...l, kind: guessKind(l.name) }))
    month.checks.push({
      id: `p${n}`,
      name: name.slice(0, 40),
      projected: amt(at(row, 'projected', c + 3)) ?? 0,
      actual: amt(at(row, 'actual', c + 4)) ?? 0,
      date,
      lines,
    })
  }
  if (!Object.keys(months).length) return { error: 'The Paycheck Log on the Income Tracker tab has no paychecks yet.' }
  return { months }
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
    planned: raw.planned === true, // Step 130: planned ahead in the app from your pay schedule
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
  const leftoverRule = normalizeLeftoverRule(raw?.leftoverRule)
  return leftoverRule ? { months, leftoverRule } : { months }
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

/** Put every month from the Paycheck Log in. `forceMonth` also replaces your edits to that one month. */
export function mergeSheetLog(paychecks, months, readAt, { forceMonth = null } = {}) {
  let next = paychecks
  for (const [key, m] of Object.entries(months)) next = mergeSheetMonth(next, key, m, readAt, { force: key === forceMonth })
  return next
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

// ---------- Planning months ahead (Step 130) ----------

/** You're paid every week. */
export const PAY_EVERY_DAYS = 7

const monthAfter = (key, n) => {
  const [y, m] = key.split('-').map(Number)
  const d = new Date(y, m - 1 + n, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

/** Your latest paycheck with a date, in any month before `month`: the one future plans start from. */
export function latestCheck(paychecks, month) {
  let best = null
  for (const [k, m] of Object.entries(paychecks?.months ?? {})) {
    if (k >= month) continue
    for (const c of m.checks) if (c.date && (!best || c.date > best.date)) best = c
  }
  return best
}

/** Paydays in `month`, counting on a week at a time from your latest paycheck before it. */
export function plannedPaydays(paychecks, month) {
  const last = latestCheck(paychecks, month)
  if (!last) return []
  const days = []
  let d = last.date
  while (d.slice(0, 7) <= month) {
    d = addDays(d, PAY_EVERY_DAYS)
    if (d.slice(0, 7) === month) days.push(d)
  }
  return days
}

const copyLines = (lines) => lines.map((l, i) => normalizeLine({ ...l, id: newId('l') }, i))

/**
 * Plan a month ahead: a paycheck on each payday, each starting like your latest paycheck
 * ('schedule') or like the paycheck in the same place last month ('copy'). Planned months count
 * as edited, so the spreadsheet never replaces them unless you ask.
 */
export function planMonth(paychecks, month, how = 'schedule') {
  const dates = plannedPaydays(paychecks, month)
  if (!dates.length) return paychecks
  const last = latestCheck(paychecks, month)
  const prev = how === 'copy' ? paychecks.months[monthAfter(month, -1)]?.checks ?? [] : []
  const checks = dates.map((date, i) => {
    const from = prev.length ? prev[Math.min(i, prev.length - 1)] : last
    return normalizeCheck({ id: newId('p'), name: `Paycheck ${i + 1}`, projected: checkAmount(from), actual: 0, date, lines: copyLines(from.lines) }, i)
  })
  return { ...paychecks, months: { ...paychecks.months, [month]: normalizeMonth({ checks, other: null, distribution: [], edited: true, planned: true }) } }
}

/** Take a month off (used for a planned month you no longer want). */
export function removeMonth(paychecks, month) {
  if (!paychecks.months[month]) return paychecks
  const months = { ...paychecks.months }
  delete months[month]
  return { ...paychecks, months }
}

/** The row of months above the page: this month and the next `n - 1`. */
export function monthStrip(paychecks, from, n = 7) {
  return Array.from({ length: n }, (_, i) => {
    const key = monthAfter(from, i)
    const m = paychecks?.months?.[key]
    return { key, has: Boolean(m), planned: Boolean(m?.planned), count: m?.checks.length ?? 0, total: m ? sum(m.checks.map(checkAmount)) : 0 }
  })
}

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

/**
 * Step 85.2: Distribution accounts for a month, from the Savings Tracker's planned and actual
 * contributions by month: [{ name, planned, actual, diff }] or null. The tab has no year, so it
 * only applies to months in this year. Accounts with nothing planned or moved that month are left out.
 */
export function distributionFor(savings, month, today) {
  const flows = savings?.flows
  const year = savings?.flowsYear ?? Number(today.slice(0, 4))
  if (!flows?.length || Number(month.slice(0, 4)) !== year) return null
  const i = Number(month.slice(5, 7)) - 1
  const rows = flows
    .map((f) => ({ name: f.name, planned: f.planned[i] ?? null, actual: f.actual[i] ?? null }))
    .filter((r) => r.planned || r.actual)
    .map((r) => ({ ...r, diff: round((r.actual ?? 0) - (r.planned ?? 0)) }))
  if (!rows.length) return null
  return {
    rows,
    planned: sum(rows.map((r) => r.planned)),
    actual: sum(rows.map((r) => r.actual)),
  }
}

/**
 * Step 114 / 115: Distribution accounts worked out in the app, following the Savings Tracker's rules.
 * Rows: only the tracker's destinations (General Savings, Travel Fund, …), in its order.
 * Planned: the tracker's typed-in planned amounts for the year they were copied; other years use
 * the month's paycheck lines marked Savings (matched to a destination).
 * Actual: like the tracker's formula, Account Transfers between a destination and Main Checking
 * (or any account that isn't a destination) — money in is +, money taken back out is −.
 * Moves between two destinations (savings to savings) and card payments don't count.
 * A move entered with a To account counts once even if its other half is also logged.
 */
export function appDistribution(month, paycheckMonth, transactions, savings) {
  const names = (savings?.flows?.length ? savings.flows : savings?.accounts ?? []).map((f) => f.name).filter(Boolean)
  if (!names.length) return null
  const key = (n) => String(n ?? '').trim().toLowerCase()
  const rows = names.map((name) => ({ name, planned: null, actual: null }))
  const byKey = new Map(rows.map((r) => [key(r.name), r]))
  const isDest = (n) => byKey.has(key(n))
  const add = (n, field, v) => {
    const r = byKey.get(key(n))
    if (r && v) r[field] = round((r[field] ?? 0) + v)
  }
  const mi = Number(month.slice(5, 7)) - 1
  const flowsYear = savings?.flowsYear ?? null
  if (savings?.flows?.length && flowsYear === Number(month.slice(0, 4))) {
    for (const f of savings.flows) add(f.name, 'planned', f.planned?.[mi] ?? 0)
  } else {
    for (const c of paycheckMonth?.checks ?? []) for (const ln of c.lines) if (ln.kind === 'savings') add(ln.name, 'planned', ln.amount)
  }
  const moves = (transactions ?? []).filter((t) => t.type === 'transfer' && t.date.slice(0, 7) === month && t.category === 'Account Transfer')
  const paired = moves.filter((t) => t.toAccount)
  const used = new Set()
  for (const t of paired) {
    const amt = Math.abs(t.amount)
    if (isDest(t.toAccount) && !isDest(t.account)) add(t.toAccount, 'actual', amt)
    else if (isDest(t.account) && !isDest(t.toAccount)) add(t.account, 'actual', -amt)
  }
  const otherDest = (desc, own) => names.some((n) => key(n) !== key(own) && key(desc).includes(key(n)))
  for (const t of moves) {
    if (t.toAccount || t.pairId || !isDest(t.account)) continue
    // The other half of a move already counted from its To account side.
    const twin = paired.find((o) => !used.has(o.id) && o.date === t.date && Math.abs(o.amount) === Math.abs(t.amount) && (key(o.toAccount) === key(t.account) || key(o.account) === key(t.account)))
    if (twin) {
      used.add(twin.id)
      continue
    }
    const desc = t.description ?? ''
    const withChecking = /^transfer\b.*\bmain checking\b/i.test(desc)
    if (withChecking || (t.origin !== 'sheet' && !otherDest(desc, t.account))) add(t.account, 'actual', t.amount)
  }
  const list = rows.filter((r) => r.planned || r.actual).map((r) => ({ ...r, diff: round((r.actual ?? 0) - (r.planned ?? 0)) }))
  if (!list.length) return null
  return { rows: list, planned: sum(list.map((r) => r.planned)), actual: sum(list.map((r) => r.actual)) }
}

/** Names for the "To account" box besides your accounts: the Savings Tracker's destinations. */
export function trackerNames(savings) {
  return (savings?.flows?.length ? savings.flows : savings?.accounts ?? []).map((f) => f.name).filter(Boolean)
}

// ---------- Leftover rule (Batch 2): give a paycheck's unassigned money a job ----------

/** How leftover money is shared: all to one account, by percentages, or fixed amounts with the rest to one. */
export const LEFTOVER_MODES = [
  { id: 'one', label: 'All to one account' },
  { id: 'percent', label: 'Split by percentages' },
  { id: 'fixed', label: 'Fixed amounts, rest to one' },
]
const MODE_IDS = LEFTOVER_MODES.map((m) => m.id)

const cleanParts = (list, key) =>
  (Array.isArray(list) ? list : [])
    .map((x) => ({ name: cell(x?.name).slice(0, 80), [key]: num(x?.[key]) }))
    .filter((x) => x.name && x[key] > 0)
    .slice(0, 8)

/** { mode, to, parts: [{ name, percent }] | [{ name, amount }] } or null when not set. */
export function normalizeLeftoverRule(raw) {
  if (!raw || typeof raw !== 'object' || !MODE_IDS.includes(raw.mode)) return null
  const to = cell(raw.to).slice(0, 80)
  if (raw.mode === 'one') return to ? { mode: 'one', to, parts: [] } : null
  if (raw.mode === 'percent') {
    const parts = cleanParts(raw.parts, 'percent')
    return parts.length ? { mode: 'percent', to: '', parts } : null
  }
  const parts = cleanParts(raw.parts, 'amount')
  return to ? { mode: 'fixed', to, parts } : null
}

/** What's wrong with a rule before saving it ('' when it's fine). */
export function leftoverRuleProblem(rule) {
  if (!rule || !MODE_IDS.includes(rule.mode)) return 'Please choose how to share the leftover.'
  if (rule.mode !== 'percent' && !cell(rule.to)) return 'Please choose the account that gets the rest.'
  if (rule.mode === 'percent') {
    const parts = cleanParts(rule.parts, 'percent')
    if (!parts.length) return 'Please add at least one account and its percentage.'
    const total = round(parts.reduce((t, x) => t + x.percent, 0))
    if (total !== 100) return `The percentages add up to ${total}%. They need to add up to 100%.`
  }
  return ''
}

export function setLeftoverRule(paychecks, rule) {
  const clean = normalizeLeftoverRule(rule)
  const { leftoverRule: _old, ...rest } = paychecks
  return clean ? { ...rest, leftoverRule: clean } : rest
}

/**
 * The lines a rule suggests for `left` dollars: [{ name, amount, kind, note }]. Percentages are
 * rounded to cents and the last share takes any leftover cent, so the lines always add up to `left`.
 * Fixed amounts are paid in order until the money runs out; the rest goes to `to`.
 */
export function leftoverLines(rule, left) {
  const r = normalizeLeftoverRule(rule)
  const total = round(left)
  if (!r || !(total > 0)) return []
  const line = (name, amount) => ({ name, amount: round(amount), kind: guessKind(name), note: 'Leftover' })
  if (r.mode === 'one') return [line(r.to, total)]
  const out = []
  if (r.mode === 'percent') {
    let given = 0
    r.parts.forEach((p, i) => {
      const a = i === r.parts.length - 1 ? round(total - given) : round((total * p.percent) / 100)
      given = round(given + a)
      if (a > 0) out.push(line(p.name, a))
    })
    return out
  }
  let rest = total
  for (const p of r.parts) {
    const a = Math.min(p.amount, rest)
    if (a <= 0) break
    out.push(line(p.name, a))
    rest = round(rest - a)
  }
  if (rest > 0) out.push(line(r.to, rest))
  return out
}

/** Add several lines to a paycheck at once (the leftover suggestion you confirmed). */
export const addLines = (pc, month, checkId, lines) =>
  editMonth(pc, month, (m) =>
    mapCheck(m, checkId, (c) => ({ ...c, lines: [...c.lines, ...lines.map((l, i) => normalizeLine({ ...l, id: newId('l') }, c.lines.length + i))] })),
  )

/** Names to offer in the leftover rule: your Savings Tracker accounts, then savings lines you've used. */
export function leftoverNames(paychecks, savings) {
  const names = new Set(trackerNames(savings))
  for (const m of Object.values(paychecks?.months ?? {})) for (const c of m.checks) for (const l of c.lines) if (l.kind === 'savings') names.add(l.name)
  return [...names]
}
