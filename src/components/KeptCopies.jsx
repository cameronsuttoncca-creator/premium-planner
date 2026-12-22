// Step 178: Settings → Backups shows any copy of your data that was kept aside (saved data that
// couldn't be read, or an older copy that newer data replaced), so it can be put back or saved as a file.

import { useState } from 'react'
import { bigStore } from '../lib/bigStore'
import { todayKey } from '../lib/dates'
import { downloadFile } from '../lib/download'
import { keptCopies } from '../lib/storage'
import { describeCopy } from '../lib/sync'
import { SettingsRow } from './SettingsCard'

export function KeptCopies({ onRestore, onMessage }) {
  const [copies, setCopies] = useState(() => keptCopies())
  const [confirm, setConfirm] = useState(null) // { key, action: 'restore' | 'remove' }

  const restore = (copy) => {
    onRestore(copy.data)
    onMessage({ tone: 'success', text: 'The copy kept aside was restored. "Undo last import" puts back what was here before.' })
  }
  const remove = (copy) => {
    bigStore.removeItem(copy.key)
    setCopies(keptCopies())
    onMessage({ tone: 'success', text: 'The copy kept aside was removed.' })
  }

  return copies.map((copy) => (
    <SettingsRow
      key={copy.key}
      title="Copy kept aside"
      testId="kept-copy"
      note={`${copy.label}: ${copy.data ? describeCopy(copy.data) : 'this version of the app can’t open it, but you can download it.'}`}
      control={
        <span className="undo-confirm">
          {confirm?.key === copy.key ? (
            <>
              <button
                type="button"
                className="button button-danger button-small"
                onClick={() => {
                  setConfirm(null)
                  if (confirm.action === 'restore') restore(copy)
                  else remove(copy)
                }}
              >
                {confirm.action === 'restore' ? 'Yes, replace everything' : 'Yes, remove it'}
              </button>
              <button type="button" className="button button-ghost button-small" onClick={() => setConfirm(null)}>
                Cancel
              </button>
            </>
          ) : (
            <>
              {copy.data && (
                <button type="button" className="button button-ghost button-small" onClick={() => setConfirm({ key: copy.key, action: 'restore' })}>
                  Restore…
                </button>
              )}
              <button type="button" className="button button-ghost button-small" onClick={() => downloadFile(`premium-planner-kept-copy-${todayKey()}.json`, bigStore.getItem(copy.key))}>
                Download
              </button>
              <button type="button" className="button button-ghost button-small" onClick={() => setConfirm({ key: copy.key, action: 'remove' })}>
                Remove…
              </button>
            </>
          )}
        </span>
      }
    />
  ))
}
