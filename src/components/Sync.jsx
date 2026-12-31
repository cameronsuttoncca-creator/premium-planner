// Sync across devices: the sidebar status line, the Settings card, and the
// "which copy do you want to keep?" pop-up.

import { describeCopy, statusText } from '../lib/sync'
import { SyncIcon } from './Icons'
import { Modal } from './Modal'
import { SettingsRow } from './SettingsCard'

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

/**
 * On phones the sidebar status is out of sight. Step 108.2: while sync needs you, a small sync icon
 * with a gold dot sits in the top bar next to ＋; tapping it signs in or opens the choice.
 */
export function SyncPhoneButton({ sync }) {
  if (!sync.enabled || !['sign-in', 'choice'].includes(sync.status)) return null
  const signIn = sync.status === 'sign-in'
  return (
    <button
      type="button"
      className="icon-button top-sync"
      onClick={signIn ? sync.signIn : sync.openChoice}
      aria-label={signIn ? 'Sync is paused: sign in with Google' : 'Sync is paused: choose which copy to keep'}
      title={signIn ? 'Sync is paused: sign in with Google' : 'Sync is paused: choose which copy to keep'}
      data-testid="sync-phone-button"
    >
      <SyncIcon size={20} />
      <span className="top-sync-dot" aria-hidden="true" />
    </button>
  )
}

/** The "Sync across devices" row in Settings: a switch, the status, and the button the moment needs. */
export function SyncCard({ sync, now }) {
  const action = !sync.enabled ? null : sync.status === 'sign-in' ? (
    <button type="button" className="button button-primary button-small" onClick={sync.signIn}>
      Sign in with Google
    </button>
  ) : sync.hasPendingChoice ? (
    <button type="button" className="button button-primary button-small" onClick={sync.openChoice}>
      Choose which copy to keep
    </button>
  ) : (
    <button type="button" className="button button-ghost button-small" onClick={sync.syncNow} disabled={sync.status === 'syncing'}>
      Sync now
    </button>
  )
  return (
    <SettingsRow
      title="Sync across devices"
      id="sync-title"
      testId="sync-card"
      note={
        sync.enabled ? (
          <>
            <span>On: changes go to your Google Drive in seconds; other open devices show them within about half a minute, the rest when you open them.</span>{' '}
            <span data-testid="sync-card-status">{statusText(sync.status, sync.lastSyncedAt, now)}</span>
            {sync.staysSignedIn && <span data-testid="stays-signed-in"> · This device stays signed in to Google.</span>}
            {sync.lastMerge && (
              <span className="sync-merged" data-testid="sync-merged">
                {' · '}Combined changes from your other device
                {sync.lastMerge.clashes > 0 && ` (${sync.lastMerge.clashes} edited on both: the newer edit was kept)`}.
                {sync.lastMerge.dropped?.length > 0 && ` Deleted on one device though changed on the other: ${sync.lastMerge.dropped.join(', ')}.`}
                {(sync.lastMerge.clashes > 0 || sync.lastMerge.dropped?.length > 0) && ' If that’s wrong, Backups has a copy from just before.'}
              </span>
            )}
          </>
        ) : (
          'Off. Keeps a private copy in your Google Drive so your phone and computer match. Turn it on once on each device.'
        )
      }
      control={
        <>
          {action}
          <input
            type="checkbox"
            role="switch"
            className="switch"
            checked={sync.enabled}
            onChange={(e) => (e.target.checked ? sync.signIn() : sync.turnOff())}
            aria-label={sync.enabled ? (sync.keepsSignIn ? 'Turn off sync' : 'Turn off sync & sign out') : 'Turn on sync (sign in with Google)'}
          />
        </>
      }
    >
      {sync.error && (
        <p className="field-error" role="alert">
          {sync.error}
        </p>
      )}
    </SettingsRow>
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
