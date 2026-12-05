// The Bills page. Bills are their own list, separate from tasks: add or edit them
// with the bill form, press "Paid" when you pay one, and "Undo" if that was a mistake.
// Also: the one-time "move your bills out of tasks" review list, and the pop-up that
// previews an "Import bills" file before anything changes.

import { useState } from 'react'
import { addDays, formatDueLabel, formatLongDate, fromDateKey, todayKey } from '../lib/dates'
import { billsBetween, dueIn, monthSummary, nextMonths, paidHistory, planBillMove, recurringBills, totalOf } from '../lib/bills'
import { formatMoney, parseAmount } from '../lib/money'
import { MAX_INTERVAL, REPEAT_PRESETS, REPEAT_UNITS, describeRepeat, presetFor } from '../lib/repeat'
import { PlusIcon, RepeatIcon } from './Icons'
import { ConfirmDialog, Modal } from './Modal'
import { Stat } from './Budget'
import { useNarrowScreen, wideScreen } from '../hooks/useNarrowScreen'
import { BillsSide } from './BillsSide'

const COMING_UP_DAYS = 30
const fmt = (key, options) => fromDateKey(key).toLocaleDateString(undefined, options)
const money = (amount) => (amount == null ? '—' : formatMoney(amount))

/** `actions`: { add, edit, remove, pay, undo, move } */
export function BillsView({ bills, tasks, billsMoved, now, actions }) {
  const today = todayKey(now)
  const [form, setForm] = useState(null) // null | {} (new) | { bill }
  const [toDelete, setToDelete] = useState(null)
  const [moveLater, setMoveLater] = useState(false)
  const month = monthSummary(bills, today)
  const upcoming = billsBetween(bills, today, addDays(today, COMING_UP_DAYS), today)
  const recurring = recurringBills(bills)
  const history = paidHistory(bills, today)
  const monthName = fmt(month.monthStart, { month: 'long' })
  const moveList = billsMoved || moveLater ? [] : planBillMove(tasks)
  const edit = (bill) => setForm({ bill })
  const narrow = useNarrowScreen()

  return (
    <div className={`view bills-view ${narrow ? '' : 'is-wide'}`}>
      <header className="view-header">
        <div>
          <p className="eyebrow">{formatLongDate(now)}</p>
          <h1>Bills</h1>
          <p className="subtitle">
            {month.toPay > 0
              ? `${formatMoney(month.toPay)} still to pay in ${monthName}.`
              : month.paid > 0
                ? `Everything for ${monthName} is paid.`
                : bills.length
                  ? `Nothing due in ${monthName}.`
                  : 'Add your bills to see what’s due and what you’ve paid.'}
          </p>
        </div>
        <button type="button" className="button button-primary fab" onClick={() => setForm({})}>
          <PlusIcon size={16} /> <span className="fab-label">Add bill</span>
        </button>
      </header>

      {moveList.length > 0 && (
        <MoveBillsPanel
          candidates={moveList}
          onMove={(ids) => actions.move(ids)}
          onLater={() => setMoveLater(true)}
        />
      )}

      {narrow && (
        <section className="bill-stats" aria-label={`${monthName} at a glance`}>
          <Stat label={`Due in ${monthName}`} value={formatMoney(month.total)} testId="stat-total" />
          <Stat label="Paid" value={formatMoney(month.paid)} tone="success" testId="stat-paid" />
          <Stat label="Still to pay" value={formatMoney(month.toPay)} tone={month.toPay > 0 ? 'accent' : undefined} testId="stat-to-pay" />
        </section>
      )}
      {month.unknown > 0 && (
        <p className="field-hint bills-unknown">
          {month.unknown} {month.unknown === 1 ? 'bill this month has' : 'bills this month have'} no amount yet, so the
          totals leave {month.unknown === 1 ? 'it' : 'them'} out. Click a bill to add one.
        </p>
      )}

      {/* A computer: the lists on the left, the summary cards on the right (above the lists on a smaller screen). */}
      <div className={narrow ? undefined : 'budget-layout'}>
      <div className="budget-main">
      <section className="task-section" aria-labelledby="coming-up-title">
        <h2 className="section-title" id="coming-up-title">
          Coming up · next {COMING_UP_DAYS} days <span className="section-count">{upcoming.length}</span>
        </h2>
        {upcoming.length === 0 ? (
          <p className="empty-state">No bills due in the next {COMING_UP_DAYS} days.</p>
        ) : (
          <div className="bill-table-wrap">
            <ul className="bill-list">
              {upcoming.map((b) => (
                <li key={b.id} className={`bill-row ${b.preview ? 'is-preview' : ''}`} data-testid="bill-row">
                  {b.preview ? (
                    <span className="bill-check-space" title="A repeat coming up">
                      <RepeatIcon size={14} />
                    </span>
                  ) : (
                    <button
                      type="button"
                      className="button button-ghost button-small bill-pay"
                      onClick={() => actions.pay(b.bill.id)}
                      aria-label={`Mark "${b.bill.name}" paid`}
                    >
                      Paid
                    </button>
                  )}
                  <span className={`bill-date ${!b.preview && b.date < today ? 'is-overdue' : ''}`}>{formatDueLabel(b.date, today)}</span>
                  {!narrow && <DueIn date={b.date} today={today} preview={b.preview} />}
                  {b.preview ? (
                    <span className="bill-name">
                      <span className="visually-hidden">Preview: </span>
                      {b.bill.name}
                    </span>
                  ) : (
                    <button type="button" className="bill-name" onClick={() => edit(b.bill)}>
                      {b.bill.name}
                    </button>
                  )}
                  {b.bill.autopay && <span className="badge autopay">Autopay</span>}
                  <span className="bill-amount">{money(b.amount)}</span>
                </li>
              ))}
            </ul>
            <p className="bill-total" data-testid="coming-up-total">
              Total <strong>{formatMoney(totalOf(upcoming))}</strong>
            </p>
          </div>
        )}
      </section>

      <section className="task-section" aria-labelledby="recurring-title">
        <h2 className="section-title" id="recurring-title">
          Recurring bills <span className="section-count">{recurring.rows.length}</span>
        </h2>
        {recurring.rows.length === 0 ? (
          <p className="empty-state">No repeating bills yet. Add a bill and set it to repeat (e.g. monthly).</p>
        ) : (
          <div className="bill-table-wrap">
            <table className="bill-table">
              <thead>
                <tr>
                  <th scope="col">Bill</th>
                  <th scope="col">How often</th>
                  <th scope="col">Next due</th>
                  <th scope="col" className="num">
                    Amount
                  </th>
                  <th scope="col" className="num">
                    Per month
                  </th>
                </tr>
              </thead>
              <tbody>
                {recurring.rows.map(({ bill, schedule, monthly }) => (
                  <tr key={bill.id} data-testid="recurring-row">
                    <td>
                      <button type="button" className="bill-name" onClick={() => edit(bill)}>
                        {bill.name}
                      </button>
                      {bill.autopay && <span className="badge autopay">Autopay</span>}
                    </td>
                    <td className="muted">{schedule}</td>
                    <td className="muted">{fmt(bill.dueDate, { month: 'short', day: 'numeric', year: 'numeric' })}</td>
                    <td className="num">{money(bill.amount)}</td>
                    <td className="num">{monthly == null ? '—' : `≈ ${formatMoney(monthly)}`}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row" colSpan={4}>
                    About per month
                  </th>
                  <td className="num" data-testid="monthly-total">
                    <strong>{formatMoney(recurring.monthlyTotal)}</strong>
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </section>

      <section className="task-section" aria-labelledby="paid-title">
        <h2 className="section-title tone-success" id="paid-title">
          Paid · last 3 months
        </h2>
        {history.every((g) => g.items.length === 0) ? (
          <p className="empty-state">No bills paid in the last 3 months. Press Paid on a bill when you pay it.</p>
        ) : (
          history.map((g) => (
            <div key={g.month} className="paid-month" data-testid="paid-month">
              <h3 className="routine-group-title">
                {fmt(g.month, { month: 'long', year: 'numeric' })}
                <span className="paid-month-total">{formatMoney(g.total)} paid</span>
              </h3>
              {g.items.length === 0 ? (
                <p className="dash-empty">Nothing paid.</p>
              ) : (
                <ul className="bill-list">
                  {g.items.map(({ bill, payment, canUndo }) => (
                    <li key={payment.id} className="bill-row is-paid" data-testid="paid-row">
                      <span className="bill-date">Paid {fmt(payment.paidOn, { month: 'short', day: 'numeric' })}</span>
                      <button type="button" className="bill-name" onClick={() => edit(bill)}>
                        {bill.name}
                      </button>
                      {canUndo && (
                        <button
                          type="button"
                          className="text-button bill-undo"
                          onClick={() => actions.undo(bill.id)}
                          aria-label={`Undo payment for "${bill.name}"`}
                        >
                          Undo
                        </button>
                      )}
                      <span className="bill-amount">{money(payment.amount)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))
        )}
      </section>

      </div>
      {!narrow && <BillsSide month={month} months={nextMonths(bills, today)} />}
      </div>

      {form && (
        <BillForm
          bill={form.bill}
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

/** Computer only: "Today", "In 5 days", "Overdue 2 days" next to a coming-up bill. */
function DueIn({ date, today, preview }) {
  const due = dueIn(date, today)
  // A repeat that's coming up is never overdue (only its earlier date can be).
  if (preview && due.tone === 'overdue') return null
  return (
    <span className={`bill-due tone-${due.tone}`} data-testid="bill-due">
      {due.label}
    </span>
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

export function BillForm({ bill, onSave, onDelete, onClose }) {
  const editing = Boolean(bill)
  const [name, setName] = useState(bill?.name ?? '')
  const [amount, setAmount] = useState(bill?.amount != null ? bill.amount.toFixed(2) : '')
  const [dueDate, setDueDate] = useState(bill?.dueDate ?? todayKey())
  const [repeatPreset, setRepeatPreset] = useState(editing ? presetFor(bill.repeat) : 'monthly')
  const [customInterval, setCustomInterval] = useState(String(bill?.repeat?.interval ?? 2))
  const [customUnit, setCustomUnit] = useState(bill?.repeat?.unit ?? 'month')
  const [autopay, setAutopay] = useState(bill?.autopay ?? false)
  const [notes, setNotes] = useState(bill?.notes ?? '')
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
    })
  }

  return (
    <Modal title={editing ? 'Edit bill' : 'New bill'} onClose={onClose} labelledBy="bill-form-title">
      <form onSubmit={submit} className="task-form" noValidate data-testid="bill-form">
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
