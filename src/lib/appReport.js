// Step 105: the Monthly Report and Year view worked out by the app from your transactions, for when
// money is kept in the app. They're built in the same shape as the spreadsheet's report and annual
// summary, so the page shows them exactly the same way. Also: plain-English insights, and a check that
// compares the app's numbers with the copy of the spreadsheet's report.

import { addMonths, budgetMonth, monthOf } from './budget'
import { money } from './finance'
import { formatMoney } from './money'
import { parseMonthText } from './moneyPlans'
import { monthFigures, budgetSection, budgetLines } from './reportView'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

const round = (n) => Math.round(n * 100) / 100
const cents = (n) => formatMoney(n)
const whole = (n) => formatMoney(Math.abs(n), { whole: true })
const total = (list) => list.reduce((c, t) => c + Math.round(t.amount * 100), 0) / 100

const isSpending = (t) => (t.type === 'expense' || t.type === 'bill') && t.amount !== 0
const isIncome = (t) => t.type === 'income'
const inMonth = (list, month) => list.filter((t) => monthOf(t.date) === month)
const rate = (kept, income) => (income > 0 ? Math.round((kept / income) * 1000) / 10 : null)

/** "2026-11" → "November 2026". */
export const longMonth = (month) => `${LONG[Number(month.slice(5)) - 1]} ${month.slice(0, 4)}`

/** The month the copied spreadsheet report is for ("2026-11"), or null. */
export function copiedReportMonth(report) {
  return report?.month ? parseMonthText(report.month.replace(/\s+/g, ' ').trim().toLowerCase()) : null
}

/** The month the report opens on: the copied report's month while it's there (and not in the future), otherwise this month. */
export function startMonth(budget, today) {
  const copy = copiedReportMonth(budget?.report)
  const now = today.slice(0, 7)
  return copy && copy <= now ? copy : now
}

/** Income for a month, grouped by category (or description when there's no category). */
function incomeBySource(list) {
  const out = new Map()
  for (const t of list.filter(isIncome)) {
    const name = t.category || t.description || 'Other income'
    const key = name.toLowerCase()
    const at = out.get(key) ?? { name, cents: 0 }
    at.cents += Math.round(t.amount * 100)
    out.set(key, at)
  }
  return out
}

/**
 * A month's report, worked out from transactions, in the same shape as the spreadsheet's:
 * { month, prepared, sections: [{ title, labelHeading, columns, rows: [{ label, values }], bullets }] }.
 * null when the month has no transactions at all.
 */
export function appReport(budget, month) {
  const list = inMonth(budget.transactions, month)
  if (!list.length) return null
  const prev = addMonths(month, -1)
  const before = inMonth(budget.transactions, prev)
  const now = budgetMonth(budget, month)
  const last = budgetMonth(budget, prev)
  const hasPrior = before.length > 0

  // Income, by source, this month and last.
  const a = incomeBySource(list)
  const b = incomeBySource(before)
  const keys = [...new Set([...a.keys(), ...b.keys()])]
  const incomeRows = keys
    .map((k) => {
      const x = (a.get(k)?.cents ?? 0) / 100
      const y = (b.get(k)?.cents ?? 0) / 100
      return { label: a.get(k)?.name ?? b.get(k).name, x, y }
    })
    .sort((p, q) => q.x - p.x || q.y - p.y)
    .map((r) => ({ label: r.label, values: [cents(r.x), hasPrior ? cents(r.y) : '', hasPrior ? cents(round(r.x - r.y)) : ''] }))
  incomeRows.push({ label: 'Total income', values: [cents(now.income), hasPrior ? cents(last.income) : '', hasPrior ? cents(round(now.income - last.income)) : ''] })

  // The budget, category by category (only ones with a plan or spending).
  const rows = [...now.groups.flatMap((g) => g.rows), ...now.unbudgeted].filter((r) => r.planned || r.spent)
  const status = { over: 'Over Budget', near: 'Near limit', ok: 'On Track', unbudgeted: 'Not in plan' }
  const budgetRows = rows.map((r) => ({ label: r.name, values: [cents(r.spent), cents(r.planned ?? 0), status[r.status] ?? 'On Track'] }))
  if (budgetRows.length) budgetRows.push({ label: 'All categories', values: [cents(now.spent), cents(now.planned), now.planned && now.spent > now.planned ? 'Over Budget' : 'On Track'] })

  const keptNow = round(now.income - now.spent)
  const keptLast = round(last.income - last.spent)
  const rNow = rate(keptNow, now.income)
  const rLast = rate(keptLast, last.income)
  const sections = [
    { title: 'Income', labelHeading: 'Source', columns: ['This month', 'Prior month', 'Change'], rows: incomeRows, bullets: [] },
    {
      // Only feeds the four figures on top; not shown as a table of its own.
      title: 'Cash flow',
      hidden: true,
      labelHeading: '',
      columns: ['This month', 'Prior month'],
      rows: [
        { label: 'Total spending', values: [cents(now.spent), hasPrior ? cents(last.spent) : ''] },
        { label: 'Net cash flow', values: [cents(keptNow), hasPrior ? cents(keptLast) : ''] },
        { label: 'Savings rate', values: [rNow == null ? '' : `${rNow.toFixed(1)}%`, hasPrior && rLast != null ? `${rLast.toFixed(1)}%` : ''] },
      ],
      bullets: [],
    },
    { title: 'Budget comparison', labelHeading: 'Category', columns: ['Actual', 'Budget', 'Status'], rows: budgetRows, bullets: [] },
    { title: 'Insights', labelHeading: '', columns: [], rows: [], bullets: monthInsights(budget, month) },
  ]
  return { month: longMonth(month), prepared: 'Worked out from your transactions', sections, app: true }
}

/**
 * Step 105 (design IN1): 3–5 plain sentences about a month, from its transactions: what was kept
 * compared with last month, categories over plan, the biggest change, the biggest purchase, and
 * anything still needing a category.
 */
export function monthInsights(budget, month) {
  const list = inMonth(budget.transactions, month)
  if (!list.length) return []
  const prev = addMonths(month, -1)
  const prevName = LONG[Number(prev.slice(5)) - 1]
  const now = budgetMonth(budget, month)
  const last = budgetMonth(budget, prev)
  const hasPrior = inMonth(budget.transactions, prev).length > 0
  const out = []

  const kept = round(now.income - now.spent)
  const r = rate(kept, now.income)
  const rLast = hasPrior ? rate(round(last.income - last.spent), last.income) : null
  if (kept < 0) out.push(`You spent ${whole(kept)} more than came in.`)
  else if (r != null) {
    const vs = rLast == null ? '' : r > rLast ? `, up from ${Math.round(rLast)}% in ${prevName}` : r < rLast ? `, down from ${Math.round(rLast)}% in ${prevName}` : `, the same as ${prevName}`
    out.push(`You kept ${whole(kept)} (${Math.round(r)}% of what came in)${vs}.`)
  }

  const rows = [...now.groups.flatMap((g) => g.rows), ...now.unbudgeted]
  const over = rows.filter((x) => x.planned && x.spent > x.planned).sort((p, q) => q.spent - q.planned - (p.spent - p.planned))
  if (over.length === 1) out.push(`${over[0].name} went ${whole(over[0].spent - over[0].planned)} over plan.`)
  else if (over.length > 1) {
    const top = over.slice(0, 2)
    const more = over.length > 2 ? `, and ${over.length - 2} more` : ''
    out.push(`${top[0].name} and ${top[1].name} went over plan, by ${whole(top[0].spent - top[0].planned)} and ${whole(top[1].spent - top[1].planned)}${more}.`)
  }

  if (hasPrior) {
    const change = rows.map((x) => ({ name: x.name, diff: round(x.spent - x.lastMonth) })).filter((x) => Math.abs(x.diff) >= 1)
    const big = change.sort((p, q) => Math.abs(q.diff) - Math.abs(p.diff))[0]
    if (big) out.push(`${big.name} was ${whole(big.diff)} ${big.diff > 0 ? 'more' : 'less'} than ${prevName}.`)
  }

  const biggest = list.filter((t) => isSpending(t) && t.amount < 0).sort((p, q) => p.amount - q.amount)[0]
  if (biggest) out.push(`Biggest single purchase: ${whole(biggest.amount)}${biggest.description ? ` at ${biggest.description}` : ''}${biggest.category ? ` (${biggest.category})` : ''}.`)

  const loose = list.filter((t) => isSpending(t) && t.amount < 0 && !t.category).length
  if (loose && out.length < 5) out.push(`${loose} ${loose === 1 ? 'purchase still needs' : 'purchases still need'} a category.`)
  return out.slice(0, 5)
}

// ---------- The check card (design CK1) ----------

const NEAR = 0.5 // dollars apart that still count as the same (rounding)

/**
 * Compare the app's report for a month with the copied spreadsheet report for the same month:
 * { rows: [{ key, label, app, sheet, same }], matches, count, apart, onlyInApp: [transactions] }.
 * null when there's nothing to compare.
 */
export function compareWithSheet(budget, month) {
  const sheet = budget.report
  if (!sheet || copiedReportMonth(sheet) !== month) return null
  const mine = appReport(budget, month) ?? { sections: [] }
  const a = Object.fromEntries(monthFigures(mine).map((f) => [f.key, f]))
  const s = Object.fromEntries(monthFigures(sheet).map((f) => [f.key, f]))
  const rows = []
  for (const key of ['income', 'spending', 'net', 'rate']) {
    if (!s[key]) continue
    const av = a[key]?.value ?? 0
    const sv = s[key].value
    const isRate = key === 'rate'
    const same = sv != null && Math.abs(av - sv) <= (isRate ? 0.1 : NEAR)
    rows.push({ key, label: s[key].label, app: isRate ? `${(a[key]?.value ?? 0).toFixed(1)}%` : whole(av), sheet: isRate ? `${(sv ?? 0).toFixed(1)}%` : sv == null ? '—' : whole(sv), same, diff: sv == null ? null : round(av - sv) })
  }
  const sLines = budgetLines(budgetSection(sheet))
  if (sLines?.lines.length) {
    const aLines = budgetLines(budgetSection(mine))
    const mineBy = new Map((aLines?.lines ?? []).map((l) => [l.label.toLowerCase(), l.actual ?? 0]))
    const same = sLines.lines.filter((l) => Math.abs((mineBy.get(l.label.toLowerCase()) ?? 0) - (l.actual ?? 0)) <= NEAR).length
    rows.push({ key: 'lines', label: 'Budget lines that match', app: `${same}`, sheet: `${sLines.lines.length}`, same: same === sLines.lines.length, diff: null })
  }
  const apart = rows.filter((r) => !r.same && r.diff != null && r.key !== 'rate').reduce((m, r) => Math.max(m, Math.abs(r.diff)), 0)
  return {
    rows,
    matches: rows.filter((r) => r.same).length,
    count: rows.length,
    apart,
    onlyInApp: inMonth(budget.transactions, month)
      .filter((t) => t.origin !== 'sheet' && t.type !== 'transfer')
      .sort((p, q) => (p.date < q.date ? 1 : p.date > q.date ? -1 : 0)),
  }
}

// ---------- The Year view ----------

/**
 * A year, in the same shape as the spreadsheet's Annual Financial Summary:
 * { year, months, compare, categories, snapshot: [], copied: ['Jan', ...] }.
 * Months before the copy was made use the copied spreadsheet figures when there are any (listed in
 * `copied`, shown paler); every other month is worked out from transactions, up to this month.
 */
export function appAnnual(budget, year, today) {
  const sheet = budget.annual
  const copyMonth = budget.copiedAt ? budget.copiedAt.slice(0, 7) : null
  const sheetYear = sheet ? sheet.year || (copyMonth ? copyMonth.slice(0, 4) : '') : ''
  const sheetGrid = sheet && String(sheetYear).includes(String(year)) ? sheet.months : null
  const sheetCell = (label, m) => {
    const r = sheetGrid?.rows.find((x) => x.label.toLowerCase().startsWith(label))
    const i = sheetGrid?.columns.findIndex((c) => c.toLowerCase().startsWith(m.toLowerCase())) ?? -1
    return r && i >= 0 ? money(r.values[i]) : null
  }
  const thisMonth = today.slice(0, 7)
  const income = []
  const spending = []
  const copied = []
  MONTHS.forEach((m, i) => {
    const key = `${year}-${String(i + 1).padStart(2, '0')}`
    const si = sheetCell('total income', m)
    const ss = sheetCell('total spending', m)
    // Step 194: once you've added something to a month whose spreadsheet rows are here too, those rows
    // are the fuller record (and what the month's own report uses).
    const rows = inMonth(budget.transactions, key)
    const added = rows.some((t) => t.origin === 'sheet') && rows.some((t) => t.origin !== 'sheet' && t.type !== 'transfer')
    if (copyMonth && key < copyMonth && si != null && ss != null && !added) {
      income.push(si)
      spending.push(ss)
      copied.push(m)
      return
    }
    if (key > thisMonth || !rows.length) {
      income.push(null)
      spending.push(null)
      return
    }
    const b = budgetMonth(budget, key)
    income.push(b.income)
    spending.push(b.spent)
  })
  const counted = income.filter((v) => v != null).length
  if (!counted) return null
  const add = (vals) => round(vals.reduce((s, v) => s + (v ?? 0), 0))
  const yIn = add(income)
  const ySp = add(spending)
  const cell = (v) => (v == null ? '–' : cents(v))
  const months = {
    labelHeading: 'Metric',
    columns: [...MONTHS, 'Year total'],
    rows: [
      { label: 'Total income', values: [...income.map(cell), cents(yIn)] },
      { label: 'Total spending', values: [...spending.map(cell), cents(ySp)] },
    ],
  }

  // This year vs last year, when last year has transactions. Step 194: while the year is
  // still going, only up to the same day, so part of a year isn't held against a whole one.
  const running = String(year) === today.slice(0, 4) && today.slice(5) < '12-31'
  const lastYear = budget.transactions.filter(
    (t) => t.date.startsWith(`${year - 1}-`) && (!running || t.date.slice(5) <= today.slice(5)),
  )
  let compare = null
  if (lastYear.length) {
    const pIn = total(lastYear.filter(isIncome))
    const pSp = -total(lastYear.filter(isSpending))
    const yr = rate(yIn - ySp, yIn)
    const pr = rate(pIn - pSp, pIn)
    compare = {
      labelHeading: 'Metric',
      columns: ['This year', 'Prior year', 'Change'],
      rows: [
        { label: 'Total income', values: [cents(yIn), cents(pIn), cents(round(yIn - pIn))] },
        { label: 'Total spending', values: [cents(ySp), cents(pSp), cents(round(ySp - pSp))] },
        { label: 'Savings rate', values: [yr == null ? '–' : `${yr.toFixed(1)}%`, pr == null ? '–' : `${pr.toFixed(1)}%`, yr == null || pr == null ? '–' : `${(yr - pr).toFixed(1)} pts`] },
      ],
    }
  }

  // Where it went: spending by category over the year.
  const byCat = new Map()
  for (const t of budget.transactions.filter((x) => x.date.startsWith(`${year}-`) && x.date.slice(0, 7) <= thisMonth && isSpending(x))) {
    const name = t.category || 'No category'
    const at = byCat.get(name.toLowerCase()) ?? { name, cents: 0 }
    at.cents -= Math.round(t.amount * 100)
    byCat.set(name.toLowerCase(), at)
  }
  const catTotal = [...byCat.values()].reduce((s, c) => s + c.cents, 0)
  const categories = catTotal > 0
    ? {
        labelHeading: 'Category',
        columns: ['This year', '% of spending', 'Monthly avg'],
        rows: [...byCat.values()]
          .filter((c) => c.cents > 0)
          .sort((p, q) => q.cents - p.cents)
          .map((c) => ({ label: c.name, values: [cents(c.cents / 100), `${((c.cents / catTotal) * 100).toFixed(1)}%`, cents(round(c.cents / 100 / counted))] })),
      }
    : null

  return { year: String(year), months, compare, categories, snapshot: [], copied, app: true, ...(running && compare ? { toDate: true } : {}) }
}
