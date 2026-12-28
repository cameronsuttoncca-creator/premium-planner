// Goals, debt, investments and the card rotation kept in the app (Step 104, Step D; designs GL1,
// DB1, IN1). The forms and controls the Other Financials tabs and Which card? show on Money source
// App: add or change a goal, add money to a goal with no account, the payoff order and "extra
// each month", each debt's rate and minimum, holdings, and a 12-month card-of-the-month rotation.
import { useState } from 'react'
import { formatMoney } from '../lib/money'
import { addMonths, monthText, monthsBetween } from '../lib/moneyPlans'
import { Modal } from './Modal'

const whole = (n) => formatMoney(n ?? 0, { whole: true })
const digits = (v) => v.replace(/[^0-9.]/g, '')
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

function Actions({ onDelete, deleteLabel, saveLabel }) {
  const [sure, setSure] = useState(false)
  return (
    <div className="txf-actions">
      {onDelete && (
        <button
          type="button"
          className={`button ${sure ? 'button-danger' : 'button-ghost'}`}
          onClick={() => (sure ? onDelete() : setSure(true))}
        >
          {sure ? `${deleteLabel} for sure` : deleteLabel}
        </button>
      )}
      <button type="submit" className="button button-primary txf-save">
        {saveLabel}
      </button>
    </div>
  )
}

const Problem = ({ text }) =>
  text ? (
    <p className="tx-error" role="alert">
      {text}
    </p>
  ) : null

// ---------- Goals ----------

export function GoalForm({ goal = null, accounts, today, onSave, onDelete, onClose }) {
  const [f, setF] = useState({
    name: goal?.name ?? '',
    target: goal?.target ? String(goal.target) : '',
    targetMonth: goal?.targetMonth ?? '',
    accountId: goal?.accountId ?? '',
    monthly: goal?.monthly ? String(goal.monthly) : '',
  })
  const [error, setError] = useState('')
  const set = (k) => (e) => setF({ ...f, [k]: k === 'target' || k === 'monthly' ? digits(e.target.value) : e.target.value })
  const linked = accounts.find((a) => a.id === f.accountId)
  const have = linked ? Math.max(0, linked.balance ?? 0) : (goal?.manual ? goal.current : 0) || 0
  const left = Math.max(0, Number(f.target || 0) - have)
  const months = f.targetMonth ? Math.max(1, monthsBetween(today.slice(0, 7), f.targetMonth)) : null
  const need = months && left > 0 ? Math.ceil(left / months) : null
  const save = (e) => {
    e.preventDefault()
    const problem = onSave({ ...f, accountId: f.accountId || null })
    if (problem) setError(problem)
    else onClose()
  }
  return (
    <Modal title={goal ? goal.name : 'Add a goal'} onClose={onClose} labelledBy="goal-form-title" width={460}>
      <form className="ac-form" onSubmit={save} data-testid="goal-form">
        <label>
          <span>Name</span>
          <input value={f.name} onChange={set('name')} placeholder="e.g. Emergency fund" autoFocus={!goal} />
        </label>
        <div className="ac-form-two">
          <label>
            <span>Target</span>
            <input inputMode="decimal" value={f.target} onChange={set('target')} placeholder="0" />
          </label>
          <label>
            <span>By (optional)</span>
            <input type="month" value={f.targetMonth} onChange={set('targetMonth')} min={today.slice(0, 7)} />
          </label>
        </div>
        <label>
          <span>Counts money in</span>
          <select value={f.accountId} onChange={set('accountId')}>
            <option value="">No account · I&apos;ll add money myself</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} ({whole(a.balance)})
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>You plan to add each month</span>
          <input inputMode="decimal" value={f.monthly} onChange={set('monthly')} placeholder="Optional" />
        </label>
        {need != null && (
          <p className="mp-banner" data-testid="goal-need">
            To make {monthText(f.targetMonth)} you need <b>{whole(need)} a month</b>.
          </p>
        )}
        <Problem text={error} />
        <Actions
          onDelete={
            goal &&
            (() => {
              onDelete()
              onClose()
            })
          }
          deleteLabel="Delete goal"
          saveLabel={goal ? 'Save' : 'Add goal'}
        />
      </form>
    </Modal>
  )
}

export function AddMoneyForm({ goal, onSave, onClose }) {
  const [amount, setAmount] = useState('')
  const [out, setOut] = useState(false)
  const n = Number(amount || 0)
  const after = Math.max(0, goal.current + (out ? -n : n))
  const save = (e) => {
    e.preventDefault()
    if (!(n > 0)) return
    onSave(out ? -n : n)
    onClose()
  }
  return (
    <Modal title={`${out ? 'Take out of' : 'Add to'} ${goal.name}`} onClose={onClose} labelledBy="add-money-title" width={400}>
      <form className="ac-form" onSubmit={save} data-testid="add-money">
        <div className="look-pills" role="group" aria-label="Add or take out">
          <button type="button" className={`look-pill ${!out ? 'is-selected' : ''}`} aria-pressed={!out} onClick={() => setOut(false)}>
            Add
          </button>
          <button type="button" className={`look-pill ${out ? 'is-selected' : ''}`} aria-pressed={out} onClick={() => setOut(true)}>
            Take out
          </button>
        </div>
        <label>
          <span>Amount</span>
          <input inputMode="decimal" value={amount} onChange={(e) => setAmount(digits(e.target.value))} placeholder="0" autoFocus />
        </label>
        <p className="field-hint">
          → {whole(after)} of {whole(goal.target)} · {goal.target ? Math.round((after / goal.target) * 100) : 0}%
        </p>
        <button type="submit" className="button button-primary txf-save" disabled={!(n > 0)}>
          {out ? `Take out ${whole(n)}` : `Add ${whole(n)}`}
        </button>
      </form>
    </Modal>
  )
}

// ---------- Debt ----------

const STEP = 25
export function DebtControls({ debt, onPlan, onTakeSheet }) {
  const s = debt.summary
  const [extra, setExtra] = useState(String(s.extraPayment ?? 0))
  // The extra can also change from outside (Step 202: taking the spreadsheet's numbers).
  const [shownExtra, setShownExtra] = useState(s.extraPayment)
  if (shownExtra !== s.extraPayment) {
    setShownExtra(s.extraPayment)
    setExtra(String(s.extraPayment ?? 0))
  }
  const changes = debt.sheetChanges ?? []
  const commit = (v) => onPlan({ extra: Math.max(0, Number(v) || 0) })
  return (
    <section className="bl-card mp-debt" data-testid="debt-plan">
      <p className="mp-order-note" data-testid="debt-order-rule">Paid highest interest first; with the same rate, in your spreadsheet&apos;s order.</p>
      <div className="mp-extra">
        <label htmlFor="debt-extra">Extra each month</label>
        <input
          id="debt-extra"
          type="range"
          min={0}
          max={1000}
          step={STEP}
          value={Math.min(1000, Number(extra) || 0)}
          onChange={(e) => setExtra(e.target.value)}
          onPointerUp={(e) => commit(e.currentTarget.value)}
          onKeyUp={(e) => commit(e.currentTarget.value)}
          onBlur={(e) => commit(e.currentTarget.value)}
          aria-valuetext={whole(Number(extra) || 0)}
        />
        <input
          className="mp-extra-num"
          inputMode="decimal"
          aria-label="Extra each month, dollars"
          value={extra}
          onChange={(e) => setExtra(digits(e.target.value))}
          onBlur={(e) => commit(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && commit(e.currentTarget.value)}
        />
      </div>
      <p className="mp-saves" data-testid="debt-saves">
        {debt.savedByExtra && (debt.savedByExtra.interest > 0 || debt.savedByExtra.months > 0)
          ? `Saves ${whole(debt.savedByExtra.interest)} interest · ${debt.savedByExtra.months} ${debt.savedByExtra.months === 1 ? 'month' : 'months'} sooner`
          : 'Paying extra goes to the first debt, then rolls to the next'}
      </p>
      {debt.missing.length > 0 && (
        <p className="mp-warn" data-testid="debt-missing">
          Add the interest rate and minimum for {debt.missing.join(', ')} to make the plan right.
        </p>
      )}
      {debt.noPlan && (
        <p className="mp-warn" role="alert">
          These payments don&apos;t cover the interest, so the debt never goes away. Raise a minimum or the extra.
        </p>
      )}
      {changes.length > 0 && (
        <details className="mp-sheet" data-testid="debt-sheet">
          <summary>Your spreadsheet copy has different numbers</summary>
          <ul>
            {changes.map((c) => (
              <li key={c.name}>
                <b>{c.name}</b>: {c.text}
              </li>
            ))}
          </ul>
          <p className="bl-muted">To get the latest first: Settings → Money → Copy from spreadsheet.</p>
          <button type="button" className="button button-ghost button-small" onClick={onTakeSheet}>
            Use these numbers
          </button>
        </details>
      )}
      {debt.left.length > 0 && <p className="bl-muted mp-left">Left out of the plan: {debt.left.map((d) => d.name).join(', ')}</p>}
    </section>
  )
}

const DEBT_KINDS = ['Student loan', 'Auto loan', 'Personal loan', 'Mortgage', 'Medical', 'Other']

/** Add or change one debt (Step 107: debts are their own list, so loan groups stay separate). */
export function DebtForm({ loan = null, today, onSave, onDelete, onClose }) {
  const [f, setF] = useState({
    name: loan?.name ?? '',
    lender: loan?.lender ?? '',
    type: loan?.type ?? 'Student loan',
    balance: loan?.balance != null ? String(loan.balance) : '',
    apr: loan?.apr != null ? String(loan.apr) : '',
    minimum: loan?.minimum != null ? String(loan.minimum) : '',
    promoEnd: loan?.promoEnd ?? '',
    nextDue: loan?.nextDue ?? '',
    laterApr: loan?.laterApr != null ? String(loan.laterApr) : '',
    laterFrom: loan?.laterFrom ?? '',
    last: loan?.last === true,
  })
  const [error, setError] = useState(null)
  const set = (k, clean = false) => (e) => setF({ ...f, [k]: clean ? digits(e.target.value) : e.target.value })
  const save = (e) => {
    e.preventDefault()
    const r = onSave({
      ...f,
      balance: f.balance === '' ? null : Number(f.balance),
      apr: f.apr === '' ? null : Number(f.apr),
      minimum: f.minimum === '' ? null : Number(f.minimum),
      promoEnd: f.promoEnd || null,
      nextDue: f.nextDue || null,
      laterApr: f.laterApr === '' ? null : Number(f.laterApr),
      laterFrom: f.laterFrom || null,
    })
    if (r) setError(r)
    else onClose()
  }
  const kinds = f.type && !DEBT_KINDS.includes(f.type) ? [f.type, ...DEBT_KINDS] : DEBT_KINDS
  return (
    <Modal title={loan ? loan.name : 'Add a debt'} onClose={onClose} labelledBy="debt-form-title" width={460}>
      <form className="ac-form" onSubmit={save} data-testid="debt-form">
        <label>
          <span>Name</span>
          <input value={f.name} onChange={set('name')} placeholder="e.g. Direct Subsidized (AA)" autoFocus={!loan} />
        </label>
        <div className="ac-form-two">
          <label>
            <span>Lender</span>
            <input value={f.lender} onChange={set('lender')} placeholder="e.g. Nelnet" />
          </label>
          <label>
            <span>Kind</span>
            <select value={f.type} onChange={set('type')}>
              {kinds.map((k) => (
                <option key={k} value={k}>
                  {k}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="ac-form-two">
          <label>
            <span>Still owed</span>
            <input inputMode="decimal" value={f.balance} onChange={set('balance', true)} placeholder="0.00" autoFocus={Boolean(loan)} />
          </label>
          <label>
            <span>Interest rate (APR %)</span>
            <input inputMode="decimal" value={f.apr} onChange={set('apr', true)} placeholder="e.g. 3.99" />
          </label>
        </div>
        <div className="ac-form-two">
          <label>
            <span>Minimum a month</span>
            <input inputMode="decimal" value={f.minimum} onChange={set('minimum', true)} placeholder="0" />
          </label>
          <label>
            <span>0% offer ends (optional)</span>
            <input type="month" value={f.promoEnd} onChange={set('promoEnd')} min={addMonths(today.slice(0, 7), -24)} />
          </label>
        </div>
        <div className="ac-form-two">
          <label>
            <span>Later rate (APR %, optional)</span>
            <input inputMode="decimal" value={f.laterApr} onChange={set('laterApr', true)} placeholder="e.g. 4.74" />
          </label>
          <label>
            <span>Later rate starts</span>
            <input type="month" value={f.laterFrom} onChange={set('laterFrom')} />
          </label>
        </div>
        <label>
          <span>Next payment due, if paid ahead (optional)</span>
          <input type="date" value={f.nextDue} onChange={set('nextDue')} />
        </label>
        <label className="tx-check">
          <input type="checkbox" checked={f.last} onChange={(e) => setF({ ...f, last: e.target.checked })} />
          <span>Pay this one last (it never gets the extra, like your auto loan)</span>
        </label>
        <p className="field-hint">An account from the same lender (like a Nelnet account) shows the total of its debts.</p>
        <Problem text={error} />
        <Actions saveLabel={loan ? 'Save' : 'Add debt'} onDelete={loan && onDelete ? () => (onDelete(), onClose()) : null} deleteLabel="Delete" />
      </form>
    </Modal>
  )
}

// ---------- Investments ----------

export function InvestForm({ account, onSave, onClose }) {
  const [f, setF] = useState({ contributions: account.contributions != null ? String(account.contributions) : '', notes: account.notes ?? '' })
  const save = (e) => {
    e.preventDefault()
    onSave({ contributions: f.contributions === '' ? null : Number(f.contributions), notes: f.notes })
    onClose()
  }
  return (
    <Modal title={account.name} onClose={onClose} labelledBy="invest-form-title" width={420}>
      <form className="ac-form" onSubmit={save} data-testid="invest-form">
        <p className="field-hint">The balance comes from your monthly check-in.</p>
        <label>
          <span>Put in this year</span>
          <input inputMode="decimal" value={f.contributions} onChange={(e) => setF({ ...f, contributions: digits(e.target.value) })} placeholder="0" autoFocus />
          {account.earlier && (
            <small className="field-hint" data-testid="invest-earlier">
              {account.earlier.year}: {formatMoney(account.earlier.amount)}
            </small>
          )}
        </label>
        <label>
          <span>Notes</span>
          <input value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} placeholder="Optional" />
        </label>
        <Actions saveLabel="Save" />
      </form>
    </Modal>
  )
}

export function HoldingForm({ holding = null, accountName, onSave, onDelete, onClose }) {
  const [f, setF] = useState({ ticker: holding?.ticker ?? '', name: holding?.name ?? '', shares: holding?.shares != null ? String(holding.shares) : '' })
  const [error, setError] = useState('')
  const save = (e) => {
    e.preventDefault()
    const problem = onSave({ ...f, shares: f.shares === '' ? null : Number(f.shares) })
    if (problem) setError(problem)
    else onClose()
  }
  return (
    <Modal title={holding ? `${holding.ticker || holding.name} in ${accountName}` : `Add a holding to ${accountName}`} onClose={onClose} labelledBy="holding-form-title" width={420}>
      <form className="ac-form" onSubmit={save} data-testid="holding-form">
        <div className="ac-form-two">
          <label>
            <span>Ticker</span>
            <input value={f.ticker} onChange={(e) => setF({ ...f, ticker: e.target.value.toUpperCase() })} placeholder="e.g. VTI" autoFocus={!holding} />
          </label>
          <label>
            <span>Shares</span>
            <input inputMode="decimal" value={f.shares} onChange={(e) => setF({ ...f, shares: digits(e.target.value) })} placeholder="0" />
          </label>
        </div>
        <label>
          <span>Fund name</span>
          <input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="e.g. Total stock market" />
        </label>
        <Problem text={error} />
        <Actions
          onDelete={
            holding &&
            (() => {
              onDelete()
              onClose()
            })
          }
          deleteLabel="Remove"
          saveLabel={holding ? 'Save' : 'Add holding'}
        />
      </form>
    </Modal>
  )
}

// ---------- Card of the month rotation (Which card?) ----------

export function RotationGrid({ rotation, cards, month, onSet }) {
  return (
    <section className="dash-card mp-rotation" data-testid="rotation">
      <h2 className="card-title">Card of the month</h2>
      <p className="field-hint">Pick the card to use each month. This month is outlined.</p>
      <div className="mp-rot-grid">
        {MONTHS.map((m, i) => {
          const k = String(i + 1)
          return (
            <label key={m} className={`mp-rot ${i + 1 === month ? 'is-now' : ''}`}>
              <span>{m}</span>
              <select value={rotation[k] ?? ''} onChange={(e) => onSet(i + 1, e.target.value || null)} aria-label={`${m} card`}>
                <option value="">—</option>
                {cards.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
          )
        })}
      </div>
    </section>
  )
}
