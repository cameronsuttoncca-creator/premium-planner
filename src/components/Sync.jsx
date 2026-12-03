// Sync across devices: the sidebar status line, the Settings card, and the
// "which copy do you want to keep?" pop-up.

import { describeCopy, statusText } from '../lib/sync'
import { Modal } from './Modal'

/** The small status line at the bottom of the sidebar. */
export function SyncStatus({ sync, now, onOpenSettings }) {
  if (!sync.enabled) return null
  const text = sync.status === 'sign-in' || sync.status === 'choice' ? 'Sync paused' : statusText(sync.status, sync.lastSyncedAt, now)
  const action =
    sync.status === 'sign-in'
      ? { label: 'Sign in', onClick: sync.signIn }
      : sync.status === 'choice' && sync.hasPendingChoice
        ? { label: 'Choose', onClick: sync.openChoice }
        : null
  return (
    <div className={`sync-status is-${sync.status}`} data-testid="sync-status" role="status">
      <span className="sync-dot" aria-hidden="true" />
      <button type="button" className="sync-text" onClick={onOpenSettings} title="Sync settings">
        {text}
      </button>
      {action && (
        <button type="button" className="text-button sync-action" onClick={action.onClick}>
          {action.label}
        </button>
      )}
    </div>
  )
}

/** On phones the sidebar status is out of sight, so a notice shows when sync needs you. */
export function SyncPhoneNotice({ sync }) {
  if (!sync.enabled || !['sign-in', 'choice'].includes(sync.status)) return null
  const signIn = sync.status === 'sign-in'
  return (
    <div className="notice tone-warning sync-phone-notice" data-testid="sync-phone-notice">
      {signIn ? 'Sync is paused until you sign in with Google again.' : 'Sync is paused: choose which copy to keep.'}{' '}
      <button type="button" className="text-button" onClick={signIn ? sync.signIn : sync.openChoice}>
        {signIn ? 'Sign in' : 'Choose'}
      </button>
    </div>
  )
}

/** The "Sync across devices" card in Settings. */
export function SyncCard({ sync, now }) {
  return (
    <section className="card" aria-labelledby="sync-title" data-testid="sync-card">
      <h3 className="card-title" id="sync-title">
        Sync across devices
      </h3>
      {!sync.enabled ? (
        <>
          <p className="card-text">
            Keep a copy of everything in your own Google Drive, so your phone and computer show the same tasks, habits,
            bills and budget. It goes in a hidden app folder that only this app can see, and nothing else in your Drive is
            touched. Turn sync on in the same way on each device.
          </p>
          <button type="button" className="button button-primary" onClick={sync.signIn}>
            Turn on sync (sign in with Google)
          </button>
        </>
      ) : (
        <>
          <p className="card-text">
            Sync is <strong>on</strong> for this device. Changes save to your Google Drive a few seconds after you make them,
            and the app checks for changes from your other devices when you open it or come back to it.
          </p>
          <p className="card-text muted" data-testid="sync-card-status">
            {statusText(sync.status, sync.lastSyncedAt, now)}
          </p>
          <div className="button-row">
            {sync.status === 'sign-in' ? (
              <button type="button" className="button button-primary" onClick={sync.signIn}>
                Sign in with Google
              </button>
            ) : sync.hasPendingChoice ? (
              <button type="button" className="button button-primary" onClick={sync.openChoice}>
                Choose which copy to keep
              </button>
            ) : (
              <button type="button" className="button button-ghost" onClick={sync.syncNow} disabled={sync.status === 'syncing'}>
                Sync now
              </button>
            )}
            <button type="button" className="button button-ghost" onClick={sync.turnOff}>
              {sync.keepsSignIn ? 'Turn off sync' : 'Turn off sync & sign out'}
            </button>
          </div>
        </>
      )}
      {sync.error && (
        <p className="field-error" role="alert">
          {sync.error}
        </p>
      )}
    </section>
  )
}

/** Asks which copy to keep: the first time on a device, or when both copies changed. */
export function SyncChoiceDialog({ choice, localData, onChoose, onLater }) {
  const first = choice.kind === 'first'
  const driveDate = new Date(choice.remote.modifiedTime).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
  return (
    <Modal title={first ? 'Use your Google Drive copy?' : 'Both copies changed'} onClose={onLater} width={640} labelledBy="sync-choice-title">
      <p className="modal-message">
        {first
          ? 'Your Google Drive already has Premium Planner data. Which copy do you want on this device from now on?'
          : 'This device and your Google Drive both changed since the last sync (for example, edits on two devices while one was offline). Which copy do you want to keep?'}{' '}
        The copy you don't choose is downloaded as a backup file, so nothing is lost.
      </p>
      <ul className="import-list sync-copies" data-testid="sync-copies">
        <li>
          <span>Google Drive (saved {driveDate})</span>
          <span className="import-detail">{describeCopy(choice.remoteData)}</span>
        </li>
        <li>
          <span>This device</span>
          <span className="import-detail">{describeCopy(localData)}</span>
        </li>
      </ul>
      <div className="modal-actions sync-actions">
        <button type="button" className="button button-ghost" onClick={onLater}>
          Decide later
        </button>
        <button type="button" className="button button-ghost" onClick={() => onChoose(false)}>
          Keep this device's copy
        </button>
        <button type="button" className="button button-primary" onClick={() => onChoose(true)}>
          Use the Google Drive copy
        </button>
      </div>
    </Modal>
  )
}
