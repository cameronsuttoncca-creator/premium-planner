// The Budget page's side cards on a computer: Month summary, Needs attention and Biggest spending.
// (A phone shows the number tiles above the tables instead.)

import { budgetAlerts } from '../lib/budget'
import { fromDateKey } from '../lib/dates'
import { topSpending } from '../lib/dashMoney'
import { formatMoney } from '../lib/money'
import { Meter, StatusLabel } from './Budget'
import { SpendingSplit } from './DashMoney'

const monthLabel = (month) => fromDateKey(`${month}-01`).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })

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

/** How a row needs attention, in a few words. */
function attention(r) {
  if (r.status === 'over') return `${formatMoney(-r.remaining)} over`
  if (r.status === 'near') return `${r.percent}% used`
  return `${formatMoney(r.spent)} spent`
}

export function BudgetSide({ m }) {
  const alerts = budgetAlerts(m)
  const top = topSpending(m)
  const overall = !m.planned ? (m.spent > 0 ? 'unbudgeted' : null) : m.remaining < 0 ? 'over' : m.percent >= 90 ? 'near' : 'ok'
  return (
    <aside className="budget-side" aria-label={`${monthLabel(m.month)} at a glance`}>
      <SideCard title={monthLabel(m.month)} testId="budget-summary-card">
        <div className="dash-hero" data-testid="stat-remaining">
          <span className="dash-hero-label">Remaining</span>
          <span className={`dash-hero-value ${m.remaining < 0 ? 'tone-danger' : ''}`}>{formatMoney(m.remaining)}</span>
        </div>
        <Meter spent={m.spent} planned={m.planned} status={overall} />
        <dl className="finance-facts budget-side-facts">
          <div className="finance-fact" data-testid="stat-planned">
            <dt>Planned</dt>
            <dd>{formatMoney(m.planned)}</dd>
          </div>
          <div className="finance-fact" data-testid="stat-spent">
            <dt>{m.percent == null ? 'Spent' : `Spent · ${m.percent}%`}</dt>
            <dd>{formatMoney(m.spent)}</dd>
          </div>
        </dl>
        <p className="budget-income" data-testid="budget-income">
          Income <strong>{formatMoney(m.income)}</strong>
          <span aria-hidden="true">·</span>
          Net <strong className={m.net < 0 ? 'is-negative' : ''}>{formatMoney(m.net)}</strong>
        </p>
        <p className="field-hint">Net is income minus spending; transfers aren&apos;t counted.</p>
      </SideCard>

      <SideCard title="Needs attention" testId="budget-attention">
        {alerts.length === 0 ? (
          <p className="dash-empty">Nothing over budget or near its limit.</p>
        ) : (
          <ul className="dash-list">
            {alerts.slice(0, 6).map((r) => (
              <li key={r.id} className="dash-row budget-alert-row" data-testid="budget-attention-row">
                <span className="dash-title">{r.name}</span>
                <StatusLabel status={r.status} />
                <span className="dash-amount">{attention(r)}</span>
              </li>
            ))}
            {alerts.length > 6 && <li className="dash-more">+{alerts.length - 6} more</li>}
          </ul>
        )}
      </SideCard>

      <SideCard title="Biggest spending" testId="budget-biggest">
        {top.length === 0 ? <p className="dash-empty">No spending in {monthLabel(m.month)} yet.</p> : <SpendingSplit top={top} month={m.month} />}
      </SideCard>
    </aside>
  )
}
