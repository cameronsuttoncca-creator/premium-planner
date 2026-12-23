// A trip's itinerary (Step 86, design IT4 "side by side"): fields on the left, and on the right a
// live page laid out like the Google Docs itineraries (same sections, same order). Booked prices,
// activities and schedule items show in bold. "Save as PDF" prints just the page; in the print
// window, choose "Save as PDF" as the destination. Step 88: this is now the "trip plan", the
// one place a trip's details are typed in; the trip card on Travel shows what's here. "Save to Drive" (Step 87, design DS1) saves it
// as a Google Doc in a "Premium Planner Itineraries" folder; saving again updates the same doc.

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { formatMoney, parseAmount } from '../lib/money'
import { makeId } from '../lib/tasks'
import { activityCost, activitySlot, activityText, changedSinceDrive, filledSections, generalLines, itineraryTitle, linesOf, longDay, newItinerary, planActivities, priceLines, scheduleDays, travelDates } from '../lib/itinerary'
import { daysBetween, fromDateKey, todayKey } from '../lib/dates'
import { TRIP_STATUSES, tripCostBar, tripCountdown, tripDays, tripMoney } from '../lib/travel'
import { useNarrowScreen } from '../hooks/useNarrowScreen'
import { FILE_SCOPE, SignInNeeded } from '../lib/googleApi'
import { FOLDER_NAME, saveItineraryDoc } from '../lib/itineraryDrive'
import { CloseIcon, PlusIcon } from './Icons'
import { Modal } from './Modal'

const money = (n) => formatMoney(n)

export function ItineraryView({ trip, actions, onBack, onEditTrip, google, now = new Date(), today = null, spending = null, spendingNote = null }) {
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
  // Step 88: trip fields (dates, destination, costs, activities…) are saved on the trip itself,
  // and the itinerary's time is moved on so "Changed since" shows for Drive.
  const saveTrip = (changes) => actions.editTrip(trip.id, { ...changes, itinerary: { ...it, updatedAt: new Date().toISOString() } })
  const setList = (field, rowId, changes) => saveTrip({ [field]: trip[field].map((r) => (r.id === rowId ? { ...r, ...changes } : r)) })
  const addTo = (field, row) => saveTrip({ [field]: [...trip[field], { id: makeId(), ...row }] })
  const dropFrom = (field, rowId) => saveTrip({ [field]: trip[field].filter((r) => r.id !== rowId) })
  const [dateError, setDateError] = useState('')
  const setDate = (field, value) => {
    const next = { startDate: trip.startDate, endDate: trip.endDate, [field]: value || null }
    if (next.startDate && next.endDate && next.endDate < next.startDate) return setDateError('The end date is before the start date.')
    setDateError('')
    saveTrip({ [field]: value || null })
  }
  const m = tripMoney(trip)
  const statusLabel = TRIP_STATUSES.find((x) => x.id === trip.status)?.label ?? ''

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

  // The computer's trip page: which part of the plan is showing, and which Details sections are unfolded.
  const [seg, setSeg] = useState(trip.startDate ? 'days' : 'details')
  const [openSecs, setOpenSecs] = useState(() => new Set(['itin-basics']))
  const [openActs, setOpenActs] = useState(() => new Set()) // the activities whose fields are open
  // One day's times (the same rows on a phone and on the computer). `order` leaves a gap for the activities between them.
  const dayRows = (d) => (
    <>
      {d.items.map((x, i) => (
        <div key={x.id} className="itin-line is-time" data-testid="itin-item" style={narrow ? undefined : { order: 2 * i + 1 }}>
          <input type="text" aria-label="Time" value={x.time} placeholder="9:00 AM" onChange={(e) => setDay(d.key, d.items.map((y) => (y.id === x.id ? { ...y, time: e.target.value } : y)))} />
          <Grow label="What" value={x.text} placeholder="What's happening" onChange={(v) => setDay(d.key, d.items.map((y) => (y.id === x.id ? { ...y, text: v } : y)))} />
          <Booked on={x.booked} onChange={(booked) => setDay(d.key, d.items.map((y) => (y.id === x.id ? { ...y, booked } : y)))} />
          <Remove label={`Remove ${x.text || 'item'}`} onClick={() => setDay(d.key, d.items.filter((y) => y.id !== x.id))} />
        </div>
      ))}
      <Add onClick={() => setDay(d.key, [...d.items, { id: makeId(), time: '', text: '', booked: false }])}>Add a time</Add>
    </>
  )
  const nextStepField = <Text label="Next step" value={trip.nextStep} onChange={(v) => saveTrip({ nextStep: v })} placeholder="e.g. Book the excursions" />
  const notesField = (
    <label className="field">
      <span className="field-label">Notes</span>
      <textarea rows={3} value={trip.notes} maxLength={2000} onChange={(e) => saveTrip({ notes: e.target.value })} />
    </label>
  )

  // Step 99: each section is a card on the computer and a row that opens a bottom panel on a phone.
  const sections = [
    {
      id: 'itin-basics',
      title: 'Trip basics',
      body: (
        <>
          <div className="field-row">
            <Text label="Start date" type="date" value={trip.startDate ?? ''} onChange={(v) => setDate('startDate', v)} />
            <Text label="End date" type="date" value={trip.endDate ?? ''} onChange={(v) => setDate('endDate', v)} />
          </div>
          {dateError && <p className="field-error" role="alert">{dateError}</p>}
          <div className="field-row">
            <Text label="Destination" value={trip.destination} onChange={(v) => saveTrip({ destination: v })} placeholder="City, state or ports" />
            <Text label="Who's going" value={trip.companions} onChange={(v) => saveTrip({ companions: v })} placeholder="e.g. Solo, or names" />
          </div>
        </>
      ),
    },
    {
      id: 'itin-general',
      title: 'General information',
      body: (
        <>
          <div className="field-row">
            <Text label="Flight airline" value={it.airline} onChange={(v) => save({ airline: v })} />
            <Text label="Hotel" value={trip.stay} onChange={(v) => saveTrip({ stay: v })} placeholder="Where you're staying" />
          </div>
          <Text label="Mode of transportation" value={trip.transport} onChange={(v) => saveTrip({ transport: v })} placeholder="Plane, train, Uber…" />
          <p className="field-hint itin-hint">Location, dates and who's going come from Trip basics; activities from Activities &amp; excursions.</p>
        </>
      ),
    },
    {
      id: 'itin-transport',
      title: 'Transportation',
      body: (
        <>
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
        </>
      ),
    },
    {
      id: 'itin-flights',
      title: 'Flight information',
      body: (
        <>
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
        </>
      ),
    },
    {
      id: 'itin-hotel',
      title: 'Hotel information',
      body: (
        <>
          <div className="field-row">
            <Text label="Check in time" value={it.checkIn} onChange={(v) => save({ checkIn: v })} placeholder="3:00 PM" />
            <Text label="Check out time" value={it.checkOut} onChange={(v) => save({ checkOut: v })} placeholder="11:00 AM" />
          </div>
          <label className="field">
            <span className="field-label">Amenities (one per line)</span>
            <textarea rows={3} value={it.amenities} onChange={(e) => save({ amenities: e.target.value })} />
          </label>
          <p className="field-hint itin-hint">The hotel name comes from General information, and the dates from Trip basics.</p>
        </>
      ),
    },
    {
      id: 'itin-prices',
      title: 'Costs & budget',
      body: (
        <>
          <label className="field itin-budget">
            <span className="field-label">Trip budget</span>
            <Amount label="Trip budget" value={trip.budget} onChange={(budget) => saveTrip({ budget })} />
          </label>
          {trip.costs.map((c) => (
            <div key={c.id} className="itin-line is-cost" data-testid="itin-price">
              <Grow label="What" value={c.category} placeholder="Flights" maxLength={200} onChange={(v) => setList('costs', c.id, { category: v })} />
              <Amount value={c.amount || null} onChange={(amount) => setList('costs', c.id, { amount: amount ?? 0 })} />
              <Grow label="Notes" value={c.notes} placeholder="Notes" maxLength={500} onChange={(v) => setList('costs', c.id, { notes: v })} />
              <Booked on={c.booked} onChange={(booked) => setList('costs', c.id, { booked })} />
              <Remove label={`Remove ${c.category.trim() || 'cost'}`} onClick={() => dropFrom('costs', c.id)} />
            </div>
          ))}
          <div className="itin-foot">
            <Add onClick={() => addTo('costs', { category: '', amount: 0, notes: '', booked: false })}>Add a cost</Add>
            <span data-testid="itin-total">
              Planned {money(m.estimated)}
              {m.left !== null && (m.left < 0 ? <b className="tone-danger"> · {money(-m.left)} over</b> : <b className="tone-success"> · {money(m.left)} left</b>)}
            </span>
          </div>
          <p className="field-hint itin-hint">Activities with a price are added in too.</p>
        </>
      ),
    },
    {
      id: 'itin-acts',
      title: 'Activities & excursions',
      body: (
        <>
          {trip.excursions.map((x) =>
            // On the computer an activity is one line until you open it.
            !narrow && !openActs.has(x.id) ? (
              <button key={x.id} type="button" className="la-act-row" data-testid="itin-activity-row" onClick={() => setOpenActs((old) => new Set(old).add(x.id))}>
                <span className="la-day-what">
                  <b>{x.name.trim() || 'Unnamed activity'}</b>
                  <small>{activityFacts(x) || 'No day yet'}</small>
                </span>
                {x.booked && <span className="la-chip is-ok">Booked</span>}
                {activityCost(x) > 0 && <span className="la-num">{money(activityCost(x))}</span>}
                <span className="la-act-edit">Edit</span>
              </button>
            ) : (
            <div key={x.id} className="itin-act" data-testid="itin-activity">
              <div className="itin-act-top">
                <Grow label="Activity" value={x.name} placeholder="Museum visit" maxLength={200} onChange={(v) => setList('excursions', x.id, { name: v })} />
                <Remove label={`Remove ${x.name.trim() || 'activity'}`} onClick={() => dropFrom('excursions', x.id)} />
              </div>
              <Text label="Day" type="date" value={x.day ?? ''} onChange={(v) => setList('excursions', x.id, { day: v || null })} />
              <Text label="Time" value={x.time} onChange={(v) => setList('excursions', x.id, { time: v })} placeholder="10:00 AM" />
              <Text label="Place" value={x.port} onChange={(v) => setList('excursions', x.id, { port: v })} placeholder="Port or area" />
              <Text label="Length" value={x.duration} onChange={(v) => setList('excursions', x.id, { duration: v })} placeholder="3 hours" />
              <label className="field">
                <span className="field-label">Price</span>
                <Amount label="Price" value={x.listPrice || null} onChange={(v) => setList('excursions', x.id, { listPrice: v ?? 0, discount: Math.min(x.discount, v ?? 0) })} />
              </label>
              <label className="field">
                <span className="field-label">Discount</span>
                <Amount label="Discount" value={x.discount || null} onChange={(v) => setList('excursions', x.id, { discount: v ?? 0 })} />
              </label>
              <Booked on={x.booked} onChange={(booked) => setList('excursions', x.id, { booked })} />
              {!narrow && (
                <button
                  type="button"
                  className="la-btn la-act-done"
                  onClick={() =>
                    setOpenActs((old) => {
                      const next = new Set(old)
                      next.delete(x.id)
                      return next
                    })
                  }
                >
                  Done
                </button>
              )}
            </div>
            ),
          )}
          <Add
            onClick={() => {
              const id = makeId()
              setOpenActs((old) => new Set(old).add(id))
              saveTrip({ excursions: [...trip.excursions, { id, name: '', port: '', listPrice: 0, discount: 0, duration: '', day: null, time: '', booked: false }] })
            }}
          >Add an activity</Add>
        </>
      ),
    },
    {
      id: 'itin-days',
      title: 'Daily schedule',
      body: (
        <>
          {!days.length && <p className="field-hint itin-hint">Add dates to the trip to plan each day.</p>}
          {days.map((d) => (
            <div key={d.key} className="itin-day" data-testid="itin-day">
              <h3>{longDay(d.key)}</h3>
              {dayRows(d)}
            </div>
          ))}
        </>
      ),
    },
    {
      id: 'itin-notes',
      title: 'Notes',
      body: (
        <>
          {nextStepField}
          {notesField}
          <p className="field-hint itin-hint">The next step shows on the trip card.</p>
        </>
      ),
    },
  ]

  // Step 99.1: a short header on a phone; the buttons sit under the section rows.
  if (narrow)
    return (
      <div className="view itinerary-view is-phone">
        <header className="view-header itin-phone-head">
          <div>
            <button type="button" className="text-button itin-back" onClick={onBack}>
              ‹ Travel
            </button>
            <p className="eyebrow itin-eyebrow" data-testid="plan-subtitle">
              {['Trip plan', statusLabel].filter(Boolean).join(' · ')}
            </p>
            <h1>{trip.name}</h1>
          </div>
        </header>
        <PhonePlan trip={trip} it={it} days={days} m={m} sections={sections} />
        <button type="button" className="button button-primary phone-wide-button" onClick={printPdf} data-testid="itin-pdf">
          Save as PDF
        </button>
        <button type="button" className="button button-gold phone-wide-button" onClick={saveToDrive} disabled={driveState.busy} data-testid="itin-drive">
          {driveState.busy ? 'Saving…' : 'Save to Drive'}
        </button>
        <p className="itin-phone-links">
          {onEditTrip && (
            <button type="button" className="text-button" onClick={onEditTrip}>
              Edit trip
            </button>
          )}
        </p>
        {(driveState.error || it.drive?.savedAt) && <DriveStatus it={it} error={driveState.error} now={now} />}
        {createPortal(
          <div className="itin-print" aria-hidden="true">
            <ItineraryPage trip={trip} it={it} print />
          </div>,
          document.body,
        )}
      </div>
    )

  // Meridian (P-Travel-B): one trip page. The plan sits in one card with a switch (day by day first), and the
  // countdown, budget and next step sit beside it. Nothing is typed anywhere else.
  const byId = Object.fromEntries(sections.map((sec) => [sec.id, sec]))
  const subs = sectionSummaries(trip, it, days, m)
  const totalDays = tripDays(trip)
  const facts = [
    trip.startDate ? travelDates(trip) : 'No dates yet',
    totalDays > 1 && `${totalDays - 1} ${totalDays === 2 ? 'night' : 'nights'}`,
    trip.destination.trim(),
    trip.companions.trim() && `with ${trip.companions.trim()}`,
    trip.budget !== null && `budget ${money(trip.budget)}`,
  ].filter(Boolean)
  const toggleSec = (id) =>
    setOpenSecs((old) => {
      const next = new Set(old)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  const dayActs = (key) => planActivities(trip).filter((x) => x.day === key)
  return (
    <div className="view itinerary-view is-wide la-page la-trip">
      <header className="la-head">
        <div className="la-head-main">
          <p className="la-crumb">
            <button type="button" onClick={onBack}>
              Travel
            </button>
            <span aria-hidden="true">/</span>
            <button type="button" onClick={onBack} aria-label="Back to trips">
              Trips
            </button>
            <span aria-hidden="true">/</span>
            <span>Trip plan</span>
          </p>
          <div className="la-title-row">
            <h1>{trip.name}</h1>
            {statusLabel && <span className={`la-chip is-${trip.status}`}>{statusLabel}</span>}
          </div>
          <p className="la-head-sub" data-testid="plan-subtitle">
            {facts.join(' · ')}
          </p>
        </div>
        <div className="la-head-actions">
          <details className="la-menu">
            <summary className="la-btn is-quiet">Export</summary>
            <div className="la-menu-panel">
              <button type="button" className="la-btn" onClick={printPdf} data-testid="itin-pdf">
                Save as PDF
              </button>
              <button type="button" className="la-btn" onClick={saveToDrive} disabled={driveState.busy} data-testid="itin-drive">
                {driveState.busy ? 'Saving…' : 'Save to Drive'}
              </button>
              <DriveStatus it={it} error={driveState.error} now={now} />
            </div>
          </details>
          {onEditTrip && (
            <button type="button" className="la-btn" onClick={onEditTrip}>
              Edit trip
            </button>
          )}
        </div>
      </header>

      <div className="la-split">
        <section className="la-card la-plan" aria-label="Plan">
          <header className="la-card-head">
            <h2>Plan</h2>
            <div className="la-seg" role="group" aria-label="Plan sections">
              {PLAN_SEGS.map(([id, label]) => (
                <button key={id} type="button" aria-pressed={seg === id} onClick={() => setSeg(id)}>
                  {label}
                </button>
              ))}
            </div>
          </header>

          {seg === 'days' && (
            <div className="la-days" data-testid="plan-days">
              {!days.length && (
                <p className="la-empty">
                  Add dates to the trip to plan each day.{' '}
                  <button type="button" className="la-link" onClick={() => (setSeg('details'), setOpenSecs((old) => new Set(old).add('itin-basics')))}>
                    Add dates
                  </button>
                </p>
              )}
              {days.map((d) => {
                const date = fromDateKey(d.key)
                return (
                  <div key={d.key} className="la-day itin-day" data-testid="itin-day">
                    <h3 className="la-day-date" aria-label={longDay(d.key)}>
                      <b>{date.getDate()}</b>
                      <span>{date.toLocaleDateString('en-US', { weekday: 'short' })}</span>
                    </h3>
                    <div className="la-day-rows">
                      {dayActs(d.key).map((x) => (
                        <p key={x.id} className="la-day-act" data-testid="day-activity" style={{ order: 2 * activitySlot(d.items, x) }}>
                          <span className="la-day-time">{x.time}</span>
                          <span className="la-day-what">
                            <b>{x.name}</b>
                            {[x.port, x.duration].filter(Boolean).length > 0 && <small>{[x.port, x.duration].filter(Boolean).join(' · ')}</small>}
                          </span>
                          {x.booked && <span className="la-chip is-ok">Booked</span>}
                          {activityCost(x) > 0 && <span className="la-num">{money(activityCost(x))}</span>}
                        </p>
                      ))}
                      {dayRows(d)}
                    </div>
                  </div>
                )
              })}
              <div className="la-acts">
                <h3 className="la-sub-title">
                  Activities &amp; excursions <span>{subs['itin-acts']}</span>
                </h3>
                {byId['itin-acts'].body}
              </div>
            </div>
          )}

          {seg === 'details' && (
            <div className="la-fold-list">
              {DETAIL_SECTIONS.map((id) => {
                const on = openSecs.has(id)
                return (
                  <section key={id} className={`la-fold ${on ? 'is-open' : ''}`} aria-labelledby={id}>
                    <button type="button" className="la-fold-head" aria-expanded={on} onClick={() => toggleSec(id)}>
                      <span id={id} className="la-fold-title">
                        {byId[id].title}
                      </span>
                      <span className="la-fold-sub">{subs[id] || 'Nothing yet'}</span>
                      <span className="la-fold-mark" aria-hidden="true">
                        {on ? '–' : '+'}
                      </span>
                    </button>
                    {on && <div className="la-fold-body">{byId[id].body}</div>}
                  </section>
                )
              })}
            </div>
          )}

          {seg === 'costs' && (
            <div className="la-costs">
              {byId['itin-prices'].body}
              {spending && (
                <div className="la-spending">
                  <h3 className="la-sub-title">From your transactions</h3>
                  {spending}
                </div>
              )}
            </div>
          )}

          {seg === 'notes' && (
            <div className="la-notes">
              {notesField}
              <p className="field-hint itin-hint">Notes print on the trip&rsquo;s page. The next step is on the right, and shows on the trip&rsquo;s card.</p>
            </div>
          )}

          {seg === 'page' && (
            <div className="la-paper">
              <p className="la-paper-note">This is the page that is saved as a PDF or to Drive. It updates as you type.</p>
              <ItineraryPage trip={trip} it={it} />
            </div>
          )}
        </section>

        <aside className="la-side">
          <TripHero trip={trip} today={today ?? todayKey(now)} note={spendingNote} onCosts={() => setSeg('costs')} />
          <section className="la-card la-next">
            <h2>Next step</h2>
            {nextStepField}
            <p className="field-hint itin-hint">The next step shows on the trip&rsquo;s card.</p>
          </section>
        </aside>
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

const PLAN_SEGS = [
  ['days', 'Day by day'],
  ['details', 'Details'],
  ['costs', 'Costs'],
  ['notes', 'Notes'],
  ['page', 'Printed page'],
]
const DETAIL_SECTIONS = ['itin-basics', 'itin-general', 'itin-transport', 'itin-flights', 'itin-hotel']
const HERO_COSTS = 4

/** The dark card beside the plan: how long until the trip, and its money as one bar with the largest costs under it. */
function TripHero({ trip, today, note, onCosts }) {
  const status = tripCountdown(trip, today)
  const until = trip.startDate ? daysBetween(today, trip.startDate) : null
  const counting = status.key === 'soon' || status.key === 'later'
  const bar = tripCostBar(trip)
  const whole = Math.max(bar.budget ?? 0, bar.total) || 1
  const costs = bar.pieces.filter((p) => p.kind !== 'left').sort((a, b) => b.amount - a.amount)
  const rest = costs.slice(HERO_COSTS).reduce((n, p) => n + p.amount, 0)
  const shown = [...costs.slice(0, HERO_COSTS), ...(rest > 0 ? [{ label: `${costs.length - HERO_COSTS} more`, amount: rest }] : [])]
  const over = bar.left !== null && bar.left < 0
  return (
    <section className="la-card la-hero" aria-label="At a glance" data-testid="trip-hero">
      <p className="la-label">{counting ? 'Leaving in' : 'When'}</p>
      <p className="la-hero-when" data-testid="trip-countdown">
        {counting ? (
          <>
            <b>{until}</b>
            <span>
              {until === 1 ? 'day' : 'days'} · {fromDateKey(trip.startDate).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}
            </span>
          </>
        ) : (
          <b className="is-words">{status.label}</b>
        )}
      </p>
      <div className="la-hero-money" data-testid="trip-money">
        {bar.total > 0 || bar.budget !== null ? (
          <>
            <p className="la-hero-line">
              <b>{money(bar.total)}</b>
              <span>{bar.budget !== null ? `planned of ${money(bar.budget)}` : 'planned · no budget set'}</span>
              {bar.left !== null && bar.total > 0 && <em className={over ? 'is-over' : ''}>{over ? `${money(-bar.left)} over` : `${money(bar.left)} left`}</em>}
            </p>
            <div className="la-stack" role="img" aria-label={`${money(bar.total)} of ${bar.budget === null ? 'no budget' : money(bar.budget)}: ${costs.map((p) => `${p.label} ${money(p.amount)}`).join(', ')}`}>
              {shown.map((p, i) => (
                <i key={`${p.label}-${i}`} className={`is-s${i}`} style={{ width: `${(p.amount / whole) * 100}%` }} />
              ))}
            </div>
            {shown.length > 0 && (
              <ul className="la-hero-costs" data-testid="cost-small">
                {shown.map((p, i) => (
                  <li key={`${p.label}-${i}`}>
                    <i className={`is-s${i}`} aria-hidden="true" />
                    <span>{p.label}</span>
                    <b>{money(p.amount)}</b>
                  </li>
                ))}
              </ul>
            )}
          </>
        ) : (
          <p className="la-hero-line">
            <span>No budget or costs yet.</span>
          </p>
        )}
        <button type="button" className="la-hero-link" onClick={onCosts}>
          {note ? `${note} · see costs` : 'See costs'}
        </button>
      </div>
    </section>
  )
}

/** The printed page, laid out like the Google Docs itineraries. Empty sections are left out. */
export function ItineraryPage({ trip, it, print = false }) {
  const shown = new Set(filledSections(it, trip))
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
            {generalLines(it, trip).map(([k, v]) => (
              <li key={k}>
                <b>{k}:</b> {v}
              </li>
            ))}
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
            <li>Hotel name: {trip.stay.trim()}</li>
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
            {priceLines(trip).map((p) => (
              <li key={p.key} className={b(p.booked)}>
                {p.text}
              </li>
            ))}
          </ul>
        </section>
      )}

      {shown.has('Activities') && (
        <section>
          <h2>Activities</h2>
          <ul>
            {planActivities(trip).map((x) => (
              <li key={x.id} className={b(x.booked)}>
                {activityText(x)}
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

      {shown.has('Notes') && (
        <section>
          <h2>Notes</h2>
          <ul>
            {linesOf(trip.notes).map((l, i) => (
              <li key={i}>{l}</li>
            ))}
          </ul>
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

/** A one-line text box that wraps and grows so long text is always shown in full (Step 88.1). */
function Grow({ label, value, onChange, placeholder, maxLength }) {
  const ref = useRef(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return undefined
    const fit = () => {
      el.style.height = 'auto'
      el.style.height = `${el.scrollHeight + 2}px`
    }
    fit()
    const watch = typeof ResizeObserver === 'function' ? new ResizeObserver(fit) : null
    watch?.observe(el)
    return () => watch?.disconnect()
  }, [value])
  return (
    <textarea
      ref={ref}
      rows={1}
      className="itin-grow"
      aria-label={label}
      value={value}
      placeholder={placeholder}
      maxLength={maxLength}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.preventDefault()
      }}
      onChange={(e) => onChange(e.target.value.replace(/[\r\n]+/g, ' '))}
    />
  )
}

/** An amount box that keeps what you type until you leave it. */
function Amount({ value, onChange, label = 'Amount' }) {
  return (
    <input
      type="text"
      inputMode="decimal"
      aria-label={label}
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

/** "Thu, Dec 31 · 10:00 AM · Hocking Hills · 3 hours" under an activity's name. */
const activityFacts = (x) =>
  [x.day && fromDateKey(x.day).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }), x.time, x.port, x.duration].filter((v) => v && v.trim()).join(' · ')

/** One line about what is in each section of the plan (the phone's rows and the computer's folded sections). */
function sectionSummaries(trip, it, days, m) {
  const n = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`
  const booked = trip.excursions.filter((x) => x.booked).length
  const filled = (list) => list.filter((x) => x && String(x).trim()).join(' · ')
  const flight = it.flights.find((f) => f.route.trim())
  return {
    'itin-basics': filled([trip.startDate && travelDates(trip), trip.destination, trip.companions]),
    'itin-general': filled([it.airline, trip.stay, trip.transport]),
    'itin-transport': it.transport.length ? n(it.transport.length, 'group') : '',
    'itin-flights': flight ? filled([flight.route, it.flights.length > 1 && n(it.flights.length, 'flight')]) : '',
    'itin-hotel': filled([trip.stay, it.checkIn && `check in ${it.checkIn}`]),
    'itin-prices':
      m.estimated > 0 || trip.budget !== null
        ? `${money(m.estimated)}${trip.budget !== null ? ` of ${money(trip.budget)}` : ' planned'}${m.left !== null && m.left < 0 ? ` · ${money(-m.left)} over` : ''}`
        : '',
    'itin-acts': trip.excursions.length ? `${trip.excursions.length} planned · ${booked} booked` : '',
    'itin-days': days.length ? n(days.length, 'day') : '',
    'itin-notes': trip.nextStep ? `Next: ${trip.nextStep}` : trip.notes ? 'Has notes' : '',
  }
}

/** Step 99: the trip plan on a phone. Each section is a row showing what's in it; tap to fill it in a bottom panel. */
function PhonePlan({ trip, it, days, m, sections }) {
  const [open, setOpen] = useState(null)
  const sub = sectionSummaries(trip, it, days, m)
  const current = sections.find((s) => s.id === open)
  return (
    <>
      <ul className="phone-list" aria-label="Trip plan sections" data-testid="plan-phone-rows">
        {sections.map((s) => (
          <li key={s.id}>
            <button type="button" className="phone-row" onClick={() => setOpen(s.id)} data-testid="plan-phone-row">
              <span className="phone-row-text">
                <span className="phone-row-title">{s.title}</span>
                <span className={`phone-row-sub ${sub[s.id] ? '' : 'is-empty'}`}>{sub[s.id] || 'Tap to add'}</span>
              </span>
              <span className="phone-row-chevron" aria-hidden="true">
                ›
              </span>
            </button>
          </li>
        ))}
      </ul>
      {current && (
        <Modal title={current.title} onClose={() => setOpen(null)} labelledBy="plan-sheet-title">
          <div className="itin-sheet">{current.body}</div>
          <button type="button" className="button button-primary phone-wide-button" onClick={() => setOpen(null)}>
            Done
          </button>
        </Modal>
      )}
    </>
  )
}
