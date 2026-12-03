// The Bills page (bills = Finance tasks, optionally with an amount and Autopay),
// and the pop-up that previews an "Import bills" file before anything changes.

import { formatDueLabel, formatLongDate, fromDateKey, todayKey } from '../lib/dates'
import { addDays } from '../lib/dates'
import { getPriority } from '../lib/constants'
import { billsBetween, monthSummary, paidHistory, recurringBills, totalOf } from '../lib/bills'
import { formatMoney } from '../lib/money'
import { describeRepeat } from '../lib/repeat'
import { CheckIcon, PlusIcon, RepeatIcon } from './Icons'
import { Modal } from './Modal'

const COMING_UP_DAYS = 30
const fmt = (key, options) => fromDateKey(key).toLocaleDateString(undefined, options)
const money = (amount) => (amount == null ? '—' : formatMoney(amount))
const paidDay = (task) => todayKey(new Date(task.completedAt))

function Stat({ label, value, tone, testId }) {
  return (
    <div className={`bill-stat ${tone ? `tone-${tone}` : ''}`} data-testid={testId}>
      <span className="bill-stat-label">{label}</span>
      <span className="bill-stat-value">{value}</span>
    </div>
  )
}

function PaidCheck({ task, onToggle }) {
  return (
    <button
      type="button"
      className="check"
      style={{ '--ring': getPriority(task.priority).color }}
      onClick={() => onToggle(task.id)}
      aria-pressed={task.completed}
      aria-label={task.completed ? `Mark "${task.title}" as not paid` : `Mark "${task.title}" as paid`}
    >
      <CheckIcon size={13} />
    </button>
  )
}

export function BillsView({ tasks, now, onAddBill, onToggle, onEdit }) {
  const today = todayKey(now)
  const month = monthSummary(tasks, today)
  const upcoming = billsBetween(tasks, today, addDays(today, COMING_UP_DAYS), today)
  const recurring = recurringBills(tasks)
  const history = paidHistory(tasks, today)
  const monthName = fmt(month.monthStart, { month: 'long' })

  return (
    <div className="view bills-view">
      <header className="view-header">
        <div>
          <p className="eyebrow">{formatLongDate(now)}</p>
          <h1>Bills</h1>
          <p className="subtitle">
            {month.toPay > 0
              ? `${formatMoney(month.toPay)} still to pay in ${monthName}.`
              : month.paid > 0
                ? `Everything for ${monthName} is paid.`
                : 'Bills are tasks in the Finance category. Add an amount to see totals.'}
          </p>
        </div>
        <button type="button" className="button button-primary" onClick={onAddBill}>
          <PlusIcon size={16} /> Add bill
        </button>
      </header>

      <section className="bill-stats" aria-label={`${monthName} at a glance`}>
        <Stat label={`Due in ${monthName}`} value={formatMoney(month.total)} testId="stat-total" />
        <Stat label="Paid" value={formatMoney(month.paid)} tone="success" testId="stat-paid" />
        <Stat label="Still to pay" value={formatMoney(month.toPay)} tone={month.toPay > 0 ? 'accent' : undefined} testId="stat-to-pay" />
      </section>
      {month.unknown > 0 && (
        <p className="field-hint bills-unknown">
          {month.unknown} {month.unknown === 1 ? 'bill this month has' : 'bills this month have'} no amount yet, so the
          totals leave {month.unknown === 1 ? 'it' : 'them'} out. Click a bill to add one.
        </p>
      )}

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
                    <PaidCheck task={b.task} onToggle={onToggle} />
                  )}
                  <span className={`bill-date ${!b.preview && b.date < today ? 'is-overdue' : ''}`}>
                    {formatDueLabel(b.date, today)}
                  </span>
                  {b.preview ? (
                    <span className="bill-name">
                      <span className="visually-hidden">Preview: </span>
                      {b.task.title}
                    </span>
                  ) : (
                    <button type="button" className="bill-name" onClick={() => onEdit(b.task)}>
                      {b.task.title}
                    </button>
                  )}
                  {b.task.autopay && <span className="badge autopay">Autopay</span>}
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
          <p className="empty-state">No repeating bills yet. Make a Finance task repeat (e.g. monthly) and it shows here.</p>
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
                {recurring.rows.map(({ task, schedule, monthly }) => (
                  <tr key={task.id} data-testid="recurring-row">
                    <td>
                      <button type="button" className="bill-name" onClick={() => onEdit(task)}>
                        {task.title}
                      </button>
                      {task.autopay && <span className="badge autopay">Autopay</span>}
                    </td>
                    <td className="muted">{schedule}</td>
                    <td className="muted">{fmt(task.dueDate, { month: 'short', day: 'numeric', year: 'numeric' })}</td>
                    <td className="num">{money(task.amount)}</td>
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
        {history.every((g) => g.tasks.length === 0) ? (
          <p className="empty-state">No bills paid in the last 3 months. Tick a bill when you pay it.</p>
        ) : (
          history.map((g) => (
            <div key={g.month} className="paid-month" data-testid="paid-month">
              <h3 className="routine-group-title">
                {fmt(g.month, { month: 'long', year: 'numeric' })}
                <span className="paid-month-total">{formatMoney(g.total)} paid</span>
              </h3>
              {g.tasks.length === 0 ? (
                <p className="dash-empty">Nothing paid.</p>
              ) : (
                <ul className="bill-list">
                  {g.tasks.map((t) => (
                    <li key={t.id} className="bill-row is-paid" data-testid="paid-row">
                      <PaidCheck task={t} onToggle={onToggle} />
                      <span className="bill-date">Paid {fmt(paidDay(t), { month: 'short', day: 'numeric' })}</span>
                      <button type="button" className="bill-name" onClick={() => onEdit(t)}>
                        {t.title}
                      </button>
                      <span className="bill-amount">{money(t.amount)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))
        )}
      </section>
    </div>
  )
}

/** Shows exactly what an "Import bills" file will do, before anything changes. */
export function BillsImportDialog({ plan, onCancel, onConfirm }) {
  const { updates, additions } = plan
  const nothing = updates.length + additions.length === 0
  return (
    <Modal title="Import bills?" onClose={onCancel} width={560} labelledBy="bills-import-title">
      <p className="modal-message">
        Nothing else changes, and no tasks are removed. You can edit any of these afterwards.
      </p>
      {updates.length > 0 && (
        <section className="import-group" data-testid="import-updates">
          <h3 className="routine-group-title">Add amounts to {updates.length} existing {updates.length === 1 ? 'task' : 'tasks'}</h3>
          <ul className="import-list">
            {updates.map(({ bill, tasks }) => (
              <li key={bill.title}>
                <span>{tasks[0].title}</span>
                <span className="import-detail">
                  {money(bill.amount)}
                  {bill.autopay ? ' · Autopay' : ''}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {additions.length > 0 && (
        <section className="import-group" data-testid="import-additions">
          <h3 className="routine-group-title">Add {additions.length} new {additions.length === 1 ? 'bill' : 'bills'}</h3>
          <ul className="import-list">
            {additions.map((b) => (
              <li key={b.title}>
                <span>{b.title}</span>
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
