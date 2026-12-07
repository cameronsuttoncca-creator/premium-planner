// The three main screens: Today, Upcoming, and Settings & Backup.

import { useRef, useState } from 'react'
import { formatLongDate, fromDateKey, greetingFor, todayKey } from '../lib/dates'
import { countCompletedThisWeek, getHistoryGroups, getTodayGroups, getUpcomingGroups } from '../lib/tasks'
import { parseBackupText, toBackupText } from '../lib/storage'
import { formatDuration, plannedTime } from '../lib/time'
import { TaskItem, TaskSection } from './TaskItem'
import { PlusIcon } from './Icons'
import { ConfirmDialog, Modal } from './Modal'
import { CategorySettings } from './CategorySettings'
import { BillsImportDialog } from './Bills'
import { DateReminders, DatesImportDialog } from './ImportantDates'
import { parseDatesFile, planDatesImport, remindersFor } from '../lib/importantDates'
import { parseChoresFile, planChoresImport } from '../lib/chores'
import { parseTravelFile, planTravelImport } from '../lib/travel'
import { TravelImportDialog } from './Travel'
import { describeRepeat } from '../lib/repeat'
import { parseBillsFile, planBillsImport } from '../lib/bills'
import { downloadFile } from '../lib/download'
import { SettingsCard } from './SettingsCard'
import { SETTINGS_FOLDED_AT_FIRST, SETTINGS_FOLD_KEY, SettingsFoldContext } from '../hooks/settingsFolds'
import { useFolds } from '../hooks/useFolds'
import { useNarrowScreen } from '../hooks/useNarrowScreen'
import { TodaySide } from './TodaySide'
import { CompletionChart } from './Dashboard'
import { completedPerDay, streak } from '../lib/dashboard'
import { UpcomingSide } from './UpcomingSide'
import { splitByDay } from '../lib/upcoming'

function AddButton({ onClick }) {
  return (
    <button type="button" className="button button-primary fab" onClick={onClick}>
      <PlusIcon size={16} /> <span className="fab-label">Add task</span>
    </button>
  )
}

export function TodayView({ tasks, dates = [], onOpenDates, name, now, onAdd, onGoToSettings, toolbar, ...itemProps }) {
  const today = todayKey(now)
  const narrow = useNarrowScreen()
  const groups = getTodayGroups(tasks, today)
  const { overdue, dueToday, waiting, doneToday } = groups
  const remaining = overdue.length + dueToday.length
  const total = remaining + doneToday.length
  const pct = total === 0 ? 0 : Math.round((doneToday.length / total) * 100)
  const time = plannedTime([...overdue, ...dueToday, ...waiting, ...doneToday])

  return (
    <div className={`view today-view ${narrow ? '' : 'is-wide compact-tasks'}`}>
      <header className="view-header">
        <div>
          <p className="eyebrow">{formatLongDate(now)}</p>
          <h1>
            {greetingFor(now)}
            {name ? `, ${name}` : ''}
          </h1>
          <p className="subtitle">
            {remaining === 0
              ? total === 0
                ? 'Nothing scheduled for today.'
                : 'Everything for today is done. Nice work.'
              : `You have ${remaining} ${remaining === 1 ? 'task' : 'tasks'} left today.`}
            {waiting.length > 0 && ` ${waiting.length} waiting on someone else.`}
          </p>
        </div>
        <AddButton onClick={() => onAdd(today)} />
      </header>
      {toolbar}

      {!name && (
        <div className="notice">
          Want a personal greeting?{' '}
          <button type="button" className="text-button" onClick={onGoToSettings}>
            Add your name in Settings
          </button>
        </div>
      )}

      {narrow && total > 0 && (
        <div className="progress-card" aria-label={`${pct}% of today's tasks done`}>
          <div className="progress-text">
            <span>Today&apos;s progress</span>
            <strong>
              {doneToday.length} of {total} done
              {time.planned > 0 && ` · ${formatDuration(time.planned)} planned · ${formatDuration(time.done)} done`}
            </strong>
          </div>
          <div className="progress-track">
            <div className="progress-fill" style={{ width: `${pct}%` }} />
          </div>
        </div>
      )}

      <DateReminders reminders={remindersFor(dates, today)} today={today} onOpen={onOpenDates} />

      <div className={narrow ? undefined : 'budget-layout'}>
        <div className="budget-main">
          <TaskSection title="Overdue" tone="danger" tasks={overdue} today={today} {...itemProps} />
          <TaskSection
            title="Today"
            tasks={dueToday}
            today={today}
            showDate={false}
            emptyText={overdue.length ? 'Nothing else due today.' : 'No tasks due today. Add one to get started.'}
            {...itemProps}
          />
          <TaskSection title="Waiting" tone="waiting" tasks={waiting} today={today} {...itemProps} />
          <TaskSection title="Completed today" tone="success" tasks={doneToday} today={today} {...itemProps} />
        </div>
        {!narrow && <TodaySide groups={groups} today={today} now={now} time={time} onEdit={itemProps.onEdit} />}
      </div>
    </div>
  )
}

export function UpcomingView({ tasks, now, onAdd, onOpenDay, toolbar, ...itemProps }) {
  const today = todayKey(now)
  const narrow = useNarrowScreen()
  const groups = getUpcomingGroups(tasks, today)
  const total = groups.reduce((n, g) => n + g.tasks.length, 0)
  const tomorrow = new Date(now)
  tomorrow.setDate(tomorrow.getDate() + 1)

  return (
    <div className={`view upcoming-view ${narrow ? '' : 'is-wide compact-tasks'}`}>
      <header className="view-header">
        <div>
          <p className="eyebrow">Planning ahead</p>
          <h1>Upcoming</h1>
          <p className="subtitle">
            {total === 0 ? 'Nothing planned yet.' : `${total} open ${total === 1 ? 'task' : 'tasks'} after today.`}
          </p>
        </div>
        <AddButton onClick={() => onAdd(todayKey(tomorrow))} />
      </header>
      {toolbar}

      <div className={narrow ? undefined : 'budget-layout'}>
        <div className="budget-main">
          {total === 0 && <p className="empty-state">Tasks with a future due date will show up here.</p>}
          {groups.map((g) =>
            !narrow && (g.id === 'week' || g.id === 'later') ? (
              <DaySplitSection key={g.id} group={g} today={today} {...itemProps} />
            ) : (
              <TaskSection
                key={g.id}
                title={g.label}
                tasks={g.tasks}
                today={today}
                showDate={g.id !== 'tomorrow' && g.id !== 'nodate'}
                {...itemProps}
              />
            ),
          )}
        </div>
        {!narrow && <UpcomingSide groups={groups} tasks={tasks} today={today} onOpenDay={onOpenDay} />}
      </div>
    </div>
  )
}

/** Computer only: a list with a small heading for each day (the date is left off the rows). */
function DaySplitSection({ group, today, ...itemProps }) {
  if (group.tasks.length === 0) return null
  const year = today.slice(0, 4)
  const dayName = (key) =>
    fromDateKey(key).toLocaleDateString(undefined, {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      ...(key.slice(0, 4) === year ? {} : { year: 'numeric' }),
    })
  return (
    <section className="task-section" data-testid={`upcoming-${group.id}`}>
      <h3 className="section-title">
        {group.label}
        <span className="section-count">{group.tasks.length}</span>
      </h3>
      {splitByDay(group.tasks).map((d) => (
        <div key={d.date} className="day-group" data-testid="day-group">
          <h4 className="day-subhead">
            {dayName(d.date)}
            {d.tasks.length > 1 && <span className="day-subhead-count">{d.tasks.length} tasks</span>}
          </h4>
          <ul className="task-list">
            {d.tasks.map((t) => (
              <TaskItem key={t.id} task={t} today={today} showDate={false} {...itemProps} />
            ))}
          </ul>
        </div>
      ))}
    </section>
  )
}

export function CompletedView({ tasks, now, toolbar, ...itemProps }) {
  const today = todayKey(now)
  const narrow = useNarrowScreen()
  const groups = getHistoryGroups(tasks, today)
  const total = groups.reduce((n, g) => n + g.tasks.length, 0)
  const thisWeek = countCompletedThisWeek(tasks, today)

  return (
    <div className={`view completed-view ${narrow ? '' : 'is-wide compact-tasks'}`}>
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

      <div className={narrow ? undefined : 'budget-layout'}>
        <div className="budget-main">
          {total === 0 && <p className="empty-state">Tasks you complete or cancel will be listed here.</p>}
          {groups.map((g) => (
            <TaskSection key={g.id} title={g.label} tasks={g.tasks} today={today} {...itemProps} />
          ))}
        </div>
        {!narrow && <CompletedSide tasks={tasks} today={today} thisWeek={thisWeek} />}
      </div>
    </div>
  )
}

/** Computer only: This week (done, streak, done today) and the last 14 days as a small chart. */
function CompletedSide({ tasks, today, thisWeek }) {
  const days = completedPerDay(tasks, today)
  const streakDays = streak(tasks, today)
  return (
    <aside className="budget-side" aria-label="Completed at a glance">
      <section className="dash-card budget-side-card" aria-label="This week" data-testid="completed-week">
        <header className="dash-card-head">
          <h2>This week</h2>
        </header>
        <div className="dash-hero" data-testid="stat-week-done">
          <span className="dash-hero-label">Done in the last 7 days</span>
          <span className="dash-hero-value">{thisWeek}</span>
        </div>
        <dl className="finance-facts">
          <div className="finance-fact" data-testid="stat-today-done">
            <dt>Done today</dt>
            <dd>{days.at(-1).count}</dd>
          </div>
          <div className="finance-fact" data-testid="stat-streak">
            <dt>Streak</dt>
            <dd>{streakDays === 1 ? '1 day' : `${streakDays} days`}</dd>
          </div>
        </dl>
      </section>
      <section className="dash-card budget-side-card" aria-label="Last 14 days" data-testid="completed-days">
        <header className="dash-card-head">
          <h2>Last 14 days</h2>
        </header>
        <CompletionChart days={days} today={today} />
      </section>
    </aside>
  )
}

export function SettingsView({ data, onUpdateSettings, onReplaceAll, onImportBills, onImportDates, onImportChores, onImportTravel, categoryActions, syncCard, installCard, workoutCard }) {
  const [nameDraft, setNameDraft] = useState(data.settings.name)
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
  const [travelImport, setTravelImport] = useState(null) // { file, plan }
  const folds = useFolds(SETTINGS_FOLD_KEY, SETTINGS_FOLDED_AT_FIRST)
  const narrow = useNarrowScreen()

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

  const nameCard = (
    <SettingsCard title="Your name">
      <p className="card-text">Used for the greeting on your Dashboard and Today page.</p>
      <form className="inline-form" onSubmit={saveName}>
        <input
          type="text"
          value={nameDraft}
          onChange={(e) => setNameDraft(e.target.value)}
          placeholder="Your first name"
          maxLength={40}
          aria-label="Your name"
        />
        <button type="submit" className="button button-primary">
          Save
        </button>
      </form>
    </SettingsCard>
  )
  const lookCard = (
    <SettingsCard title="Look" testId="look-card">
      <p className="card-text">The app’s colours, on this and your other devices.</p>
      <div className="segmented" role="radiogroup" aria-label="Look">
        {[
          ['wealth', 'Navy & gold', 'Cream pages, navy and gold'],
          ['navy', 'Dark navy', 'The original dark look'],
        ].map(([id, label, hint]) => (
          <label key={id} className={`segment look-choice ${data.settings.look === id ? "is-selected" : ""}`}>
            <input
              type="radio"
              name="look"
              value={id}
              checked={data.settings.look === id}
              onChange={() => onUpdateSettings({ look: id })}
            />
            <span className={`look-swatch look-swatch-${id}`} aria-hidden="true" />
            <span className="look-text">
              <span>{label}</span>
              <small>{hint}</small>
            </span>
          </label>
        ))}
      </div>
    </SettingsCard>
  )
  const categoriesCard = (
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
  )
  const backupCard = (
    <SettingsCard title="Backup">
      <p className="card-text">
        Your data is saved in this browser{syncCard ? ' (and in your Google Drive when sync is on)' : ''}. A backup
        file is still a good idea now and then: keep it somewhere safe.
      </p>
      <p className="card-text muted">Last backup: {lastBackup}</p>
      <div className="button-row">
        <button type="button" className="button button-primary" onClick={exportBackup}>
          Download backup
        </button>
        <button type="button" className="button button-ghost" onClick={() => fileInput.current?.click()}>
          Restore from backup…
        </button>
        <input
          ref={fileInput}
          type="file"
          accept="application/json,.json"
          onChange={chooseFile}
          hidden
          data-testid="import-input"
        />
      </div>
    </SettingsCard>
  )
  const billsCard = (
    <SettingsCard title="Import bills">
      <p className="card-text">
        Add bills, or fill in amounts and autopay for ones you have, from a bills import file. You'll see exactly
        what changes before anything is saved; nothing is removed.
      </p>
      <button type="button" className="button button-ghost" onClick={() => billsInput.current?.click()}>
        Import bills…
      </button>
      <input
        ref={billsInput}
        type="file"
        accept="application/json,.json"
        onChange={chooseBillsFile}
        hidden
        data-testid="bills-import-input"
      />
      <p className="card-text">Important dates can be brought in the same way, from an important dates import file.</p>
      <button type="button" className="button button-ghost" onClick={() => datesInput.current?.click()}>
        Import important dates…
      </button>
      <input
        ref={datesInput}
        type="file"
        accept="application/json,.json"
        onChange={chooseDatesFile}
        hidden
        data-testid="dates-import-input"
      />
      <p className="card-text">Chores, too: daily ones become a routine&rsquo;s steps, the rest become repeating tasks.</p>
      <button type="button" className="button button-ghost" onClick={() => choresInput.current?.click()}>
        Import chores…
      </button>
      <input
        ref={choresInput}
        type="file"
        accept="application/json,.json"
        onChange={chooseChoresFile}
        hidden
        data-testid="chores-import-input"
      />
      <p className="card-text">And travel: trips with their budgets, your bucket list and the places you&rsquo;ve been.</p>
      <button type="button" className="button button-ghost" onClick={() => travelInput.current?.click()}>
        Import travel…
      </button>
      <input
        ref={travelInput}
        type="file"
        accept="application/json,.json"
        onChange={chooseTravelFile}
        hidden
        data-testid="travel-import-input"
      />
    </SettingsCard>
  )

  return (
    <SettingsFoldContext.Provider value={folds}>
    <div className={`view settings-view ${narrow ? '' : 'is-wide'}`}>
      <header className="view-header">
        <div>
          <p className="eyebrow">Preferences</p>
          <h1>Settings &amp; Backup</h1>
        </div>
      </header>

      {message && (
        <div className={`notice tone-${message.tone}`} role="status">
          {message.text}
        </div>
      )}

      {narrow ? (
        <>
          {nameCard}
          {lookCard}
          {categoriesCard}
          {syncCard}
          {installCard}
          {workoutCard}
          {backupCard}
          {billsCard}
        </>
      ) : (
        <div className="settings-layout">
          <div className="settings-main">{categoriesCard}</div>
          <div className="settings-side">
            {nameCard}
            {lookCard}
            {syncCard}
            {installCard}
            {workoutCard}
            {backupCard}
            {billsCard}
          </div>
        </div>
      )}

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
            setMessage({
              tone: 'success',
              text: `Travel imported: ${n} ${n === 1 ? 'trip' : 'trips'}, ${bucket.add.length} bucket list ${bucket.add.length === 1 ? 'goal' : 'goals'}, ${places} ${places === 1 ? 'place' : 'places'}.`,
            })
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
    </div>
    </SettingsFoldContext.Provider>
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
