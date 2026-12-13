// The Transactions tab on the Budget page (Step 45): every transaction in the chosen
// month, newest first, with a search box and Category, Account and Type filters.
// View only: transactions are entered in the spreadsheet.
import { fromDateKey } from '../lib/dates'
import { NO_FILTERS, TYPE_LABELS, filterTransactions, monthTransactions, transactionChoices, transactionTotals } from '../lib/budget'
import { formatMoney } from '../lib/money'

const monthLabel = (month) => fromDateKey(`${month}-01`).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })

const shortDate = (key) => fromDateKey(key).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
const weekday = (key) => fromDateKey(key).toLocaleDateString(undefined, { weekday: 'short' })

function Amount({ value }) {
  return <span className={`tx-amount ${value > 0 ? 'is-in' : ''}`}>{value > 0 ? `+${formatMoney(value)}` : formatMoney(value)}</span>
}

export function TransactionsList({ budget, month, filters, onFilters, narrow }) {
  const all = monthTransactions(budget, month)
  const choices = transactionChoices(all)
  // A filter picked from the Budget table may not be used this month: still offer it, so it can be cleared.
  if (filters.category && !choices.categories.some((c) => c.toLowerCase() === filters.category.toLowerCase())) choices.categories.unshift(filters.category)
  if (filters.account && !choices.accounts.some((a) => a.toLowerCase() === filters.account.toLowerCase())) choices.accounts.unshift(filters.account)
  const list = filterTransactions(all, filters)
  const totals = transactionTotals(list)
  const filtered = Object.values(filters).some((v) => v.trim())
  const set = (key) => (e) => onFilters({ ...filters, [key]: e.target.value })

  return (
    <section className="tx-view" aria-label={`Transactions, ${monthLabel(month)}`} data-testid="tx-view">
      <div className="tx-filters">
        <input
          type="search"
          className="tx-search"
          placeholder="Search description, category, account, notes"
          aria-label="Search transactions"
          value={filters.query}
          onChange={set('query')}
        />
        <select aria-label="Category" value={filters.category} onChange={set('category')}>
          <option value="">All categories</option>
          {choices.categories.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <select aria-label="Account" value={filters.account} onChange={set('account')}>
          <option value="">All accounts</option>
          {choices.accounts.map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </select>
        <select aria-label="Type" value={filters.type} onChange={set('type')}>
          <option value="">All types</option>
          {Object.entries(TYPE_LABELS).map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
        {filtered && (
          <button type="button" className="button button-ghost button-small" onClick={() => onFilters(NO_FILTERS)}>
            Clear filters
          </button>
        )}
      </div>

      <p className="tx-summary" data-testid="tx-summary" role="status">
        <span>
          <strong>{filtered ? `${totals.count} of ${all.length}` : totals.count}</strong> {all.length === 1 ? 'transaction' : 'transactions'}
        </span>
        <span aria-hidden="true">·</span>
        <span>
          Money in <strong className="tx-in">{formatMoney(totals.moneyIn)}</strong>
        </span>
        <span aria-hidden="true">·</span>
        <span>
          Money out <strong>{formatMoney(totals.moneyOut)}</strong>
        </span>
      </p>

      {all.length === 0 ? (
        <p className="empty-state" data-testid="tx-empty">
          No transactions for {monthLabel(month)}.
        </p>
      ) : list.length === 0 ? (
        <p className="empty-state" data-testid="tx-empty">
          No transactions match.{' '}
          <button type="button" className="text-button" onClick={() => onFilters(NO_FILTERS)}>
            Clear filters
          </button>
        </p>
      ) : narrow ? (
        <ul className="tx-list" data-testid="tx-list">
          {list.map((t) => (
            <li key={t.key} className="tx-row" data-testid="tx-row">
              <div className="tx-row-main">
                <span className="tx-desc">{t.description || t.category || TYPE_LABELS[t.type]}</span>
                {t.notes && <span className="tx-notes">{t.notes}</span>}
                <span className="tx-meta">{[shortDate(t.date), t.category, t.account].filter(Boolean).join(' · ')}</span>
              </div>
              <Amount value={t.amount} />
            </li>
          ))}
        </ul>
      ) : (
        <div className="bill-table-wrap tx-card">
          <table className="bill-table tx-table" data-testid="tx-list">
            <thead>
              <tr>
                <th scope="col">Date</th>
                <th scope="col">Description</th>
                <th scope="col">Category</th>
                <th scope="col">Account</th>
                <th scope="col">Type</th>
                <th scope="col" className="num">
                  Amount
                </th>
              </tr>
            </thead>
            <tbody>
              {list.map((t) => (
                <tr key={t.key} data-testid="tx-row">
                  <td className="tx-date">
                    {shortDate(t.date)} <span className="muted">{weekday(t.date)}</span>
                  </td>
                  <td className="tx-desc-cell">
                    <span className="tx-desc">{t.description || '—'}</span>
                    {t.notes && <span className="tx-notes">{t.notes}</span>}
                  </td>
                  <td className="tx-wrap">{t.category || '—'}</td>
                  <td className="tx-wrap muted">{t.account || '—'}</td>
                  <td>
                    <span className={`tx-type tx-type-${t.type}`}>{TYPE_LABELS[t.type]}</span>
                  </td>
                  <td className="num">
                    <Amount value={t.amount} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="field-hint">To add or change a transaction, use the Transactions page (under Money). Money in shows with a +.</p>
    </section>
  )
}
