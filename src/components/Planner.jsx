// The Planner page: a Week view (7 columns), an Hours view (time grid, in
// HoursGrid.jsx) and a Month view (calendar grid).
// Tasks can be dragged to another day in every view. Repeating tasks also show
// faint "preview" copies on the days they will come back. On a computer bills, paydays, dates and
// trips sit beside the tasks (read-only); the "Show" chips hide a kind.

import { useState } from 'react'
import { getPriority, getStatus } from '../lib/constants'
import { addDays, fromDateKey, todayKey } from '../lib/dates'
import { addMonthsToKey, dateBars, getPlannerDays, isDateBar, matchesProject, monthGrid, periodSummary, startOfMonth, weekDays, weekName } from '../lib/planner'
import { datesByDay } from '../lib/importantDates'
import { notesByDay } from '../lib/notes'
import { describeRepeat } from '../lib/repeat'
import { formatDuration, formatTimeShort, plannedTime } from '../lib/time'
import { isOpen } from '../lib/tasks'
import { splitProjects } from '../lib/projects'
import { fitDay, shareRows } from '../lib/fitDay'
import { CALENDAR_KINDS, isMoneyTask, tripDates } from '../lib/planExtras'
import { useCalendarEvents } from './useCalendarEvents'
import { TaskSection } from './TaskItem'
import { ArrowIcon, CheckIcon, NoteIcon, PlusIcon, RepeatIcon } from './Icons'
import { NoteMarker } from './Notes'
import { HoursGrid } from './HoursGrid'
import { ExtraChip, ExtraRow, ShowKinds } from './PlanExtras'
import { useFitRows } from '../hooks/useFitRows'
import { useNarrowScreen } from '../hooks/useNarrowScreen'
import { useJournalLook } from '../lib/journalLook'
import { noDateTasks } from '../lib/upcoming'
import { BinderRings, ComingAfter, MonthHead, MonthTabs, StickyNotes, WeekNotes, WeekTabs } from './JournalBook'
import { useCategories } from '../hooks/useCategories'
import { usePlanHidden } from '../hooks/usePlanHidden'

const DRAG_TYPE = 'application/x-premium-planner-task'
const MONTH_DAY_TOP = 36 // the day's number and the space around it, in px
const MONTH_BAR = 22 // a trip or date that runs across days
const MONTH_MORE = 16 // the "+2 more" line
const MONTH_CELL_LIMIT = 5
const MONTH_EXTRAS = 2 // bills, paydays and trips a month day shows when it also has tasks
const NONE_HIDDEN = new Set()
const column = (day) => day + (day > 3 ? 2 : 1) // the binder's rings stand between Thursday and Friday
const PHONE_DOTS = 3 // a phone's month day: this many dots, then "+2"

const fmt = (key, options) => fromDateKey(key).toLocaleDateString(undefined, options)
const longDay = (key) => fmt(key, { weekday: 'long', month: 'long', day: 'numeric' })

function weekTitle(days) {
  const [first, last] = [days[0], days[6]]
  const sameMonth = first.slice(0, 7) === last.slice(0, 7)
  const start = fmt(first, { month: 'short', day: 'numeric' }) // one year is enough, also over New Year: it has to fit a phone
  // "day + year" alone prints as "2026 (day: 13)" in some browsers, so that case is built by hand.
  const end = sameMonth ? `${Number(last.slice(8))}, ${last.slice(0, 4)}` : fmt(last, { month: 'short', day: 'numeric', year: 'numeric' })
  return `${start} – ${end}`
}

/** What makes a task draggable onto a day. */
const dragging = (task, drag) => ({
  draggable: true,
  onDragStart: (e) => {
    e.dataTransfer.setData(DRAG_TYPE, task.id)
    e.dataTransfer.effectAllowed = 'move'
    drag.setDragId(task.id)
  },
  onDragEnd: () => drag.end(),
})

/** A task card in the Week view (and the small chip in the Month view). `category`: named beside it (the Journal look). */
function PlanCard({ task, today, projectsById, onToggle, onEdit, drag, chip = false, chipColor, category = null }) {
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

  const dragProps = open ? dragging(task, drag) : {}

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
          {task.duration && <span className="plan-time is-length">{formatDuration(task.duration)}</span>}
          {overdue && <span className="is-overdue">Overdue</span>}
          {open && status.showLabel && <span className={`plan-status is-${status.id}`} style={{ color: status.color }}>{status.label}</span>}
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
          {category && (
            <span className="plan-cat" style={{ '--own': category.color }}>
              {category.label}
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

const MODES = [
  { id: 'hours', label: 'Hours' },
  { id: 'week', label: 'Week' },
  { id: 'month', label: 'Month' },
]

const SUBTITLES = {
  week: 'Drag a task to another day to move it. Faint cards are repeats coming up.',
  hours: 'Drag a block to move it; drag its bottom edge to change how long it takes. Click an empty slot to add a task.',
  month: 'Click a day to see it on the right. Drag a task to another day to move it. Task colours show their category.',
}

const plural = (n, word) => `${n} ${n === 1 ? word : `${word}s`}`

/** ", 1 event, 2 bills, 1 payday": what else is on a day, for its button's spoken name. */
const extrasText = (extras) =>
  ['event', 'bill', 'payday', 'trip']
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
/**
 * Step 209: a phone's month day is too narrow for names, so each thing on it is a dot in its colour;
 * tapping the day lists them below. (The day's button already says how many there are.)
 */
function DayDots({ items }) {
  if (!items.length) return null
  // "+1" would take the room of the dot it stands for.
  const shown = items.length === PHONE_DOTS + 1 ? items : items.slice(0, PHONE_DOTS)
  return (
    <span className="month-dots" aria-hidden="true" data-testid="month-dots">
      {shown.map((d) => (
        <i key={d.id} className={d.cls} style={d.color ? { '--dot': d.color } : undefined} />
      ))}
      {items.length > shown.length && <small>+{items.length - shown.length}</small>}
    </span>
  )
}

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
function DayPanel({ foot, journal = false, after = null, dayKey, day, today, narrow, dateItems, markers, noteItems, noteMarkers, onAdd, onAddEvent, itemProps, extras = [], onOpenItem, hidden = NONE_HIDDEN }) {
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
    <section className={`day-panel ${narrow ? 'cal-rest' : 'dash-card'}`} aria-label={`Tasks on ${longDay(dayKey)}`}>
      <header className="day-panel-head">
        <h2 aria-label={journal ? longDay(dayKey) : undefined}>
          {journal ? (
            <>
              {fmt(dayKey, { weekday: 'long' })} <b className="jb-day">{Number(dayKey.slice(8))}</b>
            </>
          ) : (
            longDay(dayKey)
          )}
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
        <button type="button" className="text-button day-panel-event" onClick={() => onAddEvent(dayKey)}>
          <PlusIcon size={13} /> Add event
        </button>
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
        {[
          ['Events and trips', 'day-panel-also', extras],
        ].map(
          ([title, testId, items]) =>
            items.length > 0 && (
              <section key={testId} className="task-section day-panel-part" data-testid={testId}>
                <h3 className="section-title">
                  {title} <span className="section-count">{items.length}</span>
                </h3>
                <ul className="plx-rows">
                  {items.map((item) => (
                    <ExtraRow key={item.id} item={item} onOpen={onOpenItem} />
                  ))}
                </ul>
              </section>
            ),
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
            <div className="day-panel-part" data-testid="day-panel-timed">
              <TaskSection title="With a time" tasks={timed} today={today} showDate={showDate} emptyText="Nothing at a set time." {...itemProps} />
            </div>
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
      {after}
      {foot}
    </section>
  )
}

/** One day on the phone's calendar: dates, bills, paydays and trips first, then its tasks. */
function PhoneDay({ dayKey, day, markers, noteMarkers, extras, cardProps, onOpenItem, onAdd = null }) {
  const planned = dayPlanned(day)
  const list = [markers(dayKey), noteMarkers(dayKey), extras(dayKey).map((item) => <ExtraRow key={item.id} item={item} onOpen={onOpenItem} />)].flat()
  const empty = !list.length && !day.tasks.length && !day.previews.length
  return (
    <section className="pn-day" aria-label={longDay(dayKey)} data-day={dayKey} data-testid={onAdd ? 'planner-phone-day' : 'planner-phone-later'}>
      <header className="pn-day-head">
        <h2>{longDay(dayKey)}</h2>
        {planned > 0 && <span>{formatDuration(planned)} planned</span>}
      </header>
      {empty ? (
        <p className="day-empty">Free</p>
      ) : (
        <ul className="plan-list">
          {list}
          {day.tasks.map((t) => (
            <PlanCard key={t.id} task={t} {...cardProps} />
          ))}
          {day.previews.map((p) => (
            <PreviewCard key={p.id} preview={p} />
          ))}
        </ul>
      )}
      {onAdd && (
        <button type="button" className="phone-more pn-add" onClick={() => onAdd(dayKey)}>
          <PlusIcon size={14} /> Add to {fmt(dayKey, { weekday: 'long' })}
        </button>
      )}
    </section>
  )
}

/** Phones: seven days with a dot per item; the chosen day is listed under them, then the rest of that week (Step 206). */
function PhoneWeek({ week, days, today, selected, onSelect, dateMap, noteMap, onAdd, foot, ...dayProps }) {
  const pick = selected && week.includes(selected) ? selected : week.includes(today) ? today : week[0]
  const count = (key) => days[key].tasks.length + days[key].previews.length + (dateMap[key]?.length ?? 0) + (noteMap[key]?.length ?? 0) + dayProps.extras(key).length
  const later = week.filter((key) => key > pick && count(key) > 0)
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
              <span className="pn-chip-day">{fmt(key, { weekday: 'narrow' })}</span>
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
      <div className="cal-rest">
        <PhoneDay dayKey={pick} day={days[pick]} onAdd={onAdd} {...dayProps} />
        {later.map((key) => (
          <PhoneDay key={key} dayKey={key} day={days[key]} {...dayProps} />
        ))}
        {foot}
      </div>
    </div>
  )
}

/** The Calendar's Schedule side. The view, the day it is on and the project filter are held by CalendarView. */
export function PlannerView({ tasks, categoryFilter = 'all', dates = [], bills = [], paychecks = null, travel = null, onOpenItem: openPage, calendar = null, calendarActions, startAdding = false, onOpenDates, notes = [], onOpenNote, projects, now, google, mode, onMode: setMode, anchor, onAnchor: setAnchor, filter, onFilter: setFilter, switcher, onAdd, onMove, onReschedule, toolbar, habits, recipes, onLogHabit, onOpenPage, ...itemProps }) {
  const today = todayKey(now)
  const [selected, setSelected] = useState(null)
  const [dragId, setDragId] = useState(null)
  const [dropKey, setDropKey] = useState(null)
  const narrow = useNarrowScreen()
  const journal = useJournalLook().shown // Step 240: a ring binder for the month and an open book for the week
  // Phones (Step 94, PN1): no Hours view; the week is a strip of 7 days with the chosen day under it.
  const oneDay = false
  const isMonth = mode === 'month'
  const phoneWeek = narrow && !isMonth

  const { projectsById } = itemProps
  const { active, done } = splitProjects(projects)
  const shownFilter = filter === 'all' || filter === 'none' || projectsById[filter] ? filter : 'all'

  const week = weekDays(anchor)
  const grid = monthGrid(anchor)
  const month = startOfMonth(anchor).slice(0, 7)
  const [from, to] = isMonth ? [grid[0][0], grid.at(-1)[6]] : [week[0], week[6]]
  // The "Show" chips are on a computer only; a phone shows every kind.
  const [chosen, toggleKind] = usePlanHidden()
  const hidden = narrow ? NONE_HIDDEN : chosen
  const categories = useCategories()
  // Whatever is about money is on the Finances side (Step 234), unless you filter by a money category: then you asked for it.
  const asked = categoryFilter !== 'all' && isMoneyTask({ title: '', category: categoryFilter }, categories.get(categoryFilter)?.label)
  const shownTasks = asked ? tasks : tasks.filter((t) => !isMoneyTask(t, categories.get(t.category)?.label))
  const taskDays = getPlannerDays(shownTasks, from, to, today, shownFilter)
  const days = hidden.has('task') ? getPlannerDays([], from, to, today) : taskDays
  const dateMap = hidden.has('date') ? {} : datesByDay(dates, from, to)
  const tripMap = hidden.has('trip') ? {} : datesByDay(tripDates(travel), from, to)
  // Month view: the day shown in the panel beside the calendar.
  const selectedDay =
    selected && selected.slice(0, 7) === month ? selected : today.slice(0, 7) === month ? today : `${month}-01`
  const addDefault = isMonth ? selectedDay : oneDay ? anchor : week.includes(today) ? today : week[0]
  // Steps 219, 232: your events and Google's.
  const events = useCalendarEvents({ google, calendar, actions: calendarActions, have: { bills, paychecks, dates }, today, month, from, to, addDay: addDefault, startAdding })
  const onOpenItem = (kind, item) => (kind === 'event' ? events.open(item) : openPage(kind))
  const extrasOn = (key) => [...(tripMap[key] ?? []), ...(hidden.has('event') ? [] : events.on(key))].filter((x) => !x.money)
  const chips = (items) => items.map((item) => <ExtraChip key={item.id} item={item} onOpen={onOpenItem} />)
  const noteMap = notesByDay(notes)
  const noteMarkers = (key) => (noteMap[key] ?? []).map((n) => <NoteMarker key={n.id} note={n} onOpen={onOpenNote} />)
  const markers = (key, chip) => (dateMap[key] ?? []).map((d) => <DateMarker key={d.id} item={d} onOpen={onOpenDates} chip={chip} />)
  const catColor = (task) => categories.get(task.category)?.color
  // Month view: dates and trips that last several days run as bars across their days (Step 76).
  const barMap = Object.fromEntries([...new Set([...Object.keys(dateMap), ...Object.keys(tripMap)])].map((key) => [key, [...(dateMap[key] ?? []), ...(tripMap[key] ?? [])]]))
  const weekBars = isMonth ? dateBars(grid, barMap) : []
  const oneDayMarkers = (key) =>
    (dateMap[key] ?? []).filter((d) => !isDateBar(d))

  const [gridRef, dayHeight] = useFitRows('.month-cell', grid.length, journal)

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
  const unit = isMonth ? 'month' : oneDay ? 'day' : 'week'
  const thisLabel = isMonth ? 'This month' : oneDay ? 'Today' : 'This week'
  const cardProps = { today, projectsById, onToggle: itemProps.onToggle, onEdit: itemProps.onEdit, drag }
  const shownKeys = isMonth ? grid.flat().filter((k) => k.startsWith(month)) : oneDay ? [anchor] : week

  const summary = periodSummary(taskDays, shownKeys, today)
  const monthLabel = fmt(`${month}-01`, month.slice(0, 4) === today.slice(0, 4) ? { month: 'long' } : { month: 'long', year: 'numeric' })
  const periodLabel = isMonth ? monthLabel : `Week of ${fmt(week[0], { month: 'short', day: 'numeric' })}`

  const thisButton = !isThisPeriod && (
    <button
      type="button"
      className="text-button"
      onClick={() => {
        setAnchor(today)
        setSelected(null)
      }}
    >
      {thisLabel}
    </button>
  )
  const projectPicker = (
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
  )
  const showKinds = !narrow && <ShowKinds hidden={hidden} onToggle={toggleKind} kinds={CALENDAR_KINDS.filter((k) => !['bill', 'payday'].includes(k.id) && (events.any || k.id !== 'event'))} />
  const facts = (
    <>
      <span data-testid="summary-tasks">{plural(summary.tasks, 'task')}</span>
      {summary.tasks > 0 && <span data-testid="summary-done">{summary.done} done</span>}
      {summary.overdue > 0 && (
        <span className="tone-danger" data-testid="summary-overdue">
          {summary.overdue} overdue
        </span>
      )}
      {summary.planned > 0 && <span data-testid="summary-planned">{formatDuration(summary.planned)} planned</span>}
    </>
  )

  const hoursGrid = () => (
    <HoursGrid
      dayKeys={oneDay ? [anchor] : week}
      days={days}
      markers={(key) => [...markers(key, true), ...chips(extrasOn(key))]}
      today={today}
      now={now}
      onToggle={itemProps.onToggle}
      onEdit={itemProps.onEdit}
      onAdd={onAdd}
      onReschedule={onReschedule}
      book={Boolean(journal)}
    />
  )
  const weekGrid = () => (
    <div className="week-grid">
      {week.map((key) => {
        const day = days[key]
        const empty = day.tasks.length === 0 && day.previews.length === 0 && !dateMap[key] && extrasOn(key).length === 0
        return (
          <section
            key={key}
            data-stays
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
              {noteMarkers(key)}
              {chips(extrasOn(key))}
              {day.tasks.map((t) => (
                <PlanCard key={t.id} task={t} {...cardProps} category={journal ? categories.get(t.category) : null} />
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
  )
  const monthPages = () => (
    <div className={`planner-month ${narrow ? '' : 'pn-month'}`}>
      <div className={narrow ? 'pn-grid-wrap' : 'bl-card pn-grid-wrap'}>
      <div className="month-grid" role="group" aria-label="Month calendar" ref={gridRef} style={{ '--weeks': grid.length }}>
        {week.map((key, i) => (
          <div key={key} className="month-weekday" aria-hidden="true" style={{ gridRow: 1, gridColumn: journal ? column(i) : undefined }}>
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
            const { bars } = weekBars[w]
            // The room its bars take: on a phone the whole week leaves the same, so its dots stay in line.
            const lanes = narrow ? weekBars[w].lanes : Math.max(0, ...bars.filter((b) => b.col <= col && col < b.col + b.span).map((b) => b.lane + 1))
            // On one page (a computer), a day shows as many as its height allows; elsewhere, up to 5.
            const oneDates = oneDayMarkers(key)
            const count = oneDates.length + extras.length + items.length
            const room = dayHeight - MONTH_DAY_TOP - lanes * MONTH_BAR
            const fit = dayHeight && !narrow ? fitDay(room, count) : null
            const share = fit && shareRows(fit.shown, oneDates.length, extras.length, items.length)
            const shownExtras = extras.slice(0, share ? share.extras : Math.max(Math.min(MONTH_EXTRAS, extras.length), MONTH_CELL_LIMIT - items.length))
            const shown = items.slice(0, share ? share.tasks : MONTH_CELL_LIMIT - shownExtras.length)
            const extra = share ? count - fit.shown : items.length - shown.length + extras.length - shownExtras.length
            const dots = narrow
              ? [
                  ...(dateMap[key] ?? []).filter((d) => !isDateBar(d)).map((d) => ({ id: d.id, cls: 'is-date' })),
                  ...extras.map((x) => ({ id: x.id, cls: `is-${x.kind}`, color: x.color })),
                  ...day.tasks.map((t) => ({ id: t.id, cls: t.completed ? 'is-done' : isOpen(t) && key < today ? 'is-overdue' : '', color: catColor(t) ?? getPriority(t.priority).color })),
                  ...day.previews.map((p) => ({ id: p.id, cls: 'is-preview', color: catColor(p.task) ?? getPriority(p.task.priority).color })),
                  ...(noteMap[key] ?? []).map((n) => ({ id: n.id, cls: 'is-note' })),
                ]
              : []
            return (
              <div
                key={key}
                className={[
                  'month-cell',
                  key.slice(0, 7) !== month && 'is-outside',
                  key === today && 'is-today',
                  key === selectedDay && 'is-selected',
                  dropKey === key && 'is-drop',
                  fit && !fit.roomy && 'is-tight',
                  fit && !fit.shown && room < MONTH_MORE && 'is-full', // "+2 more" goes beside the day's number
                  col === 6 && 'is-last-col',
                  w === grid.length - 1 && 'is-last-row',
                ]
                  .filter(Boolean)
                  .join(' ')}
                style={{ gridRow: w + 2, gridColumn: journal ? column(col) : col + 1, '--lanes': lanes }}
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
                {!narrow && noteMap[key] && (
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
                      style={{ '--span': b.span, '--lane': b.lane, '--over': Math.min(Math.max(col + b.span - 4, 0), b.span), '--ring': col < 4 && col + b.span > 4 ? 1 : 0 }}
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
                {narrow ? (
                  <DayDots items={dots} />
                ) : (
                <ul className="month-items">
                  {oneDates.slice(0, share?.dates).map((d) => (
                    <DateMarker key={d.id} item={d} onOpen={onOpenDates} chip />
                  ))}
                  {chips(shownExtras)}
                  {shown.map((item) =>
                    item.task ? (
                      <PlanCard key={item.id} task={item.task} {...cardProps} chip chipColor={catColor(item.task)} />
                    ) : (
                      <PreviewCard key={item.id} preview={item.preview} chip chipColor={catColor(item.preview.task)} />
                    ),
                  )}
                </ul>
                )}
                {!narrow && extra > 0 && <span className="month-more">+{extra} more</span>}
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
        onAddEvent={events.addOn}
        itemProps={itemProps}
        extras={extrasOn(selectedDay)}
        onOpenItem={onOpenItem}
        hidden={hidden}
        journal={journal}
        after={journal && <ComingAfter dates={hidden.has('date') ? [] : dates} travel={hidden.has('trip') ? null : travel} day={selectedDay} onOpenDates={onOpenDates} onOpenItem={onOpenItem} />}
        foot={narrow && events.button}
      />
    </div>
  )

  if (journal) {
    const weekHead = (
      <header className="jb-title jb-week-head">
        <h1 data-testid="planner-summary">{weekName(week[0], today)}</h1>
        <p>{weekTitle(week)}</p>
        <div className="jb-arrows">
          {thisButton}
          <button type="button" className="icon-button" onClick={() => step(-1)} aria-label="Previous week">
            <ArrowIcon dir="left" size={20} />
          </button>
          <button type="button" className="icon-button" onClick={() => step(1)} aria-label="Next week">
            <ArrowIcon size={20} />
          </button>
        </div>
      </header>
    )
    const mine = shownTasks.filter((t) => matchesProject(t, shownFilter))
    return (
      <div className="view is-wide pn-desk">
        <div className="jb-tools">
          {events.button}
          {toolbar}
          {projectPicker}
          <button type="button" className="button button-primary" onClick={() => onAdd(addDefault)}>
            <PlusIcon size={16} /> Add task
          </button>
        </div>
        {isMonth ? (
          <div className="jb-binder">
            <BinderRings />
            <MonthHead month={month} onStep={step} back={thisButton} sub={facts}>
              {switcher}
              {showKinds}
            </MonthHead>
            {monthPages()}
            <MonthTabs
              month={month}
              onMonth={(m) => {
                setAnchor(m === today.slice(0, 7) ? today : `${m}-01`)
                setSelected(null)
              }}
            />
          </div>
        ) : mode === 'week' ? (
          <div className="jb-week">
            <WeekTabs first={week[0]} onWeek={(key) => setAnchor(week.includes(today) && key === week[0] ? today : key)} />
            <div className="jb-cover">
              <div className="jb-page is-left">
                {weekHead}
                <div className="jb-week-line">
                  <span className="jb-sub">{facts}</span>
                  {showKinds}
                </div>
                {weekGrid()}
              </div>
              <WeekNotes
                week={week}
                today={today}
                tasks={mine}
                bills={bills}
                recipes={recipes}
                habits={habits}
                onEdit={itemProps.onEdit}
                onOpenItem={openPage}
                onOpenRecipes={() => onOpenPage('recipes')}
                onLogHabit={onLogHabit}
                onOpenHabits={() => onOpenPage('habits')}
              />
            </div>
            <StickyNotes tasks={hidden.has('task') ? [] : noDateTasks(mine)} onEdit={itemProps.onEdit} dragProps={(t) => dragging(t, drag)} onMore={() => onOpenPage('upcoming')} />
          </div>
        ) : (
          <div className="jb-sheet" data-fits>
            {weekHead}
            <div className="jb-week-line">
              <span className="jb-sub">{facts}</span>
              {showKinds}
            </div>
            {hoursGrid()}
          </div>
        )}
        {events.form}
      </div>
    )
  }

  return (
    <div className={`view is-wide ${narrow ? '' : 'pn-desk'}`}>
      {narrow ? (
        <>
          {switcher}
          <header className="view-header keeps-title pn-phone-head">
            <button type="button" className="icon-button" onClick={() => step(-1)} aria-label={`Previous ${unit}`}>
              <ArrowIcon dir="left" size={18} />
            </button>
            <h1>{isMonth ? fmt(`${month}-01`, { month: 'long', year: 'numeric' }) : weekTitle(week)}</h1>
            <button type="button" className="icon-button" onClick={() => step(1)} aria-label={`Next ${unit}`}>
              <ArrowIcon size={18} />
            </button>
            {!isThisPeriod && (
              <button
                type="button"
                className="text-button"
                onClick={() => {
                  setAnchor(today)
                  setSelected(null)
                }}
              >
                {thisLabel}
              </button>
            )}
          </header>
          <div className="phone-line">
            <div className="view-switch" role="group" aria-label="Planner view">
              {MODES.filter((m) => m.id !== 'hours').map((m) => (
                <button key={m.id} type="button" aria-pressed={mode === m.id} onClick={() => setMode(m.id)}>
                  {m.label}
                </button>
              ))}
            </div>
            {toolbar}
          </div>
        </>
      ) : (
        // Step 171 (PN1): the shared page header; the counts are the headline.
        <header className="page-head nw-head pn-head">
          <div>
            <p className="nw-eyebrow">Planner · {MODES.find((m) => m.id === mode)?.label}</p>
            <h1 data-testid="planner-summary">
              <span className="planner-summary-label">{periodLabel}</span>:{' '}
              <span data-testid="summary-tasks">{plural(summary.tasks, 'task')}</span>
              {summary.tasks > 0 && (
                <>
                  , <span data-testid="summary-done">{summary.done} done</span>
                </>
              )}
            </h1>
            <span className="nw-updated pn-sub">
              {summary.overdue > 0 && (
                <span className="tone-danger" data-testid="summary-overdue">
                  {summary.overdue} overdue
                </span>
              )}
              {summary.planned > 0 && <span data-testid="summary-planned">{formatDuration(summary.planned)} planned</span>}
              {summary.repeats > 0 && <span data-testid="summary-repeats">{plural(summary.repeats, 'repeat')} coming up</span>}
            </span>
          </div>
          <div className="page-tools nw-head-right pn-tools">
        <div className="view-switch" role="group" aria-label="Planner view">
          {MODES.filter((m) => !narrow || m.id !== 'hours').map((m) => (
            <button key={m.id} type="button" aria-pressed={mode === m.id} onClick={() => setMode(m.id)}>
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
            {projectPicker}
            <button type="button" className="button button-primary" onClick={() => onAdd(addDefault)}>
              <PlusIcon size={16} /> Add task
            </button>
          </div>
        </header>
      )}
      {!narrow && (
        <div className="plx-calbar">
          {switcher}
          {showKinds}
          {events.button}
          <span className="planner-hint">{SUBTITLES[mode]}</span>
        </div>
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
          extras={extrasOn}
          onOpenItem={onOpenItem}
          cardProps={cardProps}
          onAdd={onAdd}
          foot={events.button}
        />
      ) : mode === 'hours' ? (
        hoursGrid()
      ) : mode === 'week' ? (
        weekGrid()
      ) : (
        monthPages()
      )}
      {events.form}
    </div>
  )
}
