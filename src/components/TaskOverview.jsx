// A task at a glance (Step 296): everything it has, its steps to tick, and ways on to Edit, Delete and Mark done.
// It opens from the Agenda. Only what the task has is shown.

import { useCategories } from '../hooks/useCategories'
import { getPriority, getStatus } from '../lib/constants'
import { daysBetween, fromDateKey } from '../lib/dates'
import { formatMoney } from '../lib/money'
import { describeRepeat } from '../lib/repeat'
import { subtaskProgress } from '../lib/tasks'
import { describeTime } from '../lib/time'
import { CheckIcon } from './Icons'
import { Modal } from './Modal'

function away(day, today) {
  const n = daysBetween(today, day)
  if (n === 0) return 'today'
  if (n === 1) return 'tomorrow'
  return n > 0 ? `in ${n} days` : `${-n} ${n === -1 ? 'day' : 'days'} overdue`
}
const fullDay = (day) => fromDateKey(day).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })

export function TaskOverview({ task, project, today, onToggleStep, onEdit, onDelete, onDone, onClose }) {
  const category = useCategories().get(task.category)
  const priority = getPriority(task.priority)
  const steps = subtaskProgress(task)
  const dot = (color) => <span className="dot" style={{ background: color }} aria-hidden="true" />
  const facts = [
    ['Due', task.dueDate ? `${fullDay(task.dueDate)} · ${away(task.dueDate, today)}` : 'No date'],
    ['Time', describeTime(task)],
    ['Repeats', describeRepeat(task.repeat)],
    ['Status', getStatus(task.status).label],
    ['Priority', <>{dot(priority.color)} {priority.label}</>],
    ['Category', <>{dot(category.color)} {category.label}</>],
    ['Project', project && <>{dot(project.color)} {project.name}</>],
    ['Amount', task.amount != null && `${formatMoney(task.amount)}${task.autopay ? ' · autopay' : ''}`],
  ].filter(([, value]) => value)
  return (
    <Modal title={task.title} onClose={onClose} labelledBy="overview-title" className="op-window">
      <div className="tov" data-testid="task-overview">
        <dl className="tov-facts">
          {facts.map(([name, value]) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        {task.notes && (
          <section>
            <h3 className="field-label">Notes</h3>
            <p className="op-about">{task.notes}</p>
          </section>
        )}
        {steps && (
          <section>
            <h3 className="field-label">
              Steps, {steps.done} of {steps.total}
            </h3>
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
          </section>
        )}
        <div className="modal-actions">
          <button type="button" className="button button-ghost push-left" onClick={onDelete}>
            Delete
          </button>
          <button type="button" className="button" onClick={onEdit}>
            Edit
          </button>
          <button type="button" className="button button-primary" onClick={onDone}>
            Mark done
          </button>
        </div>
      </div>
    </Modal>
  )
}
