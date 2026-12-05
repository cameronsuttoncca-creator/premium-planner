// The Budget page's Year view: income and spending month by month, from the spreadsheet's
// "Income Tracker" and "Expense Tracker" tabs (read-only; the spreadsheet does the math).
// A bar chart compares income with spending each month; the tables below list the details.
// On a phone, the wide month-by-month tables become short lists (totals and averages only).

import { useEffect, useRef, useState } from 'react'
import { useNarrowScreen } from '../hooks/useNarrowScreen'
import { niceTicks, short } from '../lib/chart'
import { formatMoney } from '../lib/money'
import { dropEmpty, gridRow, keep, monthlyTotals } from '../lib/moneyTabs'
import { Stat } from './Budget'
import { ReportTable } from './Report'

const PAD = { top: 16, right: 12, bottom: 30, left: 56 }

export function BudgetYear({ budget, now }) {
  const narrow = useNarrowScreen()
  const { income, expenses } = budget
  const year = budget.annual?.year ?? String(now.getFullYear())
  if (!income && !expenses)
    return (
      <section className="card" data-testid="budget-year-empty">
        <h3 className="card-title">Nothing read yet</h3>
        <p className="card-text">
          The year view comes from your spreadsheet&apos;s &quot;Income Tracker&quot; and &quot;Expense Tracker&quot; tabs. Connect the spreadsheet with
          &quot;Connect spreadsheet&quot;, or press Refresh now if it&apos;s already connected.
        </p>
      </section>
    )

  const months = expenses ? monthlyTotals(expenses.cashFlow) : []
  const ytd = (label) => {
    const row = gridRow(expenses?.cashFlow, label)
    const at = expenses?.cashFlow.columns.findIndex((c) => /^ytd/i.test(c)) ?? -1
    return row && at >= 0 ? row.values[at] || '—' : '—'
  }
  const net = ytd('Net cash flow')

  const tables = [
    income && {
      title: 'Income by month',
      testId: 'year-income-months',
      section: narrow ? keep(income.monthly, ['projected', 'total income', 'vs projected']) : income.monthly,
    },
    income?.bySource.rows.length > 0 && { title: 'Income by source', testId: 'year-income-sources', section: income.bySource },
    expenses?.byCategory.rows.length > 0 && {
      title: 'Spending by category',
      testId: 'year-categories',
      section: narrow ? keep(expenses.byCategory, ['ytd', 'monthly avg', '%']) : dropEmpty(expenses.byCategory),
    },
  ].filter(Boolean)

  return (
    <div data-testid="budget-year">
      {expenses && (
        <section className="bill-stats budget-stats" aria-label={`${year} so far`}>
          <Stat label={`Income · ${year} so far`} value={ytd('Total income')} testId="stat-year-income" />
          <Stat label="Spending so far" value={ytd('Total spending')} testId="stat-year-spending" />
          <Stat label="Net cash flow" value={net} tone={net.startsWith('-') ? 'danger' : 'success'} testId="stat-year-net" />
        </section>
      )}
      {months.length > 0 && (
        <section className="card report-section year-chart" aria-labelledby="year-chart-title">
          <h3 className="card-title" id="year-chart-title">
            Income vs spending by month
          </h3>
          <IncomeSpendingChart months={months} />
        </section>
      )}
      {tables.map((t) => (
        <section key={t.title} className="card report-section" aria-label={t.title} data-testid={t.testId}>
          <h3 className="card-title">{t.title}</h3>
          <div className="table-scroll">
            <ReportTable section={t.section} />
          </div>
        </section>
      ))}
      {narrow && expenses && <p className="field-hint">Month-by-month spending for each category is in the chart above and on a bigger screen.</p>}
    </div>
  )
}

/** Two bars a month (income, then spending), drawn with SVG. Hover, tap or use the arrow keys to see a month's numbers. */
export function IncomeSpendingChart({ months, height: HEIGHT = 220, showTable = true }) {
  const wrap = useRef(null)
  const [width, setWidth] = useState(600)
  const [active, setActive] = useState(null)

  useEffect(() => {
    const el = wrap.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(([entry]) => setWidth(Math.max(260, Math.floor(entry.contentRect.width))))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const values = months.flatMap((m) => [m.income ?? 0, m.spending ?? 0])
  const ticks = niceTicks(Math.min(0, ...values), Math.max(0, ...values))
  const yMin = ticks[0]
  const yMax = ticks[ticks.length - 1]
  const plotW = width - PAD.left - PAD.right
  const plotH = HEIGHT - PAD.top - PAD.bottom
  const band = plotW / months.length
  const barW = Math.max(3, Math.min(22, (band - 10) / 2 - 1)) // two thin bars with a 2px gap
  const y = (v) => PAD.top + ((yMax - v) / (yMax - yMin || 1)) * plotH
  const center = (i) => PAD.left + band * i + band / 2
  const last = months.length - 1

  // A bar with 4px rounded ends away from the $0 line (rounded at the bottom for a negative value).
  const bar = (x, v) => {
    const top = y(Math.max(0, v))
    const bottom = y(Math.min(0, v))
    const h = bottom - top
    if (h <= 0) return null
    const r = Math.min(4, h, barW / 2)
    if (v >= 0) return `M${x},${bottom} V${top + r} Q${x},${top} ${x + r},${top} H${x + barW - r} Q${x + barW},${top} ${x + barW},${top + r} V${bottom} Z`
    return `M${x},${top} V${bottom - r} Q${x},${bottom} ${x + r},${bottom} H${x + barW - r} Q${x + barW},${bottom} ${x + barW},${bottom - r} V${top} Z`
  }

  const pick = (clientX) => {
    const px = clientX - wrap.current.getBoundingClientRect().left
    setActive(Math.min(last, Math.max(0, Math.floor((px - PAD.left) / band))))
  }
  const onKey = (e) => {
    if (e.key === 'ArrowLeft') setActive((a) => Math.max(0, (a ?? last) - 1))
    else if (e.key === 'ArrowRight') setActive((a) => Math.min(last, (a ?? last) + 1))
    else if (e.key === 'Escape') setActive(null)
    else return
    e.preventDefault()
  }
  const every = Math.ceil(months.length / Math.max(1, Math.floor(plotW / 34))) // month names that fit
  const shown = active == null ? null : months[active]
  const totalOf = (k) => months.reduce((c, m) => c + Math.round((m[k] ?? 0) * 100), 0) / 100
  const summary = `Income and spending for ${months.length} months, ${months[0].month} to ${months[last].month}: income ${formatMoney(totalOf('income'), { whole: true })}, spending ${formatMoney(totalOf('spending'), { whole: true })}.`

  return (
    <div data-testid="year-chart">
      <div className="chart-legend" aria-hidden="true">
        <span className="chart-key">
          <span className="chart-swatch is-income" /> Income
        </span>
        <span className="chart-key">
          <span className="chart-swatch is-spending" /> Spending
        </span>
      </div>
      <div className="chart-wrap" ref={wrap}>
        <svg
          width="100%"
          height={HEIGHT}
          viewBox={`0 0 ${width} ${HEIGHT}`}
          role="img"
          aria-label={summary}
          tabIndex={0}
          onKeyDown={onKey}
          onFocus={() => setActive((a) => a ?? last)}
          onBlur={() => setActive(null)}
          onPointerMove={(e) => pick(e.clientX)}
          onPointerDown={(e) => pick(e.clientX)}
          onPointerLeave={(e) => e.pointerType === 'mouse' && setActive(null)}
        >
          {ticks.map((t) => (
            <g key={t}>
              <line className={`chart-grid ${t === 0 ? 'is-zero' : ''}`} x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} />
              <text className="chart-axis" x={PAD.left - 10} y={y(t)} dy="0.35em" textAnchor="end">
                {short(t)}
              </text>
            </g>
          ))}
          {shown && <rect className="chart-band" x={PAD.left + band * active} y={PAD.top} width={band} height={plotH} rx="4" />}
          {months.map((m, i) => (
            <g key={m.month} className={active != null && active !== i ? 'is-faded' : ''}>
              {m.income != null && <path className="chart-bar-income" d={bar(center(i) - barW - 1, m.income)} />}
              {m.spending != null && <path className="chart-bar-spending" d={bar(center(i) + 1, m.spending)} />}
              {(i % every === 0 || i === last) && (
                <text className="chart-axis" x={center(i)} y={HEIGHT - 8} textAnchor="middle">
                  {m.month.slice(0, 3)}
                </text>
              )}
            </g>
          ))}
        </svg>
        {shown && (
          <div
            className="chart-tooltip"
            role="status"
            data-testid="year-tooltip"
            style={{ left: Math.min(Math.max(center(active), 90), width - 90), top: 0 }}
          >
            <strong>{shown.month}</strong>
            <span>Income {shown.income == null ? '—' : formatMoney(shown.income, { whole: true })}</span>
            <span>Spending {shown.spending == null ? '—' : formatMoney(shown.spending, { whole: true })}</span>
            {shown.income != null && shown.spending != null && (
              <span className="muted">
                {shown.income >= shown.spending ? 'Kept' : 'Overspent by'} {formatMoney(Math.abs(shown.income - shown.spending), { whole: true })}
              </span>
            )}
          </div>
        )}
      </div>
      {showTable && (
        <details className="chart-table">
        <summary>Show as table</summary>
        <table className="bill-table">
          <thead>
            <tr>
              <th scope="col">Month</th>
              <th scope="col" className="num">
                Income
              </th>
              <th scope="col" className="num">
                Spending
              </th>
            </tr>
          </thead>
          <tbody>
            {months.map((m) => (
              <tr key={m.month}>
                <td>{m.month}</td>
                <td className="num">{m.income == null ? '—' : formatMoney(m.income, { whole: true })}</td>
                <td className="num">{m.spending == null ? '—' : formatMoney(m.spending, { whole: true })}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
      )}
    </div>
  )
}
