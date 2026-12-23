// The form used for both "Add task" and "Edit task".
// Phone: a panel from the bottom. Computer: a small pop-up to add, a panel down the side to edit (Meridian).

import { useState } from 'react'
import { PRIORITIES, STATUSES, DEFAULT_PRIORITY, DEFAULT_STATUS } from '../lib/constants'
import { useCategories } from '../hooks/useCategories'
import { finishNote } from '../lib/journal'
import { addDays, fromDateKey, todayKey } from '../lib/dates'
import { MAX_INTERVAL, REPEAT_PRESETS, REPEAT_UNITS, presetFor } from '../lib/repeat'
import { DURATION_PRESETS, MAX_DURATION, formatDuration, formatTimeRange } from '../lib/time'
import { Modal } from './Modal'
import { ChevronIcon } from './Icons'
import { SubtaskEditor } from './Subtasks'
import { useSubtaskDraft } from '../hooks/useSubtaskDraft'
import { useNarrowScreen, wideScreen } from '../hooks/useNarrowScreen'

export function TaskForm({ task, defaultTitle, defaultDueDate, defaultTime, defaultCategory, defaultProjectId, projects = [], onSave, onDelete, onClose }) {
  const editing = Boolean(task)
  const [title, setTitle] = useState(task?.title ?? defaultTitle ?? '')
  const [dueDate, setDueDate] = useState(task ? (task.dueDate ?? '') : (defaultDueDate ?? ''))
  const [priority, setPriority] = useState(task?.priority ?? DEFAULT_PRIORITY)
  const categories = useCategories()
  const [category, setCategory] = useState(task?.category ?? defaultCategory ?? categories.defaultId)
  const [notes, setNotes] = useState(task?.notes ?? '')
  const [status, setStatus] = useState(task?.status ?? DEFAULT_STATUS)
  const [projectId, setProjectId] = useState(task ? (task.projectId ?? '') : (defaultProjectId ?? ''))
  // Offer active projects, plus the task's current project even if it's completed.
  const projectChoices = projects.filter((p) => !p.completed || p.id === projectId)
  const steps = useSubtaskDraft(task?.subtasks ?? [])
  const [repeatPreset, setRepeatPreset] = useState(presetFor(task?.repeat))
  const [customInterval, setCustomInterval] = useState(String(task?.repeat?.interval ?? 2))
  const [customUnit, setCustomUnit] = useState(task?.repeat?.unit ?? 'week')
  const [fromDone, setFromDone] = useState(task?.repeat?.fromDone === true)
  const [time, setTime] = useState(task ? (task.time ?? '') : (defaultTime ?? ''))
  const initialDuration = task?.duration ?? null
  const [durationChoice, setDurationChoice] = useState(
    !initialDuration ? 'none' : DURATION_PRESETS.includes(initialDuration) ? String(initialDuration) : 'custom',
  )
  const [customHours, setCustomHours] = useState(initialDuration ? String(Math.floor(initialDuration / 60)) : '0')
  const [customMinutes, setCustomMinutes] = useState(initialDuration ? String(initialDuration % 60) : '30')
  const [error, setError] = useState('')
  // Completed tasks can have the day they were completed corrected.
  const canFixCompletedOn = Boolean(task?.completed && task.completedAt)
  const [completedOn, setCompletedOn] = useState(canFixCompletedOn ? todayKey(new Date(task.completedAt)) : '')

  // On a phone the form starts short (Title, Due date, Category); "More options" shows the rest.
  // A task that already uses any of the other fields opens with everything shown.
  // Meridian: on a computer a new task is a small pop-up (Title, Date, Project, Priority) with the rest
  // behind "More options"; editing opens a panel down the side with every field.
  const narrow = useNarrowScreen()
  const [showMore, setShowMore] = useState(() =>
    Boolean(
      task
        ? task.time ||
            task.duration ||
            (task.priority && task.priority !== DEFAULT_PRIORITY) ||
            (task.status && task.status !== DEFAULT_STATUS) ||
            task.projectId ||
            task.repeat ||
            task.subtasks?.length ||
            task.notes ||
            canFixCompletedOn
        : defaultTime || (defaultProjectId && !wideScreen()),
    ),
  )
  const full = narrow ? showMore : editing || showMore

  // The duration in minutes from the form, or null; undefined means "not valid".
  const durationValue = (() => {
    if (durationChoice === 'none') return null
    if (durationChoice !== 'custom') return Number(durationChoice)
    const h = customHours === '' ? 0 : Number(customHours)
    const m = customMinutes === '' ? 0 : Number(customMinutes)
    if (!Number.isInteger(h) || !Number.isInteger(m) || h < 0 || m < 0 || m > 59) return undefined
    const total = h * 60 + m
    return total >= 1 && total <= MAX_DURATION ? total : undefined
  })()

  const submit = (e) => {
    e.preventDefault()
    if (!title.trim()) {
      setError('Please give the task a title.')
      return
    }
    let repeat = null
    if (repeatPreset === 'custom') {
      const n = Number(customInterval)
      if (!Number.isInteger(n) || n < 1 || n > MAX_INTERVAL) {
        setError(`Repeat every must be a whole number from 1 to ${MAX_INTERVAL}.`)
        return
      }
      repeat = { unit: customUnit, interval: n }
    } else if (repeatPreset !== 'none') {
      repeat = REPEAT_PRESETS.find((p) => p.id === repeatPreset).repeat
    }
    if (repeat && fromDone) repeat = { ...repeat, fromDone: true }
    if (durationValue === undefined) {
      setError('Custom duration must be between 1 minute and 24 hours (minutes 0–59).')
      return
    }
    if (canFixCompletedOn && (!completedOn || completedOn > todayKey())) {
      setError(completedOn ? "Completed on can't be in the future." : 'Choose the day the task was completed.')
      return
    }
    onSave({
      title,
      dueDate,
      time: time || null,
      duration: durationValue,
      priority,
      category,
      notes,
      status,
      projectId: projectId || null,
      subtasks: steps.finalList(),
      repeat,
      completedOn: canFixCompletedOn ? completedOn : null,
    })
  }

  const changeRepeat = (id) => {
    setRepeatPreset(id)
    if (error) setError('')
    // A repeating task needs a starting date: fill in today if empty.
    if (id !== 'none' && !dueDate) setDueDate(todayKey())
  }
  const repeats = repeatPreset !== 'none'

  // ----- The fields. Each is written once; the phone, the small "new task" pop-up and the side panel lay them out. -----
  const clearError = () => error && setError('')

  const titleField = (
    <label className="field gl-tf-title">
      <span className="field-label">Title</span>
      <input
        type="text"
        value={title}
        onChange={(e) => {
          setTitle(e.target.value)
          clearError()
        }}
        placeholder="What needs to get done?"
        maxLength={200}
        autoFocus={wideScreen()}
        aria-invalid={Boolean(error)}
      />
      {error && <span className="field-error">{error}</span>}
    </label>
  )

  const dateField = (
    <label className="field gl-tf-date">
      <span className="field-label">Due date</span>
      <div className="date-input">
        <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} aria-label="Due date" />
        {dueDate && (
          <button type="button" className="text-button" onClick={() => setDueDate('')}>
            Clear
          </button>
        )}
      </div>
    </label>
  )

  const timeField = (
    <label className="field">
      <span className="field-label">Time (optional)</span>
      <div className="date-input">
        <input type="time" value={time} onChange={(e) => setTime(e.target.value)} aria-label="Time" step={300} />
        {time && (
          <button type="button" className="text-button" onClick={() => setTime('')} aria-label="Clear time">
            Clear
          </button>
        )}
      </div>
    </label>
  )

  const completedOnRow = canFixCompletedOn && (
    <div className="field-row">
      <label className="field">
        <span className="field-label">Completed on</span>
        <input
          type="date"
          value={completedOn}
          max={todayKey()}
          onChange={(e) => {
            setCompletedOn(e.target.value)
            clearError()
          }}
          aria-label="Completed on"
        />
      </label>
      <p className="field-hint completed-on-hint">Finished at {finishNote(task).time}. Change this if you ticked the task off on the wrong day.</p>
    </div>
  )

  const durationField = (
    <fieldset className="field">
      <legend className="field-label">Duration (optional)</legend>
      <div className="segmented wrap">
        {[
          { id: 'none', label: 'None' },
          ...DURATION_PRESETS.map((m) => ({ id: String(m), label: formatDuration(m) })),
          { id: 'custom', label: 'Custom' },
        ].map((d) => (
          <label key={d.id} className={`segment ${durationChoice === d.id ? 'is-selected' : ''}`}>
            <input
              type="radio"
              name="duration"
              value={d.id}
              checked={durationChoice === d.id}
              onChange={() => {
                setDurationChoice(d.id)
                clearError()
              }}
            />
            {d.label}
          </label>
        ))}
      </div>
      {durationChoice === 'custom' && (
        <div className="every-row duration-custom">
          <input
            type="number"
            min={0}
            max={24}
            value={customHours}
            onChange={(e) => {
              setCustomHours(e.target.value)
              clearError()
            }}
            aria-label="Duration hours"
          />
          <span>h</span>
          <input
            type="number"
            min={0}
            max={59}
            step={5}
            value={customMinutes}
            onChange={(e) => {
              setCustomMinutes(e.target.value)
              clearError()
            }}
            aria-label="Duration minutes"
          />
          <span>m</span>
        </div>
      )}
      {time && durationValue && <p className="field-hint">{formatTimeRange(time, durationValue)}</p>}
    </fieldset>
  )

  const projectField = (
    <label className="field gl-tf-project">
      <span className="field-label">Project</span>
      <select value={projectId} onChange={(e) => setProjectId(e.target.value)} aria-label="Project">
        <option value="">No project</option>
        {projectChoices.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
            {p.completed ? ' (completed)' : ''}
          </option>
        ))}
      </select>
    </label>
  )

  const statusField = (
    <label className="field">
      <span className="field-label">Status</span>
      <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status">
        {STATUSES.map((st) => (
          <option key={st.id} value={st.id}>
            {st.label}
          </option>
        ))}
      </select>
    </label>
  )

  const categoryField = (
    <label className="field">
      <span className="field-label">Category</span>
      <select value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Category">
        {categories.list.map((c) => (
          <option key={c.id} value={c.id}>
            {c.label}
          </option>
        ))}
      </select>
    </label>
  )

  const repeatField = (
    <label className="field">
      <span className="field-label">Repeat</span>
      <select value={repeatPreset} onChange={(e) => changeRepeat(e.target.value)} aria-label="Repeat">
        {REPEAT_PRESETS.map((p) => (
          <option key={p.id} value={p.id}>
            {p.label}
          </option>
        ))}
      </select>
    </label>
  )

  const repeatEvery = (
    <div className="field">
      <span className="field-label" id="every-label">
        Every
      </span>
      <div className="every-row" role="group" aria-labelledby="every-label">
        <input
          type="number"
          min={1}
          max={MAX_INTERVAL}
          value={customInterval}
          onChange={(e) => {
            setCustomInterval(e.target.value)
            clearError()
          }}
          aria-label="Repeat every (number)"
        />
        <select value={customUnit} onChange={(e) => setCustomUnit(e.target.value)} aria-label="Repeat unit">
          {REPEAT_UNITS.map((u) => (
            <option key={u} value={u}>
              {u}s
            </option>
          ))}
        </select>
      </div>
    </div>
  )

  // What goes under the Repeat choice: "every N", count-from-done and a line on how repeating works.
  const repeatExtras = (
    <>
      {repeatPreset === 'custom' && (
        <div className="field-row">
          <span />
          {repeatEvery}
        </div>
      )}
      {repeats && (
        <label className="field checkbox-field">
          <input type="checkbox" checked={fromDone} onChange={(e) => setFromDone(e.target.checked)} />
          <span>
            Count from when it&rsquo;s done
            <span className="field-hint">
              {fromDone
                ? 'The next one is due one repeat after the day you finish it (good for chores).'
                : 'Off: the next one keeps to the schedule, even if you finish late.'}
            </span>
          </span>
        </label>
      )}
      {repeats && (
        <p className="field-hint">
          {dueDate ? 'When you complete this task, the next one is added right away.' : 'Repeating tasks need a date, so this will start today.'}
        </p>
      )}
    </>
  )

  const priorityField = (
    <fieldset className="field gl-tf-priority">
      <legend className="field-label">Priority</legend>
      <div className="segmented">
        {PRIORITIES.map((p) => (
          <label key={p.id} className={`segment ${priority === p.id ? 'is-selected' : ''}`}>
            <input type="radio" name="priority" value={p.id} checked={priority === p.id} onChange={() => setPriority(p.id)} />
            <span className="dot" style={{ background: p.color }} />
            {p.label}
          </label>
        ))}
      </div>
    </fieldset>
  )

  const subtasksField = (
    <div className="field">
      <span className="field-label" id="steps-label">
        Subtasks
      </span>
      <div role="group" aria-labelledby="steps-label">
        <SubtaskEditor subtasks={steps.subtasks} onChange={steps.setSubtasks} draft={steps.draft} onDraftChange={steps.setDraft} />
      </div>
    </div>
  )

  const notesField = (
    <label className="field">
      <span className="field-label">Notes</span>
      <textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Optional details" rows={3} maxLength={5000} />
    </label>
  )

  const actions = (
    <div className="modal-actions">
      {editing && (
        <button type="button" className="button button-danger-ghost push-left" onClick={onDelete}>
          Delete
        </button>
      )}
      {!editing && !narrow && <span className="gl-tf-hint push-left">Only a title is needed</span>}
      <button type="button" className="button button-ghost" onClick={onClose}>
        Cancel
      </button>
      <button type="submit" className="button button-primary">
        {editing ? 'Save changes' : 'Add task'}
      </button>
    </div>
  )

  // ----- Phone: a panel from the bottom, short at first (as it has always been). -----
  if (narrow) {
    return (
      <Modal title={editing ? 'Edit task' : 'New task'} onClose={onClose}>
        <form onSubmit={submit} className="task-form" noValidate>
          {titleField}
          <div className="field-row">
            {dateField}
            {full && timeField}
          </div>
          {full && completedOnRow}
          {full && (
            <>
              {durationField}
              <div className="field-row">
                {projectField}
                {statusField}
              </div>
            </>
          )}
          <div className="field-row">
            {categoryField}
            {full && repeatField}
          </div>
          {full && repeatExtras}
          {!full && (
            <button type="button" className="text-button more-options" onClick={() => setShowMore(true)} aria-expanded="false">
              More options
              <span className="muted">Time, priority, repeat, project, subtasks, notes</span>
            </button>
          )}
          {full && (
            <>
              {priorityField}
              {subtasksField}
              {notesField}
            </>
          )}
          {actions}
        </form>
      </Modal>
    )
  }

  // ----- Computer, editing: a panel down the right-hand side with every field, in four short sections. -----
  if (editing) {
    return (
      <Modal title="Edit task" eyebrow="Task" onClose={onClose} presentation="drawer" width={460} className="gl-task-drawer">
        <form onSubmit={submit} className="task-form gl-tf gl-tf-edit" noValidate>
          {titleField}
          <section className="gl-tf-section" aria-label="When">
            <h3 className="gl-tf-heading">When</h3>
            <div className="field-row">
              {dateField}
              {timeField}
            </div>
            {completedOnRow}
            {durationField}
            {repeatField}
            {repeatExtras}
          </section>
          <section className="gl-tf-section" aria-label="Where it belongs">
            <h3 className="gl-tf-heading">Where it belongs</h3>
            <div className="field-row">
              {projectField}
              {categoryField}
            </div>
            {priorityField}
            {statusField}
          </section>
          <section className="gl-tf-section" aria-label="Steps">
            <h3 className="gl-tf-heading">
              Steps
              {steps.subtasks.length > 0 && (
                <span className="gl-tf-count">
                  {steps.subtasks.filter((s) => s.done).length} of {steps.subtasks.length}
                </span>
              )}
            </h3>
            {subtasksField}
          </section>
          <section className="gl-tf-section" aria-label="Notes">
            <h3 className="gl-tf-heading">Notes</h3>
            {notesField}
          </section>
          {actions}
        </form>
      </Modal>
    )
  }

  // ----- Computer, adding: a small pop-up. Title, then Date, Project and Priority; the rest is one click away. -----
  const quickDays = quickDates(todayKey())
  return (
    <Modal title="New task" onClose={onClose} width={560} className="gl-task-add">
      <form onSubmit={submit} className="task-form gl-tf gl-tf-add" noValidate>
        {titleField}
        <div className="gl-tf-trio">
          {dateField}
          {projectField}
        </div>
        <div className="gl-tf-quick" role="group" aria-label="Quick dates">
          {quickDays.map((d) => (
            <button key={d.label} type="button" className={`gl-tf-day ${dueDate === d.key ? 'is-on' : ''}`} aria-pressed={dueDate === d.key} onClick={() => setDueDate(d.key)}>
              {d.label}
              {d.note && <span>{d.note}</span>}
            </button>
          ))}
        </div>
        {priorityField}
        <button
          type="button"
          className={`gl-tf-more ${full ? 'is-open' : ''}`}
          onClick={() => setShowMore((v) => !v)}
          aria-expanded={full}
          aria-controls="gl-tf-rest"
        >
          <ChevronIcon size={14} />
          <b>More options</b>
          {!full && <span>Time, repeat, steps, notes, category, status</span>}
        </button>
        {full && (
          <div className="gl-tf-rest" id="gl-tf-rest">
            <div className="field-row">
              {timeField}
              {repeatField}
            </div>
            {repeatExtras}
            {durationField}
            <div className="field-row">
              {categoryField}
              {statusField}
            </div>
            {subtasksField}
            {notesField}
          </div>
        )}
        {actions}
      </form>
    </Modal>
  )
}

/** The quick choices under the date in the small "new task" pop-up: today, tomorrow, this weekend, next week, no date. */
function quickDates(today) {
  const day = fromDateKey(today)
  const weekday = day.getDay() // 0 Sunday … 6 Saturday
  const short = (key) => {
    const d = fromDateKey(key)
    return `${d.toLocaleDateString(undefined, { weekday: 'short' })} ${d.getDate()}`
  }
  const saturday = addDays(today, weekday === 6 ? 7 : 6 - weekday)
  const monday = addDays(today, ((8 - weekday) % 7) || 7)
  const tomorrow = addDays(today, 1)
  return [
    { label: 'Today', key: today, note: '' },
    { label: 'Tomorrow', key: tomorrow, note: '' },
    ...(saturday !== tomorrow ? [{ label: 'This weekend', key: saturday, note: short(saturday) }] : []),
    ...(monday !== tomorrow ? [{ label: 'Next week', key: monday, note: short(monday) }] : []),
    { label: 'No date', key: '', note: '' },
  ]
}
