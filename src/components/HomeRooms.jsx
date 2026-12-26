// Step 201: the computer Home, the original "rooms" page made simple. A greeting, three rooms
// (Wealth, Planner, Life) with only what matters today in each, and the next 7 days. Everything
// else (habits, projects, savings goals) is one click away in the sidebar. The Life room ends with a small
// line each for the book you're reading and your latest health entry (Step 213).
// The Planner room ends with today's study and workout from the Air Force plan (Step 230).

import { formatLongDate, fromDateKey, greetingFor, todayKey } from '../lib/dates'
import { formatTime } from '../lib/time'
import { formatMoney } from '../lib/money'
import { nextSevenDays, wealthRoom } from '../lib/homeRooms'
import { overviewBand } from '../lib/wealthOverview'
import { ArrowIcon, PlusIcon } from './Icons'

const DAY_ITEMS = 2 // things shown per day in the week strip
const MONTH_ABBR = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const shortKey = (key) => `${MONTH_ABBR[Number(key.slice(5, 7)) - 1]} ${Number(key.slice(8, 10))}`
const day = (key) => fromDateKey(key).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
const range = (start, end) => (end && end !== start ? `${day(start)} – ${day(end)}` : day(start))
const whole = (n) => formatMoney(n, { whole: true })

/** A room: a labelled card with an "Open" link and a few figures. */
function Room({ name, id, open, onNavigate, dark = false, children }) {
  return (
    <section className={`hr-room ${dark ? 'is-dark' : ''}`} aria-label={name} data-testid={`home-room-${id}`}>
      <header className="hr-room-head">
        <h2 className="hr-eyebrow">{name}</h2>
        <button type="button" className="hr-open" onClick={() => onNavigate(open)} aria-label={`Open ${name}`}>
          Open <ArrowIcon size={11} />
        </button>
      </header>
      <div className="hr-room-body">{children}</div>
    </section>
  )
}

function Row({ label, value, tone, testId, onClick }) {
  const inner = (
    <>
      <span className="hr-row-label">{label}</span>
      <span className={`hr-row-value ${tone ? `is-${tone}` : ''}`}>{value}</span>
    </>
  )
  return (
    <li className="hr-row" data-testid={testId}>
      {onClick ? (
        <button type="button" className="hr-row-button" onClick={onClick}>
          {inner}
        </button>
      ) : (
        inner
      )}
    </li>
  )
}

/** A small line of the last 12 month-ends of net worth. */
function Spark({ points }) {
  if (points.length < 2) return null
  const w = 400
  const h = 70
  const lo = Math.min(...points)
  const hi = Math.max(...points)
  const span = hi - lo || 1
  const xy = points.map((p, i) => [(i / (points.length - 1)) * w, h - 4 - ((p - lo) / span) * (h - 8)])
  const line = xy.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ')
  return (
    <svg className="hr-spark" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" role="img" aria-label={`Net worth over the last ${points.length} months`}>
      <path d={`${line} L${w},${h} L0,${h} Z`} className="hr-spark-fill" />
      <path d={line} className="hr-spark-line" />
    </svg>
  )
}

const KIND_WORD = { task: 'Task', bill: 'Bill', payday: 'Payday', date: 'Date', trip: 'Trip' }

export function HomeRooms({ f, dp, tp, reading, healthy, budget, paychecks, tasks, bills, dates, travel, name, now, onNavigate, onToggle, onEdit, onAdd, onOpenDay, onGoToSettings, alerts = [], airforce = null }) {
  const today = todayKey(now)
  const t = f.tasks
  const w = wealthRoom({ budget, bills, paychecks }, today, { billCount: 1 })
  const left = overviewBand(budget, today).left
  const bill = w.bills[0]
  const week = nextSevenDays({ tasks, bills, dates, paychecks, travel }, today)
  const comingDates = [dp.next, ...dp.more].filter(Boolean)

  const openItem = (item) => {
    if (item.kind === 'task') onEdit(item.task)
    else if (item.kind === 'bill') onNavigate('bills')
    else if (item.kind === 'payday') onNavigate('paychecks')
    else if (item.kind === 'date') onNavigate('dates')
    else onNavigate('travel')
  }

  return (
    <div className="view is-wide home-rooms">
      <section className="hr-head" aria-label="Today at a glance" data-testid="life-hero">
        <div>
          <p className="hr-date">{formatLongDate(now)}</p>
          <h1>
            {greetingFor(now)}
            {name ? `, ${name}` : ''}.
          </h1>
          {!name && (
            <p className="hr-brief">
              Want a personal greeting?{' '}
              <button type="button" className="text-button" onClick={onGoToSettings}>
                Add your name in Settings
              </button>
            </p>
          )}
        </div>
        <button type="button" className="button button-primary hr-add" onClick={() => onAdd(today)}>
          <PlusIcon size={15} /> Add task
        </button>
      </section>

      <div className="hr-grid">
        <Room name="Wealth" id="wealth" open="dashboard" onNavigate={onNavigate} dark>
          {w.netWorth != null ? (
            <>
              <p className="hr-figure" data-testid="home-net-worth">
                {whole(w.netWorth)}
              </p>
              <p className="hr-figure-caption">
                Net worth
                {w.change && w.change.change !== 0 && (
                  <span className={w.change.change > 0 ? 'is-up' : 'is-down'}>
                    {' · '}
                    {w.change.change > 0 ? '▲' : '▼'} {whole(Math.abs(w.change.change))} since {w.change.since}
                  </span>
                )}
              </p>
              <Spark points={w.spark} />
            </>
          ) : (
            <p className="hr-empty">
              Your net worth shows here once your accounts are in the app or your spreadsheet is linked.{' '}
              <button type="button" className="text-button" onClick={() => onNavigate('finance:accounts')}>
                Open accounts
              </button>
            </p>
          )}
          <ul className="hr-list hr-last">
            {alerts.length > 0 && (
              <Row
                label={
                  <>
                    Worth a look <span className="hr-dim">· {alerts[0].title}</span>
                  </>
                }
                value={alerts.length > 1 ? `${alerts.length} ›` : '›'}
                tone="gold"
                testId="home-charge-alerts"
                onClick={() => onNavigate('transactions')}
              />
            )}
            {left && <Row label="Left to spend" value={whole(left.remaining)} tone={left.remaining < 0 ? 'neg' : undefined} testId="home-left" onClick={() => onNavigate('budget')} />}
            {bill ? (
              <Row
                label={
                  bill.overdue ? (
                    <>
                      <span className="hr-dim">Late ·</span> {bill.name}
                    </>
                  ) : (
                    <>
                      {bill.name} <span className="hr-dim">· {shortKey(bill.date)}</span>
                    </>
                  )
                }
                value={bill.amount == null ? 'Bill' : formatMoney(bill.amount)}
                tone={bill.overdue ? 'neg' : undefined}
                testId="home-bill"
                onClick={() => onNavigate('bills')}
              />
            ) : (
              <li className="hr-muted">No bills due in the next 30 days.</li>
            )}
            {w.payday && (
              <Row
                label={
                  <>
                    Next payday <span className="hr-dim">· {shortKey(w.payday.date)}</span>
                  </>
                }
                value={formatMoney(w.payday.amount)}
                tone="gold"
                testId="home-payday"
                onClick={() => onNavigate('paychecks')}
              />
            )}
          </ul>
        </Room>

        <Room name="Planner" id="planner" open="today" onNavigate={onNavigate}>
          <p className="hr-headline">
            <span data-testid="life-tasks-big">{t.total === 0 ? 'Nothing due' : t.left === 0 ? 'All done' : `${t.left} left`}</span>
            <span className="hr-headline-rest"> today</span>
          </p>
          {t.next.length === 0 ? (
            <p className="hr-muted">{t.total ? 'Every task for today is done. Nice work.' : 'No tasks due today.'}</p>
          ) : (
            <ul className="hr-list" data-testid="home-tasks">
              {t.next.map(({ task, late }) => (
                <li key={task.id} className="hr-row hr-task" data-testid="life-task">
                  <button type="button" className="ld-check" onClick={() => onToggle(task.id)} aria-label={`Mark "${task.title}" as done`} />
                  <button type="button" className="hr-row-label ld-title" onClick={() => onEdit(task)}>
                    {task.title}
                  </button>
                  {late ? <span className="hr-row-value is-neg">late</span> : task.time ? <span className="hr-row-value">{formatTime(task.time)}</span> : null}
                </li>
              ))}
            </ul>
          )}
          {t.left > t.next.length && (
            <button type="button" className="hr-more" onClick={() => onNavigate('today')}>
              {t.left - t.next.length} more today
            </button>
          )}
          {airforce?.({})}
        </Room>

        <Room name="Life" id="life" open="dates" onNavigate={onNavigate}>
          {tp?.trip ? (
            <>
              <p className="hr-headline" data-testid="life-travel-big">
                {tp.trip.name}
              </p>
              <p className="hr-sub">
                <button type="button" className="hr-more" onClick={() => onNavigate('travel')}>
                  <span data-testid="life-stat-trip">{tp.status.label}</span> · {range(tp.trip.startDate, tp.trip.endDate)}
                </button>
              </p>
            </>
          ) : (
            <p className="hr-headline">{comingDates.length ? 'Coming up' : 'Nothing coming up'}</p>
          )}
          {comingDates.length > 0 ? (
            <ul className="hr-list">
              {comingDates.map((d) => (
                <Row key={d.item.id} label={d.item.title} value={d.status.label} testId="life-date" onClick={() => onNavigate('dates')} />
              ))}
            </ul>
          ) : (
            <p className="hr-muted">
              No dates coming up.{' '}
              <button type="button" className="text-button" onClick={() => onNavigate('dates')}>
                Add one
              </button>
            </p>
          )}
          {(reading || healthy) && (
            <ul className="hr-list hr-last">
              {reading && (
                <Row
                  label={
                    <>
                      <span className="hr-dim">Reading ·</span> {reading.title}
                    </>
                  }
                  value={reading.value}
                  testId="home-reading"
                  onClick={() => onNavigate('books')}
                />
              )}
              {healthy && (
                <Row
                  label={
                    <>
                      <span className="hr-dim">Health ·</span> {healthy.day}
                    </>
                  }
                  value={healthy.value}
                  testId="home-health"
                  onClick={() => onNavigate('health')}
                />
              )}
            </ul>
          )}
        </Room>
      </div>

      {/* ---------- The next 7 days ---------- */}
      <section className="hr-week" aria-label="The next 7 days" data-testid="home-week">
        <h2 className="hr-eyebrow">The next 7 days</h2>
        <ol className="hr-days">
          {week.map((d, i) => {
            const date = fromDateKey(d.key)
            return (
              <li key={d.key} className={`hr-day ${i === 0 ? 'is-today' : ''}`} data-testid="home-day">
                <button type="button" className="hr-day-head" onClick={() => onOpenDay?.(d.key)} aria-label={`Open ${date.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })} in the Planner`}>
                  {i === 0 ? 'Today' : date.toLocaleDateString(undefined, { weekday: 'short' })} <span className="hr-day-num">{date.getDate()}</span>
                </button>
                {d.items.length === 0 ? (
                  <span className="hr-day-free">Free</span>
                ) : (
                  <ul>
                    {d.items.slice(0, DAY_ITEMS).map((item) => (
                      <li key={item.id}>
                        <button type="button" className={`hr-day-item is-${item.kind}`} onClick={() => openItem(item)} title={KIND_WORD[item.kind]}>
                          {item.title}
                          {item.amount != null && <span className="hr-dim"> {whole(item.amount)}</span>}
                        </button>
                      </li>
                    ))}
                    {d.items.length > DAY_ITEMS && <li className="hr-day-more">+{d.items.length - DAY_ITEMS} more</li>}
                  </ul>
                )}
              </li>
            )
          })}
        </ol>
      </section>
    </div>
  )
}
