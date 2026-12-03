// The pop-up form used for both "Add task" and "Edit task".

import { useState } from 'react'
import { CATEGORIES, PRIORITIES, STATUSES, DEFAULT_CATEGORY, DEFAULT_PRIORITY, DEFAULT_STATUS } from '../lib/constants'
import { todayKey } from '../lib/dates'
import { MAX_INTERVAL, REPEAT_PRESETS, REPEAT_UNITS, presetFor } from '../lib/repeat'
import { Modal } from './Modal'
import { SubtaskEditor } from './Subtasks'
import { useSubtaskDraft } from '../hooks/useSubtaskDraft'

export function TaskForm({ task, defaultDueDate, defaultProjectId, projects = [], onSave, onDelete, onClose }) {
  const editing = Boolean(task)
  const [title, setTitle] = useState(task?.title ?? '')
  const [dueDate, setDueDate] = useState(task ? (task.dueDate ?? '') : (defaultDueDate ?? ''))
  const [priority, setPriority] = useState(task?.priority ?? DEFAULT_PRIORITY)
  const [category, setCategory] = useState(task?.category ?? DEFAULT_CATEGORY)
  const [notes, setNotes] = useState(task?.notes ?? '')
  const [status, setStatus] = useState(task?.status ?? DEFAULT_STATUS)
  const [projectId, setProjectId] = useState(task ? (task.projectId ?? '') : (defaultProjectId ?? ''))
  // Offer active projects, plus the task's current project even if it's completed.
  const projectChoices = projects.filter((p) => !p.completed || p.id === projectId)
  const steps = useSubtaskDraft(task?.subtasks ?? [])
  const [repeatPreset, setRepeatPreset] = useState(presetFor(task?.repeat))
  const [customInterval, setCustomInterval] = useState(String(task?.repeat?.interval ?? 2))
  const [customUnit, setCustomUnit] = useState(task?.repeat?.unit ?? 'week')
  const [error, setError] = useState('')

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
    onSave({ title, dueDate, priority, category, notes, status, projectId: projectId || null, subtasks: steps.finalList(), repeat })
  }

  const changeRepeat = (id) => {
    setRepeatPreset(id)
    if (error) setError('')
    // A repeating task needs a starting date: fill in today if empty.
    if (id !== 'none' && !dueDate) setDueDate(todayKey())
  }
  const repeats = repeatPreset !== 'none'

  return (
    <Modal title={editing ? 'Edit task' : 'New task'} onClose={onClose}>
      <form onSubmit={submit} className="task-form" noValidate>
        <label className="field">
          <span className="field-label">Title</span>
          <input
            type="text"
            value={title}
            onChange={(e) => {
              setTitle(e.target.value)
              if (error) setError('')
            }}
            placeholder="What needs to get done?"
            maxLength={200}
            autoFocus
            aria-invalid={Boolean(error)}
          />
          {error && <span className="field-error">{error}</span>}
        </label>

        <div className="field-row">
          <label className="field">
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

          <label className="field">
            <span className="field-label">Category</span>
            <select value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Category">
              {CATEGORIES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="field-row">
          <label className="field">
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
        </div>

        <div className="field-row">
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

          {repeatPreset === 'custom' && (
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
                    if (error) setError('')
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
          )}
        </div>
        {repeats && (
          <p className="field-hint">
            {dueDate
              ? 'When you complete this task, the next one is added right away.'
              : 'Repeating tasks need a date, so this will start today.'}
          </p>
        )}

        <fieldset className="field">
          <legend className="field-label">Priority</legend>
          <div className="segmented">
            {PRIORITIES.map((p) => (
              <label key={p.id} className={`segment ${priority === p.id ? 'is-selected' : ''}`}>
                <input
                  type="radio"
                  name="priority"
                  value={p.id}
                  checked={priority === p.id}
                  onChange={() => setPriority(p.id)}
                />
                <span className="dot" style={{ background: p.color }} />
                {p.label}
              </label>
            ))}
          </div>
        </fieldset>

        <div className="field">
          <span className="field-label" id="steps-label">
            Subtasks
          </span>
          <div role="group" aria-labelledby="steps-label">
            <SubtaskEditor
              subtasks={steps.subtasks}
              onChange={steps.setSubtasks}
              draft={steps.draft}
              onDraftChange={steps.setDraft}
            />
          </div>
        </div>

        <label className="field">
          <span className="field-label">Notes</span>
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Optional details"
            rows={3}
            maxLength={5000}
          />
        </label>

        <div className="modal-actions">
          {editing && (
            <button type="button" className="button button-danger-ghost push-left" onClick={onDelete}>
              Delete
            </button>
          )}
          <button type="button" className="button button-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="button button-primary">
            {editing ? 'Save changes' : 'Add task'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
