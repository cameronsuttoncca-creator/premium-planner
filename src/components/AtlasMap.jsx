// Travel's Map (Step 289): everywhere you've been on a globe, the trips that took you there, and what's ahead. The years
// can be slid back, and any place opens on a card. Drawn for the computer, the phone and the Heirloom (page 408).

import { useEffect, useMemo, useRef, useState } from 'react'
import { fromDateKey } from '../lib/dates'
import { placesSummary } from '../lib/travel'
import { monthAt, placeAll, tripLine, upTo, visited, yearLine } from '../lib/atlas/atlas'
import { loadAtlas } from '../lib/atlas/find'
import { setHome, setPin } from '../lib/atlas/saved'
import { viewOf } from '../lib/atlas/view'
import { plural } from '../lib/tripText'
import { Globe } from './Globe'
import { Spread } from './JournalMoney'

const EXPERIENCES = 4
const BEAT = 1100 // between one trip and the next, playing the years
const WORLD = () => ({ lon: -60, lat: 20, zoom: 1 })
const listed = (words) => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`)
const monthName = (m) => fromDateKey(`${m}-01`).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })

const Rating = ({ value }) => (value === null || value === undefined ? null : <span className="at-rating">{value} of 10</span>)

/** One place: when you went, what you did there, and whether you're going back. */
function PlaceCard({ place, trips, onTrip, onMove, onClose }) {
  const ahead = place.next.map((id) => trips.find((t) => t.id === id)).filter(Boolean)
  const best = place.experiences.slice(0, EXPERIENCES)
  return (
    <section className="at-card" aria-label={place.name} data-testid="atlas-card" data-over>
      <Close onClick={onClose} />
      <h2>{place.name}</h2>
      {place.where && place.where !== place.name && <p className="at-where">{place.where}</p>}
      {ahead.map((t) => (
        <button key={t.id} type="button" className="at-visit is-ahead" onClick={() => onTrip(t.id)}>
          <span>{place.visits.length ? 'You’re going back' : 'You’re going'}: {t.name}</span>
          {t.when && <small>{t.when}</small>}
        </button>
      ))}
      {place.visits.map((v, i) => (
        <button key={`${v.trip}${i}`} type="button" className="at-visit" onClick={() => onTrip(v.trip)}>
          <span>{v.name}</span>
          <Rating value={v.rating} />
          {v.when && <small>{v.when}</small>}
        </button>
      ))}
      {best.length > 0 && (
        <ul className="at-did" aria-label="What you did there">
          {best.map((e) => (
            <li key={e.id}>
              <span>
                {e.favorite && <b aria-label="Favourite">★ </b>}
                {e.name}
              </span>
              <Rating value={e.rating} />
            </li>
          ))}
          {place.experiences.length > EXPERIENCES && <li className="at-more">and {place.experiences.length - EXPERIENCES} more, in Experiences</li>}
        </ul>
      )}
      <p className="at-foot">
        {place.again && <span>You’d go back.</span>}
        {place.rough && <span>Only its area is known, so the dot is in the middle of it.</span>}
        <button type="button" className="text-button" onClick={onMove}>
          Move the dot
        </button>
      </p>
    </section>
  )
}

function TripCard({ trip, placeOf, onPlace, onPlan, onJournal, onClose }) {
  return (
    <section className="at-card" aria-label={trip.name} data-testid="atlas-card" data-over>
      <Close onClick={onClose} />
      <h2>{trip.name}</h2>
      <p className="at-where">
        <span>{[trip.ahead && 'Ahead', trip.when].filter(Boolean).join(', ')}</span> <Rating value={trip.rating} />
      </p>
      <div className="at-stops">
        {[...new Set(trip.places)].map((k) => (
          <button key={k} type="button" onClick={() => onPlace(k)}>
            {placeOf(k)?.name}
          </button>
        ))}
      </div>
      <p className="at-foot">
        <button type="button" className="text-button" onClick={() => (trip.plan ? onPlan(trip.plan) : onJournal())}>
          {trip.plan ? 'Open the trip plan' : 'Open the trip journal'}
        </button>
      </p>
    </section>
  )
}

const Close = ({ onClick }) => (
  <button type="button" className="at-close" onClick={onClick} aria-label="Close">
    ×
  </button>
)

/** Putting a place, or your home, where it belongs: by its name, or by pressing the globe. */
function Placing({ what, atlas, spot, kind, onSpot, onSave, onCancel }) {
  const [typed, setTyped] = useState('')
  const [picked, setPicked] = useState('')
  const box = useRef(null)
  // On a phone the keyboard would cover the globe, so it waits until the box is pressed.
  useEffect(() => {
    if (kind === 'phone') box.current.form.scrollIntoView({ block: 'end' })
    else box.current.focus({ preventScroll: kind === 'book' })
  }, [kind])
  const found = typed === picked ? [] : atlas.search(typed)
  return (
    <form
      className="at-card at-placing"
      aria-label={what.home ? 'Where trips start' : `Where ${what.name} is`}
      data-testid="atlas-placing"
      data-over
      onSubmit={(e) => {
        e.preventDefault()
        if (spot) onSave(picked)
        else if (found[0]) (onSpot(found[0].at, true), setPicked(found[0].name), setTyped(found[0].name)) // prettier-ignore
      }}
    >
      <h2>{what.home ? 'Where do your trips start?' : `Where is ${what.name}?`}</h2>
      <label>
        <span>Type a town near it</span>
        <input ref={box} type="text" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" maxLength={80} />
      </label>
      {found.length > 0 && (
        <ul className="at-found">
          {found.map((f) => (
            <li key={`${f.name}${f.where}`}>
              <button type="button" onClick={() => (onSpot(f.at, true), setPicked(f.name), setTyped(f.name))}>
                {f.name}, <small>{f.where}</small>
              </button>
            </li>
          ))}
        </ul>
      )}
      {typed.trim().length > 2 && !found.length && typed !== picked && <p>That isn’t in the list. Try a bigger town nearby, or press the globe.</p>}
      <p className="at-hint">{spot ? 'Press the globe to adjust it.' : 'Or press the spot on the globe.'}</p>
      <p className="at-buttons">
        <button type="submit" className="button button-primary button-small" disabled={!spot && !found.length}>
          {spot || !found.length ? 'Save' : `Use ${found[0].name}`}
        </button>
        <button type="button" className="button button-ghost button-small" onClick={onCancel}>
          Cancel
        </button>
      </p>
    </form>
  )
}

/** The years under the globe. Slid back, the map shows only where you'd been by then. */
function Years({ line, value, onChange, been }) {
  const [playing, setPlaying] = useState(false)
  const at = value ?? line.to
  const step = useRef(null)
  step.current = () => {
    const next = line.stops.find((s) => s.at > at)
    onChange(next ? next.at : line.to)
    if (!next) setPlaying(false)
  }
  useEffect(() => {
    if (!playing) return undefined
    const t = setInterval(() => step.current(), BEAT)
    return () => clearInterval(t)
  }, [playing])
  const share = (n) => `${((n - line.from) / (line.to - line.from)) * 100}%`
  const month = monthAt(line, at)
  const newest = month && line.stops.filter((s) => s.at <= at).at(-1)
  const words = month ? `By ${monthName(month)}: ${plural(been, 'place')}` : 'All your trips'
  const every = Math.ceil(line.years.length / 7)
  return (
    <div className="at-years" data-testid="atlas-years">
      <button
        type="button"
        className="at-play"
        aria-label={playing ? 'Stop' : 'Play the years'}
        onClick={() => {
          if (!playing) onChange(at >= line.to ? line.stops[0].at : at)
          setPlaying(!playing)
        }}
      >
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <path d={playing ? 'M4 3h3v10H4zM9 3h3v10H9z' : 'M4 2.5v11l9.5-5.5z'} />
        </svg>
      </button>
      <div className="at-line">
        <p aria-live="polite" data-testid="atlas-when">
          {words}
          {newest && playing && <span>, {newest.name}</span>}
        </p>
        <div className="at-track">
          {line.stops.map((s) => (
            <i key={s.at + s.name} className={s.at <= at ? 'is-in' : ''} style={{ left: share(s.at) }} />
          ))}
          <input type="range" min={line.from} max={line.to} step="1" value={at} aria-label="Up to" aria-valuetext={words} onChange={(e) => (setPlaying(false), onChange(Number(e.target.value)))} />
        </div>
        <div className="at-ticks" aria-hidden="true">
          {line.years.filter((_, i) => i % every === 0).map((y) => (
            <span key={y} style={{ left: share(y * 12) }}>
              {y}
            </span>
          ))}
        </div>
      </div>
    </div>
  )
}

/**
 * `read` is readTrips(…) (atlas.js). `on`: { change(fn), plan(tripId), journal(), add() }.
 * `kind`: 'wide' (a computer), 'phone' or 'book' (the Heirloom).
 */
export function AtlasMap({ read, travel, kind, on }) {
  const [atlas, setAtlas] = useState(null)
  const [failed, setFailed] = useState(false)
  const [picked, setPicked] = useState(null) // { place: key } or { trip: id }
  const [slid, setSlid] = useState(null) // the slider's month, or null for everything
  const [placing, setPlacing] = useState(null) // { home: true } or { key, name }
  const [spot, setSpot] = useState(null)
  const [whole, setWhole] = useState(false)
  const globe = useRef(null)
  const board = useRef(null)
  useEffect(() => {
    let here = true
    loadAtlas().then((a) => here && setAtlas(a), () => here && setFailed(true)) // prettier-ignore
    return () => (here = false)
  }, [])
  const all = useMemo(() => (atlas ? placeAll(read, travel.atlas, atlas) : null), [atlas, read, travel.atlas])
  const line = useMemo(() => yearLine(read.trips), [read])
  const month = line && slid !== null ? monthAt(line, slid) : null
  const shown = useMemo(() => all && upTo(all, month), [all, month])
  const colours = useMemo(() => shown && (month ? visited({ places: { states: [], countries: [] } }, shown.places) : visited(travel, shown.places)), [shown, month, travel])

  if (failed) return <p className="at-empty">The map couldn’t be opened. Close the planner and open it again.</p>
  if (!all) return <div className="at-loading" role="status">Unrolling the map…</div>

  const { home } = all
  const placeOf = (key) => shown.places.find((p) => p.key === key)
  const place = picked?.place && placeOf(picked.place)
  const trip = picked?.trip && shown.trips.find((t) => t.id === picked.trip)
  const spots = new Map(all.places.filter((p) => p.at).map((p) => [p.key, p.at]))
  const here = [...spots.values()]
  const start = (size) => viewOf(home && here.length ? [...here, home.at] : here, size)

  const newest = month && shown.trips[0]?.id
  const strength = (t) => (trip ? (t.id === trip.id ? 2 : 0) : place ? (t.places.includes(place.key) ? 2 : 0) : newest ? (t.id === newest ? 2 : 1) : t.ahead && t.id === shown.trips[0].id ? 2 : 1)
  const lines = shown.trips.map((t) => ({ id: t.id, ahead: t.ahead, strength: strength(t), points: tripLine(t, spots, home) })).filter((l) => l.points.length)
  const onTrip = (p) => (trip ? trip.places.includes(p.key) : false)
  const pins = [
    ...shown.places
      .filter((p) => p.at)
      .map((p) => ({ id: p.key, name: p.name, at: p.at, kind: p.visits.length ? 'been' : 'ahead', count: p.visits.length, first: onTrip(p) }))
      .sort((a, b) => Number(b.first) - Number(a.first) || Number(b.kind === 'ahead') - Number(a.kind === 'ahead') || b.count - a.count),
    ...(home ? [{ id: 'home', name: 'Home', at: home.at, kind: 'home', count: 1 }] : []),
  ]

  const openTrip = (id) => {
    const t = all.trips.find((x) => x.id === id)
    if (month && !shown.trips.includes(t)) setSlid(null)
    setPicked({ trip: id })
    setPlacing(null)
    setWhole(false)
    if (kind === 'phone') board.current?.scrollIntoView({ block: 'start' }) // the list is below the globe
    const goes = t.places.map((k) => spots.get(k)).filter(Boolean)
    if (goes.length) globe.current?.fly((size) => viewOf(home ? [...goes, home.at] : goes, size, { closest: 9, room: 0.7 }))
  }
  const openPlace = (key, near = false) => {
    if (key === 'home') return place_({ home: true })
    setPicked({ place: key })
    setPlacing(null)
    const at = spots.get(key)
    if (at && near) globe.current?.fly((_, v) => ({ lon: at[0], lat: at[1], zoom: Math.max(v.zoom, 6) }))
  }
  function place_(what) {
    setPlacing(what)
    setSpot(what.home ? (home?.rough ? null : (home?.at ?? null)) : (spots.get(what.key) ?? null))
  }
  const save = (name) => {
    on.change((a) => (placing.home ? setHome(a, { name, at: spot }) : setPin(a, placing.key, spot)))
    setPlacing(null)
    setSpot(null)
  }

  const s = placesSummary(travel.places)
  const figures = [plural(s.countries, 'country', 'countries'), s.territories > 0 && plural(s.territories, 'territory', 'territories'), plural(s.states, 'state')].filter(Boolean).join(', ')
  const globeEl = (
    <Globe
      ref={globe}
      atlas={atlas}
      pins={pins}
      picked={place?.key ?? null}
      lines={lines}
      states={colours.states}
      countries={colours.countries}
      start={start}
      onPin={(id) => openPlace(id)}
      placing={Boolean(placing)}
      spot={spot}
      onSpot={(at) => setSpot(at)}
      label={`A globe with ${plural(read.been, 'place')} you’ve been to`}
    >
      <p className="at-figures">
        <b>{s.continents.length} of 7 continents</b>
        <span>{figures}</span>
      </p>
      <button
        type="button"
        className="at-whole"
        data-over
        onClick={() => {
          globe.current.fly(whole ? start : WORLD)
          setWhole(!whole)
        }}
      >
        {whole ? 'Your trips' : 'Whole globe'}
      </button>
    </Globe>
  )
  const cardEl = placing ? (
    <Placing
      key={placing.key ?? 'home'}
      what={placing}
      atlas={atlas}
      spot={spot}
      kind={kind}
      onSpot={(at, go) => {
        setSpot(at)
        if (go) globe.current?.fly((_, v) => ({ lon: at[0], lat: at[1], zoom: Math.max(v.zoom, 5) }))
      }}
      onSave={save}
      onCancel={() => (setPlacing(null), setSpot(null))}
    />
  ) : place ? (
    <PlaceCard place={place} trips={all.trips} onTrip={openTrip} onMove={() => place_({ key: place.key, name: place.name })} onClose={() => setPicked(null)} />
  ) : trip ? (
    <TripCard trip={trip} placeOf={(k) => all.places.find((p) => p.key === k)} onPlace={(k) => openPlace(k, true)} onPlan={on.plan} onJournal={on.journal} onClose={() => (setPicked(null), globe.current?.fly(start))} />
  ) : null
  const yearsEl = line && (
    <Years
      line={line}
      value={slid}
      been={shown.places.length}
      onChange={(n) => {
        setSlid(n >= line.to ? null : n)
        setPicked(null)
      }}
    />
  )
  const tripsEl = (
    <section className="at-trips" aria-label="Trips">
      <h2>Trips</h2>
      <ul data-testid="atlas-trips" data-rows data-of="trips">
        {all.trips.map((t) => (
          <li key={t.id}>
            <button type="button" className={`${t.ahead ? 'is-ahead' : ''} ${shown.trips.some((x) => x.id === t.id) ? '' : 'is-later'}`} aria-pressed={trip?.id === t.id} onClick={() => openTrip(t.id)}>
              <span>{t.name}</span>
              {t.when && <small>{t.when}</small>}
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
  const notesEl = (
    <div className="at-notes">
      <p>
        {home && !home.rough ? `Trips start from ${home.name || 'home'}. ` : home ? `Trips start from the middle of ${home.name} for now. ` : 'Lines can start from your home. '}
        <button type="button" className="text-button" onClick={() => place_({ home: true })}>
          {home && !home.rough ? 'Change' : 'Set your home town'}
        </button>
      </p>
      {all.lost.length > 0 && (
        <p data-testid="atlas-lost">
          Not on the map yet:{' '}
          {all.lost.map((p, i) => (
            <span key={p.key}>
              {i > 0 && ', '}
              <button type="button" className="text-button" onClick={() => place_({ key: p.key, name: p.name })}>
                {p.name}
              </button>
            </span>
          ))}
        </p>
      )}
      <p className="at-credit">Lines join the places; they aren’t the way you went. Outlines: Natural Earth. Towns: GeoNames (CC BY 4.0).</p>
    </div>
  )
  if (!read.places.length)
    return (
      <div className={`at-map is-${kind} is-empty`}>
        <div className="at-board">{globeEl}</div>
        <p className="at-empty">
          Places appear here from your trip journal and the trips you plan.{' '}
          <button type="button" className="text-button" onClick={on.journal}>
            Open the trip journal
          </button>
        </p>
      </div>
    )
  if (kind === 'book')
    return (
      <Spread
        className="jt-map"
        data-testid="atlas-map"
        left={
          <div className="at-map is-book">
            <div className="at-board">
              {globeEl}
              {yearsEl}
            </div>
          </div>
        }
        right={
          <div className="at-map is-book">
            {cardEl ?? tripsEl}
            {notesEl}
          </div>
        }
      />
    )
  return (
    <div className={`at-map is-${kind}`} data-testid="atlas-map" data-places={listed(shown.places.map((p) => p.name))}>
      <div className="at-board" ref={board}>
        {globeEl}
        {kind === 'wide' && (
          <div className="at-side">
            {cardEl}
            {tripsEl}
          </div>
        )}
        {yearsEl}
      </div>
      {kind === 'phone' && cardEl}
      {kind === 'phone' && tripsEl}
      {notesEl}
    </div>
  )
}
