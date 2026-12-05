// The Monthly Report page: your spreadsheet's "Monthly Reports" tab, shown as tidy cards, with a Year view
// from its "Annual Financial Summary" tab. The spreadsheet does all the math and picks the month (on its
// Main Dashboard); the app only shows it, read-only.

import { useState } from 'react'
import { useNarrowScreen } from '../hooks/useNarrowScreen'
import { formatLongDate, timeAgo } from '../lib/dates'
import { reportFigure } from '../lib/finance'
import { dropEmpty, gridRow, keep } from '../lib/moneyTabs'
import { Stat } from './Budget'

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
  const figures = report
    ? [
        ['Income', reportFigure(report, 'Total income'), 'stat-report-income'],
        ['Spending', reportFigure(report, 'Total spending'), 'stat-report-spending'],
        ['Net cash flow', reportFigure(report, 'Net cash flow'), 'stat-report-net'],
        ['Savings rate', reportFigure(report, 'Savings rate'), 'stat-report-rate'],
      ].filter(([, v]) => v)
    : []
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
          {figures.length > 0 && (
            <section className="bill-stats finance-stats report-stats" aria-label="This month at a glance">
              {figures.map(([label, value, testId]) => (
                <Stat key={label} label={label} value={value} tone={value.startsWith('-') ? 'danger' : undefined} testId={testId} />
              ))}
            </section>
          )}
          <p className="field-hint">
            {report.prepared ? `${report.prepared}. ` : ''}To see a different month, change the month on your spreadsheet&apos;s Main Dashboard, then press Refresh now.
          </p>
          <div className={narrow ? undefined : 'report-grid'}>
            {report.sections.map((s) => (
              <section
                key={s.title}
                className={`card report-section ${!narrow && isWideSection(s) ? 'is-full' : ''}`}
                aria-label={s.title}
                data-testid="report-section"
              >
                <h2 className="card-title">{s.title}</h2>
                {s.bullets.length > 0 && (
                  <ul className="report-insights">
                    {s.bullets.map((b, i) => (
                      <li key={i}>{b}</li>
                    ))}
                  </ul>
                )}
                {s.rows.length > 0 && <ReportTable section={s} />}
              </section>
            ))}
          </div>
        </>
      )}
    </div>
  )
}

/** The Year view: the spreadsheet's "Annual Financial Summary" tab. */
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
  const thisYear = (label) => gridRow(annual.compare, label)?.values[0] || null
  const figures = [
    ['Income', thisYear('Total income'), 'stat-year-income'],
    ['Spending', thisYear('Total spending'), 'stat-year-spending'],
    ['Net cash flow', thisYear('Net cash flow'), 'stat-year-net'],
    ['Savings rate', thisYear('Savings rate'), 'stat-year-rate'],
  ].filter(([, v]) => v)
  const tables = [
    annual.months && {
      title: 'Month by month',
      section: narrow ? keep(annual.months, ['year total', 'monthly avg']) : dropEmpty(annual.months),
    },
    annual.compare?.rows.length > 0 && {
      title: 'This year vs last year',
      section: narrow ? keep(annual.compare, ['this year', 'prior year', 'change']) : annual.compare,
    },
    annual.categories?.rows.length > 0 && { title: 'Spending by category', section: annual.categories },
  ].filter(Boolean)

  return (
    <div data-testid="year-summary">
      {figures.length > 0 && (
        <section className="bill-stats finance-stats report-stats" aria-label="This year at a glance">
          {figures.map(([label, value, testId]) => (
            <Stat key={label} label={label} value={value} tone={value.startsWith('-') ? 'danger' : undefined} testId={testId} />
          ))}
        </section>
      )}
      <p className="field-hint">So far this year, from your spreadsheet&apos;s Annual Financial Summary.</p>
      {annual.snapshot.length > 0 && (
        <section className="card report-section" aria-label="Wealth snapshot" data-testid="year-snapshot">
          <h2 className="card-title">Wealth snapshot</h2>
          <dl className="finance-facts">
            {annual.snapshot.map((f) => (
              <div key={f.label} className="finance-fact">
                <dt>{f.label}</dt>
                <dd>{f.value}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}
      {tables.map((t) => (
        <section key={t.title} className="card report-section" aria-label={t.title} data-testid="year-section">
          <h2 className="card-title">{t.title}</h2>
          <div className="table-scroll">
            <ReportTable section={t.section} />
          </div>
        </section>
      ))}
    </div>
  )
}
