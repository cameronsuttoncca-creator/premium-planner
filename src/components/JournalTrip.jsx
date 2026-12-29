// The next trip as a scrapbook spread, in the Journal look on a computer (Step 240, concept 15). Everything on it comes
// from the trip plan, and each paper opens the plan at its own part. The map is a drawing, not a map of the place.

import { daysBetween, fromDateKey } from '../lib/dates'
import { firstFlight, hotelDates, planActivities, shortTimes } from '../lib/itinerary'
import { bookedChange, rulerMarks, torn, tripBookings, tripDay } from '../lib/journalTrip'
import { formatMoney } from '../lib/money'
import { TRIP_STATUSES, tripCostBar, tripCountdown, tripDays } from '../lib/travel'

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`
const day = (key, options) => fromDateKey(key).toLocaleDateString('en-US', options)

/** "January 15 to 19, 2027" */
function longDates({ startDate, endDate }) {
  const full = (k) => day(k, { month: 'long', day: 'numeric', year: 'numeric' })
  if (!endDate || endDate === startDate) return full(startDate)
  if (startDate.slice(0, 4) !== endDate.slice(0, 4)) return `${full(startDate)} to ${full(endDate)}`
  const start = day(startDate, { month: 'long', day: 'numeric' })
  return startDate.slice(0, 7) === endDate.slice(0, 7) ? `${start} to ${fromDateKey(endDate).getDate()}, ${endDate.slice(0, 4)}` : `${start} to ${full(endDate)}`
}

/** A piece of torn paper: a white edge under the paper itself. */
function Scrap({ seed, className = '', children, ...rest }) {
  return (
    <section className={`js-scrap ${className}`} style={{ '--torn': torn(seed), '--torn-edge': torn(seed + 50, 3) }} {...rest}>
      {children}
    </section>
  )
}

function DrawnMap() {
  const across = [0, 1, 2, 3, 4, 5, 6, 7, 8]
  return (
    <svg className="js-map-lines" viewBox="0 0 420 330" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <path d="M0 0H420V34C294 16 210 58 126 40S42 26 0 44Z" fill="#7d929c" opacity=".55" />
      <path d="M0 44C42 26 76 58 126 40S294 16 420 34" fill="none" stroke="#54707c" strokeWidth="1.5" />
      <g fill="none" stroke="#b08a5c">
        {across.map((i) => (
          <path key={i} d={`M${20 + i * 52} 44L${34 + i * 52} 330`} strokeWidth={i % 3 === 1 ? 2.4 : 1.2} />
        ))}
        {across.map((j) => (
          <path key={j} d={`M0 ${66 + j * 34}L420 ${54 + j * 34}`} strokeWidth={j % 3 === 1 ? 2.4 : 1.2} />
        ))}
      </g>
      <g fill="#8b8a5c" opacity=".75">
        {[1, 3, 5].flatMap((i) => [0, 2, 4].map((j) => <rect key={`${i}${j}`} x={i * 52 + 34 + j * 2} y={72 + j * 34 - i * 1.4} width="22" height="17" transform="rotate(-2)" />))}
      </g>
      <path d="M262 312C210 230 294 166 168 106" fill="none" stroke="#a63d2a" strokeWidth="3" strokeDasharray="7 6" strokeLinecap="round" />
      <path d="m159 97 18 18m0-18-18 18" stroke="#a63d2a" strokeWidth="4" strokeLinecap="round" />
    </svg>
  )
}

function Leaf() {
  return (
    <svg className="js-leaf" viewBox="0 0 100 205" aria-hidden="true">
      <path d="M50 200C50 140 48 70 52 6" fill="none" stroke="#454324" strokeWidth="2" />
      {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => {
        const y = 178 - i * 19
        const w = 36 - i * 2.6
        return (
          <path
            key={i}
            d={`M50 ${y}C${50 - w * 0.5} ${y - 4} ${50 - w} ${y - 14} ${44 - w} ${y - 30}C${50 - w * 0.4} ${y - 30} ${52 - w * 0.1} ${y - 18} 50 ${y}M50 ${y - 8}C${50 + w * 0.5} ${y - 12} ${50 + w} ${y - 22} ${56 + w} ${y - 38}C${50 + w * 0.4} ${y - 38} ${50 + w * 0.1} ${y - 26} 50 ${y - 8}`}
            fill="#6a6641"
            stroke="#454324"
            strokeWidth="1.3"
          />
        )
      })}
    </svg>
  )
}

/** The postage stamp, cancelled with the day you leave. */
function Postmark({ start }) {
  return (
    <div className="js-post" aria-hidden="true">
      <svg className="js-post-stamp" viewBox="0 0 96 116">
        <rect width="96" height="116" fill="#fdf8ec" />
        <rect x="7" y="7" width="82" height="102" fill="#5c5f3c" />
        <path d="M7 84C27 72 47 90 89 76V109H7Z" fill="#c9b27a" />
        <path d="M40 82 44 36h10l4 46Z" fill="#fdf3df" />
        <path d="M42.500 52h13l1 14H41.500Z" fill="#33251c" />
        <path d="m44 36 5-10 5 10Z" fill="#33251c" />
      </svg>
      {start && (
        <svg className="js-post-mark" viewBox="0 0 170 100" fill="none" stroke="#2c2420" strokeWidth="2">
          <circle cx="50" cy="50" r="42" />
          <circle cx="50" cy="50" r="30" />
          <path d="M92 34c14-8 26 8 40 0s22 4 30 0M94 48c14-8 26 8 40 0s22 4 30 0M92 62c14-8 26 8 40 0s22 4 30 0" />
          <text x="50" y="47" textAnchor="middle">{day(start, { month: 'short' }).toUpperCase()} {fromDateKey(start).getDate()}</text>
          <text x="50" y="62" textAnchor="middle">{start.slice(0, 4)}</text>
        </svg>
      )}
    </div>
  )
}

function Ruler({ bar }) {
  const whole = Math.max(bar.budget, bar.total)
  if (!(whole > 0)) return null
  const filled = (bar.total / whole) * 100
  const over = bar.total > bar.budget
  const usd = (n) => formatMoney(n, { whole: true })
  const says = `${formatMoney(bar.total)} planned of the ${formatMoney(bar.budget)} budget`
  return (
    <div className="js-budget" data-note="Trip budget">
      {/* Only on its note, where there is nothing else beside it. */}
      <div className="js-budget-says" aria-hidden="true">
        <b>Trip budget</b>
        <span>{says}</span>
      </div>
      <div className={`js-ruler ${over ? 'is-over' : ''}`} role="img" aria-label={says} data-testid="js-ruler">
        <i style={{ width: `${filled}%` }} />
        {rulerMarks(whole).map((n) => {
          const at = (n / whole) * 100
          return (
            <span key={n} className={`${n === 0 ? 'is-first' : ''} ${at < filled - 1 ? 'is-in' : ''}`} style={{ left: `${at}%` }}>
              {usd(n)}
            </span>
          )
        })}
        <span className={`is-last ${filled > 99 ? 'is-in' : ''}`}>{usd(whole)}</span>
        {over && <b style={{ left: `${(bar.budget / whole) * 100}%` }} title={`Budget ${formatMoney(bar.budget)}`} />}
      </div>
    </div>
  )
}

const ROWS = 6

/** `onPlan(part)` opens the trip plan at that part; `children` is what's really been spent, when there is any. */
export function TripScrapbook({ trip, today, onPlan, onEdit, onChange, children }) {
  const status = tripCountdown(trip, today)
  const until = daysBetween(today, trip.startDate)
  const days = tripDays(trip)
  const bar = tripCostBar(trip)
  const costs = bar.pieces.filter((p) => p.kind !== 'left')
  const { nights } = hotelDates(trip.itinerary ?? {}, trip)
  const bookings = tripBookings(trip)
  const left = bookings.filter((b) => !b.booked).length
  const first = tripDay(trip, today)
  const activities = planActivities(trip)
  const stay = trip.stay.trim()
  const facts = [
    ['travel', 'Getting there', [firstFlight(trip.itinerary), trip.transport.trim()].filter(Boolean).join(', ')],
    ['hotel', 'Hotel', stay && [stay, nights > 0 && plural(nights, 'night')].filter(Boolean).join(', ')],
    ['trip', 'Who’s going', trip.companions.trim()],
    ['trip', 'Next', trip.nextStep.trim()],
  ]
  const long = trip.name.length > 24 ? 'is-longer' : trip.name.length > 13 ? 'is-long' : ''
  return (
    <section className="js-spread" aria-label={`Next trip: ${trip.name}`} data-testid="trip-card">
      <div className="js-left">
        <Scrap seed={3} className="js-title" data-whole data-stays>
          <h1 className={long} data-testid="travel-subtitle">
            <span className="visually-hidden">Next trip: </span>
            {trip.name}
            <span className="visually-hidden">, {status.label.toLowerCase()}</span>
          </h1>
          <p>
            {longDates(trip)}
            <span className={`trip-status is-${trip.status}`}>{TRIP_STATUSES.find((s) => s.id === trip.status)?.label ?? trip.status}</span>
          </p>
        </Scrap>
        <div className="js-map-row" data-whole data-stays>
          <Scrap seed={7} className="js-map">
            <DrawnMap />
            <span className="js-pen is-here" title={stay || trip.destination}>{stay || trip.destination.trim() || 'here!'}</span>
          </Scrap>
          <div className="js-tag" data-testid="trip-countdown">
            <svg viewBox="0 0 80 60" aria-hidden="true">
              <path d="M6 58C4 30 30 6 74 4M10 60C10 36 40 20 78 16" />
            </svg>
            {until > 0 ? (
              <>
                <b>{until}</b>
                <span>{until === 1 ? 'day to go' : 'days to go'}</span>
              </>
            ) : (
              <b className="is-words">{status.label}</b>
            )}
            <small>
              {[days && plural(days, 'day'), days > 1 && plural(days - 1, 'night')].filter(Boolean).join(', ')}
              {trip.destination.trim() && <span>{trip.destination.trim()}</span>}
            </small>
          </div>
        </div>
        <div className="js-facts-row">
          <section className="js-card js-facts" aria-label="The plan" data-testid="trip-plan-facts">
            <dl>
              {facts.map(([part, name, value]) => (
                <div key={name}>
                  <dt>{name}</dt>
                  <dd>
                    {value || (
                      <button type="button" className="text-button" onClick={() => (name === 'Next' ? onEdit() : onPlan(part))} aria-label={`Add: ${name.toLowerCase()}`}>
                        Add
                      </button>
                    )}
                  </dd>
                </div>
              ))}
            </dl>
            <p>
              <button type="button" className="button button-primary trip-plan-button" onClick={() => onPlan()} aria-label={`${trip.itinerary ? 'Open' : 'Start'} trip plan for ${trip.name}`}>
                {trip.itinerary ? 'Open' : 'Start'} trip plan
              </button>
              <button type="button" className="text-button" onClick={onEdit} aria-label={`Edit trip ${trip.name}`}>
                Edit trip
              </button>
            </p>
          </section>
          <Postmark start={trip.startDate} />
        </div>
        <Leaf />
      </div>

      <div className="js-right">
        <Scrap seed={11} className="js-list" aria-label="Before we go">
          <h2>
            Before we go <small>{bookings.length ? (left ? `${left} to book` : 'all booked') : ''}</small>
          </h2>
          {bookings.length ? (
            <ul>
              {bookings.slice(0, ROWS).map((b) => (
                <li key={b.id} className={b.booked ? 'is-booked' : ''}>
                  <label>
                    <input type="checkbox" checked={b.booked} onChange={(e) => onChange(bookedChange(trip, b, e.target.checked))} aria-label={`${b.name} is booked`} />
                    <span>{b.name}</span>
                  </label>
                  <em>{b.booked ? 'booked' : 'to book'}</em>
                </li>
              ))}
            </ul>
          ) : (
            <p className="js-none">Nothing to book yet.</p>
          )}
          <button type="button" className="text-button" onClick={() => onPlan(bookings.length > ROWS && bookings[ROWS].field === 'excursions' ? 'activities' : 'costs')}>
            {bookings.length > ROWS ? `${bookings.length - ROWS} more in the trip plan` : 'Add something to book'}
          </button>
          <h2>{first ? first.title : 'Day by day'}</h2>
          {first ? (
            <ul>
              {first.items.slice(0, ROWS).map((x) => (
                <li key={x.id}>
                  <span title={x.text}>{x.text}</span>
                  <em>{shortTimes(x.time)}</em>
                </li>
              ))}
            </ul>
          ) : (
            <p className="js-none">No schedule yet.</p>
          )}
          <button type="button" className="text-button" onClick={() => onPlan('schedule')}>
            {first ? (first.items.length > ROWS ? `${first.items.length - ROWS} more that day` : 'All the days') : 'Plan the days'}
          </button>
        </Scrap>

        <div className="js-bits">
          {activities.slice(0, 2).map((x, i) => (
            <button key={x.id} type="button" className={`js-ticket is-${i}`} onClick={() => onPlan('activities')} aria-label={`${x.name.trim()}: open activities`}>
              <span className="js-ticket-in">
                <b>{x.name.trim()}</b>
                <small>{[x.day && day(x.day, { weekday: 'long' }), x.time.trim(), x.booked ? 'booked' : 'not booked'].filter(Boolean).join(', ')}</small>
              </span>
              <i aria-hidden="true">Admit</i>
            </button>
          ))}
          {activities.length === 0 && (
            <button type="button" className="js-ticket is-0 is-blank" onClick={() => onPlan('activities')}>
              <span className="js-ticket-in">
                <b>Something to do?</b>
                <small>Add an activity</small>
              </span>
              <i aria-hidden="true">Admit</i>
            </button>
          )}
          {activities.length > 2 && (
            <button type="button" className="text-button js-more" onClick={() => onPlan('activities')}>
              {activities.length === 3 ? '1 more activity' : `${activities.length - 2} more activities`}
            </button>
          )}
          <button type="button" className="js-receipt" onClick={() => onPlan('costs')} aria-label="Trip costs: open costs and budget" data-testid="trip-money">
            <b>Trip costs</b>
            {costs.slice(0, 5).map((c, i) => (
              <span key={`${c.label}-${i}`}>
                <span>{c.label}</span>
                <span>{c.amount.toFixed(2)}</span>
              </span>
            ))}
            {costs.length > 5 && (
              <span>
                <span>{costs.length - 5} more</span>
                <span>{costs.slice(5).reduce((n, c) => n + c.amount, 0).toFixed(2)}</span>
              </span>
            )}
            {costs.length === 0 && <span>No costs yet</span>}
            <span className="is-total">
              <span>So far</span>
              <span>{formatMoney(bar.total)}</span>
            </span>
            {bar.budget !== null && (
              <>
                <span>
                  <span>Budget</span>
                  <span>{formatMoney(bar.budget)}</span>
                </span>
                <span className={bar.left < 0 ? 'is-over' : 'is-left'}>
                  <span>{bar.left < 0 ? 'Over' : 'Left'}</span>
                  <span>{formatMoney(Math.abs(bar.left))}</span>
                </span>
              </>
            )}
          </button>
        </div>
        {bar.budget !== null && <Ruler bar={bar} />}
        {trip.notes.trim() && (
          <Scrap seed={21} className="js-notes" aria-label="Notes">
            <h2>Notes</h2>
            <p>{trip.notes.trim()}</p>
            <button type="button" className="text-button" onClick={() => onPlan('trip')}>
              Open notes
            </button>
          </Scrap>
        )}
        {children && <div className="js-card js-spent">{children}</div>}
      </div>
    </section>
  )
}
