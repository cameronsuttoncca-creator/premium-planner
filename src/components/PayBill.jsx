// Batch 1 (item 15): the panel that opens when you mark a bill paid with money kept in the app.
import { useState } from 'react'
import { amountDue, dueIn, lastPayAccount } from '../lib/bills'
import { daysBetween } from '../lib/dates'
import { formatMoney, parseAmount } from '../lib/money'
import { Modal } from './Modal'
import { wideScreen } from '../hooks/useNarrowScreen'

/**
 * Batch 1 (item 15): marking a bill paid when money is kept in the app. The amount, the day it was
 * paid and the account are filled in and can be changed. Less than what's due is a part payment:
 * its transaction is added, and the bill stays due for the rest.
 */
export function PayBillPanel({ bill, accounts = [], today, onPay, onClose }) {
  const due = amountDue(bill)
  const paidSoFar = bill.amount != null && due != null ? Math.round((bill.amount - due) * 100) / 100 : 0
  const [amount, setAmount] = useState(due != null ? due.toFixed(2) : '')
  const [date, setDate] = useState(today)
  const [account, setAccount] = useState(lastPayAccount(bill))
  const value = parseAmount(amount)
  const ok = value != null && value > 0
  const rest = due != null && ok && value < due - 0.004 ? Math.round((due - value) * 100) / 100 : 0
  const wide = wideScreen() // the phone's panel is unchanged
  const late = bill.dueDate && bill.dueDate < today ? daysBetween(bill.dueDate, today) : 0
  const when = !bill.dueDate ? '' : late > 0 ? `${late} ${late === 1 ? 'day' : 'days'} late` : `Due ${dueIn(bill.dueDate, today).label.toLowerCase()}`
  return (
    <Modal title={`Pay ${bill.name}`} onClose={onClose} sheet={!wide} presentation="drawer" width={420} eyebrow={wide && when ? `${when} · ${bill.autopay ? 'autopay' : 'paid by hand'}` : null}>
      <form
        className="task-form mb-paybill"
        data-testid="pay-bill-form"
        onSubmit={(e) => {
          e.preventDefault()
          if (!ok) return
          onPay({ amount: value, date, account })
        }}
      >
        {paidSoFar > 0 && (
          <p className="pay-bill-note" data-testid="pay-bill-sofar">
            {formatMoney(paidSoFar)} paid so far · {formatMoney(due)} left
          </p>
        )}
        <div className="field-row">
          <label className="field">
            <span className="field-label">Amount paid</span>
            <div className="money-input">
              <span aria-hidden="true">$</span>
              <input type="text" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} aria-label="Amount paid" autoFocus={wideScreen()} />
            </div>
          </label>
          <label className="field">
            <span className="field-label">Paid on</span>
            <input type="date" value={date} max={today} onChange={(e) => setDate(e.target.value || today)} aria-label="Paid on" />
          </label>
        </div>
        <label className="field">
          <span className="field-label">Paid from (optional)</span>
          <input type="text" list="pay-bill-accounts" value={account} onChange={(e) => setAccount(e.target.value)} placeholder="e.g. Checking" aria-label="Paid from" maxLength={60} />
          <datalist id="pay-bill-accounts">
            {accounts.map((a) => (
              <option key={a} value={a} />
            ))}
          </datalist>
        </label>
        {rest > 0 && (
          <p className="pay-bill-note is-part" data-testid="pay-bill-part">
            Part payment: {formatMoney(rest)} stays due on this bill.
          </p>
        )}
        {wide && ok && (
          <p className="mb-paybill-note" data-testid="pay-bill-adds">
            Adds a {formatMoney(value)} payment to Transactions{rest > 0 ? '.' : bill.repeat && bill.dueDate ? ', and moves this bill to its next due date.' : ', and marks this bill as paid.'}
          </p>
        )}
        <div className="modal-actions">
          <button type="button" className="button" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="button button-primary" disabled={!ok}>
            Record {ok ? formatMoney(value) : 'payment'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
