// Step 67: the Dashboard for Planner & Life ("Life areas"). The page the app opens on.
// Step 154: on a computer this is the "rooms" page (HomeRooms.jsx); on a phone it is
// short labelled lists (PhoneHome below), where "Edit Dashboard" can hide any section.

import { useState } from 'react'
import { formatLongDate, greetingFor, todayKey } from '../lib/dates'
import { formatTime } from '../lib/time'
import { formatHours } from '../lib/health'
import { datesPanel, healthPanel, heroFacts, phoneBandLine, phoneComingUp, projectsPanel, readingLine, travelPanel } from '../lib/lifeDash'
import { ArrowIcon, CheckIcon, PencilIcon, PlusIcon } from './Icons'
import { Modal } from './Modal'
import { useFolds } from '../hooks/useFolds'
import { learningLine } from '../lib/learning'
import { attention as studyAttention } from '../lib/analytics'
import { courseLine } from '../lib/courses'
import { HomeRooms } from './HomeRooms'
import { NeedsDialog, NeedsPhoneList } from './NeedsYou'
import { useNeeds } from '../hooks/useNeeds'
import { homeNeeds } from '../lib/homeNeeds'

const MONTH_ABBR = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const shortKey = (key) => `${MONTH_ABBR[Number(key.slice(5, 7)) - 1]} ${Number(key.slice(8, 10))}`

const PANELS = ['Tasks', 'Habits', 'Health', 'Important dates', 'Travel', 'Projects']
const HIDDEN_KEY = 'premium-planner:life-dash-hidden'
// Step 97: the phone Home is short labelled lists, with its own Edit Dashboard switches.
const PHONE_SECTIONS = ['Needs you', 'Today', 'Habits', 'Coming up', 'You']
const PHONE_HIDDEN_KEY = 'premium-planner:phone-home-hidden'

const num = (n) => Number(n).toLocaleString(undefined, { maximumFractionDigits: 2 })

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
  budget = null,
  paychecks = null,
  name,
  now,
  onNavigate,
  onToggle,
  onEdit,
  onLogHabit,
  onAdd,
  onOpenDay,
  onGoToSettings,
  syncNeeds = null,
  needsLater = null,
  onNeedsLater,
  onPayBill,
}) {
  const today = todayKey(now)
  const hidden = useFolds(HIDDEN_KEY, [])
  const f = heroFacts({ tasks, habits, routines, travel }, today)
  const hp = healthPanel(health, today)
  const dp = datesPanel(dates, tasks, today)
  const tp = travelPanel(travel, today)
  const reading = readingLine(books, today)
  const study = learningLine(learning, now)
  const course = learning ? courseLine(learning, now) : null
  const needs = learning && study ? studyAttention(learning, now).length : 0 // Step 118
  const pp = projectsPanel(projects, tasks, bills, today)
  // Step 193: what's waiting for you across the planner.
  const needsList = useNeeds({
    needs: homeNeeds({ tasks, bills, dates, budget, paychecks, balancesDue, cardDue, reviewReady, sync: syncNeeds }, today),
    later: needsLater,
    today,
    tasks,
    onNavigate,
    onEdit,
    onPayBill,
    onLater: onNeedsLater,
  })

  if (hidden.narrow) {
    return (
      <PhoneHome
        {...{ f, hp, dp, pp, tp, reading, study, course, needs, name, now, today, onNavigate, onToggle, onEdit, onLogHabit, onGoToSettings, balancesDue, cardDue, reviewReady, needsList }}
      />
    )
  }

  // Step 154: the computer Home is the "rooms" page (HomeRooms.jsx).
  return (
    <HomeRooms
      {...{ f, hp, dp, pp, tp, reading, study, course, needs, learning, budget, paychecks, tasks, bills, dates, travel, needsList, name, now }}
      {...{ onNavigate, onToggle, onEdit, onLogHabit, onAdd, onOpenDay, onGoToSettings }}
    />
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
function PhoneHome({ f, hp, dp, pp, tp, reading, study, course, needs = 0, name, now, today, onNavigate, onToggle, onEdit, onLogHabit, onGoToSettings, balancesDue, cardDue, reviewReady, needsList }) {
  const hidden = useFolds(PHONE_HIDDEN_KEY, [])
  const [editing, setEditing] = useState(false)
  const t = f.tasks
  const h = f.habits
  // With Needs you switched off, its notices stay in Coming up as before.
  const noNeeds = hidden.isFolded('Needs you')
  const coming = noNeeds ? phoneComingUp(dp, pp, tp, balancesDue, cardDue, reviewReady) : { ...phoneComingUp(dp, pp, tp), passed: 0 }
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

      <PhoneSection title="Needs you" link={needsList.showing.length > 0 ? 'See all' : null} onLink={() => needsList.setOpen(true)} hidden={hidden}>
        <NeedsPhoneList list={needsList} />
      </PhoneSection>
      <NeedsDialog list={needsList} />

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
