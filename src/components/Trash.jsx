// Settings → Trash (Step 214): what you deleted in the last 30 days, newest first. The rules are in lib/trash.js.

import { useState } from 'react'
import { TRASH_DAYS, TRASH_KINDS, daysLeft, placeTaken, trashName } from '../lib/trash'
import { timeAgo } from '../lib/dates'
import { SettingsGroup } from './SettingsCard'

const PAGE = 50
const left = (n) => (n <= 1 ? 'gone tomorrow' : `${n} days left`)

export function TrashRows({ data, now, onRestore, onEmpty }) {
  const [sure, setSure] = useState(null) // an entry's id, or 'all'
  const [limit, setLimit] = useState(PAGE)
  const list = [...(data.trash ?? [])].reverse()
  if (list.length === 0) {
    return (
      <SettingsGroup title="Trash">
        <p className="setting-note trash-empty" data-testid="trash-empty">
          The trash is empty. What you delete waits here for {TRASH_DAYS} days.
        </p>
      </SettingsGroup>
    )
  }
  return (
    <SettingsGroup title="Trash">
      <div className="trash-head">
        <span>
          {list.length} {list.length === 1 ? 'thing' : 'things'}
        </span>
        {sure === 'all' ? (
          <span className="undo-confirm">
            <button
              type="button"
              className="button button-danger button-small"
              onClick={() => {
                onEmpty()
                setSure(null)
              }}
            >
              Yes, delete all for good
            </button>
            <button type="button" className="button button-ghost button-small" onClick={() => setSure(null)}>
              Cancel
            </button>
          </span>
        ) : (
          <button type="button" className="button button-ghost button-small" onClick={() => setSure('all')}>
            Empty trash…
          </button>
        )}
      </div>
      <ul className="trash-list">
        {list.slice(0, limit).map((e) => {
          const name = trashName(e)
          const taken = placeTaken(data, e)
          return (
            <li key={e.id} className="trash-row" data-testid="trash-row">
              <div className="trash-text">
                <span className="trash-name">{name}</span>
                <span className="setting-note">
                  {TRASH_KINDS[e.kind].label} · deleted {timeAgo(e.at, now)} · {left(daysLeft(e, now))}
                </span>
                {taken && <span className="setting-note">That day has a new log, so this one can’t be put back. Delete the new one first.</span>}
              </div>
              <div className="trash-actions">
                {sure === e.id ? (
                  <>
                    <button
                      type="button"
                      className="button button-danger button-small"
                      onClick={() => {
                        onEmpty(e.id)
                        setSure(null)
                      }}
                    >
                      Delete for good
                    </button>
                    <button type="button" className="button button-ghost button-small" onClick={() => setSure(null)}>
                      Cancel
                    </button>
                  </>
                ) : (
                  <>
                    <button type="button" className="button button-primary button-small" disabled={taken} onClick={() => onRestore(e)} aria-label={`Restore ${name}`}>
                      Restore
                    </button>
                    <button type="button" className="button button-ghost button-small" onClick={() => setSure(e.id)} aria-label={`Delete ${name} for good`}>
                      Delete now
                    </button>
                  </>
                )}
              </div>
            </li>
          )
        })}
      </ul>
      {list.length > limit && (
        <button type="button" className="text-button trash-more" onClick={() => setLimit((n) => n + PAGE)}>
          Show more ({list.length - limit})
        </button>
      )}
    </SettingsGroup>
  )
}
