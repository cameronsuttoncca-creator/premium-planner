// The main screens: Today, Upcoming, Completed and Settings.

import { LockSetting } from './AppLock'
import { ReminderSetting } from './Reminders'
import { useEffect, useRef, useState } from 'react'
import { isKeptForGood } from '../lib/bigStore'
import { addDays, formatDueLabel, fromDateKey, todayKey } from '../lib/dates'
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
import { parseProjectFile, planProjectImport } from '../lib/projectFile'
import { parseTravelFile, planTravelImport } from '../lib/travel'
import { parseVaultFile } from '../lib/moneyVault'
import { parseBooksFile, planBooksImport } from '../lib/books'
import { normalizeRecipes, parseRecipesFile, planRecipesImport } from '../lib/recipes'
import { TravelImportDialog } from './Travel'
import { dayName } from '../lib/vaultAsk'
import { describeRepeat } from '../lib/repeat'
import { parseBillsFile, planBillsImport } from '../lib/bills'
import { downloadFile } from '../lib/download'
import { KeptCopies } from './KeptCopies'
import { SettingsGroup, SettingsRow } from './SettingsCard'
import { SettingsConsole } from './SettingsConsole'
import { Wastebasket } from './JournalSettings'
import { useNarrowScreen } from '../hooks/useNarrowScreen'
import { TodayDesk } from './TodayDesk'
import { JournalToday } from './JournalBook'
import { todayList } from '../lib/timegrid'
import { streak } from '../lib/dashboard'
import { inWords } from '../lib/journalLast'
import { countdownGroups, daysLeft, noDateTasks, urgentTasks, waitingTasks } from '../lib/upcoming'
import { getPriority } from '../lib/constants'
import { ExtraRow, ShowKinds } from './PlanExtras'
import { WrittenAgenda, WrittenDone } from './JournalInk'
import { AGENDA_DAYS, agendaList } from '../lib/planExtras'
import { usePlanHidden } from '../hooks/usePlanHidden'
import { useCategories } from '../hooks/useCategories'
import { ENDPAPERS, setEndpaper, setJournal, useEndpaper, useJournalLook } from '../lib/journalLook'
import { PHONE_SIZES, applyPhoneSize, readPhoneSize, savePhoneSize } from '../lib/phoneSize'
import { PhoneCompleted, PhoneToday, PhoneUpcoming } from './PlannerPhone'

export function TodayView({ tasks, dates = [], habits = [], routines = [], notes = [], onOpenNote, onOpenDates, onOpenHabits, onLogHabit, onToggleStep, name, now, onAdd, onGoToSettings, toolbar, ...itemProps }) {
  const today = todayKey(now)
  const narrow = useNarrowScreen()
  const journal = useJournalLook().shown // Step 240: an open book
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

  if (journal)
    return (
      <div className="view today-view is-wide compact-tasks td-desk jb-today">
        <JournalToday
          groups={groups}
          rows={rows}
          reminders={reminders}
          time={time}
          today={today}
          now={now}
          toolbar={toolbar}
          habits={habits}
          routines={routines}
          notes={notes}
          onOpenNote={onOpenNote}
          onAdd={onAdd}
          onOpenDates={onOpenDates}
          onOpenHabits={onOpenHabits}
          onLogHabit={onLogHabit}
          onToggleStep={onToggleStep}
          itemProps={itemProps}
        />
      </div>
    )

  if (!narrow) {
    return (
      <div className="view today-view is-wide compact-tasks td-desk">
        <TodayDesk
          groups={groups}
          rows={rows}
          reminders={reminders}
          time={time}
          today={today}
          now={now}
          name={name}
          subtitle={subtitle}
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
        <h1>Today</h1>
      </header>
      {nameNotice}
      <PhoneToday
        groups={groups}
        rows={rows}
        reminders={reminders}
        time={time}
        today={today}
        toolbar={toolbar}
        habits={habits}
        routines={routines}
        onOpenDates={onOpenDates}
        onOpenHabits={onOpenHabits}
        onLogHabit={onLogHabit}
        onToggleStep={onToggleStep}
        itemProps={itemProps}
      />
    </div>
  )
}

export function UpcomingView({ tasks, inProjects = 0, onOpenProjects, trash, onDeleteTasks, bills = [], paychecks = null, dates = [], travel = null, now, onAdd, onOpenDay, onSetDate, onOpenItem, toolbar, ...itemProps }) {
  const today = todayKey(now)
  const narrow = useNarrowScreen()
  const [hidden, toggleKind] = usePlanHidden()
  const inBook = useJournalLook().shown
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
        <button
          type="button"
          className="countdown-date"
          onClick={() => onOpenDay?.(t.dueDate)}
          title="Open this day in the Calendar"
          aria-label={`Open ${dayName(t.dueDate)} in the Calendar`}
        >
          {dayName(t.dueDate)}
        </button>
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
      <NoDateCard tasks={noDate} inProjects={inProjects} onOpenProjects={onOpenProjects} trash={trash} onDeleteTasks={onDeleteTasks} today={today} onToggle={itemProps.onToggle} onEdit={itemProps.onEdit} onSetDate={onSetDate} />
      <section className="dash-card budget-side-card waiting-card" aria-label="Waiting on others" data-testid="upcoming-waiting">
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
          <h1>Upcoming</h1>
        </header>
        <div className="phone-line">
          <p>{total === 0 ? 'Nothing planned yet' : `${total} open ${total === 1 ? 'task' : 'tasks'} after today`}</p>
          {toolbar}
        </div>
        <PhoneUpcoming groups={groups} urgent={urgent} noDate={noDate} inProjects={inProjects} onOpenProjects={onOpenProjects} trash={trash} onDeleteTasks={onDeleteTasks} waiting={waiting} today={today} itemProps={itemProps} />
      </div>
    )
  }

  // Step 170 (UP1): the computer page follows the shared pattern.
  const n = nextUp ? daysLeft(nextUp, today) : 0
  // Bills, paydays, dates and trips sit on their days among the tasks; only tasks are counted.
  const agenda = agendaList(groups, { bills, paychecks, dates, travel }, today, hidden)
  const others = agenda.some((g) => g.days.some((d) => d.extras.length))
  const away = (day) => (
    <span className="countdown">
      <span className="countdown-date">{dayName(day.key)}</span>
      <span className="countdown-num">
        <b>{day.away}</b>
        <small>{day.away === 1 ? 'day' : 'days'}</small>
      </span>
    </span>
  )
  const nextCard = nextUp && !hidden.has('task') ? nextUp : null
  return (
    <div className={`view upcoming-view is-wide compact-tasks ${inBook ? 'is-ink' : 'up-desk'}`}>
      <header className="page-head nw-head">
        <div>
          <p className="nw-eyebrow">Planner · Planning ahead</p>
          <h1 data-testid="upcoming-headline">{total === 0 ? (others ? 'No open tasks ahead' : 'Nothing planned yet') : `${total} open ${total === 1 ? 'task' : 'tasks'} ahead`}</h1>
          <span className="nw-updated">
            {[noDate.length > 0 && `${noDate.length} with no due date`, waiting.length > 0 && `${waiting.length} waiting on others`].filter(Boolean).join(' · ') ||
              'Tasks with a future due date, by how soon they are'}
          </span>
        </div>
        <div className="page-tools nw-head-right">
          {toolbar}
          <button type="button" className="button button-primary" onClick={() => onAdd(tomorrowKey)}>
            <PlusIcon size={16} /> Add task
          </button>
        </div>
      </header>

      {inBook ? (
        <WrittenAgenda
          next={nextCard && { task: nextCard, when: `${dayName(nextCard.dueDate)} · in ${n} ${n === 1 ? 'day' : 'days'}` }}
          kinds={<ShowKinds hidden={hidden} onToggle={toggleKind} everything />}
          agenda={agenda}
          empty={hidden.size ? 'Nothing ahead of the kinds you chose to show.' : 'Tasks with a future due date will show up here.'}
          foot={others && `Bills, paydays, dates and trips are listed ${AGENDA_DAYS} days ahead.`}
          today={today}
          onOpenDay={onOpenDay}
          onOpenItem={onOpenItem}
          itemProps={itemProps}
          side={sideCards}
        />
      ) : (
      <>
      {nextCard && (
        <section className="upn" aria-label="Next up" data-testid="urgent-cards">
          <div className="upn-inner is-first" data-testid="urgent-card">
            <span className="upn-kicker">Next up · {getPriority(nextUp.priority).label}</span>
            <button type="button" className="upn-title" onClick={() => itemProps.onEdit(nextUp)}>
              {nextUp.title}
            </button>
            <span className="upn-when">
              {dayName(nextUp.dueDate)} · in {n} {n === 1 ? 'day' : 'days'} · {categories.get(nextUp.category).label}
            </span>
            <button type="button" className="button upn-done" onClick={() => itemProps.onToggle(nextUp.id)}>
              Done
            </button>
          </div>
        </section>
      )}

      <div className="nw-grid up-grid">
        <section className="bl-card countdown-card up-list" aria-label="Countdown" data-testid="countdown-list">
          <ShowKinds hidden={hidden} onToggle={toggleKind} />
          {agenda.length === 0 && (
            <p className="empty-state">{hidden.size ? 'Nothing ahead of the kinds you chose to show.' : 'Tasks with a future due date will show up here.'}</p>
          )}
          {agenda.map((g) => (
            <section key={g.id} className="task-section countdown-group" data-testid={`upcoming-${g.id}`}>
              <h3 className="section-title">
                {g.label}
                {g.tasks.length > 0 && <span className="section-count">{g.tasks.length}</span>}
              </h3>
              <ul className="task-list">
                {g.days.flatMap((d) => [
                  ...d.extras.map((item) => <ExtraRow key={item.id} item={item} day={d.key} onOpen={onOpenItem} right={away(d)} />),
                  ...d.tasks.map((t) => <TaskItem key={t.id} task={t} today={today} showDate={false} aside={countdown(t)} {...itemProps} />),
                ])}
              </ul>
            </section>
          ))}
          {others && <p className="field-hint">Bills, paydays, dates and trips are listed {AGENDA_DAYS} days ahead.</p>}
        </section>
        <aside className="nw-side up-side" aria-label="Not on the countdown">
          {sideCards}
        </aside>
      </div>
      </>
      )}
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
  const from = period === 'all' ? '' : addDays(today, period === 'week' ? -6 : -29)
  const listed = days.filter((d) => d.key >= from)
  const doneOn = Object.fromEntries(days.map((d) => [d.key, d.done]))
  const bars = Array.from({ length: 14 }, (_, i) => {
    const key = addDays(today, i - 13)
    return { key, n: doneOn[key] ?? 0 }
  })
  const barMax = Math.max(1, ...bars.map((b) => b.n))
  const barDay = (key) => fromDateKey(key).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
  const inBook = useJournalLook().shown
  const empty = days.length ? 'Nothing finished in these days.' : 'Tasks you complete or cancel will be listed here.'
  const doneWords = [`${inWords(stats.today)} today`, streakDays > 1 && `${inWords(streakDays)} days in a row`, stats.onTime !== null && `${stats.onTime}% on time`].filter(Boolean).join(', ').replace(/^./, (c) => c.toUpperCase())
  const more = listed.length > shown && (
    <button type="button" className="text-button co-more" onClick={() => setShown((n) => n + JOURNAL_PAGE)}>
      Show earlier days
    </button>
  )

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

  return (
    <div className={`view completed-view is-wide compact-tasks ${inBook ? 'is-ink' : 'co-desk'}`}>
      <header className="page-head nw-head">
        <div>
          <p className="nw-eyebrow">Planner · Completed</p>
          <h1 data-testid="completed-headline">
            {thisWeek} {thisWeek === 1 ? 'task' : 'tasks'} done this week
          </h1>
          <span className="nw-updated">{inBook ? doneWords : 'Everything you finished or cancelled, newest first'}</span>
        </div>
        <div className="page-tools nw-head-right">
          {toolbar}
          <select className="planner-filter" value={period} onChange={(e) => setPeriod(e.target.value)} aria-label="Show days">
            <option value="all">All days</option>
            <option value="week">Last 7 days</option>
            <option value="month">Last 30 days</option>
          </select>
        </div>
      </header>

      {inBook ? (
        <WrittenDone days={listed.slice(0, shown)} more={more} empty={empty} bars={bars} busiest={stats.busiest} today={today} itemProps={itemProps} />
      ) : (
        <>
          <section className="nw-strip" aria-label="Completed at a glance" data-testid="completed-strip">
            <div data-testid="stat-today-done">
              <span className="nw-label">Done today</span>
              <b>{stats.today}</b>
              <small>{new Date(now).toLocaleDateString(undefined, { weekday: 'long' })}</small>
            </div>
            <div data-testid="stat-week-done">
              <span className="nw-label">Last 7 days</span>
              <b>{stats.week}</b>
              <small data-testid="journal-busiest">{stats.busiest ? `busiest: ${stats.busiest.label}, ${stats.busiest.count}` : 'nothing yet'}</small>
            </div>
            <div data-testid="stat-streak">
              <span className="nw-label">Streak</span>
              <b>{streakDays === 1 ? '1 day' : `${streakDays} days`}</b>
              <small>in a row with one done</small>
            </div>
            <div data-testid="stat-on-time" title="Finished on or before the due date, in the last 30 days (tasks with a due date)">
              <span className="nw-label">On time</span>
              <b>{stats.onTime === null ? '—' : `${stats.onTime}%`}</b>
              <small>{stats.dated ? `${stats.dated - stats.late} of ${stats.dated} in 30 days` : 'no due dates yet'}</small>
            </div>
          </section>

          <div className="nw-grid">
            <section className="bl-card nw-main co-list" aria-label="Done by day">
              {listed.length === 0 && (
                <p className="empty-state">{empty}</p>
              )}
              {listed.slice(0, shown).map((d) => (
                <DoneDay key={d.key} day={d} today={today} itemProps={itemProps} />
              ))}
              {more}
            </section>
            <aside className="nw-side">
              <section className="bl-card" aria-label="Tasks done in the last 14 days" data-testid="done-14">
                <h2 className="nw-card-title">Last 14 days</h2>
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
            </aside>
          </div>
        </>
      )}
    </div>
  )
}

/** One day on the computer's Completed list (Step 173): calm rows with "on time" or how late. */
function DoneDay({ day, today, itemProps }) {
  const date = fromDateKey(day.key)
  return (
    <section className="task-section co-day" data-testid="journal-day" data-day={day.key}>
      <h3 className="section-title journal-head">
        {day.label}
        {!day.label.includes(',') && <span className="co-date">{date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</span>}
        <span className="journal-count">{day.done} done</span>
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
                <span className={`co-timing ${late ? 'is-late' : ''}`} data-testid="finish-note" title={`${t.completed ? 'Finished' : 'Cancelled'} at ${time}`}>
                  {!t.completed ? '' : late ? `${timing.days} ${timing.days === 1 ? 'day' : 'days'} late` : t.dueDate ? 'on time' : ''}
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

export function SettingsView({ data, onUpdateSettings, onReplaceAll, onImportBills, onImportDates, onImportChores, onImportProject, onImportTravel, onImportVault, onOpenVault, onImportBooks, onImportRecipes, importCopy = null, onUndoImport, categoryActions, syncCard, installCard, workoutCard, moneyGroup, driveBackupRows, syncOn = false, openSection = null, reminders, trashRows, onRestoreTrash, claudeRows, claudeOn = false, jarvisRows, jarvisOn = false }) {
  const [nameDraft, setNameDraft] = useState(data.settings.name)
  const journal = useJournalLook()
  const endpaper = useEndpaper()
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
  const projectInput = useRef(null)
  const [projectImport, setProjectImport] = useState(null) // { file, plan }
  const travelInput = useRef(null)
  const vaultInput = useRef(null)
  const booksInput = useRef(null)
  const [booksImport, setBooksImport] = useState(null) // { file, plan }
  const recipesInput = useRef(null)
  const [recipesImport, setRecipesImport] = useState(null) // { file, plan }
  const [travelImport, setTravelImport] = useState(null) // { file, plan }
  const [vaultImport, setVaultImport] = useState(null) // { past }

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

  const chooseProjectFile = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    const result = parseProjectFile(await file.text())
    if (result.error) return setMessage({ tone: 'danger', text: result.error })
    setProjectImport({ file: result, plan: planProjectImport(data, result) })
  }

  const chooseTravelFile = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    const result = parseTravelFile(await file.text())
    if (result.error) return setMessage({ tone: 'danger', text: result.error })
    setTravelImport({ file: result, plan: planTravelImport(data.travel, result) })
  }

  const chooseVaultFile = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    const result = parseVaultFile(await file.text())
    if (result.error) return setMessage({ tone: 'danger', text: result.error })
    setVaultImport(result)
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
  // Step 216: whether the browser promised to keep the data here.
  const [keptForGood, setKeptForGood] = useState(null)
  useEffect(() => {
    isKeptForGood().then(setKeptForGood)
  }, [])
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
    ['project', 'Project', 'A project with its sessions, steps and times. No dates are set.', projectInput],
    ['travel', 'Travel', 'Trips with budgets and costs, bucket list goals, places you have been, and your Travel Log.', travelInput],
    ['vault', 'Older years of money', 'Past years for the Money Vault, from a file. They stay apart from your budget and balances.', vaultInput],
    ['books', 'Books', 'Your reading list with status, rating, finish date and notes, plus your yearly goal.', booksInput],
    ['recipes', 'Recipes', 'Recipes with ingredients, steps, nutrition and swaps, plus a sample meal week.', recipesInput],
  ]
  const [importKind, setImportKind] = useState('bills')
  const kind = IMPORTS.find((k) => k[0] === importKind) ?? IMPORTS[0]

  const lookOn = journal.chosen ? 'journal' : data.settings.look
  const youRows = (
    <SettingsGroup title="You">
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
      <SettingsRow
        title="Look"
        testId="look-card"
        note="Colours for the whole app, on every signed-in device."
      >
        <div className="look-pills" role="radiogroup" aria-label="Look">
          {[
            ['wealth', 'Navy & gold'],
            ['navy', 'Midnight Gold (dark)'],
            ['device', 'Match my device'],
            ['schedule', 'On a schedule'],
            ['journal', 'The Heirloom'],
          ].map(([id, label]) => (
            <label key={id} className={`look-pill ${lookOn === id ? 'is-selected' : ''}`}>
              <input
                type="radio"
                name="look"
                value={id}
                checked={lookOn === id}
                onChange={() => {
                  if (id === 'journal') return setJournal(true)
                  setJournal(false)
                  if (data.settings.look !== id) onUpdateSettings({ look: id })
                }}
              />
              {label}
            </label>
          ))}
        </div>
        {lookOn === 'journal' && (
          <p className="setting-note" data-testid="journal-note">
            {journal.wide ? 'Your app is one book: chapters on its edges, pages at its corners.' : 'On a computer your app is one book. On a phone it is a page at a time.'} It’s set on this device only; pick another look to switch back.
          </p>
        )}
        {lookOn === 'schedule' && (
          <div className="look-times" data-testid="look-times">
            <label>
              Dark from <input type="time" value={data.settings.darkFrom} onChange={(e) => e.target.value && onUpdateSettings({ darkFrom: e.target.value })} />
            </label>
            <label>
              until <input type="time" value={data.settings.darkUntil} onChange={(e) => e.target.value && onUpdateSettings({ darkUntil: e.target.value })} />
            </label>
          </div>
        )}
      </SettingsRow>
      {lookOn === 'journal' && journal.wide && (
        <SettingsRow title="Endpaper" testId="endpaper" note="Behind Contents and Settings, and inside the cover.">
          <div className="look-pills" role="radiogroup" aria-label="Endpaper">
            {ENDPAPERS.map((e) => (
              <label key={e.id} className={`look-pill ${endpaper === e.id ? 'is-selected' : ''}`}>
                <input type="radio" name="endpaper" value={e.id} checked={endpaper === e.id} onChange={() => setEndpaper(e.id)} />
                {e.label}
              </label>
            ))}
          </div>
        </SettingsRow>
      )}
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
      <LockSetting row={SettingsRow} onMessage={setMessage} />
      <ReminderSetting reminders={reminders} onMessage={setMessage} />
    </SettingsGroup>
  )
  const backupRows = (
    <SettingsGroup title="Backups">
      {driveBackupRows?.(setPendingImport)}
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
            {keptForGood === false && !syncOn && (
              <span className="is-warn" data-testid="may-be-cleared">
                This browser may clear your data if the device runs low on space. Turn on Devices &amp; sync, or install the app, to protect it.
              </span>
            )}
            <span className={`storage-meter ${usedShare > 0.8 ? 'is-warn' : ''}`} aria-hidden="true">
              <span style={{ width: `${Math.min(100, Math.max(1, usedShare * 100))}%` }} />
            </span>
          </>
        }
      />
      <KeptCopies onRestore={onReplaceAll} onMessage={setMessage} />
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
      <SettingsRow
        title="Download a backup"
        testId="backup-row"
        note={
          <>
            Everything in the app as one file you can keep anywhere. <span className="setting-when">Last download: {lastBackup}</span>
          </>
        }
        control={
          <button type="button" className="button button-primary button-small" onClick={exportBackup}>
            Download backup
          </button>
        }
      />
      <SettingsRow
        title="Restore from a backup"
        note="Replaces everything in the app. You see what the file holds first."
        control={
          <button type="button" className="button button-ghost button-small" onClick={() => fileInput.current?.click()}>
            Restore from backup…
          </button>
        }
      />
    </SettingsGroup>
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
      <input ref={projectInput} type="file" accept="application/json,.json" onChange={chooseProjectFile} hidden data-testid="project-import-input" />
      <input ref={vaultInput} type="file" accept="application/json,.json" onChange={chooseVaultFile} hidden data-testid="vault-import-input" />
      <input ref={travelInput} type="file" accept="application/json,.json" onChange={chooseTravelFile} hidden data-testid="travel-import-input" />
      <input ref={booksInput} type="file" accept="application/json,.json" onChange={chooseBooksFile} hidden data-testid="books-import-input" />
      <input ref={recipesInput} type="file" accept="application/json,.json" onChange={chooseRecipesFile} hidden data-testid="recipes-import-input" />
    </>
  )

  const sections = [
    { id: 'you', title: 'You', icon: '👤', color: '#14213d', state: `${data.settings.name || 'No name yet'} · ${{ navy: 'Midnight Gold', device: 'Matches device', schedule: 'Dark on a schedule', journal: 'The Heirloom' }[lookOn] ?? 'Navy & gold'}`, blurb: 'Your name, the app’s colours, its size on a phone, the lock and reminders.', settings: ['Your name', 'Look', 'Endpaper', 'Background', 'Colours', 'Dark mode', 'Schedule', 'Size on a phone', 'Zoom', 'Fingerprint lock', 'PIN', 'Reminders', 'Notifications'], content: youRows },
    {
      id: 'categories', title: 'Categories', icon: '🏷', color: '#6b4fa0', state: `${data.categories.length} · new tasks: ${defaultCat?.label ?? defaultCat?.name ?? '—'}`, blurb: 'Colours and order used in every list.', settings: ['Default for new tasks', 'Add category', 'Rename', 'Colour', 'Reorder', 'Delete category'],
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
    },
    moneyGroup && { id: 'money', title: 'Money', icon: '$', color: '#2f7d55', state: data.settings.moneySource === 'app' ? 'Kept in the app' : 'Read from spreadsheet', blurb: 'Where your money pages get their numbers.', settings: ['Money comes from', 'Spreadsheet', 'Copy from spreadsheet', 'Switch off spreadsheet', 'What’s in the app'], content: moneyGroup },
    (syncCard || installCard) && {
      id: 'devices', title: 'Devices & sync', icon: '⟳', color: '#2b5ea8', state: syncOn ? 'Sync on' : 'Sync off', blurb: 'Keep your phone and computer the same, and install the app.', settings: ['Sync across devices', 'Google Drive', 'Sign in', 'Add to iPhone or iPad', 'Install on this device', 'Home screen'],
      content: (
        <SettingsGroup title="Devices & sync">
          {syncCard}
          {installCard}
        </SettingsGroup>
      ),
    },
    jarvisRows && { id: 'jarvis', title: 'JARVIS', icon: '◎', color: '#1f3a6b', state: jarvisOn ? 'On' : 'Off', blurb: 'The assistant you can talk to. These choices are for this device.', settings: ['JARVIS button', 'Hologram', 'Sphere', 'What it calls you', 'Personality', 'Speaks first', 'Hey Jarvis', 'Papers', 'Cost', 'Speak out loud', 'Voice', 'Speed', 'Depth', 'Briefing and wrap-up', 'Open from the morning reminder', 'Sounds', 'Microphone', 'Assistant', 'Talk freely', 'Claude', 'Draco', 'Everything', 'Notes and journal', 'Money', 'Health', 'Search the web', 'Google Calendar', 'Delete', 'What JARVIS remembers'], content: jarvisRows },
    claudeRows && { id: 'claude', title: 'Claude', icon: '✳', color: '#8a4a2f', state: claudeOn ? 'On' : 'Off', blurb: 'Let Claude see and change your tasks and calendar, and what it changed.', settings: ['Let Claude use the planner', 'What Claude changed', 'Undo a change by Claude', 'Connector', 'AI'], content: claudeRows(setMessage) },
    workoutCard && { id: 'health', title: 'Health', icon: '♥', color: '#a8222d', state: `Workout routine ${data.health?.workout?.enabled ? 'on' : 'off'}`, blurb: 'Your weekly workout plan on the Health page.', settings: ['Workout routine', 'Edit plan', 'Import workout plan'], content: <SettingsGroup title="Health">{workoutCard}</SettingsGroup> },
    {
      id: 'backups', title: 'Backups', icon: '⛁', color: '#a07d3c', state: backupDays == null ? 'No backup yet' : backupDays === 0 ? 'Backed up today' : `Last backup ${backupDays} day${backupDays === 1 ? '' : 's'} ago`, warn: backupDays == null || backupDays > 35 || usedShare > 0.8, blurb: 'Copies of everything in the app, in your Google Drive or as a file.', settings: ['Back up to Google Drive', 'Back up now', 'Restore from Google Drive', 'Storage used', 'Pictures', 'Undo last import', 'Download a backup', 'Restore from a backup'], content: backupRows,
    },
    {
      id: 'trash', title: 'Trash', icon: '♲', color: '#6b5a48', state: data.trash?.length ? `${data.trash.length} deleted ${data.trash.length === 1 ? 'thing' : 'things'}` : 'Empty', blurb: 'What you deleted in the last 30 days, on any of your devices.', settings: ['Recently deleted', 'Restore something you deleted', 'Empty trash'], content: trashRows,
    },
    { id: 'import', title: 'Import', icon: '⇪', color: '#5b6474', state: `${IMPORTS.length} kinds of file`, blurb: 'Bring in a file made for Premium Planner.', settings: ['Import bills', 'Import important dates', 'Import chores', 'Import a project', 'Import travel', 'Import older years of money', 'Import books', 'Import recipes'], content: importRows },
  ].filter(Boolean)

  return (
    <>
      <SettingsConsole
        sections={sections}
        open={openSection}
        basket={(open) => <Wastebasket data={data} onRestore={onRestoreTrash} onOpen={open} />}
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

      {projectImport && (
        <ProjectImportDialog
          file={projectImport.file}
          plan={projectImport.plan}
          onCancel={() => setProjectImport(null)}
          onConfirm={() => {
            onImportProject(projectImport.file)
            setProjectImport(null)
            setMessage({ tone: 'success', text: `“${projectImport.plan.project?.name ?? projectImport.file.name}” is in Projects, with ${plural(projectImport.plan.add.length, 'new session', 'new sessions')}.` })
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

      {vaultImport && (
        <ConfirmDialog
          title="Import older years?"
          message={`${vaultImport.past.rows.length.toLocaleString('en-US')} rows, ${dayName(vaultImport.past.rows.reduce((d, r) => (r.date < d ? r.date : d), '9999'))} to ${dayName(vaultImport.past.rows.reduce((d, r) => (r.date > d ? r.date : d), ''))}, go into the Money Vault.${data.moneyVault?.past ? ` They replace the ${data.moneyVault.past.rows.length.toLocaleString('en-US')} older rows already there.` : ''} Your budget, balances and transactions don’t change.`}
          confirmLabel="Import older years"
          danger={false}
          onCancel={() => setVaultImport(null)}
          onConfirm={() => {
            onImportVault(vaultImport)
            setVaultImport(null)
            onOpenVault()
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
          message={`This will replace your current ${data.tasks.length} task(s) with the ${pendingImport.tasks.length} task(s) in the backup file. To go back to how things are now, use “Undo last import” in Settings → Backups afterwards.`}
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

/** Shows the project a file would add, before anything changes (Step 290). */
function ProjectImportDialog({ file, plan, onCancel, onConfirm }) {
  const { project, add, skipped } = plan
  const nothing = add.length === 0
  return (
    <Modal title="Import a project?" onClose={onCancel} width={560} labelledBy="project-import-title">
      <p className="modal-message">{nothing ? 'Everything in this file is already in the app.' : 'Nothing is removed or changed, and no dates are set. You can edit any of it afterwards.'}</p>
      {!nothing && (
        <section className="import-group" data-testid="project-import-sessions">
          <h3 className="routine-group-title">{project ? `Add ${plural(add.length, 'session', 'sessions')} to “${project.name}”` : `New project: ${file.name}`}</h3>
          <ul className="import-list">
            {add.map((s) => (
              <li key={s.title}>
                <span>{s.title}</span>
                <span className="import-detail">{[s.minutes && formatDuration(s.minutes), s.steps.length > 0 && plural(s.steps.length, 'step', 'steps')].filter(Boolean).join(' · ')}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {skipped.length > 0 && <p className="field-hint">Already in the project, so skipped: {skipped.join(', ')}.</p>}
      <div className="modal-actions">
        <button type="button" className="button button-ghost" onClick={onCancel}>
          Cancel
        </button>
        <button type="button" className="button button-primary" onClick={onConfirm} disabled={nothing}>
          Import project
        </button>
      </div>
    </Modal>
  )
}
