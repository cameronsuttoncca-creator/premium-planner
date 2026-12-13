// Settings → Money (Step 101, design MS1 "rows"): where money numbers come from, a one-time
// Copy from spreadsheet, and what the app holds. Your spreadsheet is only ever read, never changed.

import { useState } from 'react'
import { canKeepInApp, copiedText, copySummary } from '../lib/moneySource'
import { Modal } from './Modal'
import { SettingsGroup, SettingsRow } from './SettingsCard'

export function MoneySourceGroup({ budget, paychecks, settings, sheets, onUpdateSettings }) {
  const [copying, setCopying] = useState(false)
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
      <SettingsRow
        title="Money comes from"
        testId="money-source"
        note={
          source === 'app'
            ? 'Kept in the app: your spreadsheet isn’t read any more, and the money pages show the last copy. You can switch back any time.'
            : canApp
              ? 'Budget, Other Financials, reports and Paychecks read your spreadsheet. On App, the app stops reading it and keeps the copy. Your spreadsheet is never changed.'
              : 'Budget, Other Financials, reports and Paychecks read your spreadsheet. Copy it into the app first to be able to choose App.'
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
      <SettingsRow
        title="Copy from spreadsheet"
        testId="money-copy"
        note={sheets.linked ? <span className="setting-when">{copiedText(budget.copiedAt)}</span> : 'Link your spreadsheet on the Budget page to copy from it.'}
        control={
          <button type="button" className="button button-ghost button-small" onClick={copy} disabled={!sheets.linked || copying}>
            {copying ? 'Copying…' : budget.copiedAt ? 'Copy again' : 'Copy'}
          </button>
        }
      />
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
