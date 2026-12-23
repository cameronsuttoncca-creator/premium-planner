// "Needs you" on the phone Home (Step 193): the first list, and a pop-up with everything on it.
// On a computer the same items are the first group of Home's list (HomeBrief.jsx). The rules are in
// lib/homeNeeds.js.

import { formatMoney } from '../lib/money'
import { Modal } from './Modal'

const extra = (n) => (n.value != null ? formatMoney(Math.abs(n.value)) : n.note)

function NeedRow({ n, onAct }) {
  return (
    <button type="button" className={`ny-row is-${n.tone}`} onClick={() => onAct(n)} data-testid="need" data-need={n.id}>
      <span className="ny-dot" aria-hidden="true" />
      <span className="ny-label">{n.label}</span>
      {extra(n) && <span className="ny-extra">{extra(n)}</span>}
      <span className="ny-go">{n.action} ›</span>
    </button>
  )
}

/** Phone: the first few, as a plain list. */
export function NeedsPhoneList({ list, count = 3 }) {
  const { showing, hidden } = list
  const more = showing.length - count
  return (
    <>
      {showing.length === 0 && <p className="ph-empty">Nothing needs you right now.</p>}
      <ul className="ph-list">
        {showing.slice(0, count).map((n) => (
          <li key={n.id}>
            <NeedRow n={n} onAct={list.act} />
          </li>
        ))}
        {(more > 0 || hidden.length > 0) && (
          <li className="ph-row">
            <button type="button" className="ph-more" onClick={() => list.setOpen(true)}>
              {more > 0 ? `+${more} more` : `${hidden.length} put off`}
            </button>
          </li>
        )}
      </ul>
    </>
  )
}

const laterText = (n) => (n.later === 1 ? 'tomorrow' : 'next week')

/** Everything on the list, each with its action and Later. */
export function NeedsDialog({ list }) {
  if (!list.open) return null
  const { showing, hidden } = list
  return (
    <Modal title="Needs you" onClose={() => list.setOpen(false)} width={620} labelledBy="needs-title" sheet={false}>
      {showing.length === 0 ? (
        <p className="modal-message">Nothing needs you right now.</p>
      ) : (
        <ul className="ny-list" data-testid="needs-all">
          {showing.map((n) => (
            <li key={n.id} className={`ny-item is-${n.tone}`} data-testid="needs-item" data-need={n.id}>
              <span className="ny-dot" aria-hidden="true" />
              <span className="ny-text">
                <span className="ny-label">{n.label}</span>
                {extra(n) && <span className="ny-extra">{extra(n)}</span>}
              </span>
              <span className="ny-actions">
                <button type="button" className="text-button" onClick={() => list.putOff(n)} aria-label={`Later: hide "${n.label}" until ${laterText(n)}`} title={`Hide until ${laterText(n)}`}>
                  Later
                </button>
                <button type="button" className="button button-small button-ghost" onClick={() => list.act(n)} aria-label={`${n.action}: ${n.label}`}>
                  {n.action}
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
      <p className="ny-foot">
        {hidden.length > 0 ? (
          <>
            {hidden.length} put off until later.{' '}
            <button type="button" className="text-button" onClick={list.showHidden}>
              Show {hidden.length === 1 ? 'it' : 'them'} again
            </button>
          </>
        ) : (
          showing.length > 0 && 'Later hides something until tomorrow, or for a week if it isn’t pressing.'
        )}
      </p>
    </Modal>
  )
}
