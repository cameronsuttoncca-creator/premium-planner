// Putting the study plan back the way it was made (Step 234): what was changed, each with a tick.

import { useState } from 'react'
import { Modal } from '../Modal'
import { planChanges } from '../../lib/airforce/restore'

export function RestoreDialog({ af, today, onRestore, onClose }) {
  const changes = planChanges(af, today)
  const [keep, setKeep] = useState([]) // changes to leave as they are
  const chosen = changes.filter((c) => !keep.includes(c.id))
  return (
    <Modal title="Restore the study plan" onClose={onClose} width={480}>
      <div className="task-form" data-testid="af-restore">
        {changes.length ? (
          <>
            <p>These changes are ticked to be taken back. Untick any you meant to make.</p>
            <fieldset className="field af-felt">
              <legend className="visually-hidden">Changes to take back</legend>
              {changes.map((c) => (
                <label key={c.id}>
                  <input type="checkbox" checked={!keep.includes(c.id)} onChange={(e) => setKeep(e.target.checked ? keep.filter((k) => k !== c.id) : [...keep, c.id])} /> {c.text}
                </label>
              ))}
            </fieldset>
          </>
        ) : (
          <p>Nothing was moved, skipped or marked, and your study limits are the plan’s own.</p>
        )}
        <span className="af-hint">
          Finished work, scores and notes stay. If you marked something done by mistake, tap it on the calendar and undo it there. The start date is in Settings, and trips are under Vacations.
        </span>
        <div className="modal-actions">
          <button type="button" className="button button-ghost" onClick={onClose}>
            {changes.length ? 'Cancel' : 'Close'}
          </button>
          {changes.length > 0 && (
            <button type="button" className="button button-primary" disabled={!chosen.length} onClick={() => onRestore((x) => chosen.reduce((a, c) => c.change(a), x))}>
              Restore
            </button>
          )}
        </div>
      </div>
    </Modal>
  )
}
