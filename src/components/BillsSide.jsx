// The Bills page's side cards on a computer: This month, Next 6 months as a small column chart,
// and Subscriptions (their cost and the latest price changes).
// (A phone shows the number tiles above the lists instead.)

import { useState } from 'react'
import { fromDateKey } from '../lib/dates'
import { describeChange } from '../lib/bills'
import { formatMoney } from '../lib/money'

const fmt = (key, options) => fromDateKey(key).toLocaleDateString(undefined, options)
const whole = (n) => formatMoney(n, { whole: true })

function SideCard({ title, children, testId }) {
  return (
    <section className="dash-card budget-side-card" aria-label={title} data-testid={testId}>
      <header className="dash-card-head">
        <h2>{title}</h2>
      </header>
      {children}
    </section>
  )
}

/** `month`: monthSummary(); `months`: nextMonths(); `subs`: subscriptionSummary(). */
export function BillsSide({ month, months, subs }) {
  const monthName = fmt(month.monthStart, { month: 'long' })
  const pct = month.total > 0 ? Math.round((month.paid / month.total) * 100) : 0
  return (
    <aside className="budget-side" aria-label={`${monthName} at a glance`}>
      <SideCard title={fmt(month.monthStart, { month: 'long', year: 'numeric' })} testId="bills-month-card">
        <div className="dash-hero" data-testid="stat-to-pay">
          <span className="dash-hero-label">Still to pay</span>
          <span className="dash-hero-value">{formatMoney(month.toPay)}</span>
        </div>
        <div className="progress-track bills-paid-track" aria-label={`${pct}% of ${monthName}'s bills paid`}>
          <div className="progress-fill" style={{ width: `${pct}%` }} />
        </div>
        <dl className="finance-facts">
          <div className="finance-fact" data-testid="stat-total">
            <dt>Due in {monthName}</dt>
            <dd>{formatMoney(month.total)}</dd>
          </div>
          <div className="finance-fact" data-testid="stat-paid">
            <dt>Paid</dt>
            <dd className="tone-success">{formatMoney(month.paid)}</dd>
          </div>
        </dl>
      </SideCard>

      <SideCard title="Next 6 months" testId="bills-months-card">
        <MonthsChart months={months} />
      </SideCard>

      {subs && (subs.active.length > 0 || subs.past.length > 0) && <SubscriptionsCard subs={subs} />}
    </aside>
  )
}

/** One column a month (one series, so no legend). Hover or focus a month for its total. */
function MonthsChart({ months }) {
  const [active, setActive] = useState(null)
  const max = Math.max(1, ...months.map((m) => m.total))
  const label = (m) =>
    `${fmt(m.month, { month: 'long', year: 'numeric' })}: ${whole(m.total)}${m.unknown ? ` (${m.unknown} without an amount)` : ''}`
  const average = months.reduce((c, m) => c + Math.round(m.total * 100), 0) / 100 / months.length
  return (
    <figure className="chart bills-months" data-testid="bills-months">
      <figcaption className="dash-hero-caption bills-months-caption">About {whole(average)} a month on average</figcaption>
      <div className="chart-plot" onMouseLeave={() => setActive(null)}>
        <span className="chart-max" aria-hidden="true">
          {whole(max)}
        </span>
        <div className="chart-gridline" aria-hidden="true" />
        <div className="chart-cols">
          {months.map((m, i) => (
            <div
              key={m.month}
              className={`chart-col ${active === i ? 'is-active' : ''}`}
              onMouseEnter={() => setActive(i)}
              onFocus={() => setActive(i)}
              onBlur={() => setActive(null)}
              tabIndex={0}
              aria-label={label(m)}
              data-testid="bills-month-col"
            >
              <div className={`chart-bar ${m.total === 0 ? 'is-zero' : ''}`} style={{ height: m.total === 0 ? '2px' : `${(m.total / max) * 100}%` }} />
              {active === i && (
                <div className="chart-tip" role="status">
                  {label(m)}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
      <div className="bills-months-axis" aria-hidden="true">
        {months.map((m) => (
          <span key={m.month}>{fmt(m.month, { month: 'short' })}</span>
        ))}
      </div>
    </figure>
  )
}

function SubscriptionsCard({ subs }) {
  return (
    <SideCard title="Subscriptions" testId="bills-subs-card">
      <div className="dash-hero" data-testid="stat-subs-month">
        <span className="dash-hero-label">About per month</span>
        <span className="dash-hero-value">{formatMoney(subs.monthlyTotal)}</span>
      </div>
      <dl className="finance-facts">
        <div className="finance-fact" data-testid="stat-subs-year">
          <dt>Per year</dt>
          <dd>{formatMoney(subs.yearlyTotal)}</dd>
        </div>
        <div className="finance-fact" data-testid="stat-subs-count">
          <dt>Active</dt>
          <dd>{subs.active.length}</dd>
        </div>
      </dl>
      <h3 className="side-subhead">Latest price changes</h3>
      {subs.recentChanges.length === 0 ? (
        <p className="dash-empty">No price changes recorded yet.</p>
      ) : (
        <ul className="side-changes" data-testid="subs-changes">
          {subs.recentChanges.map((c, i) => {
            const { text, tone } = describeChange(c)
            return (
              <li key={i} className="side-change" data-testid="subs-change">
                <span className="side-change-name">{c.bill.name}</span>
                <span className={`price-change is-${tone}`}>{text}</span>
                <span className="side-change-date">
                  {c.planned ? 'From ' : ''}
                  {fmt(c.date, { month: 'short', year: 'numeric' })}
                </span>
              </li>
            )
          })}
        </ul>
      )}
    </SideCard>
  )
}
