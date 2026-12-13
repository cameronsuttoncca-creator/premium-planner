// Money source (Step 101): where Budget, Other Financials, reports and Paychecks get their
// numbers. 'sheet' reads your spreadsheet (read-only) as before; 'app' stops reading it and keeps
// the last copy in the app. Your spreadsheet is never changed either way.

const n = (v) => (Array.isArray(v) ? v.length : 0)

/** What the app holds from the spreadsheet, as rows of { label, value } (only the kinds it has). */
export function copySummary(budget, paychecks) {
  const rows = []
  const add = (label, count, unit = '') => {
    if (count > 0) rows.push({ label, value: `${count.toLocaleString()}${unit}` })
  }
  add('Transactions', n(budget?.transactions))
  add('Accounts', n(budget?.accounts?.list))
  add('Net worth months', n(budget?.netWorth?.history))
  add('Savings accounts', n(budget?.savings?.accounts))
  add('Goals', n(budget?.goals?.items))
  add('Debts', n(budget?.debt?.debts))
  add('Investment accounts', n(budget?.investments?.accounts))
  const checks = Object.values(paychecks?.months ?? {}).reduce((sum, m) => sum + n(m?.checks), 0)
  add('Paychecks', checks)
  add('Cards', n(budget?.overview?.cards))
  if (budget?.report) rows.push({ label: 'Monthly reports', value: '✓' })
  return rows
}

/** True when there's something in the app to keep, so "App" can be chosen. */
export function canKeepInApp(budget) {
  return n(budget?.transactions) > 0 || Boolean(budget?.copiedAt)
}

/** "Last copied Dec 13, 9:40 AM" or "Not copied yet". */
export function copiedText(copiedAt) {
  if (!copiedAt) return 'Not copied yet'
  const d = new Date(copiedAt)
  return `Last copied ${d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}, ${d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}`
}
