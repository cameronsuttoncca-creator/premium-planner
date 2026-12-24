// Your Google calendars on the Calendar (Step 54; on its Everything side since Step 219): a button that
// says how the connection is, and a panel to connect, choose which calendars show, and refresh.

import { useState } from 'react'
import { Modal } from './Modal'

const BUTTON = { loading: 'Reading Google…', ready: 'Google calendars', 'api-off': 'Google Calendar problem', error: 'Google Calendar problem' }

export function GoogleCalendars({ cal, hidden, onToggle }) {
  const [open, setOpen] = useState(false)
  const problem = cal.status === 'api-off' || cal.status === 'error'
  return (
    <>
      <button type="button" className={`text-button gcal-button ${problem ? 'tone-danger' : ''}`} onClick={() => setOpen(true)} data-testid="gcal-button">
        {BUTTON[cal.status] ?? (cal.hasScope ? 'Sign in to Google Calendar' : 'Connect Google Calendar')}
      </button>
      {open && (
        <Modal title="Google calendars" onClose={() => setOpen(false)} width={440}>
          <div className="gcal-panel" data-testid="gcal-panel">
            <Panel cal={cal} hidden={hidden} onToggle={onToggle} />
          </div>
        </Modal>
      )}
    </>
  )
}

function Panel({ cal, hidden, onToggle }) {
  if (cal.status === 'sign-in')
    return (
      <div className="fc-connect" data-testid="gcal-connect">
        <p>{cal.hasScope ? 'Your Google sign-in has run out.' : 'Show your Google Calendar events here too.'}</p>
        <button type="button" className="button button-primary button-small" onClick={cal.connect}>
          {cal.hasScope ? 'Sign in with Google' : 'Connect Google Calendar'}
        </button>
        {cal.error && (
          <p className="field-error" role="alert">
            {cal.error}
          </p>
        )}
        <p className="fc-fine">Read-only: the app can see your events but can&apos;t add, change or delete anything.</p>
      </div>
    )
  if (cal.status === 'api-off')
    return (
      <div className="fc-connect is-warn" role="alert" data-testid="gcal-api-off">
        <p>
          <strong>The Google Calendar API is switched off</strong> in your Google Cloud project.
        </p>
        <p className="fc-fine">In Google Cloud Console: APIs &amp; Services → Library → Google Calendar API → Enable. Then press Refresh.</p>
        <button type="button" className="button button-ghost button-small" onClick={cal.refresh}>
          Refresh
        </button>
      </div>
    )
  if (cal.status === 'error')
    return (
      <div className="fc-connect is-warn" role="alert" data-testid="gcal-error">
        <p>{cal.error}</p>
        <button type="button" className="button button-ghost button-small" onClick={cal.refresh}>
          Try again
        </button>
      </div>
    )
  if (!cal.calendars) return <p className="fc-fine">Reading your Google Calendar…</p>
  return (
    <>
      <p className="fc-fine">Tick the calendars to show. Read-only: the app can&apos;t change your events.</p>
      {cal.calendars.map((c) => (
        <label key={c.id} className="fc-check" title={c.name}>
          <input type="checkbox" checked={!hidden.has(c.id)} onChange={() => onToggle(c.id)} />
          <i className="fc-dot" style={{ background: c.color }} aria-hidden="true" />
          <span className="fc-check-name">{c.name}</span>
        </label>
      ))}
      <div className="modal-actions">
        <button type="button" className="button button-ghost" onClick={cal.refresh} disabled={cal.status === 'loading'}>
          {cal.status === 'loading' ? 'Reading…' : 'Refresh'}
        </button>
      </div>
    </>
  )
}
