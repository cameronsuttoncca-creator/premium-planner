// Installing the app: the "new version is ready" notice and the Settings card.

import { useState } from 'react'

/** Shows at the top of every page once a new version has downloaded. */
export function UpdateNotice({ app }) {
  if (!app.updateReady) return null
  return (
    <div className="notice update-notice" role="status" data-testid="update-notice">
      A new version of Premium Planner is ready.{' '}
      <button type="button" className="text-button" onClick={app.reload}>
        Reload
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
    <section className="card" aria-labelledby="install-title" data-testid="install-card">
      <h3 className="card-title" id="install-title">
        Install on this device
      </h3>
      {app.installed ? (
        <p className="card-text" data-testid="install-done">
          <strong>Installed ✓</strong> Open it from the <strong>Planner</strong> icon on your home screen. It works
          without internet.
        </p>
      ) : (
        <>
          <p className="card-text">
            Put Premium Planner on your home screen as <strong>Planner</strong>. It opens full screen like any other app
            and works without internet: your changes sync when you're back online.
          </p>
          {app.canInstall ? (
            <div className="button-row">
              <button type="button" className="button button-primary" onClick={install}>
                Install app
              </button>
            </div>
          ) : (
            <div data-testid="install-steps">
              <p className="card-text">
                <strong>Android phone:</strong> open this page in <strong>Chrome</strong>, tap the <strong>⋮</strong> menu
                at the top right, then <strong>Add to home screen</strong> → <strong>Install</strong>.
              </p>
              <p className="card-text muted">
                On a computer, Chrome and Edge show an install icon at the right end of the address bar.
              </p>
            </div>
          )}
          {declined && <p className="card-text muted">No problem: you can install it any time from here.</p>}
        </>
      )}
    </section>
  )
}
