// The Monthly Report page: your spreadsheet's "Monthly Reports" tab, shown as tidy cards, with a Year view
// from its "Annual Financial Summary" tab. The spreadsheet does all the math and picks the month (on its
// Main Dashboard); the app only shows it, read-only.

import { useState } from 'react'
import { useNarrowScreen } from '../hooks/useNarrowScreen'
import { formatLongDate, timeAgo } from '../lib/dates'
import { formatMoney } from '../lib/money'
import { keep } from '../lib/moneyTabs'
import { monthScoreboard, yearFigures, yearMonths } from '../lib/reportView'
import { YearBars } from './YearBars'

const whole = (n) => formatMoney(n, { whole: true }).replace('-', '−')
const cents = (n) => formatMoney(n).replace('-', '−')

// Rows that sum up a table are shown in bold.
const IS_TOTAL = /^(total|all categories|net worth|net cash flow)/i

// Status words (like "Over Budget" or "On Track") get a colour.
function tone(value) {
  if (/over|behind|off track/i.test(value)) return 'danger'
  if (/near|watch/i.test(value)) return 'warning'
  if (/on track|paid in full|under|ahead|done/i.test(value)) return 'success'
  return null
}

export function ReportTable({ section }) {
  const { columns, rows, labelHeading } = section
  return (
    <table className="report-table">
      <thead>
        <tr>
          <th scope="col">{labelHeading}</th>
          {columns.map((c, i) => (
            <th key={i} scope="col" className="num">
              {c}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={i} className={IS_TOTAL.test(r.label) ? 'is-total' : ''} data-testid="report-row">
            <th scope="row">{r.label}</th>
            {columns.map((c, j) => {
              const v = r.values[j] || ''
              const t = c.toLowerCase() === 'status' ? tone(v) : null
              return (
                <td key={j} className="num" data-label={c}>
                  {t ? <span className={`goal-status tone-${t}`}>{v}</span> : v || '—'}
                </td>
              )
            })}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

/** Computer only: a report table with many columns or rows takes the full width; short ones sit two across. */
const isWideSection = (s) => s.columns.length > 4 || s.rows.length > 8

export function ReportView({ report, annual, sheets, now, onOpenBudget }) {
  const [span, setSpan] = useState('month') // 'month' or 'year'
  const updated = sheets.connected
    ? `Live from "${sheets.sheet.title || 'your spreadsheet'}" · ${
        sheets.status === 'refreshing' ? 'Updating…' : sheets.checkedAt ? `Updated ${timeAgo(sheets.checkedAt, now)}` : 'Not updated yet'
      }`
    : 'From your spreadsheet'
  const board = monthScoreboard(report)
  const narrow = useNarrowScreen()

  return (
    <div className={`view report-view ${narrow ? '' : 'is-wide'}`}>
      <header className="view-header">
        <div>
          <p className="eyebrow">{formatLongDate(now)}</p>
          <h1>{span === 'year' ? `Year summary${annual?.year ? `: ${annual.year}` : ''}` : `Monthly Report${report?.month ? `: ${report.month}` : ''}`}</h1>
          <p className="subtitle" data-testid="report-updated">
            {updated}
          </p>
        </div>
        {sheets.connected && (
          <div className="button-row">
            <button
              type="button"
              className="button button-primary"
              onClick={() => (sheets.status === 'sign-in' ? sheets.signIn() : sheets.refresh({ force: true }))}
              disabled={sheets.status === 'refreshing'}
            >
              Refresh now
            </button>
          </div>
        )}
      </header>

      {sheets.status === 'sign-in' && (
        <div className="notice tone-warning">
          Sign in with Google again to update this report.{' '}
          <button type="button" className="text-button" onClick={sheets.signIn}>
            Sign in
          </button>
        </div>
      )}
      {sheets.connected && (sheets.error || sheets.financeError) && (
        <div className="notice tone-danger" role="alert">
          {sheets.financeError || sheets.error}
        </div>
      )}
      {!sheets.connected && report && (
        <div className="notice">
          Your spreadsheet isn&apos;t connected, so this report isn&apos;t updating.{' '}
          <button type="button" className="text-button" onClick={onOpenBudget}>
            Connect it on the Budget page
          </button>
        </div>
      )}

      <div className="view-switch report-span" role="group" aria-label="Show">
        <button type="button" aria-pressed={span === 'month'} onClick={() => setSpan('month')}>
          Month
        </button>
        <button type="button" aria-pressed={span === 'year'} onClick={() => setSpan('year')}>
          Year
        </button>
      </div>

      {span === 'year' ? (
        <YearSummary annual={annual} connected={sheets.connected} onOpenBudget={onOpenBudget} />
      ) : !report ? (
        <section className="card finance-empty" data-testid="report-empty">
          <h3 className="card-title">{sheets.connected ? 'Nothing read yet' : 'Connect your spreadsheet'}</h3>
          <p className="card-text">
            {sheets.connected
              ? 'Your monthly report shows here once your spreadsheet\'s "Monthly Reports" tab has been read. Press Refresh now to try again.'
              : 'The report comes straight from your spreadsheet\'s "Monthly Reports" tab. Connect the spreadsheet on the Budget page first.'}
          </p>
          {!sheets.connected && (
            <button type="button" className="button button-primary" onClick={onOpenBudget}>
              Go to Budget
            </button>
          )}
        </section>
      ) : (
        <>
          <Scoreboard figures={board.figures} />
          <p className="field-hint">
            {report.prepared ? `${report.prepared}. ` : ''}To see a different month, change the month on your spreadsheet&apos;s Main Dashboard, then press Refresh now.
          </p>
          <div className={`rp-main ${board.budget ? '' : 'is-single'}`}>
            {board.budget && <BudgetCard title={board.budgetTitle} budget={board.budget} />}
            <div className="rp-side">
              {board.income && (
                <section className="bl-card report-section" aria-label="Where the money came from" data-testid="report-section">
                  <h2 className="rp-card-title">Where the money came from</h2>
                  <div className="table-scroll">
                    <ReportTable section={keep(board.income, ['this month', 'prior month', 'change'])} />
                  </div>
                </section>
              )}
              {board.bullets.length > 0 && (
                <section className="bl-card report-section" aria-label="Worth knowing" data-testid="report-section">
                  <h2 className="rp-card-title">Worth knowing</h2>
                  <ul className="rp-insights">
                    {board.bullets.map((b, i) => (
                      <li key={i}>{b}</li>
                    ))}
                  </ul>
                  {report.prepared && <p className="bl-muted rp-prepared">{report.prepared}</p>}
                </section>
              )}
            </div>
          </div>
          {board.others.length > 0 && (
            <>
              <p className="bl-eyebrow rp-more">More from the report</p>
              <div className={narrow ? undefined : 'report-grid'}>
                {board.others.map((s) => (
                  <section
                    key={s.title}
                    className={`bl-card report-section ${!narrow && isWideSection(s) ? 'is-full' : ''}`}
                    aria-label={s.title}
                    data-testid="report-section"
                  >
                    <h2 className="rp-card-title">{s.title}</h2>
                    <ReportTable section={s} />
                  </section>
                ))}
              </div>
            </>
          )}
        </>
      )}
    </div>
  )
}

const SCORE_IDS = { income: 'stat-report-income', spending: 'stat-report-spending', net: 'stat-report-net', rate: 'stat-report-rate' }

/** The Month view's four figures, each with last month and whether the change is good news. */
function Scoreboard({ figures }) {
  if (!figures.length) return null
  const change = (f) => {
    if (f.diff == null) return null
    if (f.diff === 0) return 'Same as last month'
    const size = f.points ? `${Math.abs(f.diff).toFixed(1)} pts` : whole(Math.abs(f.diff))
    return `${f.better ? '▲ better' : '▼ worse'} by ${size}`
  }
  return (
    <section className="rp-score" aria-label="This month at a glance">
      {figures.map((f) => (
        <div key={f.key} className={`rp-score-cell ${f.key === 'net' ? 'is-kept' : ''}`} data-testid={SCORE_IDS[f.key]}>
          <p className="bl-eyebrow">{f.label}</p>
          <p className={`rp-score-value ${f.value != null && f.value < 0 ? 'is-neg' : ''}`}>{f.text}</p>
          {f.prior != null && <p className="rp-score-prior">Last month {f.points ? `${f.prior.toFixed(1)}%` : cents(f.prior)}</p>}
          {change(f) && <p className={`rp-score-change ${f.better === false ? 'is-worse' : f.better ? 'is-better' : ''}`}>{change(f)}</p>}
        </div>
      ))}
    </section>
  )
}

const STATE_WORD = { over: 'over', near: 'near limit', on: 'on budget', under: 'under' }

/** Every budget line with a coloured dot: red over, amber near its limit, gold on budget, green under. */
function BudgetCard({ title, budget }) {
  const { lines, total, counts } = budget
  const tally = ['over', 'near', 'on', 'under'].filter((k) => counts[k]).map((k) => `${counts[k]} ${STATE_WORD[k]}`)
  const result = (l) => {
    if (l.state === 'over') return l.diff != null ? `${whole(l.diff)} over` : l.status || 'Over'
    if (l.state === 'near') return l.diff != null && l.diff < 0 ? `${whole(-l.diff)} left` : 'Near limit'
    if (l.state === 'under') return `${whole(-l.diff)} under`
    return 'On budget'
  }
  const amounts = (l) => (l.actualText && l.budgetText ? `${l.actualText} of ${l.budgetText}` : l.actualText || l.budgetText)
  return (
    <section className="bl-card report-section rp-budget" aria-label="Budget, category by category" data-testid="report-section">
      <h2 className="rp-card-title">Budget, category by category</h2>
      <p className="bl-muted rp-budget-tally" data-testid="budget-tally">
        {tally.join(' · ') || 'No budget lines'}
        {title ? ` · from ${title.replace(/\s*\(.*\)$/, '')}` : ''}
      </p>
      <ul className="rp-budget-list">
        {lines.map((l) => (
          <li key={l.label} className={`rp-budget-row is-${l.state}`} data-testid="budget-line">
            <i className="rp-dot" aria-hidden="true" />
            <span className="rp-budget-name">{l.label}</span>
            <span className="rp-budget-amounts">{amounts(l)}</span>
            <b className="rp-budget-result">{result(l)}</b>
          </li>
        ))}
      </ul>
      {total && (
        <p className="rp-budget-total" data-testid="budget-total">
          <span>{total.label}</span>
          <b>{amounts(total)}</b>
        </p>
      )}
    </section>
  )
}

/** The Year view: the spreadsheet's "Annual Financial Summary" tab as four cards, paired bars and two tables. */
function YearSummary({ annual, connected, onOpenBudget }) {
  const narrow = useNarrowScreen()
  if (!annual)
    return (
      <section className="card finance-empty" data-testid="year-empty">
        <h3 className="card-title">{connected ? 'Nothing read yet' : 'Connect your spreadsheet'}</h3>
        <p className="card-text">
          {connected
            ? 'Your year summary shows here once your spreadsheet\'s "Annual Financial Summary" tab has been read. Press Refresh now to try again.'
            : 'The year summary comes straight from your spreadsheet\'s "Annual Financial Summary" tab. Connect the spreadsheet on the Budget page first.'}
        </p>
        {!connected && (
          <button type="button" className="button button-primary" onClick={onOpenBudget}>
            Go to Budget
          </button>
        )}
      </section>
    )
  const f = yearFigures(annual)
  const months = yearMonths(annual)
  const cards = [
    f.income != null && {
      id: 'stat-year-income',
      label: 'Income so far',
      value: whole(f.income),
      sub: f.incomePrior != null ? `Last year ${whole(f.incomePrior)}` : null,
    },
    f.spending != null && {
      id: 'stat-year-spending',
      label: 'Spending so far',
      value: whole(f.spending),
      sub: f.monthsCounted ? `${f.monthsCounted} ${f.monthsCounted === 1 ? 'month' : 'months'} · ${whole(f.perMonth)} a month` : null,
    },
    f.kept != null && {
      id: 'stat-year-net',
      label: f.kept < 0 ? 'Short' : 'Kept',
      value: whole(f.kept),
      sub: f.rate != null ? `${f.rate.toFixed(1)}% savings rate` : null,
      kept: true,
    },
    f.best && { id: 'stat-year-best', label: 'Best month', value: f.best.month, sub: `${whole(f.best.kept)} ${f.best.kept < 0 ? 'short' : 'kept'}` },
  ].filter(Boolean)
  const tables = [
    annual.compare?.rows.length > 0 && {
      title: 'This year vs last year',
      section: narrow ? keep(annual.compare, ['this year', 'prior year', 'change']) : annual.compare,
    },
    annual.categories?.rows.length > 0 && {
      title: 'Where it went',
      section: narrow ? keep(annual.categories, ['this year', '% of', 'monthly avg']) : annual.categories,
    },
  ].filter(Boolean)

  return (
    <div data-testid="year-summary">
      {cards.length > 0 && (
        <section className="rp-year-cards" aria-label="This year at a glance">
          {cards.map((c) => (
            <div key={c.id} className={`bl-card rp-year-card ${c.kept ? 'is-kept' : ''}`} data-testid={c.id}>
              <p className="bl-eyebrow">{c.label}</p>
              <p className={`rp-year-value ${c.value.startsWith('−') ? 'is-neg' : ''}`}>{c.value}</p>
              {c.sub && <p className="rp-year-sub">{c.sub}</p>}
            </div>
          ))}
        </section>
      )}
      <section className="bl-card rp-year-chart" aria-label="Month by month">
        <h2 className="rp-card-title">Month by month</h2>
        <YearBars months={months} height={narrow ? 230 : 300} />
      </section>
      {tables.length > 0 && (
        <div className="rp-year-tables">
          {tables.map((t) => (
            <section key={t.title} className="bl-card report-section" aria-label={t.title} data-testid="year-section">
              <h2 className="rp-card-title">{t.title}</h2>
              <div className="table-scroll">
                <ReportTable section={t.section} />
              </div>
            </section>
          ))}
        </div>
      )}
      {annual.snapshot.length > 0 && (
        <section className="bl-card report-section rp-snapshot" aria-label="Wealth snapshot" data-testid="year-snapshot">
          <h2 className="rp-card-title">Wealth snapshot</h2>
          <dl className="finance-facts">
            {annual.snapshot.map((x) => (
              <div key={x.label} className="finance-fact">
                <dt>{x.label}</dt>
                <dd>{x.value}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}
      <p className="field-hint">So far this year, from your spreadsheet&apos;s Annual Financial Summary.</p>
    </div>
  )
}
