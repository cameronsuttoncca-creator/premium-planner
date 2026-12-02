// One task row: checkbox, title, details, and edit/delete buttons.

import { getCategory, getPriority } from '../lib/constants'
import { formatDueLabel } from '../lib/dates'
import { CheckIcon, NoteIcon, PencilIcon, TrashIcon } from './Icons'

export function TaskItem({ task, today, showDate = true, onToggle, onEdit, onDelete }) {
  const category = getCategory(task.category)
  const priority = getPriority(task.priority)
  const overdue = !task.completed && task.dueDate && task.dueDate < today

  return (
    <li className={`task ${task.completed ? 'is-done' : ''}`} data-testid="task">
      <button
        type="button"
        className="check"
        style={{ '--ring': priority.color }}
        onClick={() => onToggle(task.id)}
        aria-label={task.completed ? `Mark "${task.title}" as not done` : `Mark "${task.title}" as done`}
        aria-pressed={task.completed}
      >
        <CheckIcon size={14} />
      </button>

      <button type="button" className="task-body" onClick={() => onEdit(task)}>
        <span className="task-title">{task.title}</span>
        <span className="task-meta">
          <span className="chip" style={{ '--chip': category.color }}>
            {category.label}
          </span>
          <span className="meta-item">
            <span className="dot" style={{ background: priority.color }} />
            {priority.label}
          </span>
          {showDate && task.dueDate && (
            <span className={`meta-item ${overdue ? 'is-overdue' : ''}`}>{formatDueLabel(task.dueDate, today)}</span>
          )}
          {task.notes && (
            <span className="meta-item" title="Has notes">
              <NoteIcon size={14} />
            </span>
          )}
        </span>
      </button>

      <div className="task-actions">
        <button type="button" className="icon-button" onClick={() => onEdit(task)} aria-label={`Edit "${task.title}"`}>
          <PencilIcon size={16} />
        </button>
        <button
          type="button"
          className="icon-button danger"
          onClick={() => onDelete(task)}
          aria-label={`Delete "${task.title}"`}
        >
          <TrashIcon size={16} />
        </button>
      </div>
    </li>
  )
}

export function TaskSection({ title, tone, tasks, emptyText, ...itemProps }) {
  if (tasks.length === 0 && !emptyText) return null
  return (
    <section className="task-section">
      <h3 className={`section-title ${tone ? `tone-${tone}` : ''}`}>
        {title}
        <span className="section-count">{tasks.length}</span>
      </h3>
      {tasks.length === 0 ? (
        <p className="section-empty">{emptyText}</p>
      ) : (
        <ul className="task-list">
          {tasks.map((t) => (
            <TaskItem key={t.id} task={t} {...itemProps} />
          ))}
        </ul>
      )}
    </section>
  )
}
