// The Debt & Savings page (two tabs) and its Dashboard card. All numbers come from
// the spreadsheet's Debt Payoff Planner and Savings Tracker tabs, read-only.

import { useState } from 'react'
import { formatLongDate, timeAgo } from '../lib/dates'
import { formatMoney } from '../lib/money'
import { Stat } from './Budget'

const money = (n, opts) => (n == null ? '—' : formatMoney(n, opts))
const TABS = [
  { id: 'debt', label: 'Debt' },
  { id: 'savings', label: 'Savings' },
]

export function FinanceView({ budget, sheets, now, onOpenBudget }) {
  const [tab, setTab] = useState('debt')
  const hasData = Boolean(budget.debt || budget.savings)

  const updated = sheets.connected
    ? `Live from "${sheets.sheet.title || 'your spreadsheet'}" · ${
        sheets.status === 'refreshing' ? 'Updating…' : sheets.checkedAt ? `Updated ${timeAgo(sheets.checkedAt, now)}` : 'Not updated yet'
      }`
    : 'From your spreadsheet'

  return (
    <div className="view finance-view">
      <header className="view-header">
        <div>
          <p className="eyebrow">{formatLongDate(now)}</p>
          <h1>Debt &amp; Savings</h1>
          <p className="subtitle" data-testid="finance-updated">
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
        <div className="notice tone-warning" data-testid="finance-sign-in">
          Sign in with Google again to update these numbers.{' '}
          <button type="button" className="text-button" onClick={sheets.signIn}>
            Sign in
          </button>
        </div>
      )}
      {sheets.connected && (sheets.error || sheets.financeError) && (
        <div className="notice tone-danger" role="alert" data-testid="finance-error">
          {sheets.financeError || sheets.error}
        </div>
      )}
      {!sheets.connected && hasData && (
        <div className="notice" data-testid="finance-disconnected">
          Your spreadsheet isn't connected, so these numbers aren't updating.{' '}
          <button type="button" className="text-button" onClick={onOpenBudget}>
            Connect it on the Budget page
          </button>
        </div>
      )}

      {!hasData ? (
        <section className="card finance-empty" data-testid="finance-empty">
          <h3 className="card-title">{sheets.connected ? 'Nothing read yet' : 'Connect your spreadsheet'}</h3>
          <p className="card-text">
            {sheets.connected
              ? 'Your debt and savings show here once the "Debt Payoff Planner" and "Savings Tracker" tabs have been read. Press Refresh now to try again.'
              : 'Your debt payoff plan and savings come straight from your spreadsheet\'s "Debt Payoff Planner" and "Savings Tracker" tabs. Connect the spreadsheet on the Budget page first.'}
          </p>
          {!sheets.connected && (
            <button type="button" className="button button-primary" onClick={onOpenBudget}>
              Go to Budget
            </button>
          )}
        </section>
      ) : (
        <>
          <div className="view-switch finance-tabs" role="group" aria-label="Show">
            {TABS.map((t) => (
              <button key={t.id} type="button" aria-pressed={tab === t.id} onClick={() => setTab(t.id)}>
                {t.label}
              </button>
            ))}
          </div>
          {tab === 'debt' ? <DebtTab debt={budget.debt} /> : <SavingsTab savings={budget.savings} />}
        </>
      )}
    </div>
  )
}

function Missing({ what }) {
  return (
    <p className="card-text muted" data-testid="finance-missing">
      No {what} numbers yet. They show here once the tab has been read from your spreadsheet.
    </p>
  )
}

// ---------- Debt ----------

function DebtTab({ debt }) {
  if (!debt) return <Missing what="debt" />
  const s = debt.summary
  const settings = [
    s.strategy && `Strategy: ${s.strategy}`,
    s.extraPayment != null && `Extra payment: ${formatMoney(s.extraPayment)} a month`,
    s.projectionStarts && `Projection starts ${s.projectionStarts}`,
  ].filter(Boolean)

  return (
    <div data-testid="debt-tab">
      <section className="bill-stats finance-stats" aria-label="Debt at a glance">
        <Stat label="Total debt" value={money(s.totalDebt)} testId="stat-total-debt" />
        <Stat
          label={s.monthsLeft ? `Debt-free · ${s.monthsLeft} months` : 'Debt-free'}
          value={s.debtFreeDate ?? '—'}
          tone="accent"
          testId="stat-debt-free"
        />
        <Stat label="Paying each month" value={money(s.monthlyPayment)} testId="stat-monthly" />
        <Stat label="Interest still to pay" value={money(s.projectedInterest)} testId="stat-interest" />
      </section>
      {settings.length > 0 && <p className="finance-settings">{settings.join(' · ')}</p>}

      <section className="task-section" aria-labelledby="debts-title">
        <h2 className="section-title" id="debts-title">
          Your debts <span className="section-count">{debt.debts.length}</span>
        </h2>
        {debt.debts.length === 0 ? (
          <p className="card-text muted">No debts listed. Nice!</p>
        ) : (
          <ul className="finance-list">
            {debt.debts.map((d) => (
              <li key={d.name} className="finance-card" data-testid="debt-card">
                <div className="finance-card-top">
                  <div className="finance-card-name">
                    {d.priority != null && <span className="badge finance-priority">#{d.priority}</span>}
                    <span className="finance-name">{d.name}</span>
                    {(d.lender || d.type) && <span className="finance-sub">{[d.lender, d.type].filter(Boolean).join(' · ')}</span>}
                  </div>
                  <span className="finance-amount">{money(d.balance)}</span>
                </div>
                <dl className="finance-facts">
                  {d.apr != null && <Fact label="Interest rate" value={`${d.apr}%`} />}
                  <Fact
                    label="Monthly payment"
                    value={`${money(d.payment)}${d.extra ? ` (incl. ${formatMoney(d.extra)} extra)` : ''}`}
                  />
                  {d.payoffDate && <Fact label="Paid off" value={`${d.payoffDate}${d.months ? ` · ${d.months} months` : ''}`} />}
                  {d.interest != null && <Fact label="Interest still to pay" value={money(d.interest)} />}
                </dl>
                {d.notes && <p className="finance-notes">{d.notes}</p>}
              </li>
            ))}
          </ul>
        )}
      </section>

      {debt.milestones.length > 0 && (
        <section className="task-section" aria-labelledby="milestones-title">
          <h2 className="section-title" id="milestones-title">
            Payoff milestones
          </h2>
          <ol className="milestones" data-testid="milestones">
            {debt.milestones.map((m, i) => {
              const done = !m.movesTo || /debt-free/i.test(m.movesTo)
              return (
                <li key={`${m.loan}-${i}`} className={`milestone ${done ? 'is-final' : ''}`} data-testid="milestone">
                  <span className="milestone-when">{m.when ?? '—'}</span>
                  <div className="milestone-body">
                    <span className="milestone-title">{m.loan} paid off</span>
                    <span className="milestone-detail">
                      {done
                        ? 'Debt-free!'
                        : `${money(m.amount)} a month moves to ${m.movesTo}${m.newPayment != null ? ` (${formatMoney(m.newPayment)} a month in total)` : ''}`}
                    </span>
                  </div>
                </li>
              )
            })}
          </ol>
        </section>
      )}
    </div>
  )
}

function Fact({ label, value }) {
  return (
    <div className="finance-fact">
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  )
}

// ---------- Savings ----------

function SavingsTab({ savings }) {
  if (!savings) return <Missing what="savings" />
  return (
    <div data-testid="savings-tab">
      <section className="bill-stats finance-stats" aria-label="Savings at a glance">
        <Stat label="Total savings" value={formatMoney(savings.total)} tone="success" testId="stat-total-savings" />
        <Stat label="Interest earned this year" value={formatMoney(savings.interest)} testId="stat-savings-interest" />
      </section>

      <section className="task-section" aria-labelledby="accounts-title">
        <h2 className="section-title" id="accounts-title">
          Accounts <span className="section-count">{savings.accounts.length}</span>
        </h2>
        <ul className="finance-list">
          {savings.accounts.map((a) => {
            const pct = a.goalPercent ?? (a.goalTarget ? Math.round(((a.balance ?? 0) / a.goalTarget) * 100) : null)
            return (
              <li key={a.name} className="finance-card" data-testid="savings-card">
                <div className="finance-card-top">
                  <div className="finance-card-name">
                    <span className="finance-name">{a.name}</span>
                  </div>
                  <span className="finance-amount">{money(a.balance)}</span>
                </div>
                {a.goal && (
                  <div className="finance-goal" data-testid="savings-goal">
                    <div className="finance-goal-text">
                      <span>Goal: {a.goal}</span>
                      <span>
                        {pct != null ? `${pct}%` : ''}
                        {a.goalTarget != null ? ` of ${formatMoney(a.goalTarget, { whole: true })}` : ''}
                      </span>
                    </div>
                    {pct != null && (
                      <div className="progress-track" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={`${a.goal} progress`}>
                        <div className="progress-fill" style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} />
                      </div>
                    )}
                  </div>
                )}
                {(a.contributions != null || a.interest != null || a.perMonth != null) && (
                  <dl className="finance-facts">
                    {a.contributions != null && <Fact label="Added this year" value={formatMoney(a.contributions)} />}
                    {a.perMonth != null && <Fact label="Average a month" value={formatMoney(a.perMonth)} />}
                    {a.interest != null && <Fact label="Interest this year" value={formatMoney(a.interest)} />}
                  </dl>
                )}
              </li>
            )
          })}
        </ul>
      </section>
    </div>
  )
}

// ---------- Dashboard card ----------

export function FinanceSummary({ budget }) {
  const { debt, savings } = budget
  if (!debt && !savings)
    return (
      <p className="dash-sub" data-testid="finance-summary">
        Connect your spreadsheet on the Budget page to see your debt and savings here.
      </p>
    )
  return (
    <ul className="dash-list" data-testid="finance-summary">
      {debt && (
        <li className="dash-row">
          <span className="dash-title">Total debt</span>
          <span className="dash-amount">{money(debt.summary.totalDebt, { whole: true })}</span>
        </li>
      )}
      {debt?.summary.debtFreeDate && (
        <li className="dash-row">
          <span className="dash-title">Debt-free</span>
          <span className="dash-amount finance-highlight">{debt.summary.debtFreeDate}</span>
        </li>
      )}
      {savings && (
        <li className="dash-row">
          <span className="dash-title">Savings</span>
          <span className="dash-amount">{formatMoney(savings.total, { whole: true })}</span>
        </li>
      )}
    </ul>
  )
}
