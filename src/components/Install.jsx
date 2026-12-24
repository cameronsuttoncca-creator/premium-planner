// Installing the app: the "new version is ready" notice and the Settings card.

import { useState } from 'react'
import { SettingsRow } from './SettingsCard'

/** Shows at the top of every page once a new version has downloaded. */
export function UpdateNotice({ app }) {
  if (!app.updateReady) return null
  return (
    <div className="notice update-notice" role="status" data-testid="update-notice">
      A new version of Premium Planner is ready.{' '}
      <button type="button" className="text-button" onClick={app.reload} disabled={app.switching}>
        {app.switching ? 'Reloading…' : 'Reload'}
      </button>
    </div>
  )
}

/** The "Install on this device" card in Settings. */
export function InstallCard({ app }) {
  const [declined, setDeclined] = useState(false)

  const install = async () => {
    setDeclined(!(await app.install()))
  }

  return (
    <SettingsRow
      title="Install on this device"
      id="install-title"
      testId="install-card"
      note={
        app.installed ? (
          <span data-testid="install-done">
            <strong>Installed ✓</strong> Open it from the <strong>Planner</strong> icon on your home screen. It works without internet. On Android, press and hold the icon to add an expense, a task or a note.
          </span>
        ) : (
          <>
            Adds <strong>Planner</strong> to your home screen; it opens full screen and works offline.
            {declined && ' No problem: you can install it any time from here.'}
          </>
        )
      }
      control={
        !app.installed && app.canInstall ? (
          <button type="button" className="button button-primary button-small" onClick={install}>
            Install app
          </button>
        ) : null
      }
    >
      {!app.installed && !app.canInstall && (
        <div data-testid="install-steps" className="setting-steps">
          <p>
            <strong>Android phone:</strong> open this page in <strong>Chrome</strong>, tap the <strong>⋮</strong> menu at the
            top right, then <strong>Add to home screen</strong> → <strong>Install</strong>.
          </p>
          <p className="muted">On a computer, Chrome and Edge show an install icon at the right end of the address bar.</p>
        </div>
      )}
    </SettingsRow>
  )
}
