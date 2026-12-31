// Step 290: the parts of a project done at your own pace: its list of sessions, its notes, and the window for working
// on one session. The rules are in lib/ownPace.js. (Projects.jsx puts them on the page.)

import { useState } from 'react'
import { fromDateKey } from '../lib/dates'
import { notesNewest, quickDays, sessionPlace } from '../lib/ownPace'
import { isBegun, sessionGroups } from '../lib/projects'
import { closedDay, isOpen, subtaskProgress } from '../lib/tasks'
import { formatDuration, formatTime } from '../lib/time'
import { CheckIcon } from './Icons'
import { ConfirmDialog, Modal } from './Modal'
import { TaskItem } from './TaskItem'

const plural = (n, word) => `${n} ${n === 1 ? word : `${word}s`}`

/** "Sat, Jan 2", "Today" or "Tomorrow", and the time when it has one. */
function whenText(task, today) {
  if (!task.dueDate) return null
  const quick = quickDays(today).find((d) => d.day === task.dueDate && d.label !== 'Saturday')
  const day = quick?.label ?? fromDateKey(task.dueDate).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', ...(task.dueDate.slice(0, 4) === today.slice(0, 4) || task.dueDate < `${Number(today.slice(0, 4)) + 1}-03` ? {} : { year: 'numeric' }) })
  return task.time ? `${day} · ${formatTime(task.time)}` : day
}

/** "3 of 6 steps", or "6 steps" before any is ticked. */
function stepsText(task) {
  const steps = subtaskProgress(task)
  return !steps?.total ? null : steps.done ? `${steps.done} of ${steps.total} steps` : plural(steps.total, 'step')
}

export const StatusPill = ({ children }) => (
  <span className="op-pill" data-testid="project-status">
    {children}
  </span>
)

function SessionRow({ task, today, sayWaiting, onToggle, onOpen }) {
  const begun = isBegun(task)
  const facts = [whenText(task, today), task.duration && formatDuration(task.duration), (begun || !task.dueDate) && !(sayWaiting && !begun) && stepsText(task), sayWaiting && !begun && !task.dueDate && 'not scheduled', task.status === 'waiting' && 'waiting on someone'].filter(Boolean)
  const act = begun ? 'Continue' : task.dueDate ? 'Move' : '+ Date'
  return (
    <li className="op-row" data-testid="session">
      <button type="button" className={`check op-ring ${begun ? 'is-begun' : ''}`} onClick={() => onToggle(task.id)} aria-label={`Mark "${task.title}" as done`}>
        <CheckIcon size={13} />
      </button>
      <button type="button" className="op-name" onClick={() => onOpen(task)}>
        <b>{task.title}</b>
        {facts.length > 0 && <small>{facts.join(' · ')}</small>}
      </button>
      <button type="button" className="text-button op-act" onClick={() => onOpen(task, !begun)} aria-label={begun ? `Continue ${task.title}` : task.dueDate ? `Move ${task.title}` : `Add a date to ${task.title}`}>
        {act}
      </button>
    </li>
  )
}

/** In progress, On the calendar, Not scheduled, and the finished ones behind a button. `plain` (the Heirloom): one list. */
export function SessionList({ project, tasks, today, plain = false, onOpen, itemProps }) {
  const [showDone, setShowDone] = useState(false)
  const { begun, dated, waiting } = sessionGroups(tasks, project.id)
  const closed = tasks.filter((t) => t.projectId === project.id && !isOpen(t)).sort((a, b) => (closedDay(b) ?? '').localeCompare(closedDay(a) ?? ''))
  const groups = (plain ? [{ id: 'all', tasks: [...begun, ...dated, ...waiting] }] : [
    { id: 'begun', label: 'In progress', tasks: begun },
    { id: 'dated', label: 'On the calendar', tasks: dated },
    { id: 'waiting', label: 'Not scheduled', tasks: waiting },
  ]).filter((g) => g.tasks.length)
  return (
    <>
      {groups.length === 0 && <p className={closed.length ? 'section-empty pj-alldone' : 'empty-state'}>{closed.length ? 'Nothing left to do here.' : 'No sessions yet. Add one for each part you want to do in one go.'}</p>}
      {groups.map((g) => (
        <section key={g.id} className="task-section countdown-group" data-testid={`sessions-${g.id}`}>
          {g.label && (
            <h3 className="section-title">
              {g.label}
              <span className="section-count">{g.tasks.length}</span>
            </h3>
          )}
          <ul className="task-list op-list">
            {g.tasks.map((t) => (
              <SessionRow key={t.id} task={t} today={today} sayWaiting={plain} onToggle={itemProps.onToggle} onOpen={onOpen} />
            ))}
          </ul>
        </section>
      ))}
      {closed.length > 0 && (
        <section className="task-section countdown-group pj-closed" aria-label="Finished sessions">
          <button type="button" className="text-button" onClick={() => setShowDone((v) => !v)} aria-expanded={showDone}>
            {showDone ? '▾ Hide' : '▸ Show'} {plural(closed.length, 'finished session')}
          </button>
          {showDone && (
            <ul className="task-list">
              {closed.map((t) => (
                <TaskItem key={t.id} task={t} today={today} {...itemProps} />
              ))}
            </ul>
          )}
        </section>
      )}
    </>
  )
}

/** The project's notes with their days, newest first. Tap one to change it. */
export function NotesCard({ project, today, shown = 3, onAdd, onEdit }) {
  const [all, setAll] = useState(false)
  const [open, setOpen] = useState(null) // the note being written ({}) or changed
  const notes = notesNewest(project)
  const day = (key) => fromDateKey(key).toLocaleDateString(undefined, { month: 'short', day: 'numeric', ...(key.slice(0, 4) === today.slice(0, 4) ? {} : { year: 'numeric' }) })
  return (
    <section className="bl-card op-notes" data-testid="project-notes">
      <h2 className="nw-card-title">Notes</h2>
      {notes.length === 0 ? (
        <p className="op-none">What you get done in a session is kept here, with its day.</p>
      ) : (
        <ul>
          {(all ? notes : notes.slice(0, shown)).map((n) => (
            <li key={n.id}>
              <button type="button" onClick={() => setOpen(n)} data-testid="project-note">
                <small>{[day(n.day), n.title].filter(Boolean).join(' · ')}</small>
                <span>{n.text}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="op-notes-foot">
        <button type="button" className="text-button" onClick={() => setOpen({})}>
          + Add a note
        </button>
        {notes.length > shown && (
          <button type="button" className="text-button" onClick={() => setAll((v) => !v)} aria-expanded={all}>
            {all ? 'Show fewer' : `Show all ${notes.length}`}
          </button>
        )}
      </p>
      {open && <NoteWindow note={open} onClose={() => setOpen(null)} onSave={(text) => (open.id ? onEdit(open.id, text) : onAdd({ day: today, text }))} />}
    </section>
  )
}

function NoteWindow({ note, onSave, onClose }) {
  const [text, setText] = useState(note.text ?? '')
  const [deleting, setDeleting] = useState(false)
  if (deleting)
    return (
      <ConfirmDialog
        title="Delete note?"
        message="This note will be deleted from the project."
        onCancel={() => setDeleting(false)}
        onConfirm={() => {
          onSave('')
          onClose()
        }}
      />
    )
  return (
    <Modal title={note.id ? 'Edit note' : 'Add a note'} onClose={onClose} width={460} labelledBy="note-window-title">
      <form
        className="task-form"
        onSubmit={(e) => {
          e.preventDefault()
          if (!text.trim()) return
          onSave(text)
          onClose()
        }}
      >
        <label className="field">
          <span className="field-label">Note</span>
          <textarea rows={4} maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} autoFocus />
        </label>
        <div className="modal-actions">
          {note.id && (
            <button type="button" className="button button-danger-ghost push-left" onClick={() => setDeleting(true)}>
              Delete
            </button>
          )}
          <button type="button" className="button button-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="button button-primary" disabled={!text.trim()}>
            Save note
          </button>
        </div>
      </form>
    </Modal>
  )
}

/**
 * Working on one session: tick its steps, write what you got done, pick a day if you like, then pause or finish.
 * Ticks and the day are saved as you go; the note is saved when you leave with one of the buttons.
 */
export function SessionWindow({ task, project, tasks, today, choosing = false, onToggleStep, onSchedule, onEdit, onPause, onFinish, onClose }) {
  const [note, setNote] = useState('')
  const days = quickDays(today)
  // Tomorrow can be a Saturday, and so can today: then that day is offered once.
  const quick = days.filter((d, i) => days.findIndex((x) => x.day === d.day) === i)
  const known = task.dueDate === null || (quick.some((d) => d.day === task.dueDate) && !task.time)
  const [picking, setPicking] = useState(choosing || !known)
  const place = sessionPlace(tasks, task)
  const steps = subtaskProgress(task)
  const choice = picking ? 'pick' : (task.dueDate ?? 'none')
  const pill = (id, label, choose) => (
    <label key={id} className={`op-opt ${choice === id ? 'is-selected' : ''}`}>
      <input type="radio" name="session-day" data-saves-now value={id} checked={choice === id} onChange={choose} />
      {label}
    </label>
  )
  const setDay = (day) => {
    setPicking(false)
    onSchedule(day, null)
  }
  return (
    <Modal title={task.title} onClose={onClose} labelledBy="session-title" className="op-window">
      <form
        className="task-form"
        onSubmit={(e) => {
          e.preventDefault()
          onFinish(note)
        }}
      >
        <p className="op-facts">
          <span>{[project.name, place && `Session ${place.at} of ${place.of}`, task.duration && formatDuration(task.duration)].filter(Boolean).join(' · ')}</span>
          {isBegun(task) && <span className="op-pill">In progress</span>}
        </p>
        {task.notes && <p className="op-about">{task.notes}</p>}

        {steps?.total > 0 && (
          <fieldset className="field">
            <legend className="field-label">
              Steps, {steps.done} of {steps.total}
            </legend>
            <ul className="op-steps">
              {task.subtasks.map((s) => (
                <li key={s.id}>
                  <button type="button" role="checkbox" aria-checked={s.done} onClick={() => onToggleStep(s.id)}>
                    <i aria-hidden="true">{s.done && <CheckIcon size={13} />}</i>
                    <span>{s.title}</span>
                  </button>
                </li>
              ))}
            </ul>
          </fieldset>
        )}

        <label className="field">
          <span className="field-label">What I got done (optional)</span>
          <textarea rows={2} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Kept in the project's notes with today's date" />
        </label>

        <fieldset className="field">
          <legend className="field-label">Day (optional)</legend>
          <div className="op-opts" role="radiogroup" aria-label="Day">
            {pill('none', 'Not scheduled', () => setDay(null))}
            {quick.map((d) => pill(d.day, d.label, () => setDay(d.day)))}
            {pill('pick', 'Pick a day and time…', () => setPicking(true))}
          </div>
          {picking && (
            <div className="op-pick">
              <input type="date" data-saves-now min={today} value={task.dueDate ?? ''} aria-label="Day" onChange={(e) => onSchedule(e.target.value || null, e.target.value ? task.time : null)} />
              <input type="time" data-saves-now value={task.time ?? ''} aria-label="Time" disabled={!task.dueDate} onChange={(e) => onSchedule(task.dueDate, e.target.value || null)} />
            </div>
          )}
        </fieldset>

        <div className="modal-actions">
          <button type="button" className="button button-ghost push-left" onClick={() => onEdit(note)}>
            Edit
          </button>
          <button type="button" className="button button-ghost" onClick={() => onPause(note)}>
            Pause for now
          </button>
          <button type="submit" className="button button-primary">
            Finish session
          </button>
        </div>
      </form>
    </Modal>
  )
}
