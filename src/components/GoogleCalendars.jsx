// The Calendar's events panel (Step 54; Step 232 for your own events): your categories, adding an event, and
// your Google calendars, which can be read live or copied into the planner once.

import { useState } from 'react'
import { emptyCalendar } from '../lib/calendarEvents'
import { CopyFromGoogle, OwnCategories } from './CalendarEvents'
import { Modal } from './Modal'

const BUTTON = { loading: 'Reading Google…', ready: 'Google calendars', 'api-off': 'Google Calendar problem', error: 'Google Calendar problem' }

export function GoogleCalendars({ cal, hidden, onToggle, google, calendar, actions, have, today, onAdd }) {
  const [open, setOpen] = useState(false)
  const [copying, setCopying] = useState(false)
  const off = calendar?.googleOff === true
  const own = Boolean(calendar && (calendar.events.length || calendar.categories.length))
  const problem = !off && (cal.status === 'api-off' || cal.status === 'error')
  const ready = !off && cal.calendars
  return (
    <>
      <button type="button" className={`text-button gcal-button ${problem ? 'tone-danger' : ''}`} onClick={() => setOpen(true)} data-testid="gcal-button">
        {off || (own && !problem) ? 'Events & categories' : (BUTTON[cal.status] ?? (cal.hasScope ? 'Sign in to Google Calendar' : 'Connect Google Calendar'))}
      </button>
      {open && (
        <Modal title={own || off ? 'Events and categories' : 'Google calendars'} onClose={() => setOpen(false)} width={440}>
          <div className="gcal-panel" data-testid="gcal-panel">
            {(own || off) && (
              <OwnCategories
                calendar={calendar ?? emptyCalendar()}
                hidden={hidden}
                onToggle={onToggle}
                actions={actions}
                onAdd={() => {
                  setOpen(false)
                  onAdd()
                }}
              />
            )}
            {off ? (
              <div className="ce-google" data-testid="gcal-off">
                <p className="fc-fine">Google Calendar isn’t being read. Your events are kept here, in your backups and on your other devices.</p>
                <button type="button" className="text-button" onClick={() => actions.change((c) => ({ ...c, googleOff: false }))}>
                  Read Google Calendar again
                </button>
              </div>
            ) : (
              <div className={own ? 'ce-google' : ''}>
                {own && <h3 className="ce-title">Google calendars</h3>}
                <Panel cal={cal} hidden={hidden} onToggle={onToggle} />
                {(ready || own) && (
                  <div className="ce-copy-offer">
                    {ready && (
                      <>
                        <p className="fc-fine">Keep these events in the planner instead, so Google doesn’t need to stay connected.</p>
                        <button
                          type="button"
                          className="button button-primary button-small"
                          onClick={() => {
                            setOpen(false)
                            setCopying(true)
                          }}
                        >
                          Copy into the planner
                        </button>
                      </>
                    )}
                    {own && (
                      <button type="button" className="text-button" onClick={() => actions.change((c) => ({ ...c, googleOff: true }))}>
                        Stop reading Google Calendar
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </Modal>
      )}
      {copying && <CopyFromGoogle google={google} calendar={calendar} have={have} today={today} actions={actions} onClose={() => setCopying(false)} />}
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
