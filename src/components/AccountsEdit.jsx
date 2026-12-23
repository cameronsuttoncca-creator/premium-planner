// Keeping accounts in the app (Step 103): the "Balances are N days old · Check in" line with
// "+ Add account", the monthly check-in panel (design CK1: every account on one list, type the new
// balance or tap Same, net worth updates as you go) and the add / change / close account panel.
import { useState } from 'react'
import { formatMoney } from '../lib/money'
import { CHECK_IN_DAYS, KINDS, balancesAge, checkInGroups, monthLabelOf, previewNet, totalsOf } from '../lib/accountsApp'
import { Modal } from './Modal'
import { REWARD_TYPES } from '../lib/moneyPlans'

const whole = (n) => formatMoney(n ?? 0, { whole: true })
const owedGroup = (g) => g === 'cards' || g === 'loans'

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
            Balances are <b>{age == null ? 'not checked in yet' : `${age} days old`}</b>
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
          {done} of {all.length} updated · accounts you leave stay as they are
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
                      {[a.institution, owedGroup(a.group) ? 'owed' : null, `last ${whole(a.balance)}`].filter(Boolean).join(' · ')}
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

/**
 * The check-in as a page (Meridian, on a computer): every account on one list, the net worth it
 * would give beside it. The same values and the same save as the phone's panel above.
 */
export function CheckInPage({ budget, today, onSave, onClose }) {
  const [values, setValues] = useState({})
  const groups = checkInGroups(budget)
  const all = groups.flatMap((g) => g.accounts)
  const typed = (a) => a.id in values && values[a.id] !== ''
  const done = all.filter(typed).length
  const before = totalsOf(all)
  const after = previewNet(budget, values)
  const lastMonth = budget.netWorth?.history?.filter((h) => h.month !== monthLabelOf(today)).at(-1)
  const change = after.net - before.net
  const month = monthLabelOf(today).split(' ')[0]
  const day = new Date(`${today}T12:00:00`).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })
  const set = (id, v) => setValues((x) => ({ ...x, [id]: v }))
  const undo = (id) =>
    setValues((x) => {
      const next = { ...x }
      delete next[id]
      return next
    })
  const initials = (a) => (a.institution || a.name).trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase()
  const signedWhole = (n) => `${n < 0 ? '−' : '+'}${whole(Math.abs(n))}`
  return (
    <div className="mc-split" data-testid="checkin">
      <section className="mc-card is-flush" aria-labelledby="checkin-title">
        <div className="mc-ck-head">
          <div>
            <h2 className="mc-h2" id="checkin-title">
              Check in balances
            </h2>
            <p className="mc-sub">{day} · type what the bank shows, or press Same</p>
          </div>
          {done < all.length && (
            <button type="button" className="mc-link" onClick={() => setValues((v) => ({ ...Object.fromEntries(all.filter((a) => !typed(a)).map((a) => [a.id, String(a.balance ?? 0)])), ...v }))}>
              Mark the rest Same
            </button>
          )}
        </div>
        {groups.map((g) => (
          <div key={g.group} role="group" aria-label={g.label}>
            <p className="mc-label mc-ck-group">{g.label}</p>
            {g.accounts.map((a) => {
              const isDone = typed(a)
              const now = isDone ? Number(values[a.id]) : null
              const same = isDone && Number.isFinite(now) && now === (a.balance ?? 0)
              const diff = isDone && Number.isFinite(now) ? now - (a.balance ?? 0) : null
              return (
                <div key={a.id} className={`mc-ck-row ${isDone ? 'is-done' : ''}`} data-testid="checkin-row">
                  <span className="mc-av" aria-hidden="true">
                    {initials(a)}
                  </span>
                  <div className="mc-li-text">
                    <span className="mc-t">{a.name}</span>
                    <span className="mc-s">{[a.institution, `${owedGroup(a.group) ? 'Owed' : 'Was'} ${whole(a.balance)}`].filter(Boolean).join(' · ')}</span>
                  </div>
                  {isDone && same && <span className="mc-chip is-pos">Same</span>}
                  {isDone && !same && diff != null && <span className={`mc-chip ${(diff < 0) === owedGroup(a.group) ? 'is-pos' : 'is-neg'}`}>{signedWhole(diff)}</span>}
                  {isDone ? (
                    <button type="button" className="mc-link" onClick={() => undo(a.id)} aria-label={`Undo ${a.name}`}>
                      Undo
                    </button>
                  ) : (
                    <button type="button" className="mc-btn is-small" onClick={() => set(a.id, String(a.balance ?? 0))}>
                      Same
                    </button>
                  )}
                  {g.group === 'cash' && (
                    <button
                      type="button"
                      className="mc-ck-minus"
                      aria-pressed={(values[a.id] ?? '').startsWith('-')}
                      aria-label={`${a.name} is overdrawn`}
                      title="Overdrawn (below zero)"
                      onClick={() => set(a.id, flip(values[a.id] || String(a.balance ?? 0)))}
                    >
                      ±
                    </button>
                  )}
                  <label className="mc-ck-input">
                    <span aria-hidden="true">$</span>
                    <input
                      inputMode="decimal"
                      aria-label={`${a.name} balance`}
                      placeholder="New amount"
                      value={values[a.id] ?? ''}
                      onChange={(e) => set(a.id, balanceText(e.target.value, !owedGroup(a.group)))}
                    />
                  </label>
                </div>
              )
            })}
          </div>
        ))}
      </section>
      <aside className="mc-card is-dark mc-ck-live" aria-label="Net worth after this check-in">
        <p className="mc-label">Net worth after this check-in</p>
        <p className="mc-big" data-testid="checkin-net">
          {whole(after.net)}
        </p>
        <p className="mc-sub">
          {change !== 0 ? <span className={change < 0 ? 'mc-neg' : 'mc-pos'}>{signedWhole(change)}</span> : 'No change'} from this check-in · was {whole(before.net)}
          {lastMonth ? ` · ${whole(lastMonth.netWorth)} at ${lastMonth.month.split(' ')[0]} month-end` : ''}
        </p>
        <span className="mc-bar" aria-hidden="true">
          <i style={{ width: `${all.length ? (done / all.length) * 100 : 0}%` }} />
        </span>
        <p className="mc-sub" data-testid="checkin-progress">
          {done} of {all.length} updated · accounts you leave stay as they are
        </p>
        <div className="mc-ck-two">
          <div>
            <span className="mc-label">You have</span>
            <b className="mc-mid">{whole(after.own)}</b>
          </div>
          <div>
            <span className="mc-label">You owe</span>
            <b className="mc-mid">{whole(after.owe)}</b>
          </div>
        </div>
        <div className="mc-ck-actions">
          <button type="button" className="mc-btn is-primary is-wide" onClick={() => onSave(Object.fromEntries(Object.entries(values).filter(([, v]) => v !== '' && v !== '-')))}>
            Save {month} check-in
          </button>
          <button type="button" className="mc-btn" onClick={onClose}>
            Cancel
          </button>
        </div>
      </aside>
    </div>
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
