// The Budget page's Year view (Step 55, design A "Year at a glance"): what you kept this year with a bar per month (Step 82),
// a tile for each month (click one to open it), where the money went (with the change
// from last year) and where it came from. Read-only, from the spreadsheet's Income Tracker, Expense
// Tracker and Annual Financial Summary tabs. On a phone the same parts stack in one column.

import { useState } from 'react'
import { useNarrowScreen } from '../hooks/useNarrowScreen'
import { yearSummary } from '../lib/budgetYear'
import { short } from '../lib/chart'
import { formatMoney } from '../lib/money'

const whole = (v) => formatMoney(v, { whole: true })
const signed = (v) => `${v < 0 ? '−' : '+'}${formatMoney(Math.abs(v), { whole: true })}`
const pct = (v, digits = 1) => `${(v * 100).toFixed(digits)}%`
const SHOWN = 7 // categories before "All"
const SOURCE_COLOURS = ['var(--by-income)', 'var(--d-gold)', 'var(--d-pos)', '#8a9bb8', '#c9bfa9', '#6f6a5f']

export function BudgetYear({ budget, now, onOpenMonth }) {
  const narrow = useNarrowScreen()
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
  if (narrow) return <PhoneYear y={y} soFar={soFar} onOpenMonth={onOpenMonth} />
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
            What you kept each month <b>average {signed(average(y.months))}</b>
          </figcaption>
          <KeptBars months={y.months} best={y.best} />
        </figure>
      )}
    </section>
  )
}

const withNumbers = (months) => months.filter((m) => m.state !== 'empty' && m.kept != null)
const average = (months) => {
  const done = withNumbers(months)
  return done.length ? done.reduce((c, m) => c + m.kept, 0) / done.length : 0
}

/** Step 82: what was kept each month as a bar, green above the line and red below, with the average dashed. */
function KeptBars({ months, best }) {
  const done = withNumbers(months)
  const top = Math.max(1, ...done.map((m) => Math.abs(m.kept)))
  const pos = Math.max(0, ...done.map((m) => m.kept))
  const neg = Math.max(0, ...done.map((m) => -m.kept))
  const up = pos / (pos + neg || 1) // share of the height above the line
  const avg = average(months)
  const over = done.filter((m) => m.kept < 0)
  const H = 190
  const zero = Math.round(H * (neg ? Math.max(0.35, up) : 1))
  const scale = (v) => (Math.abs(v) / top) * (v >= 0 ? zero - 18 : H - zero - 18)
  const label = `What you kept each month: ${done.map((m) => `${m.name} ${signed(m.kept)}`).join(', ')}.`
  return (
    <div className="by-kept" data-testid="year-chart">
      <div className="by-kept-plot" style={{ height: H }} role="img" aria-label={label}>
        <span className="by-kept-zero" style={{ top: zero }} aria-hidden="true" />
        {avg > 0 && <span className="by-kept-avg" style={{ top: zero - scale(avg) }} aria-hidden="true" />}
        {months.map((m) => {
          const has = m.state !== 'empty' && m.kept != null
          const h = has ? Math.max(2, scale(m.kept)) : 0
          const neg = has && m.kept < 0
          return (
            <div key={m.key} className="by-kept-col" data-testid="year-kept-bar">
              {has && (
                <>
                  <span className={`by-kept-bar ${neg ? 'is-neg' : ''} ${m.state === 'current' ? 'is-now' : ''}`} style={neg ? { top: zero, height: h } : { top: zero - h, height: h }} />
                  <span className={`by-kept-val ${neg ? 'is-neg' : ''}`} style={neg ? { top: zero + h + 3 } : { top: zero - h - 17 }}>
                    {signed(m.kept)}
                  </span>
                </>
              )}
            </div>
          )
        })}
      </div>
      <div className="by-kept-months" aria-hidden="true">
        {months.map((m) => (
          <span key={m.key}>{m.name}</span>
        ))}
      </div>
      <p className="by-kept-say" data-testid="year-kept-say">
        {over.length === 0
          ? `Every month so far ended with money left over.`
          : over.length === done.length
            ? `Every month so far went over.`
            : `Every month but ${over.map((m) => m.longName.split(' ')[0]).join(' and ')} ended with money left over.`}
        {best && (
          <>
            {' '}
            Best: <b>{best.name}, {signed(best.kept)}</b>.
          </>
        )}
      </p>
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

/** Step 108 (design BY1): on a phone, what you kept this year, then one row per month with a green or red bar. */
function PhoneYear({ y, soFar, onOpenMonth }) {
  const done = withNumbers(y.months)
  const top = Math.max(1, ...done.map((m) => Math.abs(m.kept)))
  return (
    <div className="by-phone" data-testid="budget-year">
      <section className="card by-phone-head" data-testid="year-hero">
        <p className="bd-eyebrow">
          {y.kept < 0 ? 'Overspent' : 'Kept'} in {y.year}
          {soFar ? ' so far' : ''}
        </p>
        <p className="by-phone-big" data-testid="year-kept">
          {whole(Math.abs(y.kept))}
        </p>
        <p className="by-phone-sub" data-testid="year-kept-sub">
          {whole(y.earned)} in · {whole(y.spent)} out{y.savingsRate != null ? ` · ${pct(y.savingsRate)} saved` : ''}
        </p>
      </section>
      <ul className="card by-phone-months" data-testid="year-months">
        {y.months.map((m) => {
          const has = m.state !== 'empty' && m.kept != null
          const neg = has && m.kept < 0
          const inner = (
            <>
              <b className="by-pm-name">{m.name}</b>
              <span className={`by-pm-track ${neg ? 'is-neg' : ''}`} aria-hidden="true">
                {has && <i className={`${neg ? 'is-neg' : ''} ${m.state === 'current' ? 'is-now' : ''}`} style={{ width: `${Math.max(3, (Math.abs(m.kept) / top) * 100)}%` }} />}
              </span>
              <span className={`by-pm-val ${neg ? 'is-neg' : ''}`}>{has ? signed(m.kept) : '—'}</span>
            </>
          )
          const label = has ? `${m.longName}: ${neg ? 'overspent by' : 'kept'} ${whole(Math.abs(m.kept))}${m.state === 'current' ? ' so far' : ''}` : `${m.longName}: nothing yet`
          return (
            <li key={m.key} data-testid="year-month" data-state={m.state}>
              {has && onOpenMonth ? (
                <button type="button" className="by-pm-row" onClick={() => onOpenMonth(m.key)} aria-label={label}>
                  {inner}
                </button>
              ) : (
                <div className="by-pm-row" aria-label={label}>
                  {inner}
                </div>
              )}
            </li>
          )
        })}
      </ul>
      <p className="by-phone-note">{onOpenMonth ? 'Tap a month to open it.' : ''}{y.months.some((m) => m.state === 'current') ? ' This month is still going.' : ''}</p>
    </div>
  )
}

/**
 * Step 168: Budget's Year view moved into the Report (computer). The month tiles, with the average month
 * and the change from last year, as one card; clicking a month opens it on the Budget page.
 */
export function YearMonthsCard({ budget, now, onOpenMonth }) {
  const y = yearSummary(budget, now)
  if (!y) return null
  return (
    <section className="bl-card rp-by-months" aria-label="Each month" data-testid="year-months-card">
      <h2 className="rp-card-title">Each month</h2>
      <p className="by-note" data-testid="year-months-note">
        {[
          y.avgSpending != null && `${whole(y.avgSpending)} spent in an average month`,
          y.keptVsLast != null && `${signed(y.keptVsLast)} ${y.keptVsLast >= 0 ? 'more' : 'less'} kept than ${y.year - 1}`,
          onOpenMonth && 'click a month to open it on Budget',
        ]
          .filter(Boolean)
          .join(' · ')}
      </p>
      <MonthTiles months={y.months} onOpenMonth={onOpenMonth} />
    </section>
  )
}

/** Step 168: where the year's money came from, for the Report's Year side. */
export function YearSourcesCard({ budget, now }) {
  const y = yearSummary(budget, now)
  return y?.sources ? <IncomeSources sources={y.sources} /> : null
}
