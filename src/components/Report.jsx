// The Monthly Report page: your spreadsheet's "Monthly Reports" tab, shown as tidy cards, with a Year view
// from its "Annual Financial Summary" tab. The spreadsheet does all the math and picks the month (on its
// Main Dashboard); the app only shows it, read-only.

import SheetReconnect from './SheetReconnect'
import { useMemo, useState } from 'react'
import { useNarrowScreen } from '../hooks/useNarrowScreen'
import { formatLongDate, timeAgo } from '../lib/dates'
import { formatMoney } from '../lib/money'
import { keep } from '../lib/moneyTabs'
import { monthScoreboard, phoneYear, yearFigures, yearMonths } from '../lib/reportView'
import { addMonths } from '../lib/budget'
import { appAnnual, appReport, compareWithSheet, copiedReportMonth, longMonth, startMonth } from '../lib/appReport'
import { YearBars } from './YearBars'
import { Modal } from './Modal'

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

export function ReportView({ report: sheetReport, annual: sheetAnnual, sheets, now, onOpenBudget, appBudget = null, today = '', sheetOff = false }) {
  const [span, setSpan] = useState('month') // 'month' or 'year'
  // Step 105: when money is kept in the app, the report is worked out from transactions, for a month
  // you pick with the arrows (it opens on the month of the copied spreadsheet report, so they can be checked).
  const [month, setMonth] = useState(() => (appBudget ? startMonth(appBudget, today) : null))
  const app = useMemo(() => {
    if (!appBudget || !month) return null
    return {
      report: appReport(appBudget, month),
      annual: appAnnual(appBudget, Number(month.slice(0, 4)), today),
      // Step 106: once the spreadsheet is switched off, there's nothing to check against.
      check: sheetOff ? null : compareWithSheet(appBudget, month),
      copyMonth: sheetOff ? null : ([copiedReportMonth(appBudget.report)].find((m) => m && m <= today.slice(0, 7)) ?? null),
    }
  }, [appBudget, month, today, sheetOff])
  const report = app ? app.report : sheetReport
  const annual = app ? app.annual : sheetAnnual
  const thisMonth = today.slice(0, 7)
  const step = (n) => setMonth((m) => {
    const next = addMonths(m, n)
    return next > thisMonth ? thisMonth : next
  })
  const updated = app
    ? 'Worked out from your transactions'
    : sheets.connected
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
          <h1>
            {span === 'year'
              ? `Year summary${app ? `: ${month.slice(0, 4)}` : annual?.year ? `: ${annual.year}` : ''}`
              : `Monthly Report${app ? `: ${longMonth(month)}` : report?.month ? `: ${report.month}` : ''}`}
          </h1>
          <p className="subtitle" data-testid="report-updated">
            {updated}
          </p>
        </div>
        {app && (
          <div className="button-row rp-step" role="group" aria-label={span === 'year' ? 'Pick a year' : 'Pick a month'}>
            <button type="button" className="button" aria-label={span === 'year' ? 'Earlier year' : 'Earlier month'} onClick={() => step(span === 'year' ? -12 : -1)}>
              ‹
            </button>
            <button
              type="button"
              className="button"
              aria-label={span === 'year' ? 'Later year' : 'Later month'}
              disabled={span === 'year' ? month.slice(0, 4) >= thisMonth.slice(0, 4) : month >= thisMonth}
              onClick={() => step(span === 'year' ? 12 : 1)}
            >
              ›
            </button>
          </div>
        )}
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
      {!sheets.connected && !sheets.appMode && report && (
        <div className="notice" data-testid="report-disconnected">
          Your spreadsheet isn&apos;t connected, so this report isn&apos;t updating.{' '}
          <SheetReconnect sheets={sheets} onOpenBudget={onOpenBudget} />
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
        <YearSummary annual={annual} connected={sheets.connected} onOpenBudget={onOpenBudget} appYear={app ? month.slice(0, 4) : null} />
      ) : !report && app ? (
        <section className="card finance-empty" data-testid="report-empty">
          <h3 className="card-title">Nothing in {longMonth(month)} yet</h3>
          <p className="card-text">The report is worked out from your transactions. Add some on the Transactions page, or pick another month with the arrows.</p>
          {app.copyMonth && app.copyMonth !== month && (
            <button type="button" className="button button-primary" onClick={() => setMonth(app.copyMonth)}>
              Go to {longMonth(app.copyMonth)}
            </button>
          )}
        </section>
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
          {app && <CheckCard check={app.check} month={month} copyMonth={app.copyMonth} onGo={setMonth} />}
          {narrow ? (
            <PhoneReport board={board} report={report} app={Boolean(app)} />
          ) : (
          <>
          <p className="field-hint">
            {app
              ? 'Worked out from your transactions. Use the arrows at the top to see another month.'
              : `${report.prepared ? `${report.prepared}. ` : ''}To see a different month, change the month on your spreadsheet's Main Dashboard, then press Refresh now.`}
          </p>
          <div className="rp-cards">
            {board.budget && <BudgetCard title={board.budgetTitle} budget={board.budget} />}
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
            {board.others.map((s) => (
              <section key={s.title} className="bl-card report-section" aria-label={s.title} data-testid="report-section">
                <h2 className="rp-card-title">{s.title}</h2>
                <div className="table-scroll">
                  <ReportTable section={s} />
                </div>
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

/**
 * Step 93 (design MR1): on a phone the four figures come first, then the insights, then each of the
 * report's tables as one row that opens it in a bottom panel.
 */
function PhoneReport({ board, report, app }) {
  const [open, setOpen] = useState(null) // a row's id
  const income = board.income && keep(board.income, ['this month', 'prior month', 'change'])
  const incomeTotal = income?.rows.find((r) => /^total income/i.test(r.label))
  const tally = board.budget && ['over', 'near', 'on', 'under'].filter((k) => board.budget.counts[k]).map((k) => `${board.budget.counts[k]} ${STATE_WORD[k]}`)
  const rows = [
    board.budget && { id: 'budget', title: 'Budget by category', sub: tally.join(' · ') || 'No budget lines', num: board.budget.total?.actualText || null },
    income && { id: 'income', title: 'Where the money came from', sub: `${income.rows.length} ${income.rows.length === 1 ? 'line' : 'lines'}`, num: incomeTotal?.values[0] || null },
    ...board.others.map((sec, i) => ({ id: `s${i}`, title: sec.title, sub: `${sec.rows.length} ${sec.rows.length === 1 ? 'line' : 'lines'}`, section: sec })),
  ].filter(Boolean)
  const shown = rows.find((r) => r.id === open)
  return (
    <>
      {board.bullets.length > 0 && (
        <section className="phone-card is-static" aria-label="Worth knowing" data-testid="report-phone-insights">
          <span className="phone-eyebrow">Worth knowing</span>
          {board.bullets.map((b, i) => (
            <p key={i} className="phone-card-line">
              {b}
            </p>
          ))}
        </section>
      )}
      {rows.length > 0 && (
        <ul className="phone-list" aria-label="The report's tables" data-testid="report-phone-rows">
          {rows.map((r) => (
            <li key={r.id}>
              <button type="button" className="phone-row" onClick={() => setOpen(r.id)} data-testid="report-phone-row">
                <span className="phone-row-text">
                  <span className="phone-row-title">{r.title}</span>
                  <span className="phone-row-sub">{r.sub}</span>
                </span>
                {r.num && <span className="phone-row-num">{r.num}</span>}
                <span className="phone-row-chevron" aria-hidden="true">
                  ›
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="phone-note">
        {app ? 'Worked out from your transactions. Use the arrows at the top for another month.' : `${report.prepared ? `${report.prepared}. ` : ''}To see a different month, change it on your spreadsheet's Main Dashboard.`}
      </p>
      {shown && (
        <Modal title={shown.title} onClose={() => setOpen(null)}>
          <div className="report-sheet">
            {shown.id === 'budget' && <BudgetCard title={board.budgetTitle} budget={board.budget} />}
            {shown.id === 'income' && (
              <section className="report-section" aria-label="Where the money came from" data-testid="report-section">
                <ReportTable section={income} />
              </section>
            )}
            {shown.section && (
              <section className="report-section" aria-label={shown.title} data-testid="report-section">
                <ReportTable section={shown.section} />
              </section>
            )}
          </div>
        </Modal>
      )}
    </>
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

/**
 * Step 105 (design CK1): while you try the app out, its figures for the month next to the copied
 * spreadsheet report's, each with ✓ or ≠. A difference opens the transactions only in the app.
 */
function CheckCard({ check, month, copyMonth, onGo }) {
  const [open, setOpen] = useState(false)
  if (!copyMonth) return null
  if (!check)
    return (
      <p className="rp-check-note" data-testid="report-check-other">
        Your spreadsheet&apos;s report was copied for {longMonth(copyMonth)}.{' '}
        <button type="button" className="text-button" onClick={() => onGo(copyMonth)}>
          Compare {longMonth(copyMonth)}
        </button>
      </p>
    )
  const all = check.matches === check.count
  const n = check.onlyInApp.length
  return (
    <section className="bl-card rp-check" aria-label="App vs spreadsheet" data-testid="report-check">
      <div className="rp-check-head">
        <h2 className="rp-card-title">App vs spreadsheet</h2>
        <span className={`rp-check-pill ${all ? 'is-all' : ''}`} data-testid="report-check-count">
          {check.matches} of {check.count} match
        </span>
      </div>
      <table className="rp-check-table">
        <thead>
          <tr>
            <th scope="col">
              <span className="visually-hidden">Figure</span>
            </th>
            <th scope="col" className="num">
              App
            </th>
            <th scope="col" className="num">
              Sheet
            </th>
            <th scope="col">
              <span className="visually-hidden">Same?</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {check.rows.map((r) => (
            <tr key={r.key} className={r.same ? 'is-same' : 'is-diff'} data-testid="report-check-row">
              <th scope="row">{r.label}</th>
              <td className="num">{r.app}</td>
              <td className="num">{r.sheet}</td>
              <td className="rp-check-mark" aria-label={r.same ? 'Matches' : 'Differs'}>
                {r.same ? '✓' : '≠'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {all ? (
        <p className="rp-check-foot is-all">Everything matches your spreadsheet for {longMonth(month)}.</p>
      ) : n > 0 ? (
        <button type="button" className="rp-check-foot" onClick={() => setOpen(true)} data-testid="report-check-why">
          <span>
            {check.apart > 0 ? `${whole(check.apart)} apart: ` : ''}
            <b>
              {n} {n === 1 ? 'transaction is' : 'transactions are'}
            </b>{' '}
            only in the app
          </span>
          <span aria-hidden="true">›</span>
        </button>
      ) : (
        <p className="rp-check-foot">No transactions are only in the app, so your spreadsheet may count something differently, such as transfers or refunds.</p>
      )}
      {open && (
        <Modal title={`Only in the app · ${longMonth(month)}`} onClose={() => setOpen(false)}>
          <p className="field-hint">Added in the app (by hand, from a bank file or a bill marked paid), so your spreadsheet&apos;s copy doesn&apos;t have them.</p>
          <ul className="rp-check-list" data-testid="report-check-list">
            {check.onlyInApp.map((t) => (
              <li key={t.id}>
                <span>
                  <b>{t.description || t.category || 'Transaction'}</b>
                  <span className="bl-muted">
                    {' '}
                    · {t.date.slice(5).replace('-', '/')}
                    {t.category ? ` · ${t.category}` : ''}
                  </span>
                </span>
                <b className={t.amount < 0 ? '' : 'is-in'}>{cents(t.amount)}</b>
              </li>
            ))}
          </ul>
        </Modal>
      )}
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
function YearSummary({ annual, connected, onOpenBudget, appYear }) {
  const narrow = useNarrowScreen()
  if (!annual && appYear)
    return (
      <section className="card finance-empty" data-testid="year-empty">
        <h3 className="card-title">Nothing in {appYear} yet</h3>
        <p className="card-text">The year is worked out from your transactions. Pick another year with the arrows.</p>
      </section>
    )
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
  if (narrow) return <PhoneYearSummary annual={annual} appYear={appYear} />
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
      <p className="field-hint" data-testid="year-source">
        {appYear
          ? `Worked out from your transactions.${annual.copied?.length ? ' Paler months were copied from your spreadsheet.' : ''}`
          : "So far this year, from your spreadsheet's Annual Financial Summary."}
      </p>
    </div>
  )
}

/** Step 108 (design RY1): on a phone, four numbers against last year, a plain "in short" line and the three biggest costs. */
function PhoneYearSummary({ annual, appYear }) {
  const y = phoneYear(annual)
  const vs = (p) => (p == null ? null : `${p > 0 ? '▲' : p < 0 ? '▼' : ''} ${Math.abs(p)}% vs last year`.trim())
  const cards = [
    y.income != null && { id: 'stat-year-income', label: 'Came in', value: whole(y.income), sub: vs(y.incomeChange) },
    y.spending != null && { id: 'stat-year-spending', label: 'Went out', value: whole(y.spending), sub: vs(y.spendingChange) },
    y.kept != null && { id: 'stat-year-net', label: y.kept < 0 ? 'Short' : 'Kept', value: whole(y.kept), sub: y.rate != null ? `${y.rate.toFixed(1)}% saved` : null },
    y.best && { id: 'stat-year-best', label: 'Best month', value: y.best.month, sub: `${whole(y.best.kept)} ${y.best.kept < 0 ? 'short' : 'kept'}` },
  ].filter(Boolean)
  return (
    <div data-testid="year-summary" className="rp-phone-year">
      <section className="rp-year-cards" aria-label="This year at a glance">
        {cards.map((c) => (
          <div key={c.id} className="bl-card rp-year-card" data-testid={c.id}>
            <p className="bl-eyebrow">{c.label}</p>
            <p className={`rp-year-value ${c.value.startsWith('−') ? 'is-neg' : ''}`}>{c.value}</p>
            {c.sub && <p className="rp-year-sub">{c.sub}</p>}
          </div>
        ))}
      </section>
      {y.inShort && (
        <section className="bl-card rp-in-short" data-testid="year-in-short">
          <h2 className="rp-card-title">In short</h2>
          <p>{y.inShort}</p>
        </section>
      )}
      {y.top.length > 0 && (
        <section className="bl-card rp-top-costs" aria-label="Biggest costs" data-testid="year-top-costs">
          <h2 className="rp-card-title">Biggest costs</h2>
          <ul>
            {y.top.map((t) => (
              <li key={t.name} data-testid="year-top-cost">
                <span>{t.name}</span>
                <span>
                  <b>{whole(t.amount)}</b>
                  {t.change != null && t.change !== 0 && <small className={t.change > 0 ? 'is-up' : 'is-down'}>{t.change > 0 ? '▲' : '▼'} {Math.abs(t.change)}%</small>}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <p className="field-hint" data-testid="year-source">
        {appYear ? 'Worked out from your transactions.' : "From your spreadsheet's Annual Financial Summary."} The month chart and full tables are on the computer.
      </p>
    </div>
  )
}
