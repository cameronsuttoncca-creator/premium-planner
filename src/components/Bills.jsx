// The Bills page (Meridian, Step 196). Four views, picked with one switch in the header:
// - Upcoming: one calm list (Late, Coming up, Paid this month folded away) under the month's progress.
// - All bills: one table of every bill with this month's status, filter chips, search and ticks,
//   with the next 6 months beside it.
// - Subscriptions: a tile for each, with its price and yearly cost; open one for its price history.
// - History: what you paid in the last 3 months (with Undo).
// The phone keeps its own layout (Due, All bills, Subscriptions).
// Add or edit a bill with the bill form; the one-time "move your bills out of tasks" panel and the
// "Import bills" preview are here too.

import { useState } from 'react'
import { daysBetween, formatLongDate, fromDateKey, todayKey } from '../lib/dates'
import {
  billsComingUp,
  billsThisMonth,
  describeChange,
  dueIn,
  monthSummary,
  nextMonths,
  paidHistory,
  planBillMove,
  priceHistory,
  subscriptionSummary,
} from '../lib/bills'
import { LEDGER_FILTERS, billLedger, filterCounts, filterLedger, howPaid, priceRises } from '../lib/billsOverview'
import { formatMoney, parseAmount } from '../lib/money'
import { MAX_INTERVAL, REPEAT_PRESETS, REPEAT_UNITS, describeRepeat, presetFor } from '../lib/repeat'
import { PlusIcon } from './Icons'
import { ConfirmDialog, Modal } from './Modal'
import { useNarrowScreen, wideScreen } from '../hooks/useNarrowScreen'
import { PhoneBillsDue } from './MoneyPhone'

const fmt = (key, options) => fromDateKey(key).toLocaleDateString(undefined, options)
const money = (amount) => (amount == null ? '—' : formatMoney(amount))
const whole = (n) => formatMoney(n, { whole: true })
const shortDay = (key) => fmt(key, { weekday: 'short', month: 'short', day: 'numeric' })
const monthDay = (key) => fmt(key, { month: 'short', day: 'numeric' })
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

const VIEWS = [
  { id: 'overview', label: 'Upcoming' },
  { id: 'all', label: 'All bills' },
  { id: 'subs', label: 'Subscriptions' },
  { id: 'history', label: 'History' },
]
// Step 93 (design BL1): the phone's three tabs. History stays on the computer.
const PHONE_VIEWS = [
  { id: 'overview', label: 'Due' },
  { id: 'all', label: 'All bills' },
  { id: 'subs', label: 'Subscriptions' },
]

const STATUS = {
  overdue: { label: 'Overdue', tone: 'bad' },
  'due-soon': { label: 'Due soon', tone: 'soon' },
  scheduled: { label: 'Upcoming', tone: 'plain' },
  later: { label: 'Later', tone: 'plain' },
  paid: { label: 'Paid', tone: 'ok' },
}

function StatusChip({ status }) {
  const s = STATUS[status]
  return <span className={`bl-chip is-${s.tone}`}>{s.label}</span>
}

/** "2 days late", "1 day late". */
const lateText = (date, today) => `${plural(daysBetween(date, today), 'day')} late`

/** `actions`: { add, edit, remove, pay, undo, move } */
export function BillsView({ bills, tasks, billsMoved, now, actions, budgetCategories = [], startAdding = false }) {
  const today = todayKey(now)
  const [picked, setView] = useState('overview')
  const [form, setForm] = useState(startAdding ? {} : null) // null | {} (new) | { bill }
  const [toDelete, setToDelete] = useState(null)
  const [moveLater, setMoveLater] = useState(false)
  const month = monthSummary(bills, today)
  const subs = subscriptionSummary(bills, today)
  const monthName = fmt(month.monthStart, { month: 'long' })
  const moveList = billsMoved || moveLater ? [] : planBillMove(tasks)
  const edit = (bill) => setForm({ bill })
  const narrow = useNarrowScreen()
  const view = narrow && picked === 'history' ? 'overview' : picked // History is computer-only

  const nav = (
    <nav className={narrow ? 'bl-tabs' : 'mb-seg'} aria-label="Bills views">
      {(narrow ? PHONE_VIEWS : VIEWS).map((v) => (
        <button key={v.id} type="button" className={narrow ? `bl-tab ${view === v.id ? 'is-on' : ''}` : view === v.id ? 'is-on' : ''} aria-pressed={view === v.id} onClick={() => setView(v.id)}>
          {v.label}
        </button>
      ))}
    </nav>
  )
  const addButton = (
    <button type="button" className="button button-primary fab" onClick={() => setForm({})}>
      <PlusIcon size={16} /> <span className="fab-label">Add bill</span>
    </button>
  )

  return (
    <div className={`view bills-view bl-view ${narrow ? '' : 'is-wide is-desk mb-page mb-bills'}`}>
      {narrow ? (
        <>
          <header className="view-header">
            <div>
              <p className="eyebrow">{formatLongDate(now)}</p>
              <h1>Bills</h1>
            </div>
            {addButton}
          </header>
          {nav}
        </>
      ) : (
        <header className="mb-head">
          <div className="mb-head-text">
            <p className="mb-crumb">Money</p>
            <h1 data-testid="bills-headline">
              {view === 'overview' ? (
                month.toPay > 0 ? (
                  <>
                    <span data-testid="stat-to-pay">{formatMoney(month.toPay, { whole: true })}</span> still to pay this month
                  </>
                ) : (
                  `All paid in ${monthName}`
                )
              ) : (
                VIEWS.find((v) => v.id === view)?.label
              )}
            </h1>
          </div>
          <div className="mb-head-right">
            {nav}
            {addButton}
          </div>
        </header>
      )}

      {moveList.length > 0 && <MoveBillsPanel candidates={moveList} onMove={(ids) => actions.move(ids)} onLater={() => setMoveLater(true)} />}

      {month.unknown > 0 && (
        <p className="field-hint bills-unknown">
          {month.unknown} {month.unknown === 1 ? 'bill this month has' : 'bills this month have'} no amount yet, so the
          totals leave {month.unknown === 1 ? 'it' : 'them'} out. Click a bill to add one.
        </p>
      )}

      {view === 'overview' && narrow && <PhoneBillsDue bills={bills} today={today} actions={actions} onEdit={edit} />}
      {view === 'overview' && !narrow && (
        <Upcoming bills={bills} today={today} month={month} monthName={monthName} actions={actions} onEdit={edit} onAdd={() => setForm({})} onView={setView} />
      )}
      {view === 'all' && <AllBills bills={bills} today={today} monthName={monthName} actions={actions} onEdit={edit} desk={!narrow} />}
      {view === 'subs' && narrow && (
        <>
          <SubscriptionsSection subs={subs} onOpen={edit} />
          {subs.past.length > 0 && <PastSubscriptions past={subs.past} onOpen={edit} />}
        </>
      )}
      {view === 'subs' && !narrow && <SubscriptionTiles subs={subs} onOpen={edit} onAdd={() => setForm({ asSubscription: true })} />}
      {view === 'history' && !narrow && <PaidHistory history={paidHistory(bills, today)} actions={actions} onEdit={edit} />}

      {form && (
        <BillForm
          bill={form.bill}
          asSubscription={Boolean(form.asSubscription)}
          today={today}
          budgetCategories={budgetCategories}
          onClose={() => setForm(null)}
          onSave={(fields) => {
            if (form.bill) actions.edit(form.bill.id, fields)
            else actions.add(fields)
            setForm(null)
          }}
          onDelete={() => {
            setToDelete(form.bill)
            setForm(null)
          }}
        />
      )}
      {toDelete && (
        <ConfirmDialog
          title="Delete this bill?"
          message={`"${toDelete.name}" and its ${toDelete.payments.length} recorded ${toDelete.payments.length === 1 ? 'payment' : 'payments'} will be deleted. This can't be undone.`}
          onCancel={() => setToDelete(null)}
          onConfirm={() => {
            actions.remove(toDelete.id)
            setToDelete(null)
          }}
        />
      )}
    </div>
  )
}

// ---------- Upcoming: the month's progress, then Late, Coming up and Paid this month ----------

const weekday = (key) => fmt(key, { weekday: 'short' })
/** "Tomorrow", "In 5 days", "Today". */
const whenText = (date, today) => dueIn(date, today).label

function Upcoming({ bills, today, month, monthName, actions, onEdit, onAdd, onView }) {
  const [showPaid, setShowPaid] = useState(false)
  const paidWay = howPaid(bills, today)
  const thisMonth = billsThisMonth(bills, today)
  const byDate = (x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : 0)
  const due = thisMonth.rows.filter((r) => r.status !== 'paid').sort(byDate)
  const paid = thisMonth.rows.filter((r) => r.status === 'paid').sort(byDate)
  const late = due.filter((r) => r.status === 'overdue')
  // Bills in the first days of next month are shown too, so the end of a month isn't a blank page.
  const early = billsComingUp(bills, today, 14)
    .filter((i) => i.date > month.monthEnd)
    .map((i) => ({ ...i, status: 'scheduled', early: true }))
  const coming = [...due.filter((r) => r.status !== 'overdue'), ...early]
  const pct = month.total > 0 ? Math.round((month.paid / month.total) * 100) : 0
  const nextMonth = nextMonths(bills, today, 2)[1]
  const payButton = (r, primary) =>
    r.preview ? null : (
      <button type="button" className={`button button-small ${primary ? 'button-primary' : ''} mb-pay`} onClick={() => actions.pay(r.bill.id)} aria-label={`Mark "${r.bill.name}" paid`}>
        Mark paid
      </button>
    )

  return (
    <div className="mb-narrow mb-upcoming" data-testid="bills-overview">
      <section className="mb-card mb-month" aria-label={`${monthName} progress`} data-testid="bills-month-card">
        <p className="mb-label">{fmt(month.monthStart, { month: 'long', year: 'numeric' })}</p>
        <p className="mb-month-figure">
          <span className="mb-big">{formatMoney(month.total)}</span> <small data-testid="stat-total">in bills</small>
          <span className="mb-month-count">{due.length === 0 ? (paid.length ? 'all paid' : 'nothing due') : `${plural(due.length, 'bill')} left · ${paid.length} paid`}</span>
        </p>
        <div className="mb-meter" role="img" aria-label={`${pct}% of ${monthName}'s bills paid`}>
          <i style={{ width: `${pct}%` }} />
        </div>
        <p className="mb-legend">
          <span>
            <i className="mb-sw is-ok" aria-hidden="true" />
            Paid <b data-testid="stat-paid">{formatMoney(month.paid)}</b>
          </span>
          {paidWay.byHandDue > 0 && (
            <span data-testid="bills-by-hand-due">
              By hand still due <b>{formatMoney(paidWay.byHandDue)}</b>
            </span>
          )}
          {paidWay.autopay + paidWay.byHand > 0 && (
            <span data-testid="bills-autopay">
              {paidWay.autopay} on autopay · {paidWay.byHand} by hand
            </span>
          )}
        </p>
      </section>

      <section className="mb-card mb-flush mb-due" aria-label="This month's bills" data-testid="bills-this-month">
        {bills.length === 0 ? (
          <div className="mb-empty">
            <p>Add your bills to see what&rsquo;s due next.</p>
            <button type="button" className="button button-primary" onClick={onAdd}>
              Add a bill
            </button>
          </div>
        ) : (
          <>
            {late.length > 0 && (
              <div className="mb-group" data-testid="bills-late">
                <h2 className="mb-label">Late</h2>
                <ul className="mb-rows">
                  {late.map((r) => (
                    <li key={r.id} className="mb-row is-late" data-testid="month-row" data-date={r.date}>
                      <span className="mb-av is-bad" aria-hidden="true">
                        !
                      </span>
                      <span className="mb-row-text">
                        <button type="button" className="bill-name mb-row-name" onClick={() => onEdit(r.bill)}>
                          {r.bill.name}
                        </button>
                        <span className="mb-row-sub">
                          Was due {shortDay(r.date)} · {lateText(r.date, today)} · {r.bill.autopay ? 'autopay' : 'you pay this by hand'}
                        </span>
                      </span>
                      <span className="mb-row-amt">{money(r.amount)}</span>
                      {payButton(r, true)}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <div className="mb-group" data-testid="bills-coming">
              <h2 className="mb-label">Coming up</h2>
              {coming.length === 0 ? (
                <p className="mb-quiet">{late.length ? 'Nothing else due soon.' : `Nothing left to pay in ${monthName}.`}</p>
              ) : (
                <ul className="mb-rows">
                  {coming.map((r) => (
                    <li key={r.id} className="mb-row" data-testid="month-row" data-date={r.date}>
                      <span className="mb-date" aria-hidden="true">
                        <b>{Number(r.date.slice(8))}</b>
                        <span>{weekday(r.date)}</span>
                      </span>
                      <span className="mb-row-text">
                        <button type="button" className="bill-name mb-row-name" onClick={() => onEdit(r.bill)}>
                          {r.bill.name}
                        </button>
                        <span className="mb-row-sub">
                          <span className="visually-hidden">{monthDay(r.date)} · </span>
                          {whenText(r.date, today)}
                          {r.early ? ` · ${fmt(r.date, { month: 'long' })}` : ''} · {r.bill.autopay ? 'pays itself' : 'by hand'}
                        </span>
                      </span>
                      {r.bill.autopay && <span className="mb-chip is-acc">Autopay</span>}
                      <span className="mb-row-amt">{money(r.amount)}</span>
                      {payButton(r, late.length === 0 && r === coming[0])}
                    </li>
                  ))}
                </ul>
              )}
            </div>
            {paid.length > 0 && (
              <div className="mb-group mb-paid" data-testid="bills-paid">
                <div className="mb-row mb-paid-head">
                  <span className="mb-tick" aria-hidden="true" />
                  <span className="mb-row-text">
                    <span className="mb-row-name">{paid.length} paid this month</span>
                    <span className="mb-row-sub mb-clip">{[...new Set(paid.map((r) => r.bill.name))].join(', ')}</span>
                  </span>
                  <span className="mb-row-amt is-quiet">{formatMoney(month.paid)}</span>
                  <button type="button" className="mb-link" onClick={() => setShowPaid((v) => !v)} aria-expanded={showPaid}>
                    {showPaid ? 'Hide' : 'Show'}
                  </button>
                </div>
                {showPaid && (
                  <ul className="mb-rows is-paid">
                    {paid.map((r) => (
                      <li key={r.id} className="mb-row" data-testid="month-row" data-date={r.date}>
                        <span className="mb-date" aria-hidden="true">
                          <b>{Number(r.date.slice(8))}</b>
                          <span>{weekday(r.date)}</span>
                        </span>
                        <span className="mb-row-text">
                          <button type="button" className="bill-name mb-row-name" onClick={() => onEdit(r.bill)}>
                            {r.bill.name}
                          </button>
                          <span className="mb-row-sub">
                            Paid {monthDay(r.date)} · {r.bill.autopay ? 'autopay' : 'by hand'}
                          </span>
                        </span>
                        <span className="mb-chip is-ok">Paid</span>
                        <span className="mb-row-amt">{money(r.amount)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </>
        )}
      </section>

      {bills.length > 0 && (
        <p className="mb-foot">
          <button type="button" className="mb-link" onClick={onAdd}>
            + Add a bill
          </button>
          <span className="mb-foot-right">
            {nextMonth && (
              <span data-testid="bills-next-month">
                {fmt(nextMonth.month, { month: 'long' })} looks like <b>{whole(nextMonth.total)}</b>
              </span>
            )}
            <button type="button" className="mb-link" onClick={() => onView('all')}>
              See all bills
            </button>
          </span>
        </p>
      )}
    </div>
  )
}

/** One column a month (one series, so no legend). Hover or focus a month for its total. */
function MonthsChart({ months }) {
  const [active, setActive] = useState(null)
  const max = Math.max(1, ...months.map((m) => m.total))
  const label = (m) =>
    `${fmt(m.month, { month: 'long', year: 'numeric' })}: ${whole(m.total)}${m.unknown ? ` (${m.unknown} without an amount)` : ''}`
  const average = months.reduce((c, m) => c + Math.round(m.total * 100), 0) / 100 / months.length
  return (
    <figure className="chart bills-months bl-chart" data-testid="bills-months">
      <div className="chart-plot" onMouseLeave={() => setActive(null)}>
        <div className="chart-cols">
          {months.map((m, i) => (
            <div
              key={m.month}
              className={`chart-col ${i === 0 ? 'is-now' : ''} ${active === i ? 'is-active' : ''}`}
              onMouseEnter={() => setActive(i)}
              onFocus={() => setActive(i)}
              onBlur={() => setActive(null)}
              tabIndex={0}
              aria-label={label(m)}
              data-testid="bills-month-col"
            >
              <div className={`chart-bar ${m.total === 0 ? 'is-zero' : ''}`} style={{ height: m.total === 0 ? '2px' : `${(m.total / max) * 100}%` }} />
              {active === i && (
                <div className="chart-tip" role="status">
                  {label(m)}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
      <div className="bills-months-axis" aria-hidden="true">
        {months.map((m) => (
          <span key={m.month}>{fmt(m.month, { month: 'short' })}</span>
        ))}
      </div>
      <figcaption className="bl-muted bills-months-caption">About {whole(average)} a month on average</figcaption>
    </figure>
  )
}

// ---------- All bills: the full table ----------

function AllBills({ bills, today, monthName, actions, onEdit, desk = false }) {
  const [filter, setFilter] = useState('all')
  const [search, setSearch] = useState('')
  const ledger = billLedger(bills, today)
  const counts = filterCounts(ledger.rows)
  const rows = filterLedger(ledger.rows, filter, search)
  const cards = [
    { label: `Due in ${monthName}`, value: ledger.total, id: 'ledger-total' },
    { label: 'Paid', value: ledger.paid, id: 'ledger-paid', tone: 'pos' },
    { label: 'Still to pay', value: ledger.toPay, id: 'ledger-to-pay' },
    { label: 'Overdue', value: ledger.overdue, id: 'ledger-overdue', tone: ledger.overdue > 0 ? 'neg' : undefined },
  ]
  return (
    <div className={`bl-all ${desk ? 'mb-all' : ''}`} data-testid="bills-ledger">
      <div className="bl-cards">
        {cards.map((c) => (
          <div key={c.id} className="bl-card bl-sum" data-testid={c.id}>
            <p className="bl-eyebrow">{c.label}</p>
            <p className={`bl-sum-value ${c.tone ? `bl-${c.tone}` : ''}`}>{formatMoney(c.value)}</p>
          </div>
        ))}
      </div>
      <section className="bl-card bl-ledger" aria-label="All bills">
        <div className="bl-tools">
          <div className="bl-filters" role="group" aria-label="Show">
            {LEDGER_FILTERS.map((f) => (
              <button key={f.id} type="button" className={`bl-filter ${filter === f.id ? 'is-on' : ''}`} aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}>
                {f.label} <span>{counts[f.id]}</span>
              </button>
            ))}
          </div>
          <input type="search" className="bl-search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search bills…" aria-label="Search bills" />
        </div>
        {ledger.rows.length === 0 ? (
          <p className="bl-muted bl-empty">No bills yet. Press Add bill to add your first one.</p>
        ) : rows.length === 0 ? (
          <p className="bl-muted bl-empty">No bills match.</p>
        ) : (
          <table className="bl-table">
            <thead>
              <tr>
                <th scope="col">
                  <span className="visually-hidden">Paid</span>
                </th>
                <th scope="col">Bill</th>
                <th scope="col">Due</th>
                <th scope="col" className="bl-col-status">
                  Status
                </th>
                <th scope="col" className="bl-col-often">
                  How often
                </th>
                <th scope="col" className="num bl-col-month">
                  Per month
                </th>
                <th scope="col" className="num">
                  Amount
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className={`bl-row-${r.status}`} data-testid="ledger-row">
                  <td>
                    {r.status === 'paid' ? (
                      r.canUndo ? (
                        <button type="button" className="bl-tick is-on" onClick={() => actions.undo(r.bill.id)} aria-label={`Undo payment for "${r.bill.name}"`}>
                          ✓
                        </button>
                      ) : (
                        <span className="bl-tick is-on" aria-label="Paid">
                          ✓
                        </span>
                      )
                    ) : (
                      <button type="button" className="bl-tick" onClick={() => actions.pay(r.bill.id)} aria-label={`Mark "${r.bill.name}" paid`} />
                    )}
                  </td>
                  <td>
                    <span className="bl-name">
                      <button type="button" className="bill-name" onClick={() => onEdit(r.bill)}>
                        {r.bill.name}
                      </button>
                      {r.bill.autopay && <span className="badge autopay">Autopay</span>}
                    </span>
                  </td>
                  <td className="bl-due">
                    {r.status === 'paid' ? (r.bill.dueDate && !r.bill.done ? `Next ${monthDay(r.bill.dueDate)}` : '—') : shortDay(r.date)}
                    <small data-testid="ledger-when">
                      {r.status === 'paid' ? `Paid ${monthDay(r.date)}` : r.status === 'overdue' ? lateText(r.date, today) : dueIn(r.date, today).label}
                    </small>
                  </td>
                  <td className="bl-col-status">
                    <StatusChip status={r.status} />
                  </td>
                  <td className="muted bl-col-often">{r.schedule}</td>
                  <td className="num muted bl-col-month">{r.monthly == null ? '—' : `≈ ${formatMoney(r.monthly)}`}</td>
                  <td className="num">
                    <b>{money(r.amount)}</b>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td />
                <th scope="row" colSpan={2} className="bl-foot-label" data-testid="ledger-foot">
                  Total · {formatMoney(ledger.paid)} paid · {formatMoney(ledger.toPay)} to go
                </th>
                <td className="bl-col-status" />
                <td className="bl-col-often" />
                <td className="num muted bl-col-month" data-testid="monthly-total">
                  ≈ {formatMoney(ledger.monthly)}
                </td>
                <td className="num">
                  <b>{formatMoney(ledger.total)}</b>
                </td>
              </tr>
            </tfoot>
          </table>
        )}
      </section>
      {desk && (
        <section className="mb-card mb-months" aria-labelledby="bl-months-title" data-testid="bills-months-card">
          <h2 id="bl-months-title" className="mb-card-title">
            Next 6 months
          </h2>
          <MonthsChart months={nextMonths(bills, today)} />
        </section>
      )}
    </div>
  )
}

// ---------- History ----------

function PaidHistory({ history, actions, onEdit }) {
  return (
    <section className="mb-narrow mb-history" aria-labelledby="paid-title">
      <h2 className="visually-hidden" id="paid-title">
        Paid in the last 3 months
      </h2>
      {history.every((g) => g.items.length === 0) ? (
        <div className="mb-card mb-empty">
          <p>No bills paid in the last 3 months. Press Mark paid on a bill when you pay it.</p>
        </div>
      ) : (
        history.map((g) => (
          <div key={g.month} className="mb-card mb-flush" data-testid="paid-month">
            <h3 className="mb-history-head">
              <span>{fmt(g.month, { month: 'long', year: 'numeric' })}</span>
              <span className="mb-history-total">{formatMoney(g.total)} paid</span>
            </h3>
            {g.items.length === 0 ? (
              <p className="mb-quiet">Nothing paid.</p>
            ) : (
              <ul className="mb-rows">
                {g.items.map(({ bill, payment, canUndo }) => (
                  <li key={payment.id} className="mb-row" data-testid="paid-row">
                    <span className="mb-history-date">Paid {monthDay(payment.paidOn)}</span>
                    <span className="mb-row-text">
                      <button type="button" className="bill-name mb-row-name" onClick={() => onEdit(bill)}>
                        {bill.name}
                      </button>
                    </span>
                    {canUndo && (
                      <button type="button" className="mb-link" onClick={() => actions.undo(bill.id)} aria-label={`Undo payment for "${bill.name}"`}>
                        Undo
                      </button>
                    )}
                    <span className="mb-row-amt">{money(payment.amount)}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))
      )}
    </section>
  )
}

// ---------- Subscriptions (Step 40) ----------

const monthYear = (key) => fmt(key, { month: 'short', year: 'numeric' })

/** "+$1.08 (+9.1%)" in red for a rise, green for a drop. */
export function PriceChange({ change }) {
  const { text, tone } = describeChange(change)
  return <span className={`price-change is-${tone}`}>{text}</span>
}

/** The computer's Subscriptions view: what they come to, a tile each, then price rises and past ones. */
function SubscriptionTiles({ subs, onOpen, onAdd }) {
  const { active, past } = subs
  const rises = priceRises(subs)
  const next = active.filter((s) => s.bill.dueDate).sort((a, b) => (a.bill.dueDate < b.bill.dueDate ? -1 : 1))[0]
  return (
    <div className="mb-subs" data-testid="subscriptions">
      <div className="mb-stats">
        <div className="mb-stat">
          <p className="mb-label">Every month</p>
          <p className="mb-mid" data-testid="subs-monthly-total">
            <span data-testid="stat-subs-month">{formatMoney(subs.monthlyTotal)}</span>
          </p>
          <p className="mb-sub">{plural(active.length, 'subscription')}</p>
        </div>
        <div className="mb-stat">
          <p className="mb-label">Every year</p>
          <p className="mb-mid" data-testid="stat-subs-year">
            {formatMoney(subs.yearlyTotal)}
          </p>
          <p className="mb-sub">what they add up to in a year</p>
        </div>
        <div className="mb-stat">
          <p className="mb-label">Renews next</p>
          <p className="mb-mid is-text" data-testid="subs-next">
            {next ? `${next.bill.name}, ${monthDay(next.bill.dueDate)}` : '—'}
          </p>
          <p className="mb-sub">{next ? money(next.bill.amount) : 'Nothing coming up'}</p>
        </div>
      </div>

      {rises.map((r) => (
        <p key={r.bill.id} className="mb-banner is-warn" data-testid="price-rise">
          <b>A price is going up.</b> {r.bill.name} goes up {formatMoney(r.change)} in {fmt(r.date, { month: 'long' })}.
        </p>
      ))}

      <div className="mb-tiles">
        {active.map(({ bill, yearly, lastChange }) => {
          const { category, account } = bill.subscription
          return (
            <article key={bill.id} className="mb-card mb-tile" data-testid="subscription-row">
              <div className="mb-tile-top">
                <span className="mb-av" aria-hidden="true">
                  {bill.name.trim().charAt(0).toUpperCase()}
                </span>
                <span className="mb-row-text">
                  <button type="button" className="bill-name mb-tile-name" onClick={() => onOpen(bill)}>
                    {bill.name}
                  </button>
                  <span className="mb-row-sub mb-clip">{[category, account].filter(Boolean).join(' · ') || 'Subscription'}</span>
                </span>
              </div>
              <p className="mb-tile-price">
                <span className="mb-mid">{money(bill.amount)}</span>{' '}
                <small>
                  {bill.repeat ? describeRepeat(bill.repeat).toLowerCase() : 'one time'}
                  {yearly != null && ` · ${formatMoney(yearly)} a year`}
                </small>
                {lastChange && (
                  <span className={`mb-chip ${lastChange.change > 0 ? 'is-warn' : 'is-ok'}`} data-testid="sub-last-change">
                    {describeChange(lastChange).text} · {lastChange.planned ? 'from ' : ''}
                    {monthYear(lastChange.date)}
                  </span>
                )}
              </p>
              <p className="mb-tile-foot">
                <span>{bill.dueDate && !bill.done ? `Renews ${monthDay(bill.dueDate)}` : 'No next date'}</span>
                <span>{bill.autopay ? 'Autopay' : 'By hand'}</span>
              </p>
            </article>
          )
        })}
        <button type="button" className="mb-tile-add" onClick={onAdd}>
          + Add a subscription
        </button>
      </div>
      {active.length === 0 && (
        <p className="mb-quiet mb-subs-empty">No subscriptions yet. Add one, or open a bill and tick &ldquo;This is a subscription&rdquo; to keep its price history.</p>
      )}

      {past.length > 0 && (
        <section className="mb-card mb-flush" aria-labelledby="past-subs-title" data-testid="past-subscriptions">
          <h2 className="mb-history-head" id="past-subs-title">
            <span>Past subscriptions</span>
            <span className="mb-history-total">{past.length}</span>
          </h2>
          <ul className="mb-rows">
            {past.map(({ bill, lastPrice }) => {
              const { started, endedOn, category } = bill.subscription
              return (
                <li key={bill.id} className="mb-row" data-testid="past-subscription-row">
                  <span className="mb-history-date">{endedOn ? `Ended ${monthYear(endedOn)}` : 'Ended'}</span>
                  <span className="mb-row-text">
                    <button type="button" className="bill-name mb-row-name" onClick={() => onOpen(bill)}>
                      {bill.name}
                    </button>
                    <span className="mb-row-sub">{[category, started && `since ${started}`].filter(Boolean).join(' · ')}</span>
                  </span>
                  <span className="mb-row-amt is-quiet">{money(lastPrice)}</span>
                </li>
              )
            })}
          </ul>
        </section>
      )}
    </div>
  )
}

/** Phone: the subscriptions as a small table. */
function SubscriptionsSection({ subs, onOpen }) {
  const { active } = subs
  return (
    <section className="task-section" aria-labelledby="subs-title" data-testid="subscriptions">
      <h2 className="section-title" id="subs-title">
        Subscriptions <span className="section-count">{active.length}</span>
      </h2>
      {active.length === 0 ? (
        <p className="empty-state">
          No subscriptions yet. Open a bill and tick &ldquo;This is a subscription&rdquo; to keep its price history.
        </p>
      ) : (
        <div className="bill-table-wrap">
          <table className="bill-table subs-table">
            <thead>
              <tr>
                <th scope="col">Subscription</th>
                <th scope="col" className="num">
                  Price
                </th>
                <th scope="col" className="num">
                  Per month
                </th>
              </tr>
            </thead>
            <tbody>
              {active.map(({ bill, monthly }) => {
                const { category, account } = bill.subscription
                return (
                  <tr key={bill.id} data-testid="subscription-row">
                    <td>
                      <span className="sub-name">
                        <button type="button" className="bill-name" onClick={() => onOpen(bill)}>
                          {bill.name}
                        </button>
                        {(category || account) && <span className="sub-detail">{[category, account].filter(Boolean).join(' · ')}</span>}
                      </span>
                    </td>
                    <td className="num">{money(bill.amount)}</td>
                    <td className="num">{monthly == null ? '—' : `≈ ${formatMoney(monthly)}`}</td>
                  </tr>
                )
              })}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row" colSpan={2}>
                  About per month <span className="sub-year">({formatMoney(subs.yearlyTotal)} a year)</span>
                </th>
                <td className="num" data-testid="subs-monthly-total">
                  <strong>{formatMoney(subs.monthlyTotal)}</strong>
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </section>
  )
}

function PastSubscriptions({ past, onOpen }) {
  return (
    <section className="task-section" aria-labelledby="past-subs-title" data-testid="past-subscriptions">
      <h2 className="section-title" id="past-subs-title">
        Past subscriptions <span className="section-count">{past.length}</span>
      </h2>
      <div className="bill-table-wrap">
        <ul className="bill-list">
          {past.map(({ bill, lastPrice }) => {
            const { started, endedOn, category } = bill.subscription
            return (
              <li key={bill.id} className="bill-row is-paid" data-testid="past-subscription-row">
                <span className="bill-date">{endedOn ? `Ended ${monthYear(endedOn)}` : 'Ended'}</span>
                <span className="sub-name">
                  <button type="button" className="bill-name" onClick={() => onOpen(bill)}>
                    {bill.name}
                  </button>
                  <span className="sub-detail">{[category, started && `since ${started}`].filter(Boolean).join(' · ')}</span>
                </span>
                <span className="bill-amount">{money(lastPrice)}</span>
              </li>
            )
          })}
        </ul>
      </div>
    </section>
  )
}

/** Inside the bill form: every price, newest first, with the change from the one before. */
function PriceTimeline({ bill, today }) {
  const history = priceHistory(bill, today).reverse()
  return (
    <section className="price-timeline" aria-label="Price history" data-testid="price-history">
      <h3 className="field-label">Price history</h3>
      {history.length === 0 ? (
        <p className="field-hint">No prices yet. Each time you press Paid, or change the amount, it&rsquo;s added here.</p>
      ) : (
        <ol className="price-list">
          {history.map((p, i) => (
            <li key={i} className={`price-item ${p.planned ? 'is-planned' : ''}`} data-testid="price-item">
              <span className="price-date">{fmt(p.date, { month: 'short', day: 'numeric', year: 'numeric' })}</span>
              <span className="price-amount">{formatMoney(p.amount)}</span>
              <span className="price-note">
                {p.change ? <PriceChange change={p} /> : null}
                {p.planned ? <span className="badge">Planned</span> : null}
                {p.note && p.note !== 'Paid' ? <span className="muted">{p.note}</span> : p.kind === 'paid' ? <span className="muted">Paid</span> : null}
              </span>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}

// ---------- Moving bills out of tasks (one time) ----------

function MoveBillsPanel({ candidates, onMove, onLater }) {
  const [chosen, setChosen] = useState(() => new Set(candidates.filter((c) => c.selected).map((c) => c.task.id)))
  const toggle = (id) =>
    setChosen((s) => {
      const next = new Set(s)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  return (
    <section className="card move-bills" aria-labelledby="move-bills-title" data-testid="move-bills">
      <h3 className="card-title" id="move-bills-title">
        Move your bills out of tasks
      </h3>
      <p className="card-text">
        Bills now have their own list, so they no longer show up on Today, Upcoming or the Planner. These Finance tasks
        could become bills. The ones with an amount are ticked. Untick anything that should stay a task, like a to-do.
        Earlier paid copies become each bill's payment history.
      </p>
      <ul className="move-list">
        {candidates.map(({ task, name, paidCount }) => (
          <li key={task.id}>
            <label className="move-row">
              <input type="checkbox" checked={chosen.has(task.id)} onChange={() => toggle(task.id)} />
              <span className="move-names">
                <span className="move-new">{name}</span>
                {name !== task.title && <span className="move-old">was "{task.title}"</span>}
              </span>
              <span className="move-detail">
                {task.amount != null ? formatMoney(task.amount) : 'no amount'}
                {task.repeat ? ` · ${describeRepeat(task.repeat)}` : ''}
                {paidCount ? ` · ${paidCount} paid` : ''}
              </span>
            </label>
          </li>
        ))}
      </ul>
      <p className="card-text muted">An untouched copy of your data is kept in this browser before anything moves.</p>
      <div className="button-row">
        <button type="button" className="button button-primary" disabled={chosen.size === 0} onClick={() => onMove([...chosen])}>
          Move {chosen.size} to Bills
        </button>
        <button type="button" className="button button-ghost" onClick={onLater}>
          Not now
        </button>
      </div>
    </section>
  )
}

// ---------- Add / edit a bill ----------

export function BillForm({ bill, asSubscription = false, today = todayKey(), budgetCategories = [], onSave, onDelete, onClose }) {
  const editing = Boolean(bill)
  const [name, setName] = useState(bill?.name ?? '')
  const [amount, setAmount] = useState(bill?.amount != null ? bill.amount.toFixed(2) : '')
  const [dueDate, setDueDate] = useState(bill?.dueDate ?? todayKey())
  const [repeatPreset, setRepeatPreset] = useState(editing ? presetFor(bill.repeat) : 'monthly')
  const [customInterval, setCustomInterval] = useState(String(bill?.repeat?.interval ?? 2))
  const [customUnit, setCustomUnit] = useState(bill?.repeat?.unit ?? 'month')
  const [autopay, setAutopay] = useState(bill?.autopay ?? false)
  const [notes, setNotes] = useState(bill?.notes ?? '')
  const [budgetCategory, setBudgetCategory] = useState(bill?.budgetCategory ?? '')
  const [isSub, setIsSub] = useState(Boolean(bill?.subscription) || (!bill && asSubscription))
  const [subCategory, setSubCategory] = useState(bill?.subscription?.category ?? '')
  const [subAccount, setSubAccount] = useState(bill?.subscription?.account ?? '')
  const [subStarted, setSubStarted] = useState(bill?.subscription?.started ?? '')
  const [subEnded, setSubEnded] = useState(bill?.subscription?.endedOn ?? '')
  const [error, setError] = useState('')
  const badAmount = Number.isNaN(parseAmount(amount))

  const submit = (e) => {
    e.preventDefault()
    if (!name.trim()) return setError('Please give the bill a name.')
    if (badAmount) return setError('Enter the amount in dollars, like 12.50 (or leave it empty).')
    let repeat = null
    if (repeatPreset === 'custom') {
      const n = Number(customInterval)
      if (!Number.isInteger(n) || n < 1 || n > MAX_INTERVAL) return setError(`Repeat every must be a whole number from 1 to ${MAX_INTERVAL}.`)
      repeat = { unit: customUnit, interval: n }
    } else if (repeatPreset !== 'none') repeat = REPEAT_PRESETS.find((p) => p.id === repeatPreset).repeat
    if (repeat && !dueDate) return setError('A repeating bill needs a due date.')
    const changedSchedule = !editing || dueDate !== bill.dueDate || presetFor(bill.repeat) !== repeatPreset || repeatPreset === 'custom'
    onSave({
      name,
      amount: parseAmount(amount),
      ...(changedSchedule ? { dueDate: dueDate || null, repeat } : {}),
      autopay,
      notes,
      budgetCategory: budgetCategory || null,
      subscription: isSub ? { category: subCategory, account: subAccount, started: subStarted, endedOn: subEnded || null } : null,
    })
  }

  return (
    <Modal title={editing ? 'Edit bill' : asSubscription ? 'New subscription' : 'New bill'} onClose={onClose} labelledBy="bill-form-title">
      <form onSubmit={submit} className="task-form mb-bill-form" noValidate data-testid="bill-form">
        <label className="field">
          <span className="field-label">Name</span>
          <input
            type="text"
            value={name}
            onChange={(e) => {
              setName(e.target.value)
              setError('')
            }}
            placeholder="e.g. Phone, Rent, Car insurance"
            maxLength={200}
            autoFocus={wideScreen()}
          />
        </label>
        <div className="field-row">
          <label className="field">
            <span className="field-label">Amount (optional)</span>
            <div className="money-input">
              <span aria-hidden="true">$</span>
              <input
                type="text"
                inputMode="decimal"
                value={amount}
                onChange={(e) => {
                  setAmount(e.target.value)
                  setError('')
                }}
                onBlur={() => {
                  const n = parseAmount(amount)
                  if (n !== null && !Number.isNaN(n)) setAmount(n.toFixed(2))
                }}
                placeholder="0.00"
                aria-label="Amount"
                aria-invalid={badAmount}
              />
            </div>
          </label>
          <label className="field">
            <span className="field-label">{editing && bill.done ? 'Was due' : 'Next due'}</span>
            <input type="date" value={dueDate ?? ''} onChange={(e) => setDueDate(e.target.value)} aria-label="Next due" />
          </label>
        </div>
        <div className="field-row">
          <label className="field">
            <span className="field-label">Repeat</span>
            <select value={repeatPreset} onChange={(e) => setRepeatPreset(e.target.value)} aria-label="Repeat">
              {REPEAT_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.id === 'none' ? 'One time' : p.label}
                </option>
              ))}
            </select>
          </label>
          {repeatPreset === 'custom' ? (
            <div className="field">
              <span className="field-label" id="bill-every-label">
                Every
              </span>
              <div className="every-row" role="group" aria-labelledby="bill-every-label">
                <input
                  type="number"
                  min={1}
                  max={MAX_INTERVAL}
                  value={customInterval}
                  onChange={(e) => setCustomInterval(e.target.value)}
                  aria-label="Repeat every (number)"
                />
                <select value={customUnit} onChange={(e) => setCustomUnit(e.target.value)} aria-label="Repeat unit">
                  {REPEAT_UNITS.map((u) => (
                    <option key={u} value={u}>
                      {u}s
                    </option>
                  ))}
                </select>
              </div>
            </div>
          ) : (
            <label className="field checkbox-field">
              <input type="checkbox" checked={autopay} onChange={(e) => setAutopay(e.target.checked)} />
              <span>
                Autopay
                <span className="field-hint">Paid automatically; press Paid to confirm it went through.</span>
              </span>
            </label>
          )}
        </div>
        {repeatPreset === 'custom' && (
          <label className="field checkbox-field">
            <input type="checkbox" checked={autopay} onChange={(e) => setAutopay(e.target.checked)} />
            <span>Autopay</span>
          </label>
        )}
        {budgetCategories.length > 0 && (
          <label className="field">
            <span className="field-label">Budget category (optional)</span>
            <select value={budgetCategory} onChange={(e) => setBudgetCategory(e.target.value)} aria-label="Budget category">
              <option value="">None</option>
              {['fixed', 'variable'].map((group) => (
                <optgroup key={group} label={group === 'fixed' ? 'Fixed' : 'Variable'}>
                  {budgetCategories
                    .filter((c) => c.group === group)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                </optgroup>
              ))}
              {budgetCategory && !budgetCategories.some((c) => c.id === budgetCategory) && <option value={budgetCategory}>(a deleted category)</option>}
            </select>
            <span className="field-hint">Shows this bill under that category on the Budget page.</span>
          </label>
        )}
        <label className="field checkbox-field">
          <input type="checkbox" checked={isSub} onChange={(e) => setIsSub(e.target.checked)} />
          <span>
            This is a subscription
            <span className="field-hint">Keeps its price history and lists it under Subscriptions.</span>
          </span>
        </label>
        {isSub && (
          <fieldset className="sub-fields" data-testid="subscription-fields">
            <legend className="visually-hidden">Subscription details</legend>
            <div className="field-row">
              <label className="field">
                <span className="field-label">Category (optional)</span>
                <input type="text" value={subCategory} onChange={(e) => setSubCategory(e.target.value)} placeholder="e.g. Music, Streaming" maxLength={100} />
              </label>
              <label className="field">
                <span className="field-label">Card or account (optional)</span>
                <input type="text" value={subAccount} onChange={(e) => setSubAccount(e.target.value)} placeholder="Which card it's billed to" maxLength={100} />
              </label>
            </div>
            <div className="field-row">
              <label className="field">
                <span className="field-label">Started (optional)</span>
                <input type="text" value={subStarted} onChange={(e) => setSubStarted(e.target.value)} placeholder="e.g. Jan 2025" maxLength={100} />
              </label>
              <label className="field">
                <span className="field-label">Cancelled on (optional)</span>
                <input type="date" value={subEnded} onChange={(e) => setSubEnded(e.target.value)} aria-label="Cancelled on" />
              </label>
            </div>
            {subEnded && <p className="field-hint">From this day it&rsquo;s no longer due, and it moves to Past subscriptions.</p>}
            {editing && bill.subscription && <PriceTimeline bill={bill} today={today} />}
          </fieldset>
        )}
        <label className="field">
          <span className="field-label">Notes (optional)</span>
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} maxLength={2000} />
        </label>
        {error && (
          <p className="field-error" role="alert">
            {error}
          </p>
        )}
        <div className="modal-actions">
          {editing && (
            <button type="button" className="button button-danger-ghost form-delete" onClick={onDelete}>
              Delete
            </button>
          )}
          <button type="button" className="button button-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="button button-primary">
            {editing ? 'Save' : 'Add bill'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

// ---------- Import bills ----------

/** Shows exactly what an "Import bills" file will do, before anything changes. */
export function BillsImportDialog({ plan, onCancel, onConfirm }) {
  const { updates, additions } = plan
  const nothing = updates.length + additions.length === 0
  return (
    <Modal title="Import bills?" onClose={onCancel} width={560} labelledBy="bills-import-title">
      <p className="modal-message">Nothing else changes, and no bills are removed. You can edit any of these afterwards.</p>
      {updates.length > 0 && (
        <section className="import-group" data-testid="import-updates">
          <h3 className="routine-group-title">
            Update {updates.length} existing {updates.length === 1 ? 'bill' : 'bills'}
          </h3>
          <ul className="import-list">
            {updates.map(({ entry, bill }) => (
              <li key={bill.id}>
                <span>{bill.name}</span>
                <span className="import-detail">
                  {money(entry.amount)}
                  {entry.autopay ? ' · Autopay' : ''}
                  {entry.subscription ? ` · Subscription${entry.subscription.prices.length ? `, ${entry.subscription.prices.length} past prices` : ''}` : ''}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {additions.length > 0 && (
        <section className="import-group" data-testid="import-additions">
          <h3 className="routine-group-title">
            Add {additions.length} new {additions.length === 1 ? 'bill' : 'bills'}
          </h3>
          <ul className="import-list">
            {additions.map((b) => (
              <li key={b.name}>
                <span>{b.name}</span>
                <span className="import-detail">
                  {money(b.amount)}
                  {b.repeat ? ` · ${describeRepeat(b.repeat)}` : ''}
                  {b.dueDate ? ` · next ${fmt(b.dueDate, { month: 'short', day: 'numeric', year: 'numeric' })}` : ''}
                  {b.autopay ? ' · Autopay' : ''}
                  {b.subscription ? (b.subscription.endedOn ? ' · Past subscription' : ' · Subscription') : ''}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <div className="modal-actions">
        <button type="button" className="button button-ghost" onClick={onCancel}>
          Cancel
        </button>
        <button type="button" className="button button-primary" onClick={onConfirm} disabled={nothing}>
          Import bills
        </button>
      </div>
    </Modal>
  )
}

