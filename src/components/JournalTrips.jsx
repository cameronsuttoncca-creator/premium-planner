// Step 246: the Travels pages as they were drawn for the Heirloom: the suitcase and the trips you've been on (401), the
// trip journal beside what was worth it (402), the passport (404) and the next trip day by day (412). The next trip
// itself (410) is JournalTrip.jsx. Everything on them comes from Travel; anything that opens a window tells the page.

import { useState } from 'react'
import { daysBetween, fromDateKey } from '../lib/dates'
import { hotelDates, scheduleDays, shortTimes } from '../lib/itinerary'
import { dayWords, fromTo, monthOf, passport, twoPages, viewOf } from '../lib/journalLast'
import { TRIP_STATUSES, placesSummary, travelYear, tripCostBar, tripCountdown } from '../lib/travel'
import { experienceChips, experienceTrips, filterExperiences, goBack, journal, logFigures, placeOf, whenLabel, whereLabel } from '../lib/travelLog'
import { tripSpent } from '../lib/tripSpending'
import { hasSpending, isIdea, label, money, pastFigures, plural, shownPlaces, tripDates, usd } from '../lib/tripText'
import { Scrap, Tape } from './BookParts'
import { RoundStamp, Spread } from './JournalMoney'
import { Countries, Regions, WorldContinents } from './PlaceParts'
import { LoggedPlaces } from './TravelLog'
import { IdeaRow, PastRow, PlanButton, TripRow } from './TripParts'

const VIEWS = {
  city: (
    <>
      <path fill="#42597a" d="M0 0H96V116H0Z" />
      <path d="M4 116V62h14v54ZM22 116V40h12v76ZM38 116V28l7-8 7 8v88ZM56 116V52h10v64ZM69 116V70h12v46Z" fill="#e9d9b4" />
      <path d="M0 96h96v20H0Z" fill="#54788a" />
    </>
  ),
  lake: (
    <>
      <path fill="#d8c08a" d="M0 0H96V116H0Z" />
      <circle cx="74" cy="42" r="8" fill="#fbe9c4" />
      <path d="M0 66 26 34 46 58 62 40 96 70V84H0Z" fill="#4f5f3a" />
      <path d="M0 78H96V116H0Z" fill="#54788a" />
      <path d="M36 96h26l-5 7H41ZM49 94V76l12 16Z" fill="#fbf0d8" />
    </>
  ),
  music: (
    <>
      <path fill="#7b2a25" d="M0 0H96V116H0Z" />
      <path d="M38 80V38l28-7v42" fill="none" stroke="#f0dcae" strokeWidth="5" />
      <ellipse cx="31" cy="80" rx="9" ry="7" fill="#f0dcae" />
      <ellipse cx="59" cy="72" rx="9" ry="7" fill="#f0dcae" />
    </>
  ),
  desert: (
    <>
      <path fill="#e2b27c" d="M0 0H96V116H0Z" />
      <circle cx="72" cy="38" r="9" fill="#fbe9c4" />
      <path d="M0 90C28 80 60 86 96 78V116H0Z" fill="#8f3f22" />
      <path d="M18 92C20 48 34 32 50 34S78 54 78 90H66C66 64 58 52 48 52S34 66 32 92Z" fill="#b0522c" />
    </>
  ),
  mountain: (
    <>
      <path fill="#e9b377" d="M0 0H96V116H0Z" />
      <circle cx="24" cy="42" r="8" fill="#fbe9c4" />
      <path d="M0 92 36 40 58 74 72 54 96 88V116H0Z" fill="#54667a" />
      <path d="m36 40 9 14-6 4-5-5-6 4-2-2Zm36 14 7 10-6 1-5-3-2-1Z" fill="#fbf0d8" />
      <path d="M0 98c26-12 56 4 96-10v28H0Z" fill="#4f5f3a" />
    </>
  ),
  beach: (
    <>
      <path fill="#a9c1c0" d="M0 0H96V116H0Z" />
      <path d="M0 66H96V92H0Z" fill="#54788a" />
      <path d="M0 88c22-9 42 4 60-2s26-4 36-6v36H0Z" fill="#e6cd97" />
      <path d="M50 100 58 54" stroke="#5a3a22" strokeWidth="2.6" />
      <path d="M30 60c4-18 24-26 40-20 12 5 18 16 17 27Z" fill="#b4553c" />
      <path d="M46 62c2-12 8-20 16-23 5 7 8 16 8 26Z" fill="#fbe9c4" />
    </>
  ),
}

/** A small drawing for a trip, picked by the words in its name and place. */
const Scene = ({ words, className = '' }) => (
  <svg className={`jt-scene ${className}`} viewBox="2 24 92 86" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    {VIEWS[viewOf(...words)]}
  </svg>
)

const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase()
const longName = (name) => (name.length > 22 ? 'is-longer' : name.length > 12 ? 'is-long' : '')

/* ---------- 401: the suitcase, and where you've been ---------- */

const STICKERS = 3

/** The trips to come: the next one is the label on the lid; the ones that are only ideas are stickers beside it. */
function Suitcase({ next, ideas, today, onOpen, onPlan, onNew }) {
  return (
    <section className="jt-case" aria-label="Packed next" data-testid="suitcase">
      <i className="jt-handle" aria-hidden="true" />
      <i className="jt-strap" aria-hidden="true" />
      <i className="jt-strap is-right" aria-hidden="true" />
      <button type="button" className="jt-label" onClick={next ? onOpen : onNew}>
        <span>
          <b className={longName(next?.name ?? '')}>{next ? next.name : 'Where to?'}</b>
          <span>{next ? tripDates(next) : 'No trip has dates yet.'}</span>
          {next?.destination.trim() && <small>{next.destination.trim()}</small>}
          <em>{next ? `${tripCountdown(next, today).label}. Open it, 410` : 'Add a trip'}</em>
        </span>
        <Scene words={next ? [next.name, next.destination] : ['mountain']} />
      </button>
      {ideas.length > 0 && (
        <div className="jt-stickers">
          {ideas.slice(0, STICKERS).map((t, i) => (
            <button key={t.id} type="button" className={`jt-sticker is-${i}`} onClick={() => onPlan(t)} data-testid="trip-card" aria-label={`Open trip plan for ${t.name}`}>
              <b>{t.name}</b>
              <small>{t.destination.trim() && !same(t.destination, t.name) ? t.destination.trim() : label(TRIP_STATUSES, t.status).toLowerCase()}</small>
            </button>
          ))}
        </div>
      )}
    </section>
  )
}

function TripMoney({ trip, spend }) {
  const bar = tripCostBar(trip)
  const { items, spent } = tripSpent(trip, spend.transactions)
  const rows = [
    ['Planned', bar.total > 0 && money(bar.total)],
    ['Budget', bar.budget !== null && money(bar.budget)],
    [bar.left < 0 ? 'Over' : 'Left to plan', bar.left !== null && bar.total > 0 && money(Math.abs(bar.left))],
    ['Spent so far', items.length > 0 && money(spent)],
  ].filter(([, v]) => v)
  if (!rows.length) return null
  return (
    <Scrap seed={33} className="jt-money" aria-label="Trip money">
      <h2>Trip money</h2>
      <dl>
        {rows.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
    </Scrap>
  )
}

/** One finished trip as a card with a picture; the words are what the trip journal says about it. */
function Been({ trip, at, spend, entry, onEdit, onPlan, onSpending }) {
  const { items, toCheck, spent, note, left } = pastFigures(trip, spend)
  const said = entry?.stops.map((s) => s.highlights || s.notes).find(Boolean) || trip.notes.trim()
  const cost = spent > 0 && `${money(spent)} ${note}`
  return (
    <article data-thing className={`jt-been is-${at % 3}`} data-testid="trip-card">
      <Tape tone={['is-blue', '', 'is-red'][at % 3]} />
      <Scene words={[trip.name, trip.destination]} />
      <div>
        <h3 className={longName(trip.name)}>
          <button type="button" className="trip-name" onClick={onEdit} aria-label={`Edit trip ${trip.name}`}>
            {trip.name}
          </button>
        </h3>
        <p>{[trip.startDate && tripDates(trip), trip.destination.trim() && !same(trip.destination, trip.name) && trip.destination.trim(), trip.companions.trim() && `with ${trip.companions.trim()}`].filter(Boolean).join(', ')}</p>
        {said && <p className="jm-pen">{said}</p>}
        <p className="jt-sum">
          {trip.status === 'cancelled' ? 'Cancelled' : [cost, left !== null && spent > 0 && (left < 0 ? `${money(-left)} over` : `${money(left)} under`), entry?.rating && `${entry.rating} of 10`].filter(Boolean).join(', ')}
        </p>
        {(trip.itinerary || items > 0 || toCheck > 0) && (
          <p className="jt-links">
            {trip.itinerary && <PlanButton trip={trip} onClick={onPlan} small />}
            {(items > 0 || toCheck > 0) && (
              <button type="button" className="text-button" onClick={onSpending} data-testid="been-spending">
                Spending{toCheck > 0 ? `, ${toCheck} to check` : ''}
              </button>
            )}
          </p>
        )}
      </div>
    </article>
  )
}

const CARDS = 3

export function TripsSpread({ travel, today, next, groups, spend, goals, on }) {
  const others = groups.upcoming.filter((t) => t.id !== next?.id)
  const ideas = others.filter((t) => isIdea(t, spend))
  const planned = others.filter((t) => !isIdea(t, spend))
  const entries = journal(travel.stops, travel.experiences)
  const year = travelYear(travel.trips, today)
  const past = [...groups.past.filter((t) => t.startDate), ...groups.past.filter((t) => !t.startDate)]
  return (
    <Spread
      className="jt-trips"
      left={
        <>
          <Suitcase next={next} ideas={ideas} today={today} onOpen={() => on.page('travel@next')} onPlan={on.plan} onNew={on.add} />
          <div className="jt-under">
            {next && <TripMoney trip={next} spend={spend} />}
            <p className="jt-tag" data-testid="passport-year">
              <b>{plural(year.completed, 'trip')}</b>
              <span>this year</span>
              {year.completed > 0 && year.spent > 0 && <span>{usd(year.spent)}</span>}
            </p>
          </div>
          {(planned.length > 0 || ideas.length > STICKERS) && (
            <section className="jt-others" aria-label="Other trips" data-testid="trips-upcoming">
              <h2>Other trips</h2>
              {planned.map((t) => (
                <TripRow key={t.id} trip={t} today={today} spend={spend} onEdit={() => on.edit(t)} onItinerary={() => on.plan(t)} />
              ))}
              {ideas.slice(STICKERS).map((t) => (
                <IdeaRow key={t.id} trip={t} onEdit={() => on.edit(t)} onItinerary={() => on.plan(t)} />
              ))}
            </section>
          )}
        </>
      }
      right={
        <>
          <h2 className="jt-title">
            Been there {past.length > 0 && <small>{plural(past.length, 'trip')}</small>}
          </h2>
          {past.length === 0 && <p className="jt-none">Trips you’ve finished are kept here, with what they cost and how they were.</p>}
          {past.slice(0, CARDS).map((t, i) => (
            <Been key={t.id} trip={t} at={i} spend={spend} entry={entries.find((e) => same(e.trip, t.name))} onEdit={() => on.edit(t)} onPlan={() => on.plan(t)} onSpending={() => on.spending(t.id)} />
          ))}
          {past.length > CARDS && (
            <ul className="been-list jt-more" aria-label="Earlier trips">
              {past.slice(CARDS).map((t) => (
                <PastRow key={t.id} trip={t} spend={spend} onEdit={() => on.edit(t)} onItinerary={() => on.plan(t)} onSpending={() => on.spending(t.id)} />
              ))}
            </ul>
          )}
          {goals}
        </>
      }
    />
  )
}

/* ---------- 402: the trip journal, and what was worth it ---------- */

function Stop({ stop, on }) {
  const place = placeOf(stop)
  const lines = [stop.highlights, stop.notes].filter(Boolean)
  return (
    <li data-testid="journal-stop">
      <p className="jt-stop">
        <button type="button" className="text-button" onClick={() => on.stop(stop)} aria-label={`Edit ${stop.city || stop.destination || stop.state || stop.country}`}>
          {stop.city || stop.destination || stop.state || stop.country}
        </button>
        {place && (
          <button type="button" className="text-button jt-place" onClick={() => on.place(place)} aria-label={`Open ${place.name}`}>
            {place.name}
          </button>
        )}
        {stop.rating !== null && <span>{stop.rating} of 10</span>}
      </p>
      {lines.map((t, i) => (
        <p key={i} className="jm-pen">
          {t}
        </p>
      ))}
      {stop.visitAgain === 'yes' && <p className="jm-pen is-red">Would go back.</p>}
    </li>
  )
}

function Entry({ entry, on }) {
  const tickets = entry.experiences.slice(0, 2)
  return (
    <article className="jt-entry" data-testid="journal-trip">
      <h2 className={longName(entry.trip)}>{entry.trip}</h2>
      <p className="jt-facts">{[entry.start.length === 10 ? tripDates({ startDate: entry.start, endDate: entry.end.length === 10 ? entry.end : null }) : monthOf(entry.start), ...entry.facts, entry.cost !== null && usd(entry.cost)].filter(Boolean).join(', ')}</p>
      <div className="jt-photo">
        <Tape tone="is-blue" />
        <Scene words={[entry.trip, ...entry.stops.flatMap((s) => [s.city, s.destination, s.state, s.country])]} />
        <p>{entry.rating === null ? monthOf(entry.start) || 'Undated' : `${entry.rating} of 10`}</p>
      </div>
      <ul className="jt-stops">
        {entry.stops.map((s) => (
          <Stop key={s.id} stop={s} on={on} />
        ))}
      </ul>
      {entry.experiences.length > 0 && (
        <div className="jt-tickets">
          {tickets.map((e, i) => (
            <button key={e.id} type="button" className={`jy-ticket is-${i}`} onClick={() => on.experience(e)} data-testid="journal-tag">
              <span>
                <b>{e.name}</b>
                <small>{[e.category, e.rating !== null && `${e.rating} of 10`].filter(Boolean).join(', ') || 'open'}</small>
              </span>
              <i aria-hidden="true">Admit</i>
            </button>
          ))}
          {entry.experiences.slice(2).map((e) => (
            <button key={e.id} type="button" className="log-tag" onClick={() => on.experience(e)} data-testid="journal-tag">
              {e.name}
              {e.favorite ? ' ★' : ''}
            </button>
          ))}
        </div>
      )}
      <button type="button" className="text-button" onClick={() => on.stop({ trip: entry.trip })}>
        + Add a stop
      </button>
    </article>
  )
}

/** Every trip in the log, by year, to turn to. */
function EveryTrip({ entries, shown, onPick }) {
  const years = [...new Set(entries.map((e) => e.year))]
  return (
    <nav className="jt-every" aria-label="Every trip" data-testid="journal-trips">
      {years.map((y) => (
        <p key={y || 'none'}>
          <b>{y || 'No date'}</b>
          {entries
            .filter((e) => e.year === y)
            .map((e) => (
              <button key={e.trip} type="button" aria-pressed={e === shown} onClick={() => onPick(e.trip)}>
                {e.trip}
              </button>
            ))}
        </p>
      ))}
    </nav>
  )
}

const WORTH = 12

function Worth({ experiences, on }) {
  const [chip, setChip] = useState('all')
  const [all, setAll] = useState(false)
  const list = filterExperiences(experiences, chip)
  const shown = all ? list : list.slice(0, WORTH)
  return (
    <Scrap seed={12} className="jt-worth" aria-label="Experiences">
      <h2>Worth the trip</h2>
      {experiences.length > 0 ? (
        <>
          <div className="jt-chips" role="group" aria-label="Show">
            {experienceChips(experiences).map((c) => (
              <button key={c.id} type="button" aria-pressed={chip === c.id} onClick={() => setChip(c.id)}>
                {c.label} {c.count}
              </button>
            ))}
          </div>
          <ul data-testid="experiences-table">
            {shown.map((e) => (
              <li key={e.id} data-testid="experience-row">
                <button type="button" className={`jt-heart ${e.favorite ? 'is-on' : ''}`} aria-pressed={e.favorite} aria-label={`Favourite: ${e.name}`} onClick={() => on.favorite(e)}>
                  <svg viewBox="0 0 24 22" aria-hidden="true">
                    <path d="M12 20.500C4 14.500 1.500 11 1.500 7A5.300 5.300 0 0 1 12 5.200 5.300 5.300 0 0 1 22.500 7c0 4-2.500 7.500-10.500 13.500Z" />
                  </svg>
                </button>
                <span className="jt-what">
                  <button type="button" className="text-button" onClick={() => on.experience(e)}>
                    {e.name}
                  </button>
                  <small>{[experienceTrips(e).join(', ') || whereLabel(e), whenLabel(e.date)].filter(Boolean).join(', ')}</small>
                </span>
                <span className="jt-kind">
                  {e.category}
                  {e.recommend === 'no' && <small>not recommended</small>}
                  {e.recommend === 'yes' && <small>recommended</small>}
                </span>
                {e.rating !== null && (
                  <b className="jm-pen" aria-label={`Rated ${e.rating} of 10`}>
                    {e.rating}
                  </b>
                )}
              </li>
            ))}
          </ul>
          {list.length > shown.length && (
            <button type="button" className="text-button" onClick={() => setAll(true)}>
              Show all {list.length}
            </button>
          )}
        </>
      ) : (
        <p data-testid="experiences-empty">Landmarks, meals, tours and moments worth remembering, each linked to a trip.</p>
      )}
    </Scrap>
  )
}

export function JournalSpread({ travel, on }) {
  const [picked, setPicked] = useState(null)
  const entries = journal(travel.stops, travel.experiences)
  const shown = entries.find((e) => e.trip === picked) ?? entries[0]
  const f = logFigures(travel.stops, travel.experiences)
  const back = goBack(travel.stops)
  return (
    <Spread
      className="jt-journal"
      left={
        shown ? (
          <>
            <Entry key={shown.trip} entry={shown} on={on} />
            {entries.length > 1 && <EveryTrip entries={entries} shown={shown} onPick={setPicked} />}
          </>
        ) : (
          <div className="jt-entry" data-testid="journal-empty">
            <h2>The first trip</h2>
            <p className="jm-pen">Each place you stopped, how you’d rate it, and what you did there.</p>
            <p>Log a past trip to start, or load your Travel Log file in Settings, under Import.</p>
            <button type="button" className="button button-primary" onClick={() => on.stop({})}>
              Log a past trip
            </button>
          </div>
        )
      }
      right={
        <>
          <Worth experiences={travel.experiences} on={on} />
          {entries.length > 0 && (
            <div className="jt-foot">
              {back.length > 0 && (
                <section className="jt-back" aria-label="Would go back" data-testid="log-go-back">
                  <h2>Would go back</h2>
                  <ul>
                    {back.map((s) => (
                      <li key={s.id}>
                        <span className="jm-pen">
                          {[s.city || s.destination, s.country === 'United States' ? s.state : s.country].filter(Boolean).join(', ')}
                          {s.visits > 1 ? `, ${s.visits} visits` : ''}
                        </span>
                        {s.rating !== null && <b>{s.rating}</b>}
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              <section className="jt-figures" aria-label="Travel figures" data-testid="log-figures">
                {f.rating !== null && <RoundStamp big={f.rating} small="average" />}
                <p>
                  <b data-testid="log-trips">{f.trips}</b> {f.trips === 1 ? 'trip' : 'trips'}
                  {f.since ? ` since ${f.since}` : ''}
                </p>
                <p>
                  <b>{f.places}</b> {f.places === 1 ? 'place' : 'places'} in {plural(f.countries, 'country', 'countries')}, {plural(f.states, 'state')}
                </p>
                {f.high > 0 && (
                  <p>
                    <b>{f.high}</b> rated 9 or 10
                  </p>
                )}
                {f.costTrips > 0 && (
                  <p>
                    <b>{usd(f.spent)}</b> on {plural(f.costTrips, 'trip')} with costs
                  </p>
                )}
              </section>
            </div>
          )}
        </>
      }
    />
  )
}

/* ---------- 404: the passport ---------- */

const INKS = ['#8f2c1f', '#2f5273', '#4c5429', '#6a3f6e', '#8a4d1f', '#235a54']
const SHAPES = {
  oval: { box: [236, 140], text: [118, 62, 196], draw: <><ellipse cx="118" cy="70" rx="114" ry="66" /><ellipse cx="118" cy="70" rx="104" ry="56" strokeWidth="1.2" /></> },
  box: { box: [210, 128], text: [105, 52, 166], draw: <><rect x="4" y="4" width="202" height="120" rx="9" /><rect x="11" y="11" width="188" height="106" rx="5" strokeWidth="1.2" /></> },
  peak: { box: [196, 180], text: [98, 114, 76], draw: <><path d="M98 6 190 172H6Z" /><path d="M98 24 175 163H21Z" strokeWidth="1.2" /></> },
  ring: { box: [184, 184], text: [92, 84, 130], draw: <><circle cx="92" cy="92" r="88" /><circle cx="92" cy="92" r="76" strokeWidth="1.3" /></> },
}

/** A long name on two lines, cut at the space nearest its middle. */
function inTwo(name) {
  if (name.length < 17 || !name.includes(' ')) return [name]
  const spaces = [...name.matchAll(/ /g)].map((m) => m.index)
  const cut = spaces.reduce((a, b) => (Math.abs(b - name.length / 2) < Math.abs(a - name.length / 2) ? b : a))
  return [name.slice(0, cut), name.slice(cut + 1)]
}

function Visa({ place, at, onOpen }) {
  const { box, text, draw } = SHAPES[place.shape]
  const [x, y, room] = text
  const fit = (s, size) => Math.min(size, room / (0.6 * Math.max(1, s.length)))
  const lines = [place.when, place.line].filter(Boolean)
  const names = inTwo(place.name)
  const top = y + (lines.length ? 0 : 14) - (names.length - 1) * 9
  return (
    <button type="button" className={`jt-visa is-${place.shape} is-${at % 5}`} onClick={() => onOpen({ kind: place.kind, name: place.name })} aria-label={['Open', place.name].join(' ') + (lines.length ? `: ${lines.join(', ')}` : '')} data-testid="travel-stamp">
      <svg viewBox={`0 0 ${box.join(' ')}`} fill="none" stroke={INKS[place.ink]} strokeWidth="2.6" aria-hidden="true">
        {draw}
        <g stroke="none" fill={INKS[place.ink]} textAnchor="middle">
          {names.map((t, i) => (
            <text key={t} x={x} y={top + i * 20} fontSize={fit(names.length > 1 ? names.reduce((a, b) => (a.length > b.length ? a : b)) : t, names.length > 1 ? 19 : 26)}>
              {t.toUpperCase()}
            </text>
          ))}
          {lines.map((t, i) => (
            <text key={i} x={x} y={top + names.length * 20 + 2 + i * 20} fontSize={Math.min(15, (place.shape === 'peak' ? 94 + i * 22 : room) / (0.6 * t.length))}>
              {t}
            </text>
          ))}
        </g>
      </svg>
    </button>
  )
}

const VISAS = 12

export function PlacesSpread({ travel, next, on }) {
  const [all, setAll] = useState(false)
  const { places, stops } = travel
  const s = placesSummary(places)
  const list = passport(places, stops)
  const shown = all ? list : list.slice(0, VISAS)
  return (
    <Spread
      className="jt-passport"
      left={
        <>
          <section className="jt-visas" data-rows data-of="stamps" aria-label="Stamps" data-testid="travel-stamps">
            {shown.map((p, i) => (
              <Visa key={`${p.kind}${p.name}`} place={p} at={i} onOpen={on.place} />
            ))}
            {(next || list.length === 0) && <p className="jt-slot jm-pen">{next ? `${next.name} goes here, ${fromDateKey(next.startDate).toLocaleDateString('en-US', { month: 'long' })}` : 'The first stamp goes here'}</p>}
          </section>
          {list.length > shown.length && (
            <button type="button" className="text-button" onClick={() => setAll(true)}>
              Show all {list.length} stamps
            </button>
          )}
        </>
      }
      right={
        <>
          <Scrap seed={27} className="jt-states" aria-label="States">
            <h2>
              States <small data-testid="stat-states">{s.states} of 50</small>
            </h2>
            <p>Press a state to mark it visited, or again to take it off.{stops.length > 0 ? ' A number is how often you stopped there; press it to open the place.' : ''}</p>
            <Regions places={places} stops={stops} actions={on.actions} onPlace={on.place} />
          </Scrap>
          <Countries places={places} stops={stops} actions={on.actions} onPlace={on.place} />
          <WorldContinents places={places} />
          <LoggedPlaces stops={stops} shown={shownPlaces(places)} onPlace={on.place} />
        </>
      }
    />
  )
}

/* ---------- 412: the next trip, day by day ---------- */

/** A flight as its boarding pass. */
function Pass({ flight, at }) {
  const ends = fromTo(flight.route)
  const cells = [
    ...(ends ? [['From', ends[0]], ['To', ends[1]]] : [['Flight', flight.route]]),
    ['Leaves', flight.depart],
    ['Lands', flight.arrive],
    ['Seat', flight.seat],
  ].filter(([, v]) => v)
  return (
    <section data-thing className={`jt-pass is-${at % 2}`} aria-label={`Flight: ${flight.route}`}>
      <p>
        <b>Boarding pass</b>
        <span>{[flight.date && fromDateKey(flight.date).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }), flight.reservation].filter(Boolean).join(', ')}</span>
      </p>
      <dl>
        {cells.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      <i aria-hidden="true" />
    </section>
  )
}

function Day({ day, at, start, onPlan }) {
  const d = fromDateKey(day.key)
  const items = day.items.filter((x) => x.text.trim())
  const n = start ? daysBetween(start, day.key) + 1 : 0
  return (
    <article className={`jt-day is-${at % 7}`} data-testid="trip-day" data-stays data-all="The rest of the day">
      <p>
        <span>{d.toLocaleDateString('en-US', { weekday: 'short' })}</span>
        <b>{d.getDate()}</b>
        <span>{d.toLocaleDateString('en-US', { month: 'short' })}</span>
      </p>
      <div>
        <h2>{n > 0 ? dayWords(n) : d.toLocaleDateString('en-US', { month: 'long', day: 'numeric' })}</h2>
        {items.length ? (
          <ul>
            {items.map((x) => (
              <li key={x.id}>
                <b>{shortTimes(x.time)}</b>
                <span>{x.text}</span>
              </li>
            ))}
          </ul>
        ) : (
          <button type="button" className="text-button" onClick={onPlan}>
            Plan this day
          </button>
        )}
      </div>
    </article>
  )
}

export function DaysSpread({ trip, spend, on }) {
  const plan = (part) => on.plan(trip, part)
  const days = scheduleDays(trip.itinerary, trip)
  const flights = (trip.itinerary?.flights ?? []).filter((f) => f.route.trim())
  const { nights } = hotelDates(trip.itinerary ?? {}, trip)
  const stay = trip.stay.trim()
  const [left, right] = twoPages(days, (d) => 2.1 + Math.max(1, d.items.filter((x) => x.text.trim()).length), flights.length * 4)
  const show = (list, from) => list.map((d, i) => <Day key={d.key} day={d} at={from + i} start={trip.startDate} onPlan={() => plan('schedule')} />)
  return (
    <Spread
      className="jt-days"
      data-all="More days"
      left={
        <>
          {flights.map((f, i) => (
            <Pass key={f.id ?? i} flight={f} at={i} />
          ))}
          {show(left, 0)}
        </>
      }
      right={
        <>
          {show(right, left.length)}
          <div className="jt-ends">
            <button type="button" className="jt-room" onClick={() => plan('hotel')}>
              <b>{stay || 'Where to sleep?'}</b>
              <small>{stay ? (nights > 0 ? plural(nights, 'night') : 'the hotel') : 'Add the hotel'}</small>
            </button>
            {trip.nextStep.trim() && <p className="jm-sticky is-yellow jm-pen">{trip.nextStep.trim()}</p>}
            <p className="jt-go">
              <button type="button" className="button button-primary" onClick={() => plan('schedule')}>
                Change the days
              </button>
              <button type="button" className="text-button" onClick={() => on.page('travel@next')}>
                The trip, 410
              </button>
              <button type="button" className="text-button" onClick={() => plan('costs')}>
                Trip costs
              </button>
              {hasSpending(trip, spend) && (
                <button type="button" className="text-button" onClick={() => on.spending(trip.id)}>
                  Spending
                </button>
              )}
            </p>
          </div>
        </>
      }
    />
  )
}

/** 410 and 412 before a trip has dates. */
export const NoTrip = ({ onNew }) => (
  <Spread
    className="jt-notrip"
    left={
      <Scrap seed={3} className="jt-worth" data-testid="no-trip">
        <h2>Nowhere yet</h2>
        <p>When a trip has dates, it fills these pages: the map, what to book, what it costs and every day of it.</p>
        <button type="button" className="button button-primary" onClick={onNew}>
          Add a trip
        </button>
      </Scrap>
    }
    right={null}
  />
)
