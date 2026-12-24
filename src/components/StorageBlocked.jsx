// Step 178: shown instead of the app when the browser can't open your saved data. Starting empty
// would look like everything was lost, and sync could then copy that to your other devices.

export function StorageBlocked() {
  return (
    <main className="view page-safety" role="alert" data-testid="storage-blocked">
      <h1>Your saved data couldn’t be opened</h1>
      <p>
        This is usually a temporary browser problem. Nothing was changed, on this device or in Google Drive. Try again; if that doesn’t help, close and reopen the
        browser, and check that the device has free space.
      </p>
      <p>Don’t clear this site’s data: that would delete the copy saved here.</p>
      <div className="page-safety-actions">
        <button type="button" className="button button-primary" onClick={() => window.location.reload()}>
          Try again
        </button>
      </div>
    </main>
  )
}

/** Step 216: this window doesn't let the app keep anything, so whatever you typed would be gone on closing it. */
export function StorageOff() {
  return (
    <main className="view page-safety" role="alert" data-testid="storage-off">
      <h1>This browser window can’t save anything</h1>
      <p>
        Cookies and site data are blocked here, so the planner has nowhere to keep your data. This happens in some private windows, or when a browser setting blocks
        them.
      </p>
      <p>Open the planner in an ordinary window, or allow cookies and site data for this site in the browser’s settings. Then try again.</p>
      <div className="page-safety-actions">
        <button type="button" className="button button-primary" onClick={() => window.location.reload()}>
          Try again
        </button>
      </div>
    </main>
  )
}
