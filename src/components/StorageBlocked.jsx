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
