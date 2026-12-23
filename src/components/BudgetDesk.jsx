// The computer Budget page for one month (Meridian).
// Resting view (mockup P-Budget-B): one big "left to spend" figure with a pace sentence, then the
// everyday categories as bars with the most pressing first (over, no plan, near the limit, the rest).
// Clicking a category opens its panel beside the list (mockup P-Budget-C): its plan, last month and
// this month's transactions. Bills & fixed costs is one line that opens into the checklist.
// The header, month picker, "Edit plan" state and the quiet links live in Budget.jsx (BudgetView).

import { useEffect, useState } from 'react'
import { budgetMonth } from '../lib/budget'
import { budgetHeadline, envelopes, fixedCosts, monthPosition, monthSpending, notPlanned, spendingPace, worthKnowing } from '../lib/budgetDesk'
import { money, monthName } from '../lib/dashMoney'
import { fromDateKey } from '../lib/dates'
import { parseAmount } from '../lib/money'
import { byTrouble } from '../lib/moneyViews'
import { ChevronIcon, CloseIcon } from './Icons'

const dayLabel = (key) => {
  const d = fromDateKey(key)
  return `${d.toLocaleDateString('en-US', { weekday: 'short' })} ${d.getDate()}`
}
const shortDate = (key) => fromDateKey(key).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
const longDay = (key) => fromDateKey(key).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
const TAGS = { ok: 'On track', near: 'Near limit', over: 'Over', untouched: 'Untouched', unbudgeted: 'No plan' }
const lower = (s) => (s ?? '').toLowerCase()
const PANEL_ROWS = 6

// ---------- The figure at the top ----------

/** The answer first: what is left, a day's money, one bar for the whole plan, and how the pace compares. */
function Hero({ m, head, pos, note }) {
  const name = monthName(m.month)
  const pace = spendingPace(head, pos)
  if (!(head.planned > 0))
    return (
      <section className="ma-bud-hero" aria-label={`${name} at a glance`} data-testid="budget-hero">
        <p className="ma-label">Nothing planned for {name}</p>
        <p className="ma-sub">
          {head.spent > 0 ? `${money(head.spent, true)} spent so far. ` : ''}Use Edit plan to give each category an amount, or plan one below.
        </p>
      </section>
    )
  const over = head.left < 0
  const share = Math.max(0, Math.min(1, head.spent / head.planned))
  const gone = pos.total ? Math.round((pos.day / pos.total) * 100) : 0
  const perDay = head.perDay != null && pos.when !== 'past'
  return (
    <section className="ma-bud-hero" aria-label={`${name} at a glance`} data-testid="budget-hero">
      <p className="ma-label">{over ? `Over plan in ${name}` : pos.when === 'past' ? `Left over in ${name}` : `Left to spend in ${name}`}</p>
      <p className="ma-bud-answer">
        <span className={`ma-bud-big ${over ? 'is-neg' : ''}`} data-testid="stat-remaining">
          {money(Math.abs(head.left), true)}
        </span>
        {perDay && (
          <span className="ma-bud-perday" data-testid="budget-per-day">
            about <b>{money(head.perDay, true)}</b> a day for {head.daysLeft} {head.daysLeft === 1 ? 'day' : 'days'}
            {head.billsLeft > 0 ? ', after bills' : ''}
          </span>
        )}
      </p>
      <div className={`ma-bar is-thick ${over ? 'is-over' : ''}`} role="img" aria-label={`${Math.round((head.spent / head.planned) * 100)}% of the plan spent`}>
        <i style={{ width: `${Math.round(share * 100)}%` }} />
      </div>
      <p className="ma-bud-facts">
        <span>
          Spent{pos.when === 'current' ? ' so far' : ''}: {money(head.spent, true)} of {money(head.planned, true)}
        </span>
        <span>
          Everyday: {money(head.everydaySpent, true)} of {money(head.everydayPlanned, true)}
        </span>
        <span>Bills still to come: {money(head.billsLeft, true)}</span>
        {pace && (
          <span className="ma-push">
            <span data-testid="budget-pace">{pace.label}</span>
            {pos.when === 'current' ? ` · ${gone}% of the month gone` : ''}
          </span>
        )}
      </p>
      {note && (
        <p className="ma-sub" data-testid="budget-note">
          {note}
        </p>
      )}
    </section>
  )
}

/** Step 156 (BU1): four plain figures, shown above the plan while it is being edited. */
export function PlanStrip({ budget, bills, month, today }) {
  const m = budgetMonth(budget, month)
  const pos = monthPosition(month, today)
  const head = budgetHeadline(m, today)
  const fc = fixedCosts(m, bills, budget.transactions, today)
  const pace = spendingPace(head, pos)
  return (
    <section className="ma-stats" aria-label={`${monthName(month)} at a glance`} data-testid="budget-plan-strip">
      <div className="ma-fig">
        <span className="ma-label">{head.left < 0 ? 'Over plan' : pos.when === 'past' ? 'Left over' : 'Left to spend'}</span>
        <b className={`ma-fig-value ${head.left < 0 ? 'is-neg' : ''}`}>{money(Math.abs(head.left), true)}</b>
        {head.perDay != null && pos.when !== 'past' && (
          <small>
            {head.daysLeft} {head.daysLeft === 1 ? 'day' : 'days'} left · about {money(head.perDay, true)} a day{head.billsLeft > 0 ? ' after bills' : ''}
          </small>
        )}
      </div>
      <div className="ma-fig">
        <span className="ma-label">Planned</span>
        <b className="ma-fig-value">{money(head.planned, true)}</b>
        <small>everyday {money(head.everydayPlanned, true)} and bills</small>
      </div>
      <div className="ma-fig">
        <span className="ma-label">Spent{pos.when === 'current' ? ' so far' : ''}</span>
        <b className="ma-fig-value">{money(head.spent, true)}</b>
        {pace && <small>{pace.label}</small>}
      </div>
      <div className="ma-fig">
        <span className="ma-label">Bills still to come</span>
        <b className="ma-fig-value">{money(head.billsLeft, true)}</b>
        {fc.rows.length > 0 && (
          <small>
            {fc.paidCount} of {fc.rows.length} paid
          </small>
        )}
      </div>
    </section>
  )
}

// ---------- Everyday spending ----------

function leftText(e) {
  if (e.status === 'unbudgeted') return 'no plan'
  return e.left < 0 ? `${money(Math.abs(e.left), true)} over` : `${money(e.left, true)} left`
}

/** Everyday spending as rows with a bar each, the most pressing first. A row opens its panel. */
function Everyday({ envs, open, onOpen }) {
  const sum = (k) => envs.reduce((c, e) => c + Math.round((e[k] ?? 0) * 100), 0) / 100
  const planned = sum('planned')
  const spent = sum('spent')
  return (
    <>
      <ul className="ma-bud-rows" data-testid="budget-envelopes">
        {envs.map((e) => {
          const used = e.planned > 0 ? Math.min(1, e.spent / e.planned) : e.spent > 0 ? 1 : 0
          return (
            <li key={e.id} data-testid="budget-envelope" data-status={e.status} aria-label={e.name}>
              <button type="button" className={`ma-bud-row ${open === e.id ? 'is-open' : ''}`} aria-expanded={open === e.id} onClick={() => onOpen(open === e.id ? null : e.id)}>
                <span className="ma-bud-name">
                  <b>{e.name}</b>
                  {e.status !== 'ok' && e.status !== 'untouched' && <span className={`ma-chip is-${e.status}`}>{TAGS[e.status]}</span>}
                </span>
                <span className={`ma-bar is-${e.status}`} aria-hidden="true">
                  <i style={{ width: `${Math.round(used * 100)}%` }} />
                </span>
                <span className="ma-num ma-bud-of">
                  {money(e.spent, true)}
                  {e.planned > 0 ? ` of ${money(e.planned, true)}` : ''}
                </span>
                <span className={`ma-num ma-bud-left ${e.left < 0 && e.status !== 'unbudgeted' ? 'is-neg' : ''}`}>{leftText(e)}</span>
              </button>
            </li>
          )
        })}
      </ul>
      <p className="ma-bud-total" data-testid="budget-everyday-total">
        <b>Total</b>
        <span className="ma-num">
          {money(spent, true)} of {money(planned, true)}
        </span>
        <span className={`ma-num ${planned - spent < 0 ? 'is-neg' : ''}`}>{planned - spent < 0 ? `${money(spent - planned, true)} over` : `${money(planned - spent, true)} left`}</span>
      </p>
    </>
  )
}

// ---------- A category's panel ----------

/** The planned amount, typed in the panel. Saved on Enter or when leaving the box. */
function PanelPlan({ row, onSave }) {
  const shown = row.planned ? String(row.planned) : ''
  const [draft, setDraft] = useState(shown)
  const [error, setError] = useState(false)
  const commit = () => {
    const value = parseAmount(draft)
    if (Number.isNaN(value)) return setError(true)
    setError(false)
    if ((value || null) !== (row.planned || null)) onSave(value || null)
    setDraft(value ? String(value) : '')
  }
  return (
    <span className="ma-money-input">
      <span aria-hidden="true">$</span>
      <input
        type="text"
        inputMode="decimal"
        value={draft}
        placeholder="0"
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur()
          if (e.key === 'Escape') {
            e.stopPropagation()
            setDraft(shown)
            setError(false)
          }
        }}
        aria-label={`Planned for ${row.name}`}
        aria-invalid={error || undefined}
        title={error ? 'Use dollars and cents, like 12.50' : undefined}
        maxLength={14}
      />
    </span>
  )
}

function CategoryPanel({ row, month, transactions, onSetPlanned, onShowCategory, onClose }) {
  // Spending with no budget category keeps its own spelling in the row's id ("unbudgeted:<name>").
  const key = String(row.id).startsWith('unbudgeted:') ? String(row.id).slice(11) : lower(row.name)
  const list = monthSpending(transactions, month).filter((t) => lower(t.category) === key)
  const canPlan = onSetPlanned && !String(row.id).startsWith('unbudgeted:')
  const over = row.planned > 0 && row.spent > row.planned
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <aside className="ma-card ma-bud-panel" aria-label={`${row.name} in ${monthName(month)}`} data-testid="budget-panel">
      <header className="ma-card-head">
        <h2>{row.name}</h2>
        {row.tag && <span className={`ma-chip is-${row.status}`}>{row.tag}</span>}
        <button type="button" className="ma-icon-btn ma-push" onClick={onClose} aria-label="Close">
          <CloseIcon size={16} />
        </button>
      </header>
      <div className="ma-bud-panel-plan">
        <div>
          <p className="ma-field-label">Plan for {monthName(month)}</p>
          {canPlan ? <PanelPlan key={`${month}:${row.id}:${row.planned}`} row={row} onSave={(v) => onSetPlanned(row.id, v)} /> : <p className="ma-sub">Not in your plan. Add it under Edit plan.</p>}
        </div>
        <p className="ma-sub">
          Spent {money(row.spent)}
          {row.planned > 0 && (
            <>
              {' · '}
              <span className={over ? 'is-neg' : ''}>{over ? `${money(row.spent - row.planned)} over` : `${money(row.planned - row.spent)} left`}</span>
            </>
          )}
          <br />
          Last month {row.lastMonth ? money(row.lastMonth) : '—'}
          {row.mostly && (
            <>
              <br />
              Mostly {row.mostly.name} ({row.mostly.count} times)
            </>
          )}
        </p>
      </div>
      <p className="ma-label">
        {list.length} {list.length === 1 ? 'transaction' : 'transactions'}
      </p>
      {list.length === 0 ? (
        <p className="ma-sub">Nothing spent here in {monthName(month)} yet.</p>
      ) : (
        <ul className="ma-list">
          {list.slice(0, PANEL_ROWS).map((t, i) => (
            <li key={t.id ?? i} className="ma-li" data-testid="budget-panel-tx">
              <span className="ma-li-text">
                <b>{t.description || 'No description'}</b>
                <span>{[longDay(t.date), t.account].filter(Boolean).join(' · ')}</span>
              </span>
              <span className={`ma-num ${t.amount > 0 ? 'is-pos' : ''}`}>{t.amount > 0 ? `+${money(t.amount)}` : money(t.amount)}</span>
            </li>
          ))}
        </ul>
      )}
      <button type="button" className="ma-link ma-bud-panel-all" onClick={() => onShowCategory(row.name)}>
        {list.length > PANEL_ROWS ? `Show all ${list.length} transactions` : 'Open in transactions'}
      </button>
    </aside>
  )
}

// ---------- Bills & fixed costs ----------

function billLine(row) {
  if (!row.bills.length) return row.lastPlace ?? ''
  const names = [...new Set(row.bills.map((b) => b.name))]
  if (names.length === 1) {
    const b = row.bills[0]
    return `${b.name} · ${b.autopay ? 'autopay' : 'pay by hand'}`
  }
  if (names.length === 2)
    return names
      .map((n) => {
        const b = row.bills.find((x) => x.name === n)
        return `${n} ${b.amount != null ? money(b.amount) : ''} (${dayLabel(b.date)})`.replace('  ', ' ')
      })
      .join(' · ')
  return names.join(' · ')
}

function dueLine(row) {
  if (row.paid) return row.paidOn ? `Paid ${shortDate(row.paidOn)}` : 'Paid'
  const open = row.bills.filter((b) => !b.paid)
  if (!open.length) return 'Not paid yet'
  if (open.length === 1) return `Due ${dayLabel(open[0].date)}`
  if (open.length === 2) return '2 payments to come'
  return `${shortDate(open[0].date)} – ${Number(open.at(-1).date.slice(8))}`
}

/** The fixed costs as a checklist: ticked when paid, with the bills linked to each and when they are due. */
export function FixedCosts({ fc, onPick, picked = null }) {
  if (!fc.rows.length) return <p className="ma-sub ma-bud-fixed-none">No fixed costs planned this month. Use Edit plan to add them.</p>
  return (
    <ul className="ma-bud-bills" data-testid="budget-fixed">
      {fc.rows.map((r) => (
        <li key={r.id} className={`${r.paid ? 'is-paid' : ''} ${picked === r.id ? 'is-open' : ''}`} data-testid="budget-fixed-row">
          <span className={`ma-check ${r.paid ? 'is-on' : ''}`} role="img" aria-label={r.paid ? 'Paid' : 'Not paid yet'}>
            {r.paid ? '✓' : ''}
          </span>
          <span className="ma-li-text">
            <button type="button" className="ma-plain" onClick={() => onPick(r)}>
              {r.name}
            </button>
            <span>{[dueLine(r), billLine(r)].filter(Boolean).join(' · ')}</span>
          </span>
          <span className="ma-num">{money(r.amount)}</span>
        </li>
      ))}
    </ul>
  )
}

/** The next fixed cost still to pay, in a few words. */
function nextDue(fc) {
  const open = fc.rows.flatMap((r) => (r.paid ? [] : r.bills.filter((b) => !b.paid))).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
  return open
    .slice(0, 2)
    .map((b) => `${b.name}${b.amount != null ? ` ${money(b.amount, true)}` : ''} ${dayLabel(b.date)}`)
    .join(', ')
}

// ---------- Not planned ----------

function PlanChip({ row, onSetPlanned }) {
  const [open, setOpen] = useState(false)
  const [value, setValue] = useState('')
  if (!open)
    return (
      <button type="button" className="ma-chip is-line ma-bud-plan-chip" onClick={() => setOpen(true)} aria-label={`Plan ${row.name}`}>
        + {row.name}
      </button>
    )
  const save = () => {
    const n = parseAmount(value)
    if (n != null && !Number.isNaN(n) && n > 0) onSetPlanned(row.id, n)
    setOpen(false)
  }
  return (
    <form
      className="ma-chip is-line ma-bud-plan-chip is-open"
      onSubmit={(e) => {
        e.preventDefault()
        save()
      }}
    >
      <span>{row.name}</span>
      <span aria-hidden="true">$</span>
      <input
        autoFocus
        inputMode="decimal"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}
        onBlur={save}
        aria-label={`Planned for ${row.name}`}
        placeholder="0"
      />
    </form>
  )
}

/** "Not planned this month: A, B, C and 9 more · Plan one"; the chips open on demand. */
function NotPlanned({ open, onSetPlanned, startOpen }) {
  const [shown, setShown] = useState(startOpen)
  if (!open.length) return null
  const names = open.slice(0, 3).map((r) => r.name)
  return (
    <div className="ma-bud-np">
      {!shown ? (
        <p className="ma-sub">
          Not planned this month: {names.join(', ')}
          {open.length > 3 ? ` and ${open.length - 3} more` : ''} ·{' '}
          <button type="button" className="ma-link" onClick={() => setShown(true)}>
            Plan one
          </button>
        </p>
      ) : (
        <>
          <p className="ma-sub">Not planned this month · click one to give it a plan</p>
          <div className="ma-bud-chips" data-testid="budget-not-planned">
            {open.map((r) => (
              <PlanChip key={r.id} row={r} onSetPlanned={onSetPlanned} />
            ))}
          </div>
        </>
      )}
    </div>
  )
}

// ---------- The page ----------

export function BudgetDesk({ budget, bills, month, today, onSetPlanned, onShowCategory }) {
  const [picked, setPicked] = useState(null) // the category whose panel is open
  const [billsOpen, setBillsOpen] = useState(false)
  const m = budgetMonth(budget, month)
  const pos = monthPosition(month, today)
  const head = budgetHeadline(m, today)
  const envs = byTrouble(envelopes(m, budget.transactions))
  const fc = fixedCosts(m, bills, budget.transactions, today)
  const open = notPlanned(m)
  const note = worthKnowing(budget, month, today)

  const env = envs.find((e) => e.id === picked)
  const fixed = fc.rows.find((r) => r.id === picked)
  const fixedRow = fixed && m.groups.find((g) => g.id === 'fixed')?.rows.find((r) => r.id === fixed.id)
  const panelRow = env
    ? { ...env, tag: env.status !== 'ok' && env.status !== 'untouched' ? TAGS[env.status] : null }
    : fixed
      ? { id: fixed.id, name: fixed.name, planned: fixed.planned, spent: fixed.spent, lastMonth: fixedRow?.lastMonth ?? 0, status: fixed.paid ? 'in' : 'none', tag: fixed.paid ? 'Paid' : null }
      : null
  const next = nextDue(fc)

  return (
    <div className={`ma-bud ${panelRow ? 'is-split' : ''}`}>
      <Hero m={m} head={head} pos={pos} note={note} />
      <div className="ma-bud-cols">
        <div className="ma-bud-main">
          <section className="ma-card is-flush" aria-labelledby="ma-bud-everyday">
            <header className="ma-card-head">
              <h2 id="ma-bud-everyday">Everyday spending</h2>
              {envs.length > 0 && <span className="ma-sub">Most pressing first · click a row for its transactions</span>}
            </header>
            {envs.length ? (
              <Everyday envs={envs} open={picked} onOpen={setPicked} />
            ) : (
              <p className="ma-sub ma-bud-fixed-none">No everyday categories planned for {monthName(month)}. Use Edit plan, or plan one below.</p>
            )}
            <NotPlanned open={open} onSetPlanned={onSetPlanned} startOpen={!envs.length && !fc.rows.length} />
          </section>

          <section className="ma-card is-flush" aria-labelledby="ma-bud-fixed">
            <button type="button" className="ma-bud-fixed-head" aria-expanded={billsOpen} onClick={() => setBillsOpen(!billsOpen)}>
              <span className="ma-av" aria-hidden="true">
                {fc.rows.length}
              </span>
              <span className="ma-li-text">
                <b id="ma-bud-fixed">Bills &amp; fixed costs</b>
                <span data-testid="budget-fixed-summary">
                  {fc.paidCount} of {fc.rows.length} paid · {money(fc.spent, true)} of {money(fc.planned, true)}
                  {next ? ` · next: ${next}` : ''}
                </span>
              </span>
              <span className="ma-bud-fixed-toggle">
                {billsOpen ? 'Hide' : 'Show all'} <ChevronIcon size={14} />
              </span>
            </button>
            {billsOpen && <FixedCosts fc={fc} picked={picked} onPick={(r) => setPicked(picked === r.id ? null : r.id)} />}
          </section>
          {!m.hasData && budget.transactions.length > 0 && <p className="ma-sub">No transactions for {monthName(month)} yet.</p>}
        </div>
        {panelRow && <CategoryPanel key={panelRow.id} row={panelRow} month={month} transactions={budget.transactions} onSetPlanned={onSetPlanned} onShowCategory={onShowCategory} onClose={() => setPicked(null)} />}
      </div>
    </div>
  )
}
