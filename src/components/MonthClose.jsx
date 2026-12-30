// Month close (Step 284, design A "Just the questions"): what doesn't add up in a month, with a button to settle
// each thing, what changed most, and what is already checked. The rules are in lib/monthClose.js.

import { useMemo, useState } from 'react'
import { addDays } from '../lib/dates'
import { formatMoney, parseSignedAmount, parseAmount } from '../lib/money'
import { changeWords, closeActions, dayWord, explainGap, monthBefore, monthClose, monthsRange, monthWord, numberWord, startMonth } from '../lib/monthClose'
import { trackerNames } from '../lib/paychecks'
import { makeId } from '../lib/tasks'
import { accountChoices, billTxId } from '../lib/transactions'
import { useJournalLook } from '../lib/journalLook'
import { useNarrowScreen, wideScreen } from '../hooks/useNarrowScreen'
import { Spread } from './JournalMoney'
import { Modal } from './Modal'
import { TransactionForm } from './MoneyEntry'
import { PageEyebrow } from './PageEyebrow'

const plural = (n, one, many) => `${numberWord(n)} ${n === 1 ? one : many}`
const capital = (s) => s[0].toUpperCase() + s.slice(1)
const nameOf = (t) => t.description || 'No name'

/** A paycheck that came in: how much, when, and into which account. */
function CameIn({ q, accounts, today, onSave, onClose }) {
  const [amount, setAmount] = useState(q.amount ? q.amount.toFixed(2) : '')
  const [date, setDate] = useState(q.check.date)
  const [account, setAccount] = useState(q.deposit.account)
  const value = parseAmount(amount)
  const ok = value > 0
  return (
    <Modal title={capital(q.title.replace(/^Did /, '').replace(/ come in\?$/, ''))} onClose={onClose} width={440} sheet={!wideScreen()}>
      <form
        className="task-form"
        data-testid="close-pay-form"
        onSubmit={(e) => {
          e.preventDefault()
          if (ok) onSave({ amount: value, date, account })
        }}
      >
        <div className="field-row">
          <label className="field">
            <span className="field-label">Amount that came in</span>
            <input type="text" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus={wideScreen()} />
          </label>
          <label className="field">
            <span className="field-label">Came in on</span>
            <input type="date" value={date} max={today} onChange={(e) => setDate(e.target.value || q.check.date)} />
          </label>
        </div>
        <label className="field">
          <span className="field-label">Into which account</span>
          <input type="text" list="close-pay-accounts" value={account} onChange={(e) => setAccount(e.target.value)} maxLength={60} />
          <datalist id="close-pay-accounts">
            {accounts.map((a) => (
              <option key={a} value={a} />
            ))}
          </datalist>
        </label>
        <p className="field-hint">It’s marked on Paychecks and added to Transactions.</p>
        <div className="modal-actions">
          <button type="button" className="button button-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="button button-primary" disabled={!ok}>
            Save
          </button>
        </div>
      </form>
    </Modal>
  )
}

/** One account: what the planner has, what your bank shows, and where to look when they differ. */
function Balance({ row, gap, onBank, onUse, onAgain, onSee }) {
  const [typed, setTyped] = useState('')
  const n = parseSignedAmount(typed)
  const bank = Number.isFinite(n) ? (row.owed ? Math.max(0, n) : n) : null
  const say = (v) => `${formatMoney(v)}${row.owed ? ' owed' : ''}`
  return (
    <li className="mc-bal" data-testid="close-balance">
      <span className="mc-bal-name">{row.name}</span>
      <span className="mc-bal-ours">{row.ours == null ? 'No balance yet' : say(row.ours)}</span>
      {row.settled ? (
        <span className="mc-match">Matches</span>
      ) : row.typed ? (
        <span className="mc-bal-bank">Bank: {formatMoney(row.typed.bank)}</span>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (bank != null) onBank(bank)
          }}
        >
          <input type="text" inputMode="decimal" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Bank says" aria-label={`What your bank shows for ${row.name}`} autoComplete="off" enterKeyHint="done" />
          <button type="submit" className="button" disabled={bank == null} aria-label={`Check ${row.name}`}>
            Check
          </button>
        </form>
      )}
      {gap && (
        <div className="mc-gap" data-testid="close-gap">
          <p>
            <b>{formatMoney(Math.abs(row.typed.bank - row.ours))} apart.</b>{' '}
            {gap.hints.length ? '' : gap.need < 0 ? 'Look in your bank for spending that isn’t in the planner yet.' : 'Look for money that came in and isn’t in the planner, or spending here that your bank doesn’t have.'}
          </p>
          {gap.hints.map((h) => (
            <p key={h.text}>
              {h.text}{' '}
              {h.ids.length > 0 && (
                <button type="button" className="text-button" onClick={() => onSee(h.ids, nameOf({ description: row.name }))}>
                  See it
                </button>
              )}
            </p>
          ))}
          <div className="mc-buttons">
            <button type="button" className="button" onClick={onUse}>
              Use my bank’s {formatMoney(row.typed.bank)}
            </button>
            <button type="button" className="button button-ghost" onClick={onAgain}>
              Type it again
            </button>
          </div>
        </div>
      )}
    </li>
  )
}

export function MonthCloseView({ data, today, onChange, onPay, onEdit, onSee, onCategory, onTransactions, onToast }) {
  const narrow = useNarrowScreen()
  const { shown: journal } = useJournalLook()
  const inBook = journal && !narrow
  const compact = narrow || inBook // long questions open in a window of their own
  const [month, setMonth] = useState(() => startMonth(data.budget, today))
  const m = useMemo(() => monthClose(data, month, today), [data, month, today])
  const [form, setForm] = useState(null) // a paycheck being entered
  const [editing, setEditing] = useState(null) // the id of a transaction being sorted
  const [openKind, setOpenKind] = useState(null) // compact: 'sort' | 'moves' | 'balances'
  const [allAccounts, setAllAccounts] = useState(false)

  // What was asked while you're here, so a settled question stays with its tick.
  const [seen, setSeen] = useState({ month, items: {} })
  const fresh = m.questions.filter((q) => seen.month !== month || !(q.id in seen.items))
  if (seen.month !== month || fresh.length) setSeen({ month, items: { ...(seen.month === month ? seen.items : {}), ...Object.fromEntries(fresh.map((q) => [q.id, q.title])) } })
  const open = new Set(m.questions.map((q) => q.id))
  const leftIds = m.answered.flatMap((a) => a.ids)
  const done = Object.entries(seen.month === month ? seen.items : {}).filter(([id]) => !open.has(id) && !leftIds.some((x) => x === id || x.startsWith(`${id}|`)))

  const word = monthWord(month, today)
  const next = monthWord(monthBefore(month, -1), today)
  const range = monthsRange(data.budget, today)
  const n = m.questions.length
  const change = (name, ...args) => onChange((d) => closeActions[name]({ data: d, today, now: new Date() }, ...args))
  const tell = (text, undo) => onToast({ text, undo })
  const leave = (ids, text) => {
    change('leave', month, ids)
    tell(text ?? 'Left as it is', () => change('leave', month, ids, false))
  }

  const savePay = (q, fields, guess = null) => {
    const rowId = makeId()
    change('paid', month, q.check.id, { ...fields, guess, deposit: q.deposit, rowId })
    setForm(null)
    tell(guess ? 'Marked as come in' : 'Added to Paychecks and Transactions', () => change('unpaid', month, q.check, rowId))
  }
  const accountRow = (id) => ({ account: data.budget.accounts.list.find((a) => a.id === id), typed: data.budget.closes?.[month]?.balances?.[id] })
  const setBank = (name, row, bank, text) => {
    const was = accountRow(row.id)
    change(name, month, row.id, bank)
    if (text) tell(text, () => change('putBack', month, was.account, was.typed))
  }

  const buttons = (q) => {
    const main = (label, onClick) => (
      <button type="button" className="button button-primary" onClick={onClick}>
        {label}
      </button>
    )
    const other = (label, onClick) => (
      <button type="button" className="button" onClick={onClick}>
        {label}
      </button>
    )
    if (q.kind === 'pay')
      return (
        <>
          {q.guess ? main('Yes, that’s it', () => savePay(q, { amount: q.guess.amount, date: q.guess.date }, q.guess)) : main('It came in', () => setForm(q))}
          {q.guess && other('No, it’s another one', () => setForm(q))}
          {other(m.over ? `It comes in ${next}` : 'Not yet', () => leave([q.id]))}
        </>
      )
    if (q.kind === 'payrow')
      return (
        <>
          {main('Add it', () => {
            const rowId = makeId()
            change('addPay', q.check, q.deposit, rowId)
            tell('Added to Transactions', () => onEdit.remove(rowId))
          })}
          {other('Leave it', () => leave([q.id]))}
        </>
      )
    if (q.kind === 'bill')
      return (
        <>
          {q.row
            ? main('Yes, that’s it', () => {
                change('paidBy', q.bill.id, q.row.id)
                tell(`${q.bill.name} is marked paid`, () => onEdit.undoBill(q.bill.id))
              })
            : main('Mark it paid', () => onPay(q.bill.id, q.day))}
          {q.row && other('No, mark it paid', () => onPay(q.bill.id, q.day))}
          {other('Not this month', () => leave([q.id], `${q.bill.name} stays open in Bills`))}
        </>
      )
    if (q.kind === 'billrow')
      return (
        <>
          {main('Add it', () => {
            change('addBill', q.bill, q.payment)
            tell('Added to Transactions', () => onEdit.remove(billTxId(q.payment.id)))
          })}
          {other('Leave it', () => leave([q.id]))}
        </>
      )
    if (q.kind === 'charge')
      return (
        <>
          {main(q.alert.see, () => onSee({ id: q.alert.id, ids: q.alert.ids, title: q.alert.title }))}
          {other(q.alert.ok, () => {
            change('chargeOk', q.alert.id)
            tell('OK, you won’t see that one again', () => change('chargeOk', q.alert.id, false))
          })}
        </>
      )
    if (q.kind === 'copies') return main('Open Transactions', onTransactions)
    return null
  }

  const rowsOf = (q) =>
    q.kind === 'balances' ? (
      <>
        <ul className="mc-rows">
          {m.balances
            .filter((b) => b.main || allAccounts)
            .map((b) => (
              <Balance
                key={b.id}
                row={b}
                gap={b.typed && !b.settled ? explainGap(data, b, m.questions) : null}
                onBank={(bank) => setBank('bank', b, bank, b.ours == null ? `${b.name} starts at ${formatMoney(bank)}` : null)}
                onUse={() => setBank('useBank', b, b.typed.bank, `${b.name} is now ${formatMoney(b.typed.bank)}`)}
                onAgain={() => change('retype', month, b.id)}
                onSee={(ids) => onSee({ id: `gap|${b.id}`, ids, title: b.name })}
              />
            ))}
        </ul>
        <div className="mc-foot">
          {m.balances.some((b) => !b.main) && (
            <button type="button" className="text-button" onClick={() => setAllAccounts(!allAccounts)}>
              {allAccounts ? 'Only the ones in use' : 'Check another account'}
            </button>
          )}
          <button type="button" className="text-button" onClick={() => leave(['balances'], 'Your balances aren’t compared this time')}>
            Skip this
          </button>
        </div>
      </>
    ) : (
      <>
        <ul className="mc-rows">
          {q.rows.map((t) => (
            <li key={t.id} className="mc-row" data-testid="close-row">
              <span>
                {nameOf(t)}, {dayWord(t.date)}
                {q.kind === 'moves' && t.account ? `, ${t.account}` : ''}
              </span>
              <span className="mc-num">{formatMoney(Math.abs(t.amount))}</span>
              <button type="button" className="button" aria-label={`Sort ${nameOf(t)}, ${dayWord(t.date)}`} onClick={() => setEditing(t.id)}>
                Sort it
              </button>
            </li>
          ))}
        </ul>
        <div className="mc-foot">
          <button type="button" className="text-button" onClick={() => leave(q.ids)}>
            Leave {q.rows.length === 1 ? 'it' : 'them'} as {q.rows.length === 1 ? 'it is' : 'they are'}
          </button>
        </div>
      </>
    )

  const long = (q) => Boolean(q.rows) || q.kind === 'balances'
  const toCheck = m.balances.filter((b) => b.main && !b.settled).length
  const inShort = (q) => (q.kind === 'balances' ? `${capital(plural(toCheck, 'balance', 'balances'))} to check.` : `${q.rows.slice(0, 2).map(nameOf).join(' and ')}${q.rows.length > 2 ? ` and ${numberWord(q.rows.length - 2)} more` : ''}.`)

  const questions = (n > 0 || m.answered.length > 0 || done.length > 0) && (
    <section className="bl-card mc-card" aria-label="Things for you">
      <ul className="mc-list">
        {m.questions.map((q) => (
          <li key={q.id} className="mc-q" data-testid="close-question">
            <i aria-hidden="true" />
            <h2>{q.title}</h2>
            {q.amount != null && <span className="mc-amount">{formatMoney(q.amount)}</span>}
            <div className="mc-more">
              <p>{compact && long(q) ? inShort(q) : q.note}</p>
              {!long(q) ? (
                <div className="mc-buttons">{buttons(q)}</div>
              ) : compact ? (
                <div className="mc-buttons">
                  <button type="button" className="button button-primary" onClick={() => setOpenKind(q.id)}>
                    {q.kind === 'balances' ? 'Check them' : q.rows.length === 1 ? 'Sort it' : 'Sort them'}
                  </button>
                </div>
              ) : (
                rowsOf(q)
              )}
            </div>
          </li>
        ))}
        {done.map(([id, title]) => (
          <li key={id} className="mc-q is-done" data-testid="close-done">
            <i aria-hidden="true" />
            <h2>{title}</h2>
            <span className="mc-state">Done</span>
          </li>
        ))}
        {m.answered.map((a) => (
          <li key={a.ids.join()} className="mc-q is-done" data-testid="close-left">
            <i aria-hidden="true" />
            <h2>{a.text}</h2>
            <span className="mc-state">
              Left as it is{' '}
              <button type="button" className="text-button" aria-label={`Ask again: ${a.text}`} onClick={() => change('leave', month, a.ids, false)}>
                Ask again
              </button>
            </span>
          </li>
        ))}
      </ul>
    </section>
  )

  const changed = m.count > 0 && (
    <section className="bl-card mc-side" data-testid="close-changed">
      <h2>What changed</h2>
      <p>{changeWords(m.change, m.over)}</p>
      {m.change.movers.length > 0 && (
        <ul className="mc-movers">
          {m.change.movers.slice(0, 4).map((x) => (
            <li key={x.name}>
              {x.name === 'No category' || !x.now ? (
                <span>{x.name}</span>
              ) : (
                <button type="button" className="text-button" onClick={() => onCategory(month, x.name)}>
                  {x.name}
                </button>
              )}
              <span className="mc-num">{formatMoney(x.now)}</span>
              <small>
                {formatMoney(Math.abs(x.diff))} {x.diff > 0 ? 'more' : 'less'} than usual
                {x.diff > 0 && x.top.length > 0 ? `: ${x.top.map((p) => `${p.name} ${formatMoney(p.amount)}${p.times > 1 ? ` in ${p.times}` : ''}`).join(', ')}` : ''}
              </small>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
  const checked = m.checked.length > 0 && (
    <section className="bl-card mc-side" data-testid="close-checked">
      <h2>Already checked</h2>
      <ul className="mc-ticks">
        {m.checked.map((c) => (
          <li key={c}>{c}</li>
        ))}
      </ul>
    </section>
  )
  const since = m.since.length > 0 && (
    <section className="bl-card mc-since" data-testid="close-since">
      <h2>Changed since you closed it</h2>
      <ul>
        {m.since.slice(0, 8).map((c, i) => (
          <li key={i}>{c.text}</li>
        ))}
      </ul>
      {m.since.length > 8 && <p>And {m.since.length - 8} more.</p>}
    </section>
  )

  // ---------- The top: the answer, and the button ----------
  const things = plural(n, 'thing', 'things')
  const ends = addDays(`${monthBefore(month, -1)}-01`, -1)
  let title
  let lead
  if (!m.count && !n) {
    title = `Nothing in ${word} yet`
    lead = 'Your transactions, bills and paychecks for the month are checked here.'
  } else if (m.closed && since) {
    title = `${word} changed after you closed it`
    lead = n ? 'Answer what’s below, then close it again.' : 'If this is right, close it again.'
  } else if (m.closed) {
    title = `${word} is closed`
    lead = `You closed it on ${dayWord(new Date(m.closed.at).toLocaleDateString('en-CA'))}. Nothing in it has changed since.`
  } else if (n) {
    title = compact ? `${capital(things)} for you` : `${word} has ${things} for you`
    lead = m.over ? (compact ? `Everything else in ${word} adds up.` : `Everything else adds up. Answer ${n === 1 ? 'this' : 'these'}, then close the month.`) : `${word} runs to ${dayWord(ends)}. You can answer ${n === 1 ? 'this' : 'these'} now and close it after that.`
  } else {
    title = m.over ? `${word} adds up` : `${word} adds up so far`
    lead = m.over ? 'Close it, and this page tells you if anything in it changes later.' : `It runs to ${dayWord(ends)}. You can close it after that.`
  }
  const closeIt = () => {
    const again = m.closed
    change('close', month)
    if (!again) tell(`${word} is closed`, () => change('reopen', month))
  }
  const button =
    !m.over || !m.count ? null : m.closed && !since ? (
      <button type="button" className="button" onClick={() => change('reopen', month)}>
        Open it again
      </button>
    ) : (
      <button type="button" className="button button-primary" disabled={n > 0} onClick={closeIt}>
        Close {word}
        {m.closed ? ' again' : ''}
      </button>
    )
  const step = (by, label, sign) => {
    const to = monthBefore(month, by)
    return (
      <button type="button" className="mc-step" aria-label={label} disabled={to < range.first || to > range.last} onClick={() => setMonth(to)}>
        {sign}
      </button>
    )
  }
  const year = month.slice(0, 4)
  const picker = (
    <div className="mc-months" role="group" aria-label="Month">
      {step(1, 'The month before', '‹')}
      <span data-testid="close-month" aria-live="polite">
        {word.includes(year) ? word : `${word} ${year}`}
      </span>
      {step(-1, 'The month after', '›')}
    </div>
  )
  const tools = (
    <div className="mc-tools">
      {picker}
      {button}
    </div>
  )

  const editingTx = editing && data.budget.transactions.find((t) => t.id === editing)
  const opened = compact && openKind && !editingTx && m.questions.find((q) => q.id === openKind)
  const main = (
    <>
      {since}
      {questions}
    </>
  )
  return (
    <div className={`view mc ${narrow ? 'is-narrow' : 'is-wide'}`}>
      <header className={narrow ? 'view-header keeps-title' : 'page-head nw-head'}>
        <div>
          {!narrow && <PageEyebrow className="nw-eyebrow" section="Wealth" page="Month close" />}
          <h1 data-testid="close-headline">{title}</h1>
          <p className={narrow ? 'subtitle' : 'mc-lead'}>{lead}</p>
        </div>
        {!narrow && !inBook && tools}
      </header>
      {inBook ? (
        <Spread
          className="jm-close"
          left={
            <>
              {tools}
              {main}
            </>
          }
          right={
            <>
              {changed}
              {checked}
            </>
          }
        />
      ) : (
        <>
          {narrow && tools}
          <div className={`mc-top ${questions || since ? '' : 'is-even'}`}>
            {(questions || since) && <div className="mc-col">{main}</div>}
            <div className="mc-col">
              {changed}
              {checked}
            </div>
          </div>
        </>
      )}
      {opened && (
        <Modal title={opened.title} onClose={() => setOpenKind(null)} width={560} sheet={narrow}>
          <div className="mc-window">
            <p>{opened.note}</p>
            {rowsOf(opened)}
          </div>
        </Modal>
      )}
      {form && <CameIn q={form} accounts={accountChoices(data.budget)} today={today} onSave={(fields) => savePay(form, fields)} onClose={() => setForm(null)} />}
      {editingTx && (
        <TransactionForm
          tx={editingTx}
          budget={data.budget}
          moreAccounts={trackerNames(data.budget.savings)}
          trips={data.travel.trips}
          today={today}
          onClose={() => setEditing(null)}
          onSave={(fields) => {
            onEdit.save(editingTx.id, fields)
            setEditing(null)
          }}
          onDelete={() => {
            onEdit.remove(editingTx.id)
            setEditing(null)
          }}
        />
      )}
    </div>
  )
}
