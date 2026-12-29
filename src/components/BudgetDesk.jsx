// The computer Budget page for one month: a strip of four figures (the headline above it, in
// Budget.jsx, says what is left), then everyday spending with the categories that need attention
// first, and bills & fixed costs as one line that opens into a checklist. The right column shows the
// latest spending; choosing a category shows that category there instead (its plan, last month and
// this month's transactions). The header row, month picker and Edit plan live in Budget.jsx (BudgetView).

import { bringIntoView } from '../lib/fitPages'
import { useEffect, useRef, useState } from 'react'
import { budgetMonth } from '../lib/budget'
import { budgetHeadline, envelopes, fixedCosts, monthPosition, monthSpending, notPlanned, spendingByDay, spendingPace, worthKnowing } from '../lib/budgetDesk'
import { money, monthName } from '../lib/dashMoney'
import { fromDateKey } from '../lib/dates'
import { parseAmount } from '../lib/money'
import { byAttention } from '../lib/moneyViews'
import { ChevronIcon, CloseIcon } from './Icons'
import { LedgerBook, LedgerPage, LedgerRight } from './JournalLedger'

const dayLabel = (key) => {
  const d = fromDateKey(key)
  return `${d.toLocaleDateString('en-US', { weekday: 'short' })} ${d.getDate()}`
}
const shortDate = (key) => fromDateKey(key).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
const TAGS = { ok: 'On track', near: 'Near limit', over: 'Over', untouched: 'Untouched', unbudgeted: 'No plan' }
const PANEL_ROWS = 6

/**
 * Step 156 (BU1): four plain figures under the headline: planned, spent (with the pace),
 * bills still to come (with how many are paid) and a day's money. The left-to-spend answer
 * itself is the page headline (Budget.jsx).
 */
function Strip({ m, head, pos, fc, testId }) {
  const pace = spendingPace(head, pos)
  const perDay = head.perDay != null && pos.when !== 'past'
  return (
    <section className="bd-strip" aria-label={`${monthName(m.month)} at a glance`} data-testid={testId}>
      <div>
        <span className="bd-strip-label">Planned</span>
        <b>{money(head.planned, true)}</b>
        <small>everyday and bills</small>
      </div>
      <div>
        <span className="bd-strip-label">Spent{pos.when === 'current' ? ' so far' : ''}</span>
        <b>{money(head.spent, true)}</b>
        {pace && <small data-testid="budget-pace">{pace.label}</small>}
      </div>
      <div>
        <span className="bd-strip-label">Bills still to come</span>
        <b>{money(head.billsLeft, true)}</b>
        {fc.rows.length > 0 && (
          <small>
            {fc.paidCount} of {fc.rows.length} paid
          </small>
        )}
      </div>
      <div data-testid={perDay ? 'budget-per-day' : undefined}>
        {perDay ? (
          <>
            <span className="bd-strip-label">Per day</span>
            <b>{money(head.perDay)}</b>
            <small>
              for {head.daysLeft} {head.daysLeft === 1 ? 'day' : 'days'}
            </small>
          </>
        ) : (
          <>
            <span className="bd-strip-label">Everyday money left</span>
            <b>{money(head.everydayLeft, true)}</b>
          </>
        )}
      </div>
    </section>
  )
}

/** The same four figures above the plan while it is being edited. */
export function PlanStrip({ budget, bills, month, today }) {
  const m = budgetMonth(budget, month)
  return <Strip m={m} head={budgetHeadline(m, today)} pos={monthPosition(month, today)} fc={fixedCosts(m, bills, budget.transactions, today)} testId="budget-plan-strip" />
}

// ---------- Everyday spending ----------

function EverydayRow({ e, open, onOpen }) {
  const used = e.planned > 0 ? Math.max(0, Math.min(1, e.spent / e.planned)) : e.spent > 0 ? 1 : 0
  const over = e.left < 0 && e.status !== 'unbudgeted'
  const tag = e.status !== 'ok' && e.status !== 'untouched' ? TAGS[e.status] : null
  return (
    <li data-testid="budget-envelope" data-status={e.status} aria-label={e.name}>
      <button type="button" className={`mb-row ${open ? 'is-open' : ''}`} aria-expanded={open} onClick={() => onOpen(open ? null : e.id)}>
        <span className="mb-row-name">
          <b>{e.name}</b>
          {tag && <span className={`bd-tag is-${e.status}`}>{tag}</span>}
        </span>
        <span className={`bd-meter is-${e.status}`} aria-hidden="true">
          <i style={{ width: `${Math.round(used * 100)}%` }} />
        </span>
        <span className="mb-row-of">
          {money(e.spent, true)}
          {e.planned > 0 ? ` of ${money(e.planned, true)}` : ''}
        </span>
        <span className={`mb-row-left ${over ? 'is-bad' : ''}`}>
          {e.status === 'unbudgeted' ? '—' : over ? `${money(-e.left, true)} over` : `${money(e.left, true)} left`}
        </span>
      </button>
    </li>
  )
}

/** Everyday spending: the categories that need attention first, then the rest, with a total. A row opens its details. */
function Everyday({ envs, open, onOpen }) {
  const { attention, rest } = byAttention(envs)
  const sum = (k) => envs.reduce((c, e) => c + Math.round((e[k] ?? 0) * 100), 0) / 100
  const left = Math.round((sum('planned') - sum('spent')) * 100) / 100
  const list = (rows) => (
    <ul className="mb-rows">
      {rows.map((e) => (
        <EverydayRow key={e.id} e={e} open={open === e.id} onOpen={onOpen} />
      ))}
    </ul>
  )
  return (
    <div data-testid="budget-envelopes">
      {attention.length > 0 && (
        <>
          <h3 className="mb-group is-first">Needs attention</h3>
          {list(attention)}
          {rest.length > 0 && <h3 className="mb-group">On track</h3>}
        </>
      )}
      {rest.length > 0 && list(rest)}
      <p className="mb-total" data-testid="budget-everyday-total">
        <b>Total</b>
        <span className="mb-row-of">
          {money(sum('spent'), true)} of {money(sum('planned'), true)}
        </span>
        <b className={`mb-row-left ${left < 0 ? 'is-bad' : ''}`}>{left < 0 ? `${money(-left, true)} over` : `${money(left, true)} left`}</b>
      </p>
    </div>
  )
}

// ---------- The chosen category ----------

/** The planned amount, typed in the category's details. Saved on Enter or when leaving the box. */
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
    <span className="money-input mb-panel-input">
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
  // Spending outside the budget's categories keeps its own spelling in the row's id ("unbudgeted:<name>").
  const loose = String(row.id).startsWith('unbudgeted:')
  const key = loose ? String(row.id).slice(11) : row.name.toLowerCase()
  const list = monthSpending(transactions, month).filter((t) => (t.category ?? '').toLowerCase() === key)
  const over = row.planned > 0 && row.spent > row.planned
  const box = useRef(null)
  useEffect(() => {
    bringIntoView(box.current, { block: 'nearest' })
  }, [])
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape' && e.target?.tagName !== 'INPUT' && !document.querySelector('[role="dialog"]')) onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <aside ref={box} className="bd-rail mb-panel-side" aria-label={`${row.name} in ${monthName(month)}`} data-testid="budget-panel">
      <div className="bd-rail-card mb-panel">
        <h2>
          <span>
            {row.name} {row.tag && <span className={`bd-tag is-${row.status}`}>{row.tag}</span>}
          </span>
          <button type="button" className="mb-close" onClick={onClose} aria-label="Close">
            <CloseIcon size={16} />
          </button>
        </h2>
        <dl className="mb-facts">
          <div>
            <dt>Plan</dt>
            <dd>{loose ? 'Not in your plan' : <PanelPlan key={`${month}:${row.id}:${row.planned}`} row={row} onSave={(v) => onSetPlanned(row.id, v)} />}</dd>
          </div>
          <div>
            <dt>Spent</dt>
            <dd>{money(row.spent)}</dd>
          </div>
          {row.planned > 0 && (
            <div>
              <dt>{over ? 'Over' : 'Left'}</dt>
              <dd className={over ? 'is-bad' : ''}>{money(Math.abs(row.planned - row.spent))}</dd>
            </div>
          )}
          <div>
            <dt>Last month</dt>
            <dd>{row.lastMonth ? money(row.lastMonth) : '—'}</dd>
          </div>
        </dl>
        <h3 className="mb-group">
          {list.length} {list.length === 1 ? 'transaction' : 'transactions'}
        </h3>
        {list.length === 0 && <p className="dash-empty">Nothing spent here in {monthName(month)}.</p>}
        {list.slice(0, PANEL_ROWS).map((t, i) => (
          <div key={t.id ?? i} className="bd-tx" data-testid="budget-panel-tx">
            <span>
              {t.description || 'No description'}
              <small>{[shortDate(t.date), t.account].filter(Boolean).join(' · ')}</small>
            </span>
            <b className={t.amount > 0 ? 'tone-up' : undefined}>{t.amount > 0 ? `+${money(t.amount)}` : money(t.amount)}</b>
          </div>
        ))}
        {/* Spending with no category at all can't be filtered for, so that opens the whole month. */}
        <button type="button" className="bd-more" onClick={() => onShowCategory(key ? row.name : '')}>
          {!key ? 'All transactions this month' : list.length > PANEL_ROWS ? `See all ${list.length} transactions` : 'Open in transactions'}
        </button>
      </div>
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
  const over = row.over > 0 ? ` · ${money(row.over, true)} over plan` : ''
  if (row.paid) return `${row.paidOn ? `Paid ${shortDate(row.paidOn)}` : 'Paid'}${over}`
  const open = row.bills.filter((b) => !b.paid)
  if (!open.length) return 'Not paid yet'
  if (open.length === 1) return dayLabel(open[0].date)
  if (open.length === 2) return '2 payments'
  return `${shortDate(open[0].date)} – ${Number(open.at(-1).date.slice(8))}`
}

/** The next fixed cost still to pay, in a few words ("late" when its day has passed). */
function nextDue(fc, today) {
  const [b] = fc.rows
    .flatMap((r) => (r.paid ? [] : r.bills.filter((b) => !b.paid)))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
  return b ? `${b.date < today ? 'late' : 'next'}: ${b.name}, ${dayLabel(b.date)}` : ''
}

/** The fixed costs as a checklist: ticked when paid, with the bills linked to each and when they are due (`brief`: only when). */
export function FixedCosts({ fc, onPick, picked = null, brief = false }) {
  if (!fc.rows.length) return <p className="dash-empty">No fixed costs planned this month. Use Edit plan to add them.</p>
  return (
    <ul className="mb-bills" data-testid="budget-fixed">
      {fc.rows.map((r) => (
        <li key={r.id} className={`${r.paid ? 'is-paid' : ''} ${picked === r.id ? 'is-open' : ''}`} data-testid="budget-fixed-row">
          <span className={`bd-check ${r.paid ? 'is-on' : ''}`} role="img" aria-label={r.paid ? 'Paid' : 'Not paid yet'}>
            {r.paid ? '✓' : ''}
          </span>
          <span className="bd-bill-name">
            <button type="button" className="bd-plain" onClick={() => onPick(r)}>
              {r.name}
            </button>
            <small>{[dueLine(r), !brief && billLine(r)].filter(Boolean).join(' · ')}</small>
          </span>
          <span className="bd-amt">{money(r.amount)}</span>
        </li>
      ))}
    </ul>
  )
}

// ---------- Not planned ----------

function PlanChip({ row, onSetPlanned }) {
  const [open, setOpen] = useState(false)
  const [value, setValue] = useState('')
  if (!open)
    return (
      <button type="button" className="bd-chip" onClick={() => setOpen(true)} aria-label={`Plan ${row.name}`}>
        <b>+</b>
        {row.name}
      </button>
    )
  const save = () => {
    const n = parseAmount(value)
    if (n != null && !Number.isNaN(n) && n > 0) onSetPlanned(row.id, n)
    setOpen(false)
  }
  return (
    <form
      className="bd-chip is-open"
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

/** Step 108: "Not planned this month: A, B, C and 9 more · Plan one"; the chips open on demand. */
function NotPlanned({ open, onSetPlanned, startOpen }) {
  const [shown, setShown] = useState(startOpen)
  if (!open.length) return null
  const names = open.slice(0, 3).map((r) => r.name)
  return (
    <div className="bd-np">
      {!shown ? (
        <p className="bd-np-line">
          Not planned this month: {names.join(', ')}
          {open.length > 3 ? ` and ${open.length - 3} more` : ''} ·{' '}
          <button type="button" className="desk-link" onClick={() => setShown(true)}>
            Plan one
          </button>
        </p>
      ) : (
        <>
          <p className="bd-np-line">Not planned this month · click one to give it a plan</p>
          <div className="bd-chips" data-testid="budget-not-planned">
            {open.map((r) => (
              <PlanChip key={r.id} row={r} onSetPlanned={onSetPlanned} />
            ))}
          </div>
        </>
      )}
    </div>
  )
}

// ---------- This month's spending ----------

const RAIL_ITEMS = 6 // Step 108.1: the latest few, grouped by day

function SpendingRail({ days, onShowAll, note }) {
  // Keep the newest RAIL_ITEMS transactions, still grouped by day (a day's total stays the whole day's).
  let room = RAIL_ITEMS
  const shown = []
  for (const d of days) {
    if (room <= 0) break
    shown.push({ ...d, items: d.items.slice(0, room) })
    room -= d.items.length
  }
  const count = days.reduce((c, d) => c + d.items.length, 0)
  return (
    <aside className="bd-rail" aria-label="This month’s spending">
      <div className="bd-rail-card">
        <h2>
          Latest spending
          <button type="button" className="desk-link" onClick={onShowAll} aria-label="All transactions">
            All ›
          </button>
        </h2>
        {shown.length === 0 && <p className="dash-empty">No spending yet this month.</p>}
        {shown.map((d) => (
          <section key={d.date} className="bd-day" data-testid="budget-day">
            <h3>
              {dayLabel(d.date)}
              <span>{money(d.total)}</span>
            </h3>
            {d.items.map((t, i) => (
              <div key={i} className="bd-tx">
                <span>
                  {t.description || 'No description'}
                  {t.category && <small>{t.category}</small>}
                </span>
                <b className={t.amount > 0 ? 'tone-up' : undefined}>{t.amount > 0 ? `+${money(t.amount)}` : money(t.amount)}</b>
              </div>
            ))}
          </section>
        ))}
        {count > RAIL_ITEMS && (
          <button type="button" className="bd-more" onClick={onShowAll}>
            See all {count} this month
          </button>
        )}
        {note && (
          <div className="bd-note-card" data-testid="budget-note">
            <p className="bd-eyebrow">Worth knowing</p>
            <p>{note}</p>
          </div>
        )}
      </div>
    </aside>
  )
}

// ---------- The page ----------

/** `ledger`: the Journal look's page (Step 241), given the month's buttons: { tools }. */
export function BudgetDesk({ budget, bills, month, today, onSetPlanned, onShowCategory, onShowTransactions, ledger = null }) {
  const [picked, setPicked] = useState(null) // the category shown on the right
  const [billsOpen, setBillsOpen] = useState(false)
  const m = budgetMonth(budget, month)
  const pos = monthPosition(month, today)
  const head = budgetHeadline(m, today)
  const envs = envelopes(m, budget.transactions)
  const fc = fixedCosts(m, bills, budget.transactions, today)
  const open = notPlanned(m)
  const days = spendingByDay(budget.transactions, month)
  const note = worthKnowing(budget, month, today)
  const next = nextDue(fc, today)

  const env = envs.find((e) => e.id === picked)
  const fixed = fc.rows.find((r) => r.id === picked)
  const row = env
    ? { ...env, tag: env.status !== 'ok' && env.status !== 'untouched' ? TAGS[env.status] : null }
    : fixed && {
        ...fixed,
        lastMonth: m.groups.find((g) => g.id === 'fixed')?.rows.find((r) => r.id === fixed.id)?.lastMonth ?? 0,
        status: 'ok',
        tag: fixed.paid ? 'Paid' : null,
      }
  const panel = row && (
    <CategoryPanel key={row.id} row={row} month={month} transactions={budget.transactions} onSetPlanned={onSetPlanned} onShowCategory={onShowCategory} onClose={() => setPicked(null)} />
  )
  if (ledger)
    return (
      <LedgerBook side={<LedgerRight fc={fc} dueLine={dueLine} picked={picked} onPick={setPicked} days={days} onShowAll={onShowTransactions} panel={panel} />}>
        <LedgerPage m={m} head={head} pos={pos} envs={envs} fc={fc} tools={ledger.tools} note={note} tags={TAGS} picked={picked} onPick={setPicked} today={today}>
          <NotPlanned open={open} onSetPlanned={onSetPlanned} startOpen={!envs.length && !fc.rows.length} />
          {!m.hasData && budget.transactions.length > 0 && <p className="field-hint">No transactions for {monthName(month)} yet.</p>}
        </LedgerPage>
      </LedgerBook>
    )
  return (
    <div className="bd is-ledger">
      <Strip m={m} head={head} pos={pos} fc={fc} testId="budget-hero" />
      <div className={`bd-row mb-cols ${row ? 'has-panel' : ''}`}>
        <div className="bd-main">
          <section className="bd-card" aria-labelledby="bd-everyday">
            <h2 className="bd-card-title" id="bd-everyday">
              Everyday spending
            </h2>
            {envs.length ? (
              <Everyday envs={envs} open={picked} onOpen={setPicked} />
            ) : (
              <p className="dash-empty">No everyday categories planned for {monthName(month)}. Use Edit plan, or Plan one below.</p>
            )}
          </section>
          <section className="bd-card" aria-labelledby="bd-fixed">
            <button type="button" className="mb-fixed-head" aria-expanded={billsOpen} onClick={() => setBillsOpen(!billsOpen)}>
              <span className="bd-card-title" id="bd-fixed">
                Bills &amp; fixed costs
              </span>
              <small data-testid="budget-fixed-summary">
                {fc.paidCount} of {fc.rows.length} paid · {money(fc.spent, true)} of {money(fc.planned, true)}
                {next && <span className="mb-next"> · {next}</span>}
              </small>
              <span className="mb-fixed-toggle">
                {billsOpen ? 'Hide' : 'Show'} <ChevronIcon size={14} />
              </span>
            </button>
            {billsOpen && <FixedCosts fc={fc} picked={picked} onPick={(r) => setPicked(picked === r.id ? null : r.id)} />}
          </section>
          <NotPlanned open={open} onSetPlanned={onSetPlanned} startOpen={!envs.length && !fc.rows.length} />
          {!m.hasData && budget.transactions.length > 0 && <p className="field-hint">No transactions for {monthName(month)} yet.</p>}
        </div>
        {panel || <SpendingRail days={days} onShowAll={onShowTransactions} note={note} />}
      </div>
    </div>
  )
}
