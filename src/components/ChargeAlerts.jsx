// Step 212: charges worth a second look (Transactions and the phone's Home), and subscriptions found in
// your charges (Bills → Subscriptions). The rules are in lib/chargeAlerts.js.

import { useState } from 'react'
import { formatMoney } from '../lib/money'

const SHOWN = 3

function Alert({ a, actions, open }) {
  return (
    <li className="wl-item" data-testid="charge-alert" data-kind={a.kind}>
      <p className="wl-kind">{a.label}</p>
      <p className="wl-title">{a.title}</p>
      <p className="wl-note">{a.note}</p>
      <div className="wl-actions">
        {a.billId ? (
          <button type="button" className="button button-primary button-small" onClick={() => actions.updateBill(a)}>
            Update the bill
          </button>
        ) : (
          !open && (
            <button type="button" className="button button-primary button-small" onClick={() => actions.see(a)}>
              {a.see}
            </button>
          )
        )}
        <button type="button" className="button button-ghost button-small" onClick={() => actions.ok(a)}>
          {a.ok}
        </button>
      </div>
    </li>
  )
}

/** "Worth a look": the first few alerts, or (on Home) only the top one with a link to the rest. `openId`: its charges are showing. */
export function ChargeAlerts({ alerts, actions, onSeeAll = null, openId = null }) {
  const [all, setAll] = useState(false)
  if (alerts.length === 0) return null
  const shown = onSeeAll ? alerts.slice(0, 1) : all ? alerts : alerts.slice(0, SHOWN)
  return (
    <section className="wl" aria-labelledby="wl-title" data-testid="charge-alerts">
      <div className="wl-head">
        <h2 id="wl-title">Worth a look</h2>
        {!onSeeAll ? (
          <span className="wl-count">{alerts.length}</span>
        ) : (
          alerts.length > 1 && (
            <button type="button" className="wl-link" onClick={onSeeAll}>
              See all {alerts.length}
            </button>
          )
        )}
      </div>
      <ul className="wl-list">
        {shown.map((a) => (
          <Alert key={a.id} a={a} actions={actions} open={a.id === openId} />
        ))}
      </ul>
      {!onSeeAll && shown.length < alerts.length && (
        <button type="button" className="wl-link wl-more" onClick={() => setAll(true)}>
          Show {alerts.length - shown.length} more
        </button>
      )}
    </section>
  )
}

/** "Found in your charges": repeating charges that aren't on the Subscriptions list. */
export function FoundSubscriptions({ found, onAdd, onDismiss }) {
  if (found.length === 0) return null
  return (
    <section className="wl wl-found" aria-labelledby="wl-found-title" data-testid="found-subscriptions">
      <div className="wl-head">
        <h2 id="wl-found-title">Found in your charges</h2>
        <span className="wl-count">{found.length} not on your list</span>
      </div>
      <ul className="wl-list">
        {found.map((f) => (
          <li key={f.id} className="wl-row" data-testid="found-subscription">
            <div className="wl-row-text">
              <p className="wl-title">{f.name}</p>
              <p className="wl-note">{f.note}</p>
            </div>
            <span className="wl-price">
              {formatMoney(f.amount)} a {f.unit}
            </span>
            <div className="wl-actions">
              <button type="button" className="button button-primary button-small" onClick={() => onAdd(f)} aria-label={`Add ${f.name} as subscription`}>
                Add as subscription
              </button>
              <button type="button" className="button button-ghost button-small" onClick={() => onDismiss(f)} aria-label={`${f.name} is not a subscription`}>
                Not one
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}
