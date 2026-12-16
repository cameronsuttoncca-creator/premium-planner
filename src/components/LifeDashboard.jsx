// Step 67: the Dashboard for Planner & Life ("Life areas"). The page the app opens on.
// A navy greeting with the week in numbers, then six panels: Tasks, Habits, Health,
// Important dates, Travel and Projects (with a small Money line). Three across on a
// computer, one under another on a phone, where "Edit Dashboard" can hide any panel.

import { useState } from 'react'
import { formatLongDate, fromDateKey, greetingFor, todayKey } from '../lib/dates'
import { formatTime } from '../lib/time'
import { formatMoney } from '../lib/money'
import { formatHours } from '../lib/health'
import { datesPanel, healthPanel, heroFacts, heroLine, phoneBandLine, phoneComingUp, projectsPanel, readingLine, travelPanel } from '../lib/lifeDash'
import { ArrowIcon, CheckIcon, PencilIcon, PlusIcon } from './Icons'
import { Modal } from './Modal'
import { useFolds } from '../hooks/useFolds'
import { learningLine } from '../lib/learning'
import { attention as studyAttention } from '../lib/analytics'
import { courseLine } from '../lib/courses'

const MONTH_ABBR = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const shortKey = (key) => `${MONTH_ABBR[Number(key.slice(5, 7)) - 1]} ${Number(key.slice(8, 10))}`

const PANELS = ['Tasks', 'Habits', 'Health', 'Important dates', 'Travel', 'Projects']
const HIDDEN_KEY = 'premium-planner:life-dash-hidden'
// Step 97: the phone Home is short labelled lists, with its own Edit Dashboard switches.
const PHONE_SECTIONS = ['Today', 'Habits', 'Coming up', 'You']
const PHONE_HIDDEN_KEY = 'premium-planner:phone-home-hidden'

const day = (key) => fromDateKey(key).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
const range = (start, end) => (end && end !== start ? `${day(start)} – ${day(end)}` : day(start))
const num = (n) => Number(n).toLocaleString(undefined, { maximumFractionDigits: 2 })
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`

/** A small progress ring. */
function Ring({ pct, tone = 'navy', label }) {
  const r = 22
  const c = 2 * Math.PI * r
  return (
    <svg className={`ld-ring is-${tone}`} width="56" height="56" viewBox="0 0 56 56" role="img" aria-label={label}>
      <circle cx="28" cy="28" r={r} className="ld-ring-track" />
      {pct > 0 && <circle cx="28" cy="28" r={r} className="ld-ring-fill" strokeDasharray={`${(pct / 100) * c} ${c}`} transform="rotate(-90 28 28)" />}
    </svg>
  )
}

function Panel({ name, link, onLink, hidden, children }) {
  if (hidden.isFolded(name)) return null
  return (
    <section className="ld-panel" aria-label={name} data-testid="life-panel">
      <header className="ld-panel-head">
        <h2>{name}</h2>
        {link && (
          <button type="button" className="ld-link" onClick={onLink}>
            {link} <ArrowIcon size={12} />
          </button>
        )}
      </header>
      {children}
    </section>
  )
}

function Big({ value, caption, visual, testId }) {
  return (
    <div className="ld-big">
      <div className="ld-big-text">
        <p className="ld-big-value" data-testid={testId}>
          {value}
        </p>
        {caption && <p className="ld-big-caption">{caption}</p>}
      </div>
      {visual}
    </div>
  )
}

function Row({ label, value, tone, testId }) {
  return (
    <li className="ld-row" data-testid={testId}>
      <span className="ld-row-label">{label}</span>
      <span className={`ld-row-value ${tone ? `is-${tone}` : ''}`}>{value}</span>
    </li>
  )
}

function EditDialog({ hidden, onClose, names = PANELS, what = 'panels' }) {
  return (
    <Modal title="Edit Dashboard" onClose={onClose} labelledBy="edit-life-title">
      <p className="modal-message">Choose which {what} show on the Dashboard. Everything stays on its own page either way.</p>
      <ul className="switch-list">
        {names.map((name) => (
          <li key={name}>
            <label className="switch-row">
              <span>{name}</span>
              <input type="checkbox" role="switch" className="switch" checked={!hidden.isFolded(name)} onChange={() => hidden.toggle(name)} />
            </label>
          </li>
        ))}
      </ul>
      <div className="modal-actions">
        <button type="button" className="button button-primary" onClick={onClose}>
          Done
        </button>
      </div>
    </Modal>
  )
}

export function LifeDashboard({
  tasks,
  projects,
  habits = [],
  routines = [],
  bills = [],
  dates = [],
  health = null,
  travel = null,
  books = null,
  learning = null,
  balancesDue = null,
  cardDue = null,
  reviewReady = null,
  name,
  now,
  onNavigate,
  onToggle,
  onEdit,
  onLogHabit,
  onAdd,
  onGoToSettings,
}) {
  const today = todayKey(now)
  const hidden = useFolds(HIDDEN_KEY, [])
  const [editing, setEditing] = useState(false)
  const f = heroFacts({ tasks, habits, routines, travel }, today)
  const t = f.tasks
  const h = f.habits
  const hp = healthPanel(health, today)
  const dp = datesPanel(dates, tasks, today)
  const tp = travelPanel(travel, today)
  const reading = readingLine(books, today)
  const study = learningLine(learning, now)
  const course = learning ? courseLine(learning, now) : null
  const needs = learning && study ? studyAttention(learning, now).length : 0 // Step 118
  const pp = projectsPanel(projects, tasks, bills, today)
  const maxSleep = Math.max(9, ...(hp?.nights ?? []).map((n) => n.value ?? 0))

  if (hidden.narrow) {
    return (
      <PhoneHome
        {...{ f, hp, dp, pp, tp, reading, study, course, needs, name, now, today, onNavigate, onToggle, onEdit, onLogHabit, onGoToSettings, balancesDue, cardDue, reviewReady }}
      />
    )
  }

  return (
    <div className="view is-wide life-dash">
      <section className="ld-hero" aria-label="Today at a glance" data-testid="life-hero">
        <div className="ld-hero-main">
          <p className="ld-eyebrow">{formatLongDate(now)}</p>
          <h1>
            {greetingFor(now)}
            {name ? `, ${name}` : ''}.
          </h1>
          <p className="ld-hero-line" data-testid="life-hero-line">
            {heroLine(f)}
          </p>
        </div>
        <dl className="ld-hero-stats">
          <div data-testid="life-stat-week">
            <dt>Done this week</dt>
            <dd>{f.doneWeek}</dd>
          </div>
          <div data-testid="life-stat-streak">
            <dt>Day streak</dt>
            <dd>{f.streak}</dd>
          </div>
          <div data-testid="life-stat-trip">
            <dt>Next trip</dt>
            <dd>{f.tripDays === null ? '—' : f.tripDays === 0 ? 'Now' : plural(f.tripDays, 'day')}</dd>
          </div>
        </dl>
        <button type="button" className="button button-primary ld-add" onClick={() => onAdd(today)}>
          <PlusIcon size={16} /> Add task
        </button>
      </section>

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
          <span className="ld-balances-go">Which card? ›</span>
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

      <div className="ld-grid">
        <Panel name="Tasks" link="Today" onLink={() => onNavigate('today')} hidden={hidden}>
          <Big
            value={t.total === 0 ? 'Nothing due' : t.left === 0 ? 'All done' : `${t.left} left`}
            caption={`${t.done} done today${t.overdue ? ` · ${t.overdue} overdue` : ''}`}
            visual={t.total > 0 && <Ring pct={t.pct} label={`${t.pct}% of today's tasks done`} />}
            testId="life-tasks-big"
          />
          {t.next.length === 0 ? (
            <p className="ld-empty">{t.total ? 'Every task for today is done. Nice work.' : 'No tasks due today.'}</p>
          ) : (
            <ul className="ld-list">
              {t.next.map(({ task, late }) => (
                <li key={task.id} className="ld-row ld-task" data-testid="life-task">
                  <button type="button" className="ld-check" onClick={() => onToggle(task.id)} aria-label={`Mark "${task.title}" as done`} />
                  <button type="button" className="ld-row-label ld-title" onClick={() => onEdit(task)}>
                    {task.title}
                  </button>
                  {late ? <span className="ld-pill is-late">late</span> : task.time ? <span className="ld-row-value">{formatTime(task.time)}</span> : null}
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel name="Habits" link="Habits" onLink={() => onNavigate('habits')} hidden={hidden}>
          {h.total === 0 ? (
            <p className="ld-empty">
              No habits yet.{' '}
              <button type="button" className="text-button" onClick={() => onNavigate('habits')}>
                Add one
              </button>
            </p>
          ) : (
            <>
              <Big
                value={`${h.met} of ${h.total}`}
                caption={`on target${h.best ? ` · best streak ${h.best}` : ''}`}
                visual={<Ring pct={h.pct} tone="gold" label={`${h.met} of ${h.total} habits on target`} />}
                testId="life-habits-big"
              />
              <ul className="ld-list">
                {h.rows.map((r) => (
                  <li key={r.habit.id} className="ld-row" data-testid="life-habit">
                    <span className="ld-row-label">{r.habit.name}</span>
                    <span className={`ld-row-value ${r.met ? 'is-pos' : ''}`}>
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
              </ul>
              {h.more > 0 && <p className="ld-foot">+{h.more} more on the Habits page</p>}
            </>
          )}
        </Panel>

        {hp && (
          <Panel name="Health" link="Health log" onLink={() => onNavigate('health')} hidden={hidden}>
            {hp.empty ? (
              <p className="ld-empty">
                Nothing logged yet.{' '}
                <button type="button" className="text-button" onClick={() => onNavigate('health')}>
                  Log sleep, energy or weight
                </button>
              </p>
            ) : (
              <>
                <Big
                  value={hp.lastNight === null ? '—' : formatHours(hp.lastNight)}
                  caption={`sleep last night${hp.avgSleep !== null ? ` · 7-day average ${formatHours(hp.avgSleep)}` : ''}`}
                  visual={
                    <div className="ld-bars" role="img" aria-label="Sleep, last 7 nights">
                      {hp.nights.map((n, i) => (
                        <span
                          key={n.key}
                          className={`${n.value === null ? 'is-none' : ''} ${i === hp.nights.length - 1 ? 'is-last' : ''}`}
                          style={{ height: `${n.value === null ? 6 : Math.max(6, (n.value / maxSleep) * 100)}%` }}
                        />
                      ))}
                    </div>
                  }
                  testId="life-health-big"
                />
                <ul className="ld-list">
                  <Row label="Energy" value={hp.energy === null ? '—' : `${num(hp.energy)} of 10`} testId="life-health-row" />
                  <Row label="Weight" value={hp.weight === null ? '—' : `${num(hp.weight)} lb`} testId="life-health-row" />
                  {hp.workout && <Row label="Workout today" value={`${hp.workout.title}${hp.workout.done ? ' · Done' : ''}`} tone={hp.workout.done ? 'pos' : undefined} testId="life-health-row" />}
                </ul>
              </>
            )}
          </Panel>
        )}

        <Panel name="Important dates" link="All dates" onLink={() => onNavigate('dates')} hidden={hidden}>
          {dp.next ? (
            <Big
              value={dp.next.status.label}
              caption={`${dp.next.item.title} · ${range(dp.next.item.date, dp.next.item.endDate)}`}
              testId="life-dates-big"
            />
          ) : (
            <p className="ld-empty">
              No dates coming up.{' '}
              <button type="button" className="text-button" onClick={() => onNavigate('dates')}>
                Add one
              </button>
            </p>
          )}
          {dp.more.length > 0 && (
            <ul className="ld-list">
              {dp.more.map((m) => (
                <Row key={m.item.id} label={m.item.title} value={m.status.label} testId="life-date" />
              ))}
            </ul>
          )}
          {dp.passed > 0 && (
            <button type="button" className="ld-alert" onClick={() => onNavigate('dates')} data-testid="life-dates-passed">
              {dp.passed === 1 ? '1 past date' : `${dp.passed} past dates`} not marked done <ArrowIcon size={12} />
            </button>
          )}
          <p className="ld-foot" data-testid="life-waiting">
            {dp.waiting === 0 ? 'Nothing waiting on others' : `${plural(dp.waiting, 'thing')} waiting on others · next: ${dp.waitingFirst.title}`}
          </p>
        </Panel>

        {tp && (
          <Panel name="Travel" link="Trips" onLink={() => onNavigate('travel')} hidden={hidden}>
            {tp.trip ? (
              <>
                <Big
                  value={tp.trip.name}
                  caption={[tp.trip.destination, range(tp.trip.startDate, tp.trip.endDate)].filter(Boolean).join(' · ')}
                  visual={<Ring pct={tp.ringPct} tone="green" label={`${tp.status.label}`} />}
                  testId="life-travel-big"
                />
                <ul className="ld-list">
                  <Row label="When" value={tp.status.label} testId="life-travel-row" />
                  {tp.budget !== null && <Row label="Budget" value={`${formatMoney(tp.planned, { whole: true })} of ${formatMoney(tp.budget, { whole: true })}`} tone={tp.planned > tp.budget ? 'neg' : undefined} testId="life-travel-row" />}
                  {tp.trip.nextStep && <Row label="Next step" value={tp.trip.nextStep} testId="life-travel-row" />}
                  {tp.bucket.total > 0 && <Row label="Travel goals" value={`${tp.bucket.done} of ${tp.bucket.total} done`} testId="life-travel-row" />}
                </ul>
              </>
            ) : (
              <>
                <p className="ld-empty">
                  No trip planned with dates.{' '}
                  <button type="button" className="text-button" onClick={() => onNavigate('travel')}>
                    Plan one
                  </button>
                </p>
                {tp.bucket.total > 0 && (
                  <ul className="ld-list">
                    <Row label="Travel goals" value={`${tp.bucket.done} of ${tp.bucket.total} done`} testId="life-travel-row" />
                  </ul>
                )}
              </>
            )}
            {study && (
              <button type="button" className="ld-money" data-testid="life-learning" onClick={() => onNavigate(study.topicId ? `learning:topic:${study.topicId}` : 'learning')}>
                <span>
                  <strong>{study.running ? 'Studying now' : 'Learning'}</strong> · {study.what} · {study.week} this week
                  {study.streak > 1 ? ` · ${study.streak}-day streak` : ''}
                </span>
                <ArrowIcon size={12} />
              </button>
            )}
            {needs > 0 && (
              <button type="button" className="ld-money" data-testid="life-attention" onClick={() => onNavigate('learning:analytics:all')}>
                <span>
                  <strong>Study</strong> · {needs} thing{needs === 1 ? '' : 's'} need{needs === 1 ? 's' : ''} attention
                </span>
                <ArrowIcon size={12} />
              </button>
            )}
            {course && (
              <button type="button" className="ld-money" data-testid="life-course" onClick={() => onNavigate(`learning:course:${course.id}`)}>
                <span>
                  <strong>{course.name}</strong> · Module {course.n} of {course.of}
                  {course.due ? ` · ${course.behind > 0 ? `${course.behind} day${course.behind === 1 ? '' : 's'} behind` : `due ${shortKey(course.due)}`}` : ''}
                </span>
                <ArrowIcon size={12} />
              </button>
            )}
            {reading && (
              <button type="button" className="ld-money" data-testid="life-reading" onClick={() => onNavigate('books')}>
                <span>
                  <strong>Reading</strong> · {reading}
                </span>
                <ArrowIcon size={12} />
              </button>
            )}
          </Panel>
        )}

        <Panel name="Projects" hidden={hidden}>
          {pp.active === 0 ? (
            <p className="ld-empty">No active projects.</p>
          ) : (
            <>
              <Big
                value={`${pp.active} active`}
                caption={`${pp.done} of ${plural(pp.total, 'task')} done`}
                visual={<Ring pct={pp.pct} label={`${pp.pct}% of project tasks done`} />}
                testId="life-projects-big"
              />
              <ul className="ld-list">
                {pp.rows.map((r) => (
                  <li key={r.project.id} className="ld-row" data-testid="life-project">
                    <button type="button" className="ld-row-label ld-title" onClick={() => onNavigate(`project:${r.project.id}`)}>
                      <span className="diamond" style={{ '--project': r.project.color }} aria-hidden="true" />
                      {r.project.name}
                    </button>
                    <span className="ld-row-value">{r.total === 0 ? 'No tasks yet' : `${r.done} of ${r.total}`}</span>
                  </li>
                ))}
              </ul>
              {pp.more > 0 && <p className="ld-foot">+{pp.more} more in the sidebar</p>}
            </>
          )}
          <button type="button" className="ld-money" data-testid="life-money" onClick={() => onNavigate('bills')}>
            <strong>Money</strong> ·{' '}
            {pp.bills.count === 0
              ? 'no bills due in the next 7 days'
              : `${plural(pp.bills.count, 'bill')} due in 7 days${pp.bills.total > 0 ? ` · ${formatMoney(pp.bills.total)}` : ''}${pp.bills.someMissing && pp.bills.total > 0 ? ' (some have no amount)' : ''}`}
            <ArrowIcon size={12} />
          </button>
        </Panel>
      </div>

      {hidden.narrow && (
        <button type="button" className="button button-ghost dash-edit-home" onClick={() => setEditing(true)}>
          <PencilIcon size={14} /> Edit Dashboard
        </button>
      )}
      {editing && <EditDialog hidden={hidden} onClose={() => setEditing(false)} />}
    </div>
  )
}

/** A labelled list on the phone Home: a small gold heading with an optional link on the right. */
function PhoneSection({ title, link, onLink, hidden, children }) {
  if (hidden.isFolded(title)) return null
  return (
    <section className="ph-sec" aria-label={title} data-testid="phone-home-section">
      <div className="ph-sec-head">
        <h2>{title}</h2>
        {link && (
          <button type="button" className="ph-sec-link" onClick={onLink}>
            {link} ›
          </button>
        )}
      </div>
      {children}
    </section>
  )
}

/**
 * Step 97: the phone Home (NB "curved band" + HM1 "plain list"). A navy band carries on from
 * the top bar and ends in a wide curve, with the greeting and four numbers. Below it, no
 * cards: Today (tick tasks off), Habits as chips (tap to add 1), Coming up and You.
 */
function PhoneHome({ f, hp, dp, pp, tp, reading, study, course, needs = 0, name, now, today, onNavigate, onToggle, onEdit, onLogHabit, onGoToSettings, balancesDue, cardDue, reviewReady }) {
  const hidden = useFolds(PHONE_HIDDEN_KEY, [])
  const [editing, setEditing] = useState(false)
  const t = f.tasks
  const h = f.habits
  const coming = phoneComingUp(dp, pp, tp, balancesDue, cardDue, reviewReady)
  const stats = [
    ['left today', t.left, 'life-stat-left'],
    ['done this week', f.doneWeek, 'life-stat-week'],
    ['day streak', f.streak, 'life-stat-streak'],
    ...(f.tripDays === null ? [] : [['days to trip', f.tripDays, 'life-stat-trip']]),
  ]
  const you = []
  if (hp && !hp.empty && hp.lastNight !== null) you.push({ id: 'sleep', label: `Slept ${formatHours(hp.lastNight)}`, value: hp.energy === null ? '' : `energy ${num(hp.energy)} of 10`, view: 'health' })
  if (hp?.workout) you.push({ id: 'workout', label: hp.workout.title, value: hp.workout.done ? 'Done' : 'Today', view: 'health' })
  if (reading) you.push({ id: 'reading', label: `Reading ${reading.split(' · ')[0]}`, value: reading.split(' · ')[1] ?? '', view: 'books' })
  if (study) you.push({ id: 'learning', label: `${study.running ? 'Studying now' : 'Studying'} ${study.what}`, value: `${study.week} this week`, view: study.topicId ? `learning:topic:${study.topicId}` : 'learning' })
  if (course) you.push({ id: 'course', label: `${course.name} · Module ${course.n} of ${course.of}`, value: course.due ? (course.behind > 0 ? `${course.behind}d behind` : `due ${shortKey(course.due)}`) : '', view: `learning:course:${course.id}` })
  if (needs) you.push({ id: 'attention', label: 'Study · needs attention', value: `${needs} thing${needs === 1 ? '' : 's'}`, view: 'learning:analytics:all' })

  return (
    <div className="view life-dash phone-home">
      <section className="ph-band" aria-label="Today at a glance" data-testid="life-hero">
        <p className="ph-date">{formatLongDate(now)}</p>
        <h1>
          {greetingFor(now)}
          {name ? `, ${name}` : ''}.
        </h1>
        <p className="ph-line" data-testid="life-hero-line">
          {phoneBandLine(f)}
        </p>
        <dl className="ph-stats">
          {stats.map(([label, value, testId]) => (
            <div key={testId} data-testid={testId}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      </section>

      {!name && (
        <p className="ph-note">
          Want a personal greeting?{' '}
          <button type="button" className="text-button" onClick={onGoToSettings}>
            Add your name in Settings
          </button>
        </p>
      )}

      <PhoneSection title="Today" link="All tasks" onLink={() => onNavigate('today')} hidden={hidden}>
        {t.next.length === 0 ? (
          <p className="ph-empty">{t.total ? 'Every task for today is done. Nice work.' : 'No tasks due today.'}</p>
        ) : (
          <ul className="ph-list">
            {t.next.map(({ task, late }) => (
              <li key={task.id} className="ph-row" data-testid="life-task">
                <button type="button" className="ld-check" onClick={() => onToggle(task.id)} aria-label={`Mark "${task.title}" as done`} />
                <button type="button" className="ph-row-label ld-title" onClick={() => onEdit(task)}>
                  {task.title}
                </button>
                {late ? <span className="ld-pill is-late">late</span> : task.time ? <span className="ph-row-value">{formatTime(task.time)}</span> : null}
              </li>
            ))}
            {t.left > t.next.length && (
              <li className="ph-row">
                <button type="button" className="ph-more" onClick={() => onNavigate('today')}>
                  +{t.left - t.next.length} more today
                </button>
              </li>
            )}
          </ul>
        )}
      </PhoneSection>

      {h.total > 0 && (
        <PhoneSection title="Habits" link="Habits" onLink={() => onNavigate('habits')} hidden={hidden}>
          <div className="ph-chips">
            {h.rows.map((r) =>
              r.met ? (
                <span key={r.habit.id} className="ph-chip is-met" data-testid="life-habit">
                  <CheckIcon size={12} /> {r.habit.name}
                </span>
              ) : (
                <button
                  key={r.habit.id}
                  type="button"
                  className="ph-chip"
                  data-testid="life-habit"
                  onClick={() => onLogHabit(r.habit.id, today, 1)}
                  aria-label={`Add 1 to "${r.habit.name}" for today (${num(r.done)} of ${num(r.target)})`}
                >
                  {r.habit.name} <span className="ph-chip-count">{num(r.done)}/{num(r.target)}</span> <PlusIcon size={12} />
                </button>
              ),
            )}
            {h.more > 0 && (
              <button type="button" className="ph-chip is-more" onClick={() => onNavigate('habits')}>
                +{h.more} more
              </button>
            )}
          </div>
        </PhoneSection>
      )}

      <PhoneSection title="Coming up" link="Dates" onLink={() => onNavigate('dates')} hidden={hidden}>
        {coming.passed > 0 && (
          <button type="button" className="ph-alert" onClick={() => onNavigate('dates')} data-testid="life-dates-passed">
            {coming.passed === 1 ? '1 past date' : `${coming.passed} past dates`} not marked done <ArrowIcon size={12} />
          </button>
        )}
        {coming.rows.length === 0 ? (
          <p className="ph-empty">Nothing coming up.</p>
        ) : (
          <ul className="ph-list">
            {coming.rows.map((r) => (
              <li key={r.id}>
                <button type="button" className={`ph-row ph-row-link ${r.tone ? `is-${r.tone}` : ''}`} onClick={() => onNavigate(r.view)} data-testid="life-coming">
                  <span className="ph-row-label">{r.label}</span>
                  <span className="ph-row-value">{r.value}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </PhoneSection>

      {you.length > 0 && (
        <PhoneSection title="You" hidden={hidden}>
          <ul className="ph-list">
            {you.map((r) => (
              <li key={r.id}>
                <button type="button" className="ph-row ph-row-link" onClick={() => onNavigate(r.view)} data-testid="life-you">
                  <span className="ph-row-label">{r.label}</span>
                  <span className="ph-row-value">{r.value}</span>
                </button>
              </li>
            ))}
          </ul>
        </PhoneSection>
      )}

      <button type="button" className="ph-edit" onClick={() => setEditing(true)}>
        <PencilIcon size={13} /> Edit Dashboard
      </button>
      {editing && <EditDialog hidden={hidden} names={PHONE_SECTIONS} what="sections" onClose={() => setEditing(false)} />}
    </div>
  )
}
