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
import { YearMonthsCard, YearSourcesCard } from './BudgetYear'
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

export function ReportView({ report: sheetReport, annual: sheetAnnual, sheets, now, onOpenBudget, appBudget = null, today = '', sheetOff = false, budget = null, span: spanProp, onSpan, onOpenBudgetMonth }) {
  // 'month' or 'year'. Step 168: the app can hold the choice, so Budget's Year link opens the Year side.
  const [ownSpan, setOwnSpan] = useState('month')
  const span = spanProp ?? ownSpan
  const setSpan = onSpan ?? setOwnSpan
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

  if (!narrow)
    return (
      <DeskReport
        span={span}
        setSpan={setSpan}
        app={app}
        month={month}
        setMonth={setMonth}
        step={step}
        thisMonth={thisMonth}
        report={report}
        annual={annual}
        board={board}
        sheets={sheets}
        updated={updated}
        onOpenBudget={onOpenBudget}
        budget={budget}
        now={now}
        onOpenBudgetMonth={onOpenBudgetMonth}
      />
    )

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
      sub: f.incomePrior != null ? `${annual.toDate ? 'By this day last year' : 'Last year'} ${whole(f.incomePrior)}` : null,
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
      title: annual.toDate ? 'This year vs last year, to this date' : 'This year vs last year',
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

/** "March 2027" → "March". */
const monthWord = (label) => String(label || '').split(' ')[0]
const keptWords = (v) => (v < 0 ? `you were ${whole(-v)} short` : `you kept ${whole(v)}`)

/** A small line of what was kept each month this year (months with figures only). */
function KeptLine({ months }) {
  const pts = months.filter((m) => m.kept != null)
  if (pts.length < 2) return <p className="sg-muted">The line appears once two months have figures.</p>
  const w = 320
  const h = 90
  const vals = pts.map((p) => p.kept)
  const lo = Math.min(0, ...vals)
  const hi = Math.max(0, ...vals)
  const x = (i) => 14 + (i * (w - 28)) / (pts.length - 1)
  const y = (v) => 6 + (h - 12) * (1 - (v - lo) / (hi - lo || 1))
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.kept).toFixed(1)}`).join(' ')
  return (
    <svg className="rp-kept-line" viewBox={`0 0 ${w} ${h + 16}`} role="img" aria-label={`Kept each month: ${pts.map((p) => `${p.month} ${whole(p.kept)}`).join(', ')}`} data-testid="report-kept-line">
      <line x1="0" x2={w} y1={y(0)} y2={y(0)} className="rp-kept-zero" />
      <path d={`${line} L${x(pts.length - 1).toFixed(1)},${y(lo).toFixed(1)} L${x(0).toFixed(1)},${y(lo).toFixed(1)} Z`} className="rp-kept-area" />
      <path d={line} className="rp-kept-path" />
      <circle cx={x(pts.length - 1)} cy={y(pts.at(-1).kept)} r="4" className="rp-kept-dot" />
      {pts.map((p, i) => (
        <text key={p.month} x={x(i)} y={h + 14} textAnchor="middle" className="rp-kept-label">
          {p.month}
        </text>
      ))}
    </svg>
  )
}

/** "Where the month went": the biggest budget lines by what was spent, the rest added together. */
function wentRows(budget) {
  const spent = (budget?.lines ?? []).filter((l) => l.actual > 0).sort((x, y) => y.actual - x.actual)
  const top = spent.slice(0, 5).map((l) => ({ label: l.label, amount: l.actual, text: l.actualText }))
  const rest = spent.slice(5)
  if (rest.length) top.push({ label: 'Everything else', amount: Math.round(rest.reduce((n, l) => n + l.actual * 100, 0)) / 100, text: null, rest: true })
  return top
}

/**
 * Meridian (Step 196): the computer Reports page. Month is a written summary (what you kept, the figures in
 * a sentence, what is worth knowing) with two small charts; "See all the numbers" opens the full tables.
 * Year compares the twelve months.
 */
function DeskReport({ span, setSpan, app, month, step, thisMonth, report, annual, board, sheets, updated, onOpenBudget, setMonth, budget, now, onOpenBudgetMonth }) {
  const [numbers, setNumbers] = useState(false)
  const year = span === 'year'
  const fig = (key) => board?.figures.find((f) => f.key === key)
  const net = fig('net')
  const yf = year && annual ? yearFigures(annual) : null
  const yearLabel = app ? month.slice(0, 4) : annual?.year
  const monthLabel = app ? longMonth(month) : report?.month
  const others = board ? board.others.filter((s) => !/^expense summary/i.test(s.title)) : []
  const went = board ? wentRows(board.budget) : []
  const biggest = Math.max(1, ...went.map((w) => w.amount))
  // When "worth knowing" already says what was kept and how that compares, the opening sentence leaves it out.
  const saysKept = board?.bullets.some((b) => /^You kept \$/.test(b)) ?? false
  const daysLeft = app && now && month === thisMonth ? new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate() - now.getDate() + 1 : null // today counted
  const refresh = () => (sheets.status === 'sign-in' ? sheets.signIn() : sheets.refresh({ force: true }))
  return (
    <div className={`view report-view is-wide mc-page ${year ? '' : 'is-narrow'}`}>
      <header className="mc-head">
        <div className="mc-head-text">
          <p className="mc-crumb">Money</p>
          <h1>Reports</h1>
          <p className="mc-head-sub" data-testid="report-updated">
            {updated}
          </p>
        </div>
        <div className="mc-head-actions">
          <div className="mc-seg" role="group" aria-label="Show">
            <button type="button" aria-pressed={!year} onClick={() => setSpan('month')}>
              Month
            </button>
            <button type="button" aria-pressed={year} onClick={() => setSpan('year')}>
              Year
            </button>
          </div>
          {app && (
            <div className={`mc-stepper ${year ? 'is-year' : ''}`} role="group" aria-label={year ? 'Pick a year' : 'Pick a month'}>
              <button type="button" aria-label={year ? 'Earlier year' : 'Earlier month'} onClick={() => step(year ? -12 : -1)}>
                ‹
              </button>
              <span>{year ? month.slice(0, 4) : longMonth(month)}</span>
              <button type="button" aria-label={year ? 'Later year' : 'Later month'} disabled={year ? month.slice(0, 4) >= thisMonth.slice(0, 4) : month >= thisMonth} onClick={() => step(year ? 12 : 1)}>
                ›
              </button>
            </div>
          )}
          {sheets.connected && (
            <button type="button" className="mc-btn" onClick={refresh} disabled={sheets.status === 'refreshing'}>
              Refresh now
            </button>
          )}
        </div>
      </header>

      {sheets.status === 'sign-in' && (
        <div className="mc-note is-warn">
          <span>Sign in with Google again to update this report.</span>
          <button type="button" className="mc-btn is-small" onClick={sheets.signIn}>
            Sign in
          </button>
        </div>
      )}
      {sheets.connected && (sheets.error || sheets.financeError) && (
        <div className="mc-note is-neg" role="alert">
          {sheets.financeError || sheets.error}
        </div>
      )}
      {!sheets.connected && !sheets.appMode && report && (
        <div className="mc-note" data-testid="report-disconnected">
          <span>
            Your spreadsheet isn&apos;t connected, so this report isn&apos;t updating. <SheetReconnect sheets={sheets} onOpenBudget={onOpenBudget} />
          </span>
        </div>
      )}

      {year ? (
        <DeskYear annual={annual} connected={sheets.connected} onOpenBudget={onOpenBudget} appYear={app ? month.slice(0, 4) : null} budget={budget} now={now} onOpenBudgetMonth={onOpenBudgetMonth} yearLabel={yearLabel} kept={yf?.kept ?? null} />
      ) : !report && app ? (
        <section className="mc-card mc-empty" data-testid="report-empty">
          <h2>Nothing in {longMonth(month)} yet</h2>
          <p>The report is worked out from your transactions. Add some on the Transactions page, or pick another month with the arrows.</p>
          {app.copyMonth && app.copyMonth !== month && (
            <button type="button" className="mc-btn is-primary" onClick={() => setMonth(app.copyMonth)}>
              Go to {longMonth(app.copyMonth)}
            </button>
          )}
        </section>
      ) : !report ? (
        <section className="mc-card mc-empty" data-testid="report-empty">
          <h2>{sheets.connected ? 'Nothing read yet' : 'Connect your spreadsheet'}</h2>
          <p>
            {sheets.connected
              ? 'Your monthly report shows here once your spreadsheet\'s "Monthly Reports" tab has been read. Press Refresh now to try again.'
              : 'The report comes straight from your spreadsheet\'s "Monthly Reports" tab. Connect the spreadsheet on the Budget page first.'}
          </p>
          {!sheets.connected && (
            <button type="button" className="mc-btn is-primary" onClick={onOpenBudget}>
              Go to Budget
            </button>
          )}
        </section>
      ) : (
        <>
          <section aria-label="The month in words">
            <p className="mc-rp-eyebrow">
              {monthLabel}
              {daysLeft != null && ` · ${daysLeft === 1 ? 'last day' : `${daysLeft} days to go`}`}
            </p>
            <h2 className="mc-rp-headline" data-testid="report-headline">
              {net?.value != null ? (
                <>
                  {monthWord(monthLabel)}: {net.value < 0 ? 'you were ' : 'you kept '}
                  <span className={net.value < 0 ? 'mc-neg' : 'mc-pos'}>{whole(Math.abs(net.value))}</span>
                  {net.value < 0 ? ' short' : ''}
                </>
              ) : (
                `Monthly report${monthLabel ? `: ${monthLabel}` : ''}`
              )}
            </h2>
          </section>
          <div className="mc-rp-body">
            {fig('income') && fig('spending') && (
              <p>
                <b>{fig('income').text}</b> came in and <b>{fig('spending').text}</b> went out
                {fig('rate') && !saysKept ? (
                  <>
                    , a savings rate of <b>{fig('rate').text}</b>
                  </>
                ) : null}
                .
                {net?.diff != null && net.diff !== 0 && !saysKept && (
                  <>
                    {' '}
                    That is <b>{whole(Math.abs(net.diff))}</b> {net.diff > 0 ? 'more' : 'less'} kept than last month.
                  </>
                )}
              </p>
            )}
            {board.bullets.length > 0 && (
              <ul data-testid="report-insights" aria-label="Worth knowing" className="mc-rp-body">
                {board.bullets.map((b, i) => (
                  <li key={i}>{b}</li>
                ))}
              </ul>
            )}
          </div>
          <div className="mc-rp-actions">
            <button type="button" className="mc-btn" onClick={() => setNumbers(!numbers)} aria-expanded={numbers}>
              {numbers ? 'Hide the numbers' : 'See all the numbers'}
            </button>
          </div>
          {(annual || went.length > 0) && (
            <div className="mc-rp-two">
              {annual && (
                <section aria-label="Kept this year">
                  <div className="mc-rp-mini-head">
                    <h2 className="mc-h2">Kept each month</h2>
                  </div>
                  <KeptLine months={yearMonths(annual)} />
                </section>
              )}
              {went.length > 0 && (
                <section aria-label="Where the money went">
                  <div className="mc-rp-mini-head">
                    <h2 className="mc-h2">Where {monthWord(monthLabel) || 'the month'} went</h2>
                    {board.budget.total?.actualText && <span className="mc-sub mc-num">{board.budget.total.actualText}</span>}
                  </div>
                  <ul className="mc-went">
                    {went.map((w) => (
                      <li key={w.label}>
                        <span>{w.label}</span>
                        <span className={`mc-bar ${w.rest ? 'is-mut' : 'is-ink'}`} aria-hidden="true">
                          <i style={{ width: `${Math.min(100, (w.amount / biggest) * 100)}%` }} />
                        </span>
                        <span className="mc-num">{w.text || whole(w.amount)}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </div>
          )}
          {app && <CheckCard check={app.check} month={month} copyMonth={app.copyMonth} onGo={setMonth} />}
          {numbers && (
            <div className="mc-numbers rp-cards" data-testid="report-numbers">
              <MonthStrip figures={board.figures} />
              {board.budget && <DeskBudgetCard title={board.budgetTitle} budget={board.budget} />}
              {board.income && (
                <section className="mc-card report-section" aria-label="Where the money came from" data-testid="report-section">
                  <h2 className="mc-h2">Where the money came from</h2>
                  <div className="mc-scroll-x">
                    <ReportTable section={keep(board.income, ['this month', 'prior month', 'change'])} />
                  </div>
                </section>
              )}
              {others.map((s) => (
                <section key={s.title} className="mc-card report-section" aria-label={s.title} data-testid="report-section">
                  <h2 className="mc-h2">{s.title.replace(/ report$/i, '')}</h2>
                  <div className="mc-scroll-x">
                    <ReportTable section={s} />
                  </div>
                </section>
              ))}
            </div>
          )}
          <p className="mc-hint">
            {app
              ? 'Worked out from your transactions. Use the arrows at the top to see another month.'
              : `${report.prepared ? `${report.prepared}. ` : ''}To see a different month, change the month on your spreadsheet's Main Dashboard, then press Refresh now.`}
          </p>
        </>
      )}
    </div>
  )
}

/** The month's four figures as a strip, each with last month and whether the change is good news. */
function MonthStrip({ figures }) {
  if (!figures.length) return null
  const change = (f) => {
    if (f.diff == null) return null
    if (f.diff === 0) return 'Same as last month'
    const size = f.points ? `${Math.abs(f.diff).toFixed(1)} pts` : whole(Math.abs(f.diff))
    return `${f.better ? '▲ better' : '▼ worse'} by ${size}`
  }
  return (
    <section className="mc-stats" aria-label="This month at a glance">
      {figures.map((f) => (
        <div key={f.key} className="mc-stat" data-testid={SCORE_IDS[f.key]}>
          <span className="mc-label">{f.label}</span>
          <b className={`mc-mid ${f.value != null && f.value < 0 ? 'mc-neg' : ''}`}>{f.text}</b>
          {f.prior != null && <span className="mc-sub">Last month {f.points ? `${f.prior.toFixed(1)}%` : cents(f.prior)}</span>}
          {change(f) && <span className={`mc-sub mc-stat-change ${f.better === false ? 'is-worse' : f.better ? 'is-better' : ''}`}>{change(f)}</span>}
        </div>
      ))}
    </section>
  )
}

/** Every budget line with a coloured dot: red over, amber near its limit, blue on budget, green under. */
function DeskBudgetCard({ title, budget }) {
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
    <section className="mc-card report-section" aria-label="Budget, category by category" data-testid="report-section">
      <div className="mc-card-head">
        <h2>Budget, category by category</h2>
        <span className="mc-sub" data-testid="budget-tally">
          {tally.join(' · ') || 'No budget lines'}
          {title ? ` · from ${title.replace(/\s*\(.*\)$/, '')}` : ''}
        </span>
      </div>
      <ul>
        {lines.map((l) => (
          <li key={l.label} className={`mc-budget-row is-${l.state}`} data-testid="budget-line">
            <i aria-hidden="true" />
            <span>{l.label}</span>
            <span>{amounts(l)}</span>
            <b>{result(l)}</b>
          </li>
        ))}
      </ul>
      {total && (
        <p className="mc-budget-total" data-testid="budget-total">
          <span>{total.label}</span>
          <b className="mc-num">{amounts(total)}</b>
        </p>
      )}
    </section>
  )
}

/** The computer Year: four figures, one bar a month, the year in short beside last year, then every table behind a button. */
function DeskYear({ annual, connected, onOpenBudget, appYear, budget, now, onOpenBudgetMonth, yearLabel, kept }) {
  const [numbers, setNumbers] = useState(false)
  if (!annual)
    return (
      <section className="mc-card mc-empty" data-testid="year-empty">
        <h2>{appYear ? `Nothing in ${appYear} yet` : connected ? 'Nothing read yet' : 'Connect your spreadsheet'}</h2>
        <p>
          {appYear
            ? 'The year is worked out from your transactions. Pick another year with the arrows.'
            : connected
              ? 'Your year summary shows here once your spreadsheet\'s "Annual Financial Summary" tab has been read. Press Refresh now to try again.'
              : 'The year summary comes straight from your spreadsheet\'s "Annual Financial Summary" tab. Connect the spreadsheet on the Budget page first.'}
        </p>
        {!appYear && !connected && (
          <button type="button" className="mc-btn is-primary" onClick={onOpenBudget}>
            Go to Budget
          </button>
        )}
      </section>
    )
  // Budget's Year view (Step 168) reads the spreadsheet's trackers, so it shows only for that year.
  const fromBudget = budget && !appYear
  const f = yearFigures(annual)
  const y = phoneYear(annual)
  const months = yearMonths(annual)
  const cards = [
    f.income != null && { id: 'stat-year-income', label: 'Came in', value: whole(f.income), sub: f.incomePrior != null ? `${annual.toDate ? 'By this day last year' : 'Last year'} ${whole(f.incomePrior)}` : null },
    f.spending != null && {
      id: 'stat-year-spending',
      label: 'Went out',
      value: whole(f.spending),
      sub: f.monthsCounted ? `${f.monthsCounted} ${f.monthsCounted === 1 ? 'month' : 'months'} · ${whole(f.perMonth)} a month` : null,
    },
    f.kept != null && { id: 'stat-year-net', label: f.kept < 0 ? 'Short' : 'Kept', value: whole(f.kept), sub: f.rate != null ? `${f.rate.toFixed(1)}% savings rate` : null, tone: f.kept < 0 ? 'mc-neg' : 'mc-pos' },
    f.best && { id: 'stat-year-best', label: 'Best month', value: f.best.month, sub: `${whole(f.best.kept)} ${f.best.kept < 0 ? 'short' : 'kept'}` },
  ].filter(Boolean)
  const tables = [
    annual.compare?.rows.length > 0 && { title: annual.toDate ? 'This year vs last year, to this date' : 'This year vs last year', section: annual.compare },
    annual.categories?.rows.length > 0 && { title: 'Where it went', section: annual.categories },
  ].filter(Boolean)
  const topMost = Math.max(1, ...y.top.map((t) => t.amount))
  return (
    <div className="mc-col" data-testid="year-summary">
      <h2 className="mc-ask" data-testid="report-headline">
        {kept != null ? `${yearLabel}: ${keptWords(kept)}` : `Year summary${yearLabel ? `: ${yearLabel}` : ''}`}
      </h2>
      {cards.length > 0 && (
        <section className="mc-stats" aria-label="This year at a glance">
          {cards.map((c) => (
            <div key={c.id} className="mc-stat" data-testid={c.id}>
              <span className="mc-label">{c.label}</span>
              <b className={`mc-mid ${c.tone ?? ''}`}>{c.value}</b>
              {c.sub && <span className="mc-sub">{c.sub}</span>}
            </div>
          ))}
        </section>
      )}
      <YearBars months={months} />
      <div className="mc-g3">
        {(y.inShort || y.top.length > 0) && (
          <section className="mc-card" aria-label="The year in short">
            {y.inShort && (
              <div data-testid="year-in-short">
                <h2 className="mc-h2">In short</h2>
                <p style={{ marginTop: 8 }}>{y.inShort}</p>
              </div>
            )}
            {y.top.length > 0 && (
              <div data-testid="year-top-costs">
                <p className="mc-label">Biggest costs</p>
                <ul className="mc-cost">
                  {y.top.map((t) => (
                    <li key={t.name} data-testid="year-top-cost">
                      <span>{t.name}</span>
                      <span className="mc-bar is-ink" aria-hidden="true">
                        <i style={{ width: `${(t.amount / topMost) * 100}%` }} />
                      </span>
                      <span className="mc-num">
                        {whole(t.amount)}
                        {t.change != null && t.change !== 0 && (
                          <small>
                            {t.change > 0 ? '▲' : '▼'} {Math.abs(t.change)}%
                          </small>
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        )}
        {annual.compare?.rows.length > 0 && (
          <section className="mc-card" aria-label="This year against last year">
            <h2 className="mc-h2">{annual.toDate ? 'This year vs last, to this date' : 'This year vs last'}</h2>
            <div className="mc-scroll-x">
              <ReportTable section={keep(annual.compare, ['this year', 'prior year', 'change'])} />
            </div>
          </section>
        )}
        {annual.snapshot.length > 0 && (
          <section className="mc-card is-dark mc-snapshot" aria-label="Where you stand" data-testid="year-snapshot">
            <p className="mc-label">Where you stand</p>
            <dl className="mc-facts">
              {annual.snapshot.map((x) => (
                <div key={x.label}>
                  <dt>{x.label}</dt>
                  <dd>{x.value}</dd>
                </div>
              ))}
            </dl>
          </section>
        )}
      </div>
      {(tables.length > 0 || fromBudget) && (
        <div className="mc-rp-actions">
          <button type="button" className="mc-btn" onClick={() => setNumbers(!numbers)} aria-expanded={numbers}>
            {numbers ? 'Hide the numbers' : 'See all the numbers'}
          </button>
        </div>
      )}
      {numbers && (
        <div className="mc-numbers rp-desk" data-testid="report-numbers">
          {fromBudget && <YearMonthsCard budget={budget} now={now} onOpenMonth={onOpenBudgetMonth} />}
          {fromBudget && <YearSourcesCard budget={budget} now={now} />}
          {tables.map((t) => (
            <section key={t.title} className="mc-card report-section" aria-label={t.title} data-testid="year-section">
              <h2 className="mc-h2">{t.title}</h2>
              <div className="mc-scroll-x">
                <ReportTable section={t.section} />
              </div>
            </section>
          ))}
        </div>
      )}
      <p className="mc-hint" data-testid="year-from">
        {appYear
          ? `Worked out from your transactions.${annual.copied?.length ? ' Paler months were copied from your spreadsheet.' : ''}`
          : "So far this year, from your spreadsheet's Annual Financial Summary."}
      </p>
    </div>
  )
}
