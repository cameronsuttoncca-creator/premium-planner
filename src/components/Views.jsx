// The main screens: Today, Upcoming, Completed and Settings.

import { useRef, useState } from 'react'
import { addDays, formatDueLabel, formatLongDate, fromDateKey, greetingFor, todayKey } from '../lib/dates'
import { countCompletedThisWeek, getTodayGroups, getUpcomingGroups } from '../lib/tasks'
import { finishNote, journalDays, journalStats } from '../lib/journal'
import { formatSize, parseBackupText, storageUsage, toBackupText } from '../lib/storage'
import { formatDuration, plannedTime } from '../lib/time'
import { TaskItem, TaskSection } from './TaskItem'
import { NoDateCard } from './NoDateCard'
import { PlusIcon } from './Icons'
import { ConfirmDialog, Modal } from './Modal'
import { CategorySettings } from './CategorySettings'
import { BillsImportDialog } from './Bills'
import { DatesImportDialog } from './ImportantDates'
import { parseDatesFile, planDatesImport, remindersFor } from '../lib/importantDates'
import { parseChoresFile, planChoresImport } from '../lib/chores'
import { parseTravelFile, planTravelImport } from '../lib/travel'
import { parseBooksFile, planBooksImport } from '../lib/books'
import { normalizeRecipes, parseRecipesFile, planRecipesImport } from '../lib/recipes'
import { TravelImportDialog } from './Travel'
import { describeRepeat } from '../lib/repeat'
import { parseBillsFile, planBillsImport } from '../lib/bills'
import { downloadFile } from '../lib/download'
import { KeptCopies } from './KeptCopies'
import { SettingsGroup, SettingsRow } from './SettingsCard'
import { SettingsConsole } from './SettingsConsole'
import { useNarrowScreen } from '../hooks/useNarrowScreen'
import { TodayDesk } from './TodayDesk'
import { todayList } from '../lib/timegrid'
import { streak } from '../lib/dashboard'
import { countdownGroups, daysLeft, noDateTasks, urgentTasks, waitingTasks } from '../lib/upcoming'
import { getPriority } from '../lib/constants'
import { useCategories } from '../hooks/useCategories'
import { CALENDAR_SCOPE } from '../lib/googleCalendar'
import { PHONE_SIZES, applyPhoneSize, readPhoneSize, savePhoneSize } from '../lib/phoneSize'
import { ExtraRow, ShowKinds } from './PlanExtras'
import { AGENDA_DAYS, agendaList } from '../lib/planExtras'
import { usePlanHidden } from '../hooks/usePlanHidden'
import { PhoneCompleted, PhoneToday, PhoneUpcoming } from './PlannerPhone'

function AddButton({ onClick }) {
  return (
    <button type="button" className="button button-primary fab" onClick={onClick}>
      <PlusIcon size={16} /> <span className="fab-label">Add task</span>
    </button>
  )
}

export function TodayView({ tasks, dates = [], habits = [], routines = [], onOpenDates, onOpenHabits, onLogHabit, onToggleStep, name, now, onAdd, onGoToSettings, toolbar, ...itemProps }) {
  const today = todayKey(now)
  const narrow = useNarrowScreen()
  const groups = getTodayGroups(tasks, today)
  const { overdue, dueToday, waiting, doneToday } = groups
  const remaining = overdue.length + dueToday.length
  const total = remaining + doneToday.length
  const time = plannedTime([...overdue, ...dueToday, ...waiting, ...doneToday])
  const rows = todayList(groups)
  const reminders = remindersFor(dates, today)

  const subtitle =
    (remaining === 0
      ? total === 0
        ? 'Nothing scheduled for today.'
        : 'Everything for today is done. Nice work.'
      : [`${remaining} left`, `${doneToday.length} done`, time.planned > 0 && `${formatDuration(time.planned)} planned`].filter(Boolean).join(' · ')) +
    (waiting.length > 0 ? ` · ${waiting.length} waiting on someone else` : '')
  const nameNotice = !name && (
    <div className="notice">
      Want a personal greeting?{' '}
      <button type="button" className="text-button" onClick={onGoToSettings}>
        Add your name in Settings
      </button>
    </div>
  )

  if (!narrow) {
    return (
      <div className="view today-view is-wide pa-page pa-narrow pa-today">
        <TodayDesk
          groups={groups}
          rows={rows}
          reminders={reminders}
          time={time}
          today={today}
          now={now}
          name={name}
          toolbar={toolbar}
          habits={habits}
          routines={routines}
          onAdd={onAdd}
          onOpenDates={onOpenDates}
          onOpenHabits={onOpenHabits}
          onLogHabit={onLogHabit}
          onToggleStep={onToggleStep}
          itemProps={itemProps}
        />
        {nameNotice}
      </div>
    )
  }

  return (
    <div className="view today-view">
      <header className="view-header">
        <div>
          <p className="eyebrow">{formatLongDate(now)}</p>
          <h1>
            {greetingFor(now)}
            {name ? `, ${name}` : ''}
          </h1>
          <p className="subtitle" data-testid="today-subtitle">
            {subtitle}
          </p>
        </div>
        <AddButton onClick={() => onAdd(today)} />
      </header>
      {toolbar}
      {nameNotice}
      <PhoneToday groups={groups} rows={rows} reminders={reminders} time={time} today={today} now={now} onOpenDates={onOpenDates} itemProps={itemProps} />
    </div>
  )
}

export function UpcomingView({ tasks, bills = [], paychecks = null, dates = [], travel = null, now, onAdd, onOpenDay, onSetDate, onOpenItem, toolbar, ...itemProps }) {
  const [hidden, toggleKind] = usePlanHidden()
  const today = todayKey(now)
  const narrow = useNarrowScreen()
  const categories = useCategories()
  const groups = countdownGroups(tasks, today)
  const urgent = urgentTasks(tasks, today)
  const noDate = noDateTasks(tasks)
  const waiting = waitingTasks(tasks)
  const total = getUpcomingGroups(tasks, today).reduce((n, g) => n + g.tasks.length, 0)
  const tomorrow = new Date(now)
  tomorrow.setDate(tomorrow.getDate() + 1)
  const year = today.slice(0, 4)
  const dayName = (key) =>
    fromDateKey(key).toLocaleDateString(undefined, {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      ...(key.slice(0, 4) === year ? {} : { year: 'numeric' }),
    })
  const countdown = (t) => {
    const n = daysLeft(t, today)
    return (
      <span className="countdown" data-testid="countdown">
        <span className="countdown-num">
          <b>{n}</b>
          <small>{n === 1 ? 'day' : 'days'}</small>
        </span>
      </span>
    )
  }

  const tomorrowKey = todayKey(tomorrow)
  const nextUp = urgent[0]
  const sideCards = (
    <>
      <NoDateCard tasks={noDate} today={today} onToggle={itemProps.onToggle} onEdit={itemProps.onEdit} onSetDate={onSetDate} />
      <section className={narrow ? 'dash-card budget-side-card waiting-card' : 'pa-card pa-soft waiting-card'} aria-label="Waiting on others" data-testid="upcoming-waiting">
        <h3 className="section-title tone-waiting">
          Waiting on others
          <span className="section-count">{waiting.length}</span>
        </h3>
        {waiting.length === 0 ? (
          <p className="section-empty">Nothing is waiting on someone else.</p>
        ) : (
          <ul className="waiting-list">
            {waiting.map((t) => (
              <li key={t.id}>
                <button type="button" onClick={() => itemProps.onEdit(t)} data-testid="waiting-item">
                  <span className="waiting-title">{t.title}</span>
                  <span className={`waiting-when ${t.dueDate && t.dueDate < today ? 'is-overdue' : ''}`}>
                    {t.dueDate ? formatDueLabel(t.dueDate, today) : 'No date'}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  )

  if (narrow) {
    return (
      <div className="view upcoming-view">
        <header className="view-header">
          <div>
            <p className="eyebrow">Planning ahead</p>
            <h1>Upcoming</h1>
            <p className="subtitle">{total === 0 ? 'Nothing planned yet.' : `${total} open ${total === 1 ? 'task' : 'tasks'} after today.`}</p>
          </div>
          <AddButton onClick={() => onAdd(tomorrowKey)} />
        </header>
        {toolbar}
        <PhoneUpcoming groups={groups} urgent={urgent} noDate={noDate} waiting={waiting} today={today} itemProps={itemProps} />
      </div>
    )
  }

  // Meridian (P-Upcoming-A): a day-by-day list of what is ahead, with the undated tasks in a tray beside it.
  const n = nextUp ? daysLeft(nextUp, today) : 0
  // Bills, paydays, dates and trips sit on their days among the tasks; only tasks are counted.
  const agenda = agendaList(groups, { bills, paychecks, dates, travel }, today, hidden)
  const others = agenda.some((g) => g.days.some((d) => d.extras.length))
  return (
    <div className="view upcoming-view is-wide pa-page pa-agenda">
      <header className="pa-head">
        <div className="pa-head-text">
          <p className="pa-crumb">Plan</p>
          <h1 data-testid="upcoming-headline">{total === 0 ? (others ? 'No open tasks ahead' : 'Nothing planned yet') : `${total} open ${total === 1 ? 'task' : 'tasks'} ahead`}</h1>
          <p className="pa-sentence">
            {[noDate.length > 0 && `${noDate.length} with no due date`, waiting.length > 0 && `${waiting.length} waiting on others`].filter(Boolean).join(' · ') ||
              'Tasks with a future due date, day by day'}
          </p>
        </div>
        <div className="pa-tools">
          {toolbar}
          <button type="button" className="button button-primary" onClick={() => onAdd(tomorrowKey)}>
            <PlusIcon size={16} /> Add task
          </button>
        </div>
      </header>

      <ShowKinds hidden={hidden} onToggle={toggleKind} />

      {nextUp && !hidden.has('task') && (
        <section className="pa-nextup" aria-label="Next up" data-testid="urgent-cards">
          <div className="pa-nextup-inner is-first" data-testid="urgent-card">
            <span className="pa-nextup-kicker">Next up · {getPriority(nextUp.priority).label}</span>
            <button type="button" className="pa-nextup-title" onClick={() => itemProps.onEdit(nextUp)}>
              {nextUp.title}
            </button>
            <span className="pa-nextup-when">
              {dayName(nextUp.dueDate)} · in {n} {n === 1 ? 'day' : 'days'} · {categories.get(nextUp.category).label}
            </span>
            <button type="button" className="button button-small pa-nextup-done" onClick={() => itemProps.onToggle(nextUp.id)}>
              Done
            </button>
          </div>
        </section>
      )}

      <div className="pa-split">
        <section className="pa-card pa-flush pa-ag-list" aria-label="Day by day" data-testid="countdown-list">
          {agenda.length === 0 && <p className="pa-empty">{hidden.size ? 'Nothing ahead of the kinds you chose to show.' : 'Tasks with a future due date will show up here.'}</p>}
          {agenda.map((g) => (
            <section key={g.id} className="task-section pa-ag-group" data-testid={`upcoming-${g.id}`}>
              <h3 className="section-title pa-band">
                {g.label}
                {g.tasks.length > 0 && <span className="section-count">{g.tasks.length}</span>}
              </h3>
              {g.days.map((d) => (
                <div key={d.key} className="pa-ag-day" data-day={d.key}>
                  <button
                    type="button"
                    className="countdown-date pa-ag-date"
                    onClick={() => onOpenDay?.(d.key)}
                    title="Open this day in the Calendar"
                    aria-label={`Open ${dayName(d.key)} in the Calendar`}
                  >
                    <b>{Number(d.key.slice(8))}</b>
                    <span>{fromDateKey(d.key).toLocaleDateString(undefined, g.id === 'later' ? { month: 'short' } : { weekday: 'short' })}</span>
                  </button>
                  <div className="pa-ag-items">
                    {d.extras.length > 0 && (
                      <ul className="pa-extra-rows">
                        {d.extras.map((item) => (
                          <ExtraRow key={item.id} item={item} onOpen={onOpenItem} />
                        ))}
                      </ul>
                    )}
                    {d.tasks.length > 0 && (
                      <ul className="task-list">
                        {d.tasks.map((t) => (
                          <TaskItem key={t.id} task={t} today={today} showDate={false} aside={countdown(t)} {...itemProps} />
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              ))}
            </section>
          ))}
          {others && <p className="pa-ag-note">Bills, paydays, dates and trips are listed {AGENDA_DAYS} days ahead.</p>}
        </section>
        <aside className="pa-side" aria-label="Not on the calendar yet">
          {sideCards}
        </aside>
      </div>
    </div>
  )
}

export function CompletedView({ tasks, now, toolbar, ...itemProps }) {
  const today = todayKey(now)
  const narrow = useNarrowScreen()
  const [shown, setShown] = useState(JOURNAL_PAGE)
  const days = journalDays(tasks, today)
  const stats = journalStats(tasks, today)
  const streakDays = streak(tasks, today)
  const thisWeek = countCompletedThisWeek(tasks, today)

  // Step 173 (CO1): the computer page can look at just the last 7 or 30 days.
  const [period, setPeriod] = useState('all')
  const [review, setReview] = useState(false)
  const from = period === 'all' ? '' : addDays(today, period === 'week' ? -6 : -29)
  const listed = days.filter((d) => d.key >= from)
  const doneOn = Object.fromEntries(days.map((d) => [d.key, d.done]))
  const bars = Array.from({ length: 14 }, (_, i) => {
    const key = addDays(today, i - 13)
    return { key, n: doneOn[key] ?? 0 }
  })
  const barMax = Math.max(1, ...bars.map((b) => b.n))
  const barDay = (key) => fromDateKey(key).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })

  if (narrow)
    return (
      <div className="view completed-view">
        <header className="view-header">
          <div>
            <p className="eyebrow">History</p>
            <h1>Completed</h1>
            <p className="subtitle">
              {thisWeek} {thisWeek === 1 ? 'task' : 'tasks'} completed this week.
            </p>
          </div>
        </header>
        {toolbar}
        <PhoneCompleted days={days} stats={stats} streakDays={streakDays} renderDay={(d) => <JournalDay day={d} today={today} itemProps={itemProps} />} />
      </div>
    )

  // Meridian (P-Done-A): a dated log with one summary sentence; the figures and the 14-day chart wait behind "Review".
  const PERIODS = [
    ['all', 'All'],
    ['week', '7 days'],
    ['month', '30 days'],
  ]
  return (
    <div className="view completed-view is-wide pa-page pa-narrow pa-done">
      <header className="pa-head">
        <div className="pa-head-text">
          <p className="pa-crumb">Plan</p>
          <h1 data-testid="completed-headline">
            {thisWeek} {thisWeek === 1 ? 'task' : 'tasks'} done this week
          </h1>
          <p className="pa-sentence" data-testid="done-sentence">
            <b>{stats.today}</b> done today · <b>{stats.week}</b> in the last 7 days · <b>{streakDays}</b>-day streak
            {stats.onTime !== null && (
              <>
                {' · '}
                <b>{stats.onTime}%</b> on time
              </>
            )}
          </p>
        </div>
        <div className="pa-tools">{toolbar}</div>
      </header>

      <div className="pa-bar">
        <div className="pa-seg" role="group" aria-label="Show days">
          {PERIODS.map(([id, label]) => (
            <button key={id} type="button" aria-pressed={period === id} onClick={() => setPeriod(id)}>
              {label}
            </button>
          ))}
        </div>
        <button type="button" className="button button-small pa-review-toggle" aria-expanded={review} onClick={() => setReview(!review)}>
          {review ? 'Hide review' : 'Review'}
        </button>
        <span className="pa-bar-note">Tick a box again to move a task back to To do</span>
      </div>

      {review && (
        <div className="pa-review" data-testid="done-review">
          <section className="pa-stats" aria-label="Completed at a glance" data-testid="completed-strip">
            <div data-testid="stat-today-done">
              <span className="pa-label">Done today</span>
              <b>{stats.today}</b>
              <small>{new Date(now).toLocaleDateString(undefined, { weekday: 'long' })}</small>
            </div>
            <div data-testid="stat-week-done">
              <span className="pa-label">Last 7 days</span>
              <b>{stats.week}</b>
              <small data-testid="journal-busiest">{stats.busiest ? `busiest: ${stats.busiest.label}, ${stats.busiest.count}` : 'nothing yet'}</small>
            </div>
            <div data-testid="stat-streak">
              <span className="pa-label">Streak</span>
              <b>{streakDays === 1 ? '1 day' : `${streakDays} days`}</b>
              <small>in a row with one done</small>
            </div>
            <div data-testid="stat-on-time" title="Finished on or before the due date, in the last 30 days (tasks with a due date)">
              <span className="pa-label">On time</span>
              <b>{stats.onTime === null ? '—' : `${stats.onTime}%`}</b>
              <small>{stats.dated ? `${stats.dated - stats.late} of ${stats.dated} in 30 days` : 'no due dates yet'}</small>
            </div>
          </section>
          <section className="pa-card pa-chart" aria-label="Tasks done in the last 14 days" data-testid="done-14">
            <h2 className="pa-card-title">Last 14 days</h2>
            <div className="co-bars">
              {bars.map((b) => (
                <span key={b.key} className={`co-bar ${b.key === today ? 'is-today' : ''}`} title={`${barDay(b.key)}: ${b.n} done`}>
                  <i style={{ height: `${(b.n / barMax) * 100}%` }} />
                  <span className="visually-hidden">
                    {barDay(b.key)}: {b.n} done
                  </span>
                </span>
              ))}
            </div>
            <p className="co-axis">
              <span>{barDay(bars[0].key)}</span>
              <span>Today</span>
            </p>
          </section>
        </div>
      )}

      <section className="pa-card pa-flush pa-log" aria-label="Done by day">
        {listed.length === 0 && <p className="pa-empty">{days.length ? 'Nothing finished in these days.' : 'Tasks you complete or cancel will be listed here.'}</p>}
        {listed.slice(0, shown).map((d) => (
          <DoneDay key={d.key} day={d} today={today} itemProps={itemProps} />
        ))}
      </section>
      {listed.length > shown && (
        <button type="button" className="pa-link pa-more" onClick={() => setShown((n) => n + JOURNAL_PAGE)}>
          Show earlier days
        </button>
      )}
    </div>
  )
}

/** One day of the computer's Done log: the day, how many, and calm rows with how late and when. */
function DoneDay({ day, today, itemProps }) {
  const date = fromDateKey(day.key)
  return (
    <section className="task-section pa-log-day" data-testid="journal-day" data-day={day.key}>
      <h3 className="section-title journal-head pa-log-head">
        {day.label}
        <span className="pa-log-meta">
          {!day.label.includes(',') && <span className="co-date">{date.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })} · </span>}
          <span className="journal-count">{day.done} done</span>
        </span>
      </h3>
      <ul className="task-list">
        {day.tasks.map((t) => {
          const { time, timing } = finishNote(t)
          const late = timing?.kind === 'late'
          return (
            <TaskItem
              key={t.id}
              task={t}
              today={today}
              showDate={false}
              {...itemProps}
              aside={
                <span className="pa-finish" data-testid="finish-note" title={`${t.completed ? 'Finished' : 'Cancelled'} at ${time}${t.completed && t.dueDate && !late ? ', on time' : ''}`}>
                  {t.completed && late && (
                    <span className="pa-chip is-warn">
                      {timing.days} {timing.days === 1 ? 'day' : 'days'} late
                    </span>
                  )}
                  <span className="pa-finish-time">{time}</span>
                </span>
              }
            />
          )
        })}
      </ul>
    </section>
  )
}

const JOURNAL_PAGE = 7

/** One day of the done journal: a date stamp and that day's finished and cancelled tasks. */
function JournalDay({ day, today, itemProps }) {
  const date = fromDateKey(day.key)
  return (
    <section className="task-section journal-day dash-card" data-testid="journal-day" data-day={day.key}>
      <div className="journal-stamp" aria-hidden="true">
        <span>{date.toLocaleDateString('en-US', { weekday: 'short' })}</span>
        <b>{date.getDate()}</b>
        <span>{date.toLocaleDateString('en-US', { month: 'short' })}</span>
      </div>
      <div className="journal-body">
        <h3 className="section-title journal-head">
          {day.label}
          <span className="journal-count">{day.done} done</span>
        </h3>
        <ul className="task-list">
          {day.tasks.map((t) => {
            const note = finishNote(t)
            return (
              <TaskItem
                key={t.id}
                task={t}
                today={today}
                {...itemProps}
                aside={
                  <span className="journal-note" data-testid="finish-note">
                    {note.timing && (
                      <span className={`journal-timing is-${note.timing.kind}`}>
                        {note.timing.days} {note.timing.days === 1 ? 'day' : 'days'} {note.timing.kind}
                      </span>
                    )}
                    <span className="journal-time">{note.time}</span>
                  </span>
                }
              />
            )
          })}
        </ul>
      </div>
    </section>
  )
}

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`

/** The books import confirm message (Step 89). */
function booksMessage({ add, update, goals }) {
  const finished = add.filter((b) => b.status === 'finished').length
  const reading = add.filter((b) => b.status === 'reading').length
  const parts = [`This adds ${plural(add.length, 'book', 'books')} (${finished} finished, ${reading} reading, ${add.length - finished - reading} want to read)`]
  if (update.length) parts.push(`and updates ${plural(update.length, 'book', 'books')} already in the app with the same title and author (keeping your ratings, dates and notes where the file has none)`)
  const years = Object.entries(goals).map(([y, n]) => `${y}: ${n} books`)
  return `${parts.join(' ')}. Nothing is removed.${years.length ? ` Reading goal ${years.join(', ')}.` : ''}`
}

/** The recipes import confirm message (Step 91). */
function recipesMessage({ add, update, usePlan }) {
  const parts = [`This adds ${plural(add.length, 'recipe', 'recipes')}`]
  if (update.length) parts.push(`and updates ${plural(update.length, 'recipe', 'recipes')} already in the app with the same name (keeping your stars and notes)`)
  return `${parts.join(' ')}. Nothing is removed.${usePlan ? ' Your empty meal plan gets the file’s sample week.' : ''}`
}

/** A small "dot and words" status on a Settings row (a computer's Connections page). */
function Status({ on, children }) {
  return (
    <span className="st-status">
      <span className={`st-dot ${on ? 'is-on' : ''}`} aria-hidden="true" />
      {children}
    </span>
  )
}

export function SettingsView({ data, onUpdateSettings, onReplaceAll, onImportBills, onImportDates, onImportChores, onImportTravel, onImportBooks, onImportRecipes, importCopy = null, onUndoImport, categoryActions, syncCard, installCard, workoutCard, moneyGroup, driveBackupRows, syncOn = false, openSection = null, google = null }) {
  const narrow = useNarrowScreen()
  const [nameDraft, setNameDraft] = useState(data.settings.name)
  const [phoneSize, setPhoneSize] = useState(readPhoneSize)
  const [message, setMessage] = useState(null)
  const [pendingImport, setPendingImport] = useState(null)
  const fileInput = useRef(null)
  const billsInput = useRef(null)
  const [billsImport, setBillsImport] = useState(null) // { bills, plan }
  const datesInput = useRef(null)
  const [datesImport, setDatesImport] = useState(null) // { dates, plan }
  const choresInput = useRef(null)
  const [choresImport, setChoresImport] = useState(null) // { file, plan }
  const travelInput = useRef(null)
  const booksInput = useRef(null)
  const [booksImport, setBooksImport] = useState(null) // { file, plan }
  const recipesInput = useRef(null)
  const [recipesImport, setRecipesImport] = useState(null) // { file, plan }
  const [travelImport, setTravelImport] = useState(null) // { file, plan }

  const chooseBillsFile = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    const result = parseBillsFile(await file.text())
    if (result.error) return setMessage({ tone: 'danger', text: result.error })
    setBillsImport({ bills: result.bills, plan: planBillsImport(data.bills, result.bills) })
  }

  const chooseDatesFile = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    const result = parseDatesFile(await file.text())
    if (result.error) return setMessage({ tone: 'danger', text: result.error })
    setDatesImport({ dates: result.dates, plan: planDatesImport(data.dates, result.dates) })
  }

  const chooseChoresFile = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    const result = parseChoresFile(await file.text())
    if (result.error) return setMessage({ tone: 'danger', text: result.error })
    setChoresImport({ file: result, plan: planChoresImport(data, result) })
  }

  const chooseTravelFile = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    const result = parseTravelFile(await file.text())
    if (result.error) return setMessage({ tone: 'danger', text: result.error })
    setTravelImport({ file: result, plan: planTravelImport(data.travel, result) })
  }

  const chooseBooksFile = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    const result = parseBooksFile(await file.text())
    if (result.error) return setMessage({ tone: 'danger', text: result.error })
    setBooksImport({ file: result, plan: planBooksImport(data.books ?? { items: [], goals: {} }, result) })
  }

  const chooseRecipesFile = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    const result = parseRecipesFile(await file.text())
    if (result.error) return setMessage({ tone: 'danger', text: result.error })
    setRecipesImport({ file: result, plan: planRecipesImport(data.recipes ?? normalizeRecipes(null), result) })
  }

  const saveName = (e) => {
    e.preventDefault()
    onUpdateSettings({ name: nameDraft.trim() })
    setMessage({ tone: 'success', text: 'Name saved.' })
  }

  const exportBackup = () => {
    const now = new Date()
    downloadFile(`premium-planner-backup-${todayKey(now)}.json`, toBackupText(data, now))
    onUpdateSettings({ lastBackupAt: now.toISOString() })
    setMessage({ tone: 'success', text: `Backup downloaded (${data.tasks.length} tasks).` })
  }

  const chooseFile = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    try {
      const parsed = parseBackupText(await file.text())
      setPendingImport(parsed)
    } catch (err) {
      setMessage({ tone: 'danger', text: err.message })
    }
  }

  const lastBackup = data.settings.lastBackupAt
    ? new Date(data.settings.lastBackupAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
    : 'Never'

  // Step 121: how full this browser's storage is, and the copy from before the last import.
  const usage = storageUsage()
  const usedShare = usage.used / usage.limit
  const [confirmUndo, setConfirmUndo] = useState(false)
  const importWhen = importCopy ? new Date(importCopy.at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : null

  const ago = (iso) => (iso ? Math.floor((Date.now() - new Date(iso).getTime()) / 86400000) : null)
  const lastAnyBackup = [data.settings.lastBackupAt, data.settings.driveBackupAt].filter(Boolean).sort().at(-1) ?? null
  const backupDays = ago(lastAnyBackup)
  const defaultCat = data.categories.find((c) => c.id === data.settings.defaultCategory)
  const IMPORTS = [
    ['bills', 'Bills', 'Adds new bills or fills in amounts and autopay on ones you have. You review every change.', billsInput],
    ['dates', 'Important dates', 'Birthdays, renewals and deadlines. Same titles are updated; the rest are added.', datesInput],
    ['chores', 'Chores', 'Daily chores become routine steps; weekly and monthly ones become repeating tasks.', choresInput],
    ['travel', 'Travel', 'Trips with budgets and costs, bucket list goals, places you have been, and your Travel Log.', travelInput],
    ['books', 'Books', 'Your reading list with status, rating, finish date and notes, plus your yearly goal.', booksInput],
    ['recipes', 'Recipes', 'Recipes with ingredients, steps, nutrition and swaps, plus a sample meal week.', recipesInput],
  ]
  const [importKind, setImportKind] = useState('bills')
  const kind = IMPORTS.find((k) => k[0] === importKind) ?? IMPORTS[0]

  const nameRow = (
      <SettingsRow
        title="Your name"
        note="Used in the greeting on Home and Today."
        control={
          <form className="inline-form" onSubmit={saveName}>
            <input
              type="text"
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              placeholder="Your first name"
              maxLength={40}
              aria-label="Your name"
            />
            <button type="submit" className="button button-primary button-small">
              Save
            </button>
          </form>
        }
      />
  )
  const lookRow = (
      <SettingsRow
        title="Look"
        testId="look-card"
        note="Colours for the whole app, on every signed-in device."
        control={
          <div className="look-pills" role="radiogroup" aria-label="Look">
            {[
              ['wealth', 'Light'],
              ['navy', 'Dark'],
            ].map(([id, label]) => (
              <label key={id} className={`look-pill ${data.settings.look === id ? 'is-selected' : ''}`}>
                <input
                  type="radio"
                  name="look"
                  value={id}
                  checked={data.settings.look === id}
                  onChange={() => onUpdateSettings({ look: id })}
                />
                {label}
              </label>
            ))}
          </div>
        }
      />
  )
  const sizeRow = (
      <SettingsRow
        title="Size on a phone"
        testId="phone-size"
        note="Fits more on a phone screen. This device only."
        control={
          <div className="look-pills" role="radiogroup" aria-label="Size on a phone">
            {PHONE_SIZES.map((n) => (
              <label key={n} className={`look-pill ${phoneSize === n ? 'is-selected' : ''}`}>
                <input
                  type="radio"
                  name="phone-size"
                  value={n}
                  checked={phoneSize === n}
                  onChange={() => {
                    savePhoneSize(n)
                    applyPhoneSize(n)
                    setPhoneSize(n)
                  }}
                />
                {n}%
              </label>
            ))}
          </div>
        }
      />
  )
  const storageRow = (
      <SettingsRow
        title="Storage used"
        testId="storage-used"
        note={
          <>
            <span className={usedShare > 0.8 ? 'is-warn' : ''}>
              {formatSize(usage.used)} of about {formatSize(usage.limit)} in this browser
            </span>
            <span className="setting-when">
              Your data {formatSize(usage.data)}
              {usage.copies > 0 && ` · safety copies ${formatSize(usage.copies)}`}. Old copies are cleared automatically.
            </span>
            <span className={`storage-meter ${usedShare > 0.8 ? 'is-warn' : ''}`} aria-hidden="true">
              <span style={{ width: `${Math.min(100, Math.max(1, usedShare * 100))}%` }} />
            </span>
          </>
        }
      />
  )
  const undoRow = (
      <SettingsRow
        title="Undo last import"
        testId="undo-import"
        note={importCopy ? `Puts everything back as it was just before: ${importCopy.label} · ${importWhen}` : 'A copy is kept before every import or restore, so it can be undone.'}
        control={
          importCopy &&
          (confirmUndo ? (
            <span className="undo-confirm">
              <button
                type="button"
                className="button button-danger button-small"
                onClick={() => {
                  setConfirmUndo(false)
                  const label = importCopy.label
                  setMessage(onUndoImport() ? { tone: 'success', text: `${label} undone: everything is back as it was before.` } : { tone: 'danger', text: 'The copy could not be read, so nothing changed.' })
                }}
              >
                Yes, undo
              </button>
              <button type="button" className="button button-ghost button-small" onClick={() => setConfirmUndo(false)}>
                Cancel
              </button>
            </span>
          ) : (
            <button type="button" className="button button-ghost button-small" onClick={() => setConfirmUndo(true)}>
              Undo import…
            </button>
          ))
        }
      />
  )
  const downloadRow = (
      <SettingsRow
        title="Download a backup"
        testId="backup-row"
        note={
          <>
            Everything in the app as one file you can keep anywhere. <span className="setting-when">Last download: {lastBackup}</span>
          </>
        }
        control={
          <button type="button" className={`button ${narrow ? 'button-primary' : 'button-ghost'} button-small`} onClick={exportBackup}>
            Download backup
          </button>
        }
      />
  )
  const restoreFileRow = (
      <SettingsRow
        title="Restore from a backup"
        note="Replaces everything in the app. You see what the file holds first."
        control={
          <button type="button" className="button button-ghost button-small" onClick={() => fileInput.current?.click()}>
            Restore from backup…
          </button>
        }
      />
  )
  const importRows = (
    <SettingsGroup title="Import">
      <SettingsRow
        title="What’s in the file"
        testId="import-picker"
        note={kind[2]}
        control={
          <div className="sc-import">
            <select value={importKind} onChange={(e) => setImportKind(e.target.value)} aria-label="Kind of file">
              {IMPORTS.map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
            <button type="button" className="button button-primary button-small" onClick={() => kind[3].current?.click()}>
              Choose file…
            </button>
          </div>
        }
      />
      <p className="sc-foot-note">Nothing already in the app is removed. Every import shows what will change before it does.</p>
    </SettingsGroup>
  )
  // The file pickers stay on the page whichever section is open.
  const fileInputs = (
    <>
      <input ref={fileInput} type="file" accept="application/json,.json" onChange={chooseFile} hidden data-testid="import-input" />
      <input ref={billsInput} type="file" accept="application/json,.json" onChange={chooseBillsFile} hidden data-testid="bills-import-input" />
      <input ref={datesInput} type="file" accept="application/json,.json" onChange={chooseDatesFile} hidden data-testid="dates-import-input" />
      <input ref={choresInput} type="file" accept="application/json,.json" onChange={chooseChoresFile} hidden data-testid="chores-import-input" />
      <input ref={travelInput} type="file" accept="application/json,.json" onChange={chooseTravelFile} hidden data-testid="travel-import-input" />
      <input ref={booksInput} type="file" accept="application/json,.json" onChange={chooseBooksFile} hidden data-testid="books-import-input" />
      <input ref={recipesInput} type="file" accept="application/json,.json" onChange={chooseRecipesFile} hidden data-testid="recipes-import-input" />
    </>
  )

  const lookName = data.settings.look === 'navy' ? 'Dark' : 'Light'
  const backupState = backupDays == null ? 'No backup yet' : backupDays === 0 ? 'Backed up today' : `Last backup ${backupDays} day${backupDays === 1 ? '' : 's'} ago`
  const backupWarn = backupDays == null || backupDays > 35 || usedShare > 0.8
  const categoriesSection = {
    id: 'categories', title: 'Categories', icon: '🏷', color: '#6b4fa0', state: narrow ? `${data.categories.length} · new tasks: ${defaultCat?.label ?? defaultCat?.name ?? '—'}` : `${data.categories.length}`, blurb: 'Colours and order used in every list.', settings: ['Default for new tasks', 'Add category', 'Rename', 'Colour', 'Reorder', 'Delete category'],
    content: (
      <SettingsGroup title="Categories">
        <CategorySettings
          categories={data.categories}
          tasks={data.tasks}
          defaultId={data.settings.defaultCategory}
          onSetDefault={(id) => {
            onUpdateSettings({ defaultCategory: id })
            setMessage({ tone: 'success', text: 'Default category saved.' })
          }}
          actions={categoryActions}
          onMessage={(text) => setMessage({ tone: 'success', text })}
        />
      </SettingsGroup>
    ),
  }
  const healthSection = workoutCard && { id: 'health', title: 'Health', icon: '♥', color: '#a8222d', state: `Workout routine ${data.health?.workout?.enabled ? 'on' : 'off'}`, blurb: 'Your weekly workout plan on the Health page.', settings: ['Workout routine', 'Edit plan', 'Import workout plan'], content: <SettingsGroup title="Health">{workoutCard}</SettingsGroup> }

  // A phone keeps its own list of sections (Step 120); a computer gets the Meridian ones below.
  const phoneSections = () => [
    { id: 'you', title: 'You', icon: '👤', color: '#14213d', state: `${data.settings.name || 'No name yet'} · ${lookName}`, blurb: 'Your name, the app’s colours and its size on a phone.', settings: ['Your name', 'Look', 'Light', 'Dark', 'Colours', 'Size on a phone', 'Zoom'], content: <SettingsGroup title="You">{nameRow}{lookRow}{sizeRow}</SettingsGroup> },
    categoriesSection,
    moneyGroup && { id: 'money', title: 'Money', icon: '$', color: '#2f7d55', state: data.settings.moneySource === 'app' ? 'Kept in the app' : 'Read from spreadsheet', blurb: 'Where your money pages get their numbers.', settings: ['Money comes from', 'Spreadsheet', 'Copy from spreadsheet', 'Switch off spreadsheet', 'What’s in the app'], content: moneyGroup },
    (syncCard || installCard) && {
      id: 'devices', title: 'Devices & sync', icon: '⟳', color: '#2b5ea8', state: syncOn ? 'Sync on' : 'Sync off', blurb: 'Keep your phone and computer the same, and install the app.', settings: ['Sync across devices', 'Google Drive', 'Sign in', 'Install on this device', 'Home screen'],
      content: (
        <SettingsGroup title="Devices & sync">
          {syncCard}
          {installCard}
        </SettingsGroup>
      ),
    },
    healthSection,
    {
      id: 'backups', title: 'Backups', icon: '⛁', color: '#a07d3c', state: backupState, warn: backupWarn, blurb: 'Copies of everything in the app, in your Google Drive or as a file.', settings: ['Back up to Google Drive', 'Back up now', 'Restore from Google Drive', 'Storage used', 'Pictures', 'Undo last import', 'Download a backup', 'Restore from a backup'],
      content: (
        <SettingsGroup title="Backups">
          {driveBackupRows?.(setPendingImport)}
          {storageRow}
          <KeptCopies onRestore={onReplaceAll} onMessage={setMessage} />
          {undoRow}
          {downloadRow}
          {restoreFileRow}
        </SettingsGroup>
      ),
    },
    { id: 'import', title: 'Import', icon: '⇪', color: '#5b6474', state: `${IMPORTS.length} kinds of file`, blurb: 'Bring in a file made for Premium Planner.', settings: ['Import bills', 'Import important dates', 'Import chores', 'Import travel', 'Import books', 'Import recipes'], content: importRows },
  ]

  // ----- A computer (Meridian): You, Appearance, Categories, Connections, Health, Data -----
  const calendarOn = Boolean(google?.scopes?.includes(CALENDAR_SCOPE))
  const sheetOff = data.settings.moneySource === 'app' && Boolean(data.settings.sheetOffAt)
  const signedIn = Boolean(google?.scopes?.length)
  const connected = [syncOn, !sheetOff, calendarOn, Boolean(data.settings.backupAuto)]
  const shortDay = (iso) => new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
  const longDay = (iso) => new Date(iso).toLocaleDateString(undefined, { month: 'long', day: 'numeric' })
  const connectionsPanel = () => (
    <>
      <section className="st-card st-rows" data-testid="connections-google">
        <div className="st-google">
          <span className="st-avatar" aria-hidden="true">
            G
          </span>
          <div className="st-google-text">
            <h3>Google account</h3>
            <p>One sign-in for everything below. The app only reads and writes its own files, and only reads your spreadsheet and calendar.</p>
          </div>
          <span className={`st-chip ${signedIn ? 'is-on' : ''}`} data-testid="connections-signed-in">
            <span className={`st-dot ${signedIn ? 'is-on' : ''}`} aria-hidden="true" />
            {signedIn ? 'Signed in' : 'Not signed in'}
          </span>
        </div>
        {syncCard}
        {moneyGroup && (
          <div className="st-conn" data-testid="connections-spreadsheet">
            <div className="st-conn-line">
              <div className="st-conn-text">
                <h3>Spreadsheet</h3>
                <p>Your Google Sheet as the source of your money pages. It is only ever read, never changed.</p>
              </div>
              <Status on={!sheetOff}>{sheetOff ? 'Switched off' : data.settings.moneySource === 'app' ? 'Kept in the app' : 'Read from spreadsheet'}</Status>
            </div>
            <div className="st-sub">{moneyGroup}</div>
          </div>
        )}
        {google && (
          <SettingsRow
            title="Calendar"
            testId="connections-calendar"
            note="Shows your Google Calendar events on the money calendar. Read only."
            control={
              <>
                <Status on={calendarOn}>{calendarOn ? 'Connected' : 'Not connected'}</Status>
                <button type="button" className="button button-ghost button-small" onClick={google.openCalendar}>
                  {calendarOn ? 'Open calendar' : 'Connect on Calendar'}
                </button>
              </>
            }
          />
        )}
        <SettingsRow
          title="Drive backup"
          testId="connections-backup"
          note="A full copy saved to your Drive every month, while money is kept in the app."
          control={
            <>
              <Status on={Boolean(data.settings.driveBackupAt)}>{data.settings.driveBackupAt ? `Last ${shortDay(data.settings.driveBackupAt)}` : 'No backup in Drive yet'}</Status>
              <input type="checkbox" role="switch" className="switch" checked={Boolean(data.settings.backupAuto)} onChange={(e) => onUpdateSettings({ backupAuto: e.target.checked })} aria-label="Back up to Google Drive every month" />
            </>
          }
        />
      </section>
      {installCard && (
        <section className="st-card st-rows" aria-label="This device">
          {installCard}
        </section>
      )}
    </>
  )
  const dataPanel = () => (
    <>
      <div className="st-data-top">
        <section className="st-card st-backup" aria-label="Backup">
          <div className="st-backup-head">
            <span className="st-label">Backup</span>
            <span className={`st-chip ${backupDays == null ? '' : backupDays > 35 ? 'is-warn' : 'is-on'}`}>
              <span className={`st-dot ${backupDays == null ? '' : backupDays > 35 ? 'is-warn' : 'is-on'}`} aria-hidden="true" />
              {backupDays == null ? 'Not backed up' : backupDays > 35 ? 'Getting old' : 'Up to date'}
            </span>
          </div>
          <p className="st-backup-title">{lastAnyBackup ? `Backed up ${longDay(lastAnyBackup)}` : 'No backup yet'}</p>
          <p className="st-backup-sub">A backup is one file holding everything in the app. Keep one in your Google Drive, on this computer, or both.</p>
          <div className="st-rows">
            {driveBackupRows?.(setPendingImport, 'backup')}
            {downloadRow}
          </div>
        </section>
        <section className="st-card st-storage" aria-label="Storage on this device">
          <span className="st-label">Storage on this device</span>
          {storageRow}
        </section>
      </div>

      <section className="st-import" aria-label="Import" data-testid="import-picker">
        <div className="st-block-head">
          <h3>Import</h3>
          <p>Pick what the file contains. You see what will change before anything is added, and nothing already in the app is removed.</p>
        </div>
        <div className="st-tiles">
          {IMPORTS.map(([id, label, blurb, input]) => (
            <button key={id} type="button" className="st-tile" data-testid="import-tile" onClick={() => input.current?.click()}>
              <b>{label}</b>
              <span>{blurb}</span>
              <span className="st-tile-go">Choose file…</span>
            </button>
          ))}
        </div>
      </section>

      <section className="st-card st-restore" aria-label="Restore">
        <div className="st-block-head is-danger">
          <h3>Restore</h3>
          <p>Go back to an earlier copy. Each of these replaces everything on this device, so you are always asked first.</p>
        </div>
        <div className="st-rows">
          {driveBackupRows?.(setPendingImport, 'restore')}
          {restoreFileRow}
          <KeptCopies onRestore={onReplaceAll} onMessage={setMessage} />
          {undoRow}
        </div>
      </section>
    </>
  )
  const wideSections = () => [
    { id: 'you', title: 'You', state: data.settings.name || 'No name yet', blurb: 'Used in greetings only.', settings: ['Your name'], content: <section className="st-card st-rows">{nameRow}</section> },
    {
      id: 'appearance', title: 'Appearance', state: lookName, blurb: 'How Planner looks.', settings: ['Look', 'Light', 'Dark', 'Colours', 'Size on a phone', 'Zoom'],
      content: (
        <section className="st-card st-rows">
          {lookRow}
          {sizeRow}
        </section>
      ),
    },
    categoriesSection,
    {
      id: 'connections', title: 'Connections', state: `${connected.filter(Boolean).length} of ${google ? 4 : 3} on`, blurb: 'Everything Google powers, in one place: sync, your spreadsheet, your calendar and Drive backups.',
      settings: ['Sync across devices', 'Google Drive', 'Google account', 'Sign in', 'Money comes from', 'Spreadsheet', 'Google Sheet', 'Copy from spreadsheet', 'Switch off spreadsheet', 'What’s in the app', 'Google Calendar', 'Drive backup', 'Install on this device', 'Home screen'],
      content: connectionsPanel(),
    },
    healthSection,
    {
      id: 'data', title: 'Data', state: backupState, warn: backupWarn, blurb: 'Back up, bring files in, or go back to an earlier copy.',
      settings: ['Back up to Google Drive', 'Back up now', 'Download a backup', 'Storage used', 'Pictures', 'Import bills', 'Import important dates', 'Import chores', 'Import travel', 'Import books', 'Import recipes', 'Restore from Google Drive', 'Restore from a backup', 'Copy kept aside', 'Undo last import'],
      content: dataPanel(),
    },
  ]
  const sections = (narrow ? phoneSections() : wideSections()).filter(Boolean)
  // Links from elsewhere name a section ("settings:devices"); each layout has its own names for the same things.
  const alias = narrow ? { connections: 'devices', data: 'backups', appearance: 'you' } : { devices: 'connections', money: 'connections', backups: 'data', import: 'data' }

  return (
    <>
      <SettingsConsole
        sections={sections}
        open={openSection}
        alias={alias}
        message={
          message && (
            <div className={`notice tone-${message.tone}`} role="status">
              {message.text}
            </div>
          )
        }
      />
      {fileInputs}

      {billsImport && (
        <BillsImportDialog
          plan={billsImport.plan}
          onCancel={() => setBillsImport(null)}
          onConfirm={() => {
            const { updates, additions } = billsImport.plan
            onImportBills(billsImport.bills)
            setBillsImport(null)
            setMessage({
              tone: 'success',
              text: `Bills imported: ${updates.length} updated, ${additions.length} added.`,
            })
          }}
        />
      )}

      {datesImport && (
        <DatesImportDialog
          plan={datesImport.plan}
          onCancel={() => setDatesImport(null)}
          onConfirm={() => {
            const { updates, additions } = datesImport.plan
            onImportDates(datesImport.dates)
            setDatesImport(null)
            setMessage({ tone: 'success', text: `Important dates imported: ${updates.length} updated, ${additions.length} added.` })
          }}
        />
      )}

      {choresImport && (
        <ChoresImportDialog
          plan={choresImport.plan}
          onCancel={() => setChoresImport(null)}
          onConfirm={() => {
            const { routines, tasks } = choresImport.plan
            onImportChores(choresImport.file)
            setChoresImport(null)
            const steps = routines.reduce((n, r) => n + r.newSteps.length, 0)
            setMessage({ tone: 'success', text: `Chores imported: ${steps} routine ${steps === 1 ? 'step' : 'steps'}, ${tasks.length} repeating ${tasks.length === 1 ? 'task' : 'tasks'}.` })
          }}
        />
      )}

      {travelImport && (
        <TravelImportDialog
          plan={travelImport.plan}
          onCancel={() => setTravelImport(null)}
          onConfirm={() => {
            const { trips, bucket, states, countries } = travelImport.plan
            onImportTravel(travelImport.file)
            setTravelImport(null)
            const n = trips.add.length + trips.update.length
            const places = states.length + countries.length
            const log = travelImport.plan.log ?? { stops: [], experiences: [] }
            const logText = log.stops.length || log.experiences.length ? `, ${log.stops.length} Travel Log ${log.stops.length === 1 ? 'stop' : 'stops'}, ${log.experiences.length} ${log.experiences.length === 1 ? 'experience' : 'experiences'}` : ''
            setMessage({
              tone: 'success',
              text: `Travel imported: ${n} ${n === 1 ? 'trip' : 'trips'}, ${bucket.add.length} bucket list ${bucket.add.length === 1 ? 'goal' : 'goals'}, ${places} ${places === 1 ? 'place' : 'places'}${logText}.`,
            })
          }}
        />
      )}

      {booksImport && (
        <ConfirmDialog
          title="Import books?"
          message={booksMessage(booksImport.plan)}
          confirmLabel="Import books"
          danger={false}
          onCancel={() => setBooksImport(null)}
          onConfirm={() => {
            const { add, update } = booksImport.plan
            onImportBooks(booksImport.file)
            setBooksImport(null)
            setMessage({ tone: 'success', text: `Books imported: ${add.length} added, ${update.length} updated.` })
          }}
        />
      )}

      {recipesImport && (
        <ConfirmDialog
          title="Import recipes?"
          message={recipesMessage(recipesImport.plan)}
          confirmLabel="Import recipes"
          danger={false}
          onCancel={() => setRecipesImport(null)}
          onConfirm={() => {
            const { add, update } = recipesImport.plan
            onImportRecipes(recipesImport.file)
            setRecipesImport(null)
            setMessage({ tone: 'success', text: `Recipes imported: ${add.length} added, ${update.length} updated.` })
          }}
        />
      )}

      {pendingImport && (
        <ConfirmDialog
          title="Restore this backup?"
          message={`This will replace your current ${data.tasks.length} task(s) with the ${pendingImport.tasks.length} task(s) in the backup file. This cannot be undone, so consider downloading a backup of your current tasks first.`}
          confirmLabel="Replace my tasks"
          onCancel={() => setPendingImport(null)}
          onConfirm={() => {
            onReplaceAll({ ...pendingImport, settings: { ...pendingImport.settings, lastBackupAt: data.settings.lastBackupAt } })
            setNameDraft(pendingImport.settings.name)
            setPendingImport(null)
            setMessage({ tone: 'success', text: `Restored ${pendingImport.tasks.length} task(s) from backup.` })
          }}
        />
      )}
    </>
  )
}

/** Shows exactly what a chores import will add, before anything changes. */
function ChoresImportDialog({ plan, onCancel, onConfirm }) {
  const { routines, tasks, skipped } = plan
  const nothing = routines.length + tasks.length === 0
  return (
    <Modal title="Import chores?" onClose={onCancel} width={560} labelledBy="chores-import-title">
      <p className="modal-message">
        {nothing ? 'Everything in this file is already in the app.' : 'Nothing is removed or changed; these are only added. You can edit any of them afterwards.'}
      </p>
      {routines.map(({ entry, routine, newSteps }) => (
        <section key={entry.name} className="import-group" data-testid="chores-import-routine">
          <h3 className="routine-group-title">
            {routine ? `Add ${newSteps.length} ${newSteps.length === 1 ? 'step' : 'steps'} to the "${routine.name}" routine` : `New routine: ${entry.name}`}
          </h3>
          <ul className="import-list">
            {newSteps.map((step) => (
              <li key={step}>
                <span>{step}</span>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {tasks.length > 0 && (
        <section className="import-group" data-testid="chores-import-tasks">
          <h3 className="routine-group-title">
            Add {tasks.length} repeating {tasks.length === 1 ? 'task' : 'tasks'}
          </h3>
          <ul className="import-list">
            {tasks.map((t) => (
              <li key={t.title}>
                <span>{t.title}</span>
                <span className="import-detail">
                  {t.repeat ? describeRepeat(t.repeat) : 'One time'}
                  {t.dueDate ? ` · first ${new Date(`${t.dueDate}T00:00`).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}` : ''}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {skipped.length > 0 && <p className="field-hint">Already in your tasks, so skipped: {skipped.join(', ')}.</p>}
      <div className="modal-actions">
        <button type="button" className="button button-ghost" onClick={onCancel}>
          Cancel
        </button>
        <button type="button" className="button button-primary" onClick={onConfirm} disabled={nothing}>
          Import chores
        </button>
      </div>
    </Modal>
  )
}
