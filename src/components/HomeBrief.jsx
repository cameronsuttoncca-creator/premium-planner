// The computer Home (Meridian, "The brief", in tiles): the date and greeting, one sentence that sums
// up the day, then three figure tiles (left to spend, net worth, next payday) and three cards side by
// side in priority order, where everything shows exactly once: what needs you, today's tasks, what is
// coming. Under them: habits, what is done today, and the next 7 days folded into one row. Everything
// else has its own page in the sidebar. The phone Home is PhoneHome in LifeDashboard.jsx.

import { useState } from 'react'
import { formatLongDate, fromDateKey, greetingFor, todayKey } from '../lib/dates'
import { formatTimeRange } from '../lib/time'
import { formatMoney } from '../lib/money'
import { getPriority } from '../lib/constants'
import { needsCover } from '../lib/homeNeeds'
import { habitsPanel } from '../lib/lifeDash'
import { homeBrief, homeComing, homeFigures, homeToday, nextSevenDays } from '../lib/homeRooms'
import { ArrowIcon, CalendarIcon, CheckIcon, ChevronIcon, PlusIcon, SyncIcon } from './Icons'

const WEEK_OPEN_KEY = 'premium-planner:home-week-open'
const ROWS_SHOWN = 5 // in each card; more than this fold behind the link at its bottom
const HABITS_SHOWN = 8
const DAY_ITEMS = 4

const num = (n) => Number(n).toLocaleString(undefined, { maximumFractionDigits: 2 })
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`
const whole = (n) => formatMoney(n, { whole: true })
const clock = (now) => `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
const weekday = (key, style = 'short') => fromDateKey(key).toLocaleDateString(undefined, { weekday: style })
const monthDay = (key) => fromDateKey(key).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
const inDays = (days) => (days === 0 ? 'today' : days === 1 ? 'tomorrow' : `in ${days} days`)
const laterText = (n) => (n.later === 1 ? 'tomorrow' : 'next week')

/** Whether the "Next 7 days" row is open, remembered on this device (closed until you open it). */
function useWeekOpen() {
  const [open, setOpen] = useState(() => {
    try {
      return localStorage.getItem(WEEK_OPEN_KEY) === '1'
    } catch {
      return false
    }
  })
  const set = (next) => {
    setOpen(next)
    try {
      localStorage.setItem(WEEK_OPEN_KEY, next ? '1' : '0')
    } catch {
      /* not saved; still works until the app is closed */
    }
  }
  return [open, set]
}

/** What kind of thing a Needs you item is, from its id (see lib/homeNeeds.js). */
function needKind(n) {
  const id = n.id
  if (id.startsWith('bill')) return 'Bill'
  if (id.startsWith('tasks')) return 'Task'
  if (id.startsWith('waiting')) return 'Waiting on someone'
  if (id.startsWith('date')) return 'Date'
  if (id === 'sync') return 'Sync'
  if (id.startsWith('review')) return 'Year in review'
  if (id === 'card') return 'Cards'
  return 'Money'
}

/** A Needs you label in two parts, so a long name is shortened and what is wrong ("is 5 days late") still shows. */
function NeedLabel({ label }) {
  const [, what, state] = /^(.+?)( is (?:\d+ days? (?:late|overdue)|due (?:today|tomorrow|in \d+ days)))$/.exec(label) ?? [null, label, null]
  return (
    <span className="hm-title hm-need-label" data-testid="need-label" title={label}>
      <span>{what}</span>
      {state && <span>{state}</span>}
    </span>
  )
}

/** The line under it: what kind of thing and its amount or note; a group ("3 tasks are overdue") only needs the note. */
function needDetail(n) {
  const extra = n.value != null ? formatMoney(Math.abs(n.value)) : n.note
  if (extra && n.value == null && /^\d+ /.test(n.label)) return extra[0].toUpperCase() + extra.slice(1)
  return [needKind(n), extra].filter(Boolean).join(' · ')
}

/** The small square at the start of a Needs you row: a count when the row speaks for several things. */
function NeedMark({ n }) {
  const several = /^(\d+) /.exec(n.label)?.[1]
  const kind = needKind(n)
  const inner = several ? several : kind === 'Date' ? <CalendarIcon size={15} /> : kind === 'Sync' ? <SyncIcon size={15} /> : n.tone === 'bad' ? '!' : kind === 'Money' || kind === 'Bill' || kind === 'Cards' ? '$' : <ArrowIcon size={15} />
  return (
    <span className={`hm-mark is-${n.tone}`} aria-hidden="true">
      {inner}
    </span>
  )
}

/** One of the three cards: title and count, rows, and the link to the rest at the bottom (`foot`). */
function Group({ title, note, noteTestId, side, testId, foot, children }) {
  return (
    <section className="hm-card hm-group" aria-label={title} data-testid={testId}>
      <header className="hm-group-head">
        <h2 className="hm-group-title">{title}</h2>
        {note && (
          <span className="hm-sub" data-testid={noteTestId}>
            {note}
          </span>
        )}
        {side && <span className="hm-group-side">{side}</span>}
      </header>
      {children}
      {foot && <div className="hm-group-foot">{foot}</div>}
    </section>
  )
}

/** What a card says when it has no rows. */
function Empty({ icon, title, testId, children }) {
  return (
    <div className="hm-empty">
      <span className="hm-mark" aria-hidden="true">
        {icon}
      </span>
      <p className="hm-empty-title" data-testid={testId}>
        {title}
      </p>
      <p className="hm-sub">{children}</p>
    </div>
  )
}

/** A task you can tick off; the rest of the row opens it for editing (.hm-open covers it). */
function TaskRow({ task, project, detail, right, onToggle, onEdit, need = null }) {
  const bits = [project?.name, task.priority === 'critical' || task.priority === 'high' ? getPriority(task.priority).label : null].filter(Boolean)
  return (
    <li className="hm-row" data-testid="life-task" data-need={need?.id}>
      <span className="hm-lead">
        <button type="button" className="hm-check" onClick={() => onToggle(task.id)} aria-label={`Mark "${task.title}" as done`} />
      </span>
      <span className="hm-main">
        <button type="button" className="hm-title hm-open" onClick={() => onEdit(task)} aria-label={`Open "${task.title}"`} title={task.title}>
          {task.title}
        </button>
        <span className="hm-line">
          <span className="hm-detail">
            Task
            {detail && <> · {detail}</>}
            {bits.map((b) => ` · ${b}`).join('')}
          </span>
          {right}
        </span>
      </span>
    </li>
  )
}

export function HomeBrief({
  f,
  tasks,
  projects = [],
  habits = [],
  bills,
  dates,
  travel,
  budget,
  paychecks,
  needsList,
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
  const today = todayKey(now)
  const [weekOpen, setWeekOpen] = useWeekOpen()
  const [allNeeds, setAllNeeds] = useState(false)
  const [allComing, setAllComing] = useState(false)
  const { showing, hidden } = needsList
  const figures = homeFigures({ budget, paychecks }, today)
  const day = homeToday(tasks, today, clock(now))
  const brief = homeBrief({ needs: showing.length, left: figures.left, tasks: f.tasks, nextTimed: day.nextTimed, routinesLeft: f.routinesLeft, payday: figures.payday }, today)
  const coming = homeComing({ bills, dates, paychecks, travel }, today, { cover: needsCover({ bills, dates }, today) })
  const week = nextSevenDays({ tasks, bills, dates, paychecks, travel }, today)
  const projectOf = (task) => projects.find((p) => p.id === task.projectId) ?? null
  const h = habitsPanel(habits, today, HABITS_SHOWN) // the band has room for more than the phone's four

  // A single overdue task on the Needs you list is shown as the task itself, so it can be ticked here.
  const taskOfNeed = (n) => (n.taskId && n.id.startsWith('tasks-') ? (tasks.find((t) => t.id === n.taskId) ?? null) : null)
  const needs = allNeeds ? showing : showing.slice(0, ROWS_SHOWN)
  const todayRows = day.open.slice(0, ROWS_SHOWN)
  const comingRows = allComing ? coming : coming.slice(0, ROWS_SHOWN)

  const openItem = (item) => {
    if (item.kind === 'task') onEdit(item.task)
    else if (item.kind === 'bill') onNavigate('bills')
    else if (item.kind === 'payday') onNavigate('paychecks')
    else if (item.kind === 'date') onNavigate('dates')
    else onNavigate('travel')
  }

  const later = (n) => (
    <button type="button" className="hm-link is-quiet" onClick={() => needsList.putOff(n)} aria-label={`Later: hide "${n.label}" until ${laterText(n)}`} title={`Hide until ${laterText(n)}`}>
      Later
    </button>
  )

  const weekCounts = (() => {
    const c = {}
    for (const d of week) for (const i of d.items) c[i.kind] = (c[i.kind] ?? 0) + 1
    const bits = [c.task && plural(c.task, 'task'), c.bill && plural(c.bill, 'bill'), c.payday && plural(c.payday, 'payday'), c.date && plural(c.date, 'date'), c.trip && plural(c.trip, 'trip')].filter(Boolean)
    return bits.length ? bits.join(' · ') : 'Nothing planned'
  })()

  return (
    <div className="view is-wide hm-home">
      <header className="hm-head" aria-label="Today at a glance" data-testid="life-hero">
        <div className="hm-head-text">
          <p className="hm-crumb">{formatLongDate(now)}</p>
          <h1>
            {greetingFor(now)}
            {name ? `, ${name}` : ''}.
          </h1>
          <p className="hm-brief" data-testid="life-hero-line">
            {brief.map((p, i) => (
              <span key={p.id} className={`is-${p.tone}`}>
                {i > 0 ? ' ' : ''}
                {p.text}
              </span>
            ))}
          </p>
          {!name && (
            <p className="hm-sub hm-name-note">
              Want a personal greeting?{' '}
              <button type="button" className="hm-link" onClick={onGoToSettings}>
                Add your name in Settings
              </button>
            </p>
          )}
        </div>
        <button type="button" className="button button-primary hm-add" onClick={() => onAdd(today)}>
          <PlusIcon size={15} /> Add task
        </button>
      </header>

      {/* ---------- Three figures ---------- */}
      <aside className="hm-figures" aria-label="Key figures">
        <button type="button" className="hm-card hm-stat" onClick={() => onNavigate('budget')} data-testid="home-left">
          <span className="hm-label">Left to spend</span>
          {figures.left ? (
            <>
              <span className={`hm-big ${figures.left.remaining < 0 ? 'is-bad' : ''}`}>
                {figures.left.remaining < 0 ? '−' : ''}
                {whole(Math.abs(figures.left.remaining))}
              </span>
              <span className="hm-bar" aria-hidden="true">
                <i style={{ width: `${figures.left.pct}%` }} />
              </span>
              <span className="hm-sub">
                {figures.left.remaining < 0 ? `Over this month’s plan of ${whole(figures.left.planned)}` : `${plural(figures.left.daysLeft, 'day')} left · about ${whole(figures.left.perDay)} a day`}
              </span>
            </>
          ) : (
            <>
              <span className="hm-sub">Plan this month’s budget to see what is left.</span>
              <span className="hm-link">Open Budget</span>
            </>
          )}
        </button>
        <button type="button" className="hm-card hm-stat" onClick={() => onNavigate(figures.netWorth != null ? 'finance:netWorth' : 'finance:accounts')}>
          <span className="hm-label">Net worth</span>
          {figures.netWorth != null ? (
            <>
              <span className="hm-big" data-testid="home-net-worth">
                {whole(figures.netWorth)}
              </span>
              {figures.change && figures.change.change !== 0 && (
                <span className={`hm-sub ${figures.change.change > 0 ? 'is-good' : 'is-bad'}`}>
                  {figures.change.change > 0 ? '+' : '−'}
                  {whole(Math.abs(figures.change.change))} since {figures.change.since}
                </span>
              )}
            </>
          ) : (
            <>
              <span className="hm-sub">Shows once your accounts are in the app or your spreadsheet is linked.</span>
              <span className="hm-link">Add accounts</span>
            </>
          )}
        </button>
        <button type="button" className="hm-card hm-stat" onClick={() => onNavigate('paychecks')} data-testid="home-payday">
          <span className="hm-label">Next payday</span>
          {figures.payday ? (
            <>
              <span className="hm-big">
                {weekday(figures.payday.date)} {Number(figures.payday.date.slice(8, 10))}
              </span>
              <span className="hm-sub">{[figures.payday.amount != null ? formatMoney(figures.payday.amount) : null, figures.payday.name, inDays(figures.payday.days)].filter(Boolean).join(' · ')}</span>
            </>
          ) : (
            <>
              <span className="hm-sub">No payday planned yet.</span>
              <span className="hm-link">Plan a paycheck</span>
            </>
          )}
        </button>
      </aside>

      <div className="hm-list" role="group" aria-label="Your day, in order">
        {/* ---------- Needs you ---------- */}
        <Group
          title="Needs you"
          testId="needs-box"
          note={showing.length && !hidden.length ? (showing.some((n) => n.tone === 'bad') ? 'Do these first' : plural(showing.length, 'thing')) : null}
          side={
            hidden.length > 0 && (
              <>
                {hidden.length} put off ·{' '}
                <button type="button" className="hm-link" onClick={needsList.showHidden}>
                  Show {hidden.length === 1 ? 'it' : 'them'} again
                </button>
              </>
            )
          }
          foot={
            showing.length > ROWS_SHOWN && (
              <button type="button" className="hm-link" onClick={() => setAllNeeds(!allNeeds)} aria-expanded={allNeeds}>
                {allNeeds ? 'Show fewer' : `See all ${showing.length}`}
              </button>
            )
          }
        >
          {showing.length === 0 ? (
            <Empty icon={<CheckIcon size={15} />} title="Nothing needs you" testId="needs-clear">
              Late bills, overdue tasks and dates to act on show here.
            </Empty>
          ) : (
            <ul className="hm-rows" data-testid="needs-all">
              {needs.map((n) => {
                const task = taskOfNeed(n)
                if (task)
                  return (
                    <TaskRow
                      key={n.id}
                      task={task}
                      need={n}
                      project={projectOf(task)}
                      detail={<span className="is-bad">{n.label.slice(task.title.length + 4)}</span>}
                      right={<span className="hm-row-end">{later(n)}</span>}
                      onToggle={onToggle}
                      onEdit={onEdit}
                    />
                  )
                return (
                  <li key={n.id} className="hm-row" data-testid="needs-item" data-need={n.id}>
                    <span className="hm-lead">
                      <NeedMark n={n} />
                    </span>
                    <span className="hm-main">
                      <NeedLabel label={n.label} />
                      <span className="hm-line">
                        <span className="hm-detail">{needDetail(n)}</span>
                        <span className="hm-row-end">
                          {later(n)}
                          <button type="button" className="hm-btn" onClick={() => needsList.act(n)} aria-label={`${n.action}: ${n.label}`}>
                            {n.action}
                          </button>
                        </span>
                      </span>
                    </span>
                  </li>
                )
              })}
            </ul>
          )}
        </Group>

        {/* ---------- Today ---------- */}
        <Group
          title="Today"
          testId="home-today"
          noteTestId="life-tasks-big"
          note={day.open.length ? `${plural(day.open.length, 'task')} to go` : f.tasks.left > 0 ? 'Nothing else due today' : f.tasks.total ? 'Every task for today is done' : 'No tasks due today'}
          foot={
            day.open.length > todayRows.length && (
              <button type="button" className="hm-link" onClick={() => onNavigate('today')}>
                {day.open.length - todayRows.length} more today
              </button>
            )
          }
        >
          {todayRows.length === 0 ? (
            <Empty icon={<CheckIcon size={15} />} title={f.tasks.total && !f.tasks.left ? 'All done for today' : f.tasks.left > 0 ? 'Only late tasks left' : 'Your day is clear'}>
              <button type="button" className="hm-link" onClick={() => onAdd(today)}>
                Add something for today
              </button>
            </Empty>
          ) : (
            <ul className="hm-rows">
              {todayRows.map((task) => (
                <TaskRow
                  key={task.id}
                  task={task}
                  project={projectOf(task)}
                  right={<span className="hm-row-end hm-when">{formatTimeRange(task.time, task.duration) ?? 'Any time'}</span>}
                  onToggle={onToggle}
                  onEdit={onEdit}
                />
              ))}
            </ul>
          )}
        </Group>

        {/* ---------- Coming up ---------- */}
        <Group
          title="Coming up"
          testId="home-coming"
          note={coming.length ? 'Nothing to do yet' : null}
          foot={
            coming.length > ROWS_SHOWN && (
              <button type="button" className="hm-link" onClick={() => setAllComing(!allComing)} aria-expanded={allComing}>
                {allComing ? 'Show fewer' : `${coming.length - ROWS_SHOWN} more coming up`}
              </button>
            )
          }
        >
          {coming.length === 0 ? (
            <Empty icon={<CalendarIcon size={15} />} title="Nothing coming up">
              No bills, paydays or dates in the next 7 days.
            </Empty>
          ) : (
            <ul className="hm-rows">
              {comingRows.map((c) => {
                const kind = { bill: 'Bill', payday: 'Payday', date: 'Date', trip: 'Trip' }[c.kind]
                const bits = [
                  kind,
                  c.kind === 'date' ? c.category : null,
                  c.kind === 'trip' ? c.place : null,
                  c.amount != null ? formatMoney(c.amount) : null,
                  inDays(c.days),
                  c.kind === 'bill' ? (c.autopay ? 'autopay' : 'pay by hand') : null,
                ].filter(Boolean)
                return (
                  <li key={`${c.kind}-${c.id}`}>
                    <button type="button" className="hm-row is-link" onClick={() => openItem(c)} data-testid="home-coming-row" data-kind={c.kind}>
                      <span className="hm-lead">
                        <span className={`hm-mark is-${c.kind}`} aria-hidden="true">
                          {Number(c.date.slice(8, 10))}
                        </span>
                      </span>
                      <span className="hm-main">
                        <span className="hm-title">{c.title}</span>
                        <span className="hm-line">
                          <span className="hm-detail">{bits.join(' · ')}</span>
                          <span className="hm-row-end hm-when">{c.days <= 6 ? weekday(c.date) : monthDay(c.date)}</span>
                        </span>
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </Group>
      </div>

      {/* ---------- Habits: one tap adds 1 for today ---------- */}
      {h.total > 0 && (
        <section className="hm-card hm-habits" aria-label="Habits" data-testid="home-habits">
          <button type="button" className="hm-habits-name" onClick={() => onNavigate('habits')} aria-label="Open Habits">
            <span className="hm-group-title">Habits</span>
            <span className="hm-sub">
              {h.met} of {h.total} on target
            </span>
          </button>
          <span className="hm-chips">
            {h.rows.map((r) => (
              <button
                key={r.habit.id}
                type="button"
                className={`hm-chip ${r.met ? 'is-on' : ''}`}
                data-testid="life-habit"
                onClick={() => onLogHabit(r.habit.id, today, 1)}
                aria-label={`Add 1 to "${r.habit.name}" for today (${r.met ? 'on target, ' : ''}${num(r.done)} of ${num(r.target)}${r.habit.unit ? ` ${r.habit.unit}` : ''})`}
                title="Add 1 for today"
              >
                <span className="hm-chip-dot">{r.met && <CheckIcon size={11} />}</span>
                <span className="hm-chip-name">{r.habit.name}</span>
                <span className="hm-chip-count">{r.met ? 'Done' : `${num(r.done)}/${num(r.target)}`}</span>
              </button>
            ))}
            {h.more > 0 && (
              <button type="button" className="hm-chip is-more" onClick={() => onNavigate('habits')}>
                +{h.more} more
              </button>
            )}
          </span>
        </section>
      )}

      <footer className="hm-card hm-foot">
        <span className="hm-sub hm-foot-text">
          {day.done.length === 0 ? 'Nothing done yet today' : `${day.done.length} done today: ${day.done.slice(0, 2).map((t) => t.title).join(', ')}${day.done.length > 2 ? '…' : ''}`}
          {' · '}
          <span data-testid="life-stat-week">
            <b>{f.doneWeek}</b> this week
          </span>
          {' · '}
          <span data-testid="life-stat-streak">
            <b>{f.streak}</b>-day streak
          </span>
        </span>
        <button type="button" className="hm-link" onClick={() => onNavigate('completed')}>
          Show done
        </button>
        <button type="button" className="hm-link" onClick={() => onAdd(today)}>
          + Add a task
        </button>
      </footer>

      {/* ---------- The next 7 days, folded away until asked for ---------- */}
      <section className={`hm-card hm-week ${weekOpen ? 'is-open' : ''}`} aria-label="Next 7 days" data-testid="home-week">
        <div className="hm-week-head">
          <button type="button" className="hm-week-toggle" onClick={() => setWeekOpen(!weekOpen)} aria-expanded={weekOpen} aria-controls="hm-week-days">
            <ChevronIcon size={16} className="hm-week-chevron" />
            <h2>Next 7 days</h2>
            <span className="hm-sub" data-testid="home-week-summary">
              {weekCounts}
            </span>
          </button>
          <button type="button" className="hm-link" onClick={() => onNavigate('planner')}>
            Open calendar <ArrowIcon size={12} />
          </button>
        </div>
        {weekOpen && (
          <ol className="hm-days" id="hm-week-days">
            {week.map((d, i) => {
              const date = fromDateKey(d.key)
              return (
                <li key={d.key} className={`hm-day ${i === 0 ? 'is-today' : ''}`} data-testid="home-day">
                  <button
                    type="button"
                    className="hm-day-head"
                    onClick={() => onOpenDay?.(d.key)}
                    aria-label={`Open ${date.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })} in the Planner`}
                  >
                    {i === 0 ? 'Today' : date.toLocaleDateString(undefined, { weekday: 'short' })} {date.getDate()}
                  </button>
                  {d.items.length === 0 ? (
                    <span className="hm-day-free">Free</span>
                  ) : (
                    <ul>
                      {d.items.slice(0, DAY_ITEMS).map((item) => (
                        <li key={item.id}>
                          <button type="button" className={`hm-day-item is-${item.kind}`} onClick={() => openItem(item)} title={`${{ task: 'Task', bill: 'Bill', payday: 'Payday', date: 'Date', trip: 'Trip' }[item.kind]}: ${item.title}`}>
                            {item.title}
                            {item.amount != null && ` ${whole(item.amount)}`}
                          </button>
                        </li>
                      ))}
                      {d.items.length > DAY_ITEMS && (
                        <li>
                          <button type="button" className="hm-day-more" onClick={() => onOpenDay?.(d.key)}>
                            +{d.items.length - DAY_ITEMS} more
                          </button>
                        </li>
                      )}
                    </ul>
                  )}
                </li>
              )
            })}
          </ol>
        )}
      </section>
    </div>
  )
}
