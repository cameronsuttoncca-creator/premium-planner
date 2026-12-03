// The three main screens: Today, Upcoming, and Settings & Backup.

import { useRef, useState } from 'react'
import { formatLongDate, greetingFor, todayKey } from '../lib/dates'
import { countCompletedThisWeek, getHistoryGroups, getTodayGroups, getUpcomingGroups } from '../lib/tasks'
import { parseBackupText, toBackupText } from '../lib/storage'
import { formatDuration, plannedTime } from '../lib/time'
import { TaskSection } from './TaskItem'
import { PlusIcon } from './Icons'
import { ConfirmDialog } from './Modal'
import { CategorySettings } from './CategorySettings'
import { BillsImportDialog } from './Bills'
import { parseBillsFile, planBillsImport } from '../lib/bills'

function AddButton({ onClick }) {
  return (
    <button type="button" className="button button-primary" onClick={onClick}>
      <PlusIcon size={16} /> Add task
    </button>
  )
}

export function TodayView({ tasks, name, now, onAdd, onGoToSettings, toolbar, ...itemProps }) {
  const today = todayKey(now)
  const { overdue, dueToday, waiting, doneToday } = getTodayGroups(tasks, today)
  const remaining = overdue.length + dueToday.length
  const total = remaining + doneToday.length
  const pct = total === 0 ? 0 : Math.round((doneToday.length / total) * 100)
  const time = plannedTime([...overdue, ...dueToday, ...waiting, ...doneToday])

  return (
    <div className="view">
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

      {total > 0 && (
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
  )
}

export function UpcomingView({ tasks, now, onAdd, toolbar, ...itemProps }) {
  const today = todayKey(now)
  const groups = getUpcomingGroups(tasks, today)
  const total = groups.reduce((n, g) => n + g.tasks.length, 0)
  const tomorrow = new Date(now)
  tomorrow.setDate(tomorrow.getDate() + 1)

  return (
    <div className="view">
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

      {total === 0 && <p className="empty-state">Tasks with a future due date will show up here.</p>}
      {groups.map((g) => (
        <TaskSection
          key={g.id}
          title={g.label}
          tasks={g.tasks}
          today={today}
          showDate={g.id !== 'tomorrow' && g.id !== 'nodate'}
          {...itemProps}
        />
      ))}
    </div>
  )
}

export function CompletedView({ tasks, now, toolbar, ...itemProps }) {
  const today = todayKey(now)
  const groups = getHistoryGroups(tasks, today)
  const total = groups.reduce((n, g) => n + g.tasks.length, 0)
  const thisWeek = countCompletedThisWeek(tasks, today)

  return (
    <div className="view">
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

      {total === 0 && <p className="empty-state">Tasks you complete or cancel will be listed here.</p>}
      {groups.map((g) => (
        <TaskSection key={g.id} title={g.label} tasks={g.tasks} today={today} {...itemProps} />
      ))}
    </div>
  )
}

function downloadFile(filename, text) {
  const blob = new Blob([text], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function SettingsView({ data, onUpdateSettings, onReplaceAll, onImportBills, categoryActions }) {
  const [nameDraft, setNameDraft] = useState(data.settings.name)
  const [message, setMessage] = useState(null)
  const [pendingImport, setPendingImport] = useState(null)
  const fileInput = useRef(null)
  const billsInput = useRef(null)
  const [billsImport, setBillsImport] = useState(null) // { bills, plan }

  const chooseBillsFile = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    const result = parseBillsFile(await file.text())
    if (result.error) return setMessage({ tone: 'danger', text: result.error })
    setBillsImport({ bills: result.bills, plan: planBillsImport(data.tasks, result.bills) })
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

  return (
    <div className="view">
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

      <section className="card">
        <h3 className="card-title">Your name</h3>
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
      </section>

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

      <section className="card">
        <h3 className="card-title">Backup</h3>
        <p className="card-text">
          Your tasks are saved only in this browser on this computer. Download a backup file regularly and keep it
          somewhere safe (for example, Google Drive).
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
      </section>

      <section className="card">
        <h3 className="card-title">Import bills</h3>
        <p className="card-text">
          Add amounts to your bills from a bills import file. You'll see exactly what changes before anything is
          saved; nothing is removed.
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
      </section>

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
  )
}
