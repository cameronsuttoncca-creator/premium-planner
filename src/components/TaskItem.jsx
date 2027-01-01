// One task row: checkbox, title, details, and edit/delete buttons.

import { useState } from 'react'
import { getPriority, getStatus } from '../lib/constants'
import { useCategories } from '../hooks/useCategories'
import { formatDueLabel } from '../lib/dates'
import { isOpen, subtaskProgress } from '../lib/tasks'
import { describeRepeat } from '../lib/repeat'
import { describeTime } from '../lib/time'
import { useSwipeDone } from '../hooks/useSwipeDone'
import { CheckIcon, ChecklistIcon, ClockIcon, CloseIcon, RepeatIcon, ChevronIcon, NoteIcon, PencilIcon, RestoreIcon, TrashIcon } from './Icons'
import { StatusMenu } from './StatusMenu'
import { SubtaskList } from './Subtasks'

export function TaskItem({
  task,
  today,
  showDate = true,
  projectsById,
  currentProjectId,
  onToggle,
  onToggleSubtask,
  onSetStatus,
  onEdit,
  onOpen = onEdit, // what tapping the task does, when that isn't the form (Step 296: the Agenda's overview)
  onDelete,
  group,
  aside,
}) {
  const category = useCategories().get(task.category)
  const priority = getPriority(task.priority)
  const status = getStatus(task.status)
  const cancelled = task.status === 'cancelled'
  const active = isOpen(task)
  const overdue = active && task.dueDate && task.dueDate < today
  const showStatusLabel = status.showLabel && (cancelled || !task.completed)
  const steps = subtaskProgress(task)
  const project = task.projectId && task.projectId !== currentProjectId ? projectsById?.[task.projectId] : null
  const [open, setOpen] = useState(false)
  const timeText = describeTime(task)
  const swipe = useSwipeDone(active ? () => onToggle(task.id) : null)

  return (
    <li
      className={`task ${task.completed ? 'is-done' : ''} ${cancelled ? 'is-cancelled' : ''} ${
        active && task.priority === 'critical' ? 'is-critical' : ''
      }`}
      data-testid="task"
      data-group={group}
      style={group ? { '--prio': priority.color } : undefined}
    >
      {swipe.dx > 0 && (
        <span className="task-swipe" style={{ width: swipe.dx }} aria-hidden="true">
          <CheckIcon size={15} /> Done
        </span>
      )}
      <div className="task-row" {...swipe.handlers} style={swipe.dx ? { transform: `translateX(${swipe.dx}px)` } : undefined}>
        {cancelled ? (
          <span className="check is-cancelled-mark" title="Cancelled" aria-hidden="true">
            <CloseIcon size={12} />
          </span>
        ) : (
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
        )}

        <button type="button" className="task-body" onClick={() => onOpen(task)}>
          <span className="task-title">{task.title}</span>
          <span className="task-meta">
            <span className="chip" style={{ '--chip': category.color }}>
              {category.label}
            </span>
            <span className={`meta-item meta-priority prio-${priority.id}`}>
              <span className="dot" style={{ background: priority.color }} />
              {priority.label}
            </span>
            {showStatusLabel && <span className="meta-item meta-status">{status.label}</span>}
            {showDate && task.dueDate && (
              <span className={`meta-item ${overdue ? 'is-overdue' : ''}`}>{formatDueLabel(task.dueDate, today, { finished: !active })}</span>
            )}
            {timeText && (
              <span className="meta-item" title="Time and duration">
                <ClockIcon size={14} />
                {timeText}
              </span>
            )}
            {project && (
              <span className="meta-item project-tag" style={{ '--project': project.color }}>
                <span className="diamond" />
                {project.name}
              </span>
            )}
            {task.repeat && (
              <span className="meta-item" title="Repeating task">
                <RepeatIcon size={14} />
                {describeRepeat(task.repeat)}
              </span>
            )}
            {steps && (
              <span className={`meta-item ${steps.done === steps.total ? 'is-complete' : ''}`}>
                <ChecklistIcon size={14} />
                {steps.done}/{steps.total}
              </span>
            )}
            {task.notes && (
              <span className="meta-item" title="Has notes">
                <NoteIcon size={14} />
              </span>
            )}
          </span>
        </button>

        {showStatusLabel && onSetStatus && <StatusMenu task={task} onSetStatus={onSetStatus} showLabel />}
        {steps && (
          <button
            type="button"
            className={`icon-button expand ${open ? 'is-open' : ''}`}
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            aria-label={open ? `Hide steps for "${task.title}"` : `Show steps for "${task.title}"`}
          >
            <ChevronIcon size={16} />
          </button>
        )}
        {aside}
        <div className="task-actions">
          {cancelled && onSetStatus && (
            <button
              type="button"
              className="icon-button"
              onClick={() => onSetStatus(task.id, 'not-started')}
              aria-label={`Restore "${task.title}"`}
              title="Restore (un-cancel)"
            >
              <RestoreIcon size={16} />
            </button>
          )}
          {active && !showStatusLabel && onSetStatus && <StatusMenu task={task} onSetStatus={onSetStatus} />}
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
      </div>
      {steps && open && <SubtaskList task={task} onToggleSubtask={onToggleSubtask} />}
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
