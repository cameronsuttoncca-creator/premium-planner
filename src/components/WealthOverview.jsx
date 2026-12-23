// The computer's Money overview (Meridian, mockup P-Overview-A): one calm column that answers
// "where do I stand right now, and what needs me?". Net worth with its 12-month line and three
// figures (left to spend, kept this month, next payday), then Needs you, the next 14 days of bills
// and paydays, and plain links to the pages that hold the detail (Net worth, Bills & income, Reports).
// It no longer repeats those pages' tables. The phone keeps FD1 (Dashboard.jsx).

import { formatLongDate, fromDateKey, todayKey } from '../lib/dates'
import { formatMoney } from '../lib/money'
import { cashFlow, haveAndOwe, needsYou, overviewBand, overviewGoals } from '../lib/wealthOverview'
import { nextDays } from '../lib/moneyViews'
import { nextPayday } from '../lib/paychecks'
import { ArrowIcon } from './Icons'

const whole = (n) => formatMoney(n, { whole: true }).replace('-', '−')
const signedWhole = (n) => `${n < 0 ? '−' : '+'}${formatMoney(Math.abs(n), { whole: true })}`
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const TONE_MARK = { bad: '!', warn: '$', info: '·' }

/** The 12-month net worth line, drawn across the card. */
function Line({ points }) {
  const w = 600
  const h = 96
  const min = Math.min(...points)
  const max = Math.max(...points)
  const span = max - min || 1
  const xy = points.map((p, i) => [(i / (points.length - 1)) * w, h - 6 - ((p - min) / span) * (h - 12)])
  const d = xy.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ')
  return (
    <svg className="ma-ov-line" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" role="img" aria-label={`Net worth over the last ${points.length} months`}>
      <path d={d} vectorEffect="non-scaling-stroke" />
    </svg>
  )
}

/** One row of the "links onward" card: a title, one line of what is there, and where it opens. */
function Onward({ title, line, to, onOpen, testId }) {
  return (
    <li>
      <button type="button" className="ma-ov-onward" onClick={onOpen} aria-label={`Open ${to}: ${title}`} data-testid={testId}>
        <span className="ma-ov-onward-text">
          <b>{title}</b>
          <span>{line}</span>
        </span>
        <span className="ma-ov-onward-to">
          {to} <ArrowIcon size={12} />
        </span>
      </button>
    </li>
  )
}

export function WealthOverview({ budget, bills = [], paychecks = null, now, balancesDue = null, onNavigate, onAddTransaction }) {
  const today = todayKey(now)
  const monthName = MONTHS[Number(today.slice(5, 7)) - 1]
  const band = overviewBand(budget, today)
  const needs = needsYou({ budget, bills, paychecks, today, balancesDue })
  const next = nextDays({ bills, paychecks, today })
  const flow = cashFlow(budget, today)
  const have = haveAndOwe(budget?.accounts, budget?.goals)
  const goals = overviewGoals(budget?.goals)
  const payday = nextPayday(paychecks, today)
  const hasAccounts = (budget?.accounts?.list ?? []).some((a) => !a.closed)
  const day = (key, options) => fromDateKey(key).toLocaleDateString('en-US', options)
  const busy = next.days.filter((d) => d.items.length)

  const own = have.filter((h) => !h.owed && h.id !== 'goals').reduce((c, h) => c + Math.round(h.value * 100), 0) / 100
  const owe = have.filter((h) => h.owed).reduce((c, h) => c + Math.round(Math.abs(h.value) * 100), 0) / 100
  const flowIn = flow.reduce((c, m) => c + Math.round(m.income * 100), 0) / 100
  const flowOut = flow.reduce((c, m) => c + Math.round(m.spending * 100), 0) / 100

  return (
    <div className="view ma-page ma-narrow ma-ov" data-testid="overview-page">
      <header className="ma-head">
        <div className="ma-head-text">
          <p className="ma-crumb">Money · {formatLongDate(now)}</p>
          <h1>Overview</h1>
        </div>
        <div className="ma-head-actions">
          {hasAccounts && (
            <button type="button" className="ma-btn" onClick={() => onNavigate('finance:accounts')}>
              Check in balances
            </button>
          )}
          {onAddTransaction && (
            <button type="button" className="ma-btn is-primary" onClick={onAddTransaction}>
              Add transaction
            </button>
          )}
        </div>
      </header>

      <section className="ma-card" aria-label="Your money at a glance" data-testid="overview-band">
        <div className="ma-ov-top">
          <div>
            <p className="ma-label">Net worth</p>
            {band.netWorth != null ? (
              <p className="ma-ov-big" data-testid="overview-net-worth">
                {whole(band.netWorth)}
              </p>
            ) : (
              <p className="ma-sub ma-ov-none">
                Shows once your accounts are in the app or your spreadsheet is linked.{' '}
                <button type="button" className="ma-link" onClick={() => onNavigate('finance:accounts')}>
                  Open accounts
                </button>
              </p>
            )}
          </div>
          {band.netWorth != null && (
            <p className="ma-ov-change">
              {band.change && band.change.change !== 0 && (
                <span>
                  <b className={band.change.change > 0 ? 'is-pos' : 'is-neg'}>{signedWhole(band.change.change)}</b> since {band.change.since}
                </span>
              )}
              {band.yearChange != null && band.yearChange !== 0 && (
                <span>
                  <b className={band.yearChange > 0 ? 'is-pos' : 'is-neg'}>{signedWhole(band.yearChange)}</b> this year
                </span>
              )}
            </p>
          )}
        </div>
        {band.spark.length >= 2 && (
          <div className="ma-ov-chart">
            <Line points={band.spark} />
            <p className="ma-ov-axis" aria-hidden="true">
              <span>{band.spark.length} months ago</span>
              <span>Now</span>
            </p>
          </div>
        )}
        <div className="ma-ov-figs">
          <div className="ma-fig">
            <p className="ma-label">Left to spend</p>
            {band.left ? (
              <>
                <p className={`ma-fig-value ${band.left.remaining < 0 ? 'is-neg' : ''}`} data-testid="overview-left">
                  {whole(band.left.remaining)}
                </p>
                <p className="ma-sub">
                  {band.left.daysLeft} day{band.left.daysLeft === 1 ? '' : 's'} left · about {formatMoney(band.left.perDay, { whole: true })} a day
                </p>
              </>
            ) : (
              <p className="ma-sub">
                Set a plan on{' '}
                <button type="button" className="ma-link" onClick={() => onNavigate('budget')}>
                  Budget
                </button>
              </p>
            )}
          </div>
          <div className="ma-fig">
            <p className="ma-label">Kept in {monthName}</p>
            {band.month ? (
              <>
                <p className={`ma-fig-value ${band.month.kept < 0 ? 'is-neg' : ''}`} data-testid="overview-kept">
                  {whole(band.month.kept)}
                </p>
                <p className="ma-sub">
                  In {whole(band.month.income)} · out {whole(band.month.spent)}
                </p>
              </>
            ) : (
              <p className="ma-sub">No transactions yet this month.</p>
            )}
          </div>
          <div className="ma-fig">
            <p className="ma-label">Next payday</p>
            {payday ? (
              <>
                <p className="ma-fig-value" data-testid="overview-payday">
                  {day(payday.date, { weekday: 'short' })} {day(payday.date, { day: 'numeric' })}
                </p>
                <p className="ma-sub">
                  {payday.amount ? `${formatMoney(payday.amount, { whole: true })} · ` : ''}
                  {payday.name}
                </p>
              </>
            ) : (
              <p className="ma-sub">
                None planned.{' '}
                <button type="button" className="ma-link" onClick={() => onNavigate('paychecks')}>
                  Open paychecks
                </button>
              </p>
            )}
          </div>
        </div>
      </section>

      <section className="ma-card" aria-label="Needs you" data-testid="overview-needs">
        <header className="ma-card-head">
          <h2>Needs you</h2>
          {needs.length > 0 && <span className="ma-chip is-warn">{needs.length}</span>}
        </header>
        {needs.length === 0 ? (
          <p className="ma-sub">Nothing needs you right now.</p>
        ) : (
          <ul className="ma-list">
            {needs.map((n) => (
              <li key={n.id} className="ma-li" data-testid="overview-need">
                <span className={`ma-av is-${n.tone}`} aria-hidden="true">
                  {TONE_MARK[n.tone] ?? '·'}
                </span>
                <span className="ma-li-text">
                  <b>{n.label}</b>
                  {n.value != null && <span>{n.value < 0 ? `${formatMoney(Math.abs(n.value), { whole: true })} over` : formatMoney(n.value)}</span>}
                </span>
                <button type="button" className="ma-btn is-small" onClick={() => onNavigate(n.view)}>
                  {n.action}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="ma-card" aria-label="Next 14 days" data-testid="overview-coming">
        <header className="ma-card-head">
          <h2>Next 14 days</h2>
          <span className="ma-sub">
            Out {formatMoney(next.out, { whole: true })} · in {formatMoney(next.in, { whole: true })}
          </span>
          <button type="button" className="ma-link ma-push" onClick={() => onNavigate('bills')}>
            Open Bills &amp; income
          </button>
        </header>
        {busy.length === 0 && <p className="ma-sub">No bills or paydays in the next 14 days.</p>}
        <ol className="ma-ov-days">
          {next.days.map((d, i) => (
            <li key={d.date} className={`${i === 0 ? 'is-today' : ''} ${d.items.length ? '' : 'is-empty'}`}>
              <span className="ma-ov-day">
                {i === 0 ? 'Today' : day(d.date, { weekday: 'short' })} {day(d.date, { day: 'numeric' })}
              </span>
              {d.items.map((x) => (
                <div key={x.id} className="ma-ov-ev-wrap" data-testid="overview-coming-row">
                  <button
                    type="button"
                    className={`ma-ov-ev ${x.kind === 'payday' ? 'is-in' : ''}`}
                    title={`${x.name} ${formatMoney(Math.abs(x.amount))}`}
                    onClick={() => onNavigate(x.kind === 'payday' ? 'paychecks' : 'bills')}
                  >
                    <span>{x.name}</span>
                    <b>{x.amount > 0 ? `+${formatMoney(x.amount)}` : formatMoney(Math.abs(x.amount))}</b>
                  </button>
                </div>
              ))}
            </li>
          ))}
        </ol>
      </section>

      <nav className="ma-card is-flush" aria-label="More about your money">
        <ul className="ma-ov-onwards">
          <Onward
            title="What you have and owe"
            line={have.length ? `Own ${whole(own)} · owe ${whole(owe)}` : 'Your accounts show here once they are in the app or your spreadsheet is linked.'}
            to="Net worth"
            onOpen={() => onNavigate('finance:accounts')}
            testId="overview-have"
          />
          <Onward
            title="Savings goals"
            line={goals.length ? goals.map((g) => `${g.name} ${g.percent}%`).join(' · ') : 'No savings goals yet'}
            to="Goals"
            onOpen={() => onNavigate('finance:goals')}
            testId="overview-goals"
          />
          <Onward
            title="Cash flow"
            line={flow.length ? `In ${whole(flowIn)} · out ${whole(flowOut)} over the last ${flow.length} month${flow.length === 1 ? '' : 's'}` : 'Money in and out shows here once you have transactions.'}
            to="Reports"
            onOpen={() => onNavigate('report')}
          />
        </ul>
      </nav>
    </div>
  )
}
