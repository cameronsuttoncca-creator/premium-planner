// The Other Financials page (Accounts, Net worth, Debt, Savings, Goals and Investments tabs) and its Dashboard card.
// All numbers come from the spreadsheet's Account Balances, Financial Overview, Net Worth Tracker, Debt Payoff Planner,
// Savings Tracker, Financial Goals and Investment Tracker tabs, read-only.

import { useState } from 'react'
import { formatLongDate, timeAgo } from '../lib/dates'
import { formatMoney } from '../lib/money'
import { withRewards } from '../lib/moneyTabs'
import { Stat } from './Budget'
import { NetWorthChart } from './NetWorthChart'
import { useNarrowScreen } from '../hooks/useNarrowScreen'

const money = (n, opts) => (n == null ? '—' : formatMoney(n, opts))
const TABS = [
  { id: 'accounts', label: 'Accounts' },
  { id: 'netWorth', label: 'Net worth' },
  { id: 'debt', label: 'Debt' },
  { id: 'savings', label: 'Savings' },
  { id: 'goals', label: 'Goals' },
  { id: 'investments', label: 'Investments' },
]

export function FinanceView({ budget, sheets, now, startTab, onOpenBudget }) {
  const [tab, setTab] = useState(TABS.some((t) => t.id === startTab) ? startTab : 'accounts')
  const narrow = useNarrowScreen()
  const hasData = Boolean(budget.accounts || budget.debt || budget.savings || budget.goals || budget.netWorth || budget.investments)

  const updated = sheets.connected
    ? `Live from "${sheets.sheet.title || 'your spreadsheet'}" · ${
        sheets.status === 'refreshing' ? 'Updating…' : sheets.checkedAt ? `Updated ${timeAgo(sheets.checkedAt, now)}` : 'Not updated yet'
      }`
    : 'From your spreadsheet'

  return (
    <div className={`view finance-view ${narrow ? '' : 'is-wide'}`}>
      <header className="view-header">
        <div>
          <p className="eyebrow">{formatLongDate(now)}</p>
          <h1>Other Financials</h1>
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
              ? 'Your accounts, net worth, debt, savings, goals and investments show here once your spreadsheet\'s tabs have been read. Press Refresh now to try again.'
              : 'Your accounts, net worth, debt payoff plan, savings, goals and investments come straight from your spreadsheet\'s "Account Balances", "Net Worth Tracker", "Debt Payoff Planner", "Savings Tracker", "Financial Goals" and "Investment Tracker" tabs. Connect the spreadsheet on the Budget page first.'}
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
          {tab === 'accounts' && <AccountsTab accounts={withRewards(budget.accounts, budget.overview)} />}
          {tab === 'netWorth' && <NetWorthTab netWorth={budget.netWorth} />}
          {tab === 'debt' && <DebtTab debt={budget.debt} />}
          {tab === 'savings' && <SavingsTab savings={budget.savings} />}
          {tab === 'goals' && <GoalsTab goals={budget.goals} />}
          {tab === 'investments' && <InvestmentsTab investments={budget.investments} />}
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

// ---------- Accounts ----------

const ACCOUNT_GROUPS = [
  { id: 'cash', title: 'Cash & savings' },
  { id: 'cards', title: 'Credit cards' },
  { id: 'investments', title: 'Investments & retirement' },
  { id: 'loans', title: 'Loans' },
]

const daysAgo = (d) => (d == null ? null : d <= 0 ? 'Updated today' : d === 1 ? 'Updated yesterday' : `Updated ${d} days ago`)
const usageLevel = (pct) => (pct >= 30 ? 'over' : pct >= 10 ? 'near' : 'ok')

function AccountsTab({ accounts }) {
  if (!accounts) return <Missing what="account" />
  return (
    <div data-testid="accounts-tab">
      {accounts.totals.length > 0 && (
        <section className="bill-stats finance-stats" aria-label="Accounts at a glance">
          {accounts.totals.map((t) => (
            <Stat key={t.label} label={t.label} value={t.value} testId="account-total" />
          ))}
        </section>
      )}
      {ACCOUNT_GROUPS.map((g) => {
        let list = accounts.list.filter((a) => a.group === g.id)
        if (!list.length) return null
        // The card of the month goes first, so it's the one you see.
        if (g.id === 'cards') list = [...list].sort((a, b) => (b.name === accounts.cardOfMonth) - (a.name === accounts.cardOfMonth))
        return (
          <section key={g.id} className="task-section" aria-labelledby={`accounts-${g.id}`} data-testid={`account-group-${g.id}`}>
            <h2 className="section-title" id={`accounts-${g.id}`}>
              {g.title} <span className="section-count">{list.length}</span>
            </h2>
            <ul className="finance-list">
              {list.map((a) => (
                <AccountCard key={a.name} account={a} isCardOfMonth={a.name === accounts.cardOfMonth} />
              ))}
            </ul>
          </section>
        )
      })}
    </div>
  )
}

function AccountCard({ account: a, isCardOfMonth }) {
  const owed = a.group === 'cards' || a.group === 'loans'
  return (
    <li className={`finance-card ${isCardOfMonth ? 'is-card-of-month' : ''}`} data-testid="account-card">
      <div className="finance-card-top">
        <div className="finance-card-name">
          <span className="finance-name">{a.name}</span>
          {isCardOfMonth && (
            <span className="card-of-month" data-testid="card-of-month">
              Card of the month
            </span>
          )}
          {(a.institution || a.type) && <span className="finance-sub">{[a.institution, a.type].filter(Boolean).join(' · ')}</span>}
        </div>
        <span className="finance-amount">{a.balance == null ? (owed ? formatMoney(0) : '—') : formatMoney(a.balance)}</span>
      </div>
      {a.limit != null && (
        <div className="finance-goal">
          <div className="finance-goal-text">
            <span>{a.used == null ? 'Nothing used' : `${a.used}% used`}</span>
            <span>Limit {formatMoney(a.limit, { whole: true })}</span>
          </div>
          <span className={`budget-meter is-${usageLevel(a.used ?? 0)}`} aria-hidden="true">
            <span style={{ width: `${Math.min(100, a.used ?? 0)}%` }} />
          </span>
        </div>
      )}
      {a.rewards && (
        <dl className="finance-facts">
          <Fact label={a.rewards.type ? `Rewards · ${a.rewards.type}` : 'Rewards'} value={a.rewards.balance ?? '—'} />
          <Fact label="Worth about" value={money(a.rewards.value)} />
        </dl>
      )}
      {a.daysSince != null && (
        <p className={`finance-notes ${a.daysSince > 30 ? 'is-stale' : ''}`} title={a.updated ?? undefined}>
          {daysAgo(a.daysSince)}
        </p>
      )}
    </li>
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

// ---------- Net worth ----------

const share = (amount, of) => (amount != null && of ? `${Math.round((amount / of) * 1000) / 10}%` : '')

/** One side of the net worth statement: what you own, or what you owe. */
function Breakdown({ title, items, sum, testId }) {
  const shown = items.filter((i) => i.amount)
  return (
    <section className="finance-card" aria-label={title} data-testid={testId}>
      <h3 className="finance-name">{title}</h3>
      {shown.length === 0 ? (
        <p className="card-text muted">Nothing listed.</p>
      ) : (
        <ul className="networth-list">
          {shown.map((i) => (
            <li key={i.name} className="networth-row">
              <span>{i.name}</span>
              <span className="networth-share">{share(i.amount, sum)}</span>
              <span className="networth-amount">{formatMoney(i.amount)}</span>
            </li>
          ))}
          <li className="networth-row is-total">
            <span>Total</span>
            <span />
            <span className="networth-amount">{formatMoney(sum ?? 0)}</span>
          </li>
        </ul>
      )}
    </section>
  )
}

function NetWorthTab({ netWorth }) {
  if (!netWorth) return <Missing what="net worth" />
  return (
    <div data-testid="networth-tab">
      <section className="bill-stats finance-stats" aria-label="Net worth at a glance">
        <Stat label="Net worth" value={money(netWorth.netWorth)} tone={netWorth.netWorth < 0 ? 'danger' : 'success'} testId="stat-net-worth" />
        <Stat label="What you own" value={money(netWorth.assets)} testId="stat-assets" />
        <Stat label="What you owe" value={money(netWorth.liabilities)} testId="stat-liabilities" />
        {netWorth.ratio != null && <Stat label="Debt-to-asset ratio" value={`${netWorth.ratio}%`} testId="stat-ratio" />}
      </section>

      <section className="task-section" aria-labelledby="nw-chart-title">
        <h2 className="section-title" id="nw-chart-title">
          Net worth by month-end
        </h2>
        <NetWorthChart history={netWorth.history} />
      </section>

      <section className="task-section" aria-label="Breakdown">
        <h2 className="section-title">Breakdown</h2>
        <div className="finance-list">
          <Breakdown title="What you own (assets)" items={netWorth.assetItems} sum={netWorth.assets} testId="assets-list" />
          <Breakdown title="What you owe (liabilities)" items={netWorth.liabilityItems} sum={netWorth.liabilities} testId="liabilities-list" />
        </div>
      </section>
    </div>
  )
}

// ---------- Goals ----------

const STATUS_TONE = [
  [/behind|off track|overdue/i, 'danger'],
  [/not funded|no contributions|paused/i, 'warning'],
  [/on track|ahead|complete|done|reached/i, 'success'],
]
const statusTone = (status) => STATUS_TONE.find(([re]) => re.test(status ?? ''))?.[1] ?? 'neutral'

function GoalsTab({ goals }) {
  if (!goals) return <Missing what="goals" />
  return (
    <div data-testid="goals-tab">
      <section className="bill-stats finance-stats" aria-label="Goals at a glance">
        <Stat label={`Saved toward goals · of ${formatMoney(goals.target, { whole: true })}`} value={formatMoney(goals.saved)} tone="success" testId="stat-goals-saved" />
        <Stat label="Overall progress" value={goals.percent != null ? `${goals.percent}%` : '—'} testId="stat-goals-progress" />
        <Stat label="Behind schedule" value={String(goals.behind)} tone={goals.behind > 0 ? 'danger' : undefined} testId="stat-goals-behind" />
      </section>

      <section className="task-section" aria-labelledby="goals-title">
        <h2 className="section-title" id="goals-title">
          Your goals <span className="section-count">{goals.items.length}</span>
        </h2>
        <ul className="finance-list">
          {goals.items.map((g) => {
            const pct = g.percent ?? (g.target ? Math.round(((g.current ?? 0) / g.target) * 100) : null)
            return (
              <li key={g.name} className="finance-card" data-testid="goal-card">
                <div className="finance-card-top">
                  <div className="finance-card-name">
                    <span className="finance-name">{g.name}</span>
                    {g.status && <span className={`goal-status tone-${statusTone(g.status)}`}>{g.status}</span>}
                    {g.account && g.account !== g.name && <span className="finance-sub">Saved in {g.account}</span>}
                  </div>
                  <span className="finance-amount">{formatMoney(g.current ?? 0)}</span>
                </div>
                <div className="finance-goal">
                  <div className="finance-goal-text">
                    <span>{pct != null ? `${pct}% done` : ''}</span>
                    <span>of {money(g.target, { whole: true })}</span>
                  </div>
                  {pct != null && (
                    <div className="progress-track" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={`${g.name} progress`}>
                      <div className="progress-fill" style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} />
                    </div>
                  )}
                </div>
                <dl className="finance-facts">
                  {g.remaining != null && <Fact label="Still to save" value={formatMoney(g.remaining)} />}
                  {g.needed != null && <Fact label="Needed a month" value={formatMoney(g.needed)} />}
                  {g.targetDate && <Fact label="Target date" value={g.targetDate} />}
                  {g.estimate && <Fact label="On pace to finish" value={g.estimate} />}
                </dl>
                {g.notes && <p className="finance-notes">{g.notes}</p>}
              </li>
            )
          })}
        </ul>
      </section>
    </div>
  )
}

// ---------- Investments ----------

const formatShares = (n) => n.toLocaleString(undefined, { maximumFractionDigits: 4 })

function InvestmentsTab({ investments }) {
  if (!investments) return <Missing what="investment" />
  const added = investments.accounts.filter((a) => a.contributions != null)
  return (
    <div data-testid="investments-tab">
      <section className="bill-stats finance-stats" aria-label="Investments at a glance">
        <Stat label="Investments & retirement" value={formatMoney(investments.total)} tone="success" testId="stat-investments" />
        <Stat label="Accounts" value={String(investments.accounts.length)} testId="stat-investment-accounts" />
        {added.length > 0 && (
          <Stat label="Added this year" value={formatMoney(added.reduce((c, a) => c + Math.round(a.contributions * 100), 0) / 100)} testId="stat-investments-added" />
        )}
      </section>
      <p className="field-hint">Balances are the ones you type into the spreadsheet from your broker; they don&apos;t follow the market by themselves.</p>

      <section className="task-section" aria-labelledby="invest-title">
        <h2 className="section-title" id="invest-title">
          Accounts <span className="section-count">{investments.accounts.length}</span>
        </h2>
        <ul className="finance-list">
          {investments.accounts.map((a) => {
            const holds = investments.holdings.filter((h) => h.account === a.name)
            return (
              <li key={a.name} className="finance-card" data-testid="investment-card">
                <div className="finance-card-top">
                  <div className="finance-card-name">
                    <span className="finance-name">{a.name}</span>
                    {(a.institution || a.type) && <span className="finance-sub">{[a.institution, a.type].filter(Boolean).join(' · ')}</span>}
                  </div>
                  <span className="finance-amount">{money(a.balance)}</span>
                </div>
                {holds.length > 0 && (
                  <ul className="holding-list" aria-label={`What ${a.name} holds`}>
                    {holds.map((h) => (
                      <li key={`${h.ticker}-${h.name}`} className="holding-row" data-testid="holding">
                        {h.ticker && <span className="holding-ticker">{h.ticker}</span>}
                        <span className="holding-name">{h.name}</span>
                        {h.shares != null && <span className="holding-shares">{formatShares(h.shares)} shares</span>}
                      </li>
                    ))}
                  </ul>
                )}
                {(a.updated || a.contributions != null) && (
                  <dl className="finance-facts">
                    {a.contributions != null && <Fact label="Added this year" value={formatMoney(a.contributions)} />}
                    {a.updated && <Fact label="Balance updated" value={a.updated} />}
                  </dl>
                )}
                {a.notes && <p className="finance-notes">{a.notes}</p>}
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
  const { debt, savings, netWorth, investments } = budget
  if (!debt && !savings && !netWorth && !investments)
    return (
      <p className="dash-sub" data-testid="finance-summary">
        Connect your spreadsheet on the Budget page to see your net worth, debt and savings here.
      </p>
    )
  return (
    <ul className="dash-list" data-testid="finance-summary">
      {netWorth && (
        <li className="dash-row">
          <span className="dash-title">Net worth</span>
          <span className={`dash-amount ${netWorth.netWorth < 0 ? 'is-negative' : ''}`}>{money(netWorth.netWorth, { whole: true })}</span>
        </li>
      )}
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
      {investments && (
        <li className="dash-row">
          <span className="dash-title">Investments</span>
          <span className="dash-amount">{formatMoney(investments.total, { whole: true })}</span>
        </li>
      )}
    </ul>
  )
}

// ---------- Dashboard "Money insights" card ----------

const KEY_RATIOS = ['Emergency cover', 'Debt pmts ÷ income']
const RATIO_NAMES = { 'Debt pmts ÷ income': 'Debt payments ÷ income' }

/** The spreadsheet's insight lines (Main Dashboard) and two key ratios (Financial Overview). */
export function MoneyInsights({ budget }) {
  const { insights, overview } = budget
  const ratios = (overview?.ratios ?? []).filter((r) => KEY_RATIOS.includes(r.label))
  if (!insights?.bullets.length && !ratios.length)
    return (
      <p className="dash-sub" data-testid="money-insights">
        Connect your spreadsheet on the Budget page to see what its Main Dashboard notices about your money.
      </p>
    )
  return (
    <div data-testid="money-insights">
      {ratios.length > 0 && (
        <ul className="dash-list">
          {ratios.map((r) => (
            <li key={r.label} className="dash-row">
              <span className="dash-title">{RATIO_NAMES[r.label] ?? r.label}</span>
              <span className="dash-amount">{r.value}</span>
            </li>
          ))}
        </ul>
      )}
      {insights?.bullets.length > 0 && (
        <>
          {insights.month && <p className="dash-sub insights-month">For {insights.month}</p>}
          <ul className="report-insights dash-insights">
            {insights.bullets.map((b, i) => (
              <li key={i} data-testid="money-insight">
                {b}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}
