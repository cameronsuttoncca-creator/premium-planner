// What's saved about closing months (Step 284), in budget.closes: see monthClose.js for what each part is.
// On its own, so reading the planner's data doesn't need the rules of the page.

import { isValidDateKey } from './dates'

const KEEP_ROWS = 12 // closed months that keep their rows; older ones keep their totals
const round = (n) => Math.round(n * 100) / 100
const isMonth = (k) => /^\d{4}-(0[1-9]|1[0-2])$/.test(k)
const text = (v, max) => (typeof v === 'string' && v.length <= max ? v : null)

/** Clean what's saved about closing months, or null when there is nothing. */
export function normalizeCloses(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const out = {}
  for (const [month, v] of Object.entries(raw)) {
    if (!isMonth(month) || !v || typeof v !== 'object') continue
    const ok = [...new Set((Array.isArray(v.ok) ? v.ok : []).filter((x) => text(x, 300)))].slice(-500)
    const balances = {}
    for (const [id, b] of Object.entries(v.balances && typeof v.balances === 'object' ? v.balances : {})) {
      if (b && Number.isFinite(b.bank) && isValidDateKey(b.on)) balances[id] = { bank: round(b.bank), on: b.on, ok: b.ok === true }
    }
    const c = v.closed
    const closed =
      c && typeof c === 'object' && typeof c.at === 'string' && Number.isFinite(Date.parse(c.at)) && [c.in, c.out, c.count].every(Number.isFinite)
        ? { at: c.at, in: round(c.in), out: round(c.out), count: c.count, ...(Array.isArray(c.rows) ? { rows: c.rows.filter((r) => text(r, 400)) } : {}) }
        : null
    if (!ok.length && !Object.keys(balances).length && !closed) continue
    out[month] = { ...(ok.length ? { ok } : {}), ...(Object.keys(balances).length ? { balances } : {}), ...(closed ? { closed } : {}) }
  }
  const withRows = Object.keys(out).filter((m) => out[m].closed?.rows).sort()
  for (const m of withRows.slice(0, -KEEP_ROWS)) delete out[m].closed.rows
  return Object.keys(out).length ? out : null
}
