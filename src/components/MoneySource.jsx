// Settings → Money (Step 101, design MS1 "rows"): where money numbers come from, a one-time
// Copy from spreadsheet, and what the app holds. Your spreadsheet is only ever read, never changed.

import { useState } from 'react'
import { hasSheetCopies } from '../lib/budget'
import { daysBetween, todayKey } from '../lib/dates'
import { sizeText } from '../lib/driveBackup'
import { canKeepInApp, copiedText, copySummary } from '../lib/moneySource'
import { ConfirmDialog, Modal } from './Modal'
import { SettingsGroup, SettingsRow } from './SettingsCard'

const day = (iso) => new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })

export function MoneySourceGroup({ budget, paychecks, settings, sheets, onUpdateSettings, backup, onClearOld, onBeforeCopy }) {
  const [copying, setCopying] = useState(false)
  const [switching, setSwitching] = useState(false) // the "Switch off the spreadsheet?" panel
  const [clearing, setClearing] = useState(false)
  const [again, setAgain] = useState(false) // Step 207: "Copy again" asks first
  const off = settings.moneySource === 'app' && Boolean(settings.sheetOffAt)
  const [result, setResult] = useState(null) // { problems, error } after Copy
  const [showing, setShowing] = useState(false) // "What's in the app"
  const source = settings.moneySource
  const summary = copySummary(budget, paychecks)
  const canApp = canKeepInApp(budget)

  const copy = async () => {
    setCopying(true)
    const r = await sheets.copyAll()
    setCopying(false)
    if (r) setResult(r)
  }

  const summaryText = summary.length ? summary.slice(0, 3).map((r) => `${r.value} ${r.label.toLowerCase()}`).join(' · ') : 'Nothing yet'

  return (
    <SettingsGroup title="Money">
      {off ? (
        <SettingsRow
          title="Money comes from"
          testId="money-source"
          note={`The app only. Your spreadsheet was switched off on ${day(settings.sheetOffAt)} and isn’t read any more; it hasn’t been changed. Link again to go back to reading it.`}
          control={
            <span className="money-off-control">
              <span className="money-only-pill">App only</span>
              <button type="button" className="button button-ghost button-small" onClick={() => onUpdateSettings({ moneySource: 'sheet', sheetOffAt: null })}>
                Link again
              </button>
            </span>
          }
        />
      ) : (
      <SettingsRow
        title="Money comes from"
        testId="money-source"
        note={
          source === 'app'
            ? 'Kept in the app: money pages use what you enter here. You can switch back any time.'
            : canApp
              ? 'Money pages read your spreadsheet. App uses the copy kept here; the spreadsheet is never changed.'
              : 'Money pages read your spreadsheet. Copy it into the app first to choose App.'
        }
        control={
          <div className="look-pills" role="radiogroup" aria-label="Money comes from">
            {[
              ['sheet', 'Spreadsheet'],
              ['app', 'App'],
            ].map(([id, label]) => (
              <label key={id} className={`look-pill ${source === id ? 'is-selected' : ''} ${id === 'app' && !canApp ? 'is-disabled' : ''}`}>
                <input
                  type="radio"
                  name="money-source"
                  value={id}
                  checked={source === id}
                  disabled={id === 'app' && !canApp && source !== 'app'}
                  onChange={() => onUpdateSettings({ moneySource: id })}
                />
                {label}
              </label>
            ))}
          </div>
        }
      />
      )}
      {source === 'app' && !off && (
        <SettingsRow
          title="Switch off spreadsheet"
          testId="money-off"
          note="Makes the app your only money source. A backup goes to your Drive first; your spreadsheet isn’t changed."
          control={
            <button type="button" className="button button-primary button-small" onClick={() => setSwitching(true)}>
              Switch off spreadsheet
            </button>
          }
        />
      )}
      {!off && (
      <SettingsRow
        title="Copy from spreadsheet"
        testId="money-copy"
        note={sheets.linked ? <span className="setting-when">{copiedText(budget.copiedAt)}</span> : 'A one-time copy of transactions, accounts, goals and reports. Link the spreadsheet on Budget first.'}
        control={
          <button type="button" className="button button-ghost button-small" onClick={() => (source === 'app' && budget.copiedAt ? setAgain(true) : copy())} disabled={!sheets.linked || copying}>
            {copying ? 'Copying…' : budget.copiedAt ? 'Copy again' : 'Copy'}
          </button>
        }
      />
      )}
      {off && hasSheetCopies(budget) && (
        <SettingsRow
          title="Old spreadsheet numbers"
          testId="money-old"
          note={`Kept from your last copy for months before you switched off: the paler months in the Year view${budget.report?.month ? ` and the ${budget.report.month} report` : ''}.`}
          control={
            <button type="button" className="button button-ghost button-small money-remove" onClick={() => setClearing(true)}>
              Remove…
            </button>
          }
        />
      )}
      <SettingsRow
        title="What's in the app"
        testId="money-held"
        note={summaryText}
        control={
          summary.length > 0 && (
            <button type="button" className="button button-ghost button-small" onClick={() => setShowing(true)}>
              Show
            </button>
          )
        }
      />

      {switching && (
        <Modal title="Switch off the spreadsheet?" onClose={() => !backup.busy && setSwitching(false)} labelledBy="money-off-title">
          <div data-testid="money-off-panel">
            <ul className="money-off-list">
              <li>The app stops reading your spreadsheet. It isn’t changed or deleted.</li>
              <li>Refresh buttons and the App vs spreadsheet card go away.</li>
              <li>All your money stays in the app and keeps syncing.</li>
              <li>A backup file is saved to your Google Drive first.</li>
            </ul>
            {backup.error && (
              <p className="notice tone-danger" role="alert">
                {backup.error} Nothing was switched off.
              </p>
            )}
            <div className="modal-actions money-off-actions">
              <button
                type="button"
                className="button button-primary"
                disabled={backup.busy}
                onClick={async () => {
                  if (await backup.backupNow()) {
                    onUpdateSettings({ sheetOffAt: new Date().toISOString() })
                    setSwitching(false)
                  }
                }}
              >
                {backup.busy ? 'Saving a backup…' : 'Switch off'}
              </button>
              <button type="button" className="button button-ghost" disabled={backup.busy} onClick={() => setSwitching(false)}>
                Not yet
              </button>
            </div>
            <p className="setting-note money-off-later">You can link it again later in Settings.</p>
          </div>
        </Modal>
      )}
      {again && (
        <ConfirmDialog
          title="Copy from your spreadsheet again?"
          message="Your spreadsheet's numbers replace the ones in the app: account balances, debts, savings, goals and reports. Accounts and transactions you added in the app stay, and so do your check-ins. You can undo this in Backups."
          confirmLabel="Copy again"
          danger={false}
          onCancel={() => setAgain(false)}
          onConfirm={() => {
            setAgain(false)
            onBeforeCopy?.()
            copy()
          }}
        />
      )}
      {clearing && (
        <ConfirmDialog
          title="Remove old spreadsheet numbers?"
          message="The copied monthly report and year summary are removed. Months before you switched off are then worked out only from the transactions in the app. Your spreadsheet isn’t changed."
          confirmLabel="Remove them"
          onCancel={() => setClearing(false)}
          onConfirm={() => {
            onClearOld()
            setClearing(false)
          }}
        />
      )}
      {result && (
        <Modal title={result.error ? 'Couldn’t copy' : `Copied from ${budget.sheet?.title || 'your spreadsheet'}`} onClose={() => setResult(null)} labelledBy="money-copy-title">
          <div data-testid="money-copy-result">
            {result.error ? (
              <p className="notice tone-danger">{result.error}</p>
            ) : (
              <SummaryList rows={summary} problems={result.problems} />
            )}
            <div className="modal-actions">
              <button type="button" className="button button-primary" onClick={() => setResult(null)}>
                Done
              </button>
            </div>
          </div>
        </Modal>
      )}
      {showing && (
        <Modal title="What's in the app" onClose={() => setShowing(false)} labelledBy="money-held-title">
          <div data-testid="money-held-list">
            <p className="setting-note">{copiedText(budget.copiedAt)}</p>
            <SummaryList rows={summary} problems={[]} />
            <div className="modal-actions">
              <button type="button" className="button button-primary" onClick={() => setShowing(false)}>
                Done
              </button>
            </div>
          </div>
        </Modal>
      )}
    </SettingsGroup>
  )
}

function SummaryList({ rows, problems }) {
  return (
    <ul className="money-copy-list">
      {rows.map((r) => (
        <li key={r.label}>
          <span>
            <span className="money-ok" aria-hidden="true">
              ✓
            </span>{' '}
            {r.label}
          </span>
          <b>{r.value}</b>
        </li>
      ))}
      {problems?.map((p) => (
        <li key={p} className="money-problem">
          <span>⚠ {p}</span>
          <span className="money-problem-note">last copy kept</span>
        </li>
      ))}
    </ul>
  )
}

/**
 * Step 106 (design BK1): Settings → Your data rows for backup files in Google Drive: weekly by
 * itself (while money is kept in the app), Back up now, and Restore from one of them.
 */
export function DriveBackupRows({ settings, backup, onUpdateSettings, onRestore }) {
  const [picking, setPicking] = useState(null) // null, or { loading, files, error }
  const ago = settings.driveBackupAt ? daysBetween(todayKey(new Date(settings.driveBackupAt)), todayKey()) : 0
  const last = settings.driveBackupAt ? `Last: ${day(settings.driveBackupAt)}${ago > 0 ? ` (${ago} ${ago === 1 ? 'day' : 'days'} ago)` : ''}${settings.driveBackupSize != null ? ` · ${sizeText(settings.driveBackupSize)}` : ''}` : 'No backup in Drive yet'
  const open = async () => {
    setPicking({ loading: true, files: [], error: '' })
    try {
      setPicking({ loading: false, files: await backup.list(), error: '' })
    } catch (e) {
      setPicking({ loading: false, files: [], error: backup.friendly(e) })
    }
  }
  const restore = async (id) => {
    try {
      const parsed = await backup.read(id)
      setPicking(null)
      onRestore(parsed)
    } catch (e) {
      setPicking((p) => ({ ...p, error: backup.friendly(e) }))
    }
  }
  return (
    <>
      <SettingsRow
        title="Back up to Google Drive"
        testId="drive-backup"
        note={
          <>
            Weekly into “Premium Planner Backups” in your Drive when you open the app. The last 12 are kept, and one a month for a year before that.{' '}
            <span className="setting-when" data-testid="drive-backup-last">
              {last}
            </span>
            {backup.error && !backup.busy && <span className="money-backup-error"> {backup.error}</span>}
          </>
        }
        control={
          <span className="money-off-control">
            <label className="money-auto">
              <input type="checkbox" checked={settings.backupAuto} onChange={(e) => onUpdateSettings({ backupAuto: e.target.checked })} /> Weekly
            </label>
            <button type="button" className="button button-primary button-small" onClick={backup.backupNow} disabled={backup.busy}>
              {backup.busy ? 'Backing up…' : 'Back up now'}
            </button>
          </span>
        }
      />
      <SettingsRow
        title="Restore from Google Drive"
        note="Replaces everything in the app. You're asked first."
        control={
          <button type="button" className="button button-ghost button-small" onClick={open} disabled={!settings.driveBackupFolder}>
            Restore from Drive…
          </button>
        }
      />
      {picking && (
        <Modal title="Your backups in Drive" onClose={() => setPicking(null)} labelledBy="drive-backups-title">
          <div data-testid="drive-backup-list">
            {picking.error && <p className="notice tone-danger">{picking.error}</p>}
            {picking.loading ? (
              <p className="setting-note">Looking in your Drive…</p>
            ) : picking.files.length ? (
              <ul className="money-copy-list">
                {picking.files.map((f) => (
                  <li key={f.id}>
                    <span>
                      {day(f.createdTime)}
                      <span className="money-problem-note"> · {sizeText(f.size)}</span>
                    </span>
                    <button type="button" className="button button-ghost button-small" onClick={() => restore(f.id)}>
                      Restore
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              !picking.error && <p className="setting-note">No backups found in the “Premium Planner Backups” folder.</p>
            )}
          </div>
        </Modal>
      )}
    </>
  )
}
