// The Other Financials page and its Dashboard cards. Step 57 redesign, the "Command centre":
// an Overview of tiles, then Accounts, Net worth, Debt, Savings, Goals and Investments tabs.
// Each tab opens with a navy box holding its main number, then cards. Goals are drawn as jars.
// All numbers come from the spreadsheet's Account Balances, Financial Overview, Net Worth Tracker,
// Debt Payoff Planner, Savings Tracker, Financial Goals and Investment Tracker tabs, read-only.

import SheetReconnect from './SheetReconnect'
import { useState } from 'react'
import { daysBetween, formatLongDate, timeAgo, todayKey } from '../lib/dates'
import { formatMoney } from '../lib/money'
import { withRewards } from '../lib/moneyTabs'
import {
  REGISTER_FILTERS,
  STALE_DAYS,
  accountFilterCounts,
  cashOnHand,
  debtPayoff,
  filterAccounts,
  goalBoard,
  goalPercent,
  firstRatio,
  gapCrossing,
  goalState,
  investmentRows,
  isOwed,
  needsALook,
  netWorthStory,
  registerGroups,
  registerTotals,
  sortAccounts,
} from '../lib/financeOverview'
import { GapChart } from './GapChart'
import { PhoneFinanceHome, PhoneRow } from './MoneyPhone'
import { AccountForm, BalancesBar, CheckInPage } from './AccountsEdit'
import { CHECK_IN_DAYS, balancesAge } from '../lib/accountsApp'
import { AddMoneyForm, DebtControls, DebtForm, GoalForm, HoldingForm, InvestForm } from './MoneyPlans'
import { useBack } from '../hooks/useBack'
import { useNarrowScreen } from '../hooks/useNarrowScreen'

const money = (n, opts) => (n == null ? '—' : formatMoney(n, opts))
const whole = (n) => money(n, { whole: true })
const signed = (n) => (n == null ? '—' : `${n < 0 ? '−' : '+'}${formatMoney(Math.abs(n))}`)
const pctOf = (part, of) => (of ? Math.round((part / of) * 100) : 0)
const clamp = (n) => Math.max(0, Math.min(100, n))

const TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'accounts', label: 'Accounts' },
  { id: 'netWorth', label: 'Net worth' },
  { id: 'debt', label: 'Debt' },
  { id: 'savings', label: 'Savings' },
  { id: 'goals', label: 'Goals' },
  { id: 'investments', label: 'Investments' },
]

// Step 160 (D188, NW1): on a computer, Accounts and Net worth are their own page, "Net worth & accounts"
// (page="networth"). Step 161 (SG1): Savings and Goals are "Savings & goals" (page="savings").
// Step 162 (DB1): Debt is its own page (page="debt"); Step 163 (IN1): Investments (page="investments").
// Other Financials keeps its other tabs until each one gets its own page.
const DESK_PAGE = { accounts: 'networth', netWorth: 'networth', savings: 'savings', goals: 'savings', debt: 'debt', investments: 'investments' }
const DESK_MOVED = Object.keys(DESK_PAGE)

export function FinanceView({ budget, sheets, now, startTab, onOpenBudget, accountActions = null, planActions = null, page = null, onOpenPage = null }) {
  const narrow = useNarrowScreen()
  const [tab, setTab] = useState(TABS.some((t) => t.id === startTab) && !(!narrow && DESK_MOVED.includes(startTab)) ? startTab : 'overview')
  useBack(narrow && tab !== 'overview', () => setTab('overview'), { direct: true }) // Step 181
  const openTab = (id) => (!narrow && DESK_PAGE[id] && onOpenPage ? onOpenPage(DESK_PAGE[id]) : setTab(id))
  // Step 103: on App (Settings → Money), accounts can be added and checked in here.
  const hasData = Boolean(accountActions || budget.accounts || budget.debt || budget.savings || budget.goals || budget.netWorth || budget.investments)
  const today = todayKey(now)
  const withAge = budget.accounts && {
    ...budget.accounts,
    list: budget.accounts.list.map((a) => (a.updatedOn ? { ...a, daysSince: daysBetween(a.updatedOn, today) } : a)),
  }
  const accounts = withRewards(withAge, budget.overview)
  const [editing, setEditing] = useState(null)
  const goalAccounts = (budget.accounts?.list ?? []).filter((a) => !a.closed && (a.group === 'cash' || a.group === 'investments'))

  const updated = sheets.connected
    ? `Live from "${sheets.sheet.title || 'your spreadsheet'}" · ${
        sheets.status === 'refreshing' ? 'Updating…' : sheets.checkedAt ? `Updated ${timeAgo(sheets.checkedAt, now)}` : 'Not updated yet'
      }`
    : sheets.appMode
      ? 'Kept in the app'
      : 'From your spreadsheet'

  const refresh = sheets.connected && (
    <button
      type="button"
      className="button button-primary of-refresh"
      onClick={() => (sheets.status === 'sign-in' ? sheets.signIn() : sheets.refresh({ force: true }))}
      disabled={sheets.status === 'refreshing'}
    >
      Refresh now
    </button>
  )

  // Step 93 (design OF1): on a phone the overview is net worth plus one row per area; each row opens
  // its tab, with a back link instead of the strip of tabs (which used to scroll sideways).
  const tabLabel = TABS.find((t) => t.id === tab)?.label
  const phoneBack = narrow && hasData && tab !== 'overview' && (
    <button type="button" className="phone-back-link" onClick={() => setTab('overview')} data-testid="finance-back">
      ‹ Other Financials
    </button>
  )
  // Step 163: once every tab has its own page on a computer, only Overview is left, so no tab group is needed.
  const tabs = hasData && !narrow && TABS.some((t) => t.id !== 'overview' && !DESK_MOVED.includes(t.id)) && (
    <div className="bl-tabs of-tabs" role="group" aria-label="Show">
      {TABS.filter((t) => !DESK_MOVED.includes(t.id)).map((t) => (
        <button key={t.id} type="button" className={`bl-tab ${tab === t.id ? 'is-on' : ''}`} aria-pressed={tab === t.id} onClick={() => setTab(t.id)}>
          {t.label}
        </button>
      ))}
    </div>
  )

  // Meridian (Step 196): on a computer each page under Net worth draws its own header and cards.
  if (page && !narrow) {
    const deskRefresh = sheets.connected && (
      <button type="button" className="mc-btn" onClick={() => (sheets.status === 'sign-in' ? sheets.signIn() : sheets.refresh({ force: true }))} disabled={sheets.status === 'refreshing'}>
        Refresh now
      </button>
    )
    const notices = (
      <>
        {sheets.status === 'sign-in' && (
          <div className="mc-note is-warn" data-testid="finance-sign-in">
            <span>Sign in with Google again to update these numbers.</span>
            <button type="button" className="mc-btn is-small" onClick={sheets.signIn}>
              Sign in
            </button>
          </div>
        )}
        {sheets.connected && (sheets.error || sheets.financeError) && (
          <div className="mc-note is-neg" role="alert" data-testid="finance-error">
            {sheets.financeError || sheets.error}
          </div>
        )}
        {!sheets.connected && !sheets.appMode && hasData && (
          <div className="mc-note" data-testid="finance-disconnected">
            <span>
              Your spreadsheet isn&apos;t connected, so these numbers aren&apos;t updating. <SheetReconnect sheets={sheets} onOpenBudget={onOpenBudget} />
            </span>
          </div>
        )}
      </>
    )
    const shared = { today, updated, refresh: deskRefresh, notices }
    return (
      <div className="view finance-view is-wide is-desk mc-page mc-drawers">
        {!hasData ? (
          <>
            <DeskHead crumb={page === 'networth' ? 'Money' : 'Money · Net worth'} title={{ savings: 'Goals', debt: 'Debt', investments: 'Investments' }[page] ?? 'Net worth'} updated={updated}>
              {deskRefresh}
            </DeskHead>
            {notices}
            <section className="mc-card mc-empty" data-testid="finance-empty">
              <h2>{sheets.connected ? 'Nothing read yet' : 'Connect your spreadsheet'}</h2>
              <p>
                {sheets.connected
                  ? 'Your accounts, net worth, debt, savings, goals and investments show here once your spreadsheet\'s tabs have been read. Press Refresh now to try again.'
                  : 'Your accounts, net worth, debt payoff plan, savings, goals and investments come straight from your spreadsheet\'s "Account Balances", "Net Worth Tracker", "Debt Payoff Planner", "Savings Tracker", "Financial Goals" and "Investment Tracker" tabs. Connect the spreadsheet on the Budget page first.'}
              </p>
              {!sheets.connected && (
                <button type="button" className="mc-btn is-primary" onClick={onOpenBudget}>
                  Go to Budget
                </button>
              )}
            </section>
          </>
        ) : page === 'investments' ? (
          <InvestmentsDesk investments={budget.investments} actions={planActions} {...shared} />
        ) : page === 'debt' ? (
          <DebtDesk debt={budget.debt} plans={planActions && budget.moneyPlans} actions={planActions} {...shared} />
        ) : page === 'savings' ? (
          <GoalsDesk savings={budget.savings} goals={budget.goals} actions={planActions} accounts={goalAccounts} {...shared} />
        ) : (
          <NetWorthDesk accounts={accounts} netWorth={budget.netWorth} budget={budget} accountActions={accountActions} onEdit={accountActions ? setEditing : null} {...shared} />
        )}
        {editing && (
          <AccountForm
            account={editing}
            onClose={() => setEditing(null)}
            onSave={(fields) => accountActions.edit(editing.id, fields)}
            onCloseAccount={() => accountActions.close(editing.id)}
            rewards={editing.group === 'cards' && planActions?.setCardRewards ? (budget.moneyPlans?.rewards?.[editing.name.trim().toLowerCase()] ?? null) : undefined}
            copiedRewards={editing.rewards ?? null}
            onRewards={planActions?.setCardRewards ? (fields) => planActions.setCardRewards(editing.name, fields) : null}
          />
        )}
      </div>
    )
  }

  return (
    <div className={`view finance-view bl-view of-view ${narrow ? '' : 'is-wide is-desk'}`}>
      {page ? (
        <header className="view-header">
          <div>
            <p className="eyebrow">{formatLongDate(now)}</p>
            <h1>{{ savings: 'Savings & goals', debt: 'Debt', investments: 'Investments' }[page] ?? 'Net worth & accounts'}</h1>
            <p className="subtitle" data-testid="finance-updated">
              {updated}
            </p>
          </div>
          {refresh && <div className="button-row">{refresh}</div>}
        </header>
      ) : narrow ? (
        <header className="view-header">
          <div>
            <p className="eyebrow">{formatLongDate(now)}</p>
            {phoneBack}
            <h1>{phoneBack ? tabLabel : 'Other Financials'}</h1>
            <p className="subtitle" data-testid="finance-updated">
              {updated}
            </p>
          </div>
          {refresh && <div className="button-row">{refresh}</div>}
        </header>
      ) : (
        <header className="bd-head of-head">
          <h1>Other Financials</h1>
          <span className="bd-date" data-testid="finance-updated">
            {updated}
          </span>
          {refresh && <div className="bd-head-right">{refresh}</div>}
        </header>
      )}
      {!page && tabs}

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
      {!sheets.connected && !sheets.appMode && hasData && (
        <div className="notice" data-testid="finance-disconnected">
          Your spreadsheet isn&apos;t connected, so these numbers aren&apos;t updating.{' '}
          <SheetReconnect sheets={sheets} onOpenBudget={onOpenBudget} />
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
      ) : page === 'investments' ? (
        <InvestmentsTab investments={budget.investments} actions={planActions} />
      ) : page === 'debt' ? (
        <DebtTab debt={budget.debt} today={today} plans={planActions && budget.moneyPlans} actions={planActions} />
      ) : page === 'savings' ? (
        <>
          <SavingsTab savings={budget.savings} />
          <GoalsTab goals={budget.goals} actions={planActions} today={today} accounts={goalAccounts} />
        </>
      ) : page === 'networth' ? (
        <>
          {accountActions && <BalancesBar budget={budget} today={today} actions={accountActions} />}
          {budget.netWorth && <PhoneNetWorth netWorth={budget.netWorth} />}
          {accounts ? <PhoneAccounts accounts={accounts} onEdit={accountActions ? setEditing : null} /> : <Missing what="account" />}
        </>
      ) : (
        <>
          {accountActions && tab === 'accounts' && <BalancesBar budget={budget} today={today} actions={accountActions} />}
          {tab === 'overview' && (narrow ? <PhoneFinanceHome budget={budget} accounts={accounts} onOpen={openTab} /> : <OverviewTab budget={budget} accounts={accounts} onOpen={openTab} />)}
          {tab === 'accounts' && <AccountsTab accounts={accounts} onEdit={accountActions ? setEditing : null} />}
          {tab === 'netWorth' && <NetWorthTab netWorth={budget.netWorth} />}
          {tab === 'debt' && <DebtTab debt={budget.debt} today={today} plans={planActions && budget.moneyPlans} actions={planActions} />}
          {tab === 'savings' && <SavingsTab savings={budget.savings} />}
          {tab === 'goals' && (
            <GoalsTab
              goals={budget.goals}
              actions={planActions}
              today={today}
              accounts={goalAccounts}
            />
          )}
          {tab === 'investments' && <InvestmentsTab investments={budget.investments} actions={planActions} />}
        </>
      )}
      {editing && (
        <AccountForm
          account={editing}
          onClose={() => setEditing(null)}
          onSave={(fields) => accountActions.edit(editing.id, fields)}
          onCloseAccount={() => accountActions.close(editing.id)}
          rewards={editing.group === 'cards' && planActions?.setCardRewards ? (budget.moneyPlans?.rewards?.[editing.name.trim().toLowerCase()] ?? null) : undefined}
          copiedRewards={editing.rewards ?? null}
          onRewards={planActions?.setCardRewards ? (fields) => planActions.setCardRewards(editing.name, fields) : null}
        />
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

/** The navy box at the top of each tab: its main number, a line under it, a row of facts, and an optional chart. */
function Hero({ eyebrow, value, valueTestId, sub, subTestId, facts = [], aside, testId }) {
  return (
    <section className={`of-hero ${aside ? 'has-aside' : ''}`} data-testid={testId}>
      <div className="of-hero-main">
        <p className="bl-eyebrow">{eyebrow}</p>
        <p className="of-hero-big" data-testid={valueTestId}>
          {value}
        </p>
        {sub && (
          <p className="of-hero-sub" data-testid={subTestId}>
            {sub}
          </p>
        )}
        {facts.length > 0 && (
          <dl className="of-hero-facts">
            {facts.map((f) => (
              <div key={f.label} data-testid={f.testId}>
                <dt>{f.label}</dt>
                <dd>{f.value}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>
      {aside && <div className="of-hero-aside">{aside}</div>}
    </section>
  )
}

/** A card title with a small gold link to the tab that has the details. */
function TileHead({ eyebrow, title, tab, onOpen, extra }) {
  return (
    <div className="of-tile-head">
      {eyebrow ? <p className="bl-eyebrow">{eyebrow}</p> : <h2>{title}</h2>}
      {extra}
      {onOpen && (
        <button type="button" className="desk-link" onClick={() => onOpen(tab)} aria-label={`Open the ${TABS.find((t) => t.id === tab).label} tab`}>
          Details
        </button>
      )}
    </div>
  )
}

// ---------- Overview ----------

function OverviewTab({ budget, accounts, onOpen }) {
  const { netWorth, debt, goals, investments } = budget
  const cash = cashOnHand(accounts)
  const card = accounts?.list.find((a) => a.name === accounts.cardOfMonth)
  const look = needsALook({ goals, accounts }, { formatMoney: (n) => formatMoney(n, { whole: true }) })
  const last = netWorth?.history.at(-1)
  const nwChange = last?.change ?? null

  return (
    <div className="of-grid" data-testid="overview-tab">
      {netWorth && (
        <section className="of-hero of-tile-nw" data-testid="overview-net-worth">
          <div className="of-hero-main">
            <TileHead eyebrow="Net worth" tab="netWorth" onOpen={onOpen} />
            <p className="of-hero-big">{money(netWorth.netWorth)}</p>
            {nwChange != null && <p className="of-hero-sub">{signed(nwChange)} at the last month-end</p>}
            <dl className="of-hero-facts">
              <div>
                <dt>Own</dt>
                <dd>{whole(netWorth.assets)}</dd>
              </div>
              <div>
                <dt>Owe</dt>
                <dd>{whole(netWorth.liabilities)}</dd>
              </div>
              {netWorth.ratio != null && (
                <div>
                  <dt>Debt to assets</dt>
                  <dd>{netWorth.ratio}%</dd>
                </div>
              )}
            </dl>
          </div>
          {netWorth.history.length > 1 && (
            <div className="of-hero-aside">
              <Sparkline points={netWorth.history.slice(-6).map((m) => ({ label: m.month, value: m.netWorth }))} />
            </div>
          )}
        </section>
      )}

      {cash.list.length > 0 && (
        <section className="bl-card" data-testid="overview-cash">
          <TileHead eyebrow="Cash on hand" tab="accounts" onOpen={onOpen} />
          <p className="bl-big">{money(cash.total)}</p>
          <p className="bl-muted">
            in {cash.list.length} {cash.list.length === 1 ? 'account' : 'accounts'}
          </p>
          <ul className="of-rows">
            {cash.list.slice(0, 4).map((a) => (
              <li key={a.name}>
                <span>{a.name}</span>
                <b>{whole(a.balance)}</b>
              </li>
            ))}
          </ul>
        </section>
      )}

      {accounts?.cardOfMonth && (
        <section className="bl-card" data-testid="overview-card">
          <TileHead eyebrow="Card of the month" tab="accounts" onOpen={onOpen} />
          <div className="of-plastic">
            <span className="of-chip" aria-hidden="true" />
            <span className="of-plastic-name">{card?.name ?? accounts.cardOfMonth}</span>
            {card?.balance != null && <span className="of-plastic-amt">{whole(card.balance)}</span>}
          </div>
          {card && (
            <ul className="of-rows of-card-rows">
              {card.institution && (
                <li>
                  <span>Bank</span>
                  <b>{card.institution}</b>
                </li>
              )}
              {card.limit != null && (
                <li>
                  <span>Credit limit</span>
                  <b>{whole(card.limit)}</b>
                </li>
              )}
              {card.limit != null && card.balance != null && (
                <li>
                  <span>Available</span>
                  <b>{whole(Math.max(card.limit - Math.abs(card.balance), 0))}</b>
                </li>
              )}
              {card.limit != null && (
                <li>
                  <span>Used</span>
                  <b className={(card.used ?? 0) >= 30 ? 'tone-warning' : undefined}>{card.used ?? 0}%</b>
                </li>
              )}
              {card.rewards?.value != null && (
                <li>
                  <span>Rewards{card.rewards.month ? ` (${card.rewards.month})` : ''}</span>
                  <b>{money(card.rewards.value)}</b>
                </li>
              )}
            </ul>
          )}
        </section>
      )}

      {debt && (
        <section className="bl-card" data-testid="overview-debt">
          <TileHead eyebrow="Debt-free" tab="debt" onOpen={onOpen} />
          <p className="bl-big">{debt.summary.debtFreeDate ?? '—'}</p>
          <p className="bl-muted">
            {[debt.summary.monthsLeft && `${debt.summary.monthsLeft} months`, `${whole(debt.summary.totalDebt)} left`, debt.summary.monthlyPayment != null && `${whole(debt.summary.monthlyPayment)} a month`]
              .filter(Boolean)
              .join(' · ')}
          </p>
          {debt.debts.length > 0 && (
            <ul className="of-rows of-debt-rows" aria-label="Each debt">
              {debt.debts.map((d) => (
                <li key={d.name}>
                  <span className="of-row-name">{d.name}</span>
                  <span className="of-row-val">
                    <b>{d.balance != null ? whole(d.balance) : '—'}</b>
                    {d.payoffDate && <small>paid off {d.payoffDate}</small>}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {goals && goals.items.length > 0 && (
        <section className="bl-card of-tile-goals" data-testid="overview-goals">
          <TileHead title="Goals" tab="goals" onOpen={onOpen} extra={goals.percent != null && <small className="of-head-note">{goals.percent}% overall</small>} />
          <ul className="of-rings">
            {goals.items.slice(0, 5).map((g) => (
              <li key={g.name}>
                <Ring pct={goalPercent(g) ?? 0} state={goalState(g)} />
                <span>{g.name}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {investments && (
        <section className="bl-card" data-testid="overview-investments">
          <TileHead eyebrow="Investments" tab="investments" onOpen={onOpen} />
          <p className="bl-big">{money(investments.total)}</p>
          <InvestAdded investments={investments} />
          <ShareBar accounts={investments.accounts} total={investments.total} />
        </section>
      )}

      <section className="bl-card of-tile-look" data-testid="needs-a-look">
        <p className="bl-eyebrow of-look-title">Needs a look</p>
        {look.length === 0 ? (
          <p className="bl-muted">Nothing right now: your goals are funded and your balances are up to date.</p>
        ) : (
          <ul className="of-look">
            {look.map((l) => (
              <li key={l.id} className={`is-${l.tone}`} data-testid="look-item">
                <b>{l.title}</b>
                <span>{l.detail}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}

function InvestAdded({ investments }) {
  const added = investments.accounts.filter((a) => a.contributions != null)
  if (!added.length) return null
  return <p className="bl-muted">{formatMoney(added.reduce((c, a) => c + Math.round(a.contributions * 100), 0) / 100, { whole: true })} added this year</p>
}

/** One bar split by account, with each account's share underneath. */
function ShareBar({ accounts, total }) {
  const list = accounts.filter((a) => a.balance > 0)
  if (!list.length || !total) return null
  return (
    <div className="of-share">
      <div className="of-share-bar" aria-hidden="true">
        {list.map((a, i) => (
          <span key={a.name} className={`is-${i % 3}`} style={{ flex: a.balance }} />
        ))}
      </div>
      <ul className="of-rows of-share-rows">
        {list.map((a, i) => (
          <li key={a.name}>
            <span className="of-row-name">
              <i className={`of-share-dot is-${i % 3}`} aria-hidden="true" />
              {a.name}
            </span>
            <span className="of-row-val">
              <b>{whole(a.balance)}</b>
              <small>{pctOf(a.balance, total)}%</small>
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** A small line chart for the Overview's net worth tile (no hover; the Net worth tab has the full chart). */
function Sparkline({ points }) {
  const W = 320
  const H = 90
  const values = points.map((p) => p.value)
  const lo = Math.min(...values)
  const hi = Math.max(...values)
  const x = (i) => 6 + (i / (points.length - 1)) * (W - 12)
  const y = (v) => 8 + ((hi - v) / (hi - lo || 1)) * (H - 16)
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(i)},${y(p.value)}`).join(' ')
  return (
    <figure className="of-spark">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Net worth, ${points.map((p) => `${p.label} ${formatMoney(p.value, { whole: true })}`).join(', ')}`} preserveAspectRatio="none">
        <path className="of-spark-area" d={`${line} L${x(points.length - 1)},${H} L${x(0)},${H} Z`} />
        <path className="of-spark-line" d={line} vectorEffect="non-scaling-stroke" />
      </svg>
      <figcaption>
        {points.map((p) => (
          <span key={p.label}>{p.label.slice(0, 3)}</span>
        ))}
      </figcaption>
    </figure>
  )
}

function Ring({ pct, state }) {
  const r = 26
  const len = 2 * Math.PI * r
  return (
    <span className={`of-ring is-${state}`}>
      <svg viewBox="0 0 64 64" aria-hidden="true">
        <circle className="of-ring-track" cx="32" cy="32" r={r} />
        <circle className="of-ring-fill" cx="32" cy="32" r={r} strokeDasharray={`${(clamp(pct) / 100) * len} ${len}`} transform="rotate(-90 32 32)" />
      </svg>
      <b>{pct}%</b>
    </span>
  )
}

// ---------- Accounts (Step 58: the register) ----------

const daysAgo = (d) => (d == null ? '—' : d <= 0 ? 'Today' : d === 1 ? 'Yesterday' : `${d} days ago`)
const usageLevel = (pct) => (pct >= 30 ? 'over' : pct >= 10 ? 'near' : 'ok')
const rewardsText = (r) => {
  if (!r) return ''
  if (r.balance && /cash/i.test(r.type ?? '')) return `${/^\$/.test(r.balance) ? r.balance : `$${r.balance}`} cash back`
  return [r.balance && `${r.balance}${r.type && !/cash/i.test(r.type) ? ` ${r.type.toLowerCase()}` : ''}`, r.value != null && `worth ${formatMoney(r.value)}`]
    .filter(Boolean)
    .join(' · ')
}
const SORTS = [
  { key: 'name', label: 'Account' },
  { key: 'balance', label: 'Balance' },
  { key: 'updated', label: 'Updated' },
]

function AccountsTab({ accounts, onEdit = null, bare = false }) {
  const [filter, setFilter] = useState('all')
  const [search, setSearch] = useState('')
  const [sort, setSort] = useState({ key: 'order', dir: 'asc' })
  const narrow = useNarrowScreen()
  if (!accounts) return <Missing what="account" />
  if (narrow) return <PhoneAccounts accounts={accounts} onEdit={onEdit} />
  const list = accounts.list
  const t = registerTotals(list)
  const counts = accountFilterCounts(list)
  const shown = sortAccounts(filterAccounts(list, filter, search), sort.key, sort.dir, accounts.cardOfMonth)
  const groups = registerGroups(shown)
  const biggest = Math.max(1, ...list.map((a) => a.balance ?? 0))
  const everything = filter === 'all' && !search.trim()
  const sortBy = (key) => setSort((s) => (s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: key === 'name' ? 'asc' : 'desc' }))
  const ariaSort = (key) => (sort.key === key ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined)
  const head = (s, className) => (
    <th scope="col" className={className} aria-sort={ariaSort(s.key)}>
      <button type="button" className="of-sort" onClick={() => sortBy(s.key)}>
        {s.label}
        {sort.key === s.key ? (sort.dir === 'asc' ? ' ▴' : ' ▾') : ''}
      </button>
    </th>
  )

  return (
    <div data-testid="accounts-tab">
      {!bare && (
      <section className="of-strip" aria-label="Accounts at a glance">
        {[
          ['Net worth', money(t.net), 'reg-net'],
          ['Cash', money(t.cash), 'reg-cash'],
          ['Investments', money(t.investments), 'reg-investments'],
          ['Cards', t.cards ? `−${formatMoney(t.cards)}` : money(0), 'reg-cards'],
          ['Loans', t.loans ? `−${formatMoney(t.loans)}` : money(0), 'reg-loans'],
        ].map(([label, value, id]) => (
          <div key={id} data-testid={id}>
            <span className="bl-eyebrow">{label}</span>
            <b>{value}</b>
          </div>
        ))}
      </section>
      )}

      <section className="bl-card of-register" aria-label="All accounts">
        {bare && <h2 className="nw-card-title">Every account</h2>}
        <div className="of-reg-tools">
          <div className="of-chips" role="group" aria-label="Show accounts">
            {REGISTER_FILTERS.filter((f) => f.id === 'all' || counts[f.id] > 0).map((f) => (
              <button
                key={f.id}
                type="button"
                className={`of-chip-btn ${f.id === 'stale' ? 'is-stale' : ''}`}
                aria-pressed={filter === f.id}
                onClick={() => setFilter(f.id)}
              >
                {f.label} <span>{counts[f.id]}</span>
              </button>
            ))}
          </div>
          <input
            type="search"
            className="of-reg-search"
            placeholder="Search accounts"
            aria-label="Search accounts"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        {shown.length === 0 ? (
          <p className="bl-muted of-reg-none" data-testid="register-none">
            No accounts match.{' '}
            <button
              type="button"
              className="text-button"
              onClick={() => {
                setFilter('all')
                setSearch('')
              }}
            >
              Show all
            </button>
          </p>
        ) : (
          <div className="table-scroll">
            <table className="of-reg" data-testid="register">
              <thead>
                <tr>
                  {head(SORTS[0])}
                  <th scope="col" className="of-c-wide">
                    Bank
                  </th>
                  <th scope="col" className="of-c-wide">
                    Type
                  </th>
                  <th scope="col" className="of-c-wide of-c-bar" aria-label="Size" />
                  {head(SORTS[1], 'num')}
                  <th scope="col" className="num of-c-wide">
                    Limit
                  </th>
                  <th scope="col" className="num of-c-wide">
                    Used
                  </th>
                  <th scope="col" className="of-c-wide">
                    Rewards
                  </th>
                  {head(SORTS[2], 'num')}
                </tr>
              </thead>
              {groups.map((g) => (
                <tbody key={g.id} data-testid={`account-group-${g.id}`}>
                  <tr className="of-reg-group">
                    <th scope="rowgroup" colSpan={bare ? 3 : 9} id={`accounts-${g.id}`}>
                      {g.title} · {formatMoney(g.subtotal)}
                      {g.owed ? ' owed' : ''}
                    </th>
                  </tr>
                  {g.rows.map((a) => {
                    const owed = isOwed(a)
                    const stale = a.daysSince != null && a.daysSince > STALE_DAYS
                    const sub = [a.institution, a.type, a.limit != null && `${a.used ?? 0}% of ${whole(a.limit)} used`, rewardsText(a.rewards)]
                      .filter(Boolean)
                      .join(' · ')
                    return (
                      <tr key={a.id ?? a.name} className={`of-reg-row is-${a.group}`} data-testid="account-row">
                        <td>
                          <span className={`of-dot is-${a.group}`} aria-hidden="true" />
                          {onEdit ? (
                            <button type="button" className="of-reg-name text-button of-reg-edit" onClick={() => onEdit(a)} aria-label={`Change ${a.name}`}>
                              {a.name}
                            </button>
                          ) : (
                            <span className="of-reg-name">{a.name}</span>
                          )}
                          {a.name === accounts.cardOfMonth && (
                            <span className="card-of-month" data-testid="card-of-month">
                              Card of the month
                            </span>
                          )}
                          <span className="of-reg-sub">{sub}</span>
                        </td>
                        <td className="of-c-wide muted">{a.institution ?? ''}</td>
                        <td className="of-c-wide muted">{a.type ?? ''}</td>
                        <td className="of-c-wide of-c-bar">
                          <span className={`of-bd-bar ${owed ? 'is-owe' : ''}`} aria-hidden="true">
                            <span style={{ width: `${clamp(((a.balance ?? 0) / biggest) * 100)}%` }} />
                          </span>
                        </td>
                        <td className={`num of-reg-bal ${owed && a.balance ? 'bl-neg' : ''}`}>
                          {a.balance == null ? (owed ? formatMoney(0) : '—') : `${owed && a.balance ? '−' : ''}${formatMoney(a.balance)}`}
                        </td>
                        <td className="num of-c-wide muted">{a.limit != null ? whole(a.limit) : ''}</td>
                        <td className="num of-c-wide">{a.limit != null && <span className={`of-used is-${usageLevel(a.used ?? 0)}`}>{a.used ?? 0}%</span>}</td>
                        <td className="of-c-wide muted">{rewardsText(a.rewards)}</td>
                        <td className={`num of-reg-when ${stale ? 'is-stale' : ''}`} title={a.updated ?? undefined}>
                          {daysAgo(a.daysSince)}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              ))}
              <tfoot>
                <tr>
                  <th scope="row" colSpan={bare ? 1 : 4} className="of-reg-foot-label">
                    {everything ? (
                      <>
                        Net worth{' '}
                        <span className="muted">
                          {whole(t.own)} own − {whole(t.owe)} owe
                        </span>
                      </>
                    ) : (
                      <span className="muted">
                        Showing {shown.length} of {list.length} accounts
                      </span>
                    )}
                  </th>
                  <td className="num of-reg-bal" data-testid="register-total">
                    {everything ? <b>{money(t.net)}</b> : ''}
                  </td>
                  {bare ? <td /> : <td colSpan={4} className="of-c-wide" />}
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}

function Fact({ label, value, tone }) {
  return (
    <div className="of-fact">
      <dt>{label}</dt>
      <dd className={tone ? `bl-${tone}` : undefined}>{value}</dd>
    </div>
  )
}
/** One side of the net worth statement (what you own, or what you owe): blocks sized by amount, then each line with its share. */
// ---------- Net worth ----------

/** One side of the net worth statement (what you own, or what you owe), each line with its share as a bar. */
function Breakdown({ title, items, sum, testId, tone }) {
  const shown = [...items.filter((i) => i.amount)].sort((a, b) => b.amount - a.amount)
  const shade = (i) => Math.min(i, 3)
  return (
    <section className="bl-card" aria-label={title} data-testid={testId}>
      <h2 className="of-card-title">
        {title} <small>{money(sum ?? 0)}</small>
      </h2>
      {shown.length === 0 ? (
        <p className="bl-muted">Nothing listed.</p>
      ) : (
        <>
          <div className={`of-blocks is-${tone}`} aria-hidden="true">
            {shown.map((i, n) => (
              <span key={i.name} className={`is-shade-${shade(n)}`} style={{ flexGrow: Math.max(i.amount, (sum || 0) * 0.02) }} />
            ))}
          </div>
          <ul className="of-breakdown">
            {shown.map((i, n) => (
              <li key={i.name} className="networth-row">
                <span className="of-bd-name">
                  <i className={`of-key is-${tone} is-shade-${shade(n)}`} aria-hidden="true" />
                  {i.name}
                </span>
                <span className="networth-share">{sum ? `${Math.round((i.amount / sum) * 100)}%` : ''}</span>
                <span className="networth-amount">{formatMoney(i.amount)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  )
}

// ---------- Meridian (Step 196): the computer pages under Net worth ----------
// Accounts (net worth), Goals, Debt and Investments. Each opens with a small crumb and title, says the
// one thing that matters in words, and keeps the detail behind a switch, a row that opens, or Show more.

const monthName = (key) => new Date(`${key}T12:00:00`).toLocaleDateString('en-US', { month: 'short', year: 'numeric' })
const signedWhole = (n) => `${n < 0 ? '−' : '+'}${formatMoney(Math.abs(n), { whole: true })}`
const SHADES = 6

function DeskHead({ crumb = 'Money · Net worth', title, updated, children }) {
  return (
    <header className="mc-head">
      <div className="mc-head-text">
        <p className="mc-crumb">{crumb}</p>
        <h1>{title}</h1>
        <p className="mc-head-sub" data-testid="finance-updated">
          {updated}
        </p>
      </div>
      {children && <div className="mc-head-actions">{children}</div>}
    </header>
  )
}

function DeskMissing({ what }) {
  return (
    <section className="mc-card">
      <Missing what={what} />
    </section>
  )
}

/** The page's figures: net worth now, have, owe, the change since last month-end and debt to assets. */
function netWorthFigures(accounts, netWorth, today) {
  const t = accounts ? registerTotals(accounts.list) : null
  const net = t ? t.net : (netWorth?.netWorth ?? null)
  const own = t ? t.own : (netWorth?.assets ?? null)
  const owe = t ? t.owe : (netWorth?.liabilities ?? null)
  const prev = (netWorth?.history ?? []).filter((h) => h.month !== monthName(today)).at(-1) ?? null
  const ratio = own ? Math.round((owe / own) * 100) : (netWorth?.ratio ?? null)
  const open = accounts ? accounts.list.filter((a) => !a.closed) : []
  return { net, own, owe, prev, change: prev && net != null ? Math.round((net - prev.netWorth) * 100) / 100 : null, ratio, was: firstRatio(netWorth?.history ?? []), count: open.length }
}

const RANGES = [
  { id: 'half', label: '6 months', n: 6 },
  { id: 'year', label: '1 year', n: 12 },
  { id: 'all', label: 'All', n: Infinity },
]

/** Net worth today with what you have, what you owe and debt to assets beside it. */
function NetWorthFigures({ f, accounts, children }) {
  return (
    <div className="mc-nw-top">
      <div>
        <p className="mc-label">Net worth today</p>
        <p className={`mc-big ${f.net < 0 ? 'mc-neg' : ''}`} data-testid="nw-headline">
          {whole(f.net)}
        </p>
        <p className="mc-sub" data-testid="nw-change">
          {f.change == null ? (
            'No month-end to compare with yet'
          ) : (
            <>
              <span className={f.change < 0 ? 'mc-neg' : 'mc-pos'}>{signedWhole(f.change)}</span> since {f.prev.month} month-end
            </>
          )}
        </p>
      </div>
      <dl className="mc-nw-facts">
        <div data-testid="nw-have">
          <dt className="mc-label">You have</dt>
          <dd>
            <b>{whole(f.own)}</b>
          </dd>
          <dd className="mc-sub">{accounts ? `${f.count} ${f.count === 1 ? 'account' : 'accounts'}` : 'from your Net Worth Tracker'}</dd>
        </div>
        <div data-testid="nw-owe">
          <dt className="mc-label">You owe</dt>
          <dd>
            <b>{whole(f.owe)}</b>
          </dd>
          <dd className="mc-sub">cards and loans</dd>
        </div>
        <div data-testid="stat-ratio">
          <dt className="mc-label">Debt to assets</dt>
          <dd>
            <b>{f.ratio == null ? '—' : `${f.ratio}%`}</b>
          </dd>
          <dd className="mc-sub">{f.was ? `was ${f.was.ratio}% in ${f.was.month.replace(/\s+\d{4}$/, '')}` : 'what you owe for each $1 you have'}</dd>
        </div>
      </dl>
      {children}
    </div>
  )
}

/** One side of what you have or owe: the accounts, biggest first, each with a bar. */
function SideList({ title, total, rows, tone, onEdit, more, onMore }) {
  const biggest = Math.max(1, ...rows.map((r) => r.amount))
  return (
    <section className="mc-card" aria-label={title}>
      <div className="mc-card-head">
        <h2>{title}</h2>
        <span className="mc-num mc-more">{whole(total)}</span>
      </div>
      {rows.length === 0 ? (
        <p className="mc-sub">Nothing listed.</p>
      ) : (
        <ul className="mc-list">
          {rows.map((r) => (
            <li key={r.key} className="mc-li">
              <div className="mc-li-text">
                {onEdit && r.account ? (
                  <button type="button" className="mc-name-btn mc-t" onClick={() => onEdit(r.account)} aria-label={`Change ${r.name}`}>
                    {r.name}
                  </button>
                ) : (
                  <span className="mc-t">{r.name}</span>
                )}
                {(r.sub || r.stale) && (
                  <span className="mc-s">
                    {r.sub}
                    {r.sub && r.stale ? ' · ' : ''}
                    {r.stale && <span className="mc-warn">{r.stale}</span>}
                  </span>
                )}
              </div>
              <span className={`mc-bar ${tone === 'owe' ? 'is-ink' : ''}`} aria-hidden="true">
                <i style={{ width: `${clamp((r.amount / biggest) * 100)}%` }} />
              </span>
              <span className="mc-num mc-r">{formatMoney(r.amount, { whole: true })}</span>
            </li>
          ))}
        </ul>
      )}
      {more > 0 && (
        <button type="button" className="mc-link" onClick={onMore}>
          {more} more in the list
        </button>
      )}
    </section>
  )
}

const SIDE_ROWS = 5

function sideRows(accounts, owed) {
  return accounts.list
    .filter((a) => !a.closed && isOwed(a) === owed && a.balance)
    .sort((a, b) => (b.balance ?? 0) - (a.balance ?? 0))
    .map((a) => ({
      key: a.id ?? a.name,
      name: a.name,
      amount: a.balance ?? 0,
      account: a,
      sub: [a.institution, a.limit != null && `${a.used ?? 0}% of limit`].filter(Boolean).join(' · '),
      stale: a.daysSince != null && a.daysSince > STALE_DAYS ? `updated ${daysAgo(a.daysSince).toLowerCase()}` : null,
    }))
}

/** What you own or owe by kind (the Net Worth Tracker's lines): one split bar, then each line with its share. */
function KindBreakdown({ title, items, sum, testId, tone }) {
  const shown = [...items.filter((i) => i.amount)].sort((a, b) => b.amount - a.amount)
  const shade = (n) => (tone === 'owe' ? { background: 'var(--text)', opacity: Math.max(0.25, 1 - n * 0.2) } : undefined)
  return (
    <section className="mc-card" aria-label={title} data-testid={testId}>
      <div className="mc-card-head">
        <h2>{title}</h2>
        <span className="mc-num mc-more">{money(sum ?? 0)}</span>
      </div>
      {shown.length === 0 ? (
        <p className="mc-sub">Nothing listed.</p>
      ) : (
        <>
          <div className="mc-stack" aria-hidden="true">
            {shown.map((i, n) => (
              <i key={i.name} className={tone === 'owe' ? '' : `mc-c${Math.min(n, SHADES - 1)}`} style={{ flexGrow: Math.max(i.amount, (sum || 0) * 0.02), ...shade(n) }} />
            ))}
          </div>
          <ul className="mc-list">
            {shown.map((i, n) => (
              <li key={i.name} className="mc-li networth-row">
                <span className={`mc-sw ${tone === 'owe' ? '' : `mc-c${Math.min(n, SHADES - 1)}`}`} style={shade(n)} aria-hidden="true" />
                <span className="mc-li-text mc-t">{i.name}</span>
                <span className="mc-sub networth-share">{sum ? `${Math.round((i.amount / sum) * 100)}%` : ''}</span>
                <span className="mc-num networth-amount">{formatMoney(i.amount)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  )
}

function MonthHistory({ history }) {
  const [all, setAll] = useState(false)
  const rows = [...history].reverse()
  const shown = all ? rows : rows.slice(0, 3)
  return (
    <section className="mc-card is-flush" aria-labelledby="nw-months-title">
      <div className="mc-card-head mc-pad">
        <h2 id="nw-months-title">Month-end history</h2>
        {rows.length > 3 && (
          <button type="button" className="mc-link mc-more" onClick={() => setAll(!all)} aria-expanded={all}>
            {all ? 'Show fewer' : `Show all ${rows.length} months`}
          </button>
        )}
      </div>
      <div className="mc-scroll-x">
        <table className="mc-table" data-testid="networth-months">
          <thead>
            <tr>
              <th scope="col">Month-end</th>
              <th scope="col" className="mc-n">
                Own
              </th>
              <th scope="col" className="mc-n">
                Owe
              </th>
              <th scope="col" className="mc-n">
                Net worth
              </th>
              <th scope="col" className="mc-n">
                Change
              </th>
            </tr>
          </thead>
          <tbody>
            {shown.map((m) => (
              <tr key={m.month}>
                <th scope="row">{m.month}</th>
                <td className="mc-n">{whole(m.assets)}</td>
                <td className="mc-n">{whole(m.liabilities)}</td>
                <td className="mc-n">{money(m.netWorth)}</td>
                <td className={`mc-n ${m.change == null ? '' : m.change < 0 ? 'mc-neg' : 'mc-pos'}`}>{m.change == null ? '' : signed(m.change)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

/** Every account in one table, grouped by kind: chips to narrow it, a search box, and headings that sort. */
function AccountRegister({ accounts, onEdit }) {
  const [filter, setFilter] = useState('all')
  const [search, setSearch] = useState('')
  const [sort, setSort] = useState({ key: 'order', dir: 'asc' })
  const list = accounts.list
  const t = registerTotals(list)
  const counts = accountFilterCounts(list)
  const shown = sortAccounts(filterAccounts(list, filter, search), sort.key, sort.dir, accounts.cardOfMonth)
  const groups = registerGroups(shown)
  const everything = filter === 'all' && !search.trim()
  const sortBy = (key) => setSort((s) => (s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: key === 'name' ? 'asc' : 'desc' }))
  const ariaSort = (key) => (sort.key === key ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined)
  const head = (s, className) => (
    <th scope="col" className={className} aria-sort={ariaSort(s.key)}>
      <button type="button" className="mc-sort" onClick={() => sortBy(s.key)}>
        {s.label}
        {sort.key === s.key ? (sort.dir === 'asc' ? ' ▴' : ' ▾') : ''}
      </button>
    </th>
  )
  const filters = REGISTER_FILTERS.filter((f) => f.id === 'all' || counts[f.id] > 0)
  return (
    <div className="mc-col" data-testid="accounts-tab">
      <div className="mc-tools">
        <div className="mc-tools" role="group" aria-label="Show accounts">
          <div className="mc-seg">
            {filters
              .filter((f) => f.id !== 'stale')
              .map((f) => (
                <button key={f.id} type="button" aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}>
                  {f.label} <span>{counts[f.id]}</span>
                </button>
              ))}
          </div>
          {filters
            .filter((f) => f.id === 'stale')
            .map((f) => (
              <button key={f.id} type="button" className="mc-chip is-warn" aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}>
                {f.label} <span>{counts[f.id]}</span>
              </button>
            ))}
        </div>
        <input type="search" className="mc-search" placeholder="Search accounts" aria-label="Search accounts" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>
      <section className="mc-card is-flush" aria-label="All accounts">
        {shown.length === 0 ? (
          <p className="mc-sub mc-pad" data-testid="register-none">
            No accounts match.{' '}
            <button
              type="button"
              className="mc-link"
              onClick={() => {
                setFilter('all')
                setSearch('')
              }}
            >
              Show all
            </button>
          </p>
        ) : (
          <div className="mc-scroll-x">
            <table className="mc-table" data-testid="register">
              <thead>
                <tr>
                  {head(SORTS[0])}
                  <th scope="col">Type</th>
                  {head(SORTS[1], 'mc-n')}
                  <th scope="col">Limit used</th>
                  <th scope="col">Rewards</th>
                  {head(SORTS[2])}
                </tr>
              </thead>
              {groups.map((g) => (
                <tbody key={g.id} data-testid={`account-group-${g.id}`}>
                  <tr className="mc-group" id={`accounts-${g.id}`}>
                    <th scope="rowgroup" colSpan={2}>
                      {g.title}
                    </th>
                    <td className="mc-n">
                      <b>
                        {g.owed && g.subtotal ? '−' : ''}
                        {formatMoney(g.subtotal)}
                      </b>
                    </td>
                    <td colSpan={3} />
                  </tr>
                  {g.rows.map((a) => {
                    const owed = isOwed(a)
                    const stale = a.daysSince != null && a.daysSince > STALE_DAYS
                    const level = usageLevel(a.used ?? 0)
                    return (
                      <tr key={a.id ?? a.name} data-testid="account-row">
                        <th scope="row">
                          {onEdit ? (
                            <button type="button" className="mc-name-btn" onClick={() => onEdit(a)} aria-label={`Change ${a.name}`} data-testid="account-name">
                              {a.name}
                            </button>
                          ) : (
                            <span data-testid="account-name">{a.name}</span>
                          )}
                          {a.name === accounts.cardOfMonth && (
                            <>
                              {' '}
                              <span className="mc-chip is-acc" data-testid="card-of-month">
                                Card of the month
                              </span>
                            </>
                          )}
                          <span className="mc-reg-sub">{a.institution ?? ''}</span>
                        </th>
                        <td>{a.type ?? ''}</td>
                        <td className={`mc-n ${owed && a.balance ? 'mc-neg' : ''}`}>{a.balance == null ? (owed ? formatMoney(0) : '—') : `${owed && a.balance ? '−' : ''}${formatMoney(a.balance)}`}</td>
                        <td>
                          {a.limit != null ? (
                            <span className="mc-used">
                              <span className={`mc-bar ${level === 'over' ? 'is-neg' : level === 'near' ? 'is-warn' : ''}`} aria-hidden="true">
                                <i style={{ width: `${clamp(a.used ?? 0)}%` }} />
                              </span>
                              {a.used ?? 0}% of {whole(a.limit)}
                            </span>
                          ) : (
                            <span className="mc-muted">–</span>
                          )}
                        </td>
                        <td>{rewardsText(a.rewards) || <span className="mc-muted">–</span>}</td>
                        <td title={a.updated ?? undefined}>
                          <span className={stale ? 'mc-chip is-warn is-stale' : ''} data-testid="account-updated">
                            {daysAgo(a.daysSince)}
                          </span>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              ))}
              <tfoot>
                <tr>
                  <th scope="row" colSpan={2} data-testid="register-foot">
                    {everything ? (
                      <>
                        Net worth{' '}
                        <span className="mc-sub">
                          {whole(t.own)} own − {whole(t.owe)} owe
                        </span>
                      </>
                    ) : (
                      <span className="mc-sub">
                        Showing {shown.length} of {list.length} accounts
                      </span>
                    )}
                  </th>
                  <td className="mc-n" data-testid="register-total">
                    {everything ? money(t.net) : ''}
                  </td>
                  <td colSpan={3} />
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}

function NetWorthDesk({ accounts, netWorth, budget, today, accountActions, updated, refresh, notices, onEdit }) {
  const [mode, setMode] = useState('summary') // 'summary' | 'list'
  const [checking, setChecking] = useState(false)
  const [adding, setAdding] = useState(false)
  const [picked, setRange] = useState(null)
  const range = picked ?? ((netWorth?.history ?? []).length > 12 ? 'year' : 'all')
  const [more, setMore] = useState(false)
  const f = netWorthFigures(accounts, netWorth, today)
  const open = (budget.accounts?.list ?? []).filter((a) => !a.closed)
  const age = accountActions ? balancesAge(budget, today) : null
  const stale = Boolean(accountActions) && open.length > 0 && (age == null || age > CHECK_IN_DAYS)
  const history = netWorth?.history ?? []
  const shownHistory = history.slice(-(RANGES.find((r) => r.id === range)?.n ?? 12))
  const story = netWorth ? netWorthStory(netWorth) : []
  const kinds = netWorth && (netWorth.assetItems?.length > 0 || netWorth.liabilityItems?.length > 0)
  const have = accounts ? sideRows(accounts, false) : []
  const owe = accounts ? sideRows(accounts, true) : []
  const hasMore = story.length > 2 || kinds

  return (
    <>
      <DeskHead crumb="Money" title="Net worth" updated={updated}>
        {!checking && accounts && (
          <div className="mc-seg" role="group" aria-label="Show">
            <button type="button" aria-pressed={mode === 'summary'} onClick={() => setMode('summary')}>
              Summary
            </button>
            <button type="button" aria-pressed={mode === 'list'} onClick={() => setMode('list')}>
              List
            </button>
          </div>
        )}
        {accountActions && (
          <span style={{ display: 'contents' }} data-testid="balances-bar">
            <button type="button" className="mc-btn" onClick={() => setAdding(true)}>
              Add account
            </button>
            {open.length > 0 && !checking && (
              <button type="button" className="mc-btn is-primary" onClick={() => setChecking(true)}>
                Check in balances
              </button>
            )}
          </span>
        )}
        {refresh}
      </DeskHead>
      {notices}
      {checking ? (
        <CheckInPage
          budget={budget}
          today={today}
          onClose={() => setChecking(false)}
          onSave={(values) => {
            accountActions.checkIn(values)
            setChecking(false)
          }}
        />
      ) : (
        <>
          {stale && (
            <div className="mc-note is-warn" data-testid="balances-stale">
              <span>
                Balances are <b>{age == null ? 'not checked in yet' : `${age} days old`}</b>. A check-in takes about a minute.
              </span>
              <button type="button" className="mc-btn is-small" onClick={() => setChecking(true)}>
                Check in
              </button>
            </div>
          )}
          {mode === 'list' && accounts ? (
            <>
              {f.net != null && (
                <section className="mc-card">
                  <NetWorthFigures f={f} accounts={accounts}>
                    {f.own != null && f.owe != null && f.own + f.owe > 0 && (
                      <div className="mc-have-owe" aria-hidden="true">
                        <div className="mc-have-owe-labels">
                          <span>
                            You have <b className="mc-num">{whole(f.own)}</b>
                          </span>
                          <span>
                            You owe <b className="mc-num">{whole(f.owe)}</b>
                          </span>
                        </div>
                        <div className="mc-have-owe-bar">
                          <i style={{ flexGrow: f.own }} />
                          <i style={{ flexGrow: f.owe }} />
                        </div>
                      </div>
                    )}
                  </NetWorthFigures>
                </section>
              )}
              <AccountRegister accounts={accounts} onEdit={onEdit} />
            </>
          ) : (
            <>
              <section className="mc-card" data-testid="networth-tab">
                {f.net != null && (
                  <NetWorthFigures f={f} accounts={accounts}>
                    {history.length > 6 && (
                      <div className="mc-seg" role="group" aria-label="Chart range">
                        {RANGES.filter((r) => r.id !== 'year' || history.length > 12).map((r) => (
                          <button key={r.id} type="button" aria-pressed={range === r.id} onClick={() => setRange(r.id)}>
                            {r.label}
                          </button>
                        ))}
                      </div>
                    )}
                  </NetWorthFigures>
                )}
                {!netWorth ? (
                  <Missing what="net worth" />
                ) : (
                  <>
                    <GapChart history={shownHistory} crossing={gapCrossing(history)} height={260} />
                    <p className="mc-sub">
                      Latest on the chart: own <span data-testid="stat-assets">{whole(netWorth.assets)}</span> · owe <span data-testid="stat-liabilities">{whole(netWorth.liabilities)}</span> · net worth{' '}
                      <span className={netWorth.netWorth < 0 ? 'mc-neg' : ''} data-testid="stat-net-worth">
                        {money(netWorth.netWorth)}
                      </span>
                    </p>
                    {story.length > 0 && (
                      <div className="mc-story" data-testid="networth-story">
                        {story.slice(0, more ? story.length : 2).map((line) => (
                          <p key={line}>{line}</p>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </section>
              {accounts ? (
                <div className="mc-g2">
                  <SideList title="What you have" total={f.own} rows={have.slice(0, SIDE_ROWS)} tone="own" onEdit={onEdit} more={have.length - SIDE_ROWS} onMore={() => setMode('list')} />
                  <SideList title="What you owe" total={f.owe} rows={owe.slice(0, SIDE_ROWS)} tone="owe" onEdit={onEdit} more={owe.length - SIDE_ROWS} onMore={() => setMode('list')} />
                </div>
              ) : (
                <DeskMissing what="account" />
              )}
              {history.length > 0 && <MonthHistory history={history} />}
              {more && kinds && (
                <div className="mc-g2">
                  <KindBreakdown title="What you own, by kind" items={netWorth.assetItems} sum={netWorth.assets} testId="assets-list" tone="own" />
                  <KindBreakdown title="What you owe, by kind" items={netWorth.liabilityItems} sum={netWorth.liabilities} testId="liabilities-list" tone="owe" />
                </div>
              )}
              {hasMore && (
                <div className="mc-more-row">
                  <button type="button" className="mc-link" onClick={() => setMore(!more)} aria-expanded={more} data-testid="networth-more">
                    {more ? 'Show less' : 'Show more'}
                  </button>
                </div>
              )}
            </>
          )}
        </>
      )}
      {adding && <AccountForm onClose={() => setAdding(false)} onSave={(fields) => accountActions.add(fields)} />}
    </>
  )
}

function NetWorthTab({ netWorth }) {
  const narrow = useNarrowScreen()
  if (!netWorth) return <Missing what="net worth" />
  if (narrow) return <PhoneNetWorth netWorth={netWorth} />
  const h = netWorth.history
  const last = h.at(-1)
  const story = netWorthStory(netWorth)
  const was = firstRatio(h)
  const net = netWorth.netWorth
  return (
    <div data-testid="networth-tab">
      <div className="of-gap-head">
        <div>
          <p className="bl-eyebrow">{last ? `Net worth · ${last.month}` : 'Net worth'}</p>
          <h2 className="of-gap-title">
            You own <span data-testid="stat-assets">{whole(netWorth.assets)}</span> and owe{' '}
            <span className="bl-neg" data-testid="stat-liabilities">
              {whole(netWorth.liabilities)}
            </span>
            .<br />
            The gap,{' '}
            <span className={`of-gap-value ${net < 0 ? 'is-neg' : ''}`} data-testid="stat-net-worth">
              {money(net)}
            </span>
            , is your net worth.
          </h2>
        </div>
        {netWorth.ratio != null && (
          <div className="bl-card of-gap-ratio">
            <div data-testid="stat-ratio">
              <p className="bl-eyebrow">Debt to assets</p>
              <p className="of-gap-ratio-value">{netWorth.ratio}%</p>
            </div>
            {was && (
              <p className="bl-muted" data-testid="ratio-was">
                was {was.ratio}% in {was.month.replace(/\s+\d{4}$/, '')}
              </p>
            )}
          </div>
        )}
      </div>
      {story.length > 0 && (
        <section className="bl-card of-story" aria-label="In plain English" data-testid="networth-story">
          {story.map((line) => (
            <p key={line}>{line}</p>
          ))}
        </section>
      )}
      <section className="bl-card of-gap-card" aria-labelledby="nw-gap-title">
        <h2 className="of-card-title" id="nw-gap-title">
          Own and owe, month by month
        </h2>
        <GapChart history={h} crossing={gapCrossing(h)} />
      </section>
      <div className="of-two">
        <Breakdown title="What you own" items={netWorth.assetItems} sum={netWorth.assets} testId="assets-list" tone="own" />
        <Breakdown title="What you owe" items={netWorth.liabilityItems} sum={netWorth.liabilities} testId="liabilities-list" tone="owe" />
      </div>
      {h.length > 0 && (
        <section className="bl-card of-months" aria-labelledby="nw-months-title">
          <h2 className="of-card-title" id="nw-months-title">
            Month by month
          </h2>
          <div className="table-scroll">
            <table className="of-table" data-testid="networth-months">
              <thead>
                <tr>
                  <th scope="col">Month-end</th>
                  <th scope="col" className="num">
                    Own
                  </th>
                  <th scope="col" className="num">
                    Owe
                  </th>
                  <th scope="col" className="num">
                    Net worth
                  </th>
                  <th scope="col" className="num">
                    Change
                  </th>
                </tr>
              </thead>
              <tbody>
                {[...h].reverse().map((m) => (
                  <tr key={m.month}>
                    <td>{m.month}</td>
                    <td className="num muted">{whole(m.assets)}</td>
                    <td className="num muted">{whole(m.liabilities)}</td>
                    <td className="num">
                      <b>{money(m.netWorth)}</b>
                    </td>
                    <td className={`num ${m.change == null ? '' : m.change < 0 ? 'bl-neg' : 'bl-pos'}`}>{m.change == null ? '' : signed(m.change)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  )
}

// ---------- Debt ----------

/** The falling balance, a bar a month (grouped when there are many), worked out from each debt. */
function PayoffBars({ plan }) {
  const step = Math.max(1, Math.ceil(plan.months.length / 36))
  const bars = plan.months.filter((_, i) => i % step === 0)
  const top = plan.months[0].total
  const firstGone = plan.paidOff[0]
  const end = plan.months.at(-1)
  return (
    <figure className="of-payoff" data-testid="payoff-chart">
      <div
        className="of-payoff-bars"
        role="img"
        aria-label={`Estimated balance still owed: ${formatMoney(top, { whole: true })} in ${plan.months[0].label}, paid off in ${end.label}.${
          plan.paidOff.length > 1 ? ` ${plan.paidOff.map((p) => `${p.name} gone ${p.label}`).join(', ')}.` : ''
        }`}
      >
        {bars.map((m) => (
          <span key={m.label} title={`${m.label}: ${formatMoney(m.total, { whole: true })}`} className={firstGone && plan.months.indexOf(m) > firstGone.month ? 'is-after' : ''} style={{ height: `${Math.max(2, (m.total / top) * 100)}%` }} />
        ))}
      </div>
      <figcaption>
        <span>{plan.months[0].label}</span>
        {plan.paidOff.length > 1 && (
          <span>
            {firstGone.label} {firstGone.name.toLowerCase()} gone
          </span>
        )}
        <span>{end.label}</span>
      </figcaption>
      <p className="of-payoff-note">Estimated from each debt&apos;s balance, rate and payment</p>
    </figure>
  )
}

function DebtTab({ debt, today, plans = null, actions = null }) {
  const [editing, setEditing] = useState(null)
  const narrow = useNarrowScreen()
  if (!debt) return <Missing what="debt" />
  const s = debt.summary
  const plan = debtPayoff(debt, today)
  const form = editing && (
    <DebtForm
      loan={editing === 'new' ? null : (plans?.debt.loans ?? []).find((l) => l.id === editing.id) ?? null}
      today={today}
      onSave={(f) => actions.saveLoan(editing === 'new' ? null : editing.id, f)}
      onDelete={editing === 'new' ? null : () => actions.deleteLoan(editing.id)}
      onClose={() => setEditing(null)}
    />
  )
  if (narrow)
    return (
      <div data-testid="debt-tab">
        <PhoneDebt debt={debt} actions={actions} onAdd={() => setEditing('new')} onEdit={setEditing} />
        {form}
      </div>
    )
  const sub = [
    s.monthsLeft && `${s.monthsLeft} months`,
    s.strategy && `Strategy: ${s.strategy}`,
    s.extraPayment != null && `Extra payment: ${formatMoney(s.extraPayment)} a month`,
    s.projectionStarts && `Projection starts ${s.projectionStarts}`,
  ].filter(Boolean)

  return (
    <div data-testid="debt-tab">
      <Hero
        eyebrow="Debt-free in"
        value={s.debtFreeDate ?? '—'}
        valueTestId="stat-debt-free"
        sub={sub.join(' · ') || null}
        subTestId="debt-settings"
        facts={[
          { label: 'Left to pay', value: money(s.totalDebt), testId: 'stat-total-debt' },
          { label: 'A month', value: money(s.monthlyPayment), testId: 'stat-monthly' },
          { label: 'Interest still to pay', value: money(s.projectedInterest), testId: 'stat-interest' },
        ]}
        aside={plan && <PayoffBars plan={plan} />}
      />
      {actions && <DebtControls debt={debt} onPlan={actions.setDebtPlan} />}
      {actions && (
        <div className="ac-bar">
          <button type="button" className="button button-ghost" onClick={() => setEditing('new')} data-testid="debt-add">
            ＋ Add a debt
          </button>
        </div>
      )}
      {form}

      {debt.debts.length === 0 ? (
        <p className="bl-muted">{actions ? 'No loans with a balance. Nice!' : 'No debts listed. Nice!'}</p>
      ) : (
        <div className="of-cards of-debt-grid">
          {debt.debts.map((d) => (
            <section key={d.id ?? d.name} className="bl-card of-card" data-testid="debt-card" aria-label={d.name}>
              <div className="of-card-top">
                <div className="of-card-name">
                  {d.priority != null && <span className="of-pay-no">Pay #{d.priority}</span>}
                  <span className="of-name">{d.name}</span>
                </div>
                {d.apr != null && <span className="bl-muted">{d.apr}% interest</span>}
              </div>
              <p className="of-card-big">{money(d.balance)}</p>
              {(d.lender || d.type) && <p className="of-sub">{[d.lender, d.type].filter(Boolean).join(' · ')}</p>}
              <dl className="of-facts">
                <Fact label="A month" value={`${money(d.payment)}${d.extra ? ` (incl. ${formatMoney(d.extra)} extra)` : ''}`} />
                {d.payoffDate && <Fact label="Paid off" value={`${d.payoffDate}${d.months ? ` · ${d.months} ${d.months === '1' ? 'month' : 'months'}` : ''}`} />}
                {d.interest != null && <Fact label="Interest left" value={money(d.interest)} />}
              </dl>
              {d.notes && <p className="of-note">{d.notes}</p>}
              {actions && (
                <button type="button" className="text-button mp-edit" onClick={() => setEditing(d)} aria-label={`Change ${d.name}`}>
                  {d.apr == null || d.minimum == null ? 'Add rate & minimum' : 'Change balance, rate & minimum'}
                </button>
              )}
            </section>
          ))}
          {debt.milestones.length > 0 && (
            <section className="bl-card" aria-labelledby="milestones-title">
              <h2 className="of-card-title" id="milestones-title">
                Milestones
              </h2>
              <ol className="of-milestones" data-testid="milestones">
                {debt.milestones.map((m, i) => {
                  const done = !m.movesTo || /debt-free/i.test(m.movesTo)
                  return (
                    <li key={`${m.loan}-${i}`} className={done ? 'is-final' : ''} data-testid="milestone">
                      <span className="of-ms-when">{m.when ?? '—'}</span>
                      <div>
                        <b>{m.loan} paid off</b>
                        <span>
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
      )}
    </div>
  )
}

// ---------- Savings ----------

const sumOf = (list, field) => {
  const have = list.filter((a) => a[field] != null)
  return have.length ? have.reduce((c, a) => c + Math.round(a[field] * 100), 0) / 100 : null
}

/** A bar split into what was there in January (navy), what you added (gold) and interest (green). */
function SplitBar({ parts, label, big }) {
  const sum = parts.start + parts.added + parts.interest
  if (!(sum > 0)) return <span className={`of-split ${big ? 'is-big' : ''}`} aria-hidden="true" />
  return (
    <span className={`of-split ${big ? 'is-big' : ''}`} role="img" aria-label={label}>
      {['start', 'added', 'interest'].map((k) =>
        parts[k] > 0 ? <span key={k} className={`is-${k}`} style={{ flexGrow: parts[k] }} /> : null,
      )}
    </span>
  )
}

function SavingsTab({ savings }) {
  if (!savings) return <Missing what="savings" />
  // Step 81: just the accounts and their balances, biggest first.
  const list = [...savings.accounts].sort((a, b) => (b.balance ?? 0) - (a.balance ?? 0))
  const total = savings.total ?? sumOf(savings.accounts, 'balance') ?? 0
  return (
    <div data-testid="savings-tab">
      <section className="bl-card of-sv-simple" aria-label="Savings">
        <div className="of-sv-simple-head">
          <p className="bl-eyebrow">
            Savings · {list.length} {list.length === 1 ? 'account' : 'accounts'}
          </p>
          <p className="of-sv-total" data-testid="stat-total-savings">
            {money(total)}
          </p>
        </div>
        <ul className="of-sv-list">
          {list.map((a) => (
            <li key={a.name} data-testid="savings-row">
              <span className="of-sv-badge" aria-hidden="true">
                {a.name.trim().charAt(0).toUpperCase()}
              </span>
              <span className="of-sv-name">
                {a.name}
                {a.goal && a.goal !== a.name && <small>for {a.goal}</small>}
              </span>
              <span className="of-sv-amount">
                <b className="of-sv-bal">{a.balance != null ? money(a.balance) : '—'}</b>
                {total > 0 && a.balance > 0 && <small>{Math.round((a.balance / total) * 100)}% of savings</small>}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}

// ---------- Goals ----------


/** One goal on the board: what's saved, a bar in its status colour, and its dates and amounts. */
function GoalCard({ g, onEdit, onAddMoney }) {
  const pct = g.pct
  return (
    <li className={`bl-card of-goal-card is-${g.state}`} data-testid="goal-card">
      {onEdit ? (
        <button type="button" className="of-goal-name mp-name" onClick={onEdit} aria-label={`Change ${g.name}`}>
          {g.name}
        </button>
      ) : (
        <b className="of-goal-name">{g.name}</b>
      )}
      <span className="of-goal-acct bl-muted">{g.account || 'No account linked'}</span>
      <p className="of-goal-amt">
        <span className="of-goal-saved">{whole(g.current ?? 0)}</span>
        <span className="bl-muted">of {whole(g.target)}</span>
      </p>
      <span
        className="of-goal-bar"
        role={pct != null ? 'progressbar' : undefined}
        aria-valuenow={pct ?? undefined}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={`${g.name} progress`}
      >
        <span style={{ width: `${clamp(pct ?? 0)}%` }} />
      </span>
      <div className="of-goal-facts">
        {g.state === 'reached' ? (
          <span className="bl-muted">Reached{g.notes ? ` · ${g.notes}` : ''}</span>
        ) : g.state === 'not-funded' ? (
          <>
            {g.needed != null && (
              <span>
                Needs <b>{whole(g.needed)}</b> a month{g.targetDate ? ` to make ${g.targetDate}` : ''}
              </span>
            )}
            <span className="bl-muted">Nothing going in yet</span>
          </>
        ) : (
          <>
            {(g.targetDate || g.estimate) && (
              <span>
                {g.targetDate ? `Target ${g.targetDate}` : ''}
                {g.targetDate && g.estimate ? ' · ' : ''}
                {g.estimate && (
                  <>
                    est. <b className={g.state === 'behind' ? 'bl-neg' : 'bl-pos'}>{g.estimate}</b>
                  </>
                )}
              </span>
            )}
            {(g.monthly != null || g.needed != null) && (
              <span className="bl-muted">
                {g.monthly != null ? `${whole(g.monthly)} a month in` : ''}
                {g.monthly != null && g.needed != null ? ' · ' : ''}
                {g.needed != null ? `needs ${whole(g.needed)}` : ''}
              </span>
            )}
          </>
        )}
        {g.notes && g.state !== 'reached' && <span className="bl-muted">{g.notes}</span>}
      </div>
      {onAddMoney && g.manual && (
        <button type="button" className="text-button mp-edit" onClick={onAddMoney} aria-label={`Add money to ${g.name}`}>
          ＋ Add money
        </button>
      )}
    </li>
  )
}

function GoalsTab({ goals, actions = null, today, accounts = [] }) {
  const [editing, setEditing] = useState(null) // a goal, or 'new'
  const [adding, setAdding] = useState(null)
  const narrow = useNarrowScreen()
  if (!goals && !actions) return <Missing what="goals" />
  goals = goals ?? { items: [], target: 0, saved: 0 }
  const board = goalBoard(goals)
  const n = goals.items.length
  const forms = (
    <>
      {editing && (
        <GoalForm
          goal={editing === 'new' ? null : editing}
          accounts={accounts}
          today={today}
          onSave={(f) => actions.saveGoal(editing === 'new' ? null : editing.id, f)}
          onDelete={() => actions.deleteGoal(editing.id)}
          onClose={() => setEditing(null)}
        />
      )}
      {adding && <AddMoneyForm goal={adding} onSave={(n) => actions.addToGoal(adding.id, n)} onClose={() => setAdding(null)} />}
    </>
  )
  if (narrow)
    return (
      <div data-testid="goals-tab">
        <PhoneGoals
          goals={goals}
          board={board}
          actions={actions}
          onAdd={() => setEditing('new')}
          onEdit={actions ? setEditing : null}
          onAddMoney={actions ? setAdding : null}
        />
        {forms}
      </div>
    )
  return (
    <div data-testid="goals-tab">
      <div className="of-board-head">
        <div>
          <p className="bl-eyebrow">Goals · {n}</p>
          <p className="of-board-title" data-testid="stat-goals-saved">
            {whole(goals.saved ?? 0)} saved of {whole(goals.target ?? 0)}
          </p>
        </div>
        {actions ? (
          <button type="button" className="button button-primary" onClick={() => setEditing('new')}>
            ＋ Add a goal
          </button>
        ) : (
          <p className="bl-muted">Grouped by the Status column in your sheet</p>
        )}
      </div>
      {forms}
      <div className="of-board" data-testid="goals-board">
        {board.map((c) => (
          <section key={c.state} className={`of-board-col is-${c.state}`} aria-labelledby={`goals-col-${c.state}`} data-testid={`goals-col-${c.state}`}>
            <h2 className="of-board-col-head" id={`goals-col-${c.state}`}>
              <span>{c.title}</span>
              <span className="of-board-count" aria-label={`${c.goals.length} ${c.goals.length === 1 ? 'goal' : 'goals'}`}>
                {c.goals.length}
              </span>
            </h2>
            {c.goals.length === 0 ? (
              <p className="bl-muted of-board-none">None</p>
            ) : (
              <ul className="of-board-list">
                {c.goals.map((g) => (
                  <GoalCard key={g.id ?? g.name} g={g} onEdit={actions ? () => setEditing(g) : null} onAddMoney={actions ? () => setAdding(g) : null} />
                ))}
              </ul>
            )}
          </section>
        ))}
      </div>
    </div>
  )
}

// ---------- Investments ----------

const formatShares = (n) => n.toLocaleString(undefined, { maximumFractionDigits: 4 })

const INVEST_COLORS = 6 // colours cycle after this many accounts

function InvestmentsTab({ investments, actions = null }) {
  const { rows, total, added } = investmentRows(investments, todayKey())
  const [open, setOpen] = useState(() => new Set()) // every account starts folded
  const [editing, setEditing] = useState(null) // an account row
  const [holding, setHolding] = useState(null) // { row, holding }
  if (!investments) return <Missing what="investment" />
  const toggle = (name) =>
    setOpen((was) => {
      const next = new Set(was)
      if (next.has(name)) next.delete(name)
      else next.add(name)
      return next
    })
  return (
    <div data-testid="investments-tab">
      <section className="bl-card of-inv" aria-label="Investments and retirement">
        <div className="of-inv-head">
          <div>
            <p className="bl-eyebrow">Investments &amp; retirement</p>
            <p className="of-inv-total" data-testid="stat-investments">
              {money(total)}
            </p>
          </div>
          <p className="bl-muted of-inv-sub" data-testid="stat-investments-added">
            {added != null ? `${added < 0 ? '−' : '+'}${whole(Math.abs(added))} added this year · ` : ''}
            {actions ? 'balances from your check-in' : 'balances you type in'}
          </p>
        </div>
        {rows.length > 1 && total > 0 && (
          <span className="of-inv-bar" aria-hidden="true">
            {rows.map((r, i) =>
              r.balance > 0 ? <span key={r.name} className={`is-c${i % INVEST_COLORS}`} style={{ flexGrow: r.balance }} /> : null,
            )}
          </span>
        )}
        {editing && <InvestForm account={editing} onSave={(f) => actions.setInvestDetails(editing.id, f)} onClose={() => setEditing(null)} />}
        {holding && (
          <HoldingForm
            holding={holding.holding}
            accountName={holding.row.name}
            onSave={(f) => actions.saveHolding(holding.holding?.id ?? null, { ...f, accountId: holding.row.id })}
            onDelete={() => actions.deleteHolding(holding.holding.id)}
            onClose={() => setHolding(null)}
          />
        )}
        {rows.length === 0 ? (
          <p className="bl-muted">{actions ? 'No investment accounts yet. Add one on the Accounts tab.' : 'No investment accounts listed yet.'}</p>
        ) : (
          <ul className="of-inv-list">
            {rows.map((r, i) => {
              const isOpen = open.has(r.name)
              const panel = `inv-${i}`
              return (
                <li key={r.name} className={`of-inv-row ${isOpen ? 'is-open' : ''}`} data-testid="investment-row">
                  <button type="button" className="of-inv-toggle" aria-expanded={isOpen} aria-controls={panel} onClick={() => toggle(r.name)}>
                    <span className="of-inv-caret" aria-hidden="true">
                      {isOpen ? '▾' : '▸'}
                    </span>
                    <i className={`of-inv-key is-c${i % INVEST_COLORS}`} aria-hidden="true" />
                    <span className="of-inv-name">
                      <b>{r.name}</b>
                      <span className="bl-muted">
                        {[r.institution, r.updated && `updated ${r.updated}`].filter(Boolean).map((t, n) => (
                          <span key={n} className={n === 1 && r.stale ? 'of-inv-stale' : undefined}>
                            {n ? ' · ' : ''}
                            {t}
                          </span>
                        ))}
                      </span>
                    </span>
                    <span className="of-inv-share">{r.share != null && rows.length > 1 ? `${r.share}%` : ''}</span>
                    <b className="of-inv-bal">{money(r.balance)}</b>
                  </button>
                  {isOpen && (
                    <div className="of-inv-panel" id={panel} data-testid="investment-panel">
                      <dl className="of-inv-facts">
                        <div>
                          <dt>Type</dt>
                          <dd>{r.type || '—'}</dd>
                        </div>
                        <div>
                          <dt>Added this year</dt>
                          <dd>
                            <b>{r.contributions != null ? `${r.contributions < 0 ? '−' : '+'}${money(Math.abs(r.contributions))}` : '—'}</b>
                          </dd>
                        </div>
                        <div>
                          <dt>Notes</dt>
                          <dd>{r.notes || '—'}</dd>
                        </div>
                      </dl>
                      {r.holdings.length === 0 ? (
                        <p className="bl-muted of-inv-none">No holdings listed</p>
                      ) : (
                        <table className="of-table of-holdings" aria-label={`What ${r.name} holds`}>
                          <thead>
                            <tr>
                              <th scope="col">Ticker</th>
                              <th scope="col">Fund</th>
                              <th scope="col" className="num">
                                Shares
                              </th>
                            </tr>
                          </thead>
                          <tbody>
                            {r.holdings.map((h) => (
                              <tr key={h.id ?? `${h.ticker}-${h.name}`} data-testid="holding">
                                <td className="holding-ticker">
                                  {actions ? (
                                    <button type="button" className="text-button" onClick={() => setHolding({ row: r, holding: h })} aria-label={`Change ${h.ticker || h.name}`}>
                                      {h.ticker || '—'}
                                    </button>
                                  ) : (
                                    h.ticker || '—'
                                  )}
                                </td>
                                <td className="holding-name">{h.name || '—'}</td>
                                <td className="num">{h.shares != null ? formatShares(h.shares) : '—'}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      )}
                      {actions && (
                        <div className="mp-inv-actions">
                          <button type="button" className="text-button mp-edit" onClick={() => setHolding({ row: r, holding: null })}>
                            ＋ Add holding
                          </button>
                          <button type="button" className="text-button mp-edit" onClick={() => setEditing(r)} aria-label={`Put in this year for ${r.name}`}>
                            Put in this year &amp; notes
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </section>
    </div>
  )
}

// ---------- Goals (Meridian) ----------

function savingsFigures(savings, goals) {
  const accounts = savings?.accounts ?? []
  const total = savings ? (savings.total ?? sumOf(accounts, 'balance') ?? 0) : null
  const items = (goals?.items ?? []).map((g) => ({ ...g, state: goalState(g), pct: goalPercent(g) }))
  const target = goals?.target ?? items.reduce((n, g) => n + (g.target ?? 0), 0)
  const saved = goals?.saved ?? items.reduce((n, g) => n + (g.current ?? 0), 0)
  return {
    total,
    count: accounts.length,
    items,
    target,
    saved,
    pct: target ? Math.round((saved / target) * 100) : null,
    reached: items.filter((g) => g.state === 'reached').length,
    look: items.filter((g) => g.state === 'behind' || g.state === 'not-funded').length,
  }
}

const GOAL_CHIP = {
  reached: ['Reached', 'is-pos'],
  'on-track': ['On pace', 'is-pos'],
  behind: ['Behind', 'is-warn'],
  'not-funded': ['Not started', ''],
}
const GOAL_BAR = { reached: 'is-pos', 'on-track': 'is-pos', behind: 'is-warn', 'not-funded': 'is-mut' }

/** A goal's date as words: the spreadsheet's "06/01/2027" reads "Jun 1, 2027"; anything else is left as it is. */
const goalDay = (text) => {
  const [, m, d, y] = String(text ?? '').match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/) ?? []
  return y ? new Date(Number(y), m - 1, Number(d), 12).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : text
}

/** A goal's pace in words, from the figures it already has (what goes in, what it needs, when it lands). */
function GoalPace({ g }) {
  if (g.state === 'reached') return <p className="mc-goal-pace">Reached.{g.notes ? ` ${g.notes}` : ''}</p>
  return (
    <p className="mc-goal-pace">
      {g.state === 'not-funded' ? 'Nothing going in yet. ' : g.monthly != null ? (
        <>
          Adding <b>{whole(g.monthly)}</b> a month.{' '}
        </>
      ) : null}
      {g.needed != null && (
        <>
          <b>{whole(g.needed)}</b> a month {g.state === 'on-track' ? 'is what it takes' : `gets it there${g.targetDate ? ` by ${goalDay(g.targetDate)}` : ' on time'}`}.{' '}
        </>
      )}
      {g.estimate && g.state !== 'not-funded' && <>At this pace it lands {g.estimate}.</>}
    </p>
  )
}

function GoalsDesk({ savings, goals, actions, today, accounts, updated, refresh, notices }) {
  const [editing, setEditing] = useState(null) // a goal, or 'new'
  const [adding, setAdding] = useState(null)
  const f = savingsFigures(savings, goals)
  const n = f.items.length
  const savingsList = savings ? [...savings.accounts].sort((a, b) => (b.balance ?? 0) - (a.balance ?? 0)) : []
  return (
    <>
      <DeskHead title="Goals" updated={updated}>
        {actions && (
          <button type="button" className="mc-btn is-primary" onClick={() => setEditing('new')}>
            New goal
          </button>
        )}
        {refresh}
      </DeskHead>
      {notices}
      {(f.total != null || n > 0) && (
        <p className="mc-lead" data-testid="sg-headline">
          {n > 0 ? (
            <>
              <b data-testid="stat-goals-saved">
                {whole(f.saved)} saved of {whole(f.target)}
              </b>{' '}
              across {n} {n === 1 ? 'goal' : 'goals'}
              {f.pct != null ? `, ${f.pct}% of the way` : ''}.{' '}
              <span data-testid="sg-goals">
                {f.reached} of {n} reached; {f.look ? `${f.look} ${f.look === 1 ? 'needs' : 'need'} a look` : 'none need a look'}.
              </span>
            </>
          ) : (
            'No goals yet. '
          )}
          {f.total != null && (
            <>
              {' '}
              <span data-testid="sg-savings">
                <b>{money(f.total)}</b> sits in {f.count} savings {f.count === 1 ? 'account' : 'accounts'}.
              </span>
            </>
          )}
        </p>
      )}
      <section data-testid="goals-tab" aria-label="Goals">
        {!goals && !actions ? (
          <DeskMissing what="goals" />
        ) : n === 0 ? (
          <div className="mc-card mc-empty">
            <h2>No goals yet</h2>
            <p>A goal is an amount to reach, with a date if you have one. It can follow a savings account or be filled by hand.</p>
            {actions && (
              <button type="button" className="mc-btn is-primary" onClick={() => setEditing('new')}>
                New goal
              </button>
            )}
          </div>
        ) : (
          <ul className="mc-g3" data-testid="goals-table">
            {f.items.map((g) => {
              const [chip, tone] = GOAL_CHIP[g.state] ?? [g.state, '']
              return (
                <li key={g.id ?? g.name} className={`mc-card mc-goal is-${g.state}`} data-testid="goal-row">
                  <div className="mc-goal-top">
                    <h2>
                      {actions ? (
                        <button type="button" className="mc-name-btn" onClick={() => setEditing(g)} aria-label={`Change ${g.name}`}>
                          {g.name}
                        </button>
                      ) : (
                        g.name
                      )}
                    </h2>
                    <span className={`mc-chip ${tone}`}>{chip}</span>
                  </div>
                  <p className="mc-goal-amt">
                    <span className="mc-big">{whole(g.current ?? 0)}</span>
                    <span className="mc-sub">of {whole(g.target)}</span>
                  </p>
                  {g.pct != null && (
                    <span className={`mc-bar is-thick ${GOAL_BAR[g.state] ?? ''}`} role="progressbar" aria-valuenow={g.pct} aria-valuemin={0} aria-valuemax={100} aria-label={`${g.name} progress`}>
                      <i style={{ width: `${clamp(g.pct)}%` }} />
                    </span>
                  )}
                  <p className="mc-goal-meta">
                    <span>{g.pct != null ? `${g.pct}%` : ''}</span>
                    <span>{g.targetDate ? `by ${goalDay(g.targetDate)}` : ''}</span>
                  </p>
                  <GoalPace g={g} />
                  <p className="mc-sub">
                    {g.account ? `Follows ${g.account}` : g.manual ? 'Filled by hand' : 'No account linked'}
                    {g.notes && g.state !== 'reached' ? ` · ${g.notes}` : ''}
                  </p>
                  {actions && (
                    <div className="mc-goal-actions">
                      {g.manual && (
                        <button type="button" className="mc-btn is-wide" onClick={() => setAdding(g)} aria-label={`Add money to ${g.name}`}>
                          Add money
                        </button>
                      )}
                      <button type="button" className="mc-link" onClick={() => setEditing(g)}>
                        Edit goal
                      </button>
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </section>
      <section className="mc-card" data-testid="savings-tab" aria-labelledby="sg-acc-title">
        <div className="mc-card-head">
          <h2 id="sg-acc-title">Savings accounts</h2>
          <span className="mc-sub">Where the cash sits</span>
          {savings && (
            <b className="mc-num mc-more" data-testid="stat-total-savings">
              {money(f.total)}
            </b>
          )}
        </div>
        {!savings ? (
          <Missing what="savings" />
        ) : savingsList.length === 0 ? (
          <p className="mc-sub">No savings accounts listed.</p>
        ) : (
          <>
            {f.total > 0 && savingsList.length > 1 && (
              <div className="mc-stack" aria-hidden="true">
                {savingsList.map((a, i) => (a.balance > 0 ? <i key={a.name} className={`mc-c${i % SHADES}`} style={{ flexGrow: a.balance }} /> : null))}
              </div>
            )}
            <ul>
              {savingsList.map((a, i) => (
                <li key={a.name} className="mc-sv-row" data-testid="savings-row">
                  <span className={`mc-sw mc-c${i % SHADES}`} aria-hidden="true" />
                  <span className="of-sv-name">
                    {a.name}
                    {a.goal && a.goal !== a.name && <small>for {a.goal}</small>}
                  </span>
                  <span className="of-sv-amount">
                    <b className="of-sv-bal">{a.balance != null ? money(a.balance) : '—'}</b>
                    {f.total > 0 && a.balance > 0 && <small>{Math.round((a.balance / f.total) * 100)}% of savings</small>}
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
      {editing && (
        <GoalForm
          goal={editing === 'new' ? null : editing}
          accounts={accounts}
          today={today}
          onSave={(fields) => actions.saveGoal(editing === 'new' ? null : editing.id, fields)}
          onDelete={() => actions.deleteGoal(editing.id)}
          onClose={() => setEditing(null)}
        />
      )}
      {adding && <AddMoneyForm goal={adding} onSave={(amount) => actions.addToGoal(adding.id, amount)} onClose={() => setAdding(null)} />}
    </>
  )
}

// ---------- Debt (Meridian) ----------

/** The balance still owed, month by month until it is gone: one falling line, a dot where each debt is paid off. */
function PayoffCurve({ plan }) {
  const W = 1000
  const H = 190
  const n = plan.months.length
  const top = plan.months[0].total
  const end = plan.months.at(-1)
  const x = (i) => (i / n) * W
  const y = (v) => 6 + (1 - v / top) * (H - 8)
  const line = [...plan.months.map((m, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(m.total).toFixed(1)}`), `L${W},${y(0).toFixed(1)}`].join(' ')
  // A mark where each debt is paid off, left out when it would sit on top of the one before it or the end.
  const marks = []
  for (const p of plan.paidOff.slice(0, -1)) {
    const at = ((p.month + 1) / n) * 100
    const prev = marks.at(-1)
    // Past the middle the words sit to the left of the mark, so they never run into "Debt-free".
    const flip = at > 55
    if (at > 88 || at - (prev?.at ?? 0) < (flip && !prev?.flip ? 44 : 22)) continue
    marks.push({ at, flip, top: (y(plan.months[p.month + 1]?.total ?? 0) / H) * 100, name: p.name, label: p.label })
  }
  return (
    <figure className="mc-curve" data-testid="payoff-chart">
      <div className="mc-curve-plot">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          preserveAspectRatio="none"
          role="img"
          aria-label={`Estimated balance still owed: ${formatMoney(top, { whole: true })} in ${plan.months[0].label}, paid off in ${end.label}.${
            plan.paidOff.length > 1 ? ` ${plan.paidOff.map((p) => `${p.name} gone ${p.label}`).join(', ')}.` : ''
          }`}
        >
          <path className="mc-curve-area" d={`${line} L0,${y(0).toFixed(1)} Z`} />
          <path className="mc-curve-line" d={line} vectorEffect="non-scaling-stroke" />
          <line className="mc-curve-base" x1="0" x2={W} y1={H - 1} y2={H - 1} vectorEffect="non-scaling-stroke" />
        </svg>
        {marks.map((m) => (
          <i key={m.name} className="mc-curve-dot" style={{ left: `${m.at}%`, top: `${m.top}%` }} aria-hidden="true" />
        ))}
        <i className="mc-curve-dot is-end" style={{ left: '100%', top: `${(y(0) / H) * 100}%` }} aria-hidden="true" />
      </div>
      <div className="mc-curve-marks" aria-hidden="true">
        <span className="mc-curve-mark" style={{ left: 0 }}>
          <b className="mc-num">{formatMoney(top, { whole: true })}</b>
          <span>{plan.months[0].label}</span>
        </span>
        {marks.map((m) => (
          <span key={m.name} className={`mc-curve-mark is-mid ${m.flip ? 'is-flip' : ''}`} style={{ left: `${m.at}%` }} data-testid="payoff-mark">
            <b>{m.name} paid off</b>
            <span>{m.label}</span>
          </span>
        ))}
        <span className="mc-curve-mark is-end" style={{ left: '100%' }}>
          <b>Debt-free</b>
          <span>{end.label}</span>
        </span>
      </div>
      <figcaption className="mc-curve-note">Estimated from each debt&apos;s balance, rate and payment</figcaption>
    </figure>
  )
}

function DebtDesk({ debt, today, plans, actions, updated, refresh, notices }) {
  const [editing, setEditing] = useState(null)
  const s = debt?.summary ?? {}
  const plan = debt && debtPayoff(debt, today)
  const list = debt?.debts ?? []
  const months = s.monthsLeft ?? (plan ? plan.months.length - 1 : null)
  const settings = [s.strategy && `Strategy: ${s.strategy}`, s.extraPayment != null && `Extra payment: ${formatMoney(s.extraPayment)} a month`, s.projectionStarts && `Projection starts ${s.projectionStarts}`].filter(Boolean)
  const last = list.at(-1)
  return (
    <div className="mc-col" data-testid="debt-tab">
      <DeskHead title="Debt" updated={updated}>
        {actions && (
          <button type="button" className="mc-btn" onClick={() => setEditing('new')} data-testid="debt-add">
            Add debt
          </button>
        )}
        {refresh}
      </DeskHead>
      {notices}
      {!debt ? (
        <DeskMissing what="debt" />
      ) : (
        <>
          <section className="mc-card">
            <div data-testid="debt-headline">
              {list.length === 0 ? (
                <p className="mc-huge">No debt</p>
              ) : (
                <>
                  <p className="mc-label">Debt-free by</p>
                  <p className="mc-huge" data-testid="stat-debt-free">
                    {s.debtFreeDate ?? '—'}
                  </p>
                </>
              )}
            </div>
            {list.length === 0 ? (
              <p className="mc-sub">{actions ? 'No loans with a balance. Nice!' : 'No debts listed. Nice!'}</p>
            ) : (
              <p className="mc-sub" data-testid="debt-settings">
                {[months != null && `${months} months to go${list.length > 1 && last ? `; ${last.name} is the last one standing` : ''}`, ...settings].filter(Boolean).join(' · ')}
              </p>
            )}
            {plan && <PayoffCurve plan={plan} />}
          </section>
          <section className="mc-stats" data-testid="debt-strip" aria-label="Debt at a glance">
            <div className="mc-stat">
              <span className="mc-label">Owed</span>
              <b className="mc-mid" data-testid="stat-total-debt">
                {money(s.totalDebt)}
              </b>
              <span className="mc-sub">
                {list.length} {list.length === 1 ? 'debt' : 'debts'}
              </span>
            </div>
            <div className="mc-stat">
              <span className="mc-label">Paying each month</span>
              <b className="mc-mid" data-testid="stat-monthly">
                {money(s.monthlyPayment)}
              </b>
              <span className="mc-sub">{s.extraPayment ? `incl. ${formatMoney(s.extraPayment)} extra` : 'minimums, no extra'}</span>
            </div>
            <div className="mc-stat">
              <span className="mc-label">Interest still to pay</span>
              <b className="mc-mid" data-testid="stat-interest">
                {money(s.projectedInterest)}
              </b>
              <span className="mc-sub">until debt-free</span>
            </div>
            <div className="mc-stat">
              <span className="mc-label">Months to go</span>
              <b className="mc-mid" data-testid="stat-months">
                {months ?? '—'}
              </b>
              <span className="mc-sub">{actions ? 'highest interest first' : s.strategy ? `strategy: ${s.strategy}` : 'payoff order below'}</span>
            </div>
          </section>
          <div className="mc-g2">
            <section className="mc-card" data-testid="debt-order" aria-labelledby="db-order-title">
              <div className="mc-card-head">
                <h2 id="db-order-title">Payoff order</h2>
                <span className="mc-sub">{actions ? 'Highest interest first; ties: highest balance' : 'The order from your spreadsheet'}</span>
              </div>
              {list.length === 0 ? (
                <p className="mc-sub">Nothing to pay off.</p>
              ) : (
                <ol className="mc-list">
                  {list.map((d, i) => (
                    <li key={d.id ?? d.name} className="mc-li is-debt" data-testid="debt-card">
                      <span className="mc-order-no">{d.priority ?? i + 1}</span>
                      <div className="mc-li-text">
                        {actions ? (
                          <button type="button" className="mc-name-btn mc-t" onClick={() => setEditing(d)} aria-label={`Change ${d.name}`} data-testid="debt-name">
                            {d.name}
                          </button>
                        ) : (
                          <span className="mc-t" data-testid="debt-name">
                            {d.name}
                          </span>
                        )}
                        <span className="mc-s">
                          {[
                            d.apr != null ? `${d.apr}%` : null,
                            d.payment != null && `${money(d.payment)} a month${d.extra ? ` (incl. ${formatMoney(d.extra)} extra)` : ''}`,
                            [d.lender, d.type].filter(Boolean).join(' · '),
                            d.interest != null && `${money(d.interest)} interest left`,
                            d.notes,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </span>
                        {actions && (d.apr == null || d.minimum == null) && (
                          <button type="button" className="mc-link" onClick={() => setEditing(d)}>
                            Add rate and minimum
                          </button>
                        )}
                      </div>
                      <div className="mc-r">
                        <span className="mc-num">{money(d.balance)}</span>
                        <span className="mc-s">{d.payoffDate ? `${d.payoffDate}${d.months ? ` · ${d.months} ${d.months === '1' ? 'month' : 'months'}` : ''}` : '—'}</span>
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </section>
            <div className="mc-col">
              {actions && (
                <section className="mc-card is-soft mc-whatif" aria-labelledby="db-extra-title">
                  <h2 className="mc-h2" id="db-extra-title">
                    What if you paid a little extra?
                  </h2>
                  <DebtControls debt={debt} onPlan={actions.setDebtPlan} />
                </section>
              )}
              {debt.milestones.length > 0 && (
                <section className="mc-card" aria-labelledby="milestones-title">
                  <h2 className="mc-h2" id="milestones-title">
                    Milestones
                  </h2>
                  <ol className="mc-ms" data-testid="milestones">
                    {debt.milestones.map((m, i) => {
                      const done = !m.movesTo || /debt-free/i.test(m.movesTo)
                      return (
                        <li key={`${m.loan}-${i}`} className={done ? 'is-final' : ''} data-testid="milestone">
                          <span className="mc-ms-when">{m.when ?? '—'}</span>
                          <div>
                            <b>{m.loan} paid off</b>
                            <span>{done ? 'Debt-free!' : `${money(m.amount)} a month moves to ${m.movesTo}${m.newPayment != null ? ` (${formatMoney(m.newPayment)} a month in total)` : ''}`}</span>
                          </div>
                        </li>
                      )
                    })}
                  </ol>
                </section>
              )}
            </div>
          </div>
        </>
      )}
      {editing && (
        <DebtForm
          loan={editing === 'new' ? null : (plans?.debt.loans ?? []).find((l) => l.id === editing.id) ?? null}
          today={today}
          onSave={(f) => actions.saveLoan(editing === 'new' ? null : editing.id, f)}
          onDelete={editing === 'new' ? null : () => actions.deleteLoan(editing.id)}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  )
}

// ---------- Investments (Meridian) ----------

function InvestmentsDesk({ investments, actions, today, updated, refresh, notices }) {
  const { rows, total, added } = investmentRows(investments, today)
  const [open, setOpen] = useState(() => new Set(rows.slice(0, 1).map((r) => r.name))) // the first account starts open
  const [editing, setEditing] = useState(null) // an account row
  const [holding, setHolding] = useState(null) // { row, holding }
  const latest = rows.reduce((best, r) => (r.daysSince != null && (best == null || r.daysSince < best.daysSince) ? r : best), null)
  const stale = rows.filter((r) => r.stale).length
  const holdingsCount = rows.reduce((n, r) => n + r.holdings.length, 0)
  const toggle = (name) =>
    setOpen((was) => {
      const next = new Set(was)
      if (next.has(name)) next.delete(name)
      else next.add(name)
      return next
    })
  const allOpen = rows.length > 0 && rows.every((r) => open.has(r.name))
  return (
    <div className="mc-col" data-testid="investments-tab">
      <DeskHead title="Investments" updated={updated}>
        {refresh}
      </DeskHead>
      {notices}
      {!investments ? (
        <DeskMissing what="investment" />
      ) : (
        <div className="mc-split">
          <section className="mc-card" aria-label="Accounts and holdings">
            <div className="mc-inv-head">
              <div>
                <p className="mc-label">Invested</p>
                <p className="mc-big" data-testid="stat-investments">
                  {money(total)}
                </p>
                <p className="mc-sub" data-testid="in-strip">
                  {added != null && (
                    <>
                      <span className={added < 0 ? 'mc-neg' : 'mc-pos'} data-testid="stat-investments-added">
                        {signedWhole(added)}
                      </span>{' '}
                      put in this year ·{' '}
                    </>
                  )}
                  {holdingsCount} {holdingsCount === 1 ? 'holding' : 'holdings'} in {rows.length} {rows.length === 1 ? 'account' : 'accounts'}
                </p>
              </div>
              {rows.length > 1 && (
                <button type="button" className="mc-link" onClick={() => setOpen(allOpen ? new Set() : new Set(rows.map((r) => r.name)))}>
                  {allOpen ? 'Close all' : 'Open all'}
                </button>
              )}
            </div>
            {rows.length > 0 && total > 0 && (
              <div data-testid="in-mix">
                <div className="mc-stack" aria-hidden="true">
                  {rows.map((r, i) => (r.balance > 0 ? <i key={r.name} className={`mc-c${i % SHADES}`} style={{ flexGrow: r.balance }} /> : null))}
                </div>
                <ul className="mc-legend" style={{ marginTop: 12 }}>
                  {rows.map((r, i) => (
                    <li key={r.name}>
                      <span className={`mc-sw mc-c${i % SHADES}`} aria-hidden="true" />
                      {r.name} {r.share != null ? `${r.share}%` : '—'}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {rows.length === 0 ? (
              <p className="mc-sub">{actions ? 'No investment accounts yet. Add one on Net worth, under Accounts.' : 'No investment accounts listed yet.'}</p>
            ) : (
              <ul>
                {rows.map((r, i) => {
                  const isOpen = open.has(r.name)
                  const panel = `inv-${i}`
                  return (
                    <li key={r.name} className="mc-acc" data-testid="investment-row">
                      <button type="button" className="mc-acc-toggle" aria-expanded={isOpen} aria-controls={panel} onClick={() => toggle(r.name)}>
                        <span className="mc-acc-caret" aria-hidden="true">
                          ›
                        </span>
                        <span className="mc-li-text">
                          <span className="mc-t">{r.name}</span>
                          <span className="mc-s">
                            {[r.institution, r.type].filter(Boolean).join(' · ')}
                            {r.updated && (
                              <>
                                {r.institution || r.type ? ' · ' : ''}
                                <span className={r.stale ? 'mc-warn' : undefined} data-testid={r.stale ? 'in-stale' : undefined}>
                                  updated {r.updated}
                                </span>
                              </>
                            )}
                          </span>
                        </span>
                        <span className="mc-r">
                          <span className="mc-num">{money(r.balance)}</span>
                          <span className="mc-s">{r.contributions != null ? `${signedWhole(r.contributions)} this year` : r.share != null ? `${r.share}%` : ''}</span>
                        </span>
                      </button>
                      {isOpen && (
                        <div className="mc-acc-panel" id={panel} data-testid="investment-panel">
                          {r.notes && <p className="mc-acc-notes">{r.notes}</p>}
                          {r.holdings.length === 0 ? (
                            <p className="mc-sub mc-hold">No holdings listed</p>
                          ) : (
                            r.holdings.map((h) => (
                              <div key={h.id ?? `${h.ticker}-${h.name}`} className="mc-hold" data-testid="holding">
                                {actions ? (
                                  <button type="button" className="mc-name-btn mc-tag" onClick={() => setHolding({ row: r, holding: h })} aria-label={`Change ${h.ticker || h.name}`}>
                                    {h.ticker || '—'}
                                  </button>
                                ) : (
                                  <span className="mc-tag">{h.ticker || '—'}</span>
                                )}
                                <span className="mc-hold-name">{h.name || ''}</span>
                                <span className="mc-hold-shares">{h.shares != null ? `${formatShares(h.shares)} sh` : '—'}</span>
                              </div>
                            ))
                          )}
                          {actions && (
                            <div className="mc-acc-actions">
                              <button type="button" className="mc-link" onClick={() => setHolding({ row: r, holding: null })} aria-label={`Add holding to ${r.name}`}>
                                + Add a holding
                              </button>
                              <button type="button" className="mc-link" onClick={() => setEditing(r)} aria-label={`Put in this year for ${r.name}`}>
                                Record what you put in this year
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </li>
                  )
                })}
              </ul>
            )}
          </section>
          <div className="mc-col">
            <section className="mc-card" aria-label="How current these are">
              <dl className="mc-facts">
                <div>
                  <dt>Last updated</dt>
                  <dd data-testid="in-last">{latest?.updated ?? '—'}</dd>
                </div>
                <div>
                  <dt>Balances</dt>
                  <dd className={stale ? 'mc-warn' : undefined}>{stale ? `${stale} not updated for a while` : rows.length > 1 ? 'All up to date' : 'Up to date'}</dd>
                </div>
              </dl>
            </section>
            <section className="mc-card is-soft">
              <h2 className="mc-h2">No live prices</h2>
              <p className="mc-sub">
                {actions
                  ? 'Balances change only when you check in on the Accounts tab, so this page is always what you last confirmed.'
                  : 'Balances are the ones typed into your spreadsheet, so this page is always what you last confirmed there.'}
              </p>
            </section>
          </div>
        </div>
      )}
      {editing && <InvestForm account={editing} onSave={(f) => actions.setInvestDetails(editing.id, f)} onClose={() => setEditing(null)} />}
      {holding && (
        <HoldingForm
          holding={holding.holding}
          accountName={holding.row.name}
          onSave={(f) => actions.saveHolding(holding.holding?.id ?? null, { ...f, accountId: holding.row.id })}
          onDelete={() => actions.deleteHolding(holding.holding.id)}
          onClose={() => setHolding(null)}
        />
      )}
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

// ---------- Step 108 (design OP1): the phone's inner pages ----------
// Every page: one number in a plain card, then two-line rows grouped by kind. No tables, tabs or charts.

function PhoneNumCard({ eyebrow, value, valueTestId, sub, children, testId }) {
  return (
    <section className="card of-ph-card" aria-label={eyebrow} data-testid={testId}>
      <span className="phone-eyebrow">{eyebrow}</span>
      <p className="phone-big" data-testid={valueTestId}>
        {value}
      </p>
      {sub && <p className="of-ph-sub">{sub}</p>}
      {children}
    </section>
  )
}

function PhoneAccounts({ accounts, onEdit }) {
  const list = accounts.list
  const t = registerTotals(list)
  const groups = registerGroups(sortAccounts(list, 'order', 'asc', accounts.cardOfMonth))
  return (
    <div data-testid="accounts-tab">
      <PhoneNumCard eyebrow="Net worth" value={money(t.net)} valueTestId="reg-net" sub={`${whole(t.own)} own · ${whole(t.owe)} owe`} />
      {groups.map((g) => (
        <section key={g.id} data-testid={`account-group-${g.id}`} aria-label={g.title}>
          <h2 className="phone-group-title">
            {g.title} · {g.owed && g.subtotal ? '−' : ''}
            {whole(g.subtotal)}
          </h2>
          <ul className="phone-list">
            {g.rows.map((a) => {
              const owed = isOwed(a)
              const stale = a.daysSince != null && a.daysSince > STALE_DAYS
              const sub = [a.limit != null ? `${a.used ?? 0}% of ${whole(a.limit)} used` : a.institution, daysAgo(a.daysSince) !== '—' && `updated ${daysAgo(a.daysSince).toLowerCase()}`]
                .filter(Boolean)
                .join(' · ')
              return (
                <li key={a.id ?? a.name} data-testid="account-row">
                  <PhoneRow
                    title={
                      <>
                        {a.name}
                        {a.name === accounts.cardOfMonth && (
                          <span className="card-of-month" data-testid="card-of-month">
                            Card of the month
                          </span>
                        )}
                      </>
                    }
                    sub={sub || null}
                    subTone={stale ? 'warn' : null}
                    num={a.balance == null ? (owed ? formatMoney(0) : '—') : `${owed && a.balance ? '−' : ''}${formatMoney(a.balance)}`}
                    numTone={owed && a.balance ? 'neg' : null}
                    onClick={onEdit ? () => onEdit(a) : null}
                  />
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </div>
  )
}

const PHONE_MONTHS = 12

function PhoneNetWorth({ netWorth }) {
  const h = netWorth.history
  const last = h.at(-1)
  const story = netWorthStory(netWorth)
  return (
    <div data-testid="networth-tab">
      <PhoneNumCard
        eyebrow={last ? `Net worth · ${last.month}` : 'Net worth'}
        value={money(netWorth.netWorth)}
        valueTestId="stat-net-worth"
        sub={
          <>
            <span data-testid="stat-assets">{whole(netWorth.assets)}</span> own · <span data-testid="stat-liabilities">{whole(netWorth.liabilities)}</span> owe
            {netWorth.ratio != null ? ` · ${netWorth.ratio}% debt to assets` : ''}
          </>
        }
      >
        {story[0] && (
          <p className="of-ph-note" data-testid="networth-story">
            {story[0]}
          </p>
        )}
      </PhoneNumCard>
      {h.length > 0 && (
        <>
          <h2 className="phone-group-title">Month by month</h2>
          <ul className="phone-list" data-testid="networth-months">
            {[...h]
              .reverse()
              .slice(0, PHONE_MONTHS)
              .map((m) => (
                <li key={m.month}>
                  <PhoneRow
                    title={m.month}
                    sub={`${whole(m.assets)} own · ${whole(m.liabilities)} owe`}
                    num={money(m.netWorth)}
                    numSub={m.change == null ? null : signed(m.change)}
                    numTone={m.change == null ? null : m.change < 0 ? 'neg' : 'pos'}
                  />
                </li>
              ))}
          </ul>
          {h.length > PHONE_MONTHS && <p className="phone-note">Earlier months and the chart are on the computer.</p>}
        </>
      )}
    </div>
  )
}

function PhoneDebt({ debt, actions, onAdd, onEdit }) {
  const s = debt.summary
  return (
    <>
      <PhoneNumCard
        eyebrow="Debt-free"
        value={s.debtFreeDate ?? '—'}
        valueTestId="stat-debt-free"
        sub={
          <>
            <span data-testid="stat-total-debt">{money(s.totalDebt)}</span> left
            {s.monthlyPayment != null && (
              <>
                {' · '}
                <span data-testid="stat-monthly">{whole(s.monthlyPayment)}</span> a month
              </>
            )}
            {s.projectedInterest != null && ` · ${whole(s.projectedInterest)} interest left`}
          </>
        }
      />
      {debt.debts.length === 0 ? (
        <p className="phone-note">{actions ? 'No loans with a balance. Nice!' : 'No debts listed. Nice!'}</p>
      ) : (
        <>
          <h2 className="phone-group-title">In the order they get paid</h2>
          <ul className="phone-list" data-testid="debt-list">
            {debt.debts.map((d) => (
              <li key={d.id ?? d.name} data-testid="debt-card" aria-label={d.name}>
                <PhoneRow
                  title={`${d.priority != null ? `${d.priority}. ` : ''}${d.name}`}
                  sub={[d.apr != null ? `${d.apr}%` : actions && 'Add rate & minimum', d.payment != null && `${whole(d.payment)} a month`].filter(Boolean).join(' · ') || null}
                  num={money(d.balance)}
                  numSub={d.payoffDate ?? null}
                  onClick={actions ? () => onEdit(d) : null}
                />
              </li>
            ))}
          </ul>
        </>
      )}
      {actions && (
        <>
          <DebtControls debt={debt} onPlan={actions.setDebtPlan} />
          <button type="button" className="button button-ghost of-ph-add" onClick={onAdd} data-testid="debt-add">
            ＋ Add a debt
          </button>
        </>
      )}
    </>
  )
}

function PhoneGoals({ goals, board, actions, onAdd, onEdit, onAddMoney }) {
  return (
    <>
      <PhoneNumCard
        eyebrow={`Goals · ${goals.items.length}`}
        value={whole(goals.saved ?? 0)}
        sub={`saved of ${whole(goals.target ?? 0)}${goals.percent != null ? ` · ${goals.percent}%` : ''}`}
      >
        {actions && (
          <button type="button" className="button button-primary of-ph-add" onClick={onAdd}>
            ＋ Add a goal
          </button>
        )}
      </PhoneNumCard>
      {board
        .filter((c) => c.goals.length > 0)
        .map((c) => (
          <section key={c.state} data-testid={`goals-col-${c.state}`} aria-label={c.title}>
            <h2 className="phone-group-title">
              {c.title} · {c.goals.length}
            </h2>
            <ul className="phone-list">
              {c.goals.map((g) => (
                <li key={g.id ?? g.name} data-testid="goal-card" className="of-ph-goal">
                  <PhoneRow
                    title={g.name}
                    sub={[`${whole(g.current ?? 0)} of ${whole(g.target)}`, g.targetDate, g.account].filter(Boolean).join(' · ')}
                    num={g.pct != null ? `${g.pct}%` : null}
                    numTone={g.state === 'behind' ? 'neg' : g.state === 'reached' ? 'pos' : null}
                    onClick={onEdit ? () => onEdit(g) : null}
                  />
                  {onAddMoney && g.manual && (
                    <button type="button" className="text-button of-ph-money" onClick={() => onAddMoney(g)} aria-label={`Add money to ${g.name}`}>
                      ＋ Add money
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </section>
        ))}
      {goals.items.length === 0 && <p className="phone-note">No goals yet.</p>}
    </>
  )
}
