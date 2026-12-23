// The Other Financials page and its Dashboard cards. Step 57 redesign, the "Command centre":
// an Overview of tiles, then Accounts, Net worth, Debt, Savings, Goals and Investments tabs.
// Each tab opens with a navy box holding its main number, then cards. Goals are drawn as jars.
// All numbers come from the spreadsheet's Account Balances, Financial Overview, Net Worth Tracker,
// Debt Payoff Planner, Savings Tracker, Financial Goals and Investment Tracker tabs, read-only.

import SheetReconnect from './SheetReconnect'
import { createContext, useContext, useState } from 'react'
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
import { AccountForm, BalancesBar } from './AccountsEdit'
import { dayText, laterRateText, nextDueText } from '../lib/moneyPlans'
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

  return (
    <AppMode.Provider value={sheets.appMode}>
    <div className={`view finance-view bl-view of-view ${narrow ? '' : 'is-wide is-desk'}`}>
      {page === 'networth' && !narrow ? (
        <NetWorthHead accounts={accounts} netWorth={budget.netWorth} budget={budget} today={today} accountActions={accountActions} updated={updated} refresh={refresh} />
      ) : (page === 'savings' || page === 'debt' || page === 'investments') && !narrow ? null : page ? (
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
        narrow ? (
          <InvestmentsTab investments={budget.investments} actions={planActions} />
        ) : (
          <InvestmentsPage investments={budget.investments} actions={planActions} today={today} updated={updated} refresh={refresh} />
        )
      ) : page === 'debt' ? (
        narrow ? (
          <DebtTab debt={budget.debt} today={today} plans={planActions && budget.moneyPlans} actions={planActions} />
        ) : (
          <DebtPage debt={budget.debt} today={today} plans={planActions && budget.moneyPlans} actions={planActions} updated={updated} refresh={refresh} />
        )
      ) : page === 'savings' ? (
        narrow ? (
          <>
            <SavingsTab savings={budget.savings} />
            <GoalsTab goals={budget.goals} actions={planActions} today={today} accounts={goalAccounts} />
          </>
        ) : (
          <SavingsGoalsPage savings={budget.savings} goals={budget.goals} actions={planActions} today={today} accounts={goalAccounts} updated={updated} refresh={refresh} />
        )
      ) : page === 'networth' ? (
        <>
          {narrow && accountActions && <BalancesBar budget={budget} today={today} actions={accountActions} />}
          {narrow ? (
            <>
              {budget.netWorth && <PhoneNetWorth netWorth={budget.netWorth} />}
              {accounts ? <PhoneAccounts accounts={accounts} onEdit={accountActions ? setEditing : null} /> : <Missing what="account" />}
            </>
          ) : (
            <NetWorthPage accounts={accounts} netWorth={budget.netWorth} onEdit={accountActions ? setEditing : null} />
          )}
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
    </AppMode.Provider>
  )
}

const AppMode = createContext(false)
function Missing({ what }) {
  const appMode = useContext(AppMode)
  return (
    <p className="card-text muted" data-testid="finance-missing">
      No {what} numbers yet. {appMode ? 'They show here once you add them in the app.' : 'They show here once the tab has been read from your spreadsheet.'}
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

// ---------- Net worth & accounts (Step 160, NW1): the computer page ----------

const monthName = (key) => new Date(`${key}T12:00:00`).toLocaleDateString('en-US', { month: 'short', year: 'numeric' })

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

function NetWorthHead({ accounts, netWorth, budget, today, accountActions, updated, refresh }) {
  const f = netWorthFigures(accounts, netWorth, today)
  return (
    <>
      <header className="nw-head">
        <div>
          <p className="nw-eyebrow">Wealth · Net worth & accounts</p>
          <h1 data-testid="nw-headline">{f.net == null ? 'Net worth & accounts' : `Net worth ${formatMoney(f.net, { whole: true })}`}</h1>
          <span className="nw-updated" data-testid="finance-updated">
            {updated}
          </span>
        </div>
        <div className="nw-head-right">
          {accountActions && <BalancesBar budget={budget} today={today} actions={accountActions} variant="head" />}
          {refresh}
        </div>
      </header>
      {f.net != null && (
        <section className="nw-strip" data-testid="nw-strip" aria-label="Net worth at a glance">
          <div data-testid="nw-have">
            <span className="nw-label">You have</span>
            <b>{whole(f.own)}</b>
            <small>{accounts ? `${f.count} ${f.count === 1 ? 'account' : 'accounts'}` : 'from your Net Worth Tracker'}</small>
          </div>
          <div data-testid="nw-owe">
            <span className="nw-label">You owe</span>
            <b>{whole(f.owe)}</b>
            <small>cards and loans</small>
          </div>
          <div data-testid="nw-change">
            <span className="nw-label">Change this month</span>
            <b className={f.change < 0 ? 'bl-neg' : ''}>{f.change == null ? '—' : `${f.change < 0 ? '−' : '+'}${formatMoney(Math.abs(f.change), { whole: true })}`}</b>
            <small>{f.prev ? `since ${f.prev.month} month-end` : 'no month-end yet'}</small>
          </div>
          <div data-testid="stat-ratio">
            <span className="nw-label">Debt to assets</span>
            <b>{f.ratio == null ? '—' : `${f.ratio}%`}</b>
            <small>{f.was ? `was ${f.was.ratio}% in ${f.was.month.replace(/\s+\d{4}$/, '')}` : 'what you owe for each $1 you have'}</small>
          </div>
        </section>
      )}
    </>
  )
}

function NetWorthPage({ accounts, netWorth, onEdit }) {
  const h = netWorth?.history ?? []
  const story = netWorth ? netWorthStory(netWorth) : []
  return (
    <>
      <div className="nw-grid">
        <div className="nw-main">{accounts ? <AccountsTab accounts={accounts} onEdit={onEdit} bare /> : <Missing what="account" />}</div>
        <div className="nw-side" data-testid="networth-tab">
          {!netWorth ? (
            <Missing what="net worth" />
          ) : (
            <>
              <section className="bl-card nw-card" aria-labelledby="nw-chart-title">
                <h2 className="nw-card-title" id="nw-chart-title">
                  Net worth, {h.length} {h.length === 1 ? 'month' : 'months'}
                </h2>
                <p className="nw-own-owe">
                  Own <span data-testid="stat-assets">{whole(netWorth.assets)}</span> · owe{' '}
                  <span className="bl-neg" data-testid="stat-liabilities">
                    {whole(netWorth.liabilities)}
                  </span>{' '}
                  · net worth{' '}
                  <span className={netWorth.netWorth < 0 ? 'bl-neg' : ''} data-testid="stat-net-worth">
                    {money(netWorth.netWorth)}
                  </span>
                </p>
                <GapChart history={h} crossing={gapCrossing(h)} />
                {story.length > 0 && (
                  <div className="nw-story" data-testid="networth-story">
                    {story.map((line) => (
                      <p key={line}>{line}</p>
                    ))}
                  </div>
                )}
              </section>
              {h.length > 0 && (
                <section className="bl-card nw-card" aria-labelledby="nw-months-title">
                  <h2 className="nw-card-title" id="nw-months-title">
                    Month-end history
                  </h2>
                  <table className="of-table nw-months" data-testid="networth-months">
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
                </section>
              )}
            </>
          )}
        </div>
      </div>
      {netWorth && (netWorth.assetItems?.length > 0 || netWorth.liabilityItems?.length > 0) && (
        <div className="of-two nw-breakdowns">
          <Breakdown title="What you own" items={netWorth.assetItems} sum={netWorth.assets} testId="assets-list" tone="own" />
          <Breakdown title="What you owe" items={netWorth.liabilityItems} sum={netWorth.liabilities} testId="liabilities-list" tone="owe" />
        </div>
      )}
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
function PayoffBars({ plan, fromSheet = false }) {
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
      <p className="of-payoff-note">{fromSheet ? 'Month by month, from your spreadsheet' : <>Estimated from each debt&apos;s balance, rate and payment</>}</p>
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
        <PhoneDebt debt={debt} today={today} actions={actions} onAdd={() => setEditing('new')} onEdit={setEditing} />
        {form}
      </div>
    )
  const sub = [
    s.monthsLeft && `${s.monthsLeft} months`,
    s.strategy && `Strategy: ${s.strategy}`,
    s.extraPayment != null && `Extra payment: ${formatMoney(s.extraPayment)} a month`,
    s.projectionStarts && `Projection starts ${s.projectionStarts}`,
    s.discountEnds && `Auto debit discount drops ${dayText(s.discountEnds)}`,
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
        aside={plan && <PayoffBars plan={plan} fromSheet={!actions && Boolean(debt.curve)} />}
      />
      {actions && <DebtControls debt={debt} onPlan={actions.setDebtPlan} onTakeSheet={actions.takeSheetDebts} />}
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
                {laterRateText(d, today) && <Fact label="Rate later" value={laterRateText(d, today)} />}
                {nextDueText(d, today) && <Fact label="Next payment due" value={dayText(d.nextDue)} />}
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

// ---------- Debt (Step 162, DB1): the computer page ----------

function DebtPage({ debt, today, plans, actions, updated, refresh }) {
  const [editing, setEditing] = useState(null)
  const s = debt?.summary ?? {}
  const plan = debt && debtPayoff(debt, today)
  const list = debt?.debts ?? []
  const months = s.monthsLeft ?? (plan ? plan.months.length - 1 : null)
  const settings = [
    s.monthsLeft && `${s.monthsLeft} months`,
    s.strategy && `Strategy: ${s.strategy}`,
    s.extraPayment != null && `Extra payment: ${formatMoney(s.extraPayment)} a month`,
    s.projectionStarts && `Projection starts ${s.projectionStarts}`,
    s.discountEnds && `Auto debit discount drops ${dayText(s.discountEnds)}`,
  ].filter(Boolean)
  return (
    <div data-testid="debt-tab">
      <header className="nw-head">
        <div>
          <p className="nw-eyebrow">Wealth · Debt</p>
          <h1 data-testid="debt-headline">
            {debt && list.length === 0 ? (
              'No debt'
            ) : s.debtFreeDate ? (
              <>
                Debt-free by <span data-testid="stat-debt-free">{s.debtFreeDate}</span>
              </>
            ) : (
              'Debt'
            )}
          </h1>
          {settings.length > 0 && (
            <span className="nw-updated" data-testid="debt-settings">
              {settings.join(' · ')}
            </span>
          )}
          <span className="nw-updated" data-testid="finance-updated">
            {updated}
          </span>
        </div>
        <div className="nw-head-right">
          {actions && (
            <button type="button" className="button button-primary" onClick={() => setEditing('new')} data-testid="debt-add">
              ＋ Debt
            </button>
          )}
          {refresh}
        </div>
      </header>
      {!debt ? (
        <Missing what="debt" />
      ) : (
        <>
          <section className="nw-strip" data-testid="debt-strip" aria-label="Debt at a glance">
            <div>
              <span className="nw-label">Owed</span>
              <b data-testid="stat-total-debt">{money(s.totalDebt)}</b>
              <small>
                {list.length} {list.length === 1 ? 'debt' : 'debts'}
              </small>
            </div>
            <div>
              <span className="nw-label">Paying each month</span>
              <b data-testid="stat-monthly">{money(s.monthlyPayment)}</b>
              <small>{s.extraPayment ? `incl. ${formatMoney(s.extraPayment)} extra` : 'minimums, no extra'}</small>
            </div>
            <div>
              <span className="nw-label">Interest still to pay</span>
              <b data-testid="stat-interest">{money(s.projectedInterest)}</b>
              <small>until debt-free</small>
            </div>
            <div>
              <span className="nw-label">Months to go</span>
              <b data-testid="stat-months">{months ?? '—'}</b>
              <small>{actions ? 'highest interest first' : s.strategy ? `strategy: ${s.strategy}` : 'payoff order below'}</small>
            </div>
          </section>
          <div className="nw-grid">
            <div className="nw-main">
              <section className="bl-card db-order" aria-labelledby="db-order-title">
                <div className="db-card-head">
                  <h2 className="nw-card-title" id="db-order-title">
                    Payoff order
                  </h2>
                  <span className="sg-muted">{actions ? 'highest interest first · ties: spreadsheet order' : 'the order from your spreadsheet'}</span>
                </div>
                {list.length === 0 ? (
                  <p className="bl-muted">{actions ? 'No loans with a balance. Nice!' : 'No debts listed. Nice!'}</p>
                ) : (
                  <table className="sg-table db-table">
                    <thead>
                      <tr>
                        <th scope="col">#</th>
                        <th scope="col">Debt</th>
                        <th scope="col" className="num">
                          Rate
                        </th>
                        <th scope="col" className="num">
                          Balance
                        </th>
                        <th scope="col" className="num">
                          A month
                        </th>
                        <th scope="col">Paid off</th>
                        <th scope="col" className="num">
                          Interest left
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {list.map((d, i) => (
                        <tr key={d.id ?? d.name} data-testid="debt-card">
                          <td className="sg-muted">{d.priority ?? i + 1}</td>
                          <th scope="row">
                            {actions ? (
                              <button type="button" className="sg-name" onClick={() => setEditing(d)} aria-label={`Change ${d.name}`}>
                                <span className="of-name">{d.name}</span>
                              </button>
                            ) : (
                              <span className="sg-name of-name">{d.name}</span>
                            )}
                            {(d.lender || d.type) && <small className="sg-detail">{[d.lender, d.type].filter(Boolean).join(' · ')}</small>}
                            {d.notes && <small className="sg-detail">{d.notes}</small>}
                            {nextDueText(d, today) && <small className="sg-detail">{nextDueText(d, today)}</small>}
                          </th>
                          <td className="num">
                            {d.apr != null ? `${d.apr}%` : '—'}
                            {laterRateText(d, today) && <small className="sg-detail db-later">{laterRateText(d, today)}</small>}
                          </td>
                          <td className="num">
                            <b>{money(d.balance)}</b>
                          </td>
                          <td className="num">
                            {money(d.payment)}
                            {d.extra ? <small className="sg-detail">incl. {formatMoney(d.extra)} extra</small> : null}
                          </td>
                          <td className={i === 0 ? 'db-first' : ''}>
                            {d.payoffDate ?? '—'}
                            {d.months && <small className="sg-detail">{`${d.months} ${d.months === '1' ? 'month' : 'months'}`}</small>}
                          </td>
                          <td className="num">{d.interest != null ? money(d.interest) : '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </section>
              {actions && <DebtControls debt={debt} onPlan={actions.setDebtPlan} onTakeSheet={actions.takeSheetDebts} />}
            </div>
            <div className="nw-side">
              {plan && (
                <section className="bl-card" aria-labelledby="db-chart-title">
                  <h2 className="nw-card-title" id="db-chart-title">
                    Balance until debt-free
                  </h2>
                  <PayoffBars plan={plan} fromSheet={!actions && Boolean(debt.curve)} />
                </section>
              )}
              {debt.milestones.length > 0 && (
                <section className="bl-card" aria-labelledby="milestones-title">
                  <h2 className="nw-card-title" id="milestones-title">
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

// ---------- Savings & goals (Step 161, SG1): the computer page ----------

const GOAL_STATUS = { reached: 'reached', 'not-funded': 'nothing going in yet', 'on-track': 'on track', behind: 'behind' }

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

function goalStatusText(g) {
  if (g.state === 'behind') return g.needed != null ? `behind · needs ${whole(g.needed)}/mo` : 'behind'
  return GOAL_STATUS[g.state] ?? g.state
}

function goalDetail(g) {
  if (g.state === 'reached') return g.notes || ''
  const bits = []
  if (g.estimate) bits.push(`est. ${g.estimate}`)
  if (g.monthly) bits.push(`${whole(g.monthly)} a month in`)
  if (g.state === 'not-funded' && g.needed) bits.push(`needs ${whole(g.needed)} a month`)
  if (g.notes) bits.push(g.notes)
  return bits.join(' · ')
}

function SavingsGoalsPage({ savings, goals, actions, today, accounts, updated, refresh }) {
  const [editing, setEditing] = useState(null) // a goal, or 'new'
  const [adding, setAdding] = useState(null)
  const f = savingsFigures(savings, goals)
  const head =
    f.total == null && !f.items.length
      ? 'Savings & goals'
      : [f.total != null && `${whole(f.total)} saved`, f.pct != null && f.items.length > 0 && `${f.pct}% of your goals`].filter(Boolean).join(' · ')
  return (
    <>
      <header className="nw-head">
        <div>
          <p className="nw-eyebrow">Wealth · Savings & goals</p>
          <h1 data-testid="sg-headline">{head}</h1>
          <span className="nw-updated" data-testid="finance-updated">
            {updated}
          </span>
        </div>
        <div className="nw-head-right">
          {actions && (
            <button type="button" className="button button-primary" onClick={() => setEditing('new')}>
              ＋ Goal
            </button>
          )}
          {refresh}
        </div>
      </header>
      {(f.total != null || f.items.length > 0) && (
        <section className="nw-strip sg-strip" data-testid="sg-strip" aria-label="Savings at a glance">
          <div data-testid="sg-savings">
            <span className="nw-label">In savings</span>
            <b>{f.total == null ? '—' : money(f.total)}</b>
            <small>
              {f.count} {f.count === 1 ? 'account' : 'accounts'}
            </small>
          </div>
          <div data-testid="sg-goals">
            <span className="nw-label">Goals</span>
            <b>
              {f.reached} of {f.items.length} reached
            </b>
            <small>{f.look ? `${f.look} ${f.look === 1 ? 'needs' : 'need'} a look` : 'none need a look'}</small>
          </div>
          <div>
            <span className="nw-label">Goal total</span>
            <b data-testid="stat-goals-saved">
              {whole(f.saved)} saved of {whole(f.target)}
            </b>
            <small>{f.pct == null ? 'no targets yet' : `${f.pct}% of the way`}</small>
          </div>
        </section>
      )}
      <div className="nw-grid">
        <div className="nw-main">
          <section className="bl-card sg-goals" data-testid="goals-tab" aria-labelledby="sg-goals-title">
            <h2 className="nw-card-title" id="sg-goals-title">
              Goals
            </h2>
            {!goals && !actions ? (
              <Missing what="goals" />
            ) : f.items.length === 0 ? (
              <p className="bl-muted">No goals yet.</p>
            ) : (
              <table className="sg-table" data-testid="goals-table">
                <thead>
                  <tr>
                    <th scope="col">Goal</th>
                    <th scope="col">Follows</th>
                    <th scope="col">Progress</th>
                    <th scope="col" className="num">
                      Saved
                    </th>
                    <th scope="col">By</th>
                    <th scope="col">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {f.items.map((g) => {
                    const detail = goalDetail(g)
                    return (
                      <tr key={g.id ?? g.name} className={`is-${g.state}`} data-testid="goal-row">
                        <th scope="row">
                          {actions ? (
                            <button type="button" className="sg-name" onClick={() => setEditing(g)} aria-label={`Change ${g.name}`}>
                              {g.name}
                            </button>
                          ) : (
                            <span className="sg-name">{g.name}</span>
                          )}
                        </th>
                        <td className="sg-muted">{g.account || (g.manual ? 'by hand' : 'no account linked')}{g.sharedWith?.length > 0 && <span className="goal-shared"> · shared with {g.sharedWith.join(', ')}</span>}</td>
                        <td>
                          {g.pct != null && (
                            <span className={`sg-bar is-${g.state}`} role="progressbar" aria-valuenow={g.pct} aria-valuemin={0} aria-valuemax={100} aria-label={`${g.name} progress`}>
                              <span style={{ width: `${clamp(g.pct)}%` }} />
                            </span>
                          )}
                        </td>
                        <td className="num">
                          <b>{whole(g.current ?? 0)}</b> <span className="sg-muted">of {whole(g.target)}</span>
                        </td>
                        <td className="sg-muted">{g.targetDate ?? ''}</td>
                        <td>
                          <span className={`sg-status is-${g.state}`}>{goalStatusText(g)}</span>
                          {detail && <small className="sg-detail">{detail}</small>}
                          {actions && g.manual && (
                            <button type="button" className="text-button sg-add" onClick={() => setAdding(g)} aria-label={`Add money to ${g.name}`}>
                              ＋ Add money
                            </button>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            )}
          </section>
        </div>
        <div className="nw-side">
          <section className="bl-card sg-accounts" data-testid="savings-tab" aria-labelledby="sg-acc-title">
            <h2 className="nw-card-title" id="sg-acc-title">
              Savings accounts
            </h2>
            {!savings ? (
              <Missing what="savings" />
            ) : (
              <>
                <ul className="sg-acc-list">
                  {[...savings.accounts]
                    .sort((a, b) => (b.balance ?? 0) - (a.balance ?? 0))
                    .map((a) => (
                      <li key={a.name} data-testid="savings-row">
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
                <p className="sg-total">
                  <span>Total</span>
                  <b data-testid="stat-total-savings">{money(f.total)}</b>
                </p>
              </>
            )}
          </section>
        </div>
      </div>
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
      {adding && <AddMoneyForm goal={adding} onSave={(n) => actions.addToGoal(adding.id, n)} onClose={() => setAdding(null)} />}
    </>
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
      <span className="of-goal-acct bl-muted">{g.account || 'No account linked'}{g.sharedWith?.length > 0 && ` · shared with ${g.sharedWith.join(', ')}`}</span>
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

// ---------- Investments (Step 163, IN1): the computer page ----------

function InvestmentsPage({ investments, actions, today, updated, refresh }) {
  const { rows, total, added } = investmentRows(investments, today)
  const [editing, setEditing] = useState(null) // an account row
  const [holding, setHolding] = useState(null) // { row, holding }
  const latest = rows.reduce((best, r) => (r.daysSince != null && (best == null || r.daysSince < best.daysSince) ? r : best), null)
  const stale = rows.filter((r) => r.stale).length
  const holdingsCount = rows.reduce((n, r) => n + r.holdings.length, 0)
  const sign = (n) => `${n < 0 ? '−' : '+'}${whole(Math.abs(n))}`
  return (
    <div data-testid="investments-tab">
      <header className="nw-head">
        <div>
          <p className="nw-eyebrow">Wealth · Investments</p>
          <h1 data-testid="in-headline">{investments ? `${whole(total)} invested` : 'Investments'}</h1>
          <span className="nw-updated" data-testid="finance-updated">
            {updated}
          </span>
        </div>
        <div className="nw-head-right">{refresh}</div>
      </header>
      {!investments ? (
        <Missing what="investment" />
      ) : (
        <>
          <section className="nw-strip" data-testid="in-strip" aria-label="Investments at a glance">
            <div>
              <span className="nw-label">Invested</span>
              <b data-testid="stat-investments">{money(total)}</b>
              <small>
                {rows.length} {rows.length === 1 ? 'account' : 'accounts'}
              </small>
            </div>
            <div>
              <span className="nw-label">Added this year</span>
              <b data-testid="stat-investments-added">{added == null ? '—' : sign(added)}</b>
              <small>{actions ? 'balances from your check-in' : 'balances you type in'}</small>
            </div>
            <div>
              <span className="nw-label">Holdings</span>
              <b>{holdingsCount}</b>
              <small>funds and stocks listed</small>
            </div>
            <div>
              <span className="nw-label">Last updated</span>
              <b data-testid="in-last">{latest?.updated ?? '—'}</b>
              <small className={stale ? 'of-inv-stale' : undefined}>{stale ? `${stale} not updated for a while` : rows.length > 1 ? 'all accounts up to date' : 'up to date'}</small>
            </div>
          </section>
          <div className="nw-grid">
            <div className="nw-main">
              <section className="bl-card" aria-labelledby="in-table-title">
                <h2 className="nw-card-title" id="in-table-title">
                  Accounts and holdings
                </h2>
                {rows.length === 0 ? (
                  <p className="bl-muted">{actions ? 'No investment accounts yet. Add one on Net worth & accounts.' : 'No investment accounts listed yet.'}</p>
                ) : (
                  <table className="sg-table in-table">
                    <thead>
                      <tr>
                        <th scope="col">Account / holding</th>
                        <th scope="col" className="num">
                          Shares
                        </th>
                        <th scope="col" className="num">
                          Added this year
                        </th>
                        <th scope="col" className="num">
                          Balance
                        </th>
                        <th scope="col" className="num">
                          Share
                        </th>
                      </tr>
                    </thead>
                    {rows.map((r, i) => (
                      <tbody key={r.name} className="in-group">
                        <tr className="in-account" data-testid="investment-row">
                          <th scope="row">
                            <span className="in-acc-name">
                              <i className={`of-inv-key is-c${i % INVEST_COLORS}`} aria-hidden="true" />
                              {actions ? (
                                <button type="button" className="sg-name" onClick={() => setEditing(r)} aria-label={`Put in this year for ${r.name}`}>
                                  {r.name}
                                </button>
                              ) : (
                                <span className="sg-name">{r.name}</span>
                              )}
                            </span>
                            <small className="sg-detail">
                              {[r.institution, r.type].filter(Boolean).join(' · ')}
                              {r.updated && (
                                <span className={r.stale ? 'of-inv-stale' : undefined}>
                                  {r.institution || r.type ? ' · ' : ''}updated {r.updated}
                                </span>
                              )}
                            </small>
                            {r.notes && <small className="sg-detail">{r.notes}</small>}
                          </th>
                          <td />
                          <td className="num">{r.contributions != null ? sign(r.contributions) : '—'}</td>
                          <td className="num">
                            <b>{money(r.balance)}</b>
                          </td>
                          <td className="num sg-muted">{r.share != null ? `${r.share}%` : ''}</td>
                        </tr>
                        {r.holdings.map((h) => (
                          <tr key={h.id ?? `${h.ticker}-${h.name}`} className="in-holding" data-testid="holding">
                            <th scope="row">
                              {actions ? (
                                <button type="button" className="sg-name in-ticker" onClick={() => setHolding({ row: r, holding: h })} aria-label={`Change ${h.ticker || h.name}`}>
                                  {h.ticker || '—'}
                                </button>
                              ) : (
                                <b className="in-ticker">{h.ticker || '—'}</b>
                              )}{' '}
                              <span className="sg-muted">{h.name || ''}</span>
                            </th>
                            <td className="num">{h.shares != null ? formatShares(h.shares) : '—'}</td>
                            <td colSpan={3} />
                          </tr>
                        ))}
                        {actions && (
                          <tr className="in-holding in-add">
                            <td colSpan={5}>
                              <button type="button" className="text-button" onClick={() => setHolding({ row: r, holding: null })} aria-label={`Add holding to ${r.name}`}>
                                ＋ Holding
                              </button>
                            </td>
                          </tr>
                        )}
                      </tbody>
                    ))}
                  </table>
                )}
                <p className="sg-detail in-note">Balances come from {actions ? 'your check-ins' : 'your spreadsheet'}; no live prices.</p>
              </section>
            </div>
            <div className="nw-side">
              {rows.length > 0 && total > 0 && (
                <section className="bl-card" aria-labelledby="in-mix-title" data-testid="in-mix">
                  <h2 className="nw-card-title" id="in-mix-title">
                    Mix
                  </h2>
                  <span className="of-inv-bar" aria-hidden="true">
                    {rows.map((r, i) => (r.balance > 0 ? <span key={r.name} className={`is-c${i % INVEST_COLORS}`} style={{ flexGrow: r.balance }} /> : null))}
                  </span>
                  <ul className="sg-acc-list">
                    {rows.map((r, i) => (
                      <li key={r.name}>
                        <span className="in-acc-name">
                          <i className={`of-inv-key is-c${i % INVEST_COLORS}`} aria-hidden="true" />
                          {r.name}
                        </span>
                        <span>{r.share != null ? `${r.share}%` : '—'}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </div>
          </div>
        </>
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

function PhoneDebt({ debt, today, actions, onAdd, onEdit }) {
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
          <ul className="phone-list db-phone-list" data-testid="debt-list">
            {debt.debts.map((d) => (
              <li key={d.id ?? d.name} data-testid="debt-card" aria-label={d.name}>
                <PhoneRow
                  title={`${d.priority != null ? `${d.priority}. ` : ''}${d.name}`}
                  sub={[d.apr != null ? `${d.apr}%` : actions && 'Add rate & minimum', d.payment != null && `${whole(d.payment)} a month`, laterRateText(d, today), nextDueText(d, today)].filter(Boolean).join(' · ') || null}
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
          <DebtControls debt={debt} onPlan={actions.setDebtPlan} onTakeSheet={actions.takeSheetDebts} />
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
