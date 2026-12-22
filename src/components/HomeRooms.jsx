// Step 154 (design D186, "Command Centre home"): the computer Home. A greeting, then a set of
// "rooms" (Wealth, Planner, Life, Savings, Learning), each with live figures and links to the
// pages inside it, and a "Next 7 days" strip of tasks, bills, paydays, dates and trips.
// Everything the old Home showed is still here: tasks to tick, habits with +1, projects, health,
// important dates, travel, reading, learning and the notices (balances, year in review, card due).

import { useEffect, useState } from 'react'
import { formatLongDate, fromDateKey, greetingFor, todayKey } from '../lib/dates'
import { formatTime } from '../lib/time'
import { formatMoney } from '../lib/money'
import { formatHours } from '../lib/health'
import { heroLine } from '../lib/lifeDash'
import { SafeLine } from './SafeToSpend'
import { nextSevenDays, savingsRoom, wealthRoom } from '../lib/homeRooms'
import { deckStats } from '../lib/flashcards'
import { ArrowIcon, CheckIcon, PlusIcon } from './Icons'

// Step 154.1/154.2: the week strip shows up to 3 things a day (2 on a short window), so Home fits one screen.
const SHORT_WINDOW = '(max-height: 880px)'
function useDayItems() {
  const media = (q) => (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(q) : null)
  const [short, setShort] = useState(() => Boolean(media(SHORT_WINDOW)?.matches))
  useEffect(() => {
    const query = media(SHORT_WINDOW)
    if (!query) return undefined
    const onChange = () => setShort(query.matches)
    query.addEventListener?.('change', onChange)
    return () => query.removeEventListener?.('change', onChange)
  }, [])
  return short ? 2 : 3
}
const MONTH_ABBR = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const shortKey = (key) => `${MONTH_ABBR[Number(key.slice(5, 7)) - 1]} ${Number(key.slice(8, 10))}`
const day = (key) => fromDateKey(key).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
const range = (start, end) => (end && end !== start ? `${day(start)} – ${day(end)}` : day(start))
const num = (n) => Number(n).toLocaleString(undefined, { maximumFractionDigits: 2 })
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`
const whole = (n) => formatMoney(n, { whole: true })

/** A room: a labelled card with an "Open" link, its figures, and a row of links to its pages. */
function Room({ name, id, open, onNavigate, pages, dark = false, className = '', children }) {
  return (
    <section className={`hr-room ${dark ? 'is-dark' : ''} ${className}`} aria-label={name} data-testid={`home-room-${id}`}>
      <header className="hr-room-head">
        <h2 className="hr-eyebrow">{name}</h2>
        <button type="button" className="hr-open" onClick={() => onNavigate(open)} aria-label={`Open ${name}`}>
          Open <ArrowIcon size={11} />
        </button>
      </header>
      <div className="hr-room-body">{children}</div>
      <nav className="hr-pages" aria-label={`${name} pages`}>
        {pages.map(([label, view]) => (
          <button key={view} type="button" onClick={() => onNavigate(view)}>
            {label}
          </button>
        ))}
      </nav>
    </section>
  )
}

/** A part inside a room (Habits, Projects, Health, Important dates…), with a small heading. */
function Part({ name, title = name, children }) {
  return (
    <div className="hr-part" data-home-part={name}>
      {title && <h3 className="hr-part-title">{title}</h3>}
      {children}
    </div>
  )
}

function Row({ label, value, tone, testId, onClick, wrap = false }) {
  const inner = (
    <>
      <span className="hr-row-label">{label}</span>
      <span className={`hr-row-value ${tone ? `is-${tone}` : ''}`}>{value}</span>
    </>
  )
  return (
    <li className={`hr-row ${wrap ? 'is-wrap' : ''}`} data-testid={testId}>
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

export function HomeRooms({
  f,
  hp,
  dp,
  pp,
  tp,
  reading,
  study,
  course,
  needs,
  learning,
  budget,
  paychecks,
  tasks,
  bills,
  dates,
  travel,
  balancesDue,
  cardDue,
  reviewReady,
  safe,
  name,
  now,
  onNavigate,
  onToggle,
  onEdit,
  onLogHabit,
  onAdd,
  onOpenDay,
  onGoToSettings,
}) {
  const DAY_ITEMS = useDayItems()
  const today = todayKey(now)
  const t = f.tasks
  const h = f.habits
  const w = wealthRoom({ budget, bills, paychecks }, today, { billCount: 5 })
  const sv = savingsRoom(budget)
  const week = nextSevenDays({ tasks, bills, dates, paychecks, travel }, today)
  const cards = learning?.cards?.length ? deckStats(learning, {}, now) : null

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
          <p className="hr-brief" data-testid="life-hero-line">
            {heroLine(f)}
          </p>
        </div>
        {/* Step 154.1: notices sit beside Add task, so Home fits one screen. */}
        <div className="hr-head-side">
          {(balancesDue || reviewReady || cardDue || !name) && (
            <div className="hr-notices">
              {balancesDue && (
                <button type="button" className="ld-balances" onClick={() => onNavigate('finance:accounts')} data-testid="home-balances">
                  <span>
                    Check in your balances · <b>{balancesDue.age == null ? 'not done yet' : `${balancesDue.age} days old`}</b>
                  </span>
                  <span className="ld-balances-go">Check in ›</span>
                </button>
              )}
              {reviewReady && (
                <button type="button" className="ld-balances" onClick={() => onNavigate('review')} data-testid="home-year-review">
                  <span>
                    Your {reviewReady.year} in review is ready · <b>{reviewReady.line}</b>
                  </span>
                  <span className="ld-balances-go">See it ›</span>
                </button>
              )}
              {cardDue && (
                <button type="button" className="ld-balances" onClick={() => onNavigate('whichcard')} data-testid="home-card-due">
                  <span>
                    {cardDue.label} · <b>{cardDue.value}</b>
                  </span>
                  <span className="ld-balances-go">Card Guide ›</span>
                </button>
              )}
              {!name && (
                <div className="notice">
                  Want a personal greeting?{' '}
                  <button type="button" className="text-button" onClick={onGoToSettings}>
                    Add your name in Settings
                  </button>
                </div>
              )}
            </div>
          )}
          <button type="button" className="button button-primary hr-add" onClick={() => onAdd(today)}>
            <PlusIcon size={15} /> Add task
          </button>
        </div>
      </section>

      <div className="hr-grid">
        {/* ---------- Wealth ---------- */}
        <Room
          name="Wealth"
          id="wealth"
          open="dashboard"
          onNavigate={onNavigate}
          dark
          className="hr-wealth"
          pages={[
            ['Budget', 'budget'],
            ['Transactions', 'transactions'],
            ['Bills', 'bills'],
            ['Paychecks', 'paychecks'],
            ['Card Guide', 'whichcard'],
            ['Calendar', 'fincal'],
            ['Report', 'report'],
          ]}
        >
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
          {w.month ? (
            <dl className="hr-trio" data-testid="home-month">
              <div>
                <dt>In</dt>
                <dd>{whole(w.month.income)}</dd>
              </div>
              <div>
                <dt>Out</dt>
                <dd>{whole(w.month.spent)}</dd>
              </div>
              <div>
                <dt>Kept</dt>
                <dd className={w.month.kept < 0 ? 'is-neg' : 'is-gold'}>
                  {w.month.kept < 0 ? '−' : ''}
                  {whole(Math.abs(w.month.kept))}
                </dd>
              </div>
            </dl>
          ) : (
            <p className="hr-muted">No money in or out recorded this month yet.</p>
          )}
          <SafeLine safe={safe} onNavigate={onNavigate} className="is-dark" />
          <ul className="hr-list" data-testid="home-bills">
            {w.bills.length === 0 && <li className="hr-muted">No bills due in the next 30 days.</li>}
            {w.bills.map((b) => (
              <Row
                key={b.id}
                label={
                  <>
                    {b.name} <span className="hr-dim">· {b.overdue ? 'overdue' : shortKey(b.date)}</span>
                  </>
                }
                value={b.amount == null ? '—' : formatMoney(b.amount)}
                tone={b.overdue ? 'neg' : undefined}
                onClick={() => onNavigate('bills')}
              />
            ))}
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
          <button type="button" className="hr-line-link" data-testid="life-money" onClick={() => onNavigate('bills')}>
            <span>
              <strong>Money</strong> ·{' '}
              {pp.bills.count === 0
                ? 'no bills due in the next 7 days'
                : `${plural(pp.bills.count, 'bill')} due in 7 days${pp.bills.total > 0 ? ` · ${formatMoney(pp.bills.total)}` : ''}${pp.bills.someMissing && pp.bills.total > 0 ? ' (some have no amount)' : ''}`}
            </span>
            <ArrowIcon size={12} />
          </button>
        </Room>

        {/* ---------- Planner ---------- */}
        <Room
          name="Planner"
          id="planner"
          open="today"
          onNavigate={onNavigate}
          pages={[
            ['Today', 'today'],
            ['Upcoming', 'upcoming'],
            ['Planner', 'planner'],
            ['Habits', 'habits'],
            ['Dates', 'dates'],
            ['Completed', 'completed'],
            ['Notes', 'notes'],
          ]}
        >
          <Part name="Tasks" title={null}>
            <p className="hr-headline">
              <span data-testid="life-tasks-big">{t.total === 0 ? 'Nothing due' : t.left === 0 ? 'All done' : `${t.left} left`}</span>
              {t.total > 0 && t.left > 0 && <span className="hr-headline-rest"> today</span>}
            </p>
            <p className="hr-sub">
              {t.done} done today{t.overdue ? ` · ${t.overdue} overdue` : ''} · <span data-testid="life-stat-week"><b>{f.doneWeek}</b> done this week</span> ·{' '}
              <span data-testid="life-stat-streak">
                <b>{f.streak}</b>-day streak
              </span>
            </p>
            {t.next.length === 0 ? (
              <p className="hr-muted">{t.total ? 'Every task for today is done. Nice work.' : 'No tasks due today.'}</p>
            ) : (
              <ul className="hr-list">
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
          </Part>

          <Part name="Habits" title={h.total === 0 ? 'Habits' : `Habits · ${h.met} of ${h.total} on target${h.best ? ` · best streak ${h.best}` : ''}`}>
            {h.total === 0 ? (
              <p className="hr-muted">
                No habits yet.{' '}
                <button type="button" className="text-button" onClick={() => onNavigate('habits')}>
                  Add one
                </button>
              </p>
            ) : (
              <ul className="hr-list">
                {h.rows.map((r) => (
                  <li key={r.habit.id} className="hr-row" data-testid="life-habit">
                    <span className="hr-row-label">{r.habit.name}</span>
                    <span className={`hr-row-value ${r.met ? 'is-pos' : ''}`}>
                      {r.met ? (
                        <>
                          <CheckIcon size={12} /> Done
                        </>
                      ) : (
                        `${num(r.done)} of ${num(r.target)}${r.habit.unit ? ` ${r.habit.unit}` : ''}`
                      )}
                    </span>
                    <button type="button" className="ld-plus" onClick={() => onLogHabit(r.habit.id, today, 1)} aria-label={`Add 1 to "${r.habit.name}" for today`}>
                      +1
                    </button>
                  </li>
                ))}
                {h.more > 0 && <li className="hr-muted">+{h.more} more on the Habits page</li>}
              </ul>
            )}
          </Part>

          <Part name="Projects" title={pp.active === 0 ? 'Projects' : null}>
            {pp.active === 0 ? (
              <p className="hr-muted">No active projects.</p>
            ) : (
              <>
                <h3 className="hr-part-title">
                  Projects · <span data-testid="life-projects-big">{pp.active} active</span> · {pp.done} of {plural(pp.total, 'task')} done
                </h3>
                <ul className="hr-list">
                  {pp.rows.map((r) => (
                    <li key={r.project.id} className="hr-row" data-testid="life-project">
                      <button type="button" className="hr-row-label ld-title" onClick={() => onNavigate(`project:${r.project.id}`)}>
                        <span className="diamond" style={{ '--project': r.project.color }} aria-hidden="true" />
                        {r.project.name}
                      </button>
                      <span className="hr-row-value">{r.total === 0 ? 'No tasks yet' : `${r.done} of ${r.total}`}</span>
                    </li>
                  ))}
                  {pp.more > 0 && <li className="hr-muted">+{pp.more} more in the Planner menu</li>}
                </ul>
              </>
            )}
            <p className="hr-foot" data-testid="life-waiting">
              {dp.waiting === 0 ? 'Nothing waiting on others' : `${plural(dp.waiting, 'thing')} waiting on others · next: ${dp.waitingFirst.title}`}
            </p>
          </Part>
        </Room>

        {/* ---------- Life ---------- */}
        <Room
          name="Life"
          id="life"
          open="travel"
          onNavigate={onNavigate}
          pages={[
            ['Travel', 'travel'],
            ['Bucket List', 'bucket'],
            ['Books', 'books'],
            ['Recipes', 'recipes'],
            ['Health', 'health'],
            ['Year in review', 'review'],
          ]}
        >
          <Part name="Travel" title={null}>
            {tp?.trip ? (
              <>
                <p className="hr-headline" data-testid="life-travel-big">
                  {tp.trip.name}
                </p>
                <p className="hr-sub">{[tp.trip.destination, range(tp.trip.startDate, tp.trip.endDate)].filter(Boolean).join(' · ')}</p>
                <ul className="hr-list">
                  <Row label="When" value={<span data-testid="life-stat-trip">{tp.status.label}</span>} testId="life-travel-row" />
                  {tp.budget !== null && <Row label="Budget" value={`${whole(tp.planned)} of ${whole(tp.budget)}`} tone={tp.planned > tp.budget ? 'neg' : undefined} testId="life-travel-row" />}
                  {tp.trip.nextStep && <Row label="Next step" value={tp.trip.nextStep} testId="life-travel-row" wrap />}
                  {tp.bucket.total > 0 && <Row label="Travel goals" value={`${tp.bucket.done} of ${tp.bucket.total} done`} testId="life-travel-row" />}
                </ul>
              </>
            ) : (
              <>
                <p className="hr-headline">
                  <span data-testid="life-stat-trip">No trip planned</span>
                </p>
                <p className="hr-sub">
                  <button type="button" className="text-button" onClick={() => onNavigate('travel')}>
                    Plan one
                  </button>
                </p>
                {tp?.bucket.total > 0 && (
                  <ul className="hr-list">
                    <Row label="Travel goals" value={`${tp.bucket.done} of ${tp.bucket.total} done`} testId="life-travel-row" />
                  </ul>
                )}
              </>
            )}
            {reading && (
              <button type="button" className="hr-line-link" data-testid="life-reading" onClick={() => onNavigate('books')}>
                <span>
                  <strong>Reading</strong> · {reading}
                </span>
                <ArrowIcon size={12} />
              </button>
            )}
          </Part>

          {hp && (
            <Part name="Health">
              {hp.empty ? (
                <p className="hr-muted">
                  Nothing logged yet.{' '}
                  <button type="button" className="text-button" onClick={() => onNavigate('health')}>
                    Log sleep, energy or weight
                  </button>
                </p>
              ) : (
                <ul className="hr-list">
                  <Row
                    label="Sleep last night"
                    value={`${hp.lastNight === null ? '—' : formatHours(hp.lastNight)}${hp.avgSleep !== null ? ` · 7-day average ${formatHours(hp.avgSleep)}` : ''}`}
                    testId="life-health-row"
                    wrap
                  />
                  <Row label="Energy" value={hp.energy === null ? '—' : `${num(hp.energy)} of 10`} testId="life-health-row" />
                  <Row label="Weight" value={hp.weight === null ? '—' : `${num(hp.weight)} lb`} testId="life-health-row" />
                  {hp.workout && <Row label="Workout today" value={`${hp.workout.title}${hp.workout.done ? ' · Done' : ''}`} tone={hp.workout.done ? 'pos' : undefined} testId="life-health-row" />}
                </ul>
              )}
            </Part>
          )}

          <Part name="Important dates">
            {dp.next ? (
              <ul className="hr-list">
                <Row label={`${dp.next.item.title} · ${range(dp.next.item.date, dp.next.item.endDate)}`} value={<span data-testid="life-dates-big">{dp.next.status.label}</span>} onClick={() => onNavigate('dates')} />
                {dp.more.map((m) => (
                  <Row key={m.item.id} label={m.item.title} value={m.status.label} testId="life-date" />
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
            {dp.passed > 0 && (
              <button type="button" className="ld-alert" onClick={() => onNavigate('dates')} data-testid="life-dates-passed">
                {dp.passed === 1 ? '1 past date' : `${dp.passed} past dates`} not marked done <ArrowIcon size={12} />
              </button>
            )}
          </Part>
        </Room>

        {/* ---------- Savings ---------- */}
        <Room
          name="Savings"
          id="savings"
          open="finance:goals"
          onNavigate={onNavigate}
          pages={[
            ['Goals', 'finance:goals'],
            ['Savings', 'finance:savings'],
            ['Debt', 'finance:debt'],
            ['Investments', 'finance:investments'],
            ['Net worth', 'finance:netWorth'],
          ]}
        >
          {sv.total === 0 ? (
            <>
              <p className="hr-headline">No goals yet</p>
              <p className="hr-sub">Savings goals and how close each one is show here.</p>
            </>
          ) : (
            <>
              <p className="hr-headline" data-testid="home-goals">
                {plural(sv.total, 'goal')}
              </p>
              <ul className="hr-list">
                {sv.goals.map((g) => (
                  <li key={g.name} className="hr-row hr-goal" data-testid="home-goal">
                    <span className="hr-row-label">{g.name}</span>
                    <span className="hr-row-value">{g.done ? 'Reached' : `${g.percent}%`}</span>
                    <span className="hr-bar" aria-hidden="true">
                      <span style={{ width: `${g.percent}%` }} />
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </Room>

        {/* ---------- Learning ---------- */}
        <Room
          name="Learning"
          id="learning"
          open="learning"
          onNavigate={onNavigate}
          pages={[
            ['Today', 'learning'],
            ['Subjects', 'learning:subjects:all'],
            ['Library', 'learning:library:all'],
            ['Practice', 'learning:practice:all'],
            ['Progress', 'learning:analytics:all'],
          ]}
        >
          <p className="hr-headline" data-testid="home-cards-due">
            {cards ? (cards.due === 0 ? 'No cards due' : `${plural(cards.due, 'card')} due`) : study ? `${study.week} this week` : 'Start studying'}
          </p>
          <ul className="hr-list">
            {study && <Row label="This week" value={`${study.week}${study.streak > 1 ? ` · ${study.streak}-day streak` : ''}`} />}
            {!study && !cards && <li className="hr-muted">Log a study session or add flashcards to see your progress here.</li>}
          </ul>
          {study && (
            <button type="button" className="hr-line-link" data-testid="life-learning" onClick={() => onNavigate(study.topicId ? `learning:topic:${study.topicId}` : 'learning')}>
              <span>
                <strong>{study.running ? 'Studying now' : 'Next'}</strong> · {study.what}
              </span>
              <ArrowIcon size={12} />
            </button>
          )}
          {course && (
            <button type="button" className="hr-line-link" data-testid="life-course" onClick={() => onNavigate(`learning:course:${course.id}`)}>
              <span>
                <strong>{course.name}</strong> · Module {course.n} of {course.of}
                {course.due ? ` · ${course.behind > 0 ? `${course.behind} day${course.behind === 1 ? '' : 's'} behind` : `due ${shortKey(course.due)}`}` : ''}
              </span>
              <ArrowIcon size={12} />
            </button>
          )}
          {needs > 0 && (
            <button type="button" className="hr-line-link" data-testid="life-attention" onClick={() => onNavigate('learning:analytics:all')}>
              <span>
                <strong>Study</strong> · {needs} thing{needs === 1 ? '' : 's'} need{needs === 1 ? 's' : ''} attention
              </span>
              <ArrowIcon size={12} />
            </button>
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
                  {i === 0 ? 'Today' : date.toLocaleDateString(undefined, { weekday: 'short' })} {date.getDate()}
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
