// Batch 3 (UP1): tasks with no due date as two-line rows with a quick "+ Date", and
// "Give them dates" to date several at once. Opening a row still opens the full task.

import { useState } from 'react'
import { useCategories } from '../hooks/useCategories'
import { subtaskProgress } from '../lib/tasks'
import { CheckIcon } from './Icons'
import { leftFromProjects } from '../lib/trash'
import { ConfirmDialog, Modal } from './Modal'

function extras(task, label) {
  const steps = subtaskProgress(task)
  return [label, steps?.total ? `${steps.total} ${steps.total === 1 ? 'subtask' : 'subtasks'}` : '', task.notes ? 'Note' : ''].filter(Boolean).join(' · ')
}

function DateAll({ tasks, today, onSave, onClose }) {
  const [dates, setDates] = useState({})
  const picked = Object.values(dates).filter(Boolean).length
  return (
    <Modal title="Give them dates" onClose={onClose} width={480}>
      <div className="nodate-all" data-testid="nodate-all">
        <p className="field-hint">Pick a date for any of them. Leave a box empty to keep that one undated.</p>
        <ul className="nodate-all-list">
          {tasks.map((t) => (
            <li key={t.id}>
              <span className="nodate-all-title">{t.title}</span>
              <input type="date" min={today} aria-label={`Date for ${t.title}`} value={dates[t.id] ?? ''} onChange={(e) => setDates({ ...dates, [t.id]: e.target.value })} />
            </li>
          ))}
        </ul>
        <div className="modal-actions">
          <button type="button" className="button button-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="button button-primary" disabled={!picked} onClick={() => onSave(dates)}>
            {picked ? `Save ${picked} ${picked === 1 ? 'date' : 'dates'}` : 'Save dates'}
          </button>
        </div>
      </div>
    </Modal>
  )
}

/** How many more wait in projects, which has them (Step 292). */
export function InProjects({ count, onOpen }) {
  if (!count) return null
  return (
    <p className="nodate-projects" data-testid="nodate-projects">
      {count} more without a date {count === 1 ? 'is' : 'are'} in your projects.{' '}
      <button type="button" className="text-button" onClick={onOpen}>
        Open Projects
      </button>
    </p>
  )
}

/** Tasks that stayed behind when their projects were deleted, and deleting them all at once (Step 294). */
export function LeftOver({ tasks, trash, onDelete }) {
  const [sure, setSure] = useState(false)
  const { ids, names } = leftFromProjects(tasks, trash)
  if (!ids.length || !onDelete) return null
  const one = ids.length === 1
  const from = names.length > 3 ? `${names.slice(0, 2).join(', ')} and ${names.length - 2} more` : names.join(', ')
  return (
    <div className="nodate-projects" data-testid="nodate-leftover">
      {ids.length} {one ? 'is' : 'are'} left from {names.length === 1 ? 'a project' : 'projects'} you deleted ({from}).{' '}
      <button type="button" className="text-button" onClick={() => setSure(true)}>
        Delete {one ? 'it' : 'them'}
      </button>
      {sure && (
        <ConfirmDialog
          title={one ? 'Delete this task?' : `Delete ${ids.length} tasks?`}
          message={`${one ? 'The open task' : 'The open tasks without a date'} left from ${from} will be deleted. You can get ${one ? 'it' : 'them'} back from Settings → Trash for 30 days.`}
          confirmLabel={one ? 'Delete' : `Delete ${ids.length} tasks`}
          onCancel={() => setSure(false)}
          onConfirm={() => {
            setSure(false)
            onDelete(ids)
          }}
        />
      )}
    </div>
  )
}

export function NoDateCard({ tasks, trash, onDeleteTasks, inProjects = 0, onOpenProjects, today, onToggle, onEdit, onSetDate }) {
  const categories = useCategories()
  const [dating, setDating] = useState(null) // the task whose quick date box is open
  const [all, setAll] = useState(false)
  return (
    <section className="dash-card budget-side-card nodate-card" data-testid="upcoming-nodate" aria-label="No due date">
      <div className="nodate-head">
        <h3 className="section-title">
          No due date
          <span className="section-count">{tasks.length}</span>
        </h3>
        {tasks.length > 1 && onSetDate && (
          <button type="button" className="button button-small" onClick={() => setAll(true)}>
            Give them dates
          </button>
        )}
      </div>
      <LeftOver tasks={tasks} trash={trash} onDelete={onDeleteTasks} />
      {tasks.length === 0 ? (
        <p className="section-empty">{inProjects ? 'Nothing outside your projects.' : 'Every open task has a date.'}</p>
      ) : (
        <ul className="nodate-list">
          {tasks.map((t) => (
            <li key={t.id} className="nodate-row" data-testid="nodate-row">
              <button type="button" className="check" onClick={() => onToggle(t.id)} aria-label={`Mark "${t.title}" as done`} aria-pressed={false}>
                <CheckIcon size={14} />
              </button>
              <button type="button" className="nodate-body" onClick={() => onEdit(t)}>
                <span className="nodate-title">{t.title}</span>
                <span className="nodate-sub">{extras(t, categories.get(t.category).label)}</span>
              </button>
              {onSetDate &&
                (dating === t.id ? (
                  <input
                    type="date"
                    className="nodate-pick"
                    min={today}
                    autoFocus
                    aria-label={`Date for ${t.title}`}
                    onChange={(e) => e.target.value && (onSetDate(t.id, e.target.value), setDating(null))}
                    onBlur={() => setDating(null)}
                    onKeyDown={(e) => e.key === 'Escape' && setDating(null)}
                  />
                ) : (
                  <button type="button" className="button button-small nodate-add" onClick={() => setDating(t.id)} aria-label={`Add a date to ${t.title}`}>
                    + Date
                  </button>
                ))}
            </li>
          ))}
        </ul>
      )}
      <InProjects count={inProjects} onOpen={onOpenProjects} />
      {all && (
        <DateAll
          tasks={tasks}
          today={today}
          onClose={() => setAll(false)}
          onSave={(dates) => {
            for (const [id, d] of Object.entries(dates)) if (d) onSetDate(id, d)
            setAll(false)
          }}
        />
      )}
    </section>
  )
}
