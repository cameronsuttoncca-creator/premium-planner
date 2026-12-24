// Keeping accounts in the app (Step 103): the "Last check-in was N days ago · Check in" line with
// "+ Add account", the monthly check-in panel (design CK1: every account on one list, type the new
// balance or tap Same, net worth updates as you go) and the add / change / close account panel.
import { useState } from 'react'
import { formatMoney } from '../lib/money'
import { CHECK_IN_DAYS, KINDS, balancesAge, checkInGroups, monthLabelOf, previewNet, totalsOf } from '../lib/accountsApp'
import { Modal } from './Modal'
import { REWARD_TYPES } from '../lib/moneyPlans'

const whole = (n) => formatMoney(n ?? 0, { whole: true })
const owedGroup = (g) => g === 'cards' || g === 'loans'
const shortDay = (key) => new Date(`${key}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })

/** How a balance was worked out: what you typed, then what your transactions did to it (Step 210). */
function SinceNote({ account }) {
  const s = account.since
  if (!s) return null
  const change = account.group === 'cards' ? -s.change : s.change
  return (
    <p className="field-hint" data-testid="account-since">
      {s.count > 0
        ? `${formatMoney(s.from)} on ${shortDay(s.on)}, then ${change < 0 ? '−' : '+'}${formatMoney(Math.abs(change))} from ${s.count} ${s.count === 1 ? 'transaction' : 'transactions'} since.`
        : `As of ${shortDay(s.on)}. New transactions in this account change it.`}{' '}
      Earlier ones were already part of it. If your bank shows something else, type that.
    </p>
  )
}

export function BalancesBar({ budget, today, actions, variant = null }) {
  const [checking, setChecking] = useState(false)
  const [adding, setAdding] = useState(false)
  const age = balancesAge(budget, today)
  const open = (budget.accounts?.list ?? []).filter((a) => !a.closed)
  const stale = open.length > 0 && (age == null || age > CHECK_IN_DAYS)
  return (
    <>
      {stale && (
        <button type="button" className={`ac-stale${variant === 'head' ? ' is-head' : ''}`} onClick={() => setChecking(true)} data-testid="balances-stale">
          <span>
            {age == null ? <b>Balances not checked in yet</b> : <>Last check-in was <b>{age} days ago</b></>}
          </span>
          <span className="ac-stale-go">Check in ›</span>
        </button>
      )}
      <div className="ac-bar" data-testid="balances-bar">
        <button type="button" className="button button-ghost" onClick={() => setAdding(true)}>
          {variant === 'head' ? '＋ Account' : '＋ Add account'}
        </button>
        {open.length > 0 && (
          <button type="button" className={`button ac-check-button${variant === 'head' ? ' button-primary' : ''}`} onClick={() => setChecking(true)}>
            {variant === 'head' ? 'Check in balances' : 'Check in'}
          </button>
        )}
      </div>
      {checking && (
        <CheckInPanel
          budget={budget}
          today={today}
          onClose={() => setChecking(false)}
          onSave={(values) => {
            actions.checkIn(values)
            setChecking(false)
          }}
        />
      )}
      {adding && <AccountForm onClose={() => setAdding(false)} onSave={(fields) => actions.add(fields)} />}
    </>
  )
}

/** A typed balance: digits and a point, with a minus in front when overdrawn (Step 188). */
const balanceText = (v, canOwe) => (canOwe && /^\s*[-−]/.test(v) ? '-' : '') + v.replace(/[^0-9.]/g, '')
const flip = (v) => (v.startsWith('-') ? v.slice(1) : `-${v}`)

/** Phone keypads often have no minus, so a button turns a balance into an overdrawn one. */
function MinusButton({ value, name, onChange }) {
  const on = value.startsWith('-')
  return (
    <button type="button" className={`ac-minus${on ? ' is-on' : ''}`} aria-pressed={on} aria-label={`${name} is overdrawn`} title="Overdrawn (below zero)" onClick={() => onChange(flip(value))}>
      ±
    </button>
  )
}

export function CheckInPanel({ budget, today, onSave, onClose }) {
  const [values, setValues] = useState({})
  const groups = checkInGroups(budget)
  const all = groups.flatMap((g) => g.accounts)
  const done = all.filter((a) => a.id in values && values[a.id] !== '').length
  const before = totalsOf(all).net
  const after = previewNet(budget, values).net
  const lastMonth = budget.netWorth?.history?.filter((h) => h.month !== monthLabelOf(today)).at(-1)
  const change = lastMonth ? after - lastMonth.netWorth : after - before
  const month = monthLabelOf(today).split(' ')[0]
  const fullMonth = new Date(`${today}T12:00:00`).toLocaleDateString(undefined, { month: 'long' })
  return (
    <Modal title={`${fullMonth} check-in`} onClose={onClose} labelledBy="checkin-title" width={520}>
      <div className="ac-checkin" data-testid="checkin">
        <div className="ac-preview">
          <span className="ac-eyebrow">Net worth after this check-in</span>
          <b data-testid="checkin-net">{whole(after)}</b>
          {change !== 0 && (
            <span className={`ac-change ${change < 0 ? 'is-down' : ''}`}>
              {change < 0 ? '▼' : '▲'} {whole(Math.abs(change))} {lastMonth ? `since ${lastMonth.month.split(' ')[0]}` : 'from before'}
            </span>
          )}
        </div>
        <p className="ac-progress" data-testid="checkin-progress">
          {done} of {all.length} updated · the rest keep following your transactions
        </p>
        {groups.map((g) => (
          <section key={g.group} className="ac-group">
            <h3>{g.label}</h3>
            {g.accounts.map((a) => {
              const typed = a.id in values && values[a.id] !== ''
              return (
                <div key={a.id} className="ac-row" data-testid="checkin-row">
                  <div className="ac-row-text">
                    <b>{a.name}</b>
                    <span>
                      {[a.institution, owedGroup(a.group) ? 'owed' : null, `${a.since?.count ? 'now' : 'last'} ${whole(a.balance)}`].filter(Boolean).join(' · ')}
                    </span>
                  </div>
                  <button type="button" className="text-button ac-same" onClick={() => setValues((v) => ({ ...v, [a.id]: String(a.balance ?? 0) }))}>
                    Same
                  </button>
                  {g.group === 'cash' && <MinusButton name={a.name} value={values[a.id] || String(a.balance ?? 0)} onChange={(v) => setValues((x) => ({ ...x, [a.id]: v }))} />}
                  <label className={`ac-input ${typed ? 'is-done' : ''}`}>
                    <span aria-hidden="true">$</span>
                    <input
                      inputMode="decimal"
                      aria-label={`${a.name} balance`}
                      placeholder={String(a.balance ?? 0)}
                      value={values[a.id] ?? ''}
                      onChange={(e) => setValues((v) => ({ ...v, [a.id]: balanceText(e.target.value, !owedGroup(a.group)) }))}
                    />
                  </label>
                </div>
              )
            })}
          </section>
        ))}
        <button type="button" className="button button-primary phone-wide-button" onClick={() => onSave(Object.fromEntries(Object.entries(values).filter(([, v]) => v !== '' && v !== '-')))}>
          Save {month} check-in
        </button>
      </div>
    </Modal>
  )
}

// Batch 2 (item 1): a card's rewards, typed by hand on App (kind, balance, what it's worth).
const numText = (v) => (v != null ? String(v) : '')
const copiedNum = (txt) => {
  const n = Number(String(txt ?? '').replace(/[^0-9.]/g, ''))
  return txt && Number.isFinite(n) ? String(n) : ''
}

export function AccountForm({ account = null, onSave, onClose, onCloseAccount, rewards, copiedRewards = null, onRewards = null }) {
  const showRewards = rewards !== undefined && onRewards
  const [r, setR] = useState(() => ({
    type: rewards?.type ?? (copiedRewards?.type && /point/i.test(copiedRewards.type) ? 'Points' : copiedRewards?.type && /mile/i.test(copiedRewards.type) ? 'Miles' : 'Cash back'),
    balance: rewards ? (rewards.type === 'Cash back' && rewards.balance != null ? rewards.balance.toFixed(2) : numText(rewards.balance)) : copiedNum(copiedRewards?.balance),
    value: rewards ? numText(rewards.value) : copiedRewards?.value != null ? String(copiedRewards.value) : '',
  }))
  const setRw = (k) => (e) => setR({ ...r, [k]: k === 'type' ? e.target.value : e.target.value.replace(/[^0-9.]/g, '') })
  const [f, setF] = useState({
    name: account?.name ?? '',
    institution: account?.institution ?? '',
    group: account?.group ?? 'cash',
    balance: account ? String(account.balance ?? 0) : '',
    limit: account?.limit != null ? String(account.limit) : '',
  })
  const [error, setError] = useState('')
  const [sure, setSure] = useState(false)
  const set = (k) => (e) => setF({ ...f, [k]: k === 'balance' ? balanceText(e.target.value, !owedGroup(f.group)) : k === 'limit' ? e.target.value.replace(/[^0-9.]/g, '') : e.target.value })
  const save = (e) => {
    e.preventDefault()
    const problem = onSave({ ...f, balance: f.balance === '-' ? 0 : f.balance || 0 })
    if (problem) return setError(problem)
    if (showRewards && (r.balance !== '' || r.value !== '' || rewards)) {
      onRewards(r.balance === '' && r.value === '' ? null : { type: r.type, balance: r.balance === '' ? null : Number(r.balance), value: r.value === '' ? null : Number(r.value) })
    }
    onClose()
  }
  return (
    <Modal title={account ? account.name : 'Add an account'} onClose={onClose} labelledBy="account-form-title" width={460}>
      <form className="ac-form" onSubmit={save} data-testid="account-form">
        <label>
          <span>Name</span>
          <input value={f.name} onChange={set('name')} placeholder="e.g. Checking" autoFocus={!account} />
        </label>
        <div className="ac-form-two">
          <label>
            <span>Bank</span>
            <input value={f.institution} onChange={set('institution')} placeholder="e.g. Bank A" />
          </label>
          <label>
            <span>Kind</span>
            <select value={f.group} onChange={set('group')}>
              {KINDS.map((k) => (
                <option key={k.group} value={k.group}>
                  {k.label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="ac-form-two">
          <label>
            <span>{owedGroup(f.group) ? 'Owed now' : 'Balance now'}</span>
            <input inputMode="decimal" value={f.balance} onChange={set('balance')} placeholder="0" />
          </label>
          {f.group === 'cash' && (
            <label className="ac-overdrawn">
              <input type="checkbox" checked={f.balance.startsWith('-')} onChange={() => setF({ ...f, balance: flip(f.balance) })} />
              <span>Overdrawn (below zero)</span>
            </label>
          )}
          {f.group === 'cards' && (
            <label>
              <span>Limit</span>
              <input inputMode="decimal" value={f.limit} onChange={set('limit')} placeholder="Optional" />
            </label>
          )}
        </div>
        {account && <SinceNote account={account} />}
        {showRewards && f.group === 'cards' && (
          <fieldset className="ac-rewards" data-testid="account-rewards">
            <legend>Rewards</legend>
            <div className="ac-form-three">
              <label>
                <span>Kind</span>
                <select value={r.type} onChange={setRw('type')} aria-label="Rewards kind">
                  {REWARD_TYPES.map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
              </label>
              <label>
                <span>{r.type === 'Cash back' ? 'Balance ($)' : `Balance (${r.type.toLowerCase()})`}</span>
                <input inputMode="decimal" value={r.balance} onChange={setRw('balance')} placeholder="0" aria-label="Rewards balance" />
              </label>
              {r.type !== 'Cash back' && (
                <label>
                  <span>Worth ($)</span>
                  <input inputMode="decimal" value={r.value} onChange={setRw('value')} placeholder="Optional" aria-label="Rewards worth" />
                </label>
              )}
            </div>
            <p className="field-hint">{rewards?.updatedOn ? `Last typed ${rewards.updatedOn}.` : copiedRewards?.balance ? 'Filled in from your spreadsheet copy. Saving keeps your own number from now on.' : 'Type what the card\u2019s app or statement shows.'}</p>
          </fieldset>
        )}
        {error && (
          <p className="tx-error" role="alert">
            {error}
          </p>
        )}
        <div className="txf-actions">
          {account && onCloseAccount && (
            <button
              type="button"
              className={`button ${sure ? 'button-danger' : 'button-ghost'}`}
              onClick={() => {
                if (!sure) return setSure(true)
                onCloseAccount()
                onClose()
              }}
            >
              {sure ? 'Close it for sure' : 'Close account'}
            </button>
          )}
          <button type="submit" className="button button-primary txf-save">
            {account ? 'Save' : 'Add account'}
          </button>
        </div>
        {account && <p className="field-hint">Closing hides the account. Past months in your net worth history don&apos;t change.</p>}
      </form>
    </Modal>
  )
}
