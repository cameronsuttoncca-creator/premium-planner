// A trip day by day (Step 261; design A, "The day", picked from three). It opens on today: when to be back aboard,
// then what's next, with the map, the port guide, spending and the journal a tap away. Everything on it is saved with
// the trip and nothing on it needs the internet. A page of its own on a phone, a pop-up window on a computer.
// The rules (the ship's clock, when you're due aboard, tours that end too late) are in lib/voyage.js.

import { useEffect, useRef, useState } from 'react'
import { daysBetween, fromDateKey, todayKey } from '../lib/dates'
import { formatMoney, parseAmount } from '../lib/money'
import { makeId } from '../lib/tasks'
import { shrinkPicture } from '../lib/picture'
import { CHECKED, PORTS } from '../lib/ports'
import {
  MAX_PHOTO,
  PAID_WITH,
  RATINGS,
  SPEND_KINDS,
  aboardAt,
  dayPlan,
  dayState,
  dayTitle,
  hasStops,
  isAtSea,
  isUnderWay,
  newVoyage,
  openingDay,
  packingGroups,
  shipOffset,
  showLength,
  showTime,
  spentOn,
  starterPacking,
  voyageDays,
  withDay,
  withStop,
} from '../lib/voyage'
import { toPageTop } from '../lib/fitPages'
import { useBack } from '../hooks/useBack'
import { Modal } from './Modal'
import { PortMap } from './PortMap'

const dayName = (day, opts = { weekday: 'long', month: 'long', day: 'numeric' }) => fromDateKey(day).toLocaleDateString('en-US', opts)
const shortDay = (day) => dayName(day, { weekday: 'short', month: 'short', day: 'numeric' })

const Title = ({ page, children, ...rest }) =>
  page ? (
    <h1 className="vg-title" {...rest}>
      {children}
    </h1>
  ) : (
    <h2 className="vg-title" {...rest}>
      {children}
    </h2>
  )

export function TripDays({ trip, now, actions, onBack, asPage }) {
  const [picked, setPicked] = useState(null)
  const [part, setPart] = useState(null) // null | 'map' | 'guide' | 'spend' | 'journal' | 'packing' | 'ports'
  useBack(part !== null, () => setPart(null))
  const days = voyageDays(trip)
  const today = openingDay(trip, now)
  const day = days.includes(picked) ? picked : today
  const voyage = trip.voyage ?? newVoyage(trip)
  // Each screen starts at its top, on the page or in the pop-up.
  const box = useRef(null)
  useEffect(() => {
    if (asPage) toPageTop()
    else box.current?.closest('.modal')?.scrollTo(0, 0)
  }, [part, day, asPage])
  const save = (next) => actions.editTrip(trip.id, { voyage: next })
  const on = { trip, voyage, day, now, save, open: setPart, days }
  const Part = { map: MapPart, guide: GuidePart, spend: SpendPart, journal: JournalPart, packing: PackingPart, ports: PortsPart }[part]
  const body = !day ? (
    <p className="vg-empty">Give the trip its dates in the trip plan, and its days show here.</p>
  ) : Part ? (
    <Part {...on} page={asPage} />
  ) : (
    <DayPart {...on} page={asPage} onDay={setPicked} today={today} />
  )
  const back = part ? (
    <button type="button" className="text-button" onClick={() => setPart(null)}>
      ‹ {dayTitle(trip, day)}
    </button>
  ) : asPage ? (
    <button type="button" className="text-button" onClick={onBack}>
      ‹ Travel
    </button>
  ) : null
  const inner = (
    <div className="vg" ref={box} data-testid="trip-days">
      {(back || (day && !part)) && (
        <div className="vg-top">
          {back ?? <span />}
          {day && !part && (
            <span className="vg-dayof">
              <button type="button" className="vg-round" onClick={() => setPicked(days[days.indexOf(day) - 1])} disabled={day === days[0]} aria-label="The day before">
                ‹
              </button>
              Day {days.indexOf(day) + 1} of {days.length}
              <button type="button" className="vg-round" onClick={() => setPicked(days[days.indexOf(day) + 1])} disabled={day === days.at(-1)} aria-label="The day after">
                ›
              </button>
            </span>
          )}
        </div>
      )}
      {body}
    </div>
  )
  if (asPage) return <div className="view travel-view vg-page">{inner}</div>
  return (
    <Modal title={trip.name} onClose={onBack} width={500} sheet={false} labelledBy="trip-days-title">
      {inner}
    </Modal>
  )
}

// ---------- The day ----------

function DayPart({ trip, voyage, day, now, save, open, page, onDay, today, days }) {
  const s = dayState(trip, day, now)
  const plan = dayPlan(trip, day, now)
  const nextUp = s.isToday ? plan.find((r) => !r.past) : null
  const wait = daysBetween(todayKey(now), days[0])
  const packed = voyage.packing.filter((p) => p.done).length
  return (
    <>
      <Title page={page}>{s.place}</Title>
      <p className="vg-sub" data-testid="day-date">
        {[dayName(day), s.port?.country].filter(Boolean).join(', ')}
      </p>
      {wait > 0 && (
        <p className="vg-sub">{wait === 1 ? 'You leave tomorrow' : `${wait} days to go`}</p>
      )}
      <Aboard s={s} trip={trip} now={now} voyage={voyage} onClock={(clock) => save({ ...voyage, clock, clockOk: day })} first={day === days[0] || !days.some((d) => d < day && voyage.stops[d]?.leave)} />
      <div className="vg-tiles">
        {s.port && (
          <button type="button" onClick={() => open('map')}>
            Map
          </button>
        )}
        {s.stop?.place && !isAtSea(s.stop) && (
          <button type="button" onClick={() => open('guide')}>
            Guide
          </button>
        )}
        <button type="button" onClick={() => open('spend')}>
          Spend
        </button>
        <button type="button" onClick={() => open('journal')}>
          Journal
        </button>
      </div>
      {!hasStops(trip) && (
        <button type="button" className="vg-line" onClick={() => open('ports')}>
          <span>
            <b>On a ship?</b> Add its ports and times
          </span>
          <span aria-hidden="true">›</span>
        </button>
      )}
      {plan.length > 0 ? (
        <ol className="vg-plan" data-testid="day-plan">
          {plan.map((r) => (
            <li key={r.id} className={`${r.past ? 'is-past' : ''} ${r === nextUp ? 'is-next' : ''}`}>
              <span className="vg-time">{r.time}</span>
              <div>
                <b>{r.title}</b>
                {r.sub && <span className="vg-row-sub">{r.sub}</span>}
                {r.warning && (
                  <p className={`vg-warn is-${r.warning}`}>
                    {r.warning === 'late'
                      ? `Runs until about ${showTime(r.ends)}, after you’re due aboard. Ask the excursion desk.`
                      : `Ends about ${showTime(r.ends)}, close to when you’re due aboard. Head straight back.`}
                  </p>
                )}
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <p className="vg-empty">Nothing planned. Add activities and a schedule in the trip plan.</p>
      )}
      {s.stop?.notes && <p className="vg-notes">{s.stop.notes}</p>}
      <button type="button" className="vg-line" onClick={() => open('packing')}>
        <span>Packing</span>
        <span className="vg-line-end">{voyage.packing.length ? `${packed} of ${voyage.packing.length} packed` : 'Start a list'} ›</span>
      </button>
      {hasStops(trip) && (
        <button type="button" className="vg-line" onClick={() => open('ports')}>
          <span>Ports and times</span>
          <span className="vg-line-end">{voyage.ship || 'Change'} ›</span>
        </button>
      )}
      {day !== today && isUnderWay(trip, now) && (
        <button type="button" className="vg-line" onClick={() => onDay(null)}>
          <span>Back to today</span>
          <span aria-hidden="true">›</span>
        </button>
      )}
    </>
  )
}

/** The navy card: when to be aboard, or where the ship is going next. */
function Aboard({ s, trip, voyage, now, onClock, first }) {
  const [setting, setSetting] = useState(false)
  if (!s.stop?.place && s.aboard === null) return null
  const shipClock = shipOffset(voyage, now)
  const apart = Math.abs(s.portAhead)
  const clock = s.isToday && (
    <>
      <p className="vg-dim">
        Ship time now {showTime(s.shipMinutes)}{' '}
        <button type="button" className="vg-link" onClick={() => setSetting(!setting)} aria-expanded={setting}>
          Set the clock
        </button>
      </p>
      {s.askClock && !setting && (
        <div className="vg-ask" data-testid="ask-clock">
          <p>
            Clocks ashore in {s.port.name} are {apart === 60 ? 'an hour' : showLength(apart)} {s.portAhead > 0 ? 'ahead of' : 'behind'} that. Look at a clock on the ship. Which time does it show?
          </p>
          <div>
            <button type="button" className="vg-pill" onClick={() => onClock(shipClock)}>
              {showTime(s.shipMinutes)}
            </button>
            <button type="button" className="vg-pill" onClick={() => onClock(shipClock + s.portAhead)}>
              {showTime(s.shipMinutes + s.portAhead)}
            </button>
          </div>
        </div>
      )}
      {setting && (
        <div className="vg-ask">
          <p>Make this match a clock on the ship. Your phone may change by itself in port; this doesn’t.</p>
          <div>
            <button type="button" className="vg-pill" onClick={() => onClock(shipClock - 60)}>
              1 hour earlier
            </button>
            <button type="button" className="vg-pill" onClick={() => onClock(shipClock + 60)}>
              1 hour later
            </button>
            <button type="button" className="vg-pill" onClick={() => (onClock(shipClock), setSetting(false))}>
              Done
            </button>
          </div>
        </div>
      )}
    </>
  )
  if (s.aboard !== null) {
    const gone = s.isToday && s.leave !== null && s.shipMinutes >= s.leave
    const late = s.left !== null && s.left <= 0 && !gone
    return (
      <section className={`vg-card ${late ? 'is-late' : ''}`} aria-label="When to be aboard" data-testid="aboard-card">
        <p>{gone ? 'The ship left at' : first ? 'Be aboard by' : 'Be back aboard by'}</p>
        <p className="vg-big">{showTime(gone ? s.leave : s.aboard)}</p>
        {s.left !== null && !gone && (
          <p>
            <span data-testid="aboard-left">{late ? 'You’re due aboard now.' : `${showLength(s.left)} from now${s.askClock && s.portAhead > 0 ? ', to be safe' : ''}.`}</span>
            {s.leave !== null && <span className="vg-dim"> The ship leaves at {showTime(s.leave)}.</span>}
          </p>
        )}
        {s.left === null && s.leave !== null && <p className="vg-dim">Ship time. The ship leaves at {showTime(s.leave)}.</p>}
        {clock}
      </section>
    )
  }
  if (!isAtSea(s.stop) && s.arrive === null) return null
  if (isAtSea(s.stop))
    return (
      <section className="vg-card" aria-label="Next port" data-testid="aboard-card">
        <p>{s.next ? 'Next port' : 'Last stop'}</p>
        <p className="vg-big is-words">{s.next ? dayTitle(trip, s.next.day) : s.place}</p>
        {s.next && (
          <p className="vg-dim">
            {dayName(s.next.day, { weekday: 'long' })}
            {s.next.stop.arrive && ` from ${showTime(s.next.stop.arrive)}`}
          </p>
        )}
        {clock}
      </section>
    )
  return (
    <section className="vg-card" aria-label="Arriving" data-testid="aboard-card">
      <p>{s.isToday && s.shipMinutes >= s.arrive ? 'The ship got in at' : 'The ship gets in at'}</p>
      <p className="vg-big">{showTime(s.arrive)}</p>
      {clock}
    </section>
  )
}

// ---------- Map and guide ----------

function MapPart({ trip, voyage, day, now, page }) {
  const s = dayState(trip, day, now)
  if (!s.port) return <p className="vg-empty">There’s no saved map for this day.</p>
  return (
    <>
      <div className="vg-head">
        <Title page={page}>{s.port.name}</Title>
        {s.aboard !== null && (
          <p className="vg-head-side">
            Aboard by <b>{showTime(aboardAt(voyage.stops[day]))}</b>
          </p>
        )}
      </div>
      <PortMap port={s.port} tall />
    </>
  )
}

function GuidePart({ trip, voyage, day, now, save, page, open }) {
  const { port, place, portAhead } = dayState(trip, day, now)
  const apart = Math.abs(portAhead)
  return (
    <>
      <Title page={page}>{place}</Title>
      {port ? (
        <>
          <h3 className="vg-h">Good to know</h3>
          <dl className="vg-facts" data-testid="port-guide">
            <dt>Clock</dt>
            <dd>
              {portAhead === 0 ? 'Same as the ship’s.' : `${apart === 60 ? 'An hour' : showLength(apart)} ${portAhead > 0 ? 'ahead of' : 'behind'} the ship’s. Go by the ship’s clock.`}
            </dd>
            {port.about.map(([label, text]) => (
              <Fact key={label} label={label} text={text} />
            ))}
          </dl>
          <button type="button" className="vg-line" onClick={() => open('map')}>
            <span>Open the map</span>
            <span aria-hidden="true">›</span>
          </button>
        </>
      ) : (
        <p className="vg-empty">There’s no guide for {place} yet. Keep what you need below.</p>
      )}
      <label className="field vg-field">
        <span className="field-label">Your notes for this stop</span>
        <textarea rows={4} maxLength={2000} value={voyage.stops[day]?.notes ?? ''} placeholder="Where the tour meets, the port agent’s phone number…" onChange={(e) => save(withStop(voyage, day, { notes: e.target.value }))} />
      </label>
      {port && (
        <p className="vg-credit">
          Checked {CHECKED}. From{' '}
          {port.sources.map((x, i) => (
            <span key={x.link}>
              {i > 0 && ', '}
              <a href={x.link} target="_blank" rel="noreferrer">
                {x.name}
              </a>
            </span>
          ))}
          . Prices and rules change, and the ship’s crew have the last word.
        </p>
      )}
    </>
  )
}
const Fact = ({ label, text }) => (
  <>
    <dt>{label}</dt>
    <dd>{text}</dd>
  </>
)

// ---------- Spending ----------

function SpendPart({ voyage, day, save, page, days }) {
  const [amount, setAmount] = useState('')
  const [what, setWhat] = useState('')
  const [kind, setKind] = useState(SPEND_KINDS[0])
  const [paid, setPaid] = useState(PAID_WITH[0])
  const [error, setError] = useState('')
  const [removing, setRemoving] = useState(null)
  const total = spentOn(voyage)
  const over = voyage.money !== null && total > voyage.money
  const add = (e) => {
    e.preventDefault()
    const n = parseAmount(amount)
    if (!n) return setError('Type an amount, like 18.50.')
    save({ ...voyage, spending: [...voyage.spending, { id: makeId(), day, amount: n, kind, paid, what: what.trim() }] })
    setAmount('')
    setWhat('')
    setError('')
  }
  const spentDays = days.filter((d) => voyage.spending.some((x) => x.day === d)).sort((a, b) => (b === day) - (a === day) || (a < b ? 1 : -1))
  return (
    <>
      <Title page={page} data-testid="spend-total">
        {formatMoney(total)}
        {voyage.money !== null && ` of ${formatMoney(voyage.money, { whole: true })}`}
      </Title>
      <p className={`vg-sub ${over ? 'is-over' : ''}`}>{voyage.money === null ? 'Spent on the trip so far' : over ? `${formatMoney(total - voyage.money)} over your spending money` : `${formatMoney(voyage.money - total)} of your spending money left`}</p>
      <form className="vg-panel" onSubmit={add}>
        <label className="vg-amount">
          <span>Amount</span>
          <span className="vg-amount-box">
            $
            <input type="text" inputMode="decimal" value={amount} onChange={(e) => (setAmount(e.target.value), setError(''))} placeholder="0.00" aria-invalid={Boolean(error)} aria-describedby={error ? 'spend-error' : undefined} />
          </span>
        </label>
        {error && (
          <p className="field-error" role="alert" id="spend-error">
            {error}
          </p>
        )}
        <Pills label="Kind" options={SPEND_KINDS} value={kind} onPick={setKind} />
        <Pills label="Paid with" options={PAID_WITH} value={paid} onPick={setPaid} />
        <label className="field vg-field">
          <span className="field-label">What it was (optional)</span>
          <input type="text" value={what} maxLength={100} onChange={(e) => setWhat(e.target.value)} />
        </label>
        <button type="submit" className="vg-gold">
          Add to {shortDay(day)}
        </button>
      </form>
      {spentDays.map((d) => (
        <section key={d} data-testid="spend-day">
          <h3 className="vg-h">
            {shortDay(d)} <span>{formatMoney(spentOn(voyage, d))}</span>
          </h3>
          <ul className="vg-list">
            {voyage.spending
              .filter((x) => x.day === d)
              .map((x) => (
                <li key={x.id}>
                  <span>
                    <b>{x.what || x.kind}</b>
                    <span className="vg-row-sub">{[x.what && x.kind, x.paid].filter(Boolean).join(', ')}</span>
                  </span>
                  <span className="vg-list-end">
                    {formatMoney(x.amount)}
                    {removing === x.id ? (
                      <button type="button" className="vg-pill" onClick={() => save({ ...voyage, spending: voyage.spending.filter((y) => y.id !== x.id) })}>
                        Remove
                      </button>
                    ) : (
                      <button type="button" className="vg-round" onClick={() => setRemoving(x.id)} aria-label={`Remove ${x.what || x.kind}, ${formatMoney(x.amount)}`}>
                        ×
                      </button>
                    )}
                  </span>
                </li>
              ))}
          </ul>
        </section>
      ))}
      <p className="vg-credit">This is a running count for the trip. It isn’t added to Transactions, so card charges and the ship’s final bill aren’t counted twice.</p>
    </>
  )
}

function Pills({ label, options, value, onPick, none = false }) {
  return (
    <div className="vg-pills" role="group" aria-label={label}>
      <span>{label}</span>
      <div>
        {options.map((o) => (
          <button key={o} type="button" className="vg-pill" aria-pressed={value === o} onClick={() => onPick(none && value === o ? '' : o)}>
            {o}
          </button>
        ))}
      </div>
    </div>
  )
}

// ---------- Journal ----------

function JournalPart({ trip, voyage, day, save, page }) {
  const d = voyage.journal[day] ?? { text: '', rating: '', photo: '' }
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const latest = useRef(voyage)
  latest.current = voyage
  const pick = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = '' // so the same photo can be picked again
    if (!file) return
    setBusy(true)
    setError('')
    try {
      let photo = ''
      for (const size of [900, 640, 420]) {
        photo = await shrinkPicture(file, size)
        if (photo.length < MAX_PHOTO) break
      }
      save(withDay(latest.current, day, { photo }))
    } catch {
      setError('That photo couldn’t be read. Try another one.')
    }
    setBusy(false)
  }
  return (
    <>
      <Title page={page}>{dayName(day, { weekday: 'long' })}</Title>
      <p className="vg-sub">{[dayTitle(trip, day), dayName(day, { month: 'long', day: 'numeric' })].join(', ')}</p>
      {d.photo && <img className="vg-photo" src={d.photo} alt={`Your photo from ${dayName(day)}`} data-testid="day-photo" />}
      <div className="vg-photo-tools">
        <label className="vg-pill">
          {busy ? 'Adding…' : d.photo ? 'Change the photo' : 'Add a photo'}
          <input type="file" accept="image/*" className="visually-hidden" onChange={pick} disabled={busy} />
        </label>
        {d.photo && (
          <button type="button" className="vg-pill" onClick={() => save(withDay(voyage, day, { photo: '' }))}>
            Take it off
          </button>
        )}
      </div>
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
      <label className="vg-write">
        <span className="visually-hidden">What happened</span>
        <textarea rows={7} maxLength={4000} value={d.text} placeholder="What do you want to remember about today?" onChange={(e) => save(withDay(voyage, day, { text: e.target.value }))} />
      </label>
      <Pills label="How was it?" options={RATINGS} value={d.rating} onPick={(rating) => save(withDay(voyage, day, { rating }))} none />
      <p className="vg-credit">Saved as you type. The photo is a small copy, so keep the original in your phone. When you mark the trip completed, your days can go into the Travel Log.</p>
    </>
  )
}

// ---------- Packing ----------

function PackingPart({ voyage, save, page }) {
  const [typed, setTyped] = useState('')
  const groups = packingGroups(voyage)
  const [picked, setPicked] = useState(null)
  const group = groups.some((g) => g.name === picked) ? picked : (groups[0]?.name ?? 'Everything else')
  const [editing, setEditing] = useState(false)
  const set = (packing) => save({ ...voyage, packing })
  const add = (e) => {
    e.preventDefault()
    if (!typed.trim()) return
    set([...voyage.packing, { id: makeId(), group, text: typed.trim(), done: false }])
    setTyped('')
  }
  return (
    <>
      <div className="vg-head">
        <Title page={page}>Packing</Title>
        {groups.length > 0 && (
          <button type="button" className="text-button" onClick={() => setEditing(!editing)}>
            {editing ? 'Done' : 'Edit list'}
          </button>
        )}
      </div>
      <p className="vg-sub" data-testid="packed">
        {voyage.packing.length ? `${voyage.packing.filter((p) => p.done).length} of ${voyage.packing.length} packed` : 'No list yet.'}
      </p>
      {groups.length === 0 && (
        <button type="button" className="vg-gold" onClick={() => set(starterPacking())}>
          Start with a cruise list
        </button>
      )}
      {groups.map((g) => (
        <section key={g.name}>
          <h3 className="vg-h">{g.name}</h3>
          <ul className="vg-list">
            {g.items.map((p) => (
              <li key={p.id}>
                <label className={`vg-check ${p.done ? 'is-done' : ''}`}>
                  <input type="checkbox" checked={p.done} onChange={() => set(voyage.packing.map((x) => (x.id === p.id ? { ...x, done: !x.done } : x)))} />
                  {p.text}
                </label>
                {editing && (
                  <button type="button" className="vg-round" onClick={() => set(voyage.packing.filter((x) => x.id !== p.id))} aria-label={`Remove ${p.text}`}>
                    ×
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      ))}
      <form className="vg-panel" onSubmit={add}>
        <label className="field vg-field">
          <span className="field-label">Add something</span>
          <input type="text" value={typed} maxLength={200} onChange={(e) => setTyped(e.target.value)} />
        </label>
        {groups.length > 1 && <Pills label="Under" options={groups.map((g) => g.name)} value={group} onPick={setPicked} />}
        <button type="submit" className="vg-gold" disabled={!typed.trim()}>
          Add
        </button>
      </form>
    </>
  )
}

// ---------- Ports and times ----------

function PortsPart({ voyage, save, days, page }) {
  const [money, setMoney] = useState(voyage.money === null ? '' : String(voyage.money))
  const bad = Number.isNaN(parseAmount(money))
  return (
    <>
      <Title page={page}>Ports and times</Title>
      <p className="vg-sub">From your cruise documents, in ship time. Leave a day empty if you’re not on the ship.</p>
      <div className="vg-panel">
        <label className="field vg-field">
          <span className="field-label">Ship</span>
          <input type="text" value={voyage.ship} maxLength={200} onChange={(e) => save({ ...voyage, ship: e.target.value })} />
        </label>
        <label className="field vg-field">
          <span className="field-label">Spending money for the trip</span>
          <input
            type="text"
            inputMode="decimal"
            value={money}
            placeholder="$0"
            aria-invalid={bad}
            onChange={(e) => {
              setMoney(e.target.value)
              const n = parseAmount(e.target.value)
              if (!Number.isNaN(n)) save({ ...voyage, money: n })
            }}
          />
        </label>
        {bad && (
          <p className="field-error" role="alert">
            Type an amount, like 300.
          </p>
        )}
      </div>
      <datalist id="vg-ports">
        <option value="At sea" />
        {PORTS.map((p) => (
          <option key={p.id} value={`${p.name}, ${p.country}`} />
        ))}
      </datalist>
      {days.map((d) => {
        const s = voyage.stops[d]
        const time = (field, label) => (
          <label className="field">
            <span className="field-label">{label}</span>
            <input type="time" value={s?.[field] ?? ''} onChange={(e) => save(withStop(voyage, d, { [field]: e.target.value }))} />
          </label>
        )
        return (
          <fieldset key={d} className="vg-panel vg-stop" data-testid="stop-row">
            <legend>{shortDay(d)}</legend>
            <label className="field vg-field">
              <span className="field-label">Place</span>
              <input type="text" list="vg-ports" value={s?.place ?? ''} maxLength={200} placeholder="A port, or At sea" onChange={(e) => save(withStop(voyage, d, { place: e.target.value }))} />
            </label>
            {!isAtSea(s) && (
              <div className="vg-times">
                {time('arrive', 'Arrives')}
                {time('leave', 'Leaves')}
                {time('aboard', 'Be aboard by')}
              </div>
            )}
            {s?.leave && !s.aboard && <p className="vg-credit">With no time of your own, that’s an hour before it leaves: {showTime(aboardAt(s))}.</p>}
          </fieldset>
        )
      })}
    </>
  )
}
