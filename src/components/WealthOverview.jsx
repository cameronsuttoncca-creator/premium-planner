// Step 155 (design OV1): the computer's Wealth overview, which replaces the Financial Dashboard and
// Other Financials › Overview. It answers "where do I stand right now?":
// a navy statement band (net worth, kept this month, left to spend, 12-month line), then Coming up,
// Cash flow, Savings goals, and What you have and owe. Every panel title links to the
// page where you act on it. The month and year look-back is on Report. The phone keeps FD1.
// In the Heirloom (Step 243) the same panels lie on two pages, beside the adding-machine tape.

import { formatLongDate, fromDateKey, todayKey } from '../lib/dates'
import { formatMoney } from '../lib/money'
import { cashFlow, comingUp, haveAndOwe, leftNote, lineScale, overviewBand, overviewGoals } from '../lib/wealthOverview'
import { useJournalLook } from '../lib/journalLook'
import { nearestGoal, sinceStart, tapeOf } from '../lib/journalMoney'
import { CHAPTERS } from '../lib/book'
import { ArrowIcon, PlusIcon } from './Icons'
import { PageEyebrow } from './PageEyebrow'
import { Clip } from './BookParts'
import { Spread, TillRoll } from './JournalMoney'

const whole = (n) => formatMoney(n, { whole: true })
const signedMoney = (n) => `${n < 0 ? '−' : '+'}${formatMoney(Math.abs(n))}`
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

// The Heirloom's list of pages to turn to from here.
const TURN_TO = CHAPTERS.find((c) => c.id === 'money').pages.filter((p) => ['budget', 'bills', 'savings', 'investments', 'report'].includes(p.place))

function Panel({ title, link, view, onNavigate, className = '', testId, children }) {
  return (
    <section className={`wo-panel ${className}`} aria-label={title} data-testid={testId}>
      <header className="wo-panel-head">
        <h2>{title}</h2>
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

/** The same line in the Journal look: large enough to read, so with its amounts and months (Step 237). */
function DrawnLine({ points, months }) {
  const { lo, hi, ticks } = lineScale(points)
  const x = (i) => (i / (points.length - 1)) * 100
  const y = (v) => 100 - ((v - lo) / (hi - lo)) * 100
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(2)},${y(p).toFixed(2)}`).join(' ')
  return (
    <div className="jw-line" role="img" aria-label={`Net worth over the last ${points.length} months, from ${whole(points[0])} to ${whole(points.at(-1))}`}>
      {ticks.map((t) => (
        <span key={t} className="jw-tick" style={{ top: `${y(t)}%` }}>
          <span>{whole(t)}</span>
        </span>
      ))}
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <path d={`${d} L100,100 L0,100 Z`} className="wo-line-fill" />
        <path d={d} className="wo-line-stroke" />
      </svg>
      <i className="jw-end" style={{ top: `${y(points.at(-1))}%` }} />
      {months.map((m, i) => (
        <span key={i} className="jw-month" style={{ left: `${x(i)}%` }}>
          {m}
        </span>
      ))}
    </div>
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

export function WealthOverview({ budget, bills = [], paychecks = null, now, onNavigate, onAddTransaction }) {
  const today = todayKey(now)
  const monthName = MONTHS[Number(today.slice(5, 7)) - 1]
  const band = overviewBand(budget, today)
  const coming = comingUp({ bills, paychecks, today })
  const flow = cashFlow(budget, today)
  const have = haveAndOwe(budget?.accounts, budget?.goals)
  const goals = overviewGoals(budget?.goals)
  const day = (key) => fromDateKey(key).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric' })
  const { shown: journal } = useJournalLook()
  const hasAccounts = (budget?.accounts?.list ?? []).some((a) => !a.closed)

  const tape = journal ? tapeOf(budget?.accounts) : null
  const near = journal ? nearestGoal(budget?.goals?.items) : null
  const rise = journal ? sinceStart(budget?.netWorth?.history, band.netWorth, today) : null

  const bandBox = (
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
        <p className="wo-band-label">Left to spend</p>
        {band.left ? (
          <>
            <p className={`wo-band-big ${band.left.remaining < 0 ? 'is-neg' : ''}`} data-testid="overview-left">
              {whole(band.left.remaining)}
            </p>
            <p className="wo-band-note">
              {leftNote(band.left)}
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
      {band.spark.length >= 2 && !journal && (
        <div className="wo-band-chart">
          <Line points={band.spark} />
          <p className="wo-band-note">Net worth · {band.spark.length} months</p>
        </div>
      )}
    </section>
  )
  const comingPanel = (
    <Panel title="Coming up" link="Bills" view="bills" onNavigate={onNavigate} testId="overview-coming">
      {coming.length === 0 ? (
        <p className="wo-empty">No bills or paydays in the next 14 days.</p>
      ) : (
        <ul className="wo-list">
          {coming.map((c) => (
            <li key={c.id} className="wo-row" data-testid="overview-coming-row">
              <span className={`wo-row-date ${c.late ? 'is-late' : ''}`}>{c.late ? 'Late' : day(c.date)}</span>
              <button type="button" className="wo-row-label wo-row-button" onClick={() => onNavigate(c.kind === 'payday' ? 'paychecks' : 'bills')}>
                {c.name}
              </button>
              <span className={`wo-row-value ${c.amount > 0 ? 'is-pos' : ''}`}>{signedMoney(c.amount)}</span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  )
  const flowPanel = (
    <Panel title="Cash flow" link="Report" view="report" onNavigate={onNavigate} testId="overview-cashflow">
      <CashFlow months={flow} />
    </Panel>
  )
  const goalsPanel = (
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
  )
  const havePanel = (
    <Panel title="What you have and owe" link="Accounts" view="finance:accounts" onNavigate={onNavigate} className="wo-span-all" testId="overview-have">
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
  )

  return (
    <div className="view is-wide wealth-overview">
      <header className="page-head wo-head">
        <div>
          <PageEyebrow className="wo-eyebrow" section="Wealth" page="Overview" note={formatLongDate(now)} />
          <h1>Where you stand</h1>
        </div>
        <div className="page-tools wo-head-actions">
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

      {journal ? (
        <Spread
          className="jm-overview"
          left={
            <>
              {bandBox}
              <div className="jm-pair">
                <div className="jm-clipped">
                  <Clip />
                  {comingPanel}
                </div>
                {flowPanel}
              </div>
              {goalsPanel}
            </>
          }
          right={
            <div className="jm-pair is-tape">
              {tape ? <TillRoll tape={tape} onOpen={() => onNavigate('finance:accounts')} /> : havePanel}
              <div className="jm-stack">
                {band.spark.length >= 2 && (
                  <section className="jm-rise" aria-labelledby="jm-rise-title">
                    <h2 id="jm-rise-title">{rise ? `${rise.change > 0 ? 'Up' : 'Down'} since ${rise.since}` : 'Net worth'}</h2>
                    {rise && (
                      <p className="jm-rise-by">
                        {rise.change > 0 ? '+' : '−'}
                        {whole(Math.abs(rise.change))}
                      </p>
                    )}
                    <DrawnLine points={band.spark} months={band.sparkMonths} />
                  </section>
                )}
                <nav className="jm-turnto" aria-labelledby="jm-turnto-title">
                  <h2 id="jm-turnto-title">Turn to</h2>
                  {TURN_TO.map((p) => (
                    <button key={p.place} type="button" onClick={() => onNavigate(p.place)}>
                      <span>{p.label}</span>
                      <b>{p.n}</b>
                    </button>
                  ))}
                </nav>
                {near && (
                  <p className="jm-sticky">
                    {whole(near.left)} more fills the {near.name} jar.
                  </p>
                )}
              </div>
            </div>
          }
        />
      ) : (
        <>
          {bandBox}
          <div className="wo-grid">
            {comingPanel}
            {flowPanel}
            {goalsPanel}
            {havePanel}
          </div>
        </>
      )}
    </div>
  )
}
