// A trip's itinerary (Step 86, design IT4 "side by side"): fields on the left, and on the right a
// live page laid out like the Google Docs itineraries (same sections, same order). Booked prices,
// activities and schedule items show in bold. "Save as PDF" prints just the page; in the print
// window, choose "Save as PDF" as the destination. "Save to Drive" (Step 87, design DS1) saves it
// as a Google Doc in a "Premium Planner Itineraries" folder; saving again updates the same doc.

import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { formatMoney, parseAmount } from '../lib/money'
import { makeId } from '../lib/tasks'
import { changedSinceDrive, filledSections, itineraryTitle, linesOf, longDay, newItinerary, priceTotal, scheduleDays, travelDates } from '../lib/itinerary'
import { useNarrowScreen } from '../hooks/useNarrowScreen'
import { FILE_SCOPE, SignInNeeded } from '../lib/googleApi'
import { FOLDER_NAME, saveItineraryDoc } from '../lib/itineraryDrive'
import { CloseIcon, PlusIcon } from './Icons'

const money = (n) => formatMoney(n)

export function ItineraryView({ trip, actions, onBack, google, now = new Date() }) {
  const narrow = useNarrowScreen()
  const it = trip.itinerary ?? newItinerary(trip, now)
  const latest = useRef(it)
  latest.current = it
  const [driveState, setDriveState] = useState({ busy: false, error: '' })
  const save = (changes) => actions.editTrip(trip.id, { itinerary: { ...it, ...changes, updatedAt: new Date().toISOString() } })
  const setRow = (field, rowId, changes) => save({ [field]: it[field].map((r) => (r.id === rowId ? { ...r, ...changes } : r)) })
  const addRow = (field, row) => save({ [field]: [...it[field], { id: makeId(), ...row }] })
  const dropRow = (field, rowId) => save({ [field]: it[field].filter((r) => r.id !== rowId) })
  const days = scheduleDays(it, trip)
  const setDay = (key, items) => save({ days: { ...it.days, [key]: items } })

  // Save the first version so the trip shows "Itinerary started" even before you type.
  useEffect(() => {
    if (!trip.itinerary) actions.editTrip(trip.id, { itinerary: it })
    window.scrollTo?.(0, 0)
    document.querySelector('.main')?.scrollTo?.(0, 0) // the page scrolls inside .main
  }, [trip.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const printPdf = () => {
    const title = document.title
    document.title = itineraryTitle(trip)
    document.body.classList.add('print-itinerary')
    const done = () => {
      document.title = title
      document.body.classList.remove('print-itinerary')
      window.removeEventListener('afterprint', done)
    }
    window.addEventListener('afterprint', done)
    window.print()
  }

  // Save to Drive: needs the "files this app creates" permission, asked for the first time only.
  const saveToDrive = async () => {
    if (!google || driveState.busy) return
    setDriveState({ busy: true, error: '' })
    try {
      let token = google.getToken(FILE_SCOPE)
      if (!token) {
        const next = await google.signIn([FILE_SCOPE])
        if (!next.scopes.includes(FILE_SCOPE)) throw new Error('Google didn\u2019t give permission to save files. Try again and tick the Drive box.')
        token = next.token
      }
      const drive = await saveItineraryDoc(token, trip, latest.current)
      actions.editTrip(trip.id, { itinerary: { ...latest.current, drive, updatedAt: drive.savedAt } })
      setDriveState({ busy: false, error: '' })
    } catch (e) {
      if (e instanceof SignInNeeded) google.expire()
      setDriveState({ busy: false, error: e instanceof SignInNeeded ? 'Google needs you to sign in again. Press Save to Drive to try again.' : e.message || 'Could not save to Drive.' })
    }
  }

  return (
    <div className={`view itinerary-view ${narrow ? '' : 'is-wide'}`}>
      <header className="view-header">
        <div>
          <button type="button" className="text-button itin-back" onClick={onBack}>
            ‹ Back to Travel
          </button>
          <h1>Itinerary</h1>
          <p className="subtitle">
            {trip.name}
            {trip.startDate ? ` · ${travelDates(trip)}` : ''}
          </p>
        </div>
        <div className="itin-actions">
          <button type="button" className="button" onClick={saveToDrive} disabled={driveState.busy} data-testid="itin-drive">
            {driveState.busy ? 'Saving…' : 'Save to Drive'}
          </button>
          <button type="button" className="button button-primary" onClick={printPdf} data-testid="itin-pdf">
            Save as PDF
          </button>
        </div>
      </header>
      <DriveStatus it={it} error={driveState.error} now={now} />

      <div className="itin-layout">
        <div className="itin-fields">
          <section className="dash-card itin-card" aria-labelledby="itin-general">
            <h2 id="itin-general" className="card-title">General information</h2>
            <div className="field-row">
              <Text label="Location" value={it.location} onChange={(v) => save({ location: v })} />
              <div className="field">
                <span className="field-label">Travel dates</span>
                <p className="itin-fixed">{trip.startDate ? travelDates(trip) : 'Add dates on the trip'}</p>
              </div>
              <Text label="Flight airline" value={it.airline} onChange={(v) => save({ airline: v })} />
              <Text label="Hotel" value={it.hotel} onChange={(v) => save({ hotel: v })} />
            </div>
            <Text label="Mode of transportation" value={it.modes} onChange={(v) => save({ modes: v })} placeholder="Plane, train, Uber…" />
            <p className="field-hint itin-hint">Activities come from the Activities section below.</p>
          </section>

          <section className="dash-card itin-card" aria-labelledby="itin-transport">
            <h2 id="itin-transport" className="card-title">Transportation</h2>
            {it.transport.map((g) => (
              <div key={g.id} className="itin-group" data-testid="itin-transport-group">
                <div className="itin-group-top">
                  <input type="text" aria-label="Heading" value={g.heading} placeholder="Heading, e.g. In the city" onChange={(e) => setRow('transport', g.id, { heading: e.target.value })} />
                  <Remove label={`Remove ${g.heading || 'group'}`} onClick={() => dropRow('transport', g.id)} />
                </div>
                <textarea aria-label={`${g.heading || 'Group'} details, one per line`} rows={3} value={g.lines} placeholder="One per line, e.g. Uber to airport – 30 minute drive" onChange={(e) => setRow('transport', g.id, { lines: e.target.value })} />
              </div>
            ))}
            <Add onClick={() => addRow('transport', { heading: '', lines: '' })}>Add a group</Add>
          </section>

          <section className="dash-card itin-card" aria-labelledby="itin-flights">
            <h2 id="itin-flights" className="card-title">Flight information</h2>
            {it.flights.map((f, i) => (
              <div key={f.id} className="itin-flight" data-testid="itin-flight">
                <Text label="Date" type="date" value={f.date ?? ''} onChange={(v) => setRow('flights', f.id, { date: v || null })} />
                <Text label="Route & flight" value={f.route} onChange={(v) => setRow('flights', f.id, { route: v })} placeholder="AAA to BBB – Flight 100" />
                <Text label="Depart" value={f.depart} onChange={(v) => setRow('flights', f.id, { depart: v })} placeholder="9:00 AM" />
                <Text label="Arrive" value={f.arrive} onChange={(v) => setRow('flights', f.id, { arrive: v })} placeholder="11:30 AM" />
                <Text label="Seat" value={f.seat} onChange={(v) => setRow('flights', f.id, { seat: v })} />
                <Text label="Reservation" value={f.reservation} onChange={(v) => setRow('flights', f.id, { reservation: v })} />
                <Remove label={`Remove flight ${i + 1}`} onClick={() => dropRow('flights', f.id)} />
              </div>
            ))}
            <Add onClick={() => addRow('flights', { date: null, route: '', depart: '', arrive: '', seat: '', reservation: '' })}>Add a flight</Add>
          </section>

          <section className="dash-card itin-card" aria-labelledby="itin-hotel">
            <h2 id="itin-hotel" className="card-title">Hotel information</h2>
            <div className="field-row">
              <Text label="Check in time" value={it.checkIn} onChange={(v) => save({ checkIn: v })} placeholder="3:00 PM" />
              <Text label="Check out time" value={it.checkOut} onChange={(v) => save({ checkOut: v })} placeholder="11:00 AM" />
            </div>
            <label className="field">
              <span className="field-label">Amenities (one per line)</span>
              <textarea rows={3} value={it.amenities} onChange={(e) => save({ amenities: e.target.value })} />
            </label>
            <p className="field-hint itin-hint">The hotel name and dates come from General information and the trip.</p>
          </section>

          <section className="dash-card itin-card" aria-labelledby="itin-prices">
            <h2 id="itin-prices" className="card-title">Prices</h2>
            {it.prices.map((p) => (
              <div key={p.id} className="itin-line" data-testid="itin-price">
                <input type="text" aria-label="What" value={p.name} placeholder="Flights" onChange={(e) => setRow('prices', p.id, { name: e.target.value })} />
                <Amount value={p.amount} onChange={(amount) => setRow('prices', p.id, { amount })} />
                <Booked on={p.booked} onChange={(booked) => setRow('prices', p.id, { booked })} />
                <Remove label={`Remove ${p.name || 'price'}`} onClick={() => dropRow('prices', p.id)} />
              </div>
            ))}
            <div className="itin-foot">
              <Add onClick={() => addRow('prices', { name: '', amount: null, booked: false })}>Add a price</Add>
              <span data-testid="itin-total">Total {money(priceTotal(it))}</span>
            </div>
          </section>

          <section className="dash-card itin-card" aria-labelledby="itin-acts">
            <h2 id="itin-acts" className="card-title">Activities</h2>
            {it.activities.map((a) => (
              <div key={a.id} className="itin-line is-act" data-testid="itin-activity">
                <input type="text" aria-label="Activity" value={a.text} placeholder="Museum visit" onChange={(e) => setRow('activities', a.id, { text: e.target.value })} />
                <Booked on={a.booked} onChange={(booked) => setRow('activities', a.id, { booked })} />
                <Remove label={`Remove ${a.text || 'activity'}`} onClick={() => dropRow('activities', a.id)} />
              </div>
            ))}
            <Add onClick={() => addRow('activities', { time: '', text: '', booked: false })}>Add an activity</Add>
          </section>

          <section className="dash-card itin-card" aria-labelledby="itin-days">
            <h2 id="itin-days" className="card-title">Daily schedule</h2>
            {!days.length && <p className="field-hint itin-hint">Add dates to the trip to plan each day.</p>}
            {days.map((d) => (
              <div key={d.key} className="itin-day" data-testid="itin-day">
                <h3>{longDay(d.key)}</h3>
                {d.items.map((x) => (
                  <div key={x.id} className="itin-line is-time" data-testid="itin-item">
                    <input type="text" aria-label="Time" value={x.time} placeholder="9:00 AM" onChange={(e) => setDay(d.key, d.items.map((y) => (y.id === x.id ? { ...y, time: e.target.value } : y)))} />
                    <input type="text" aria-label="What" value={x.text} placeholder="What's happening" onChange={(e) => setDay(d.key, d.items.map((y) => (y.id === x.id ? { ...y, text: e.target.value } : y)))} />
                    <Booked on={x.booked} onChange={(booked) => setDay(d.key, d.items.map((y) => (y.id === x.id ? { ...y, booked } : y)))} />
                    <Remove label={`Remove ${x.text || 'item'}`} onClick={() => setDay(d.key, d.items.filter((y) => y.id !== x.id))} />
                  </div>
                ))}
                <Add onClick={() => setDay(d.key, [...d.items, { id: makeId(), time: '', text: '', booked: false }])}>Add a time</Add>
              </div>
            ))}
          </section>
        </div>

        <div className="itin-preview">
          <p className="itin-preview-label">{narrow ? 'The page' : 'Live page · updates as you type'}</p>
          <ItineraryPage trip={trip} it={it} />
        </div>
      </div>
      {/* A copy outside the app, which is the only thing printed by "Save as PDF". */}
      {createPortal(
        <div className="itin-print" aria-hidden="true">
          <ItineraryPage trip={trip} it={it} print />
        </div>,
        document.body,
      )}
    </div>
  )
}

/** The printed page, laid out like the Google Docs itineraries. Empty sections are left out. */
export function ItineraryPage({ trip, it, print = false }) {
  const shown = new Set(filledSections(it, trip))
  const acts = it.activities.filter((a) => a.text)
  const b = (on) => (on ? 'is-booked' : undefined)
  return (
    <article className="itin-paper" data-testid={print ? undefined : 'itin-page'}>
      <p className="itin-paper-title">{itineraryTitle(trip)}</p>
      <p className="itin-paper-sub">Bold items are booked.</p>
      {!shown.size && <p className="itin-paper-empty">Start filling in the fields and your itinerary appears here.</p>}

      {shown.has('General information') && (
        <section>
          <h2>General information</h2>
          <ul>
            {it.location && <li><b>Location:</b> {it.location}</li>}
            {trip.startDate && <li><b>Travel dates:</b> {travelDates(trip)}</li>}
            {it.airline && <li><b>Flight airline:</b> {it.airline}</li>}
            {it.hotel && <li><b>Hotel:</b> {it.hotel}</li>}
            {acts.length > 0 && <li><b>Activities:</b> {acts.map((a) => a.text).join(', ')}</li>}
            {it.modes && <li><b>Mode of transportation:</b> {it.modes}</li>}
          </ul>
        </section>
      )}

      {shown.has('Transportation') && (
        <section>
          <h2>Transportation</h2>
          <ul>
            {it.transport
              .filter((g) => linesOf(g.lines).length)
              .map((g) => (
                <li key={g.id}>
                  {g.heading && <b>{g.heading}</b>}
                  <ul>
                    {linesOf(g.lines).map((l, i) => (
                      <li key={i}>{l}</li>
                    ))}
                  </ul>
                </li>
              ))}
          </ul>
        </section>
      )}

      {shown.has('Flight information') && (
        <section>
          <h2>Flight information</h2>
          <ul>
            {it.flights
              .filter((f) => f.route || f.depart || f.arrive)
              .map((f) => (
                <li key={f.id}>
                  {f.date && <b>{longDay(f.date)}</b>}
                  <ul>
                    {f.route && <li>{f.route}</li>}
                    {f.depart && <li>Depart: {f.depart}</li>}
                    {f.arrive && <li>Arrive: {f.arrive}</li>}
                    {f.seat && <li>Seat: {f.seat}</li>}
                    {(it.airline || f.reservation) && (
                      <li>
                        {it.airline}
                        {f.reservation ? ` (reservation number: ${f.reservation})` : ''}
                      </li>
                    )}
                  </ul>
                </li>
              ))}
          </ul>
        </section>
      )}

      {shown.has('Hotel information') && (
        <section>
          <h2>Hotel information</h2>
          <ul>
            <li>Hotel name: {it.hotel}</li>
            {trip.startDate && <li>Reservation dates: {travelDates(trip)}</li>}
            {it.checkIn && <li>Check in time: {it.checkIn}</li>}
            {it.checkOut && <li>Check out time: {it.checkOut}</li>}
            {linesOf(it.amenities).length > 0 && (
              <li>
                Amenities
                <ul>
                  {linesOf(it.amenities).map((l, i) => (
                    <li key={i}>{l}</li>
                  ))}
                </ul>
              </li>
            )}
          </ul>
        </section>
      )}

      {shown.has('Prices') && (
        <section>
          <h2>Prices</h2>
          <ul>
            {it.prices
              .filter((p) => p.name)
              .map((p) => (
                <li key={p.id} className={b(p.booked)}>
                  {p.name}
                  {p.amount !== null ? `: ${money(p.amount)}` : ''}
                </li>
              ))}
            <li className="is-booked">Total = {money(priceTotal(it))}</li>
          </ul>
        </section>
      )}

      {shown.has('Activities') && (
        <section>
          <h2>Activities</h2>
          <ul>
            {acts.map((a) => (
              <li key={a.id} className={b(a.booked)}>
                {a.text}
              </li>
            ))}
          </ul>
        </section>
      )}

      {shown.has('Daily schedule') && (
        <section>
          <h2>Daily schedule</h2>
          {scheduleDays(it, trip)
            .filter((d) => d.items.some((x) => x.text))
            .map((d) => (
              <div key={d.key} className="itin-paper-day">
                <h3>{longDay(d.key)}</h3>
                <ul>
                  {d.items
                    .filter((x) => x.text)
                    .map((x) => (
                      <li key={x.id} className={b(x.booked)}>
                        {x.time ? `${x.time} – ` : ''}
                        {x.text}
                      </li>
                    ))}
                </ul>
              </div>
            ))}
        </section>
      )}
    </article>
  )
}

function Text({ label, value, onChange, type = 'text', placeholder }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      <input type={type} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
    </label>
  )
}

/** An amount box that keeps what you type until you leave it. */
function Amount({ value, onChange }) {
  return (
    <input
      type="text"
      inputMode="decimal"
      aria-label="Amount"
      placeholder="$0.00"
      defaultValue={value === null ? '' : String(value)}
      onBlur={(e) => {
        const n = e.target.value.trim() ? parseAmount(e.target.value) : null
        onChange(Number.isFinite(n) ? n : null)
        e.target.value = Number.isFinite(n) ? String(n) : ''
      }}
    />
  )
}

function Booked({ on, onChange }) {
  return (
    <label className={`itin-booked ${on ? 'is-on' : ''}`}>
      <input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} /> Booked
    </label>
  )
}

function Remove({ label, onClick }) {
  return (
    <button type="button" className="icon-button itin-remove" aria-label={label} onClick={onClick}>
      <CloseIcon size={14} />
    </button>
  )
}

function Add({ onClick, children }) {
  return (
    <button type="button" className="text-button itin-add" onClick={onClick}>
      <PlusIcon size={14} /> {children}
    </button>
  )
}

/** The line under the header: when it was last saved to Drive, with a link, or what went wrong. */
function DriveStatus({ it, error, now }) {
  if (error) return <p className="itin-drive-status is-error" role="alert" data-testid="itin-drive-status">{error}</p>
  if (!it.drive?.savedAt) {
    return (
      <p className="itin-drive-status" data-testid="itin-drive-status">
        Save to Drive makes a Google Doc in a “{FOLDER_NAME}” folder in your Drive. Saving again updates the same doc.
      </p>
    )
  }
  return (
    <p className="itin-drive-status is-saved" data-testid="itin-drive-status">
      ✓ Saved to Drive {savedWhen(it.drive.savedAt, now)} ·{' '}
      <a href={it.drive.link} target="_blank" rel="noopener noreferrer">Open in Drive ↗</a>
      {changedSinceDrive(it) && <span className="itin-drive-changed"> · Changed since — save again to update it</span>}
    </p>
  )
}

function savedWhen(iso, now) {
  const d = new Date(iso)
  const mins = Math.round((now.getTime() - d.getTime()) / 60000)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins} min ago`
  const time = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
  if (d.toDateString() === now.toDateString()) return `today at ${time}`
  return `${d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} at ${time}`
}
