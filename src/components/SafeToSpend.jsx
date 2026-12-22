// Safe to spend (Step 182): the answer in the title, a line for the next five weeks, how the figure
// is worked out line by line, and what to count. The sums are in src/lib/safeToSpend.js.
// Step 183: for paying cards in full. The title says how much more can go on your cards, you can
// update just your cards here, and a list shows what each paycheck covers and what none does.

import { useEffect, useRef, useState } from 'react'
import { niceTicks, short } from '../lib/chart'
import { daysBetween, formatLongDate, fromDateKey, todayKey } from '../lib/dates'
import { formatMoney } from '../lib/money'
import { cashAccounts, DAYS_AHEAD, ROUGH_AFTER_DAYS } from '../lib/safeToSpend'
import { ArrowIcon } from './Icons'

const whole = (n) => formatMoney(Math.floor(n), { whole: true })
const money = (n) => `${n < 0 ? '−' : ''}${formatMoney(Math.abs(n))}`
const signed = (n) => `${n < 0 ? '−' : '+'}${formatMoney(Math.abs(n))}`
const dayText = (key) => fromDateKey(key).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
const shortDay = (key) => fromDateKey(key).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
const days = (n) => `${n} day${n === 1 ? '' : 's'}`

/** One line for Home, the Wealth overview and the phone: "Safe to spend until Fri, Jan 2 · $430". */
export function SafeLine({ safe, onNavigate, className = '' }) {
  if (!safe?.ready) return null
  return (
    <button type="button" className={`ss-line ${safe.short ? 'is-short' : ''} ${className}`} onClick={() => onNavigate('safe')} data-testid="safe-line">
      <span className="ss-line-what">
        <b>Safe to spend</b>{' '}
        <span className="ss-line-note">
          {safe.needDays ? 'Add your card due days' : safe.short ? `Cash may run out ${dayText(safe.short.date)}` : safe.until ? `until ${dayText(safe.until)}` : 'for the next five weeks'}
          {safe.rough && ' · rough'}
        </span>
      </span>
      {!safe.needDays && <span className="ss-line-value">{whole(safe.safe)}</span>}
      <ArrowIcon size={12} />
    </button>
  )
}

/** Cash at the end of each day, as steps. Hover, tap or use the arrow keys to read a day. */
function CashLine({ safe }) {
  const wrap = useRef(null)
  const [width, setWidth] = useState(700)
  const [active, setActive] = useState(null)
  useEffect(() => {
    const el = wrap.current
    if (!el || typeof ResizeObserver === 'undefined') return undefined
    const ro = new ResizeObserver(([entry]) => setWidth(Math.max(260, Math.floor(entry.contentRect.width))))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const { points, low, until } = safe
  const H = 230
  const PAD = { top: 26, right: 16, bottom: 28, left: 48 }
  const values = points.map((p) => p.balance)
  const ticks = niceTicks(Math.min(0, ...values), Math.max(1, ...values))
  const [yMin, yMax] = [ticks[0], ticks.at(-1)]
  const last = points.length - 1
  const plotW = width - PAD.left - PAD.right
  const plotH = H - PAD.top - PAD.bottom
  const x = (i) => PAD.left + (i / last) * plotW
  const y = (v) => PAD.top + ((yMax - v) / (yMax - yMin || 1)) * plotH
  const line = points.map((p, i) => (i ? `H${x(i)} V${y(p.balance)}` : `M${x(0)},${y(p.balance)}`)).join(' ')
  const lowAt = points.findIndex((p) => p.date === low.date)
  const lowRoom = x(lowAt) - PAD.left > 105
  const payAt = until ? points.findIndex((p) => p.date === until) : -1
  const shown = active == null ? null : points[active]
  const onDay = shown ? safe.events.filter((e) => e.date === shown.date) : []
  const pick = (clientX) => {
    const px = clientX - wrap.current.getBoundingClientRect().left
    setActive(Math.max(0, Math.min(last, Math.round(((px - PAD.left) / plotW) * last))))
  }
  const onKey = (e) => {
    if (e.key === 'ArrowLeft') setActive((a) => Math.max(0, (a ?? 0) - 1))
    else if (e.key === 'ArrowRight') setActive((a) => Math.min(last, (a ?? -1) + 1))
    else if (e.key === 'Escape') setActive(null)
    else return
    e.preventDefault()
  }
  const anchor = (px) => (px < PAD.left + 70 ? 'start' : px > width - 90 ? 'end' : 'middle')
  return (
    <div className="ss-chart" data-testid="safe-chart">
      <div ref={wrap}>
        <svg
          width="100%"
          height={H}
          viewBox={`0 0 ${width} ${H}`}
          role="img"
          aria-label={`Cash left over the next ${DAYS_AHEAD} days. Lowest: ${money(low.balance)} on ${dayText(low.date)}.`}
          tabIndex={0}
          onKeyDown={onKey}
          onFocus={() => setActive((a) => a ?? lowAt)}
          onBlur={() => setActive(null)}
          onPointerMove={(e) => pick(e.clientX)}
          onPointerDown={(e) => pick(e.clientX)}
          onPointerLeave={(e) => e.pointerType === 'mouse' && setActive(null)}
        >
          {ticks.map((t) => (
            <g key={t}>
              <line className={`chart-grid ${t === 0 ? 'ss-zero' : ''}`} x1={PAD.left} x2={PAD.left + plotW} y1={y(t)} y2={y(t)} />
              <text className="chart-axis" x={PAD.left - 8} y={y(t)} dy="0.35em" textAnchor="end">
                {short(t)}
              </text>
            </g>
          ))}
          {points.map((p, i) =>
            i % 7 === 0 ? (
              <text key={p.date} className="chart-axis" x={x(i)} y={H - 8} textAnchor={i === 0 ? 'start' : i === last ? 'end' : 'middle'}>
                {i === 0 ? 'Today' : shortDay(p.date)}
              </text>
            ) : null,
          )}
          {payAt > 0 && (
            <g className="ss-payday">
              <line x1={x(payAt)} x2={x(payAt)} y1={PAD.top - 8} y2={PAD.top + plotH} />
              <text className="chart-axis" x={x(payAt)} y={PAD.top - 13} textAnchor={anchor(x(payAt))}>
                Payday
              </text>
            </g>
          )}
          <path className="ss-cash" d={line} />
          <circle className={`ss-low ${low.balance < 0 ? 'is-neg' : ''}`} cx={x(lowAt)} cy={y(low.balance)} r="5" />
          {/* Beside the dot: the line only ever comes down to the lowest day, so the space before it is clear. */}
          <text
            className="ss-low-text"
            x={lowRoom ? x(lowAt) - 11 : x(lowAt)}
            y={y(low.balance) + (lowRoom ? 4 : y(low.balance) > H - PAD.bottom - 22 ? -12 : 20)}
            textAnchor={lowRoom ? 'end' : 'start'}
          >
            Lowest {whole(low.balance)}
          </text>
          {shown && (
            <>
              <line className="chart-crosshair" x1={x(active)} x2={x(active)} y1={PAD.top} y2={PAD.top + plotH} />
              <circle className="ss-dot" cx={x(active)} cy={y(shown.balance)} r="5" />
            </>
          )}
        </svg>
      </div>
      <p className="ss-read" aria-live="polite">
        {shown ? (
          <>
            <b>{dayText(shown.date)}</b> · {money(shown.balance)} left{onDay.length > 0 && ` · ${onDay.map((e) => `${e.name} ${signed(e.amount)}`).join(', ')}`}
          </>
        ) : (
          'Point at or tap the line to see a day.'
        )}
      </p>
    </div>
  )
}

/** Card balances older than this many days get a nudge: with most spending on cards they go out of date fast. */
const CARDS_OLD = 7

/** Your cards: what each owes, the day it's due, and new balances without a full check-in. */
function CardsBox({ safe, today, onDays, onBalances }) {
  const { cards, choice } = safe
  const [days, setDays] = useState(() => ({ ...choice.dueDays }))
  const [owed, setOwed] = useState({})
  const [message, setMessage] = useState(null)
  const set = (fn, id) => (e) => {
    fn((x) => ({ ...x, [id]: e.target.value }))
    setMessage(null)
  }
  const save = (e) => {
    e.preventDefault()
    const dueDays = {}
    const values = {}
    for (const a of cards) {
      const day = String(days[a.id] ?? '').trim()
      if (day) {
        if (!/^\d{1,2}$/.test(day) || +day < 1 || +day > 31) return setMessage({ bad: true, text: `${a.name}: the due day is a number from 1 to 31.` })
        dueDays[a.id] = +day
      }
      const text = String(owed[a.id] ?? '').replace(/[$,\s]/g, '')
      if (text) {
        if (!/^\d*\.?\d*$/.test(text) || !Number.isFinite(Number(text))) return setMessage({ bad: true, text: `${a.name}: type the balance as a number, like 240.50.` })
        values[a.id] = Number(text)
      }
    }
    if (JSON.stringify(dueDays) !== JSON.stringify(choice.dueDays ?? {})) onDays(dueDays)
    if (Object.keys(values).length) onBalances(values)
    setOwed({})
    setMessage({ text: 'Saved.' })
  }
  return (
    <form className="wo-panel ss-cards" onSubmit={save} aria-label="Your cards" data-testid="safe-cards" noValidate>
      <header className="wo-panel-head">
        <h2>Your cards</h2>
      </header>
      <p className="ss-note">{onBalances ? 'Copy what each card’s app says you owe. Leave a box empty to keep the balance shown.' : 'Balances come from your spreadsheet. Add the day of the month each card is due.'}</p>
      {cards.map((a) => (
        <div key={a.id} className="ss-card-row">
          <span className="ss-card-name">
            {a.name}
            <small>
              {money(a.owed)}
              {a.since ? ` · ${a.since === today ? 'updated today' : `from ${shortDay(a.since)}`}` : ''}
              {a.due ? ` · due ${shortDay(a.due)}` : ''}
            </small>
          </span>
          {onBalances && (
            <label>
              <span>New balance</span>
              <input type="text" inputMode="decimal" value={owed[a.id] ?? ''} placeholder={a.owed.toFixed(2)} onChange={set(setOwed, a.id)} aria-label={`${a.name}: new balance`} />
            </label>
          )}
          <label className="is-day">
            <span>Due day</span>
            <input type="text" inputMode="numeric" maxLength={2} value={days[a.id] ?? ''} placeholder={a.due ? String(+a.due.slice(8)) : '–'} onChange={set(setDays, a.id)} aria-label={`${a.name}: due day`} />
          </label>
        </div>
      ))}
      <div className="ss-card-foot">
        <button type="submit" className="button button-primary">
          Save cards
        </button>
        <span role="status" className={message?.bad ? 'is-bad' : ''}>
          {message?.text}
        </span>
      </div>
    </form>
  )
}

/** Each paycheck to come with the bills you gave it, in any order, and the bills none covers. */
function PaycheckPlan({ plan, onNavigate }) {
  return (
    <section className="wo-panel" aria-label="What your paychecks cover" data-testid="safe-plan">
      <header className="wo-panel-head">
        <h2>What your paychecks cover</h2>
        <button type="button" className="wo-link" onClick={() => onNavigate('paychecks')} aria-label="Open Paychecks">
          Paychecks <ArrowIcon size={11} />
        </button>
      </header>
      {plan.checks.length === 0 && <p className="wo-empty">No paychecks are planned for the next five weeks. Plan the month in Paychecks and give each one its bills.</p>}
      {plan.checks.map((p) => (
        <div key={`${p.date}-${p.id}`} className="ss-pay" data-testid="safe-pay">
          <h3>
            {dayText(p.date)}
            <span>{money(p.amount)}</span>
          </h3>
          {p.lines.length > 0 && (
            <ul>
              {p.lines.map((l) => (
                <li key={l.id}>
                  <span>
                    {l.name}
                    {l.due && <small className={l.late ? 'is-late' : ''}>{l.late ? ` due before this, ${shortDay(l.due)}` : ` due ${shortDay(l.due)}`}</small>}
                  </span>
                  <span>{money(l.amount)}</span>
                </li>
              ))}
            </ul>
          )}
          <p className={p.left < 0 ? 'is-late' : ''}>{p.left < 0 ? `${money(-p.left)} more than the paycheck` : p.lines.length ? `${money(p.left)} left over` : 'Nothing given to this paycheck yet'}</p>
        </div>
      ))}
      <div className="ss-open" data-testid="safe-open">
        <h3>Not on a paycheck yet</h3>
        {plan.open.length === 0 ? (
          <p>Every bill in the next five weeks is on a paycheck.</p>
        ) : (
          <>
            <ul>
              {plan.open.map((x) => (
                <li key={x.id}>
                  <span>
                    {x.name}
                    <small>
                      {' '}
                      due {shortDay(x.date)}
                      {x.part && ' · the rest of it'}
                    </small>
                  </span>
                  <span>{money(x.amount)}</span>
                </li>
              ))}
            </ul>
            <p>These are still counted in the figure above.</p>
          </>
        )}
      </div>
    </section>
  )
}

function Choices({ safe, budget, onChange }) {
  const { choice, chosen } = safe
  const [cushion, setCushion] = useState(choice.cushion ? String(choice.cushion) : '')
  const save = (fields) => onChange({ ...choice, ...fields })
  const saveCushion = () => {
    const n = Number(cushion.replace(/[$,\s]/g, ''))
    if (!Number.isFinite(n) || n < 0) return setCushion(choice.cushion ? String(choice.cushion) : '')
    if (n !== choice.cushion) save({ cushion: n })
  }
  const toggle = (id) => save({ accounts: chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id] })
  return (
    <section className="wo-panel ss-choices" aria-label="What to count" data-testid="safe-choices">
      <header className="wo-panel-head">
        <h2>What to count</h2>
      </header>
      <fieldset>
        <legend>Accounts you spend from</legend>
        {cashAccounts(budget).map((a) => (
          <label key={a.id} className="ss-check">
            <input type="checkbox" checked={chosen.includes(a.id)} disabled={chosen.length === 1 && chosen[0] === a.id} onChange={() => toggle(a.id)} />
            <span>{a.name}</span>
            <span className="ss-check-value">{money(a.balance ?? 0)}</span>
          </label>
        ))}
      </fieldset>
      <label className="ss-check">
        <input type="checkbox" checked={choice.holdCards} onChange={(e) => save({ holdCards: e.target.checked })} />
        <span>
          I pay my cards in full
          <small>Everything you owe is set aside. Turn this off if you pay a card down over time: only the card payments in your bills count then.</small>
        </span>
      </label>
      <label className="ss-cushion">
        <span>
          Cushion
          <small>Always keep at least this much</small>
        </span>
        <span className="ss-cushion-box">
          $
          <input
            type="text"
            inputMode="decimal"
            value={cushion}
            placeholder="0"
            onChange={(e) => setCushion(e.target.value)}
            onBlur={saveCushion}
            onKeyDown={(e) => e.key === 'Enter' && saveCushion()}
            aria-label="Cushion"
          />
        </span>
      </label>
    </section>
  )
}

export function SafeToSpendView({ safe, budget, now, onChange, onBalances = null, onNavigate }) {
  const [all, setAll] = useState(false)
  const head = (title, note) => (
    <header className="wo-head ss-head">
      <div>
        <p className="wo-eyebrow">Wealth · Safe to spend · {formatLongDate(now)}</p>
        <h1 data-testid="safe-title">{title}</h1>
        {note && <p className="ss-sub">{note}</p>}
      </div>
      {(budget?.accounts?.list ?? []).length > 0 && (
        <div className="wo-head-actions">
          <button type="button" className="button button-ghost" onClick={() => onNavigate('finance:accounts')}>
            Check in balances
          </button>
        </div>
      )}
    </header>
  )
  if (!safe.ready)
    return (
      <div className="view is-wide wealth-overview safe-view">
        {head('Safe to spend')}
        <section className="wo-panel" data-testid="safe-empty">
          {safe.hasCash ? (
            <>
              <p>Which accounts do you spend from? The ones here look like savings, so none are counted yet.</p>
              <div className="ss-pick">
                {cashAccounts(budget).map((a) => (
                  <button key={a.id} type="button" className="button button-ghost" onClick={() => onChange({ ...safe.choice, accounts: [a.id] })}>
                    {a.name}
                  </button>
                ))}
              </div>
            </>
          ) : (
            <>
              <p>This works out how much you can spend before your next payday, after your bills. It needs the balance of at least one cash account to start from.</p>
              <button type="button" className="button button-primary" onClick={() => onNavigate('finance:accounts')}>
                Open accounts
              </button>
            </>
          )}
        </section>
      </div>
    )

  const { short: runsOut, rows } = safe
  const today = todayKey(now)
  const hasCards = safe.cards.length > 0
  const inFull = hasCards && safe.choice.holdCards
  const untilPay = safe.until ? ` until ${dayText(safe.until)}` : ''
  const title = safe.needDays
    ? 'When are your cards due?'
    : runsOut
      ? `Cash may run out on ${dayText(runsOut.date)}`
      : safe.safe > 0
        ? inFull
          ? `You can put ${whole(safe.safe)} more on your cards`
          : `${whole(safe.safe)} is safe to spend${untilPay}`
        : inFull
          ? 'Nothing more should go on your cards right now'
          : 'Nothing is safe to spend right now'
  const note = safe.needDays
    ? 'You owe more on your cards than the cash you have today. Add the day each one is due, so the paychecks that arrive first can count.'
    : runsOut
      ? `At the lowest point you would be ${formatMoney(runsOut.by)} short.`
      : safe.safe > 0
        ? inFull
          ? `And still pay them in full, with every bill covered. This is your limit ${safe.until ? `until your next paycheck, ${dayText(safe.until)}` : 'for the next five weeks'}.`
          : `About ${whole(safe.perDay)} a day for ${days(safe.days)}`
        : safe.left < 0
          ? `Your cash would dip ${formatMoney(-safe.left)} into your cushion.`
          : null
  const cardDays = safe.cards.filter((a) => a.owed > 0 || a.since).map((a) => (a.since ? daysBetween(a.since, today) : null))
  const cardsOld = inFull && cardDays.length ? (cardDays.includes(null) ? 'Some card balances have no date.' : Math.max(...cardDays) > CARDS_OLD ? `A card balance is ${days(Math.max(...cardDays))} old.` : null) : null
  const age = safe.age == null ? 'These balances have no check-in date.' : safe.age === 0 ? 'Balances checked in today.' : `Balances from ${dayText(safe.since)}, ${days(safe.age)} ago, brought up to date with what you’ve recorded since.`
  const LABELS = {
    cash: safe.accounts.length === 1 ? `${safe.accounts[0].name} now` : 'Cash now',
    cards: 'Owed on cards',
    bills: safe.until ? 'Bills before payday' : 'Bills in the next five weeks',
    later: 'Held back for after payday',
    help: 'Paychecks before then, after bills',
    cushion: 'Cushion',
  }
  const billsNow = safe.events.filter((e) => e.kind === 'bill' && (!safe.until || e.date < safe.until))
  const detail = {
    cash: [
      ...safe.accounts.filter((a) => safe.accounts.length > 1 || a.change).map((a) => `${a.name} ${money(a.now)}${a.change ? ` (${money(a.balance)} at check-in, ${signed(a.change)} since)` : ''}`),
      safe.pay ? `Paychecks marked as in since check-in ${signed(safe.pay)}` : null,
      safe.loose ? `Spending with no account ${signed(safe.loose)}` : null,
    ].filter(Boolean),
    cards: safe.cards.filter((a) => a.owed > 0).map((a) => `${a.name} ${money(a.owed)}, ${a.due ? `due ${shortDay(a.due)}` : 'no due day, so counted today'}`),
    help: [`Up to ${dayText(safe.low.date)}, your lowest day`],
    bills: billsNow.map((e) => `${e.name}${e.late ? ' (late)' : `, ${shortDay(e.date)}`} ${money(-e.amount)}`),
    later: [`${dayText(safe.low.date)} is your lowest day`],
  }
  const list = all ? safe.events : safe.events.slice(0, 8)

  return (
    <div className="view is-wide wealth-overview safe-view">
      {head(title, note)}
      {safe.rough && (
        <p className="ss-warn" role="note" data-testid="safe-rough">
          <span>
            <b>This is a rough figure.</b> {safe.age == null ? 'Your balances have no check-in date.' : `Your balances are more than ${ROUGH_AFTER_DAYS} days old.`}
          </span>
          <button type="button" className="text-button" onClick={() => onNavigate('finance:accounts')}>
            Check in
          </button>
        </p>
      )}
      {cardsOld && !safe.needDays && (
        <p className="ss-warn" role="note" data-testid="safe-cards-old">
          <span>
            <b>{cardsOld}</b> If you’ve used it since, this figure is too high. Update it under Your cards.
          </span>
        </p>
      )}
      <div className="ss-grid">
        <div className="ss-main">
          <section className="wo-panel" aria-label="Your cash over the next five weeks">
            <header className="wo-panel-head">
              <h2>Your cash over the next five weeks</h2>
            </header>
            <CashLine safe={safe} />
          </section>
          <PaycheckPlan plan={safe.plan} onNavigate={onNavigate} />
          <section className="wo-panel" aria-label="Coming in and going out" data-testid="safe-events">
            <header className="wo-panel-head">
              <h2>Coming in and going out</h2>
              <button type="button" className="wo-link" onClick={() => onNavigate('fincal')} aria-label="Open Calendar">
                Calendar <ArrowIcon size={11} />
              </button>
            </header>
            {list.length === 0 ? (
              <p className="wo-empty">No bills or paydays in the next five weeks.</p>
            ) : (
              <ul className="wo-list">
                {list.map((e) => (
                  <li key={e.id} className="wo-row">
                    <span className="wo-row-date ss-date">{shortDay(e.date)}</span>
                    <span className="wo-row-label">
                      {e.name}
                      {e.late && <span className="ss-tag is-late"> late</span>}
                      {e.guess && <span className="ss-tag"> expected</span>}
                    </span>
                    <span className={`wo-row-value ${e.amount > 0 ? 'is-pos' : ''}`}>{signed(e.amount)}</span>
                  </li>
                ))}
              </ul>
            )}
            {safe.events.length > 8 && (
              <button type="button" className="text-button" onClick={() => setAll(!all)}>
                {all ? 'Show fewer' : `Show all ${safe.events.length}`}
              </button>
            )}
          </section>
        </div>
        <div className="ss-side">
          {hasCards && <CardsBox safe={safe} today={today} onDays={(dueDays) => onChange({ ...safe.choice, dueDays })} onBalances={onBalances} />}
          <section className="wo-panel ss-working" aria-label="How it's worked out" data-testid="safe-working">
            <header className="wo-panel-head">
              <h2>How it’s worked out</h2>
            </header>
            <dl className="ss-rows">
              {rows.map((r) => (
                <div key={r.id} data-testid={`safe-row-${r.id}`}>
                  <dt>
                    {LABELS[r.id]}
                    {(detail[r.id] ?? []).map((t) => (
                      <small key={t}>{t}</small>
                    ))}
                  </dt>
                  <dd>{money(r.amount)}</dd>
                </div>
              ))}
              <div className="ss-total">
                <dt>{safe.left < 0 ? 'Short by' : inFull ? 'Room on your cards' : 'Safe to spend'}</dt>
                <dd>{formatMoney(Math.abs(safe.left))}</dd>
              </div>
            </dl>
            <p className="ss-note">{age}</p>
            {safe.notes.map((n) => (
              <p key={n} className="ss-note">
                {n}
              </p>
            ))}
          </section>
          <Choices safe={safe} budget={budget} onChange={onChange} />
        </div>
      </div>
    </div>
  )
}
