// The Budget page: planned vs spent for each budget category in a month, using
// transactions imported from the spreadsheet (a CSV download of the Transactions tab).
// Also the import pop-ups and the small Budget card on the Dashboard.

import SheetReconnect from './SheetReconnect'
import { useRef, useState } from 'react'
import { formatLongDate, fromDateKey, timeAgo, todayKey } from '../lib/dates'
import {
  GROUPS,
  NO_FILTERS,
  STATUS_LABELS,
  addMonths,
  budgetAlerts,
  budgetMonth,
  monthOf,
  parsePlanFile,
  parseTransactionsCsv,
} from '../lib/budget'
import { formatMoney, parseAmount } from '../lib/money'
import { ArrowIcon, PencilIcon, PlusIcon, TrashIcon } from './Icons'
import { ConfirmDialog, Modal } from './Modal'
import { TransactionsList } from './Transactions'
import { useNarrowScreen } from '../hooks/useNarrowScreen'
import { BudgetYear } from './BudgetYear'
import { BudgetDesk, FixedCosts, PlanStrip } from './BudgetDesk'
import { budgetHeadline, fixedCosts } from '../lib/budgetDesk'
import { PhoneBudgetMonth } from './MoneyPhone'

/** The months in the computer's month picker: up to 3 ahead, back to the first month with transactions (at most 3 years). */
function budgetMonthOptions(budget, thisMonth, selected) {
  const first = budget.transactions.reduce((min, t) => (t.date.slice(0, 7) < min ? t.date.slice(0, 7) : min), thisMonth)
  const list = []
  for (let i = 3; i >= -36; i--) {
    const key = addMonths(thisMonth, i)
    if (key < first && i < -11) break
    list.push(key)
  }
  if (!list.includes(selected)) list.push(selected)
  return list.sort().reverse()
}

const monthLabel = (month, options = { month: 'long', year: 'numeric' }) => fromDateKey(`${month}-01`).toLocaleDateString(undefined, options)
const dayLabel = (key) => fromDateKey(key).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
const money = (n) => (n ? formatMoney(n) : '—')

export function Stat({ label, value, tone, testId }) {
  return (
    <div className={`bill-stat ${tone ? `tone-${tone}` : ''}`} data-testid={testId}>
      <span className="bill-stat-label">{label}</span>
      <span className="bill-stat-value">{value}</span>
    </div>
  )
}

export function StatusLabel({ status }) {
  if (!status) return <span className="budget-status is-none">—</span>
  return <span className={`budget-status is-${status}`}>{STATUS_LABELS[status]}</span>
}

export function Meter({ spent, planned, status }) {
  const pct = planned ? Math.min(100, Math.max(0, (spent / planned) * 100)) : spent > 0 ? 100 : 0
  return (
    <span className={`budget-meter is-${status ?? 'none'}`} aria-hidden="true">
      <span style={{ width: `${pct}%` }} />
    </span>
  )
}

/** The planned amount, typed straight into the table. Saved on Enter or when leaving the box. */
function PlannedInput({ row, onSave }) {
  const shown = row.planned == null ? '' : String(row.planned)
  const [draft, setDraft] = useState(shown)
  const [error, setError] = useState(false)
  const commit = () => {
    const value = parseAmount(draft)
    if (Number.isNaN(value)) return setError(true)
    setError(false)
    if ((value || null) !== row.planned) onSave(value || null)
    setDraft(value ? String(value) : '')
  }
  return (
    <span className="money-input budget-planned ma-money-input">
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

function CategoryEditRow({ category, onSave, onDelete }) {
  const [name, setName] = useState(category.name)
  const [group, setGroup] = useState(category.group)
  const [error, setError] = useState(null)
  const save = (next) => {
    const err = onSave(category.id, { name, group, ...next })
    setError(err)
    if (err) setName(category.name)
  }
  return (
    <div className="budget-edit-row">
      <input
        type="text"
        value={name}
        maxLength={40}
        onChange={(e) => setName(e.target.value)}
        onBlur={() => name.trim() !== category.name && save()}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        aria-label={`Name of ${category.name}`}
      />
      <select
        value={group}
        onChange={(e) => {
          setGroup(e.target.value)
          save({ group: e.target.value })
        }}
        aria-label={`Group of ${category.name}`}
      >
        {GROUPS.map((g) => (
          <option key={g.id} value={g.id}>
            {g.name}
          </option>
        ))}
      </select>
      <button type="button" className="icon-button" onClick={() => onDelete(category)} aria-label={`Delete ${category.name}`}>
        <TrashIcon size={16} />
      </button>
      {error && (
        <span className="field-error" role="alert">
          {error}
        </span>
      )}
    </div>
  )
}

function AddCategory({ onAdd }) {
  const [name, setName] = useState('')
  const [group, setGroup] = useState('variable')
  const [error, setError] = useState(null)
  return (
    <form
      className="budget-edit-row budget-add"
      onSubmit={(e) => {
        e.preventDefault()
        const err = onAdd({ name, group })
        setError(err)
        if (!err) setName('')
      }}
    >
      <input type="text" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="New category" aria-label="New category name" />
      <select value={group} onChange={(e) => setGroup(e.target.value)} aria-label="New category group">
        {GROUPS.map((g) => (
          <option key={g.id} value={g.id}>
            {g.name}
          </option>
        ))}
      </select>
      <button type="submit" className="button button-ghost button-small">
        <PlusIcon size={14} /> Add
      </button>
      {error && (
        <span className="field-error" role="alert">
          {error}
        </span>
      )}
    </form>
  )
}

/**
 * One group of the plan while it is being edited (mockup P-Budget-A): last month for reference, the
 * planned amount to type, then what is spent and left, with a total underneath.
 */
function BudgetTable({ title, rows, month, onSetPlanned, onShowCategory, testId }) {
  const total = (key) => rows.reduce((cents, r) => cents + Math.round((r[key] ?? 0) * 100), 0) / 100
  return (
    <section className="ma-card is-flush" aria-label={title} data-testid={testId}>
      <header className="ma-card-head">
        <h2>{title}</h2>
        <span className="ma-sub">{rows.length}</span>
      </header>
      <div className="ma-table-wrap">
        <table className="ma-table ma-plan-table">
          <thead>
            <tr>
              <th scope="col">Category</th>
              <th scope="col" className="is-num">
                Last month
              </th>
              <th scope="col" className="is-num">
                Plan
              </th>
              <th scope="col" className="is-num">
                Spent
              </th>
              <th scope="col" className="is-num">
                Left
              </th>
              <th scope="col">
                <span className="visually-hidden">Status</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} data-testid="budget-row" data-status={r.status ?? 'none'}>
                <th scope="row">
                  {onShowCategory ? (
                    <button type="button" className="ma-plain" aria-describedby="budget-cat-link-hint" onClick={() => onShowCategory(r.name)}>
                      {r.name}
                    </button>
                  ) : (
                    r.name
                  )}
                </th>
                <td className="is-num is-muted">{money(r.lastMonth)}</td>
                <td className="is-num">
                  {onSetPlanned ? (
                    <PlannedInput key={`${month}:${r.id}:${r.planned}`} row={r} onSave={(v) => onSetPlanned(r.id, v)} />
                  ) : (
                    '—'
                  )}
                </td>
                <td className="is-num">{money(r.spent)}</td>
                <td className={`is-num ${r.remaining < 0 ? 'is-neg' : ''}`}>{r.planned || r.spent ? formatMoney(r.remaining) : '—'}</td>
                <td>{r.status && r.status !== 'ok' ? <span className={`ma-chip is-${r.status}`}>{STATUS_LABELS[r.status]}</span> : r.status ? <span className="ma-sub">{STATUS_LABELS[r.status]}</span> : null}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Total</th>
              <td className="is-num is-muted">{formatMoney(total('lastMonth'))}</td>
              <td className="is-num">{formatMoney(total('planned'))}</td>
              <td className="is-num">{formatMoney(total('spent'))}</td>
              <td className={`is-num ${total('remaining') < 0 ? 'is-neg' : ''}`}>{formatMoney(total('remaining'))}</td>
              <td />
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  )
}

/** Shows what an "Import transactions" file contains before anything is replaced. */
function TransactionsImportDialog({ result, current, onCancel, onConfirm, title = 'Import transactions?', confirmLabel = 'Import transactions', children }) {
  const months = new Set(result.transactions.map((t) => monthOf(t.date))).size
  return (
    <Modal title={title} onClose={onCancel} width={520} labelledBy="tx-import-title">
      {children}
      <ul className="import-list" data-testid="tx-import-summary">
        <li>
          <span>Transactions found</span>
          <span className="import-detail">{result.transactions.length.toLocaleString()}</span>
        </li>
        <li>
          <span>Dates</span>
          <span className="import-detail">
            {dayLabel(result.from)} – {dayLabel(result.to)} ({months} {months === 1 ? 'month' : 'months'})
          </span>
        </li>
        {result.skipped > 0 && (
          <li>
            <span>Rows skipped (no date, amount or type)</span>
            <span className="import-detail">{result.skipped}</span>
          </li>
        )}
      </ul>
      <p className="modal-message">
        {current > 0
          ? `This replaces the ${current.toLocaleString()} transactions from your last import. Your plans and categories don't change.`
          : "Your plans and categories don't change."}{' '}
        Transactions are saved with the rest of your data (in this browser, and in your Google Drive if sync is on).
      </p>
      <div className="modal-actions">
        <button type="button" className="button button-ghost" onClick={onCancel}>
          Cancel
        </button>
        <button type="button" className="button button-primary" onClick={onConfirm}>
          {confirmLabel}
        </button>
      </div>
    </Modal>
  )
}

/** Paste the spreadsheet's link, then see what it holds before linking it. */
function ConnectSheetDialog({ sheets, current, onClose, onConnected }) {
  const [link, setLink] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [found, setFound] = useState(null) // { sheet, result }

  if (found) {
    return (
      <TransactionsImportDialog
        title="Connect this spreadsheet?"
        confirmLabel="Connect and import"
        result={found.result}
        current={current}
        onCancel={onClose}
        onConfirm={() => {
          sheets.connect(found)
          onConnected(found)
        }}
      >
        <p className="modal-message">
          Found <strong>{found.sheet.title || 'your spreadsheet'}</strong>. From now on, the Budget page reads its Transactions tab
          automatically. The app can only read it, never change it.
        </p>
      </TransactionsImportDialog>
    )
  }
  return (
    <Modal title="Connect your spreadsheet" onClose={onClose} width={560} labelledBy="connect-sheet-title">
      <form
        onSubmit={async (e) => {
          e.preventDefault()
          setBusy(true)
          setError(null)
          try {
            setFound(await sheets.preview(link))
          } catch (err) {
            setError(err.message)
          } finally {
            setBusy(false)
          }
        }}
      >
        <p className="modal-message">
          Open your finance spreadsheet in Google Sheets, copy the link from the address bar, and paste it here. The app reads its
          <strong> Transactions</strong> tab (read-only) and never changes the spreadsheet.
        </p>
        <label className="field">
          <span className="field-label">Spreadsheet link</span>
          <input
            type="text"
            value={link}
            onChange={(e) => {
              setLink(e.target.value)
              setError(null)
            }}
            placeholder="https://docs.google.com/spreadsheets/d/…"
            aria-invalid={Boolean(error)}
            autoFocus
          />
          {error && (
            <span className="field-error" role="alert">
              {error}
            </span>
          )}
        </label>
        <div className="modal-actions">
          <button type="button" className="button button-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="button button-primary" disabled={busy || !link.trim()}>
            {busy ? 'Reading…' : 'Connect'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

/** "just now", "5 min ago", "2 h ago", or a date. */

function PlanImportDialog({ file, onCancel, onConfirm }) {
  const first = file.months[0]
  const last = file.months[file.months.length - 1]
  return (
    <ConfirmDialog
      title="Import budget plan?"
      message={`This sets the planned amounts for ${file.months.length} ${file.months.length === 1 ? 'month' : 'months'} (${monthLabel(first)}${first === last ? '' : ` – ${monthLabel(last)}`}), replacing any you typed for those months. Categories in the file that you don't have yet are added. Transactions don't change.`}
      confirmLabel="Import plan"
      danger={false}
      onCancel={onCancel}
      onConfirm={onConfirm}
    />
  )
}

export function BudgetView({ budget, bills = [], now, actions, sheets, onOpenCalendar, onAddTransaction, onOpenYear, initialMonth }) {
  const thisMonth = todayKey(now).slice(0, 7)
  const [month, setMonth] = useState(initialMonth ?? thisMonth)
  const [span, setSpan] = useState('month') // 'month', 'year' or 'transactions'
  const [txFilters, setTxFilters] = useState(NO_FILTERS)
  const showCategory = (name) => {
    setTxFilters({ ...NO_FILTERS, category: name })
    setSpan('transactions')
    window.scrollTo?.(0, 0)
  }
  const [editing, setEditing] = useState(false)
  const [planMode, setPlanMode] = useState(false) // computer: "Edit plan" shows the category tables with planned amounts
  const [message, setMessage] = useState(null)
  const [txImport, setTxImport] = useState(null)
  const [planImport, setPlanImport] = useState(null)
  const [toDelete, setToDelete] = useState(null)
  const [connecting, setConnecting] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const narrow = useNarrowScreen()
  const csvInput = useRef(null)
  const planInput = useRef(null)
  const m = budgetMonth(budget, month)

  const readFile = async (e, parse, onOk) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    const result = parse(await file.text())
    if (result.error) setMessage({ tone: 'danger', text: result.error })
    else onOk(result)
  }

  const imported = sheets.appMode
    ? `Kept in the app${budget.copiedAt ? ` · copied ${new Date(budget.copiedAt).toLocaleDateString(undefined, { dateStyle: 'medium' })}` : ''} · ${budget.transactions.length.toLocaleString()} transactions`
    : sheets.connected
    ? `Live from "${sheets.sheet.title || 'your spreadsheet'}" · ${
        sheets.status === 'refreshing' ? 'Updating…' : sheets.checkedAt ? `Updated ${timeAgo(sheets.checkedAt, now)}` : 'Not updated yet'
      } · ${budget.transactions.length.toLocaleString()} transactions`
    : budget.importedAt
    ? `Last imported ${new Date(budget.importedAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })} · ${budget.transactions.length.toLocaleString()} transactions`
    : 'No transactions imported yet'
  const hasPlans = Object.keys(budget.plans).length > 0
  const planFixed = fixedCosts(m, bills, budget.transactions, todayKey(now))

  // The import and sync actions, listed behind one "Import & sync" button (in the header on a computer).
  const refreshNow = () => (sheets.status === 'sign-in' ? sheets.signIn() : sheets.refresh({ force: true }))
  const menuActions = [
    ...(sheets.appMode
      ? []
      : sheets.connected
      ? [
          {
            label: sheets.status === 'sign-in' ? 'Sign in to update' : 'Refresh now',
            hint: 'Get the latest spending from your spreadsheet. It also updates by itself when you open the app.',
            onClick: refreshNow,
            disabled: sheets.status === 'refreshing',
          },
        ]
      : [
          ...(sheets.lastSheet
            ? [
                {
                  label: 'Reconnect spreadsheet',
                  hint: `Link ${sheets.lastSheet.title ? `\u201c${sheets.lastSheet.title}\u201d` : 'your last spreadsheet'} again in one tap. Nothing in it is changed.`,
                  onClick: sheets.reconnect,
                },
              ]
            : []),
          {
            label: 'Connect spreadsheet',
            hint: "Paste your finance spreadsheet's link. Spending then updates by itself.",
            onClick: () => setConnecting(true),
          },
          {
            label: 'Import transactions…',
            hint: 'Pick a .csv file downloaded from the Transactions tab. It replaces the last import.',
            onClick: () => csvInput.current?.click(),
          },
        ]),
    {
      label: 'Import plan…',
      hint: 'Pick a budget plan file (.json) to fill in planned amounts for one or more months.',
      onClick: () => planInput.current?.click(),
    },
  ]

  // Computer (Step 52): a header row like the Dashboard's, with the month picker and links.
  const today = todayKey(now)
  const monthOptions = budgetMonthOptions(budget, thisMonth, month)
  const back = () => {
    setSpan('month')
    setPlanMode(false)
    setEditing(false)
  }
  // Meridian: a calm header (the page name, the month and Edit plan). The answer to "how much can I
  // still spend?" is the big figure at the top of the month (BudgetDesk). Year, all transactions,
  // the calendar and Import & sync are quiet links at the bottom of the page.
  const step = (by) => {
    const i = monthOptions.indexOf(month)
    const next = monthOptions[i - by]
    if (next) setMonth(next)
  }
  const monthIndex = monthOptions.indexOf(month)
  const deskHeader = (
    <header className="ma-head ma-bud-head">
      <div className="ma-head-text">
        <p className="ma-crumb">
          Money{span === 'month' && planMode ? ' · editing the plan' : span === 'transactions' ? ' · Budget' : ''}
        </p>
        <h1 data-testid="budget-headline">{span === 'year' ? 'Budget · Year' : span === 'transactions' ? `Transactions in ${monthLabel(month, { month: 'long' })}` : 'Budget'}</h1>
      </div>
      <div className="ma-head-actions">
        {span !== 'year' && (
          <div className="ma-month">
            <button type="button" onClick={() => step(-1)} disabled={monthIndex >= monthOptions.length - 1} aria-label="Earlier month">
              <ArrowIcon dir="left" size={14} />
            </button>
            <select value={month} onChange={(e) => setMonth(e.target.value)} aria-label="Month">
              {monthOptions.map((key) => (
                <option key={key} value={key}>
                  {monthLabel(key)}
                </option>
              ))}
            </select>
            <button type="button" onClick={() => step(1)} disabled={monthIndex <= 0} aria-label="Later month">
              <ArrowIcon dir="right" size={14} />
            </button>
          </div>
        )}
        {span === 'month' && !planMode ? (
          <button type="button" className="ma-btn" onClick={() => setPlanMode(true)}>
            Edit plan
          </button>
        ) : span === 'month' ? (
          <button type="button" className="ma-btn is-primary" onClick={back}>
            Done
          </button>
        ) : (
          <button type="button" className="ma-btn" onClick={back}>
            <ArrowIcon dir="left" size={14} /> Back to month
          </button>
        )}
      </div>
    </header>
  )
  return (
    <div className={`view budget-view ${narrow ? '' : `ma-page ma-bud-page ${span === 'month' && !planMode ? 'ma-bud-rest' : ''}`}`}>
          <input
            ref={csvInput}
            type="file"
            accept=".csv,text/csv"
            hidden
            data-testid="tx-import-input"
            onChange={(e) => readFile(e, parseTransactionsCsv, setTxImport)}
          />
          <input
            ref={planInput}
            type="file"
            accept="application/json,.json"
            hidden
            data-testid="plan-import-input"
            onChange={(e) => readFile(e, parsePlanFile, setPlanImport)}
          />
      {!narrow && deskHeader}
      {narrow && (
      <header className="view-header">
        <div>
          <p className="eyebrow">{formatLongDate(now)}</p>
          <h1>Budget</h1>
          <p className="subtitle" data-testid="budget-imported">
            {imported}
          </p>
        </div>
        <div className="button-row">
          <button type="button" className="button button-ghost button-small" onClick={() => setMenuOpen(true)}>
            Import &amp; sync
          </button>
        </div>
      </header>
      )}

      {message && (
        <div className={`notice tone-${message.tone}`} role="status">
          {message.text}
        </div>
      )}

      {sheets.connected && sheets.status === 'sign-in' && (
        <div className="notice tone-warning" data-testid="sheet-sign-in">
          Sign in with Google to keep your spending up to date from your spreadsheet.{' '}
          <button type="button" className="text-button" onClick={sheets.signIn}>
            Sign in
          </button>
        </div>
      )}
      {sheets.connected && sheets.error && (
        <div className="notice tone-danger" role="alert" data-testid="sheet-error">
          {sheets.error}
        </div>
      )}
      {sheets.connected && (
        <p className="budget-sheet-line">
          Spending comes straight from your spreadsheet&apos;s Transactions tab (read-only). It updates when you open the app or come back
          to it, at most every 10 minutes.{' '}
          <button type="button" className="text-button" onClick={sheets.disconnect}>
            Disconnect spreadsheet
          </button>
        </p>
      )}

      {!sheets.connected && !sheets.appMode && sheets.lastSheet && (
        <div className="notice" data-testid="budget-disconnected">
          Your spreadsheet isn&apos;t connected, so spending isn&apos;t updating.{' '}
          <SheetReconnect sheets={sheets} />
        </div>
      )}

      {!budget.importedAt && !sheets.connected && !sheets.appMode && (
        <div className="card budget-howto">
          <h3 className="card-title">Bring in your spending</h3>
          <p className="card-text">
            <strong>Easiest:</strong> {narrow ? 'tap' : 'click'} <strong>Import &amp; sync</strong>, then <strong>Connect spreadsheet</strong> and paste your finance spreadsheet&apos;s link. Spending
            then updates by itself. Or import a file instead:
          </p>
          <ol className="card-text">
            <li>Open your finance spreadsheet and go to the Transactions tab.</li>
            <li>Choose File → Download → Comma-separated values (.csv).</li>
            <li>{narrow ? 'Tap' : 'Click'} "Import &amp; sync", then "Import transactions…", and pick the downloaded file.</li>
          </ol>
          <p className="card-text muted">Do this again whenever you want the Budget page brought up to date. Each import replaces the last one.</p>
        </div>
      )}

      {narrow && (
      <div className="budget-controls">
      <div className="view-switch budget-span" role="group" aria-label="Show">
        <button type="button" aria-pressed={span === 'month'} onClick={() => setSpan('month')}>
          Month
        </button>
        <button type="button" aria-pressed={span === 'year'} onClick={() => setSpan('year')}>
          Year
        </button>
        <button type="button" aria-pressed={span === 'transactions'} onClick={() => setSpan('transactions')}>
          Transactions
        </button>
      </div>

      {span !== 'year' && (
      <div className="planner-toolbar budget-toolbar">
        <div className="planner-nav">
          <button type="button" className="icon-button" onClick={() => setMonth(addMonths(month, -1))} aria-label="Previous month">
            <ArrowIcon dir="left" size={18} />
          </button>
          <h2 className="budget-month" data-testid="budget-month">
            {monthLabel(month)}
          </h2>
          <button type="button" className="icon-button" onClick={() => setMonth(addMonths(month, 1))} aria-label="Next month">
            <ArrowIcon size={18} />
          </button>
          <button type="button" className="button button-ghost button-small" onClick={() => setMonth(thisMonth)} disabled={month === thisMonth}>
            This month
          </button>
        </div>
      </div>
      )}
      </div>
      )}
      {!narrow && span === 'month' && planMode && <PlanStrip budget={budget} bills={bills} month={month} today={today} />}

      {span === 'year' ? (
        <BudgetYear
          budget={budget}
          now={now}
          onOpenMonth={(key) => {
            setMonth(key)
            setSpan('month')
            window.scrollTo?.(0, 0)
          }}
        />
      ) : span === 'transactions' ? (
        <TransactionsList budget={budget} month={month} filters={txFilters} onFilters={setTxFilters} narrow={narrow} />
      ) : !narrow && !planMode ? (
        <BudgetDesk
          budget={budget}
          bills={bills}
          month={month}
          today={today}
          onSetPlanned={(id, value) => actions.setPlanned(month, id, value)}
          onShowCategory={showCategory}
        />
      ) : narrow ? (
        // Step 93 (design BU1): everyday money left on top, then each everyday category with a bar.
        <PhoneBudgetMonth
          m={m}
          head={budgetHeadline(m, today)}
          today={today}
          month={month}
          onSetPlanned={(id, value) => actions.setPlanned(month, id, value)}
          onShowCategory={showCategory}
        />
      ) : (
      <>
      <div className="ma-plan-cols">
      <div className="budget-main ma-plan-main">
      <div className="ma-plan-bar">
        <p className="ma-sub">
          {editing
            ? 'Rename, regroup, add or delete categories.'
            : hasPlans
              ? 'Type a planned amount next to each category. Each new month starts as a copy of the month before.'
              : 'Type a planned amount next to each category, or use "Import plan…". Each new month starts as a copy of the month before.'}
          {budget.importedAt && !m.hasData ? ` No transactions for ${monthLabel(month)} in your last import.` : ''}
        </p>
        <button type="button" className="ma-btn is-small" onClick={() => setEditing(!editing)} aria-pressed={editing}>
          <PencilIcon size={14} /> {editing ? 'Done editing' : 'Edit categories'}
        </button>
      </div>
      {editing ? (
        <section className="ma-card budget-edit" aria-label="Edit budget categories">
          <header className="ma-card-head">
            <h2>Budget categories</h2>
          </header>
          <p className="ma-sub">
            Spending is matched to these by name, exactly as your spreadsheet spells them (capitals ignored). Renaming one here
            means its spending shows as Unbudgeted until the spreadsheet uses the same name.
          </p>
          {GROUPS.map((g) => (
            <div key={g.id} className="budget-edit-group">
              <h3 className="ma-label">{g.name}</h3>
              {budget.categories
                .filter((c) => c.group === g.id)
                .map((c) => (
                  <CategoryEditRow key={`${c.id}:${c.name}:${c.group}`} category={c} onSave={actions.editCategory} onDelete={setToDelete} />
                ))}
            </div>
          ))}
          <AddCategory onAdd={actions.addCategory} />
        </section>
      ) : (
        <>
          {m.groups.map((g) => (
            <BudgetTable
              key={g.id}
              title={g.name}
              rows={g.rows}
              month={month}
              testId={`budget-group-${g.id}`}
              onSetPlanned={(id, value) => actions.setPlanned(month, id, value)}
              onShowCategory={showCategory}
            />
          ))}
          {m.unbudgeted.length > 0 && (
            <BudgetTable title="Unbudgeted" rows={m.unbudgeted} month={month} testId="budget-group-unbudgeted" onShowCategory={showCategory} />
          )}
          <span id="budget-cat-link-hint" hidden>
            Show this category&apos;s transactions
          </span>
          <p className="ma-sub">Click a category name to see its transactions.</p>
        </>
      )}
      </div>
      <aside className="ma-card is-flush ma-plan-bills" aria-label="Bills and fixed costs">
        <header className="ma-card-head">
          <h2>Bills &amp; fixed costs</h2>
          <span className="ma-sub">
            {planFixed.paidCount} of {planFixed.rows.length} paid
          </span>
        </header>
        <FixedCosts fc={planFixed} onPick={(r) => showCategory(r.name)} />
      </aside>
      </div>
      </>
      )}

      {txImport && (
        <TransactionsImportDialog
          result={txImport}
          current={budget.transactions.length}
          onCancel={() => setTxImport(null)}
          onConfirm={() => {
            actions.importTransactions(txImport.transactions)
            setMessage({ tone: 'success', text: `Imported ${txImport.transactions.length.toLocaleString()} transactions.` })
            setTxImport(null)
          }}
        />
      )}
      {menuOpen && (
        <Modal title="Import & sync" onClose={() => setMenuOpen(false)} labelledBy="budget-menu-title">
          <div className="action-list">
            {menuActions.map((a) => (
              <button
                key={a.label}
                type="button"
                className="action-list-item"
                disabled={a.disabled}
                onClick={() => {
                  setMenuOpen(false)
                  a.onClick()
                }}
              >
                <span className="action-list-label">{a.label}</span>
                <span className="action-list-hint">{a.hint}</span>
              </button>
            ))}
          </div>
        </Modal>
      )}

      {connecting && (
        <ConnectSheetDialog
          sheets={sheets}
          current={budget.transactions.length}
          onClose={() => setConnecting(false)}
          onConnected={(found) => {
            setConnecting(false)
            setMessage({ tone: 'success', text: `Connected. ${found.result.transactions.length.toLocaleString()} transactions brought in.` })
          }}
        />
      )}
      {planImport && (
        <PlanImportDialog
          file={planImport}
          onCancel={() => setPlanImport(null)}
          onConfirm={() => {
            actions.importPlan(planImport)
            setMessage({ tone: 'success', text: `Budget plan imported for ${planImport.months.length} months.` })
            setPlanImport(null)
          }}
        />
      )}
      {toDelete && (
        <ConfirmDialog
          title="Delete budget category?"
          message={`"${toDelete.name}" and its planned amounts will be deleted. Any spending in it will show as Unbudgeted.`}
          confirmLabel="Delete category"
          onCancel={() => setToDelete(null)}
          onConfirm={() => {
            actions.deleteCategory(toDelete.id)
            setToDelete(null)
          }}
        />
      )}
      {!narrow && (
        <footer className="ma-foot">
          <span data-testid="budget-imported">{imported}</span>
          <span className="ma-foot-links">
            {span !== 'year' && (
              <button type="button" className="ma-link" onClick={() => (onOpenYear ? onOpenYear() : setSpan('year'))}>
                Year
              </button>
            )}
            {span !== 'transactions' && (
              <button
                type="button"
                className="ma-link"
                onClick={() => {
                  setTxFilters(NO_FILTERS)
                  setPlanMode(false)
                  setEditing(false)
                  setSpan('transactions')
                }}
              >
                All transactions
              </button>
            )}
            {onOpenCalendar && (
              <button type="button" className="ma-link" onClick={onOpenCalendar}>
                Financial calendar
              </button>
            )}
            {onAddTransaction && (
              <button type="button" className="ma-link" onClick={onAddTransaction}>
                Add transaction
              </button>
            )}
            <button type="button" className="ma-link" onClick={() => setMenuOpen(true)}>
              Import &amp; sync
            </button>
          </span>
        </footer>
      )}
    </div>
  )
}

/** What this month's spending against the plan looks like, for the Dashboard's Budget card. */
export function BudgetSummary({ budget, now }) {
  const month = todayKey(now).slice(0, 7)
  const m = budgetMonth(budget, month)
  const alerts = budgetAlerts(m)
  const name = monthLabel(month, { month: 'long' })
  return (
    <>
      <p className="dash-sub" data-testid="budget-summary">
        {m.planned > 0
          ? `${name}: ${formatMoney(m.spent, { whole: true })} of ${formatMoney(m.planned, { whole: true })} spent (${m.percent}%)`
          : budget.importedAt
            ? `${name}: ${formatMoney(m.spent, { whole: true })} spent. No plan yet.`
            : 'Import your transactions on the Budget page to see spending here.'}
      </p>
      {m.planned > 0 && (
        <div className="progress-track">
          <div className={`progress-fill ${m.spent > m.planned ? 'is-over' : ''}`} style={{ width: `${Math.min(100, m.percent)}%` }} />
        </div>
      )}
      {alerts.length > 0 ? (
        <ul className="dash-list budget-alerts">
          {alerts.slice(0, 5).map((r) => (
            <li key={r.id} className="dash-row" data-testid="budget-alert">
              <span className="dash-title">{r.name}</span>
              <StatusLabel status={r.status} />
              <span className="dash-amount">
                {formatMoney(r.spent, { whole: true })}
                {r.planned ? ` / ${formatMoney(r.planned, { whole: true })}` : ''}
              </span>
            </li>
          ))}
          {alerts.length > 5 && <li className="dash-more">+{alerts.length - 5} more</li>}
        </ul>
      ) : (
        m.planned > 0 && <p className="dash-empty">Every category is on track.</p>
      )}
    </>
  )
}
