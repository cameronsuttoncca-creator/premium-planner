// Step 186: says when the spreadsheet's transactions are in the list more than once, shows what would
// go and what it does to this month, and takes the extra copies out when you say so.

import { useMemo, useState } from 'react'
import { fromDateKey } from '../lib/dates'
import { findDoubles } from '../lib/doubles'
import { formatMoney } from '../lib/money'
import { Modal } from './Modal'

const day = (key) => fromDateKey(key).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })

export function DoubledNotice({ transactions, onRemove }) {
  const found = useMemo(() => findDoubles(transactions), [transactions])
  const [open, setOpen] = useState(false)
  const [done, setDone] = useState(null)
  if (!found)
    return done ? (
      <div className="notice tone-success ma-doubled is-good" role="status" data-testid="doubled-done">
        <span>
          Removed {done} extra {done === 1 ? 'copy' : 'copies'}. To put them back, use Settings → Backups → Undo last import.
        </span>
      </div>
    ) : null
  const n = found.extra.length
  const sample = [...found.extra].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6)
  return (
    <>
      <div className="notice tone-warning ma-doubled" role="status" data-testid="doubled-notice">
        <span>
          <strong>Your spreadsheet transactions are here {found.times === 2 ? 'twice' : `${found.times} times`}.</strong> {n.toLocaleString()} are extra copies, so your totals are too high.
        </span>
        <button type="button" className="text-button notice-action" onClick={() => setOpen(true)}>
          Review
        </button>
      </div>
      {open && (
        <Modal title="Remove the extra copies?" onClose={() => setOpen(false)} labelledBy="doubled-title">
          <p className="modal-message">
            {n.toLocaleString()} extra {n === 1 ? 'copy' : 'copies'} from {day(found.from)} to {day(found.to)} will be removed. One of each stays, and so does everything you added in the app or from a bank file.
          </p>
          <ul className="dbl-list" aria-label="Some of the extra copies">
            {sample.map((t) => (
              <li key={t.id}>
                <span>
                  {t.description || t.category || 'No description'} <small>{day(t.date)}</small>
                </span>
                <span>{formatMoney(Math.abs(t.amount))}</span>
              </li>
            ))}
          </ul>
          {n > sample.length && <p className="field-hint">And {(n - sample.length).toLocaleString()} more.</p>}
          {found.unsure > 0 && (
            <p className="field-hint">
              {found.unsure === 1 ? 'One pair on the same day for the same amount no longer matches' : `${found.unsure} pairs on the same day for the same amount no longer match`}, maybe because you changed one of them. Those stay, so check them yourself.
            </p>
          )}
          <p className="field-hint">A copy of your data is kept first. To go back, use Settings → Backups → Undo last import.</p>
          <div className="modal-actions">
            <button type="button" className="button button-ghost" onClick={() => setOpen(false)}>
              Cancel
            </button>
            <button
              type="button"
              className="button button-primary"
              onClick={() => {
                setOpen(false)
                setDone(n)
                onRemove()
              }}
            >
              Remove {n.toLocaleString()} {n === 1 ? 'copy' : 'copies'}
            </button>
          </div>
        </Modal>
      )}
    </>
  )
}
