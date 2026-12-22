// Step 155 (design OV1): the computer's Wealth overview, which replaces the Financial Dashboard and
// Other Financials › Overview. It answers "where do I stand right now, and what needs me?":
// a navy statement band (net worth, kept this month, left to spend, 12-month line), then Needs you,
// Coming up, Cash flow, What you have and owe, and Savings goals. Every panel title links to the
// page where you act on it. The month and year look-back is on Report. The phone keeps FD1.

import { formatLongDate, fromDateKey, todayKey } from '../lib/dates'
import { formatMoney } from '../lib/money'
import { cashFlow, comingUp, haveAndOwe, needsYou, overviewBand, overviewGoals } from '../lib/wealthOverview'
import { ArrowIcon, PlusIcon } from './Icons'
import { SafeLine } from './SafeToSpend'

const whole = (n) => formatMoney(n, { whole: true })
const signedWhole = (n) => `${n < 0 ? '−' : '+'}${formatMoney(Math.abs(n), { whole: true })}`
const signedMoney = (n) => `${n < 0 ? '−' : '+'}${formatMoney(Math.abs(n))}`
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

function Panel({ title, link, view, onNavigate, className = '', testId, aside, children }) {
  return (
    <section className={`wo-panel ${className}`} aria-label={title} data-testid={testId}>
      <header className="wo-panel-head">
        <h2>{title}</h2>
        {aside}
        {link && (
          <button type="button" className="wo-link" onClick={() => onNavigate(view)} aria-label={`Open ${link}`}>
            {link} <ArrowIcon size={11} />
          </button>
        )}
      </header>
      {children}
    </section>
  )
}

/** The navy band's 12-month net worth line. */
function Line({ points }) {
  const w = 300
  const h = 70
  const min = Math.min(...points)
  const max = Math.max(...points)
  const span = max - min || 1
  const xy = points.map((p, i) => [(i / (points.length - 1)) * w, h - 4 - ((p - min) / span) * (h - 8)])
  const d = xy.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ')
  return (
    <svg className="wo-line" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" role="img" aria-label={`Net worth over the last ${points.length} months`}>
      <path d={`${d} L${w},${h} L0,${h} Z`} className="wo-line-fill" />
      <path d={d} className="wo-line-stroke" />
    </svg>
  )
}

/** Six months of money in (navy) and out (sand) as pairs of columns, with a hidden table for screen readers. */
function CashFlow({ months }) {
  if (!months.length) return <p className="wo-empty">Money in and out shows here once you have transactions.</p>
  const max = Math.max(1, ...months.flatMap((m) => [m.income, m.spending]))
  return (
    <figure className="wo-flow">
      <div className="wo-flow-cols" aria-hidden="true">
        {months.map((m) => (
          <div key={m.key} className="wo-flow-col" title={`${m.month}: ${whole(m.income)} in, ${whole(m.spending)} out`}>
            <div className="wo-flow-bars">
              <span className="is-in" style={{ height: `${(m.income / max) * 100}%` }} />
              <span className="is-out" style={{ height: `${(m.spending / max) * 100}%` }} />
            </div>
            <span className="wo-flow-label">{m.month}</span>
          </div>
        ))}
      </div>
      <figcaption className="wo-flow-key">
        <span className="is-in">In</span> <span className="is-out">Out</span>
      </figcaption>
      <table className="visually-hidden">
        <caption>Money in and out, last six months</caption>
        <tbody>
          {months.map((m) => (
            <tr key={m.key}>
              <th scope="row">{m.month}</th>
              <td>{whole(m.income)} in</td>
              <td>{whole(m.spending)} out</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  )
}

export function WealthOverview({ budget, bills = [], paychecks = null, now, balancesDue = null, safe = null, onNavigate, onAddTransaction }) {
  const today = todayKey(now)
  const monthName = MONTHS[Number(today.slice(5, 7)) - 1]
  const band = overviewBand(budget, today)
  const needs = needsYou({ budget, bills, paychecks, today, balancesDue, safe })
  const coming = comingUp({ bills, paychecks, today })
  const flow = cashFlow(budget, today)
  const have = haveAndOwe(budget?.accounts, budget?.goals)
  const goals = overviewGoals(budget?.goals)
  const day = (key) => fromDateKey(key).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric' })
  const hasAccounts = (budget?.accounts?.list ?? []).some((a) => !a.closed)

  return (
    <div className="view is-wide wealth-overview">
      <header className="wo-head">
        <div>
          <p className="wo-eyebrow">Wealth · Overview · {formatLongDate(now)}</p>
          <h1>Where you stand</h1>
        </div>
        <div className="wo-head-actions">
          {hasAccounts && (
            <button type="button" className="button button-ghost" onClick={() => onNavigate('finance:accounts')}>
              Check in balances
            </button>
          )}
          {onAddTransaction && (
            <button type="button" className="button button-primary" onClick={onAddTransaction}>
              <PlusIcon size={14} /> Transaction
            </button>
          )}
        </div>
      </header>

      <section className="wo-band" aria-label="Your money at a glance" data-testid="overview-band">
        <div className="wo-band-fig">
          <p className="wo-band-label">Net worth</p>
          {band.netWorth != null ? (
            <>
              <p className="wo-band-big" data-testid="overview-net-worth">
                {whole(band.netWorth)}
              </p>
              <p className="wo-band-note">
                {band.change && band.change.change !== 0 && (
                  <span className={band.change.change > 0 ? 'is-up' : 'is-down'}>
                    {band.change.change > 0 ? '▲' : '▼'} {whole(Math.abs(band.change.change))} since {band.change.since}
                  </span>
                )}
                {band.yearChange != null && band.yearChange !== 0 && (
                  <span className={band.yearChange > 0 ? 'is-up' : 'is-down'}>
                    {' · '}
                    {band.yearChange > 0 ? '▲' : '▼'} {whole(Math.abs(band.yearChange))} this year
                  </span>
                )}
              </p>
            </>
          ) : (
            <p className="wo-band-note">
              Shows once your accounts are in the app or your spreadsheet is linked.{' '}
              <button type="button" className="text-button" onClick={() => onNavigate('finance:accounts')}>
                Open accounts
              </button>
            </p>
          )}
        </div>
        <div className="wo-band-fig">
          <p className="wo-band-label">Kept in {monthName}</p>
          {band.month ? (
            <>
              <p className={`wo-band-big is-gold ${band.month.kept < 0 ? 'is-neg' : ''}`} data-testid="overview-kept">
                {whole(band.month.kept)}
              </p>
              <p className="wo-band-note">
                {whole(band.month.income)} in · {whole(band.month.spent)} out
              </p>
            </>
          ) : (
            <p className="wo-band-note">No transactions yet this month.</p>
          )}
        </div>
        <div className="wo-band-fig">
          <p className="wo-band-label">Left in budget</p>
          {band.left ? (
            <>
              <p className={`wo-band-big ${band.left.remaining < 0 ? 'is-neg' : ''}`} data-testid="overview-left">
                {whole(band.left.remaining)}
              </p>
              <p className="wo-band-note">
                {band.left.daysLeft} day{band.left.daysLeft === 1 ? '' : 's'} · {formatMoney(band.left.perDay, { whole: true })} a day
              </p>
            </>
          ) : (
            <p className="wo-band-note">
              Set a plan on{' '}
              <button type="button" className="text-button" onClick={() => onNavigate('budget')}>
                Budget
              </button>
            </p>
          )}
        </div>
        {band.spark.length >= 2 && (
          <div className="wo-band-chart">
            <Line points={band.spark} />
            <p className="wo-band-note">Net worth · {band.spark.length} months</p>
          </div>
        )}
      </section>

      <SafeLine safe={safe} onNavigate={onNavigate} className="is-strip" />

      <div className="wo-grid">
        <Panel
          title="Needs you"
          testId="overview-needs"
          onNavigate={onNavigate}
          aside={needs.length > 0 && <span className="wo-count">{needs.length} thing{needs.length === 1 ? '' : 's'}</span>}
        >
          {needs.length === 0 ? (
            <p className="wo-empty">Nothing needs you right now.</p>
          ) : (
            <ul className="wo-list">
              {needs.map((n) => (
                <li key={n.id} className={`wo-row wo-need is-${n.tone}`} data-testid="overview-need">
                  <span className="wo-dot" aria-hidden="true" />
                  <span className="wo-row-label">{n.label}</span>
                  {n.value != null && <span className="wo-row-value">{n.value < 0 ? signedWhole(n.value) : formatMoney(n.value)}</span>}
                  <button type="button" className="wo-act" onClick={() => onNavigate(n.view)}>
                    {n.action} ›
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title="Coming up" link="Calendar" view="fincal" onNavigate={onNavigate} testId="overview-coming">
          {coming.length === 0 ? (
            <p className="wo-empty">No bills or paydays in the next 14 days.</p>
          ) : (
            <ul className="wo-list">
              {coming.map((c) => (
                <li key={c.id} className="wo-row" data-testid="overview-coming-row">
                  <span className="wo-row-date">{day(c.date)}</span>
                  <button type="button" className="wo-row-label wo-row-button" onClick={() => onNavigate(c.kind === 'payday' ? 'paychecks' : 'bills')}>
                    {c.name}
                  </button>
                  <span className={`wo-row-value ${c.amount > 0 ? 'is-pos' : ''}`}>{signedMoney(c.amount)}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title="Cash flow" link="Report" view="report" onNavigate={onNavigate} testId="overview-cashflow">
          <CashFlow months={flow} />
        </Panel>

        <Panel title="What you have and owe" link="Accounts" view="finance:accounts" onNavigate={onNavigate} className="wo-span-2" testId="overview-have">
          {have.length === 0 ? (
            <p className="wo-empty">Your accounts and goals show here once they are in the app or your spreadsheet is linked.</p>
          ) : (
            <dl className="wo-strip">
              {have.map((h) => (
                <div key={h.id} data-testid="overview-have-item">
                  <dt>{h.label}</dt>
                  <dd className={h.owed ? 'is-owed' : ''}>{h.owed ? `−${whole(Math.abs(h.value))}` : whole(h.value)}</dd>
                  <dd className="wo-strip-note">{h.note}</dd>
                </div>
              ))}
            </dl>
          )}
        </Panel>

        <Panel title="Savings goals" link="Savings" view="finance:goals" onNavigate={onNavigate} testId="overview-goals">
          {goals.length === 0 ? (
            <p className="wo-empty">No savings goals yet.</p>
          ) : (
            <ul className="wo-list">
              {goals.map((g) => (
                <li key={g.name} className="wo-row wo-goal" data-testid="overview-goal">
                  <span className="wo-row-label">{g.name}</span>
                  <span className="wo-row-value">{g.percent}%</span>
                  <span className="wo-bar" aria-hidden="true">
                    <span style={{ width: `${g.percent}%` }} />
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </div>
  )
}
