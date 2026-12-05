// Projects: the project page, and the pop-up form to create or edit a project.

import { useState } from 'react'
import { daysBetween, formatDueLabel, fromDateKey, todayKey } from '../lib/dates'
import { PROJECT_COLORS, getProjectGroups, projectProgress } from '../lib/projects'
import { TaskSection } from './TaskItem'
import { CheckIcon, PencilIcon, PlusIcon, RestoreIcon, TrashIcon } from './Icons'
import { Modal } from './Modal'
import { useNarrowScreen, wideScreen } from '../hooks/useNarrowScreen'

export function ProjectForm({ project, existingNames, onSave, onDelete, onClose }) {
  const editing = Boolean(project)
  const [name, setName] = useState(project?.name ?? '')
  const [color, setColor] = useState(project?.color ?? PROJECT_COLORS[2])
  const [description, setDescription] = useState(project?.description ?? '')
  const [targetDate, setTargetDate] = useState(project?.targetDate ?? '')
  const [error, setError] = useState('')

  const submit = (e) => {
    e.preventDefault()
    const clean = name.trim()
    if (!clean) return setError('Please give the project a name.')
    const taken = existingNames.some((n) => n.toLowerCase() === clean.toLowerCase() && n !== project?.name)
    if (taken) return setError('You already have a project with this name.')
    onSave({ name: clean, color, description, targetDate })
  }

  return (
    <Modal title={editing ? 'Edit project' : 'New project'} onClose={onClose} labelledBy="project-form-title">
      <form onSubmit={submit} className="task-form" noValidate>
        <label className="field">
          <span className="field-label">Name</span>
          <input
            type="text"
            value={name}
            onChange={(e) => {
              setName(e.target.value)
              if (error) setError('')
            }}
            placeholder="e.g. Air Force Enlistment"
            maxLength={80}
            autoFocus={wideScreen()}
            aria-invalid={Boolean(error)}
          />
          {error && <span className="field-error">{error}</span>}
        </label>

        <fieldset className="field">
          <legend className="field-label">Color</legend>
          <div className="swatches">
            {PROJECT_COLORS.map((c, i) => (
              <button
                key={c}
                type="button"
                className={`swatch ${color === c ? 'is-selected' : ''}`}
                style={{ background: c }}
                onClick={() => setColor(c)}
                aria-label={`Color ${i + 1}`}
                aria-pressed={color === c}
              />
            ))}
          </div>
        </fieldset>

        <label className="field">
          <span className="field-label">Target date (optional)</span>
          <div className="date-input">
            <input type="date" value={targetDate} onChange={(e) => setTargetDate(e.target.value)} aria-label="Target date" />
            {targetDate && (
              <button type="button" className="text-button" onClick={() => setTargetDate('')}>
                Clear
              </button>
            )}
          </div>
        </label>

        <label className="field">
          <span className="field-label">Description (optional)</span>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="What is this project about?"
            rows={3}
            maxLength={1000}
          />
        </label>

        <div className="modal-actions">
          {editing && (
            <button type="button" className="button button-danger-ghost push-left" onClick={onDelete}>
              Delete project
            </button>
          )}
          <button type="button" className="button button-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="button button-primary">
            {editing ? 'Save changes' : 'Create project'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

function targetText(targetDate, today) {
  const left = daysBetween(today, targetDate)
  const date = fromDateKey(targetDate).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
  if (left > 1) return `Target: ${date} · ${left} days left`
  if (left === 1) return `Target: ${date} · tomorrow`
  if (left === 0) return `Target: ${date} · today`
  return `Target: ${date} · ${formatDueLabel(targetDate, today).replace('days overdue', 'days past target')}`
}

export function ProjectView({ project, tasks, now, onAdd, onEditProject, onToggleProjectComplete, onDeleteProject, toolbar, ...itemProps }) {
  const today = todayKey(now)
  const groups = getProjectGroups(tasks, project.id, today)
  const { done, total, open } = projectProgress(tasks, project.id)
  const pct = total === 0 ? 0 : Math.round((done / total) * 100)
  const pastTarget = project.targetDate && !project.completed && project.targetDate < today
  const narrow = useNarrowScreen()

  return (
    <div className={`view project-view ${narrow ? '' : 'is-wide compact-tasks'}`}>
      <header className="view-header">
        <div>
          <p className="eyebrow" style={{ color: project.color }}>
            {project.completed ? 'Completed project' : 'Project'}
          </p>
          <h1>{project.name}</h1>
          {project.description && <p className="subtitle">{project.description}</p>}
          {project.targetDate && (
            <p className={`subtitle small ${pastTarget ? 'is-overdue' : ''}`}>{targetText(project.targetDate, today)}</p>
          )}
        </div>
        <div className="header-actions">
          <button type="button" className="icon-button" onClick={onEditProject} aria-label="Edit project" title="Edit project">
            <PencilIcon />
          </button>
          <button
            type="button"
            className="icon-button"
            onClick={onToggleProjectComplete}
            aria-label={project.completed ? 'Reopen project' : 'Mark project complete'}
            title={project.completed ? 'Reopen project' : 'Mark project complete'}
          >
            {project.completed ? <RestoreIcon /> : <CheckIcon />}
          </button>
          <button
            type="button"
            className="icon-button danger"
            onClick={onDeleteProject}
            aria-label="Delete project"
            title="Delete project"
          >
            <TrashIcon />
          </button>
          {!project.completed && (
            <button type="button" className="button button-primary fab" onClick={onAdd}>
              <PlusIcon size={16} /> <span className="fab-label">Add task</span>
            </button>
          )}
        </div>
      </header>
      {toolbar}

      {narrow && (
        <div className="progress-card" aria-label={`${pct}% of project tasks done`}>
          <div className="progress-text">
            <span>Project progress</span>
            <strong>
              {done} of {total} {total === 1 ? 'task' : 'tasks'} done
              {open > 0 ? ` · ${open} open` : ''}
            </strong>
          </div>
          <div className="progress-track">
            <div className="progress-fill" style={{ width: `${pct}%`, background: project.color }} />
          </div>
        </div>
      )}

      <div className={narrow ? undefined : 'budget-layout'}>
        <div className="budget-main">
          {total === 0 && groups[4].tasks.length === 0 && (
            <p className="empty-state">No tasks in this project yet. Add one, or choose this project in any task&apos;s form.</p>
          )}
          {groups.map((g) => (
            <TaskSection key={g.id} title={g.label} tone={g.tone} tasks={g.tasks} today={today} {...itemProps} />
          ))}
        </div>
        {!narrow && (
          <ProjectSide
            project={project}
            today={today}
            progress={{ done, total, open, pct }}
            overdue={groups[0].tasks.length}
            onEditProject={onEditProject}
          />
        )}
      </div>
    </div>
  )
}

/** Computer only: the project's Progress and Target date cards. */
function ProjectSide({ project, today, progress, overdue, onEditProject }) {
  const { done, total, open, pct } = progress
  const left = project.targetDate ? daysBetween(today, project.targetDate) : null
  const date = project.targetDate
    ? fromDateKey(project.targetDate).toLocaleDateString(undefined, { weekday: 'short', month: 'long', day: 'numeric', year: 'numeric' })
    : null
  const countdown =
    left == null ? null : project.completed ? 'Project completed' : left > 1 ? `${left} days left` : left === 1 ? 'Tomorrow' : left === 0 ? 'Today' : `${-left} ${left === -1 ? 'day' : 'days'} past`
  return (
    <aside className="budget-side" aria-label={`${project.name} at a glance`}>
      <section className="dash-card budget-side-card" aria-label="Progress" data-testid="project-progress-card">
        <header className="dash-card-head">
          <h2>Progress</h2>
        </header>
        <div className="dash-hero" data-testid="stat-project-done">
          <span className="dash-hero-label">Tasks done</span>
          <span className="dash-hero-value">
            {done} of {total}
          </span>
        </div>
        <div className="progress-track today-side-track" aria-label={`${pct}% of project tasks done`}>
          <div className="progress-fill" style={{ width: `${pct}%`, background: project.color }} />
        </div>
        <dl className="finance-facts">
          <div className="finance-fact" data-testid="stat-project-open">
            <dt>Open</dt>
            <dd>{open}</dd>
          </div>
          <div className="finance-fact" data-testid="stat-project-overdue">
            <dt>Overdue</dt>
            <dd className={overdue ? 'tone-danger' : undefined}>{overdue}</dd>
          </div>
        </dl>
      </section>
      <section className="dash-card budget-side-card" aria-label="Target date" data-testid="project-target-card">
        <header className="dash-card-head">
          <h2>Target date</h2>
        </header>
        {project.targetDate ? (
          <div className="dash-hero" data-testid="stat-project-target">
            <span className={`dash-hero-value ${!project.completed && left < 0 ? 'tone-danger' : ''}`}>{countdown}</span>
            <span className="dash-hero-caption">{date}</span>
          </div>
        ) : (
          <p className="dash-empty">
            No target date.{' '}
            <button type="button" className="text-button" onClick={onEditProject}>
              Set one
            </button>
          </p>
        )}
      </section>
    </aside>
  )
}
