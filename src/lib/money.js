// Money helpers: amounts are US dollars, stored as numbers rounded to cents.

export const MAX_AMOUNT = 1_000_000_000

/** A clean amount in dollars (rounded to cents), or null. */
export function normalizeAmount(value) {
  if (value === null || value === undefined || value === '') return null
  const n = Number(value)
  if (!Number.isFinite(n) || n < 0 || n > MAX_AMOUNT) return null
  return Math.round(n * 100) / 100
}

/**
 * Read what was typed in the Amount box: "$1,240.50" → 1240.5.
 * Returns null for an empty box, or NaN if it isn't a valid amount.
 */
export function parseAmount(text) {
  const clean = String(text ?? '').replace(/[$,\s]/g, '')
  if (!clean) return null
  if (!/^\d+(\.\d{0,2})?$|^\.\d{1,2}$/.test(clean)) return NaN
  const n = Number(clean)
  return n <= MAX_AMOUNT ? Math.round(n * 100) / 100 : NaN
}

const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' })
const moneyWhole = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 })

/** 1240.5 → "$1,240.50"; with { whole: true } → "$1,241" */
export function formatMoney(amount, { whole = false } = {}) {
  return (whole ? moneyWhole : money).format(amount ?? 0)
}

/** "-$80.25" → -80.25; "(12.00)" → -12; "$1,240" → 1240. NaN if not money. */
export function parseSignedAmount(text) {
  let s = String(text ?? '').trim()
  let sign = 1
  if (/^\(.*\)$/.test(s)) {
    sign = -1
    s = s.slice(1, -1)
  }
  // Step 207: other ways banks write amounts: "12.50-", "12.50 CR", "12.50 DR" and "1.234,56".
  const end = s.match(/\s*(-|CR|DR)$/i)
  if (end && s.length > end[0].length) {
    s = s.slice(0, -end[0].length)
    if (end[1].toUpperCase() !== 'CR') sign = -sign
  }
  s = s.replace(/[$€£\s]/g, '')
  if (/^[-+]?(\d{1,3}(\.\d{3})+|\d+),\d{2}$/.test(s)) s = s.replace(/\./g, '').replace(',', '.')
  s = s.replace(/,/g, '')
  if (s.startsWith('-')) {
    sign = -sign
    s = s.slice(1)
  } else if (s.startsWith('+')) s = s.slice(1)
  if (!/^\d+(\.\d+)?$|^\.\d+$/.test(s)) return NaN
  return sign * Math.round(Number(s) * 100) / 100
}
