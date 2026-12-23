// The computer Budget page for one month. Step 156 (design BU1): the headline says what is left (in
// Budget.jsx), then a plain strip of four figures. Step 108 (design DB1, a plain ledger): a strip of four
// numbers, everyday spending as a table, bills & fixed costs as a checklist, categories not planned
// yet as one line, and the latest spending down the right.
// The header row, month picker and links live in Budget.jsx (BudgetView).

import { useState } from 'react'
import { budgetMonth } from '../lib/budget'
import { budgetHeadline, envelopes, fixedCosts, monthPosition, notPlanned, spendingByDay, spendingPace, worthKnowing } from '../lib/budgetDesk'
import { money, monthName } from '../lib/dashMoney'
import { fromDateKey } from '../lib/dates'
import { parseAmount } from '../lib/money'

const dayLabel = (key) => {
  const d = fromDateKey(key)
  return `${d.toLocaleDateString('en-US', { weekday: 'short' })} ${d.getDate()}`
}
const shortDate = (key) => fromDateKey(key).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
const TAGS = { ok: 'On track', near: 'Near limit', over: 'Over', untouched: 'Untouched', unbudgeted: 'No plan' }

// ---------- Step 108 (design DB1): a plain ledger ----------

/**
 * Step 156 (BU1): four plain figures under the headline: planned, spent (with the pace),
 * bills still to come (with how many are paid) and a day's money. The left-to-spend answer
 * itself is the page headline (Budget.jsx).
 */
function Strip({ m, head, pos, fc }) {
  const pace = spendingPace(head, pos)
  const perDay = head.perDay != null && pos.when !== 'past'
  return (
    <section className="bd-strip" aria-label={`${monthName(m.month)} at a glance`} data-testid="budget-hero">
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

/** Everyday spending as a table: plan, spent, left and a thin bar per category, with a total. */
function EverydayTable({ envs, onShowCategory }) {
  const sum = (k) => envs.reduce((c, e) => c + (e[k] ?? 0), 0)
  const planned = sum('planned')
  const spent = sum('spent')
  return (
    <table className="bd-ledger" data-testid="budget-envelopes">
      <thead>
        <tr>
          <th scope="col">Category</th>
          <th scope="col" className="num">
            Plan
          </th>
          <th scope="col" className="num">
            Spent
          </th>
          <th scope="col" className="num">
            Left
          </th>
          <th scope="col" className="bd-ledger-bar">
            <span className="visually-hidden">Used</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {envs.map((e) => {
          const over = e.status === 'over'
          const used = e.planned > 0 ? Math.min(1, e.spent / e.planned) : e.spent > 0 ? 1 : 0
          return (
            <tr key={e.id} data-testid="budget-envelope" data-status={e.status} aria-label={e.name}>
              <th scope="row">
                <button type="button" className="bd-plain" onClick={() => onShowCategory(e.name)} title="Show its transactions">
                  {e.name}
                </button>
                {e.status !== 'ok' && e.status !== 'untouched' && <span className={`bd-tag is-${e.status}`}>{TAGS[e.status]}</span>}
              </th>
              <td className="num">{e.planned > 0 ? money(e.planned, true) : '—'}</td>
              <td className="num">{e.spent > 0 ? money(e.spent, true) : '—'}</td>
              <td className={`num ${over ? 'is-bad' : ''}`}>{e.status === 'unbudgeted' ? '—' : `${over ? '−' : ''}${money(Math.abs(e.left), true)}`}</td>
              <td className="bd-ledger-bar">
                <span className={`bd-meter is-${e.status}`} aria-hidden="true">
                  <i style={{ width: `${Math.round(used * 100)}%` }} />
                </span>
              </td>
            </tr>
          )
        })}
      </tbody>
      <tfoot>
        <tr>
          <th scope="row">Total</th>
          <td className="num">{money(planned, true)}</td>
          <td className="num">{money(spent, true)}</td>
          <td className={`num ${planned - spent < 0 ? 'is-bad' : ''}`}>{`${planned - spent < 0 ? '−' : ''}${money(Math.abs(planned - spent), true)}`}</td>
          <td />
        </tr>
      </tfoot>
    </table>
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
  if (!open.length) return '—'
  if (open.length === 1) return dayLabel(open[0].date)
  if (open.length === 2) return '2 payments'
  return `${shortDate(open[0].date)} – ${Number(open.at(-1).date.slice(8))}`
}

function FixedCosts({ fc, onShowCategory }) {
  if (!fc.rows.length) return <p className="dash-empty">No fixed costs planned this month. Use Edit plan to add them.</p>
  return (
    <ul className="bd-bills" data-testid="budget-fixed">
      {fc.rows.map((r) => (
        <li key={r.id} className={r.paid ? 'is-paid' : undefined} data-testid="budget-fixed-row">
          <span className={`bd-check ${r.paid ? 'is-on' : ''}`} role="img" aria-label={r.paid ? 'Paid' : 'Not paid yet'}>
            {r.paid ? '✓' : ''}
          </span>
          <span className="bd-bill-name">
            <button type="button" className="bd-plain" onClick={() => onShowCategory(r.name)}>
              {r.name}
            </button>
            <small>{billLine(r)}</small>
          </span>
          <span className="bd-meter" aria-hidden="true">
            <i style={{ width: `${Math.round(r.progress * 100)}%` }} />
          </span>
          <span className="bd-due">{dueLine(r)}</span>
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

export function BudgetDesk({ budget, bills, month, today, onSetPlanned, onShowCategory, onShowTransactions, onOpenCalendar }) {
  const m = budgetMonth(budget, month)
  const pos = monthPosition(month, today)
  const head = budgetHeadline(m, today)
  const envs = envelopes(m, budget.transactions)
  const fc = fixedCosts(m, bills, budget.transactions, today)
  const open = notPlanned(m)
  const days = spendingByDay(budget.transactions, month)
  const note = worthKnowing(budget, month, today)
  return (
    <div className="bd is-ledger">
      <Strip m={m} head={head} pos={pos} fc={fc} />
      <div className="bd-row">
        <div className="bd-main">
          <section className="bd-card" aria-labelledby="bd-everyday">
            <h2 className="bd-card-title" id="bd-everyday">
              Everyday spending
              {onOpenCalendar && (
                <button type="button" className="desk-link bd-cal-link" onClick={onOpenCalendar}>
                  Financial Calendar
                </button>
              )}
            </h2>
            {envs.length ? (
              <EverydayTable envs={envs} onShowCategory={onShowCategory} />
            ) : (
              <p className="dash-empty">No everyday categories planned for {monthName(month)}. Use Edit plan, or Plan one below.</p>
            )}
          </section>
          <section className="bd-card" aria-labelledby="bd-fixed">
            <h2 className="bd-card-title" id="bd-fixed">
              Bills &amp; fixed costs{' '}
              <small data-testid="budget-fixed-summary">
                {fc.paidCount} of {fc.rows.length} paid · {money(fc.spent, true)} of {money(fc.planned, true)}
              </small>
            </h2>
            <FixedCosts fc={fc} onShowCategory={onShowCategory} />
          </section>
          <NotPlanned open={open} onSetPlanned={onSetPlanned} startOpen={!envs.length && !fc.rows.length} />
          {!m.hasData && budget.transactions.length > 0 && <p className="field-hint">No transactions for {monthName(month)} yet.</p>}
        </div>
        <SpendingRail days={days} onShowAll={onShowTransactions} note={note} />
      </div>
    </div>
  )
}
