// The Budget page's Year view (Step 55, design A "Year at a glance"): what you kept this year with a
// running total, a tile for each month (click one to open it), where the money went (with the change
// from last year) and where it came from. Read-only, from the spreadsheet's Income Tracker, Expense
// Tracker and Annual Financial Summary tabs. On a phone the same parts stack in one column.

import { useEffect, useRef, useState } from 'react'
import { yearSummary } from '../lib/budgetYear'
import { niceTicks, short } from '../lib/chart'
import { formatMoney } from '../lib/money'

const whole = (v) => formatMoney(v, { whole: true })
const signed = (v) => `${v < 0 ? '−' : '+'}${formatMoney(Math.abs(v), { whole: true })}`
const pct = (v, digits = 1) => `${(v * 100).toFixed(digits)}%`
const SHOWN = 7 // categories before "All"
const SOURCE_COLOURS = ['var(--by-income)', 'var(--d-gold)', 'var(--d-pos)', '#8a9bb8', '#c9bfa9', '#6f6a5f']

export function BudgetYear({ budget, now, onOpenMonth }) {
  const y = yearSummary(budget, now)
  if (!y)
    return (
      <section className="card" data-testid="budget-year-empty">
        <h3 className="card-title">Nothing read yet</h3>
        <p className="card-text">
          The year view comes from your spreadsheet&apos;s &quot;Income Tracker&quot; and &quot;Expense Tracker&quot; tabs. Connect the spreadsheet with
          &quot;Connect spreadsheet&quot;, or press Refresh now if it&apos;s already connected.
        </p>
      </section>
    )
  const soFar = y.months.some((m) => m.state === 'empty' || m.state === 'current')
  return (
    <div className="by-view" data-testid="budget-year">
      <YearHero y={y} soFar={soFar} />
      <div className="by-body">
        <div className="by-main">
          <h2 className="bd-h2">
            Month by month <small>{onOpenMonth ? 'Click a month to open it' : ''}</small>
          </h2>
          <MonthTiles months={y.months} onOpenMonth={onOpenMonth} />
          {y.sources && <IncomeSources sources={y.sources} />}
        </div>
        {y.categories.length > 0 && <WhereItWent categories={y.categories} year={y.year} />}
      </div>
    </div>
  )
}

function YearHero({ y, soFar }) {
  const over = y.kept < 0
  return (
    <section className="bd-hero by-hero" aria-label={`${y.year} at a glance`} data-testid="year-hero">
      <div>
        <p className="bd-eyebrow">
          {over ? 'Overspent' : 'Kept'} in {y.year}
          {soFar ? ' so far' : ''}
        </p>
        <p className="bd-big" data-testid="year-kept">
          {whole(Math.abs(y.kept))}
        </p>
        <p className="bd-sub" data-testid="year-kept-sub">
          of {whole(y.earned)} earned · {whole(y.spent)} spent
        </p>
        <div className="bd-split by-split" data-testid="year-facts">
          {y.savingsRate != null && (
            <div>
              <b>{pct(y.savingsRate)}</b>
              <span>Savings rate</span>
            </div>
          )}
          {y.keptVsLast != null && (
            <div>
              <b>{signed(y.keptVsLast)}</b>
              <span>
                {y.keptVsLast >= 0 ? 'More' : 'Less'} kept than {y.year - 1}
              </span>
            </div>
          )}
          {y.avgSpending != null && (
            <div>
              <b>{whole(y.avgSpending)}</b>
              <span>Average month&apos;s spending</span>
            </div>
          )}
          {y.best && (
            <div>
              <b>{y.best.name}</b>
              <span>Best month · {signed(y.best.kept)}</span>
            </div>
          )}
        </div>
      </div>
      {y.running.length > 0 && (
        <figure className="by-pace">
          <figcaption>
            What you&apos;ve kept, adding up month by month <b>{whole(y.kept)}{soFar ? ' so far' : ''}</b>
          </figcaption>
          <KeptChart running={y.running} worst={y.worst} />
        </figure>
      )}
    </section>
  )
}

/** The running total of what's been kept, across the 12 months of the year. */
function KeptChart({ running, worst }) {
  const wrap = useRef(null)
  const [width, setWidth] = useState(560)
  useEffect(() => {
    const el = wrap.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(([entry]) => setWidth(Math.max(240, Math.floor(entry.contentRect.width))))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const H = 200
  const PAD = { top: 18, right: 14, bottom: 24, left: 44 }
  const totals = running.map((r) => r.total)
  const ticks = niceTicks(Math.min(0, ...totals), Math.max(0, ...totals))
  const lo = ticks[0]
  const hi = ticks[ticks.length - 1]
  const px = (i) => PAD.left + (i / 11) * (width - PAD.left - PAD.right)
  const py = (v) => PAD.top + ((hi - v) / (hi - lo || 1)) * (H - PAD.top - PAD.bottom)
  const at = (r) => Number(r.key.slice(5)) - 1
  const pts = running.map((r) => `${px(at(r)).toFixed(1)},${py(r.total).toFixed(1)}`)
  const doneUpTo = running.findIndex((r) => r.current)
  const solid = doneUpTo < 0 ? pts : pts.slice(0, doneUpTo)
  const dashed = doneUpTo < 0 ? [] : pts.slice(Math.max(0, doneUpTo - 1))
  const first = running[0]
  const last = running[running.length - 1]
  const area = `M${px(at(first))},${py(0)} L${pts.join(' L')} L${px(at(last))},${py(0)}Z`
  const dip = worst && running.find((r) => r.key === worst.key)
  const label = `What you've kept, adding up: ${running.map((r) => `${r.name} ${whole(r.total)}`).join(', ')}.`
  return (
    <div className="by-chart" ref={wrap} data-testid="year-chart">
      <svg width="100%" height={H} viewBox={`0 0 ${width} ${H}`} role="img" aria-label={label}>
        {ticks.map((t) => (
          <g key={t}>
            <line className={`by-grid ${t === 0 ? 'is-zero' : ''}`} x1={PAD.left} x2={width - PAD.right} y1={py(t)} y2={py(t)} />
            <text className="by-axis" x={PAD.left - 8} y={py(t)} dy="0.35em" textAnchor="end">
              {short(t)}
            </text>
          </g>
        ))}
        {['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'].map((m, i) =>
          width > 420 || i % 2 === 0 ? (
            <text key={m} className="by-axis" x={px(i)} y={H - 6} textAnchor="middle">
              {m}
            </text>
          ) : null,
        )}
        <path className="by-area" d={area} />
        {solid.length > 1 && <polyline className="by-line" points={solid.join(' ')} />}
        {dashed.length > 1 && <polyline className="by-line is-going" points={dashed.join(' ')} />}
        {running.map((r) => (
          <circle key={r.key} className={`by-dot ${dip?.key === r.key ? 'is-dip' : ''}`} cx={px(at(r))} cy={py(r.total)} r={dip?.key === r.key ? 4 : 2.5} />
        ))}
        {dip && (
          <text className="by-dip" x={px(at(dip))} y={py(dip.total) + 18} textAnchor="middle">
            {dip.name} {signed(dip.kept)}
          </text>
        )}
        <text className="by-end" x={px(at(last)) - 4} y={py(last.total) - 10} textAnchor="end">
          {whole(last.total)}
        </text>
      </svg>
    </div>
  )
}

function MonthTiles({ months, onOpenMonth }) {
  const top = Math.max(1, ...months.map((m) => Math.max(m.income ?? 0, m.spending ?? 0)))
  const h = (v) => `${Math.max(2, Math.round(((v ?? 0) / top) * 46))}px`
  return (
    <div className="by-tiles" data-testid="year-months">
      {months.map((m) => {
        if (m.state === 'empty')
          return (
            <div key={m.key} className="by-tile is-empty" data-testid="year-month" data-state="empty" aria-label={`${m.longName}: nothing yet`}>
              <div className="by-tile-top">
                <b>{m.name}</b>
              </div>
              <p className="by-tile-none">Nothing yet</p>
            </div>
          )
        const chip = { kept: ['Kept', ''], over: ['Overspent', 'is-over'], current: ['In progress', 'is-now'] }[m.state]
        const body = (
          <>
            <div className="by-tile-top">
              <b>{m.name}</b>
              <span className={`by-chip ${chip[1]}`}>{chip[0]}</span>
            </div>
            <p className={`by-tile-kept ${m.kept < 0 ? 'is-neg' : ''}`}>{signed(m.kept)}</p>
            <div className="by-bars" aria-hidden="true">
              <i className="is-income" style={{ height: h(m.income) }} />
              <i className="is-spending" style={{ height: h(m.spending) }} />
            </div>
            <p className="by-tile-io">
              <span>{m.income == null ? '—' : whole(m.income)} in</span>
              <span>{m.spending == null ? '—' : whole(m.spending)} out</span>
            </p>
          </>
        )
        const label = `${m.longName}: ${m.kept < 0 ? 'overspent by' : 'kept'} ${whole(Math.abs(m.kept))}${m.state === 'current' ? ' so far' : ''}`
        return onOpenMonth ? (
          <button key={m.key} type="button" className={`by-tile is-${m.state}`} data-testid="year-month" data-state={m.state} onClick={() => onOpenMonth(m.key)} aria-label={`${label}. Open ${m.longName}`}>
            {body}
          </button>
        ) : (
          <div key={m.key} className={`by-tile is-${m.state}`} data-testid="year-month" data-state={m.state} aria-label={label}>
            {body}
          </div>
        )
      })}
    </div>
  )
}

function WhereItWent({ categories, year }) {
  const [all, setAll] = useState(false)
  const shown = all ? categories : categories.slice(0, SHOWN)
  const top = categories[0].total
  const hasPrior = categories.some((c) => c.change != null)
  return (
    <aside className="bd-rail-card by-where" aria-label="Where it went" data-testid="year-categories">
      <h2>
        Where it went
        {categories.length > SHOWN && (
          <button type="button" className="desk-link" onClick={() => setAll(!all)} aria-expanded={all}>
            {all ? 'Fewer' : 'All'}
          </button>
        )}
      </h2>
      <p className="by-note">{hasPrior ? `This year, with the change from ${year - 1}` : 'This year, with each one’s share of spending'}</p>
      <ul className="by-cats">
        {shown.map((c) => {
          const up = c.change != null && c.change > 0.05
          const down = c.change != null && c.change < -0.05
          return (
            <li key={c.name} data-testid="year-category">
              <div className="by-cat-top">
                <span>{c.name}</span>
                <b>{whole(c.total)}</b>
              </div>
              <div className="by-cat-bar">
                <i aria-hidden="true">
                  <s style={{ width: `${(c.total / top) * 100}%` }} />
                </i>
                <small className={up ? 'is-up' : down ? 'is-down' : ''}>
                  {c.change == null
                    ? `${Math.round(c.share * 100)}% of spending`
                    : c.change === 0
                      ? `Same as ${year - 1}`
                      : `${c.change > 0 ? '▲' : '▼'} ${Math.abs(Math.round(c.change * 100))}% vs ${year - 1}`}
                </small>
              </div>
            </li>
          )
        })}
      </ul>
    </aside>
  )
}

function IncomeSources({ sources }) {
  const { list, total, projected } = sources
  const R = 64
  const r = 46
  let a0 = -Math.PI / 2
  const arcs = list.map((s, i) => {
    const sweep = Math.min(s.share, 0.9999) * Math.PI * 2
    const a1 = a0 + sweep
    const p = (rad, a) => `${(70 + rad * Math.cos(a)).toFixed(2)},${(70 + rad * Math.sin(a)).toFixed(2)}`
    const big = sweep > Math.PI ? 1 : 0
    const d = `M${p(R, a0)} A${R},${R} 0 ${big} 1 ${p(R, a1)} L${p(r, a1)} A${r},${r} 0 ${big} 0 ${p(r, a0)}Z`
    a0 = a1
    return <path key={s.name} d={d} style={{ fill: SOURCE_COLOURS[i % SOURCE_COLOURS.length] }} />
  })
  const label = `Where the money came from: ${list.map((s) => `${s.name} ${whole(s.amount)}`).join(', ')}.`
  return (
    <section className="bd-rail-card by-sources" aria-label="Where the money came from" data-testid="year-sources">
      <h2>Where the money came from</h2>
      <div className="by-sources-body">
        {list.length > 0 && (
          <svg width="140" height="140" viewBox="0 0 140 140" role="img" aria-label={label}>
            {arcs}
            <text x="70" y="68" textAnchor="middle" className="by-ring-num">
              {short(total)}
            </text>
            <text x="70" y="85" textAnchor="middle" className="by-axis">
              earned
            </text>
          </svg>
        )}
        <ul className="by-source-list">
          {list.map((s, i) => (
            <li key={s.name} data-testid="year-source">
              <i style={{ background: SOURCE_COLOURS[i % SOURCE_COLOURS.length] }} aria-hidden="true" />
              <span>{s.name}</span>
              <b>{whole(s.amount)}</b>
            </li>
          ))}
        </ul>
      </div>
      {projected != null && total != null && (
        <p className="by-note" data-testid="year-projected">
          Projected {whole(projected)} ·{' '}
          <span className={total >= projected ? 'is-up-good' : 'is-down-bad'}>
            {total >= projected ? `${whole(total - projected)} ahead` : `${whole(projected - total)} behind`}
          </span>
        </p>
      )}
    </section>
  )
}
