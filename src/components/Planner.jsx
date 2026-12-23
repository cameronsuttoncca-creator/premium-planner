// The Calendar page: a Week view (time grid, in HoursGrid.jsx), a Month view (calendar grid
// with the chosen day beside it), a Day view (one day's hours and its list) and a List view (7 columns).
// Tasks can be dragged to another day in every view. Repeating tasks also show
// faint "preview" copies on the days they will come back. On a computer bills, paydays, dates and
// trips sit beside the tasks (read-only), each kind in its own colour; the "Show" chips hide a kind.

import { useState } from 'react'
import { getPriority, getStatus } from '../lib/constants'
import { addDays, fromDateKey, todayKey } from '../lib/dates'
import { addMonthsToKey, dateBars, getPlannerDays, isDateBar, monthGrid, periodSummary, startOfMonth, weekDays } from '../lib/planner'
import { datesByDay } from '../lib/importantDates'
import { notesByDay } from '../lib/notes'
import { describeRepeat } from '../lib/repeat'
import { formatDuration, formatTimeShort, plannedTime } from '../lib/time'
import { isOpen } from '../lib/tasks'
import { splitProjects } from '../lib/projects'
import { moneyByDay, tripDates } from '../lib/planExtras'
import { TaskSection } from './TaskItem'
import { ExtraChip, ExtraRow, ShowKinds } from './PlanExtras'
import { ArrowIcon, CheckIcon, NoteIcon, PlusIcon, RepeatIcon } from './Icons'
import { NoteMarker } from './Notes'
import { HoursGrid } from './HoursGrid'
import { useNarrowScreen } from '../hooks/useNarrowScreen'
import { useCategories } from '../hooks/useCategories'
import { usePlanHidden } from '../hooks/usePlanHidden'

const DRAG_TYPE = 'application/x-premium-planner-task'
const MONTH_CELL_LIMIT = 5
const MONTH_EXTRAS = 3 // bills, paydays and trips a month day shows when it also has tasks
const NONE_HIDDEN = new Set()

const fmt = (key, options) => fromDateKey(key).toLocaleDateString(undefined, options)
const longDay = (key) => fmt(key, { weekday: 'long', month: 'long', day: 'numeric' })

function weekTitle(days) {
  const [first, last] = [days[0], days[6]]
  const sameMonth = first.slice(0, 7) === last.slice(0, 7)
  const sameYear = first.slice(0, 4) === last.slice(0, 4)
  const start = fmt(first, { month: 'short', day: 'numeric', ...(sameYear ? {} : { year: 'numeric' }) })
  // "day + year" alone prints as "2026 (day: 13)" in some browsers, so that case is built by hand.
  const end = sameMonth ? `${Number(last.slice(8))}, ${last.slice(0, 4)}` : fmt(last, { month: 'short', day: 'numeric', year: 'numeric' })
  return `${start} – ${end}`
}

/** A task card in the Week view (and the small chip in the Month view). */
function PlanCard({ task, today, projectsById, onToggle, onEdit, drag, chip = false, chipColor }) {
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
      <li className={className} style={{ '--prio': chipColor ?? priority.color }} data-testid="plan-card" data-category={task.category} {...dragProps}>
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
function PreviewCard({ preview, chip = false, chipColor }) {
  const { task } = preview
  const priority = getPriority(task.priority)
  return (
    <li
      className={`${chip ? 'month-chip' : 'plan-card'} is-preview`}
      style={{ '--prio': (chip && chipColor) || priority.color }}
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

// Meridian: a computer opens on the week's time grid. "List" is the seven columns of cards
// (every task of the week, timed or not, dragged from day to day). A phone keeps Week and Month.
const MODES = [
  { id: 'hours', label: 'Week' },
  { id: 'month', label: 'Month' },
  { id: 'day', label: 'Day' },
  { id: 'week', label: 'List' },
]
const PHONE_MODES = [
  { id: 'week', label: 'Week' },
  { id: 'month', label: 'Month' },
]

const SUBTITLES = {
  week: 'Drag a task to another day to move it. Faint cards are repeats coming up.',
  hours: 'Click an empty slot to add a task. Drag a block to move it; drag its bottom edge to change how long it takes. Dashed ones are repeats coming up.',
  day: 'Click an empty slot to add a task. Drag a block to move it; drag its bottom edge to change how long it takes. Dashed ones are repeats coming up.',
  month: 'Click a day to see it on the right. Drag a task to another day to move it. The dot on a task is its category; dashed ones are repeats coming up.',
}

const plural = (n, word) => `${n} ${n === 1 ? word : `${word}s`}`

/** ", 2 bills, 1 payday": what else is on a day, for its button's spoken name. */
const extrasText = (extras) =>
  ['bill', 'payday', 'trip']
    .map((kind) => [kind, extras.filter((x) => x.kind === kind).length])
    .filter(([, n]) => n > 0)
    .map(([kind, n]) => `, ${plural(n, kind)}`)
    .join('')

/** Computer only: one line above the calendar about the week or month shown. */
/** Planned minutes on a day, counting repeat previews (they're coming up for real). */
function dayPlanned(day) {
  return plannedTime([...day.tasks, ...day.previews.map((p) => p.task)]).planned
}

/** An important date on a Planner day (Step 41): a small starred line; clicking opens Important Dates. */
export function DateMarker({ item, onOpen, chip = false }) {
  return (
    <li className={`date-marker ${chip ? 'is-chip' : ''}`} data-testid="date-marker">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation()
          onOpen?.()
        }}
        title={`${item.title}${item.category ? ` · ${item.category}` : ''}`}
      >
        <span className="date-marker-star" aria-hidden="true">
          ★
        </span>
        <span className="date-marker-text">
          <span className="visually-hidden">Important date: </span>
          {item.title}
        </span>
      </button>
    </li>
  )
}

/** Month view: the chosen day, in a wide panel under the calendar (Step 76). */
function DayPanel({ dayKey, day, today, narrow, dateItems, markers, noteItems, noteMarkers, onAdd, itemProps, timedInGrid = false, extras = [], onOpenItem, hidden = NONE_HIDDEN }) {
  const noTasks = hidden.has('task')
  const planned = dayPlanned(day)
  const done = day.tasks.filter((t) => t.completed).length
  const timed = day.tasks.filter((t) => t.time).sort((a, b) => a.time.localeCompare(b.time))
  const anyTime = day.tasks.filter((t) => !t.time)
  const showDate = dayKey !== today && day.tasks.some((t) => isOpen(t) && t.dueDate < today)
  const facts = [
    `${day.tasks.length} ${day.tasks.length === 1 ? 'task' : 'tasks'}`,
    day.tasks.length > 0 && `${done} done`,
  ].filter(Boolean)
  return (
    <section className={`day-panel ${narrow ? '' : 'dash-card'}`} aria-label={`Tasks on ${longDay(dayKey)}`}>
      <header className="day-panel-head">
        <h2>
          {longDay(dayKey)}
          {planned > 0 && <span className="day-panel-total">{formatDuration(planned)} planned</span>}
        </h2>
        <p className="day-panel-facts" data-testid="day-panel-facts">
          {noTasks ? 'Tasks are hidden' : facts.join(' · ')}
        </p>
        {!narrow && (
          <button type="button" className="button button-ghost button-small" onClick={() => onAdd(dayKey)}>
            <PlusIcon size={14} /> Add task on this day
          </button>
        )}
      </header>
      <div className="day-panel-parts">
        {!hidden.has('date') && (
          <section className="task-section day-panel-part" data-testid="day-panel-dates">
            <h3 className="section-title">
              Important dates <span className="section-count">{dateItems?.length ?? 0}</span>
            </h3>
            {dateItems ? <ul className="plan-list">{markers}</ul> : <p className="day-panel-empty">None on this day.</p>}
          </section>
        )}
        {extras.length > 0 && (
          <section className="task-section day-panel-part" data-testid="day-panel-also">
            <h3 className="section-title">
              Also on this day <span className="section-count">{extras.length}</span>
            </h3>
            <ul className="pa-extra-rows">
              {extras.map((item) => (
                <ExtraRow key={item.id} item={item} onOpen={onOpenItem} />
              ))}
            </ul>
          </section>
        )}
        {noteItems && (
          <section className="task-section day-panel-part" data-testid="day-panel-notes">
            <h3 className="section-title">
              Notes <span className="section-count">{noteItems.length}</span>
            </h3>
            <ul className="plan-list">{noteMarkers}</ul>
          </section>
        )}
        {noTasks ? null : day.tasks.length === 0 ? (
          <div className="day-panel-part day-panel-tasks">
            <TaskSection title="Tasks" tasks={[]} today={today} emptyText="Nothing planned for this day." {...itemProps} />
          </div>
        ) : (
          <>
            {!timedInGrid && (
              <div className="day-panel-part" data-testid="day-panel-timed">
                <TaskSection title="With a time" tasks={timed} today={today} showDate={showDate} emptyText="Nothing at a set time." {...itemProps} />
              </div>
            )}
            <div className="day-panel-part" data-testid="day-panel-anytime">
              <TaskSection title="Any time" tasks={anyTime} today={today} showDate={showDate} emptyText="Nothing without a time." {...itemProps} />
            </div>
          </>
        )}
      </div>
      {day.previews.length > 0 && (
        <section className="task-section">
          <h3 className="section-title">
            Repeats coming up
            <span className="section-count">{day.previews.length}</span>
          </h3>
          <ul className="plan-list preview-list">
            {day.previews.map((p) => (
              <PreviewCard key={p.id} preview={p} />
            ))}
          </ul>
        </section>
      )}
    </section>
  )
}

/** Phones (Step 94, PN1): seven day chips with a dot per item, and the chosen day listed under them. */
function PhoneWeek({ week, days, today, selected, onSelect, dateMap, noteMap, markers, noteMarkers, cardProps, onAdd }) {
  const pick = selected && week.includes(selected) ? selected : week.includes(today) ? today : week[0]
  const count = (key) => days[key].tasks.length + days[key].previews.length + (dateMap[key]?.length ?? 0) + (noteMap[key]?.length ?? 0)
  const day = days[pick]
  const open = day.tasks.filter((t) => isOpen(t)).length
  const planned = dayPlanned(day)
  const empty = count(pick) === 0
  return (
    <div className="pn-week">
      <div className="pn-strip" role="group" aria-label="Choose a day" data-testid="planner-strip">
        {week.map((key) => {
          const n = count(key)
          return (
            <button
              key={key}
              type="button"
              className={`pn-chip ${key === today ? 'is-today' : ''}`}
              aria-pressed={key === pick}
              onClick={() => onSelect(key)}
              data-day={key}
              aria-label={`${longDay(key)}${n ? `, ${n} ${n === 1 ? 'item' : 'items'}` : ', free'}`}
            >
              <span className="pn-chip-day">{fmt(key, { weekday: 'short' })}</span>
              <b>{Number(key.slice(8))}</b>
              <span className="pn-dots" aria-hidden="true">
                {Array.from({ length: Math.min(n, 3) }, (_, i) => (
                  <i key={i} />
                ))}
              </span>
            </button>
          )
        })}
      </div>
      <section className="pn-day" aria-label={longDay(pick)} data-day={pick} data-testid="planner-phone-day">
        <header className="pn-day-head">
          <h2>{longDay(pick)}</h2>
          <span>{[`${open} open`, planned > 0 && `${formatDuration(planned)} planned`].filter(Boolean).join(' · ')}</span>
        </header>
        {empty ? (
          <p className="day-empty">Free</p>
        ) : (
          <ul className="plan-list">
            {markers(pick)}
            {noteMarkers(pick)}
            {day.tasks.map((t) => (
              <PlanCard key={t.id} task={t} {...cardProps} />
            ))}
            {day.previews.map((p) => (
              <PreviewCard key={p.id} preview={p} />
            ))}
          </ul>
        )}
        <button type="button" className="phone-more pn-add" onClick={() => onAdd(pick)}>
          <PlusIcon size={14} /> Add to {fmt(pick, { weekday: 'long' })}
        </button>
      </section>
    </div>
  )
}

export function PlannerView({ tasks, dates = [], bills = [], paychecks = null, travel = null, onOpenItem, onOpenDates, notes = [], onOpenNote, projects, now, initialDate, onAdd, onMove, onReschedule, toolbar, ...itemProps }) {
  const today = todayKey(now)
  // A computer opens on the week's time grid, a phone on its week of chips; a day opened from
  // another page (Home, Agenda, a note) opens as that day on a computer, as its week on a phone.
  const [mode, setMode] = useState(() => (window.matchMedia?.('(max-width: 760px)').matches ? 'week' : initialDate ? 'day' : 'hours'))
  const [anchor, setAnchor] = useState(initialDate ?? today)
  const [filter, setFilter] = useState('all')
  const [selected, setSelected] = useState(null)
  const [dragId, setDragId] = useState(null)
  const [dropKey, setDropKey] = useState(null)
  const narrow = useNarrowScreen()
  // Phones (Step 94, PN1): no time grid; the week is a strip of 7 days with the chosen day under it.
  const oneDay = !narrow && mode === 'day'
  const isMonth = mode === 'month'
  const phoneWeek = narrow && !isMonth

  const { projectsById } = itemProps
  const { active, done } = splitProjects(projects)
  const shownFilter = filter === 'all' || filter === 'none' || projectsById[filter] ? filter : 'all'

  const week = weekDays(anchor)
  const grid = monthGrid(anchor)
  const month = startOfMonth(anchor).slice(0, 7)
  const [from, to] = isMonth ? [grid[0][0], grid.at(-1)[6]] : [week[0], week[6]]
  // The "Show" chips are on a computer only; a phone shows tasks, dates and notes, as before.
  const [chosen, toggleKind] = usePlanHidden()
  const hidden = narrow ? NONE_HIDDEN : chosen
  const taskDays = getPlannerDays(tasks, from, to, today, shownFilter)
  const days = hidden.has('task') ? getPlannerDays([], from, to, today) : taskDays
  const dateMap = hidden.has('date') ? {} : datesByDay(dates, from, to)
  const tripMap = narrow || hidden.has('trip') ? {} : datesByDay(tripDates(travel), from, to)
  const moneyMap = narrow ? {} : moneyByDay({ bills: hidden.has('bill') ? [] : bills, paychecks: hidden.has('payday') ? null : paychecks }, from, to, today)
  const extrasOn = (key) => [...(tripMap[key] ?? []), ...(moneyMap[key] ?? [])]
  const chips = (items) => items.map((item) => <ExtraChip key={item.id} item={item} onOpen={onOpenItem} />)
  const noteMap = notesByDay(notes)
  const noteMarkers = (key) => (noteMap[key] ?? []).map((n) => <NoteMarker key={n.id} note={n} onOpen={onOpenNote} />)
  const markers = (key, chip) => (dateMap[key] ?? []).map((d) => <DateMarker key={d.id} item={d} onOpen={onOpenDates} chip={chip} />)
  const categories = useCategories()
  const catColor = (task) => categories.get(task.category)?.color
  // Month view: dates and trips that last several days run as bars across their days (Step 76).
  const barMap = Object.fromEntries([...new Set([...Object.keys(dateMap), ...Object.keys(tripMap)])].map((key) => [key, [...(dateMap[key] ?? []), ...(tripMap[key] ?? [])]]))
  const weekBars = isMonth ? dateBars(grid, barMap) : []
  const oneDayMarkers = (key) =>
    (dateMap[key] ?? []).filter((d) => !isDateBar(d)).map((d) => <DateMarker key={d.id} item={d} onOpen={onOpenDates} chip />)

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

  const step = (n) => setAnchor((a) => (isMonth ? addMonthsToKey(a, n) : addDays(a, (oneDay ? 1 : 7) * n)))
  const isThisPeriod = isMonth ? today.slice(0, 7) === month : oneDay ? anchor === today : week.includes(today)
  const addDefault = isMonth ? selectedDay : oneDay ? anchor : week.includes(today) ? today : week[0]
  const unit = isMonth ? 'month' : oneDay ? 'day' : 'week'
  const thisLabel = isMonth ? 'This month' : oneDay ? 'Today' : 'This week'
  const cardProps = { today, projectsById, onToggle: itemProps.onToggle, onEdit: itemProps.onEdit, drag }
  const shownKeys = isMonth ? grid.flat().filter((k) => k.startsWith(month)) : oneDay ? [anchor] : week

  const summary = periodSummary(taskDays, shownKeys, today)
  const monthLabel = fmt(`${month}-01`, month.slice(0, 4) === today.slice(0, 4) ? { month: 'long' } : { month: 'long', year: 'numeric' })
  const periodLabel = isMonth ? monthLabel : oneDay ? fmt(anchor, { weekday: 'long' }) : `Week of ${fmt(week[0], { month: 'short', day: 'numeric' })}`

  return (
    <div className={`view is-wide ${narrow ? '' : `pn-desk pa-page pa-cal is-${mode}`}`}>
      {narrow ? (
        <>
          <header className="view-header">
            <div>
              <p className="eyebrow">Planner</p>
              <h1>{isMonth ? fmt(`${month}-01`, { month: 'long', year: 'numeric' }) : oneDay ? longDay(anchor) : weekTitle(week)}</h1>
              <p className="subtitle small planner-hint">{SUBTITLES[mode]}</p>
            </div>
            <button type="button" className="button button-primary fab" onClick={() => onAdd(addDefault)}>
              <PlusIcon size={16} /> <span className="fab-label">Add task</span>
            </button>
          </header>
          <div className="planner-toolbar">
        <div className="view-switch" role="group" aria-label="Planner view">
          {PHONE_MODES.map((m) => (
            <button key={m.id} type="button" aria-pressed={(isMonth ? 'month' : 'week') === m.id} onClick={() => setMode(m.id)}>
              {m.label}
            </button>
          ))}
        </div>
        <div className="planner-nav">
          <button type="button" className="icon-button" onClick={() => step(-1)} aria-label={`Previous ${unit}`}>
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
            {thisLabel}
          </button>
          <button type="button" className="icon-button" onClick={() => step(1)} aria-label={`Next ${unit}`}>
            <ArrowIcon size={18} />
          </button>
        </div>
            {toolbar}
          </div>
        </>
      ) : (
        // Meridian: the period is the title, its counts are the sentence under it; the view switch
        // and the arrows sit beside the title, the filters on their own quiet line.
        <>
          <header className="pa-head pa-cal-head">
            <div className="pa-head-text">
              <p className="pa-crumb">Plan</p>
              <h1 data-testid="planner-title">{isMonth ? fmt(`${month}-01`, { month: 'long', year: 'numeric' }) : oneDay ? longDay(anchor) : weekTitle(week)}</h1>
            </div>
            <div className="view-switch pa-seg" role="group" aria-label="Planner view">
              {MODES.map((m) => (
                <button key={m.id} type="button" aria-pressed={mode === m.id} onClick={() => setMode(m.id)}>
                  {m.label}
                </button>
              ))}
            </div>
            <div className="pa-tools">
              <div className="planner-nav pa-stepper">
                <button type="button" className="icon-button" onClick={() => step(-1)} aria-label={`Previous ${unit}`}>
                  <ArrowIcon dir="left" size={16} />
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
                  {thisLabel}
                </button>
                <button type="button" className="icon-button" onClick={() => step(1)} aria-label={`Next ${unit}`}>
                  <ArrowIcon size={16} />
                </button>
              </div>
              <button type="button" className="button button-primary" onClick={() => onAdd(addDefault)}>
                <PlusIcon size={16} /> Add task
              </button>
            </div>
          </header>
          <div className="pa-cal-bar">
            <p className="pa-sentence" data-testid="planner-summary">
              <span className="planner-summary-label">{periodLabel}</span>:{' '}
              <span data-testid="summary-tasks">{plural(summary.tasks, 'task')}</span>
              {summary.tasks > 0 && (
                <>
                  , <span data-testid="summary-done">{summary.done} done</span>
                </>
              )}
              {summary.overdue > 0 && (
                <>
                  {' · '}
                  <span className="pa-late" data-testid="summary-overdue">
                    {summary.overdue} overdue
                  </span>
                </>
              )}
              {summary.planned > 0 && (
                <>
                  {' · '}
                  <span data-testid="summary-planned">{formatDuration(summary.planned)} planned</span>
                </>
              )}
              {summary.repeats > 0 && (
                <>
                  {' · '}
                  <span data-testid="summary-repeats">{plural(summary.repeats, 'repeat')} coming up</span>
                </>
              )}
            </p>
            <ShowKinds hidden={hidden} onToggle={toggleKind} />
            <div className="pa-cal-filters">
              {toolbar}
              <select className="planner-filter" value={shownFilter} onChange={(e) => setFilter(e.target.value)} aria-label="Show project">
                <option value="all">All projects</option>
                {[...active, ...done].map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                    {p.completed ? ' (completed)' : ''}
                  </option>
                ))}
                <option value="none">No project</option>
              </select>
            </div>
          </div>
        </>
      )}

      {phoneWeek ? (
        <PhoneWeek
          week={week}
          days={days}
          today={today}
          selected={selected}
          onSelect={setSelected}
          dateMap={dateMap}
          noteMap={noteMap}
          markers={markers}
          noteMarkers={noteMarkers}
          cardProps={cardProps}
          onAdd={onAdd}
        />
      ) : oneDay ? (
        <div className="pa-day">
          <div className="pa-daystrip" role="group" aria-label="Choose a day" data-testid="day-strip">
            {week.map((key) => {
              const open = days[key].tasks.filter((t) => isOpen(t)).length
              const marked = dateMap[key]?.length ?? 0
              const extras = extrasOn(key)
              return (
                <button
                  key={key}
                  type="button"
                  className={`pa-daychip ${key === today ? 'is-today' : ''}`}
                  aria-pressed={key === anchor}
                  onClick={() => setAnchor(key)}
                  data-day={key}
                  aria-label={`${longDay(key)}${open ? `, ${plural(open, 'open task')}` : ''}${marked ? `, ${plural(marked, 'important date')}` : ''}${extrasText(extras)}`}
                >
                  <span className="pa-daychip-wd">{fmt(key, { weekday: 'short' })}</span>
                  <b>{Number(key.slice(8))}</b>
                  <span className="pa-daychip-dots" aria-hidden="true">
                    {Array.from({ length: Math.min(open, 3) }, (_, i) => (
                      <i key={i} />
                    ))}
                    {marked > 0 && <i className="is-date" />}
                    {['bill', 'payday', 'trip'].map((kind) => extras.some((x) => x.kind === kind) && <i key={kind} className={`is-${kind}`} />)}
                  </span>
                </button>
              )
            })}
          </div>
          <div className="pa-day-grid">
            <HoursGrid
              dayKeys={[anchor]}
              days={days}
              markers={(key) => [...markers(key, true), ...chips(extrasOn(key))]}
              today={today}
              now={now}
              onToggle={itemProps.onToggle}
              onEdit={itemProps.onEdit}
              onAdd={onAdd}
              onReschedule={onReschedule}
            />
            <DayPanel
              dayKey={anchor}
              day={days[anchor]}
              today={today}
              narrow={false}
              dateItems={dateMap[anchor]}
              markers={markers(anchor)}
              noteItems={noteMap[anchor]}
              noteMarkers={noteMarkers(anchor)}
              onAdd={onAdd}
              itemProps={itemProps}
              extras={extrasOn(anchor)}
              onOpenItem={onOpenItem}
              hidden={hidden}
              timedInGrid
            />
          </div>
        </div>
      ) : mode === 'hours' ? (
        <HoursGrid
          dayKeys={week}
          days={days}
          markers={(key) => [...markers(key, true), ...chips(extrasOn(key))]}
          today={today}
          now={now}
          onToggle={itemProps.onToggle}
          onEdit={itemProps.onEdit}
          onAdd={onAdd}
          onReschedule={onReschedule}
        />
      ) : mode === 'week' ? (
        <div className="week-grid">
          {week.map((key) => {
            const day = days[key]
            const empty = day.tasks.length === 0 && day.previews.length === 0 && !dateMap[key] && extrasOn(key).length === 0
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
                  {markers(key)}
                  {chips(extrasOn(key))}
                  {noteMarkers(key)}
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
        <div className={`planner-month ${narrow ? '' : 'pn-month'}`}>
          <div className={narrow ? 'pn-grid-wrap' : 'bl-card pn-grid-wrap'}>
          <div className="month-grid" role="group" aria-label="Month calendar">
            {week.map((key) => (
              <div key={key} className="month-weekday" aria-hidden="true" style={{ gridRow: 1 }}>
                {fmt(key, { weekday: 'short' })}
              </div>
            ))}
            {grid.map((row, w) =>
              row.map((key, col) => {
                const day = days[key]
                const items = [
                  ...day.tasks.map((t) => ({ id: t.id, task: t })),
                  ...day.previews.map((p) => ({ id: p.id, preview: p })),
                ]
                const extras = extrasOn(key).filter((x) => !(x.kind === 'trip' && isDateBar(x))) // a longer trip is a bar
                const shownExtras = extras.slice(0, Math.max(Math.min(MONTH_EXTRAS, extras.length), MONTH_CELL_LIMIT - items.length))
                const shown = items.slice(0, MONTH_CELL_LIMIT - shownExtras.length)
                const extra = items.length - shown.length + extras.length - shownExtras.length
                const { lanes, bars } = weekBars[w]
                return (
                  <div
                    key={key}
                    className={[
                      'month-cell',
                      key.slice(0, 7) !== month && 'is-outside',
                      key === today && 'is-today',
                      key === selectedDay && 'is-selected',
                      dropKey === key && 'is-drop',
                      col === 6 && 'is-last-col',
                      w === grid.length - 1 && 'is-last-row',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                    style={{ gridRow: w + 2, gridColumn: col + 1, '--lanes': lanes }}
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
                      aria-label={`Show ${longDay(key)}${items.length ? `, ${items.length} ${items.length === 1 ? 'item' : 'items'}` : ''}${
                        dateMap[key] ? `, ${dateMap[key].length} important ${dateMap[key].length === 1 ? 'date' : 'dates'}` : ''
                      }${noteMap[key] ? `, ${noteMap[key].length} ${noteMap[key].length === 1 ? 'note' : 'notes'}` : ''}${extrasText(extrasOn(key))}`}
                      aria-pressed={key === selectedDay}
                    >
                      {Number(key.slice(8))}
                    </button>
                    {noteMap[key] && (
                      <span className="month-note-mark" title={`${noteMap[key].length} ${noteMap[key].length === 1 ? 'note' : 'notes'}`} data-testid="month-note-mark">
                        <NoteIcon size={13} />
                        {noteMap[key].length > 1 && noteMap[key].length}
                      </span>
                    )}
                    {bars
                      .filter((b) => b.key === key)
                      .map((b) => (
                        <button
                          key={b.item.id}
                          type="button"
                          className={`month-bar ${b.item.kind === 'trip' ? 'is-trip' : ''} ${b.cutStart ? 'is-cut-start' : ''} ${b.cutEnd ? 'is-cut-end' : ''}`}
                          style={{ '--span': b.span, '--lane': b.lane }}
                          data-testid={b.item.kind === 'trip' ? 'trip-bar' : 'date-bar'}
                          data-from={key}
                          data-span={b.span}
                          onClick={(e) => {
                            e.stopPropagation()
                            if (b.item.kind === 'trip') onOpenItem?.('trip')
                            else onOpenDates?.()
                          }}
                          title={`${b.item.title}${b.item.category ? ` · ${b.item.category}` : ''}`}
                        >
                          {b.item.kind !== 'trip' && <span aria-hidden="true">★</span>}
                          <span className="month-bar-text">
                            <span className="visually-hidden">{b.item.kind === 'trip' ? 'Trip: ' : 'Important date: '}</span>
                            {b.item.title}
                          </span>
                        </button>
                      ))}
                    <ul className="month-items">
                      {oneDayMarkers(key)}
                      {chips(shownExtras)}
                      {shown.map((item) =>
                        item.task ? (
                          <PlanCard key={item.id} task={item.task} {...cardProps} chip chipColor={catColor(item.task)} />
                        ) : (
                          <PreviewCard key={item.id} preview={item.preview} chip chipColor={catColor(item.preview.task)} />
                        ),
                      )}
                    </ul>
                    {extra > 0 && <span className="month-more">+{extra} more</span>}
                  </div>
                )
              }),
            )}
          </div>
          </div>

          <DayPanel
            dayKey={selectedDay}
            day={days[selectedDay]}
            today={today}
            narrow={narrow}
            dateItems={dateMap[selectedDay]}
            markers={markers(selectedDay)}
            noteItems={noteMap[selectedDay]}
            noteMarkers={noteMarkers(selectedDay)}
            onAdd={onAdd}
            itemProps={itemProps}
            extras={extrasOn(selectedDay)}
            onOpenItem={onOpenItem}
            hidden={hidden}
          />
        </div>
      )}
      {!narrow && <p className="pa-hint planner-hint">{SUBTITLES[mode]}</p>}
    </div>
  )
}
