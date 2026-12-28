// Step 240: the Journal look's own Today and Calendar on a computer, drawn like the first design concepts:
// Today is an open book (the hours on the left page, the list and habits on the right), the month a ring
// binder with the year's months down its side, and the week a spread with the undated tasks as sticky notes.
// Only the drawing is here: every task, habit and date is worked out by the same rules as the other looks.

import { fromDateKey, addDays, daysBetween } from '../lib/dates'
import { formatDuration, formatTime } from '../lib/time'
import { SHOWN_DURATION, layoutDay, ribbonSpan, yourDay } from '../lib/timegrid'
import { describeTarget, habitProgress, habitSquare, isOneTick, tickAmount, tickedToday } from '../lib/habits'
import { routinesForDay } from '../lib/routines'
import { datesByDay, dateStatus } from '../lib/importantDates'
import { moneyByDay, tripDates } from '../lib/planExtras'
import { cellLabel, DAYS } from '../lib/recipes'
import { noteTitle } from '../lib/notes'
import { startOfWeek } from '../lib/planner'
import { formatMoney } from '../lib/money'
import { isOpen } from '../lib/tasks'
import { useCategories } from '../hooks/useCategories'
import { ArrowIcon, PlusIcon } from './Icons'
import { TaskItem, TaskSection } from './TaskItem'
import { RoutineLine } from './TodayHabits'

const fmt = (key, options) => fromDateKey(key).toLocaleDateString(undefined, options)
const plural = (n, word) => `${n} ${n === 1 ? word : `${word}s`}`
const num = (n) => String(Math.round(n * 100) / 100)
const inDays = (n) => (n === 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n} days`)
/** 570 → "9:30": the page's hours say whether it is morning. */
const clock = (m) => `${((Math.floor(m / 60) + 11) % 12) + 1}:${String(m % 60).padStart(2, '0')}`

// ---------- Today ----------

/** The left page: today by the hour, a line for each, with the tasks that have a time. */
function DayHours({ groups, today, now, time, onEdit }) {
  const categories = useCategories()
  const nowMinutes = now.getHours() * 60 + now.getMinutes()
  const day = yourDay(groups, today, nowMinutes)
  const { from, to } = ribbonSpan(day)
  const pos = (m) => `${((m - from) / (to - from)) * 100}%`
  // Tasks at the same time stand side by side.
  const beside = layoutDay(day.items.map((i) => ({ id: i.task.id, start: i.start, end: Math.max(i.end, i.start + SHOWN_DURATION) })))
  const hours = Array.from({ length: (to - from) / 60 }, (_, i) => from / 60 + i)
  return (
    <section className="jb-hours" data-stays aria-label="Today's timeline" data-testid="today-ribbon">
      <p className="jb-hours-note" data-testid="ribbon-stats">
        {[time.planned > 0 && `${formatDuration(time.planned)} planned`, time.done > 0 && `${formatDuration(time.done)} done`, `${formatDuration(Math.max(0, to - Math.max(nowMinutes, from)))} of day left`].filter(Boolean).join(' · ')}
      </p>
      <div className="jb-hours-area" data-whole style={{ '--hours': hours.length }}>
        {hours.map((h) => (
          <span key={h} className="jb-hour" aria-hidden="true">
            {((h + 11) % 12) + 1}
          </span>
        ))}
        <div className="jb-blocks">
          {day.items.map(({ task, start, end, noDuration, state }) => {
            const { col, cols } = beside[task.id]
            return (
              <button
                key={task.id}
                type="button"
                className={`jb-block is-${state}`}
                style={{ '--at': pos(start), '--len': pos(from + Math.max(end - start, 26)), '--col': col, '--cols': cols, '--own': categories.get(task.category)?.color }}
                onClick={() => onEdit(task)}
                aria-label={`${task.title}, ${formatTime(task.time)}, ${noDuration ? 'no duration set' : formatDuration(end - start)}${{ done: ', done', now: ', now', missed: ', time passed' }[state] ?? ''}`}
                data-testid="ribbon-block"
              >
                <span className="jb-block-title">{task.title}</span>
                {cols === 1 && <span className="jb-block-time">{noDuration ? clock(start) : `${clock(start)} to ${clock(end)}`}</span>}
              </button>
            )
          })}
          {nowMinutes >= from && nowMinutes <= to && (
            <div className="jb-now" style={{ '--at': pos(nowMinutes) }} data-testid="ribbon-now">
              <span>
                <i>now, </i>
                {clock(nowMinutes)}
              </span>
            </div>
          )}
        </div>
      </div>
      {day.items.length === 0 && <p className="jb-hours-empty">Give a task a time and it is drawn here.</p>}
    </section>
  )
}

/** Each habit's week as inked squares. Today's is a button, with the same rules as everywhere else. */
export function HabitWeek({ habits, week, today, onLogHabit, onOpenHabits }) {
  return (
    <ul className="jb-habits">
      {habits.map((h) => {
        const p = habitProgress(h, today)
        const add = tickAmount(h, today)
        const on = tickedToday(h, today)
        const unit = h.unit || (h.period === 'week' ? 'this week' : h.period === 'month' ? 'this month' : 'times')
        const said = !week.includes(today) ? describeTarget(h) : isOneTick(h) ? (p.met ? 'Done' : 'To do') : `${num(p.done)} of ${num(p.target)} ${unit}`
        return (
          <li key={h.id}>
            <button type="button" className="jb-habit-name" onClick={onOpenHabits} title="Open Habits">
              {h.name}
            </button>
            <span className="jb-squares">
              {week.map((key) => {
                const sq = habitSquare(h, key, today)
                const cls = `jb-sq is-${sq.state} ${sq.future ? 'is-ahead' : ''}`
                if (key !== today) return <i key={key} className={cls} role="img" aria-label={sq.future ? `${fmt(key, { weekday: 'long' })}: to come` : `${fmt(key, { weekday: 'long' })}: ${sq.amount ? num(sq.amount) : 'nothing'}`} />
                const label = add ? `${on ? 'Take 1 off' : 'Add 1 to'} "${h.name}" for today` : `Open "${h.name}" in Habits`
                return <button key={key} type="button" className={`${cls} is-today`} aria-pressed={on} aria-label={label} title={label} onClick={() => (add ? onLogHabit(h.id, today, add) : onOpenHabits())} data-testid="today-habit" />
              })}
            </span>
            <span className="jb-habit-said">{said}</span>
          </li>
        )
      })}
    </ul>
  )
}

export function JournalToday({ groups, rows, reminders, time, today, now, toolbar, habits, routines, notes = [], onOpenNote, onAdd, onOpenDates, onOpenHabits, onLogHabit, onToggleStep, itemProps }) {
  const { overdue, dueToday, waiting, doneToday } = groups
  const left = overdue.length + dueToday.length
  const active = (habits ?? []).filter((h) => !h.archived)
  const todays = routinesForDay(routines ?? [], today).flatMap((g) => g.routines)
  const mine = notes.filter((n) => n.day === today)
  const late = reminders.filter((d) => dateStatus(d, today).key === 'overdue')
  const coming = reminders.filter((d) => !late.includes(d))
  const week = Array.from({ length: 7 }, (_, i) => addDays(startOfWeek(today), i))
  const yearDay = daysBetween(`${today.slice(0, 4)}-01-01`, today) + 1
  const summary = left ? [`${left} left`, time.planned > time.done && `${formatDuration(time.planned - time.done)} planned`].filter(Boolean).join(', ') : doneToday.length ? 'all done' : ''
  return (
    <>
      <div className="jb-tools">
        {toolbar}
        <button type="button" className="button button-primary" onClick={() => onAdd(today)}>
          <PlusIcon size={16} /> Add task
        </button>
      </div>
      <div className="jb-book">
        <div className="jb-page is-left">
          <header className="jb-title">
            <h1 data-testid="today-headline">{now.toLocaleDateString(undefined, { weekday: 'long' })}</h1>
            <p>{now.toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' })}</p>
          </header>
          <DayHours groups={groups} today={today} now={now} time={time} onEdit={itemProps.onEdit} />
        </div>
        <div className="jb-page is-right is-ruled">
          <section aria-labelledby="today-list-title" data-testid="today-list">
            <div className="jb-head">
              <h2 id="today-list-title">To do</h2>
              <span data-testid="stat-left">{summary}</span>
            </div>
            {late.map((d) => (
              <p key={d.id} className="jb-late" data-testid="today-late-date">
                <b>{d.title}</b> <span>{dateStatus(d, today).label}</span>
                <button type="button" className="text-button" onClick={onOpenDates}>
                  Done or move
                </button>
              </p>
            ))}
            {rows.length === 0 ? (
              <p className="jb-none">No tasks due today.</p>
            ) : (
              <ul className="task-list">
                {rows.map(({ task, group }) => (
                  <TaskItem key={task.id} task={task} group={group} today={today} showDate={group === 'overdue'} {...itemProps} />
                ))}
              </ul>
            )}
            <button type="button" className="jb-add" onClick={() => onAdd(today)}>
              <PlusIcon size={16} /> Add a task for today
            </button>
          </section>
          {active.length + todays.length > 0 && (
            <section aria-label="Today's habits and routines" data-testid="today-habits">
              <div className="jb-head">
                <h2>{active.length ? 'Habits this week' : 'Routines'}</h2>
                <button type="button" className="text-button" onClick={onOpenHabits} aria-label="Open Habits">
                  Habits ›
                </button>
              </div>
              {active.length > 0 && <HabitWeek habits={active} week={week} today={today} onLogHabit={onLogHabit} onOpenHabits={onOpenHabits} />}
              {todays.length > 0 && (
                <ul className="plx-habits plx-routines">
                  {todays.map((r) => (
                    <RoutineLine key={r.id} routine={r} today={today} onToggle={onToggleStep} />
                  ))}
                </ul>
              )}
            </section>
          )}
          {coming.length + mine.length > 0 && (
            <section aria-label="Notes for the day" data-testid="date-strip">
              <div className="jb-head">
                <h2>Notes for the day</h2>
              </div>
              <ul className="jb-notes">
                {coming.map((d) => (
                  <li key={d.id}>
                    <button type="button" onClick={onOpenDates} data-testid="date-chip">
                      {d.title}, {d.date >= today ? inDays(daysBetween(today, d.date)) : dateStatus(d, today).label.toLowerCase()}
                    </button>
                  </li>
                ))}
                {mine.map((n) => (
                  <li key={n.id}>
                    <button type="button" onClick={() => onOpenNote(n.id)}>
                      {noteTitle(n)}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {waiting.length > 0 && <TaskSection title="Waiting on others" tone="waiting" tasks={waiting} today={today} {...itemProps} />}
          <span className="jb-folio" title={`Day ${yearDay} of the year`}>
            {yearDay}
          </span>
        </div>
      </div>
    </>
  )
}

// ---------- The month ----------

/** The gap between the binder's two pages, with its rings. */
export const BinderRings = () => (
  <div className="jb-seam" aria-hidden="true">
    {[0, 1, 2, 3, 4, 5].map((i) => (
      <i key={i} />
    ))}
  </div>
)

/** The top of a month's pages: its name and arrows on the left page, `children` on the right. */
export function MonthHead({ month, onStep, back, sub, children }) {
  return (
    <header className="jb-month-head">
      <div className="jb-month-title">
        <h1 data-testid="planner-summary">
          {fmt(`${month}-01`, { month: 'long' })} <small>{month.slice(0, 4)}</small>
        </h1>
        <div className="jb-arrows">
          {back}
          <button type="button" className="icon-button" onClick={() => onStep(-1)} aria-label="Previous month">
            <ArrowIcon dir="left" size={20} />
          </button>
          <button type="button" className="icon-button" onClick={() => onStep(1)} aria-label="Next month">
            <ArrowIcon size={20} />
          </button>
        </div>
        {sub && <p className="jb-sub">{sub}</p>}
      </div>
      <div className="jb-month-side">{children}</div>
    </header>
  )
}

/** The year's months as tabs down the side of the binder. */
export function MonthTabs({ month, onMonth }) {
  const year = month.slice(0, 4)
  return (
    <nav className="jb-months" aria-label={`Months of ${year}`}>
      {Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`).map((m) => (
        <button key={m} type="button" onClick={() => onMonth(m)} aria-current={m === month ? 'true' : undefined} aria-label={fmt(`${m}-01`, { month: 'long', year: 'numeric' })}>
          {fmt(`${m}-01`, { month: 'short' })}
        </button>
      ))}
    </nav>
  )
}

const COMING_DAYS = 45

/** Under the chosen day: the next dates and trips after it. */
export function ComingAfter({ dates, travel, day, onOpenDates, onOpenItem }) {
  const seen = new Set()
  const next = []
  for (const [key, list] of Object.entries(datesByDay([...dates, ...tripDates(travel)], addDays(day, 1), addDays(day, COMING_DAYS))).sort(([a], [b]) => (a < b ? -1 : 1)))
    for (const d of list)
      if (!seen.has(d.id) && !(d.kind === 'trip' && d.date <= day)) {
        seen.add(d.id)
        next.push({ ...d, key })
      }
  if (!next.length) return null
  return (
    <section className="jb-coming" data-testid="coming-after">
      <h3>Coming after</h3>
      <ul>
        {next.slice(0, 4).map((d) => (
          <li key={d.id}>
            <button type="button" onClick={() => (d.kind === 'trip' ? onOpenItem('trip') : onOpenDates?.())}>
              {d.title}, {fmt(d.key, { month: 'short', day: 'numeric' })}
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

// ---------- The week ----------

/** The weeks around this one as tabs down the left of the book. */
export function WeekTabs({ first, onWeek }) {
  return (
    <nav className="jb-weeks" aria-label="Weeks">
      {[-3, -2, -1, 0, 1, 2, 3].map((n) => {
        const key = addDays(first, n * 7)
        return (
          <button key={key} type="button" onClick={() => onWeek(key)} aria-current={n === 0 ? 'true' : undefined} aria-label={`Week of ${fmt(key, { month: 'long', day: 'numeric' })}`}>
            <small>{fmt(key, { month: 'short' })}</small>
            {Number(key.slice(8))}
          </button>
        )
      })}
    </nav>
  )
}

const STAMP_INKS = ['#8a3b2a', '#6b2f28', '#75571b', '#4f5a2c']
const RANK = { critical: 0, high: 1 }

/** The right page of the week: its most important tasks, its bills, its dinners and its habits. */
export function WeekNotes({ week, today, tasks, bills, recipes, habits, onEdit, onOpenItem, onOpenRecipes, onLogHabit, onOpenHabits }) {
  const matters = tasks
    .filter((t) => isOpen(t) && t.dueDate >= week[0] && t.dueDate <= week[6] && t.priority in RANK)
    .sort((a, b) => RANK[a.priority] - RANK[b.priority] || (a.dueDate < b.dueDate ? -1 : 1))
    .slice(0, 4)
  const due = Object.values(moneyByDay({ bills }, week[0], week[6], today)).flat().filter((x) => x.kind === 'bill')
  const total = due.reduce((n, b) => n + (b.amount ?? 0), 0)
  const byId = new Map((recipes?.items ?? []).map((r) => [r.id, r]))
  const meals = [DAYS[6], ...DAYS.slice(0, 6)].map((d) => ({ ...d, text: recipes?.plan?.[d.id] ? cellLabel(recipes.plan[d.id].dinner, byId) : '' })).filter((d) => d.text)
  const active = (habits ?? []).filter((h) => !h.archived)
  return (
    <div className="jb-page is-right is-squared">
      <section data-testid="week-matters">
        <div className="jb-head">
          <h2>What matters</h2>
        </div>
        {matters.length ? (
          <ol className="jb-matters">
            {matters.map((t) => (
              <li key={t.id}>
                <button type="button" onClick={() => onEdit(t)}>
                  {t.title}
                </button>
              </li>
            ))}
          </ol>
        ) : (
          <p className="jb-none">Tasks you mark High or Critical show here.</p>
        )}
      </section>
      <section data-testid="week-money">
        <div className="jb-head">
          <h2>Money this week</h2>
        </div>
        {due.length ? (
          <div className="jb-stamps">
            {due.slice(0, 3).map((b, i) => (
              <button key={b.id} type="button" className={`jb-stamp ${b.paid ? 'is-paid' : ''}`} style={{ '--ink': STAMP_INKS[i], '--turn': `${[-7, 4, -3][i]}deg` }} onClick={() => onOpenItem('bill')} aria-label={`${b.title}${b.amount == null ? '' : `, ${formatMoney(b.amount)}`}${b.paid ? ', paid' : b.late ? ', late' : ''}`}>
                <b>{b.amount == null ? 'Due' : formatMoney(b.amount, { whole: b.amount >= 100 || Number.isInteger(b.amount) })}</b>
                <span>{b.title}</span>
                {b.paid && <em>paid</em>}
              </button>
            ))}
            <p>
              {plural(due.length, 'bill')},<br />
              <b>{formatMoney(total, { whole: Number.isInteger(total) })} in all</b>
            </p>
          </div>
        ) : (
          <p className="jb-none">No bills this week.</p>
        )}
      </section>
      <section data-testid="week-meals">
        <div className="jb-head">
          <h2>Dinners</h2>
          <button type="button" className="text-button" onClick={onOpenRecipes}>
            Recipes ›
          </button>
        </div>
        {meals.length ? (
          <ul className="jb-meals">
            {meals.map((m) => (
              <li key={m.id}>
                <b>{m.label}</b> {m.text}
              </li>
            ))}
          </ul>
        ) : (
          <p className="jb-none">Nothing in your meal plan yet.</p>
        )}
      </section>
      {active.length > 0 && (
        <section data-testid="week-habits">
          <div className="jb-head">
            <h2>Habits</h2>
            <button type="button" className="text-button" onClick={onOpenHabits} aria-label="Open Habits">
              Habits ›
            </button>
          </div>
          <HabitWeek habits={active} week={week} today={today} onLogHabit={onLogHabit} onOpenHabits={onOpenHabits} />
        </section>
      )}
    </div>
  )
}

const NOTES_SHOWN = 5

/** Tasks with no date, as sticky notes beside the book: drag one onto a day, or press it to open it. */
export function StickyNotes({ tasks, onEdit, dragProps, onMore }) {
  if (!tasks.length) return null
  return (
    <aside className="jb-stickies" aria-label="Tasks with no date" data-testid="sticky-notes">
      <h2>No date yet</h2>
      <p>Drag a note onto a day</p>
      <ul>
        {tasks.slice(0, NOTES_SHOWN).map((t) => (
          <li key={t.id} {...dragProps(t)}>
            <button type="button" onClick={() => onEdit(t)} title={t.title}>
              {t.title}
            </button>
          </li>
        ))}
      </ul>
      {tasks.length > NOTES_SHOWN && (
        <button type="button" className="text-button" onClick={onMore}>
          {tasks.length - NOTES_SHOWN} more on Agenda ›
        </button>
      )}
    </aside>
  )
}
