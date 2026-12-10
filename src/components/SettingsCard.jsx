// The Settings page as one list (Step 79): settings are grouped under small gold headings
// (You, Categories, Devices, Health, Your data). Each group is one card of rows: the setting's
// name and a short note on the left, its control (a box, switch or button) on the right.
// On a phone a group's heading is a button that folds the group down to one line.
import { useContext } from 'react'
import { ChevronIcon } from './Icons'
import { SettingsFoldContext } from '../hooks/settingsFolds'

export function SettingsGroup({ title, testId, children }) {
  const folds = useContext(SettingsFoldContext)
  const canFold = Boolean(folds?.narrow)
  const folded = canFold && folds.isFolded(title)
  return (
    <section className={`settings-group ${folded ? 'is-folded' : ''}`} aria-label={title} data-testid={testId}>
      <h2 className="settings-group-title">
        {canFold ? (
          <button type="button" className="dash-fold" aria-expanded={!folded} onClick={() => folds.toggle(title)}>
            {title}
            <ChevronIcon size={16} />
          </button>
        ) : (
          title
        )}
      </h2>
      {!folded && <div className="settings-group-card">{children}</div>}
    </section>
  )
}

/** One setting: `title` and `note` on the left, `control` on the right, `children` underneath. */
export function SettingsRow({ title, note, control, id, testId, children }) {
  return (
    <div className="setting-row" data-testid={testId} aria-labelledby={id || undefined} role="group">
      <div className="setting-line">
        <div className="setting-text">
          <h3 className="setting-title" id={id || undefined}>
            {title}
          </h3>
          {note && <div className="setting-note">{note}</div>}
        </div>
        {control && <div className="setting-control">{control}</div>}
      </div>
      {children && <div className="setting-extra">{children}</div>}
    </div>
  )
}
