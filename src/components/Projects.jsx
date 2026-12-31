// Projects: the page with every project, a project's own page, and the pop-up form to create or edit one.

import { useState } from 'react'
import { formatDueLabel, fromDateKey, todayKey } from '../lib/dates'
import { PROJECT_COLORS, finishRuler, getProjectGroups, projectOpenGroups, projectPace, projectRow, projectsOverview, sessionGroups } from '../lib/projects'
import { nextWords, projectStatus, sessionsOf } from '../lib/ownPace'
import { PROJECT_TEMPLATES } from '../lib/projectTemplates'
import { useJournalLook } from '../lib/journalLook'
import { Tape } from './BookParts'
import { Spread } from './JournalMoney'
import { Blueprint, FinishedList, SideBySide, StepsSheet } from './JournalPlan'
import { TaskItem } from './TaskItem'
import { CheckIcon, PencilIcon, PlusIcon, RestoreIcon } from './Icons'
import { Modal } from './Modal'
import { NotesCard, SessionList, StatusPill } from './OwnPace'
import { useNarrowScreen, wideScreen } from '../hooks/useNarrowScreen'

/** A name that isn't taken: "Closet organizing", then "Closet organizing, Mar 2027". */
function freeName(name, taken) {
  const used = (n) => taken.some((t) => t.toLowerCase() === n.toLowerCase())
  if (!used(name)) return name
  const dated = `${name}, ${fromDateKey(todayKey()).toLocaleDateString(undefined, { month: 'short', year: 'numeric' })}`
  return used(dated) ? '' : dated
}

export function ProjectForm({ project, existingNames, projects = [], tasks = [], onSave, onDelete, onClose }) {
  const editing = Boolean(project)
  const [name, setName] = useState(project?.name ?? '')
  const [color, setColor] = useState(project?.color ?? PROJECT_COLORS[2])
  const [description, setDescription] = useState(project?.description ?? '')
  const [targetDate, setTargetDate] = useState(project?.targetDate ?? '')
  const [error, setError] = useState('')
  // Step 290: a project at your own pace, and starting one from a template or from one of your own.
  const [ownPace, setOwnPace] = useState(project?.ownPace ?? false)
  const [startedOn, setStartedOn] = useState(project?.startedOn ?? '')
  const [from, setFrom] = useState('blank')
  const [copied, setCopied] = useState('')
  const mine = projects.map((p) => ({ project: p, sessions: sessionsOf(tasks, p.id) })).filter((p) => p.sessions.length).sort((a, b) => Boolean(b.project.completed) - Boolean(a.project.completed) || a.project.name.localeCompare(b.project.name))
  const template = PROJECT_TEMPLATES.find((t) => t.id === from) ?? null
  const copy = from === 'mine' ? mine.find((p) => p.project.id === copied) : null
  const sessions = template?.sessions ?? copy?.sessions ?? []
  // The name and description come along, unless you've written your own.
  const fill = (next) => {
    const was = template ?? copy?.project
    if (!name.trim() || (was && name === freeName(was.name, existingNames))) setName(next ? freeName(next.name, existingNames) : '')
    if (!description.trim() || (was && description === (was.description ?? ''))) setDescription(next?.description ?? '')
    setError('')
  }
  const start = (id) => {
    const next = PROJECT_TEMPLATES.find((t) => t.id === id)
    fill(next)
    setFrom(id)
    setCopied('')
    if (id !== 'blank') setOwnPace(true)
  }

  const submit = (e) => {
    e.preventDefault()
    const clean = name.trim()
    if (!clean) return setError('Please give the project a name.')
    const taken = existingNames.some((n) => n.toLowerCase() === clean.toLowerCase() && n !== project?.name)
    if (taken) return setError('You already have a project with this name.')
    if (from === 'mine' && !copy) return setError('Choose the project to copy, or start from Blank.')
    onSave({ name: clean, color, description, targetDate, ownPace, startedOn }, sessions)
  }

  return (
    <Modal title={editing ? 'Edit project' : 'New project'} onClose={onClose} labelledBy="project-form-title">
      <form onSubmit={submit} className="task-form" noValidate>
        {!editing && (
          <fieldset className="field op-start">
            <legend className="field-label">Start from</legend>
            <div className="op-opts" role="radiogroup" aria-label="Start from">
              {[{ id: 'blank', label: 'Blank' }, ...PROJECT_TEMPLATES, ...(mine.length ? [{ id: 'mine', label: 'A project I’ve done…' }] : [])].map((t) => (
                <label key={t.id} className={`op-opt ${from === t.id ? 'is-selected' : ''}`}>
                  <input type="radio" name="start-from" value={t.id} checked={from === t.id} onChange={() => start(t.id)} />
                  {t.label}
                </label>
              ))}
            </div>
            {from === 'mine' && (
              <select
                value={copied}
                aria-label="Project to copy"
                onChange={(e) => {
                  const next = mine.find((p) => p.project.id === e.target.value)
                  fill(next?.project)
                  setCopied(e.target.value)
                  if (next) setColor(next.project.color)
                }}
              >
                <option value="">Choose a project</option>
                {mine.map((p) => (
                  <option key={p.project.id} value={p.project.id}>
                    {p.project.name}
                  </option>
                ))}
              </select>
            )}
            {sessions.length > 0 && (
              <small className="op-hint" data-testid="start-hint">
                Adds {plural(sessions.length, ownPace ? 'session' : 'task')} with steps and times. No dates are set.
              </small>
            )}
          </fieldset>
        )}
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

        <label className="op-switch">
          <input type="checkbox" role="switch" className="switch" checked={ownPace} onChange={(e) => setOwnPace(e.target.checked)} aria-label="At my own pace" />
          <span>
            <b>At my own pace</b>
            <small>Nothing in this project is ever late. Sessions wait until you pick a day.</small>
          </span>
        </label>

        {editing && ownPace && (
          <label className="field">
            <span className="field-label">Started (optional)</span>
            <input type="date" value={startedOn} max={todayKey()} onChange={(e) => setStartedOn(e.target.value)} aria-label="Started" />
          </label>
        )}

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

/** What stands beside the target date: how far off it is, or for an own-pace project (Step 290) only that it is one. */
function paceWords(r, none) {
  if (r.project.paused) return 'paused'
  if (r.project.ownPace) return 'your own pace'
  return r.daysLeft == null ? none : countdown(r.daysLeft)
}
const isPast = (r) => !r.project.ownPace && r.daysLeft != null && r.daysLeft < 0

function Bar({ done, total }) {
  const pct = percent(done, total)
  return (
    <span className="pj-bar" role="img" aria-label={`${pct}% of project tasks done`}>
      <i style={{ width: `${pct}%` }} />
    </span>
  )
}

const IN_FOLDER = 5 // open tasks shown in a folder; the project's own page has them all

/** Step 236: in the Journal look each project is a folder in its own colour. */
function ProjectFolders({ rows, tasks, today, onOpen, onEditTask, onToggle, onAddTask }) {
  return (
    <ul className="jp-folders" data-stays data-of="projects" aria-label="Active projects">
      {rows.map((r) => {
        const { id, name, description, color, targetDate } = r.project
        const own = r.project.ownPace
        const s = own && sessionGroups(tasks, id)
        const open = own ? [...s.begun, ...s.dated, ...s.waiting] : projectOpenGroups(tasks, id, today).flatMap((g) => g.tasks)
        return (
          <li key={id} className="jp-folder" data-stays data-of="tasks" style={{ '--project': color }} data-testid="project-row">
            <p className="jp-tab">{own ? (r.project.paused ? 'Paused' : 'At your own pace') : !targetDate ? 'No target date' : r.daysLeft < 0 ? `${shortDate(targetDate, today)}, ${countdown(r.daysLeft)}` : `Finish by ${shortDate(targetDate, today)}`}</p>
            <div className="jp-paper">
              <h2 className="nw-card-title">
                <button type="button" onClick={() => onOpen(id)}>
                  {name}
                </button>
              </h2>
              {description && <p className="jp-about">{description}</p>}
              <div className="jp-progress">
                <Bar done={r.done} total={r.total} />
                <span>
                  {r.total === 0 ? 'No tasks yet' : `${r.done} of ${r.total} done`}
                  {r.late > 0 && <em className="pj-late">{r.late} late</em>}
                </span>
              </div>
              {open.length > 0 && (
                <ul className="jp-tasks">
                  {open.slice(0, IN_FOLDER).map((t) => (
                    <li key={t.id}>
                      <button type="button" className="check" onClick={() => onToggle(t.id)} aria-label={`Mark "${t.title}" as done`}>
                        <CheckIcon size={13} />
                      </button>
                      <button type="button" className="jp-task" onClick={() => onEditTask(t)}>
                        <span>{t.title}</span>
                        <small className={t.dueDate && t.dueDate < today ? 'tone-danger' : ''}>{t.dueDate ? formatDueLabel(t.dueDate, today) : own ? 'Not scheduled' : 'No date'}</small>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {open.length === 0 && r.total > 0 && <p className="jp-about">Every task is done.</p>}
              <div className="jp-foot">
                <button type="button" className="text-button" onClick={() => onAddTask(id)} aria-label={`Add a ${own ? 'session' : 'task'} to ${name}`}>
                  <PlusIcon size={14} /> {own ? 'Add session' : 'Add task'}
                </button>
                <button type="button" className="text-button" onClick={() => onOpen(id)} aria-label={`Open ${name}`}>
                  {open.length > IN_FOLDER ? `${open.length - IN_FOLDER} more` : 'Open'}
                </button>
              </div>
            </div>
          </li>
        )
      })}
    </ul>
  )
}

/** The Heirloom's right page of Projects: the road to the next finish, all of them side by side, and a slip for a new one. */
function ProjectsPlan({ o, tasks, today, onOpen, onNew }) {
  const next = o.nextFinish
  return (
    <>
      {next && (
        <section className="jp-road" aria-label={`Will ${next.project.name} be done in time?`} data-testid="project-road">
          <h2>Will it be done in time?</h2>
          <p className="jp-pace">
            <b>{next.project.name}:</b> <PaceText pace={projectPace(next.project, tasks, today)} onEditProject={() => onOpen(next.project.id)} />
          </p>
          <FinishRuler project={next.project} tasks={tasks} today={today} />
        </section>
      )}
      <SideBySide rows={o.rows} today={today} onOpen={onOpen} />
      <div className="jm-pair jq-new-row">
        <section className="jq-new">
          <Tape tone="is-blue" />
          <h2>Start a new one</h2>
          <p>A name, a color and a finish date. It gets its own page in this chapter.</p>
          <button type="button" className="text-button" onClick={onNew}>
            Write it down
          </button>
        </section>
        {o.late > 0 && (
          <p className="jm-sticky" data-testid="projects-late">
            {plural(o.late, 'task')} late, in {o.lateIn.length > 2 ? `${o.lateIn.length} projects` : o.lateIn.join(' and ')}.
          </p>
        )}
      </div>
    </>
  )
}

/** Today to the target date as a ruler, with a pin for each open task on its day. The sentence above it says it in words. */
function FinishRuler({ project, tasks, today }) {
  const ruler = finishRuler(project, tasks, today, 1.8)
  if (!ruler) return null
  return (
    <div className="jp-ruler" aria-hidden="true" style={{ '--days': ruler.days }}>
      <div className="jp-pins">
        {ruler.pins.map((p) => (
          <span key={p.day} className="jp-pin" style={{ left: `${p.at}%` }} title={p.titles.join(', ')}>
            {p.label && <b>{p.label}</b>}
          </span>
        ))}
        <span className="jp-flag" />
      </div>
      <div className="jp-scale">
        {ruler.marks.map((m) => (
          <span key={m.day} style={{ left: `${m.at}%` }}>
            {m.at === 0 ? 'Today' : shortDate(m.day, today).replace(/,.*/, '')}
          </span>
        ))}
      </div>
    </div>
  )
}

/** Step 177 (PJ1): every project in one table: progress, the next task and the target date. */
export function ProjectsView({ projects, tasks, now, onOpen, onNew, onEditTask, onToggle, onAddTask }) {
  const today = todayKey(now)
  const narrow = useNarrowScreen()
  const journal = useJournalLook().shown
  const [showDone, setShowDone] = useState(false)
  const o = projectsOverview(projects, tasks, today)
  const n = o.rows.length
  const next = o.nextFinish
  const nextText = next && (next.daysLeft === 0 ? 'today' : next.daysLeft === 1 ? 'tomorrow' : `in ${next.daysLeft} days`)
  const when = (r) => (r.next?.dueDate ? formatDueLabel(r.next.dueDate, today) : r.project.ownPace ? 'not scheduled' : 'no date')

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
                  <small className={isPast(r) ? 'tone-danger' : ''}>{paceWords(r, 'no target')} ›</small>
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

  const glance = (
    <section className="nw-strip" aria-label="Projects at a glance" data-testid="projects-strip">
      <div>
        <span className="nw-label">Tasks done</span>
        <b>
          {o.done} of {o.total}
        </b>
        <small>across active projects</small>
      </div>
      <div>
        <span className="nw-label">Late</span>
        <b className={o.late ? 'bl-neg' : ''}>{o.late}</b>
        <small>{o.late === 0 ? 'nothing late' : o.lateIn.length === 1 ? o.lateIn[0] : `in ${o.lateIn.length} projects`}</small>
      </div>
      <div>
        <span className="nw-label">Next finish</span>
        <b>{next ? shortDate(next.project.targetDate, today) : '—'}</b>
        <small>{next ? next.project.name : 'no target dates ahead'}</small>
      </div>
      <div>
        <span className="nw-label">Finished in {today.slice(0, 4)}</span>
        <b>{o.finishedThisYear.length}</b>
        <small>{o.finishedThisYear.length ? `${o.finishedThisYear[0].project.name} was last` : 'none yet'}</small>
      </div>
    </section>
  )

  return (
    <div className="view projects-view is-wide">
      <header className="page-head nw-head">
        <div>
          <p className="nw-eyebrow">Planner · Projects</p>
          <h1 data-testid="projects-headline">{n === 0 ? 'No projects on the go' : `${plural(n, 'project')} on the go`}</h1>
          <span className="nw-updated">{next ? `Next to finish: ${next.project.name}, ${nextText}` : 'Goals that several tasks work toward'}</span>
        </div>
        <div className="page-tools nw-head-right">
          <button type="button" className="button button-primary" onClick={onNew}>
            <PlusIcon size={16} /> New project
          </button>
        </div>
      </header>

      {!journal && glance}

      {journal ? (
        <Spread
          className="jq-projects"
          left={
            <>
              {glance}
              {n > 0 ? (
                <ProjectFolders rows={o.rows} tasks={tasks} today={today} onOpen={onOpen} onEditTask={onEditTask} onToggle={onToggle} onAddTask={onAddTask} />
              ) : (
                <p className="jq-none empty-state">No active projects. Press New project to start one, then choose it in any task&apos;s form.</p>
              )}
              <FinishedList all={o.finished} thisYear={o.finishedThisYear} today={today} showAll={showDone} onToggle={() => setShowDone((v) => !v)} onOpen={onOpen} />
            </>
          }
          right={<ProjectsPlan o={o} tasks={tasks} today={today} onOpen={onOpen} onNew={onNew} />}
        />
      ) : n === 0 ? (
        <p className="empty-state">No active projects. Press New project to start one, then choose it in any task&apos;s form.</p>
      ) : (
        <section className="bl-card pj-card" aria-label="Active projects">
          <table className="pj-table">
            <thead>
              <tr>
                <th>Project</th>
                <th>Progress</th>
                <th>Next task</th>
                <th className="num">Target</th>
              </tr>
            </thead>
            <tbody>
              {o.rows.map((r) => (
                <tr key={r.project.id} data-testid="project-row">
                  <td>
                    <button type="button" className="pj-name" onClick={() => onOpen(r.project.id)}>
                      <span className="diamond" style={{ '--project': r.project.color }} aria-hidden="true" />
                      <span>
                        <b>{r.project.name}</b>
                        {r.project.description && <small>{r.project.description}</small>}
                      </span>
                    </button>
                  </td>
                  <td>
                    <span className="pj-progress">
                      {r.total === 0 ? (
                        'No tasks yet'
                      ) : (
                        <>
                          <b>
                            {r.done} of {r.total}
                          </b>{' '}
                          done
                        </>
                      )}
                      {r.late > 0 && <em className="pj-late">{r.late} late</em>}
                    </span>
                    <Bar done={r.done} total={r.total} />
                  </td>
                  <td>
                    {r.next ? (
                      <button type="button" className="pj-next" onClick={() => onEditTask(r.next)}>
                        <b>{r.next.title}</b>
                        <small>{when(r)}</small>
                      </button>
                    ) : (
                      <small>{r.total > 0 ? 'All done' : '—'}</small>
                    )}
                  </td>
                  <td className="num">
                    <b>{r.project.targetDate ? shortDate(r.project.targetDate, today) : '—'}</b>
                    <small className={isPast(r) ? 'tone-danger' : !r.project.ownPace && r.daysLeft != null && r.daysLeft <= 7 ? 'pj-soon' : ''}>{paceWords(r, 'no target')}</small>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
      {!journal && finished}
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

export function ProjectView({ project, tasks, allTasks = tasks, projects = [], now, onAdd, onAll, onOpenProject, onSetDate, onEditProject, onToggleProjectComplete, onOpenSession, onPauseProject, onAddNote, onEditNote, toolbar, ...itemProps }) {
  const today = todayKey(now)
  const narrow = useNarrowScreen()
  const journal = useJournalLook().shown
  const [showDone, setShowDone] = useState(null)
  const [dating, setDating] = useState(null) // the undated task whose quick date box is open
  const groups = projectOpenGroups(tasks, project.id, today)
  const closed = getProjectGroups(tasks, project.id, today)[4].tasks
  // The book shows a few finished steps, crossed out, from the start.
  const doneShown = showDone ?? (journal && closed.length > 0 && closed.length <= 6)
  // The figures count every task, even while the list shows one category.
  const row = projectRow(project, allTasks, today)
  const { done, total, late, next, daysLeft } = row
  const pct = percent(done, total)
  const others = projectsOverview(projects, allTasks, today).rows.filter((r) => r.project.id !== project.id)
  // Step 290: one done at your own pace shows its sessions, and its notes where another shows its pace.
  const own = project.ownPace === true
  const status = own ? projectStatus(project, allTasks) : null
  const word = own ? 'session' : 'task'
  const shownNext = own ? nextWords(next) : null
  const lateTasks = getProjectGroups(allTasks, project.id, today)[0].tasks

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

  const list = own ? (
    <SessionList project={project} tasks={allTasks} today={today} plain={journal && !narrow} onOpen={onOpenSession} itemProps={itemProps} />
  ) : (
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
          <button type="button" className="text-button" onClick={() => setShowDone(!doneShown)} aria-expanded={doneShown}>
            {doneShown ? '▾ Hide' : '▸ Show'} {plural(closed.length, 'finished task')}
          </button>
          {doneShown && (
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

  // (A project that was once at your own pace keeps showing the notes it has.)
  const notes = (own || project.notes) && <NotesCard project={project} today={today} shown={journal && !narrow ? 1 : 3} onAdd={onAddNote} onEdit={onEditNote} />
  const pauseButton = own && !project.completed && (
    <button type="button" className="button button-ghost" onClick={() => onPauseProject(!project.paused)}>
      {project.paused ? 'Resume' : 'Pause'}
      {narrow && ' this project'}
    </button>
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
                <PlusIcon size={16} /> <span className="fab-label">Add {word}</span>
              </button>
            )}
          </div>
        </header>
        {!own && toolbar}
        <div className="pj-phone-progress">
          <p>
            <b>{own ? `${done} of ${plural(total, 'session')}` : `${done} of ${total} done`}</b>
            <span className={!own && daysLeft != null && daysLeft < 0 && !project.completed ? 'tone-danger' : ''}>
              {own ? `${status} · your own pace` : project.completed ? 'Finished' : daysLeft == null ? 'No target date' : `${shortDate(project.targetDate, today)} · ${countdown(daysLeft)}`}
            </span>
          </p>
          <Bar done={done} total={total} />
        </div>
        {list}
        {notes}
        {pauseButton && <p className="op-phone-foot">{pauseButton}</p>}
      </div>
    )

  const glance = own ? (
    <section className="nw-strip pj-strip" aria-label="Project at a glance">
      <div data-testid="stat-project-done">
        <span className="nw-label">Done</span>
        <b>
          {done} of {total}
        </b>
        <small>sessions</small>
      </div>
      <div data-testid="stat-project-next">
        <span className="nw-label">Next</span>
        <b>{shownNext.big}</b>
        <small title={shownNext.small}>{shownNext.small}</small>
      </div>
      <div data-testid="stat-project-started">
        <span className="nw-label">Started</span>
        <b>{project.startedOn ? shortDate(project.startedOn, today) : '—'}</b>
        <small>{project.startedOn ? 'at your own pace' : 'whenever you like'}</small>
      </div>
      <div data-testid="stat-project-target">
        <span className="nw-label">Target</span>
        <b>{project.targetDate ? shortDate(project.targetDate, today) : '—'}</b>
        <small>{!project.targetDate ? 'none set' : daysLeft >= 0 ? countdown(daysLeft).toLowerCase() : 'only a guide'}</small>
      </div>
    </section>
  ) : (
    <section className="nw-strip pj-strip" aria-label="Project at a glance">
      <div data-testid="stat-project-done">
        <span className="nw-label">Done</span>
        <b>
          {done} of {total}
        </b>
        <small>{total === 0 ? 'no tasks yet' : `${pct}%`}</small>
      </div>
      <div data-testid="stat-project-overdue">
        <span className="nw-label">Late</span>
        <b className={late ? 'bl-neg' : ''}>{late}</b>
        <small>{late === 0 ? 'nothing late' : late === 1 ? lateTasks[0].title : `${lateTasks[0].title} and ${late - 1} more`}</small>
      </div>
      <div data-testid="stat-project-next">
        <span className="nw-label">Next</span>
        <b>{!next ? '—' : next.dueDate ? shortDate(next.dueDate, today) : 'No date'}</b>
        <small>{next?.title ?? 'nothing left to do'}</small>
      </div>
      <div data-testid="stat-project-target">
        <span className="nw-label">Target</span>
        <b className={daysLeft != null && daysLeft < 0 && !project.completed ? 'bl-neg' : ''}>
          {project.completed ? 'Finished' : daysLeft == null ? '—' : countdown(daysLeft)}
        </b>
        <small>{project.targetDate ? shortDate(project.targetDate, today, true) : 'no target date'}</small>
      </div>
    </section>
  )
  const pace = (
    <section className="bl-card" data-testid="project-pace">
      <h2 className="nw-card-title">Will it be done in time?</h2>
      <p className="pj-pace">
        <PaceText pace={projectPace(project, allTasks, today)} onEditProject={onEditProject} />
      </p>
    </section>
  )
  const elsewhere = others.length > 0 && (
    <section className="bl-card" data-testid="project-others">
      <div className="pj-others-head">
        <h2 className="nw-card-title">Other projects</h2>
        <button type="button" className="text-button" onClick={onAll}>
          All ›
        </button>
      </div>
      <ul className="pj-others">
        {others.map((r) => (
          <li key={r.project.id}>
            <button type="button" onClick={() => onOpenProject(r.project.id)}>
              <span className="diamond" style={{ '--project': r.project.color }} aria-hidden="true" />
              <span>{r.project.name}</span>
              <small>{r.total === 0 ? 'no tasks yet' : `${r.done} of ${r.total}`}</small>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )

  return (
    <div className="view project-view is-wide compact-tasks pj-desk">
      <button type="button" className="text-button pj-back" onClick={onAll}>
        ‹ All projects
      </button>
      <header className="page-head nw-head">
        <div>
          <p className="nw-eyebrow">
            {project.completed ? 'Finished project' : 'Project'}
            {own && !project.completed && <StatusPill>{status}</StatusPill>}
          </p>
          <h1>
            <span className="diamond" style={{ '--project': project.color }} aria-hidden="true" />
            {project.name}
          </h1>
          {project.description && <span className="nw-updated">{project.description}</span>}
        </div>
        <div className="page-tools nw-head-right">
          {!own && toolbar}
          <button type="button" className="button button-ghost" onClick={onEditProject} aria-label="Edit project">
            Edit
          </button>
          {pauseButton}
          <button type="button" className="button button-ghost" onClick={onToggleProjectComplete}>
            {project.completed ? 'Reopen project' : 'Mark finished'}
          </button>
          {!project.completed && (
            <button type="button" className="button button-primary" onClick={onAdd}>
              <PlusIcon size={16} /> Add {word}
            </button>
          )}
        </div>
      </header>

      {journal ? (
        <Spread
          className="jq-project"
          left={
            <>
              <Blueprint project={project} done={done} total={total} next={project.completed ? null : next} />
              {own && notes}
              {glance}
              {!own && !project.completed && pace}
              {!own && notes}
            </>
          }
          right={
            <>
              <StepsSheet note={total > 0 && `${done} of ${total} done${own && !project.completed ? ` · ${status}` : ''}`}>{list}</StepsSheet>
              {!project.completed && !own && <FinishRuler project={project} tasks={allTasks} today={today} />}
              {elsewhere}
            </>
          }
        />
      ) : (
        <>
          {glance}
          <Bar done={done} total={total} />
          <div className="nw-grid pj-grid">
            <section className="bl-card up-list" aria-label={own ? 'Sessions' : 'Tasks'} data-testid="project-tasks">
              {list}
            </section>
            <aside className="nw-side" aria-label={`${project.name} at a glance`}>
              {own ? notes : pace}
              {!own && notes}
              {elsewhere}
            </aside>
          </div>
        </>
      )}
    </div>
  )
}
