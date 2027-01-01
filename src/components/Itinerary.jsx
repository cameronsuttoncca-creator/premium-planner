// A trip's itinerary (Step 86, design IT4 "side by side"): fields on the left, and on the right a
// live page laid out like the Google Docs itineraries (same sections, same order). Booked prices,
// activities and schedule items show in bold. "Save as PDF" prints just the page; in the print
// window, choose "Save as PDF" as the destination. Step 88: this is now the "trip plan", the
// one place a trip's details are typed in; the trip card on Travel shows what's here. "Save to Drive" (Step 87, design DS1) saves it
// as a Google Doc in a "Premium Planner Itineraries" folder; saving again updates the same doc.

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { fromDateKey, todayKey } from '../lib/dates'
import { formatMoney, parseAmount } from '../lib/money'
import { makeId } from '../lib/tasks'
import { activityText, changedSinceDrive, filledSections, generalLines, hotelDates, hotelDatesText, itineraryTitle, linesOf, longDay, newItinerary, planActivities, priceLines, scheduleDays, travelDates } from '../lib/itinerary'
import { TRIP_STATUSES, tripMoney } from '../lib/travel'
import { useNarrowScreen } from '../hooks/useNarrowScreen'
import { useJournalLook } from '../lib/journalLook'
import { bringIntoView, toPageTop } from '../lib/fitPages'
import { FILE_SCOPE, SignInNeeded } from '../lib/googleApi'
import { FOLDER_NAME, saveItineraryDoc } from '../lib/itineraryDrive'
import { ChevronIcon, CloseIcon, PlusIcon } from './Icons'
import { Spread } from './JournalMoney'
import { Modal } from './Modal'

const money = (n) => formatMoney(n)

/** The computer's tabs: what each holds, and the headings it goes with on the live page. */
const TABS = [
  { id: 'trip', label: 'Trip', sections: ['itin-basics', 'itin-notes'], paper: [] },
  { id: 'travel', label: 'Getting there', sections: ['itin-flights', 'itin-transport'], paper: ['Transportation', 'Flight information'] },
  { id: 'hotel', label: 'Hotel', sections: ['itin-hotel'], paper: ['Hotel information'] },
  { id: 'costs', label: 'Costs', sections: ['itin-prices'], paper: ['Prices'] },
  { id: 'activities', label: 'Activities', sections: ['itin-acts'], paper: ['Activities'] },
  { id: 'schedule', label: 'Schedule', sections: ['itin-days'], paper: ['Daily schedule'] },
]

/** The two lists of costs (Step 292): only what gets booked can be ticked. */
const COST_LISTS = [
  { kind: 'booking', title: 'Bookings', about: 'Flights, a hotel, a car', example: 'Flights', add: 'Add a booking', other: 'Budgets' },
  { kind: 'budget', title: 'Budgets', about: 'Food, gas, souvenirs: nothing to book', example: 'Food', add: 'Add a budget', other: 'Bookings' },
]

export function ItineraryView({ trip, actions, onBack, onEditTrip, onDays, google, now = new Date(), startTab = TABS[0].id }) {
  const narrow = useNarrowScreen()
  const inBook = useJournalLook().shown && !narrow
  const it = trip.itinerary ?? newItinerary(trip, now)
  const latest = useRef(it)
  latest.current = it
  const [driveState, setDriveState] = useState({ busy: false, error: '' })
  const save = (changes) => actions.editTrip(trip.id, { itinerary: { ...it, ...changes, updatedAt: new Date().toISOString() } })
  const setRow = (field, rowId, changes) => save({ [field]: it[field].map((r) => (r.id === rowId ? { ...r, ...changes } : r)) })
  // (In the book a new row may land on the page's note: that opens then.)
  const book = useRef(null)
  const [added, setAdded] = useState(0)
  const addRow = (field, row) => (setAdded((n) => n + 1), save({ [field]: [...it[field], { id: makeId(), ...row }] }))
  const dropRow = (field, rowId) => save({ [field]: it[field].filter((r) => r.id !== rowId) })
  const days = scheduleDays(it, trip)
  const setDay = (key, items) => save({ days: { ...it.days, [key]: items } })
  // Step 88: trip fields (dates, destination, costs, activities…) are saved on the trip itself,
  // and the itinerary's time is moved on so "Changed since" shows for Drive.
  const saveTrip = (changes) => actions.editTrip(trip.id, { ...changes, itinerary: { ...it, updatedAt: new Date().toISOString() } })
  const setList = (field, rowId, changes) => saveTrip({ [field]: trip[field].map((r) => (r.id === rowId ? { ...r, ...changes } : r)) })
  const addTo = (field, row) => (setAdded((n) => n + 1), saveTrip({ [field]: [...trip[field], { id: makeId(), ...row }] }))
  const dropFrom = (field, rowId) => saveTrip({ [field]: trip[field].filter((r) => r.id !== rowId) })
  const [dateError, setDateError] = useState('')
  const setDate = (field, value) => {
    const next = { startDate: trip.startDate, endDate: trip.endDate, [field]: value || null }
    if (next.startDate && next.endDate && next.endDate < next.startDate) return setDateError('The end date is before the start date.')
    setDateError('')
    saveTrip({ [field]: value || null })
  }
  const m = tripMoney(trip)
  const stay = hotelDates(it, trip)
  // Step 223: a tab at a time on a computer, and a day at a time in the schedule.
  const [tab, setTab] = useState(startTab)
  const [dayPicked, setDayPicked] = useState(null)
  const [sheet, setSheet] = useState(null) // the section open on a phone
  const openActivities = () => (setTab('activities'), setSheet('itin-acts'))
  const today = todayKey(now)
  const dayShown = [dayPicked, today].find((k) => days.some((d) => d.key === k)) ?? days[0]?.key
  const statusLabel = TRIP_STATUSES.find((x) => x.id === trip.status)?.label ?? ''

  // Save the first version so the trip shows "Itinerary started" even before you type.
  useEffect(() => {
    if (!trip.itinerary) actions.editTrip(trip.id, { itinerary: it })
    window.scrollTo?.(0, 0)
    toPageTop() // the page scrolls inside .main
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
      id: 'itin-transport',
      title: 'Transportation',
      body: (
        <>
          <Text label="Mode of transportation" value={trip.transport} onChange={(v) => saveTrip({ transport: v })} placeholder="Plane, train, Uber…" />
          <Rows of="groups">
            {it.transport.map((g) => (
              <div key={g.id} className="itin-group" data-testid="itin-transport-group">
                <div className="itin-group-top">
                  <input type="text" aria-label="Heading" value={g.heading} placeholder="Heading, e.g. In the city" onChange={(e) => setRow('transport', g.id, { heading: e.target.value })} />
                  <Remove label={`Remove ${g.heading || 'group'}`} onClick={() => dropRow('transport', g.id)} />
                </div>
                <textarea aria-label={`${g.heading || 'Group'} details, one per line`} rows={3} value={g.lines} placeholder="One per line, e.g. Uber to airport – 30 minute drive" onChange={(e) => setRow('transport', g.id, { lines: e.target.value })} />
              </div>
            ))}
          </Rows>
          <Add onClick={() => addRow('transport', { heading: '', lines: '' })}>Add a group</Add>
        </>
      ),
    },
    {
      id: 'itin-flights',
      title: 'Flight information',
      body: (
        <>
          <Text label="Flight airline" value={it.airline} onChange={(v) => save({ airline: v })} />
          <Rows of="flights">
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
          </Rows>
          <Add onClick={() => addRow('flights', { date: null, route: '', depart: '', arrive: '', seat: '', reservation: '' })}>Add a flight</Add>
        </>
      ),
    },
    {
      id: 'itin-hotel',
      title: 'Hotel information',
      body: (
        <>
          <Text label="Hotel name" value={trip.stay} onChange={(v) => saveTrip({ stay: v })} placeholder="Where you're staying" />
          <div className="field-row">
            <Text label="Check in date" type="date" value={stay.startDate ?? ''} onChange={(v) => save({ hotelFrom: v && v !== trip.startDate ? v : null })} />
            <Text label="Check out date" type="date" value={stay.endDate ?? ''} onChange={(v) => save({ hotelTo: v && v !== trip.endDate ? v : null })} />
          </div>
          {stay.bad ? (
            <p className="field-error" role="alert">The check out date is before the check in date.</p>
          ) : (
            <p className="field-hint itin-hint" data-testid="itin-stay">
              {stay.nights > 0 && `${stay.nights} ${stay.nights === 1 ? 'night' : 'nights'} · `}
              {stay.own ? (
                <>
                  different from the trip’s dates ·{' '}
                  <button type="button" className="text-button" onClick={() => save({ hotelFrom: null, hotelTo: null })}>
                    Use the trip’s dates
                  </button>
                </>
              ) : (
                'Same as the trip. Change them if your stay is shorter or longer.'
              )}
            </p>
          )}
          <div className="field-row">
            <Text label="Check in time" value={it.checkIn} onChange={(v) => save({ checkIn: v })} placeholder="3:00 PM" />
            <Text label="Check out time" value={it.checkOut} onChange={(v) => save({ checkOut: v })} placeholder="11:00 AM" />
          </div>
          <label className="field">
            <span className="field-label">Amenities (one per line)</span>
            <textarea rows={3} value={it.amenities} onChange={(e) => save({ amenities: e.target.value })} />
          </label>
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
          {COST_LISTS.map((list) => (
            <div key={list.kind} className="itin-costs" role="group" aria-label={list.title} data-testid={`itin-costs-${list.kind}`}>
              <h3>
                {list.title} <small>{list.about}</small>
              </h3>
              <Rows of="costs">
                {trip.costs
                  .filter((c) => c.kind === list.kind)
                  .map((c) => (
                    <div key={c.id} className="itin-line is-cost" data-testid="itin-price">
                      <Grow label="What" value={c.category} placeholder={list.example} maxLength={200} onChange={(v) => setList('costs', c.id, { category: v })} />
                      <Amount value={c.amount || null} onChange={(amount) => setList('costs', c.id, { amount: amount ?? 0 })} />
                      <Grow label="Notes" value={c.notes} placeholder="Notes" maxLength={500} onChange={(v) => setList('costs', c.id, { notes: v })} />
                      {list.kind === 'booking' && <Booked on={c.booked} onChange={(booked) => setList('costs', c.id, { booked })} />}
                      <button
                        type="button"
                        className={`icon-button itin-move ${list.kind === 'budget' ? 'is-up' : ''}`}
                        title={`Move to ${list.other}`}
                        aria-label={`Move ${c.category.trim() || 'this cost'} to ${list.other}`}
                        onClick={() => setList('costs', c.id, { kind: list.kind === 'booking' ? 'budget' : 'booking', booked: false })}
                      >
                        <ChevronIcon size={15} />
                      </button>
                      <Remove label={`Remove ${c.category.trim() || 'cost'}`} onClick={() => dropFrom('costs', c.id)} />
                    </div>
                  ))}
              </Rows>
              <Add onClick={() => addTo('costs', { category: '', amount: 0, notes: '', kind: list.kind, booked: false })}>{list.add}</Add>
            </div>
          ))}
          <div className="itin-foot">
            <span data-testid="itin-total">
              Planned {money(m.estimated)}
              {m.left !== null && (m.left < 0 ? <b className="tone-danger"> · {money(-m.left)} over</b> : <b className="tone-success"> · {money(m.left)} left</b>)}
            </span>
          </div>
          <p className="field-hint itin-hint">Activities with a price are added in too. The arrow on a cost moves it to the other list.</p>
        </>
      ),
    },
    {
      id: 'itin-acts',
      title: 'Activities & excursions',
      body: (
        <>
          <Rows of="activities">
            {trip.excursions.map((x) => (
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
              </div>
            ))}
          </Rows>
          <p className="field-hint itin-hint">One with a day is on the daily schedule too.</p>
          <Add onClick={() => addTo('excursions', { name: '', port: '', listPrice: 0, discount: 0, duration: '', day: null, time: '', booked: false })}>Add an activity</Add>
        </>
      ),
    },
    {
      id: 'itin-days',
      title: 'Daily schedule',
      body: (
        <>
          {!days.length && <p className="field-hint itin-hint">Add dates to the trip to plan each day.</p>}
          {days.length > 1 && (
            <div className="itin-days" role="group" aria-label="Day" data-testid="itin-days">
              {days.map((d) => (
                <button key={d.key} type="button" aria-pressed={d.key === dayShown} aria-label={longDay(d.key)} onClick={() => setDayPicked(d.key)}>
                  <small>{fromDateKey(d.key).toLocaleDateString('en-US', { weekday: 'short' })}</small>
                  {fromDateKey(d.key).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                  <i className={d.items.length ? 'is-on' : ''} aria-hidden="true" />
                </button>
              ))}
            </div>
          )}
          {days.filter((d) => d.key === dayShown).map((d) => (
            <div key={d.key} className="itin-day" data-testid="itin-day">
              <h3>{longDay(d.key)}</h3>
              <Rows of="times">
                {d.items.map((x) => x.activity ? (
                  <div key={x.id} className="itin-line is-time" data-testid="itin-item-activity">
                    <button type="button" className="itin-from-act" onClick={openActivities} aria-label={`${[x.time, x.text].filter(Boolean).join(' ')}: change it under Activities`}>
                      {x.time && <b>{x.time}</b>}
                      <span>{x.text}</span>
                      <small>Activity{x.booked ? ', booked' : ''} ›</small>
                    </button>
                  </div>
                ) : (
                  <div key={x.id} className="itin-line is-time" data-testid="itin-item">
                    <input type="text" aria-label="Time" value={x.time} placeholder="9:00 AM" onChange={(e) => setDay(d.key, d.own.map((y) => (y.id === x.id ? { ...y, time: e.target.value } : y)))} />
                    <Grow label="What" value={x.text} placeholder="What's happening" onChange={(v) => setDay(d.key, d.own.map((y) => (y.id === x.id ? { ...y, text: v } : y)))} />
                    <Remove label={`Remove ${x.text || 'item'}`} onClick={() => setDay(d.key, d.own.filter((y) => y.id !== x.id))} />
                  </div>
                ))}
              </Rows>
              <Add onClick={() => (setAdded((n) => n + 1), setDay(d.key, [...d.own, { id: makeId(), time: '', text: '' }]))}>Add a time</Add>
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
          <Text label="Next step" value={trip.nextStep} onChange={(v) => saveTrip({ nextStep: v })} placeholder="e.g. Book the excursions" />
          <label className="field">
            <span className="field-label">Notes</span>
            <textarea rows={3} value={trip.notes} maxLength={2000} onChange={(e) => saveTrip({ notes: e.target.value })} />
          </label>
          <p className="field-hint itin-hint">The next step shows on the trip card.</p>
        </>
      ),
    },
  ]

  // The live page follows the tab you're on.
  const preview = useRef(null)
  useEffect(() => {
    const box = preview.current
    if (!box) return
    const at = [...box.querySelectorAll('h2')].find((h) => TABS.find((x) => x.id === tab).paper.includes(h.textContent))
    const first = tab === TABS[0].id || !at
    if (box.closest('.in-book')) return first ? toPageTop() : bringIntoView(at) // in the book it turns to it
    box.scrollTop = first ? 0 : at.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop - 16
  }, [tab])

  useEffect(() => {
    if (!added || !book.current) return undefined
    const timer = setTimeout(() => bringIntoView([...book.current.querySelectorAll('.ji-fields :is(.itin-line, .itin-act, .itin-flight, .itin-group)')].at(-1)), 80) // once the page is fitted
    return () => clearTimeout(timer)
  }, [added])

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
        <PhonePlan trip={trip} it={it} days={days} m={m} sections={sections} open={sheet} setOpen={setSheet} />
        <button type="button" className="button button-primary phone-wide-button" onClick={printPdf} data-testid="itin-pdf">
          Save as PDF
        </button>
        <button type="button" className="button button-gold phone-wide-button" onClick={saveToDrive} disabled={driveState.busy} data-testid="itin-drive">
          {driveState.busy ? 'Saving…' : 'Save to Drive'}
        </button>
        <p className="itin-phone-links">
          {onDays && (
            <button type="button" className="text-button" onClick={onDays}>
              Day by day
            </button>
          )}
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

  const tabs = (
    <div className="itin-tabs" role="tablist" aria-label="Trip plan" data-stays>
      {TABS.map((x) => (
        <button key={x.id} type="button" role="tab" id={`plan-tab-${x.id}`} aria-selected={tab === x.id} aria-controls="plan-tab-panel" onClick={() => setTab(x.id)}>
          {x.label}
        </button>
      ))}
    </div>
  )
  const subtitle = (
    <p className="subtitle" data-testid="plan-subtitle">
      {[statusLabel, trip.startDate && travelDates(trip), trip.budget !== null && `budget ${money(trip.budget)}`].filter(Boolean).join(' · ')}
      {onEditTrip && (
        <>
          <span className="itin-dot"> · </span>
          <button type="button" className="text-button itin-edit-trip" onClick={onEditTrip}>
            Edit trip
          </button>
        </>
      )}
    </p>
  )
  const tools = (
    <>
      {onDays && (
        <button type="button" className="button button-ghost" onClick={onDays} data-testid="itin-days-open">
          Day by day
        </button>
      )}
      <button type="button" className="button button-gold" onClick={saveToDrive} disabled={driveState.busy} data-testid="itin-drive">
        {driveState.busy ? 'Saving…' : 'Save to Drive'}
      </button>
      <button type="button" className="button button-primary" onClick={printPdf} data-testid="itin-pdf">
        Save as PDF
      </button>
    </>
  )
  const mine = sections.filter((sec) => TABS.find((x) => x.id === tab).sections.includes(sec.id))
  // A copy outside the app, which is the only thing printed by "Save as PDF".
  const printed = createPortal(
    <div className="itin-print" aria-hidden="true">
      <ItineraryPage trip={trip} it={it} print />
    </div>,
    document.body,
  )

  // Step 255: in the book the plan is written on the left page, and the whole right page is the itinerary.
  if (inBook)
    return (
      <div className="view itinerary-view is-wide is-ink" ref={book}>
        <Spread
          className="ji-plan"
          left={
            <>
              <header data-stays>
                <button type="button" className="text-button itin-back" onClick={onBack}>
                  ‹ Back to Travel
                </button>
                <h1>{trip.name}</h1>
                {subtitle}
              </header>
              {tabs}
              <div className="ji-fields" role="tabpanel" id="plan-tab-panel" aria-labelledby={`plan-tab-${tab}`} data-papers data-note={FORM_NOTES[tab]}>
                {mine.map((sec, i) => (
                  <section key={sec.id} aria-labelledby={sec.id} data-stays={i === 0 || sec.of ? '' : undefined}>
                    <h2 id={sec.id}>{sec.title}</h2>
                    {sec.body}
                  </section>
                ))}
              </div>
            </>
          }
          right={
            <>
              <header data-stays>
                <h2>{itineraryTitle(trip)}</h2>
                <div className="itin-actions">{tools}</div>
                <DriveStatus it={it} error={driveState.error} now={now} />
              </header>
              <ItineraryPage trip={trip} it={it} book />
            </>
          }
        />
        {printed}
      </div>
    )

  return (
    <div className="view itinerary-view is-wide">
      <header className="view-header page-head">
        <div>
          <button type="button" className="text-button itin-back" onClick={onBack}>
            ‹ Back to Travel
          </button>
          <p className="eyebrow itin-eyebrow">Trip plan</p>
          <h1>{trip.name}</h1>
          {subtitle}
        </div>
        <div className="itin-actions page-tools">
          {tools}
        </div>
      </header>
      <DriveStatus it={it} error={driveState.error} now={now} />

      {tabs}
      <div className="itin-layout">
        <div className="itin-fields" role="tabpanel" id="plan-tab-panel" aria-labelledby={`plan-tab-${tab}`}>
          {mine.map((sec) => (
            <section key={sec.id} className="dash-card itin-card" aria-labelledby={sec.id}>
              <h2 id={sec.id} className="card-title">
                {sec.title}
              </h2>
              {sec.body}
            </section>
          ))}
        </div>

        <div className="itin-preview" ref={preview}>
          <p className="itin-preview-label">Live page · updates as you type</p>
          <ItineraryPage trip={trip} it={it} />
        </div>
      </div>
      {printed}
    </div>
  )
}

/** The printed page, laid out like the Google Docs itineraries. Empty sections are left out. `book`: the days beside the rest of it. */
export function ItineraryPage({ trip, it, print = false, book = false }) {
  const shown = new Set(filledSections(it, trip))
  const b = (on) => (on ? 'is-booked' : undefined)
  // In the book the days are beside the rest, and what doesn't fit goes on a note a whole part or a whole day at a time.
  const whole = book ? { 'data-whole': '' } : {}
  const parts = (
    <>
      {shown.has('General information') && (
        <section {...whole}>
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
        <section {...whole}>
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
        <section {...whole}>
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
        <section {...whole}>
          <h2>Hotel information</h2>
          <ul>
            <li>Hotel name: {trip.stay.trim()}</li>
            {hotelDatesText(it, trip) && <li>Reservation dates: {hotelDatesText(it, trip)}</li>}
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
        <section {...whole}>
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
        <section {...whole}>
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
    </>
  )
  const days = (
    <>
      {shown.has('Daily schedule') && (
        <section data-of="days" data-note="Day by day">
          <h2>Daily schedule</h2>
          <div data-rows="">
          {scheduleDays(it, trip)
            .filter((d) => d.items.some((x) => x.text))
            .map((d) => (
              <div key={d.key} className="itin-paper-day" {...whole}>
                <h3>{longDay(d.key)}</h3>
                <ul>
                  {d.items
                    .filter((x) => x.text)
                    .map((x) => (
                      <li key={x.id} className={b(x.activity && x.booked)}>
                        {x.time ? `${x.time} – ` : ''}
                        {x.text}
                      </li>
                    ))}
                </ul>
              </div>
            ))}
          </div>
        </section>
      )}
    </>
  )
  const notes = (
    <>
      {shown.has('Notes') && (
        <section {...whole}>
          <h2>Notes</h2>
          <ul>
            {linesOf(trip.notes).map((l, i) => (
              <li key={i}>{l}</li>
            ))}
          </ul>
        </section>
      )}
    </>
  )
  return (
    <article className="itin-paper" data-testid={print ? undefined : 'itin-page'} data-stays={book ? '' : undefined}>
      <p className="itin-paper-title">{itineraryTitle(trip)}</p>
      <p className="itin-paper-sub">Bold items are booked.</p>
      {!shown.size && <p className="itin-paper-empty">Start filling in the fields and your itinerary appears here.</p>}

      {book ? (
        <div className={`ji-paper ${shown.has('Daily schedule') ? 'has-days' : ''}`}>
          <section data-rows="" data-of="parts" data-note="The rest of the plan">
            {parts}
            {notes}
          </section>
          {days}
        </div>
      ) : (
        <>
          {parts}
          {days}
          {notes}
        </>
      )}
    </article>
  )
}

/** The rows of a list on the form: what of them doesn't fit in the book goes on a note (lib/shortLists.js). */
const Rows = ({ of, children }) => (
  <div className="itin-rows" data-rows="" data-of={of}>
    {children}
  </div>
)
/** What a part of the form that doesn't fit is called on its note. */
const FORM_NOTES = { travel: 'Flight information', hotel: 'Amenities' }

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

/** Step 99: the trip plan on a phone. Each section is a row showing what's in it; tap to fill it in a bottom panel. */
function PhonePlan({ trip, it, days, m, sections, open, setOpen }) {
  const n = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`
  const booked = trip.excursions.filter((x) => x.booked).length
  const filled = (list) => list.filter((x) => x && String(x).trim()).join(' · ')
  const flight = it.flights.find((f) => f.route.trim())
  const sub = {
    'itin-basics': filled([trip.startDate && travelDates(trip), trip.destination, trip.companions]),
    'itin-transport': filled([trip.transport, it.transport.length && n(it.transport.length, 'group')]),
    'itin-flights': flight ? filled([flight.route, it.flights.length > 1 && n(it.flights.length, 'flight')])  : it.airline,
    'itin-hotel': filled([trip.stay, hotelDates(it, trip).own && hotelDatesText(it, trip), it.checkIn && `check in ${it.checkIn}`]),
    'itin-prices':
      m.estimated > 0 || trip.budget !== null
        ? `${money(m.estimated)}${trip.budget !== null ? ` of ${money(trip.budget)}` : ' planned'}${m.left !== null && m.left < 0 ? ` · ${money(-m.left)} over` : ''}`
        : '',
    'itin-acts': trip.excursions.length ? `${trip.excursions.length} planned · ${booked} booked` : '',
    'itin-days': days.length ? n(days.length, 'day') : '',
    'itin-notes': trip.nextStep ? `Next: ${trip.nextStep}` : trip.notes ? 'Has notes' : '',
  }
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
