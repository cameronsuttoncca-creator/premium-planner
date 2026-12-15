// Settings rows (Step 79, reshaped in Step 120): each section is one card of rows — the setting's name and
// a one-line note on the left, its control (a box, switch or button) on the right.

export function SettingsGroup({ title, testId, children }) {
  // Step 120: each Settings section is one card of rows; the section's name is shown above it by the console.
  return (
    <section className="settings-group" aria-label={title} data-testid={testId}>
      <div className="settings-group-card">{children}</div>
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
