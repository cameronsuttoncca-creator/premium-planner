// Step 241: Budget in the Journal look on a computer, as in the design concept (12): a green ledger bound in
// leather on a wooden desk, with ruled columns for Planned, Spent and Left, and the latest spending as receipts.
// Only the drawing is here: every amount is worked out by the same rules as the other looks (BudgetDesk.jsx).

import { money, monthName } from '../lib/dashMoney'
import { fromDateKey } from '../lib/dates'
import { spendingPace } from '../lib/budgetDesk'

const plain = (n) => Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const short = (key) => fromDateKey(key).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
const day = (key) => fromDateKey(key).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
const minus = (a, b) => Math.round((a - b) * 100) / 100
const RECEIPTS = 8
const WITH_BILLS = 6 // beside the bills there is room for fewer

/** The book itself: its spine, one page and whatever lies beside it. */
export function LedgerBook({ side = null, children }) {
  return (
    <div className={`jg-desk ${side ? '' : 'is-alone'}`}>
      <div className="jg-book">
        <div className="jg-page">{children}</div>
      </div>
      {side}
    </div>
  )
}

/** Money left: a minus sign and red once it is overspent. */
function Left({ n, none = false }) {
  if (none) return '—'
  return n < 0 ? <span className="is-bad">−{plain(n)}</span> : plain(n)
}

function Row({ row, note, tag, open, onPick, testId, label }) {
  const planned = row.planned > 0
  const used = planned ? Math.max(0, Math.min(1, row.spent / row.planned)) : row.spent > 0 ? 1 : 0
  const left = minus(row.planned, row.spent)
  return (
    <tr className={open ? 'is-open' : ''} onClick={() => onPick(open ? null : row.id)} data-testid={testId} data-status={row.status} aria-label={label}>
      <th scope="row">
        <span className="jg-name">
          <button type="button" aria-expanded={open}>
            {row.name}
          </button>
          {tag && <em className={left < 0 && planned ? 'is-bad' : ''}>{tag}</em>}
          {note && <small>{note}</small>}
        </span>
      </th>
      <td>{planned ? plain(row.planned) : '—'}</td>
      <td>{row.spent < 0 ? `−${plain(row.spent)}` : plain(row.spent)}</td>
      <td className="jg-left">
        <Left n={left} none={!planned} />
      </td>
      <td>
        <span className={`jg-bar ${left < 0 && planned ? 'is-over' : ''}`} role="img" aria-label={planned ? `${Math.round((row.spent / row.planned) * 100)}% used` : 'No plan'}>
          <i style={{ width: `${Math.round(used * 100)}%` }} />
        </span>
      </td>
    </tr>
  )
}

function Total({ name, planned, spent, testId }) {
  return (
    <tr className="jg-total" data-testid={testId}>
      <th scope="row">{name}</th>
      {[planned, spent].map((n, i) => (
        <td key={i}>
          <span>{plain(n)}</span>
        </td>
      ))}
      <td>
        <span>
          <Left n={minus(planned, spent)} />
        </span>
      </td>
      <td />
    </tr>
  )
}

const Columns = () => (
  <thead>
    <tr>
      <th scope="col">Account of</th>
      <th scope="col">Planned</th>
      <th scope="col">Spent</th>
      <th scope="col">Left</th>
      <th scope="col">Used</th>
    </tr>
  </thead>
)

/** The right page: the account of bills (Step 243), then the receipts, or the line you pressed (`panel`). */
export function LedgerRight({ fc, dueLine, picked, onPick, days, onShowAll, panel }) {
  return (
    <div className="jg-right">
      {fc.rows.length > 0 && (
        <table className="jg-table">
          <Columns />
          <tbody data-testid="budget-fixed">
            <tr className="jg-group">
              <th scope="rowgroup" colSpan={1}>
                Bills and fixed
              </th>
              <td />
              <td />
              <td />
              <td />
            </tr>
            {fc.rows.map((r) => (
              <Row key={r.id} row={r} label={r.name} note={dueLine(r)} open={picked === r.id} onPick={onPick} testId="budget-fixed-row" />
            ))}
            <Total name="Bills total" planned={fc.planned} spent={fc.spent} />
          </tbody>
        </table>
      )}
      {panel || <Receipts days={days} onShowAll={onShowAll} room={fc.rows.length ? WITH_BILLS : RECEIPTS} />}
    </div>
  )
}

/** The latest few purchases, a torn receipt each. */
function Receipts({ days, onShowAll, room = RECEIPTS }) {
  const all = days.flatMap((d) => d.items)
  return (
    <aside className="jg-receipts" aria-label="Latest spending">
      {all.length === 0 && <p className="jg-receipt is-blank">No spending yet this month.</p>}
      {all.slice(0, room).map((t, i) => (
        <article key={t.id ?? i} className="jg-receipt" data-testid="budget-receipt">
          <h3 title={t.description || undefined}>{t.description || 'No description'}</h3>
          <p>{day(t.date)}</p>
          <p>{t.category || 'No category'}</p>
          <p className="jg-receipt-total">
            <span>{t.amount > 0 ? 'Refund' : 'Total'}</span>
            <b>{money(Math.abs(t.amount))}</b>
          </p>
        </article>
      ))}
      <button type="button" className="jg-all" onClick={onShowAll}>
        {all.length > room ? `See all ${all.length} this month` : 'Open Transactions'}
      </button>
    </aside>
  )
}

/** The page: the month's figures, then the account of everyday spending, ruled in red. */
export function LedgerPage({ m, head, pos, envs, fc, tools, note, tags, picked, onPick, today, children }) {
  const name = monthName(m.month)
  const year = m.month.slice(0, 4)
  const pace = spendingPace(head, pos)
  const figures = [
    head.planned > 0 && { label: head.left < 0 ? 'Over plan' : pos.when === 'past' ? 'Left over' : 'Left to spend', value: money(Math.abs(head.left), true), main: true, bad: head.left < 0, testId: 'stat-remaining' },
    { label: 'Planned', value: money(head.planned, true) },
    { label: pos.when === 'current' ? 'Spent so far' : 'Spent', value: money(head.spent, true), note: pace?.label },
    fc.rows.length > 0 && { label: 'Bills to come', value: money(head.billsLeft, true), note: `${fc.paidCount} of ${fc.rows.length} paid`, testId: 'budget-fixed-summary' },
    head.perDay != null && pos.when !== 'past' && { label: `A day, ${head.daysLeft} ${head.daysLeft === 1 ? 'day' : 'days'} left`, value: money(head.perDay, true), testId: 'budget-per-day' },
  ].filter(Boolean)
  return (
    <>
      <header className="jg-head">
        <h1 data-testid="budget-headline">
          {name} budget {year !== today.slice(0, 4) && <small>{year}</small>}
        </h1>
        {tools}
      </header>
      <div className="jg-figures">
        <dl data-testid="budget-hero">
          {figures.map((f) => (
            <div key={f.label} className={f.main ? 'is-main' : ''}>
              <dt>{f.label}</dt>
              <dd className={f.bad ? 'is-bad' : ''} data-testid={f.testId}>
                {f.value}
              </dd>
              {f.note && <dd className="jg-figure-note">{f.note}</dd>}
            </div>
          ))}
        </dl>
        {note && (
          <p className="jg-pen" data-testid="budget-note">
            {note}
          </p>
        )}
      </div>
      <table className="jg-table">
        <Columns />
        <tbody data-testid="budget-envelopes">
          <tr className="jg-group">
            <th scope="rowgroup" colSpan={1}>
              Everyday
            </th>
            <td />
            <td />
            <td />
            <td />
          </tr>
          {envs.map((e) => (
            <Row
              key={e.id}
              row={e}
              label={e.name}
              tag={e.status === 'ok' || e.status === 'untouched' ? null : tags[e.status]}
              note={e.last ? `${e.last.description || 'Last'}, ${short(e.last.date)}` : e.spent ? null : 'Nothing spent yet'}
              open={picked === e.id}
              onPick={onPick}
              testId="budget-envelope"
            />
          ))}
          {envs.length ? (
            <Total name="Everyday total" planned={head.everydayPlanned} spent={head.everydaySpent} testId="budget-everyday-total" />
          ) : (
            <tr className="jg-empty">
              <th scope="row">Nothing planned yet. Use Edit plan.</th>
              <td />
              <td />
              <td />
              <td />
            </tr>
          )}
        </tbody>
      </table>
      {children}
      <footer className="jg-foot">
        <p>
          Income <b>{money(m.income)}</b>, spending <b>{money(m.spent)}</b>, {m.net < 0 ? 'short by' : 'kept'} <b>{money(Math.abs(m.net))}</b>
        </p>
        <span aria-hidden="true">folio {Number(m.month.slice(5))}</span>
      </footer>
    </>
  )
}
