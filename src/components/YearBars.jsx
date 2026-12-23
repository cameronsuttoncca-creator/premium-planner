// The Year view's chart (Step 64, redrawn for Meridian in Step 196): one bar a month. A switch picks what
// the bars show (what was kept, spending or income); pressing a month shows its three numbers underneath.
// Months the app copied from the spreadsheet are drawn paler. Plain HTML, no chart library.

import { useState } from 'react'
import { formatMoney } from '../lib/money'

const whole = (n) => formatMoney(n, { whole: true }).replace('-', '−')
const plain = (n) => `${n < 0 ? '−' : ''}${Math.abs(Math.round(n)).toLocaleString('en-US')}`
const METRICS = [
  { id: 'kept', label: 'Kept' },
  { id: 'spending', label: 'Spending' },
  { id: 'income', label: 'Income' },
]

export function YearBars({ months }) {
  const [metric, setMetric] = useState('kept')
  const done = months.map((m, i) => (m.kept != null ? i : -1)).filter((i) => i >= 0)
  const [picked, setPicked] = useState(null)
  const active = picked != null && done.includes(picked) ? picked : (done.at(-1) ?? null)

  if (!done.length)
    return (
      <section className="mc-card" aria-label="Month by month">
        <h2 className="mc-h2">Month by month</h2>
        <p className="mc-sub" data-testid="year-chart-empty">
          The chart fills in once a month has income and spending.
        </p>
      </section>
    )

  const most = Math.max(1, ...done.map((i) => Math.abs(months[i][metric])))
  const shown = months[active]
  const says = (m) => `${m.month}: in ${whole(m.income)}, out ${whole(m.spending)}, ${m.kept < 0 ? 'short' : 'kept'} ${whole(Math.abs(m.kept))}`
  return (
    <section className="mc-card" aria-labelledby="year-bars-title" data-testid="year-chart">
      <div className="mc-card-head">
        <h2 id="year-bars-title">Month by month</h2>
        <div className="mc-seg mc-more" role="group" aria-label="Bars show">
          {METRICS.map((x) => (
            <button key={x.id} type="button" aria-pressed={metric === x.id} onClick={() => setMetric(x.id)}>
              {x.label}
            </button>
          ))}
        </div>
      </div>
      <div className="mc-yb" role="group" aria-label={`${METRICS.find((x) => x.id === metric).label} by month`}>
        {months.map((m, i) => {
          const has = m.kept != null
          const v = has ? m[metric] : null
          return (
            <button
              key={m.month}
              type="button"
              className={`mc-yb-month ${has && v < 0 ? 'is-neg' : ''} ${m.copied ? 'is-copied' : ''}`}
              disabled={!has}
              aria-pressed={has ? i === active : undefined}
              aria-label={has ? says(m) : `${m.month}: nothing yet`}
              onClick={() => setPicked(i)}
              data-testid="year-chart-month"
            >
              {has && <span className="mc-yb-val">{plain(v)}</span>}
              {has && <span className="mc-yb-bar" style={{ height: `${Math.max(1, (Math.abs(v) / most) * 78)}%` }} />}
              <span className="mc-yb-name">{m.month}</span>
            </button>
          )
        })}
      </div>
      {shown && (
        <p className="mc-yb-detail" role="status" data-testid="year-detail">
          <b>{shown.month}</b>
          <span>
            Came in <b className="mc-num">{whole(shown.income)}</b>
          </span>
          <span>
            Went out <b className="mc-num">{whole(shown.spending)}</b>
          </span>
          <span>
            {shown.kept < 0 ? 'Short' : 'Kept'} <b className={`mc-num ${shown.kept < 0 ? 'mc-neg' : 'mc-pos'}`}>{whole(Math.abs(shown.kept))}</b>
          </span>
        </p>
      )}
    </section>
  )
}
