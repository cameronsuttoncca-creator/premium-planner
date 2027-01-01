// Batch 3 (UP1): tasks with no due date as two-line rows with a quick "+ Date", and
// "Give them dates" to date several at once. Opening a row still opens the full task.

import { useState } from 'react'
import { useCategories } from '../hooks/useCategories'
import { subtaskProgress } from '../lib/tasks'
import { CheckIcon } from './Icons'
import { leftFromProjects } from '../lib/trash'
import { Modal } from './Modal'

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

/** Pick which tasks to delete. The ones left from deleted projects are ticked already. */
function DeleteSeveral({ tasks, ticked, onDelete, onClose }) {
  const categories = useCategories()
  const [picked, setPicked] = useState(() => new Set(ticked))
  const ids = tasks.filter((t) => picked.has(t.id)).map((t) => t.id)
  const all = ids.length === tasks.length
  const toggle = (id) => setPicked((old) => new Set(old.has(id) ? [...old].filter((x) => x !== id) : [...old, id]))
  return (
    <Modal title="Delete several" onClose={onClose} width={480}>
      <div className="nodate-all" data-testid="nodate-several">
        <p className="field-hint">
          {ticked.length > 0 && 'The ones that look left from deleted projects are ticked. '}Ticked tasks are deleted. You can get them back from Settings → Trash for 30 days.
        </p>
        <button type="button" className="text-button" onClick={() => setPicked(new Set(all ? [] : tasks.map((t) => t.id)))}>
          {all ? 'Tick none' : 'Tick all'}
        </button>
        <ul className="nodate-all-list">
          {tasks.map((t) => (
            <li key={t.id}>
              <label className="nodate-several-row">
                <input type="checkbox" checked={picked.has(t.id)} onChange={() => toggle(t.id)} />
                <span>
                  <span className="nodate-all-title">{t.title}</span>
                  <span className="nodate-sub">{extras(t, categories.get(t.category).label)}</span>
                </span>
              </label>
            </li>
          ))}
        </ul>
        <div className="modal-actions">
          <button type="button" className="button button-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="button button-danger" disabled={!ids.length} onClick={() => onDelete(ids)}>
            {ids.length ? `Delete ${ids.length} ${ids.length === 1 ? 'task' : 'tasks'}` : 'Delete tasks'}
          </button>
        </div>
      </div>
    </Modal>
  )
}

/** Deleting several tasks at once, and how many stayed behind when their projects were deleted (Steps 294, 295). */
export function LeftOver({ tasks, trash, onDelete }) {
  const [open, setOpen] = useState(false)
  const { ids, names } = leftFromProjects(tasks, trash)
  if (!onDelete || (!ids.length && tasks.length < 2)) return null
  const from = names.length > 3 ? `${names.slice(0, 2).join(', ')} and ${names.length - 2} more` : names.join(', ')
  return (
    <div className="nodate-projects" data-testid="nodate-leftover">
      {ids.length > 0 && `${ids.length} ${ids.length === 1 ? 'looks' : 'look'} left from deleted projects (${from}). `}
      <button type="button" className="text-button" onClick={() => setOpen(true)}>
        Delete several
      </button>
      {open && (
        <DeleteSeveral
          tasks={tasks}
          ticked={ids}
          onClose={() => setOpen(false)}
          onDelete={(chosen) => {
            setOpen(false)
            onDelete(chosen)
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
