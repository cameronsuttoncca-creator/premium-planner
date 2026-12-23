// Projects: the page with every project, a project's own page, and the pop-up form to create or edit one.
// On a computer (Meridian): a card per active project with its next step, and a project's page with its
// tasks in the order you would do them beside "Will it be done in time?". Phones keep their own lists.

import { useState } from 'react'
import { formatDueLabel, fromDateKey, todayKey } from '../lib/dates'
import { PROJECT_COLORS, getProjectGroups, projectOpenGroups, projectPace, projectRow, projectsOverview } from '../lib/projects'
import { projectBoard } from '../lib/projectBoard'
import { TaskItem } from './TaskItem'
import { CheckIcon, PencilIcon, PlusIcon, RestoreIcon } from './Icons'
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

const plural = (n, word) => `${n} ${n === 1 ? word : `${word}s`}`
const percent = (done, total) => (total === 0 ? 0 : Math.round((done / total) * 100))

/** "Jan 21", with the year when it isn't this one. */
function shortDate(key, today, weekday = false) {
  return fromDateKey(key).toLocaleDateString(undefined, {
    ...(weekday ? { weekday: 'short' } : {}),
    month: 'short',
    day: 'numeric',
    ...(key.slice(0, 4) === today.slice(0, 4) ? {} : { year: 'numeric' }),
  })
}

/** "30 days left", "Tomorrow", "Today" or "3 days past". */
function countdown(left) {
  if (left > 1) return `${left} days left`
  if (left === 1) return 'Tomorrow'
  if (left === 0) return 'Today'
  return `${plural(-left, 'day')} past`
}

function Bar({ done, total }) {
  const pct = percent(done, total)
  return (
    <span className="pj-bar" role="img" aria-label={`${pct}% of project tasks done`}>
      <i style={{ width: `${pct}%` }} />
    </span>
  )
}

/** The small coloured label on a project's card: late tasks first, else how its pace looks. */
function paceChip(row, pace) {
  if (row.late > 0) return { tone: 'neg', text: `${row.late} late` }
  if (pace.state === 'ontrack') return { tone: 'pos', text: 'On pace' }
  if (pace.state === 'behind') return { tone: 'warn', text: 'Behind pace' }
  if (pace.state === 'past') return { tone: 'neg', text: 'Past target' }
  if (pace.state === 'ready') return { tone: 'pos', text: 'All done' }
  return null
}

/** The few words that answer "Will it be done in time?", above the sentence that explains them. */
function paceVerdict(pace) {
  switch (pace.state) {
    case 'ontrack':
      return { tone: 'pos', text: 'Yes, at this pace' }
    case 'behind':
      return { tone: 'warn', text: 'Not at this pace' }
    case 'past':
      return { tone: 'neg', text: 'The target date has passed' }
    case 'ready':
      return { tone: 'pos', text: 'Everything is done' }
    case 'done':
      return { tone: 'pos', text: 'Finished' }
    case 'nodate':
      return { tone: '', text: 'No target date yet' }
    default:
      return { tone: '', text: 'Nothing to measure yet' }
  }
}

/** "1.5", "2", "0.3": tasks a week, never long decimals. */
const perWeekText = (n) => String(Math.round(n * 10) / 10)

function Swatch({ color }) {
  return <span className="pb-swatch" style={{ '--project': color }} aria-hidden="true" />
}

function Meter({ done, total, color }) {
  const pct = percent(done, total)
  return (
    <span className="pb-meter" role="img" aria-label={`${pct}% of project tasks done`} style={color ? { '--project': color } : undefined}>
      <i style={{ width: `${pct}%` }} />
    </span>
  )
}

/** Step 177 (PJ1): every project on one page: progress, the next step and the target date. */
export function ProjectsView({ projects, tasks, now, onOpen, onNew, onEditTask, onToggleTask, onReopen }) {
  const today = todayKey(now)
  const narrow = useNarrowScreen()
  const [showDone, setShowDone] = useState(false)
  const [tab, setTab] = useState('active') // the computer's switch: 'active' | 'done'
  const o = projectsOverview(projects, tasks, today)
  const n = o.rows.length
  const next = o.nextFinish

  const finished = o.finished.length > 0 && (
    <section className="pj-finished" aria-label="Finished projects">
      <button type="button" className="text-button" onClick={() => setShowDone((v) => !v)} aria-expanded={showDone}>
        {showDone ? '▾' : '▸'} Finished projects ({o.finished.length})
      </button>
      {showDone && (
        <ul className="bl-card pj-finished-list">
          {o.finished.map((r) => (
            <li key={r.project.id}>
              <button type="button" onClick={() => onOpen(r.project.id)} data-testid="project-finished">
                <span className="diamond" style={{ '--project': r.project.color }} aria-hidden="true" />
                <b>{r.project.name}</b>
                <span>{[r.on && `Finished ${shortDate(r.on, today)}`, r.total > 0 && plural(r.total, 'task')].filter(Boolean).join(' · ')}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )

  if (narrow)
    return (
      <div className="view projects-view">
        <header className="view-header">
          <div>
            <h1>Projects</h1>
            <p className="subtitle">
              {n === 0 ? 'No active projects.' : `${n} on the go`}
              {o.late > 0 && ` · ${plural(o.late, 'task')} late`}
            </p>
          </div>
        </header>
        <ul className="pj-phone">
          {o.rows.map((r) => (
            <li key={r.project.id} data-testid="project-row">
              <button type="button" onClick={() => onOpen(r.project.id)}>
                <span className="pj-phone-top">
                  <span className="diamond" style={{ '--project': r.project.color }} aria-hidden="true" />
                  <b>{r.project.name}</b>
                  <small className={r.daysLeft < 0 && r.daysLeft != null ? 'tone-danger' : ''}>{r.daysLeft == null ? 'no target' : countdown(r.daysLeft)} ›</small>
                </span>
                <Bar done={r.done} total={r.total} />
                <span className="pj-phone-sub">
                  <span>
                    {r.total === 0 ? 'No tasks yet' : `${r.done} of ${r.total} done`} {r.late > 0 && <em className="pj-late">{r.late} late</em>}
                  </span>
                  <span className="pj-phone-next">{r.next?.title}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
        <button type="button" className="button button-ghost pj-phone-new" onClick={onNew}>
          <PlusIcon size={16} /> New project
        </button>
        {finished}
      </div>
    )


  const year = today.slice(0, 4)
  const nextPace = next && projectPace(next.project, tasks, today)
  const doneList = (rows) => (
    <ul className="pb-done-list">
      {rows.map((r) => (
        <li key={r.project.id}>
          <span className="pb-done-mark" aria-hidden="true">
            <CheckIcon size={11} />
          </span>
          <button type="button" className="pb-done-name" onClick={() => onOpen(r.project.id)} data-testid="project-finished">
            {r.project.name}
          </button>
          <span className="pb-done-meta">{[r.total > 0 && plural(r.total, 'task'), r.on && `finished ${shortDate(r.on, today)}`].filter(Boolean).join(' · ')}</span>
          <button type="button" className="pb-link" onClick={() => onReopen(r.project.id)} aria-label={`Reopen ${r.project.name}`}>
            Reopen
          </button>
        </li>
      ))}
    </ul>
  )

  return (
    <div className="view projects-view is-wide pb-page">
      <header className="pb-head">
        <div className="pb-head-title">
          <p className="pb-crumb">Plan</p>
          <h1>Projects</h1>
        </div>
        <div className="pb-head-actions">
          <div className="pb-seg" role="group" aria-label="Show">
            <button type="button" aria-pressed={tab === 'active'} onClick={() => setTab('active')}>
              Active
            </button>
            <button type="button" aria-pressed={tab === 'done'} onClick={() => setTab('done')}>
              Done{o.finished.length > 0 && <span className="pb-seg-n">{o.finished.length}</span>}
            </button>
          </div>
          <button type="button" className="pb-btn is-primary" onClick={onNew}>
            New project
          </button>
        </div>
      </header>

      {tab === 'done' ? (
        o.finished.length === 0 ? (
          <p className="pb-empty">No finished projects yet. Mark a project finished on its own page and it moves here.</p>
        ) : (
          <section className="pb-card is-flush" aria-label="Finished projects">
            <div className="pb-card-head">
              <h2>Finished</h2>
              <span className="pb-sub">{plural(o.finished.length, 'project')}</span>
            </div>
            {doneList(o.finished)}
          </section>
        )
      ) : (
        <>
          <p className="pb-lede" data-testid="projects-headline">
            {n === 0 ? (
              'No projects on the go.'
            ) : (
              <>
                {o.total === 0 ? `${plural(n, 'project')} on the go, no tasks yet.` : `${o.done} of ${o.total} tasks done across ${plural(n, 'project')}.`}
                {o.late > 0 && ` ${o.late === 1 ? 'One task is' : `${o.late} tasks are`} late.`}
                {next && (
                  <>
                    {' '}
                    <b>{next.project.name}</b> finishes next, {next.daysLeft === 0 ? 'today' : next.daysLeft === 1 ? 'tomorrow' : `on ${shortDate(next.project.targetDate, today)}`}
                    {nextPace.state === 'behind' ? ', and is running behind' : nextPace.state === 'ontrack' ? ', and is on pace' : ''}.
                  </>
                )}
              </>
            )}
          </p>

          {n === 0 ? (
            <p className="pb-empty">No active projects. Press New project to start one, then choose it in any task&apos;s form.</p>
          ) : (
            <section className="pb-pcards" aria-label="Active projects">
              {o.rows.map((r) => {
                const chip = paceChip(r, projectPace(r.project, tasks, today))
                return (
                  <article key={r.project.id} className="pb-card pb-pcard" data-testid="project-row">
                    <div className="pb-pcard-top">
                      <Swatch color={r.project.color} />
                      <h2>
                        <button type="button" className="pb-pcard-name" onClick={() => onOpen(r.project.id)}>
                          {r.project.name}
                        </button>
                      </h2>
                      {chip && <span className={`pb-chip is-${chip.tone}`}>{chip.text}</span>}
                    </div>
                    {r.project.description && <p className="pb-pcard-desc">{r.project.description}</p>}
                    <p className="pb-pcard-count">
                      {r.total === 0 ? (
                        <span>No tasks yet</span>
                      ) : (
                        <>
                          <b>{r.done}</b>
                          <span>
                            of {r.total} {r.total === 1 ? 'task' : 'tasks'} done
                          </span>
                        </>
                      )}
                    </p>
                    <Meter done={r.done} total={r.total} color={r.project.color} />
                    <div className="pb-pcard-next">
                      <span className="pb-label">Next step</span>
                      {r.next ? (
                        <div className="pb-step">
                          <button type="button" className="pb-check" onClick={() => onToggleTask(r.next.id)} aria-label={`Mark "${r.next.title}" as done`} />
                          <button type="button" className="pb-step-body" onClick={() => onEditTask(r.next)} data-testid="project-next">
                            <b>{r.next.title}</b>
                            <small className={r.next.dueDate && r.next.dueDate < today ? 'is-late' : ''}>
                              {r.next.dueDate ? formatDueLabel(r.next.dueDate, today) : 'No date'}
                              {r.next.status === 'waiting' && ' · waiting on someone'}
                            </small>
                          </button>
                        </div>
                      ) : (
                        <p className="pb-step-none">{r.total > 0 ? 'All done. Mark it finished when you’re ready.' : 'Add its first task.'}</p>
                      )}
                    </div>
                    <div className="pb-pcard-foot">
                      <span className={r.daysLeft != null && r.daysLeft < 0 ? 'is-late' : ''}>
                        {r.daysLeft == null ? 'No target date' : `Target ${shortDate(r.project.targetDate, today)} · ${countdown(r.daysLeft).toLowerCase()}`}
                      </span>
                      <button type="button" className="pb-link" onClick={() => onOpen(r.project.id)} aria-label={`Open ${r.project.name}`}>
                        Open
                      </button>
                    </div>
                  </article>
                )
              })}
            </section>
          )}

          {o.finishedThisYear.length > 0 && (
            <section className="pb-card is-flush" aria-label="Finished this year">
              <div className="pb-card-head">
                <h2>Finished this year</h2>
                <span className="pb-sub">{plural(o.finishedThisYear.length, 'project')}</span>
                {o.finished.length > o.finishedThisYear.length && (
                  <button type="button" className="pb-link pb-push" onClick={() => setTab('done')}>
                    Show all done
                  </button>
                )}
              </div>
              {doneList(o.finishedThisYear)}
            </section>
          )}
          {o.finishedThisYear.length === 0 && o.finished.length > 0 && (
            <p className="pb-foot-note">
              Nothing finished in {year} yet.{' '}
              <button type="button" className="pb-link" onClick={() => setTab('done')}>
                Show {plural(o.finished.length, 'finished project')}
              </button>
            </p>
          )}
        </>
      )}
    </div>
  )
}

/** The plain sentence that says whether the project's pace reaches its target date. */
function PaceText({ pace, onEditProject }) {
  const { state, open, daysLeft, recent, perWeek } = pace
  const left = plural(open, 'task')
  const rate = daysLeft <= 7 ? 'all of them this week' : perWeek < 1 ? `about 1 every ${Math.round(1 / perWeek) <= 1 ? 'week' : `${Math.round(1 / perWeek)} weeks`}` : `about ${Math.round(perWeek)} a week`
  const lately = recent === 0 ? "You haven't finished any in the last 14 days" : `You've finished ${recent} in the last 14 days`
  if (state === 'done') return <>This project is finished.</>
  if (state === 'empty') return <>Add its first task to see how it is going.</>
  if (state === 'ready') return <>Every task is done. Mark it finished when you&apos;re ready.</>
  if (state === 'nodate')
    return (
      <>
        {left} left and no target date.{' '}
        <button type="button" className="text-button" onClick={onEditProject}>
          Set one
        </button>
      </>
    )
  if (state === 'past')
    return (
      <>
        The target date was {plural(-daysLeft, 'day')} ago, with {left} left.{' '}
        <button type="button" className="text-button" onClick={onEditProject}>
          Move the date
        </button>
      </>
    )
  return (
    <>
      {left} left and {daysLeft === 0 ? 'the target is today' : `${plural(daysLeft, 'day')} to go`}
      {daysLeft > 0 && (
        <>
          : <b>{rate}</b>
        </>
      )}
      . {lately}, so {state === 'ontrack' ? <b className="pj-good">you&apos;re on pace</b> : <b className="pj-behind">you&apos;re behind pace</b>}.
    </>
  )
}

const LATER_SHOWN = 3 // "Later" shows this many tasks until you ask for the rest

export function ProjectView({ project, tasks, allTasks = tasks, projects = [], now, onAdd, onAll, onOpenProject, onSetDate, onEditProject, onToggleProjectComplete, toolbar, ...itemProps }) {
  const today = todayKey(now)
  const narrow = useNarrowScreen()
  const [showDone, setShowDone] = useState(false)
  const [tabPick, setTab] = useState('todo') // the computer's switch: 'todo' | 'done'
  const [allLater, setAllLater] = useState(false)
  const [dating, setDating] = useState(null) // the undated task whose quick date box is open
  const groups = projectOpenGroups(tasks, project.id, today)
  const board = projectBoard(tasks, project.id, today)
  const closed = getProjectGroups(tasks, project.id, today)[4].tasks
  const tab = closed.length === 0 ? 'todo' : tabPick
  // The figures count every task, even while the list shows one category.
  const row = projectRow(project, allTasks, today)
  const { done, total, open, daysLeft } = row
  const others = projectsOverview(projects, allTasks, today).rows.filter((r) => r.project.id !== project.id)
  const pace = projectPace(project, allTasks, today)
  const verdict = paceVerdict(pace)

  const due = (t) =>
    t.dueDate ? (
      <span className={`pj-due ${t.dueDate < today ? 'is-overdue' : ''}`}>{formatDueLabel(t.dueDate, today)}</span>
    ) : dating === t.id ? (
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
      <button type="button" className="text-button pj-due" onClick={() => setDating(t.id)} aria-label={`Add a date to ${t.title}`}>
        + Date
      </button>
    )

  const phoneList = (
    <>
      {groups.length === 0 && closed.length === 0 && (
        <p className="empty-state">
          {total > 0 ? 'No tasks in this category.' : "No tasks in this project yet. Add one, or choose this project in any task's form."}
        </p>
      )}
      {groups.length === 0 && closed.length > 0 && <p className="section-empty pj-alldone">Nothing left to do here.</p>}
      {groups.map((g) => (
        <section key={g.id} className="task-section countdown-group" data-testid={`project-group-${g.id}`}>
          <h3 className={`section-title ${g.tone ? `tone-${g.tone}` : ''}`}>
            {g.label}
            <span className="section-count">{g.tasks.length}</span>
          </h3>
          <ul className="task-list">
            {g.tasks.map((t) => (
              <TaskItem key={t.id} task={t} today={today} showDate={false} aside={due(t)} {...itemProps} />
            ))}
          </ul>
        </section>
      ))}
      {closed.length > 0 && (
        <section className="task-section countdown-group pj-closed" aria-label="Finished tasks">
          <button type="button" className="text-button" onClick={() => setShowDone((v) => !v)} aria-expanded={showDone}>
            {showDone ? '▾ Hide' : '▸ Show'} {plural(closed.length, 'finished task')}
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

  if (narrow)
    return (
      <div className="view project-view">
        <button type="button" className="text-button pj-back" onClick={onAll}>
          ‹ All projects
        </button>
        <header className="view-header">
          <div>
            <h1>
              <span className="diamond" style={{ '--project': project.color }} aria-hidden="true" />
              {project.name}
            </h1>
            {project.description && <p className="subtitle">{project.description}</p>}
          </div>
          <div className="header-actions">
            <button type="button" className="icon-button" onClick={onEditProject} aria-label="Edit project" title="Edit project">
              <PencilIcon />
            </button>
            <button
              type="button"
              className="icon-button"
              onClick={onToggleProjectComplete}
              aria-label={project.completed ? 'Reopen project' : 'Mark project finished'}
              title={project.completed ? 'Reopen project' : 'Mark project finished'}
            >
              {project.completed ? <RestoreIcon /> : <CheckIcon />}
            </button>
            {!project.completed && (
              <button type="button" className="button button-primary fab" onClick={onAdd}>
                <PlusIcon size={16} /> <span className="fab-label">Add task</span>
              </button>
            )}
          </div>
        </header>
        {toolbar}
        <div className="pj-phone-progress">
          <p>
            <b>
              {done} of {total} done
            </b>
            <span className={daysLeft != null && daysLeft < 0 && !project.completed ? 'tone-danger' : ''}>
              {project.completed ? 'Finished' : daysLeft == null ? 'No target date' : `${shortDate(project.targetDate, today)} · ${countdown(daysLeft)}`}
            </span>
          </p>
          <Bar done={done} total={total} />
        </div>
        {phoneList}
      </div>
    )


  return (
    <div className="view project-view is-wide pb-page">
      <header className="pb-head">
        <div className="pb-head-title">
          <p className="pb-crumb">
            <button type="button" className="pb-link" onClick={onAll}>
              Projects
            </button>
            <span aria-hidden="true">/</span>
            <span>{project.completed ? 'Finished project' : project.name}</span>
          </p>
          <h1>
            <Swatch color={project.color} />
            {project.name}
          </h1>
          {project.description && <p className="pb-head-sub">{project.description}</p>}
        </div>
        <div className="pb-head-actions">
          {toolbar}
          <button type="button" className="pb-btn" onClick={onEditProject} aria-label="Edit project">
            Edit
          </button>
          <button type="button" className="pb-btn" onClick={onToggleProjectComplete}>
            {project.completed ? 'Reopen project' : 'Mark finished'}
          </button>
          {!project.completed && (
            <button type="button" className="pb-btn is-primary" onClick={onAdd}>
              Add task
            </button>
          )}
        </div>
      </header>

      <div className="pb-split">
        <section className="pb-card is-flush pb-tasks" aria-label="Tasks" data-testid="project-tasks">
          <div className="pb-tasks-head">
            <p className="pb-tasks-count" data-testid="stat-project-done">
              {total === 0 ? (
                <span>No tasks yet</span>
              ) : (
                <>
                  <b>
                    {done} of {total}
                  </b>
                  <span>
                    {total === 1 ? 'task' : 'tasks'} done{open > 0 && ` · ${open} to go`}
                  </span>
                </>
              )}
            </p>
            {closed.length > 0 && (
              <div className="pb-seg" role="group" aria-label="Show tasks">
                <button type="button" aria-pressed={tab === 'todo'} onClick={() => setTab('todo')}>
                  To do
                </button>
                <button type="button" aria-pressed={tab === 'done'} onClick={() => setTab('done')}>
                  Done<span className="pb-seg-n">{closed.length}</span>
                </button>
              </div>
            )}
            <Meter done={done} total={total} color={project.color} />
          </div>

          {tab === 'done' ? (
            <section className="pb-group" aria-label="Finished tasks">
              <h3 className="pb-group-title">
                Finished <span>{plural(closed.length, 'task')}</span>
              </h3>
              <ul className="task-list">
                {closed.map((t) => (
                  <TaskItem key={t.id} task={t} today={today} {...itemProps} />
                ))}
              </ul>
            </section>
          ) : (
            <>
              {board.length === 0 && (
                <p className="pb-tasks-empty">
                  {closed.length > 0
                    ? 'Nothing left to do here.'
                    : total > 0
                      ? 'No tasks in this category.'
                      : "No tasks in this project yet. Add one, or choose this project in any task's form."}
                </p>
              )}
              {board.map((g) => {
                const fold = g.id === 'later' && !allLater && g.tasks.length > LATER_SHOWN + 1
                const shown = fold ? g.tasks.slice(0, LATER_SHOWN) : g.tasks
                return (
                  <section key={g.id} className="pb-group" data-testid={`project-group-${g.id}`}>
                    <h3 className={`pb-group-title ${g.tone ? `is-${g.tone}` : ''}`}>
                      {g.label} <span>{plural(g.tasks.length, 'task')}</span>
                    </h3>
                    <ul className="task-list">
                      {shown.map((t) => (
                        <TaskItem key={t.id} task={t} today={today} showDate={false} aside={due(t)} {...itemProps} />
                      ))}
                    </ul>
                    {fold && (
                      <button type="button" className="pb-link pb-group-more" onClick={() => setAllLater(true)}>
                        Show {g.tasks.length - LATER_SHOWN} more
                      </button>
                    )}
                  </section>
                )
              })}
            </>
          )}
          {!project.completed && (
            <div className="pb-tasks-foot">
              <button type="button" className="pb-link" onClick={onAdd} aria-label="Add a task to this project">
                + Add a task
              </button>
            </div>
          )}
        </section>

        <aside className="pb-side" aria-label={`${project.name} at a glance`}>
          <section className="pb-card" data-testid="project-pace">
            <h2 className="pb-label">Will it be done in time?</h2>
            <p className={`pb-verdict ${verdict.tone ? `is-${verdict.tone}` : ''}`}>{verdict.text}</p>
            <p className="pb-pace-text">
              <PaceText pace={pace} onEditProject={onEditProject} />
            </p>
            {(pace.state === 'ontrack' || pace.state === 'behind') && pace.daysLeft > 0 && (
              <dl className="pb-pair">
                <div>
                  <dt className="pb-label">Your pace</dt>
                  <dd>
                    <b>{perWeekText(pace.recent / 2)}</b> a week
                  </dd>
                </div>
                <div>
                  <dt className="pb-label">Pace needed</dt>
                  <dd>
                    <b>{perWeekText(pace.perWeek)}</b> a week
                  </dd>
                </div>
              </dl>
            )}
            <dl className="pb-pair is-ruled">
              <div data-testid="stat-project-target">
                <dt className="pb-label">Target</dt>
                <dd>
                  <b>{project.targetDate ? shortDate(project.targetDate, today) : 'None'}</b>
                </dd>
                <dd className={`pb-sub ${daysLeft != null && daysLeft < 0 && !project.completed ? 'is-late' : ''}`}>
                  {project.completed ? 'Finished' : daysLeft == null ? 'no target date' : countdown(daysLeft)}
                </dd>
              </div>
              <div>
                <dt className="pb-label">Late</dt>
                <dd>
                  <b className={row.late ? 'is-late' : ''}>{row.late}</b>
                </dd>
                <dd className="pb-sub">{row.late === 0 ? 'nothing late' : row.late === 1 ? 'task past its date' : 'tasks past their date'}</dd>
              </div>
            </dl>
          </section>
          {others.length > 0 && (
            <section className="pb-card" data-testid="project-others">
              <div className="pb-card-head is-plain">
                <h2>Other projects</h2>
                <button type="button" className="pb-link pb-push" onClick={onAll}>
                  All projects
                </button>
              </div>
              <ul className="pb-others">
                {others.map((r) => (
                  <li key={r.project.id}>
                    <button type="button" onClick={() => onOpenProject(r.project.id)}>
                      <Swatch color={r.project.color} />
                      <span>{r.project.name}</span>
                      <small>{r.total === 0 ? 'no tasks yet' : `${r.done} of ${r.total}`}</small>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </aside>
      </div>
    </div>
  )
}
