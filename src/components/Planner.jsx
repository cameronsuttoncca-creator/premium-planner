// The Planner page: a Week view (7 columns) and a Month view (calendar grid).
// Tasks can be dragged to another day in both views. Repeating tasks also show
// faint "preview" copies on the days they will come back.

import { useState } from 'react'
import { getPriority, getStatus } from '../lib/constants'
import { addDays, fromDateKey, todayKey } from '../lib/dates'
import { addMonthsToKey, getPlannerDays, monthGrid, startOfMonth, weekDays } from '../lib/planner'
import { describeRepeat } from '../lib/repeat'
import { formatDuration, formatTimeShort, plannedTime } from '../lib/time'
import { isOpen } from '../lib/tasks'
import { splitProjects } from '../lib/projects'
import { TaskSection } from './TaskItem'
import { ArrowIcon, CheckIcon, PlusIcon, RepeatIcon } from './Icons'

const DRAG_TYPE = 'application/x-premium-planner-task'
const MONTH_CELL_LIMIT = 3

const fmt = (key, options) => fromDateKey(key).toLocaleDateString(undefined, options)
const longDay = (key) => fmt(key, { weekday: 'long', month: 'long', day: 'numeric' })

function weekTitle(days) {
  const [first, last] = [days[0], days[6]]
  const sameMonth = first.slice(0, 7) === last.slice(0, 7)
  const sameYear = first.slice(0, 4) === last.slice(0, 4)
  const start = fmt(first, { month: 'short', day: 'numeric', ...(sameYear ? {} : { year: 'numeric' }) })
  const end = fmt(last, sameMonth ? { day: 'numeric', year: 'numeric' } : { month: 'short', day: 'numeric', year: 'numeric' })
  return `${start} – ${end}`
}

/** A task card in the Week view (and the small chip in the Month view). */
function PlanCard({ task, today, projectsById, onToggle, onEdit, drag, chip = false }) {
  const priority = getPriority(task.priority)
  const status = getStatus(task.status)
  const open = isOpen(task)
  const overdue = open && task.dueDate < today
  const project = task.projectId ? projectsById[task.projectId] : null
  const className = [
    chip ? 'month-chip' : 'plan-card',
    task.completed && 'is-done',
    overdue && 'is-overdue',
    open && task.priority === 'critical' && 'is-critical',
    drag.dragId === task.id && 'is-dragging',
  ]
    .filter(Boolean)
    .join(' ')

  const dragProps = open
    ? {
        draggable: true,
        onDragStart: (e) => {
          e.dataTransfer.setData(DRAG_TYPE, task.id)
          e.dataTransfer.effectAllowed = 'move'
          drag.setDragId(task.id)
        },
        onDragEnd: () => drag.end(),
      }
    : {}

  if (chip) {
    return (
      <li className={className} style={{ '--prio': priority.color }} data-testid="plan-card" {...dragProps}>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            onEdit(task)
          }}
          title={task.title}
        >
          <span className="chip-dot" />
          {task.time && <span className="chip-time">{formatTimeShort(task.time)}</span>}
          <span className="plan-text">{task.title}</span>
        </button>
      </li>
    )
  }

  return (
    <li className={className} style={{ '--prio': priority.color }} data-testid="plan-card" {...dragProps}>
      <button
        type="button"
        className="check check-small"
        style={{ '--ring': priority.color }}
        onClick={() => onToggle(task.id)}
        aria-label={task.completed ? `Mark "${task.title}" as not done` : `Mark "${task.title}" as done`}
        aria-pressed={task.completed}
      >
        <CheckIcon size={11} />
      </button>
      <button type="button" className="plan-body" onClick={() => onEdit(task)} title={task.title}>
        <span className="plan-text">{task.title}</span>
        <span className="plan-meta">
          {task.time && <span className="plan-time">{formatTimeShort(task.time)}</span>}
          {task.duration && <span className="plan-time">{formatDuration(task.duration)}</span>}
          {overdue && <span className="is-overdue">Overdue</span>}
          {open && status.showLabel && <span style={{ color: status.color }}>{status.label}</span>}
          {project && (
            <span className="project-tag" style={{ '--project': project.color }} title={project.name}>
              <span className="diamond" />
            </span>
          )}
          {task.repeat && (
            <span title={describeRepeat(task.repeat)}>
              <RepeatIcon size={12} />
            </span>
          )}
        </span>
      </button>
    </li>
  )
}

/** A faint "preview" of a repeating task's future copy. Not a real task yet. */
function PreviewCard({ preview, chip = false }) {
  const { task } = preview
  const priority = getPriority(task.priority)
  return (
    <li
      className={`${chip ? 'month-chip' : 'plan-card'} is-preview`}
      style={{ '--prio': priority.color }}
      data-testid="preview"
      title={`Preview: "${task.title}" repeats ${describeRepeat(task.repeat).toLowerCase()}. It becomes a real task when the current one is done.`}
    >
      {chip ? <span className="chip-dot" /> : <RepeatIcon size={12} />}
      {task.time && <span className="chip-time">{formatTimeShort(task.time)}</span>}
      <span className="plan-text">
        <span className="visually-hidden">Preview: </span>
        {task.title}
      </span>
    </li>
  )
}

/** Planned minutes on a day, counting repeat previews (they're coming up for real). */
function dayPlanned(day) {
  return plannedTime([...day.tasks, ...day.previews.map((p) => p.task)]).planned
}

export function PlannerView({ tasks, projects, now, initialDate, onAdd, onMove, toolbar, ...itemProps }) {
  const today = todayKey(now)
  const [mode, setMode] = useState('week')
  const [anchor, setAnchor] = useState(initialDate ?? today)
  const [filter, setFilter] = useState('all')
  const [selected, setSelected] = useState(null)
  const [dragId, setDragId] = useState(null)
  const [dropKey, setDropKey] = useState(null)

  const { projectsById } = itemProps
  const { active, done } = splitProjects(projects)
  const shownFilter = filter === 'all' || filter === 'none' || projectsById[filter] ? filter : 'all'

  const week = weekDays(anchor)
  const grid = monthGrid(anchor)
  const month = startOfMonth(anchor).slice(0, 7)
  const [from, to] = mode === 'week' ? [week[0], week[6]] : [grid[0][0], grid.at(-1)[6]]
  const days = getPlannerDays(tasks, from, to, today, shownFilter)

  // Month view: the day shown in the panel below the calendar.
  const selectedDay =
    selected && selected.slice(0, 7) === month ? selected : today.slice(0, 7) === month ? today : `${month}-01`

  const drag = {
    dragId,
    setDragId,
    end: () => {
      setDragId(null)
      setDropKey(null)
    },
  }
  const dropProps = (key) => ({
    onDragOver: (e) => {
      if (!dragId) return
      e.preventDefault()
      e.dataTransfer.dropEffect = 'move'
      if (dropKey !== key) setDropKey(key)
    },
    onDrop: (e) => {
      e.preventDefault()
      const id = e.dataTransfer.getData(DRAG_TYPE) || dragId
      if (id) onMove(id, key)
      drag.end()
    },
  })

  const step = (n) => setAnchor((a) => (mode === 'week' ? addDays(a, 7 * n) : addMonthsToKey(a, n)))
  const isThisPeriod = mode === 'week' ? week.includes(today) : today.slice(0, 7) === month
  const addDefault = mode === 'week' ? (week.includes(today) ? today : week[0]) : selectedDay
  const cardProps = { today, projectsById, onToggle: itemProps.onToggle, onEdit: itemProps.onEdit, drag }

  return (
    <div className="view is-wide">
      <header className="view-header">
        <div>
          <p className="eyebrow">Planner</p>
          <h1>{mode === 'week' ? weekTitle(week) : fmt(`${month}-01`, { month: 'long', year: 'numeric' })}</h1>
          <p className="subtitle small">Drag a task to another day to move it. Faint cards are repeats coming up.</p>
        </div>
        <button type="button" className="button button-primary" onClick={() => onAdd(addDefault)}>
          <PlusIcon size={16} /> Add task
        </button>
      </header>

      <div className="planner-toolbar">
        <div className="view-switch" role="group" aria-label="Planner view">
          {['week', 'month'].map((m) => (
            <button key={m} type="button" aria-pressed={mode === m} onClick={() => setMode(m)}>
              {m === 'week' ? 'Week' : 'Month'}
            </button>
          ))}
        </div>
        <div className="planner-nav">
          <button
            type="button"
            className="icon-button"
            onClick={() => step(-1)}
            aria-label={mode === 'week' ? 'Previous week' : 'Previous month'}
          >
            <ArrowIcon dir="left" size={18} />
          </button>
          <button
            type="button"
            className="button button-ghost button-small"
            onClick={() => {
              setAnchor(today)
              setSelected(null)
            }}
            disabled={isThisPeriod}
          >
            {mode === 'week' ? 'This week' : 'This month'}
          </button>
          <button
            type="button"
            className="icon-button"
            onClick={() => step(1)}
            aria-label={mode === 'week' ? 'Next week' : 'Next month'}
          >
            <ArrowIcon size={18} />
          </button>
        </div>
        <select
          className="planner-filter"
          value={shownFilter}
          onChange={(e) => setFilter(e.target.value)}
          aria-label="Show project"
        >
          <option value="all">All projects</option>
          {[...active, ...done].map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
              {p.completed ? ' (completed)' : ''}
            </option>
          ))}
          <option value="none">No project</option>
        </select>
        {toolbar}
      </div>

      {mode === 'week' ? (
        <div className="week-grid">
          {week.map((key) => {
            const day = days[key]
            const empty = day.tasks.length === 0 && day.previews.length === 0
            return (
              <section
                key={key}
                className={`day-col ${key === today ? 'is-today' : ''} ${key < today ? 'is-past' : ''} ${
                  dropKey === key ? 'is-drop' : ''
                }`}
                aria-label={longDay(key)}
                data-day={key}
                {...dropProps(key)}
              >
                <header className="day-head">
                  <span className="day-name">{fmt(key, { weekday: 'short' })}</span>
                  <span className="day-num">{Number(key.slice(8))}</span>
                  <button
                    type="button"
                    className="icon-button day-add"
                    onClick={() => onAdd(key)}
                    aria-label={`Add task on ${longDay(key)}`}
                    title="Add task on this day"
                  >
                    <PlusIcon size={14} />
                  </button>
                </header>
                {dayPlanned(day) > 0 && (
                  <p className="day-total" title="Time planned">
                    {formatDuration(dayPlanned(day))} planned
                  </p>
                )}
                <ul className="plan-list">
                  {day.tasks.map((t) => (
                    <PlanCard key={t.id} task={t} {...cardProps} />
                  ))}
                  {day.previews.map((p) => (
                    <PreviewCard key={p.id} preview={p} />
                  ))}
                </ul>
                {empty && <p className="day-empty">Free</p>}
              </section>
            )
          })}
        </div>
      ) : (
        <>
          <div className="month-grid" role="group" aria-label="Month calendar">
            {week.map((key) => (
              <div key={key} className="month-weekday" aria-hidden="true">
                {fmt(key, { weekday: 'short' })}
              </div>
            ))}
            {grid.flat().map((key) => {
              const day = days[key]
              const items = [
                ...day.tasks.map((t) => ({ id: t.id, task: t })),
                ...day.previews.map((p) => ({ id: p.id, preview: p })),
              ]
              const shown = items.slice(0, MONTH_CELL_LIMIT)
              const extra = items.length - shown.length
              return (
                <div
                  key={key}
                  className={[
                    'month-cell',
                    key.slice(0, 7) !== month && 'is-outside',
                    key === today && 'is-today',
                    key === selectedDay && 'is-selected',
                    dropKey === key && 'is-drop',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  data-day={key}
                  onClick={() => setSelected(key)}
                  {...dropProps(key)}
                >
                  <button
                    type="button"
                    className="month-date"
                    onClick={(e) => {
                      e.stopPropagation()
                      setSelected(key)
                    }}
                    aria-label={`Show ${longDay(key)}${items.length ? `, ${items.length} ${items.length === 1 ? 'item' : 'items'}` : ''}`}
                    aria-pressed={key === selectedDay}
                  >
                    {Number(key.slice(8))}
                  </button>
                  <ul className="month-items">
                    {shown.map((item) =>
                      item.task ? (
                        <PlanCard key={item.id} task={item.task} {...cardProps} chip />
                      ) : (
                        <PreviewCard key={item.id} preview={item.preview} chip />
                      ),
                    )}
                  </ul>
                  {extra > 0 && <span className="month-more">+{extra} more</span>}
                </div>
              )
            })}
          </div>

          <section className="day-panel" aria-label={`Tasks on ${longDay(selectedDay)}`}>
            <header className="day-panel-head">
              <h2>
                {longDay(selectedDay)}
                {dayPlanned(days[selectedDay]) > 0 && (
                  <span className="day-panel-total">{formatDuration(dayPlanned(days[selectedDay]))} planned</span>
                )}
              </h2>
              <button type="button" className="button button-ghost button-small" onClick={() => onAdd(selectedDay)}>
                <PlusIcon size={14} /> Add task on this day
              </button>
            </header>
            <TaskSection
              title="Tasks"
              tasks={days[selectedDay].tasks}
              today={today}
              showDate={selectedDay !== today && days[selectedDay].tasks.some((t) => isOpen(t) && t.dueDate < today)}
              emptyText="Nothing planned for this day."
              {...itemProps}
            />
            {days[selectedDay].previews.length > 0 && (
              <section className="task-section">
                <h3 className="section-title">
                  Repeats coming up
                  <span className="section-count">{days[selectedDay].previews.length}</span>
                </h3>
                <ul className="plan-list preview-list">
                  {days[selectedDay].previews.map((p) => (
                    <PreviewCard key={p.id} preview={p} />
                  ))}
                </ul>
              </section>
            )}
          </section>
        </>
      )}
    </div>
  )
}
