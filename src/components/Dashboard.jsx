// The Dashboard: the page the app opens on. Greeting + today's tasks at the top,
// then an overview: overdue alert, stats, bills, this week, projects, waiting.

import { layoutOf } from '../lib/dashLayout'
import { DashEditBar, DashTiles } from './DashTiles'
import { createContext, useContext, useState } from 'react'
import { formatDueLabel, formatLongDate, fromDateKey, greetingFor, todayKey } from '../lib/dates'
import { countCompletedThisWeek, getTodayGroups } from '../lib/tasks'
import { clockKey, completedPerDay, streak, todayAgenda, upNext, waitingTasks, weekSummary } from '../lib/dashboard'
import { formatDuration, formatTime, formatTimeRange, plannedTime } from '../lib/time'
import { projectProgress, splitProjects } from '../lib/projects'
import { TaskItem } from './TaskItem'
import { HabitsSummaryCard } from './Habits'
import { BudgetSummary } from './Budget'
import { FinanceSummary, MoneyInsights } from './Finance'
import { formatMoney } from '../lib/money'
import { billsComingUp, billsThisMonth, totalOf } from '../lib/bills'
import { dateStatus, nextDates } from '../lib/importantDates'
import { healthSummary, isRestDay, plannedWorkout } from '../lib/health'
import { HealthFacts } from './Health'
import { NextTripCard } from './Travel'
import { nextTrip } from '../lib/travel'
import { ArrowIcon, ClockIcon, PencilIcon, PlusIcon, RepeatIcon } from './Icons'
import { Modal } from './Modal'
import { useFolds } from '../hooks/useFolds'
import { addMonths, budgetMonth } from '../lib/budget'
import { adviceForDay, netWorthStatement, recentMonths } from '../lib/dashMoney'
import { AccountsCard, CashFlowCard, IncomeSpendingCard, PeriodSelect, SpendingCard } from './DashMoney'
import { AdviserNote, Agenda, BillsHeadline, BillsTable, GoalsList, IncomeHeadline, NetWorthHeadline, ProfitLoss, SpendingHeadline, Statement, WhereItWent } from './DashHeadline'
import { useCategories } from '../hooks/useCategories'

const fmt = (key, options) => fromDateKey(key).toLocaleDateString(undefined, options)
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`

// Phone only: choose which sections Home shows ("Edit Home" at the bottom).
// The choice is remembered on this device. The computer always shows every section.
const HIDDEN_KEY = 'premium-planner:dashboard-hidden'
const HIDDEN_AT_FIRST = ['Your stats', 'Budget', 'Other Financials', 'Money insights', 'Habits & routines', 'Projects', 'Waiting on others']
const SECTIONS = ['Today', 'Your stats', 'Bills & payments', 'Important dates', 'Health', 'Next trip', 'Budget', 'Other Financials', 'Money insights', 'This week', 'Habits & routines', 'Projects', 'Waiting on others']
// The sections before the app remembered which ones it had shown (a newer one starts hidden on a phone).
const OLDER_SECTIONS = SECTIONS.filter((s) => s !== 'Money insights' && s !== 'Important dates')
const HiddenContext = createContext(null)

function Card({ title, action, period, className = '', children, label, testId }) {
  const hidden = useContext(HiddenContext)
  if (title && hidden?.isFolded(title)) return null
  const desk = hidden && !hidden.narrow // on a computer the link sits at the bottom of the card
  const corner = desk ? period : action
  return (
    <section className={`dash-card ${className}`} aria-label={label ?? title} data-testid={testId}>
      {(title || corner) && (
        <header className="dash-card-head">
          {title && <h2>{title}</h2>}
          {corner}
        </header>
      )}
      {/* On a computer the content sits in its own box, so it can scroll when the tile has a set height. */}
      {desk ? <div className="dash-card-body">{children}</div> : children}
      {desk && action && <footer className="dash-card-foot">{action}</footer>}
    </section>
  )
}

/** Phone only: on/off switches for each Home section. */
function EditHomeDialog({ hidden, onClose }) {
  return (
    <Modal title="Edit Home" onClose={onClose} labelledBy="edit-home-title">
      <p className="modal-message">Choose which sections show on Home. Everything stays on its own page either way.</p>
      <ul className="switch-list">
        {SECTIONS.map((name) => (
          <li key={name}>
            <label className="switch-row">
              <span>{name}</span>
              <input type="checkbox" role="switch" className="switch" checked={!hidden.isFolded(name)} onChange={() => hidden.toggle(name)} />
            </label>
          </li>
        ))}
      </ul>
      <div className="modal-actions">
        <button type="button" className="button button-primary" onClick={onClose}>
          Done
        </button>
      </div>
    </Modal>
  )
}

function LinkButton({ onClick, children }) {
  return (
    <button type="button" className="dash-link" onClick={onClick}>
      {children} <ArrowIcon size={14} />
    </button>
  )
}

/** Small column chart: tasks completed per day. One series, so no legend; hover or focus a day for its value. */
export function CompletionChart({ days, today }) {
  const [active, setActive] = useState(null)
  const max = Math.max(1, ...days.map((d) => d.count))
  const total = days.reduce((n, d) => n + d.count, 0)
  const label = (d) => `${d.key === today ? 'Today' : fmt(d.key, { weekday: 'short', month: 'short', day: 'numeric' })}: ${plural(d.count, 'task')} done`
  return (
    <figure className="chart">
      <figcaption className="chart-title">
        Completed per day, last 14 days <span className="chart-total">{total} total</span>
      </figcaption>
      <div className="chart-plot" onMouseLeave={() => setActive(null)}>
        <span className="chart-max" aria-hidden="true">
          {max}
        </span>
        <div className="chart-gridline" aria-hidden="true" />
        <div className="chart-cols" aria-hidden="true">
          {days.map((d, i) => (
            <div
              key={d.key}
              className={`chart-col ${active === i ? 'is-active' : ''}`}
              onMouseEnter={() => setActive(i)}
            >
              <div
                className={`chart-bar ${d.count === 0 ? 'is-zero' : ''} ${d.key === today ? 'is-today' : ''}`}
                style={{ height: d.count === 0 ? '2px' : `${(d.count / max) * 100}%` }}
              />
              {active === i && <div className="chart-tip">{label(d)}</div>}
            </div>
          ))}
        </div>
      </div>
      <div className="chart-axis" aria-hidden="true">
        <span>{fmt(days[0].key, { month: 'short', day: 'numeric' })}</span>
        <span>Today</span>
      </div>
      <table className="visually-hidden">
        <caption>Tasks completed per day, last 14 days</caption>
        <tbody>
          {days.map((d) => (
            <tr key={d.key}>
              <th scope="row">{d.key === today ? 'Today' : fmt(d.key, { weekday: 'short', month: 'short', day: 'numeric' })}</th>
              <td>{d.count}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  )
}

export function DashboardView({
  tasks,
  projects,
  habits = [],
  bills: billList = [],
  dates = [],
  health = null,
  travel = null,
  budget,
  routines = [],
  onLogHabit,
  name,
  now,
  onAdd,
  onNavigate,
  onOpenDay,
  onGoToSettings,
  dashboard = null,
  onDashboard,
  ...itemProps
}) {
  const [editingDash, setEditingDash] = useState(false)
  const today = todayKey(now)
  const { overdue, dueToday, waiting, doneToday } = getTodayGroups(tasks, today)
  const remaining = overdue.length + dueToday.length
  const total = remaining + doneToday.length
  const pct = total === 0 ? 0 : Math.round((doneToday.length / total) * 100)
  const time = plannedTime([...overdue, ...dueToday, ...waiting, ...doneToday])
  const next = upNext(tasks, today, clockKey(now))
  const week = weekSummary(tasks, today)
  const bills = billsComingUp(billList, today)
  const waitingList = waitingTasks(tasks)
  const perDay = completedPerDay(tasks, today)
  const streakDays = streak(tasks, today)
  const doneThisWeek = countCompletedThisWeek(tasks, today)
  const activeProjects = splitProjects(projects).active
  const { onEdit, onToggle } = itemProps
  const categories = useCategories()
  const hidden = useFolds(HIDDEN_KEY, HIDDEN_AT_FIRST, { all: SECTIONS, older: OLDER_SECTIONS })
  const [editingHome, setEditingHome] = useState(false)
  const [flowOffset, setFlowOffset] = useState(0) // 0 = this month, -1 = last month
  const [spendOffset, setSpendOffset] = useState(0)
  const thisMonth = today.slice(0, 7)

  const todayCard = (
    <Card title="Today" action={<LinkButton onClick={() => onNavigate('today')}>Open Today</LinkButton>} className="dash-today">
      {next && (
        <p className="up-next">
          <ClockIcon size={16} />
          <span className="up-next-label">{next.now ? 'Now' : 'Up next'}</span>
          <span className="up-next-time">
            {next.now ? formatTimeRange(next.task.time, next.task.duration) : formatTime(next.task.time)}
          </span>
          <button type="button" className="up-next-title" onClick={() => onEdit(next.task)}>
            {next.task.title}
          </button>
        </p>
      )}
      {total > 0 && (
        <div className="dash-progress" aria-label={`${pct}% of today's tasks done`}>
          <div className="progress-text">
            <span>
              {doneToday.length} of {total} done
            </span>
            {time.planned > 0 && (
              <span>
                {formatDuration(time.planned)} planned · {formatDuration(time.done)} done
              </span>
            )}
          </div>
          <div className="progress-track">
            <div className="progress-fill" style={{ width: `${pct}%` }} />
          </div>
        </div>
      )}
      {dueToday.length + doneToday.length > 0 ? (
        <ul className="task-list">
          {[...dueToday, ...doneToday].map((t) => (
            <TaskItem key={t.id} task={t} today={today} showDate={false} {...itemProps} />
          ))}
        </ul>
      ) : (
        <p className="dash-empty">
          {remaining > 0 ? 'Nothing else due today, just the overdue tasks above.' : 'No tasks due today.'}
        </p>
      )}
    </Card>
  )

  const statsCard = (
    <Card title="Your stats" className="dash-stats">
      <div className="stat-row">
        <div className="stat">
          <span className="stat-value">{doneThisWeek}</span>
          <span className="stat-label">done in the last 7 days</span>
        </div>
        <div className="stat">
          <span className="stat-value">{streakDays}</span>
          <span className="stat-label">{streakDays === 1 ? 'day streak' : 'days streak'}</span>
        </div>
      </div>
      <CompletionChart days={perDay} today={today} />
    </Card>
  )

  const billsCard = (
    <Card
      title="Bills & payments"
      label="Bills and payments, next 14 days"
      action={<LinkButton onClick={() => onNavigate('bills')}>Open Bills</LinkButton>}
    >
      <p className="dash-sub" data-testid="bills-total">
        {bills.length === 0
          ? 'Bills due in the next 14 days'
          : `${formatMoney(totalOf(bills))} due in the next 14 days`}
        {bills.some((b) => b.amount == null) && bills.some((b) => b.amount != null) && ' (some have no amount)'}
      </p>
      {bills.length === 0 ? (
        <p className="dash-empty">No bills due in the next 14 days.</p>
      ) : (
        <ul className="dash-list">
          {bills.slice(0, 6).map((b) => (
            <li key={b.id} className={`dash-row ${b.preview ? 'is-preview' : ''}`} data-testid="bill">
              <span className={`dash-date ${!b.preview && b.date < today ? 'is-overdue' : ''}`}>
                {formatDueLabel(b.date, today)}
              </span>
              {b.preview ? (
                <span className="dash-title" title="A repeat coming up">
                  <RepeatIcon size={12} /> {b.bill.name}
                </span>
              ) : (
                <button type="button" className="dash-title" onClick={() => onNavigate('bills')}>
                  {b.bill.name}
                </button>
              )}
              {b.amount != null && <span className="dash-amount">{formatMoney(b.amount)}</span>}
            </li>
          ))}
          {bills.length > 6 && <li className="dash-more">+{bills.length - 6} more</li>}
        </ul>
      )}
    </Card>
  )

  const comingDates = nextDates(dates, 5)
  const datesCard = (
    <Card title="Important dates" action={<LinkButton onClick={() => onNavigate('dates')}>Open Important Dates</LinkButton>} testId="dash-dates">
      {comingDates.length === 0 ? (
        <p className="dash-empty">No dates coming up.</p>
      ) : (
        <ul className="dash-list">
          {comingDates.map((d) => {
            const status = dateStatus(d, today)
            return (
              <li key={d.id} className="dash-row" data-testid="dash-date">
                <span className="dash-date">{fmt(d.date, { month: 'short', day: 'numeric' })}</span>
                <button type="button" className="dash-title" onClick={() => onNavigate('dates')}>
                  {d.title}
                </button>
                <span className={`date-countdown is-${status.key}`}>{status.label}</span>
              </li>
            )
          })}
        </ul>
      )}
    </Card>
  )

  const workoutToday = health ? plannedWorkout(health.workout, today) : null
  const healthCard = health && (
    <Card title="Health" action={<LinkButton onClick={() => onNavigate('health')}>Open Health</LinkButton>} testId="dash-health">
      {workoutToday && (
        <p className="dash-health-workout" data-testid="dash-workout">
          <strong>Today&rsquo;s workout:</strong> {workoutToday.title || (isRestDay(workoutToday) ? 'Rest day' : 'Workout')}
          {health.entries.find((e) => e.date === today)?.workoutDone ? ' · Done' : ''}
        </p>
      )}
      {health.entries.length === 0 ? (
        <p className="dash-empty">Nothing logged yet. Log sleep, energy, weight or exercise on the Health page.</p>
      ) : (
        <HealthFacts summary={healthSummary(health.entries, today)} showWorkouts={health.workout.enabled} />
      )}
    </Card>
  )

  const travelCard = travel && (
    <Card title="Next trip" action={<LinkButton onClick={() => onNavigate('travel')}>Open Travel</LinkButton>} testId="dash-travel">
      <NextTripCard trip={nextTrip(travel.trips, today)} today={today} bucket={travel.bucket} places={travel.places} dashboard />
    </Card>
  )

  const budgetCard = (
    <Card title="Budget" action={<LinkButton onClick={() => onNavigate('budget')}>Open Budget</LinkButton>}>
      <BudgetSummary budget={budget} now={now} />
    </Card>
  )

  const financeCard = (
    <Card title="Other Financials" action={<LinkButton onClick={() => onNavigate('finance')}>Open Other Financials</LinkButton>}>
      <FinanceSummary budget={budget} />
    </Card>
  )

  const insightsCard = (
    <Card title="Money insights" action={<LinkButton onClick={() => onNavigate('report')}>Open Monthly Report</LinkButton>}>
      <MoneyInsights budget={budget} />
    </Card>
  )

  const weekCard = (
    <Card title="This week" action={<LinkButton onClick={() => onOpenDay(today)}>Open Planner</LinkButton>}>
      <div className="week-strip">
        {week.map((d) => (
          <button
            key={d.key}
            type="button"
            className={`strip-day ${d.key === today ? 'is-today' : ''} ${d.key < today ? 'is-past' : ''}`}
            onClick={() => onOpenDay(d.key)}
            aria-label={`${fmt(d.key, { weekday: 'long', month: 'long', day: 'numeric' })}: ${plural(d.open, 'open task')}, ${d.done} done${d.planned ? `, ${formatDuration(d.planned)} planned` : ''}. Open in Planner`}
            data-day={d.key}
          >
            <span className="strip-name">{fmt(d.key, { weekday: 'short' })}</span>
            <span className="strip-num">{Number(d.key.slice(8))}</span>
            <span className="strip-count">
              {d.open === 0 && d.done === 0 && 'Free'}
              {d.open > 0 && plural(d.open, 'task')}
              {d.done > 0 && (
                <span className="strip-done">
                  {d.open > 0 ? ' · ' : ''}
                  {d.done} done
                </span>
              )}
            </span>
            <span className="strip-planned">{d.planned ? formatDuration(d.planned) : ' '}</span>
          </button>
        ))}
      </div>
    </Card>
  )

  const habitsCard = (
    <Card
      title="Habits & routines"
      label="Habits and routines"
      action={<LinkButton onClick={() => onNavigate('habits')}>Open Habits &amp; Routines</LinkButton>}
    >
      <HabitsSummaryCard habits={habits} routines={routines} today={today} onLog={onLogHabit} onOpen={() => onNavigate('habits')} />
    </Card>
  )

  const projectsCard = (
    <Card title="Projects">
      {activeProjects.length === 0 ? (
        <p className="dash-empty">No active projects.</p>
      ) : (
        <ul className="dash-list">
          {activeProjects.map((p) => {
            const prog = projectProgress(tasks, p.id)
            const pctP = prog.total === 0 ? 0 : Math.round((prog.done / prog.total) * 100)
            return (
              <li key={p.id} className="dash-project" data-testid="dash-project">
                <button type="button" className="dash-project-name" onClick={() => onNavigate(`project:${p.id}`)}>
                  <span className="diamond" style={{ '--project': p.color }} />
                  {p.name}
                </button>
                <span className="dash-project-meta">
                  {prog.total === 0 ? 'No tasks yet' : `${prog.done}/${prog.total} done`}
                  {p.targetDate && ` · target ${fmt(p.targetDate, { month: 'short', day: 'numeric' })}`}
                </span>
                <div className="progress-track small" aria-label={`${pctP}% done`}>
                  <div className="progress-fill" style={{ width: `${pctP}%`, background: p.color }} />
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </Card>
  )

  const waitingCard = (
    <Card title="Waiting on others">
      {waitingList.length === 0 ? (
        <p className="dash-empty">Nothing waiting on others.</p>
      ) : (
        <ul className="dash-list">
          {waitingList.slice(0, 6).map((t) => (
            <li key={t.id} className="dash-row" data-testid="waiting">
              <span className="dash-date">{t.dueDate ? formatDueLabel(t.dueDate, today) : 'No date'}</span>
              <button type="button" className="dash-title" onClick={() => onEdit(t)}>
                {t.title}
              </button>
            </li>
          ))}
          {waitingList.length > 6 && <li className="dash-more">+{waitingList.length - 6} more</li>}
        </ul>
      )}
    </Card>
  )

  const flowMonth = budgetMonth(budget, addMonths(thisMonth, flowOffset))
  const spendMonth = budgetMonth(budget, addMonths(thisMonth, spendOffset))
  const cashFlowCard = (
    <Card
      title="Cash flow"
      testId="dash-card-cash-flow"
      period={<PeriodSelect value={flowOffset} onChange={setFlowOffset} label="Cash flow period" />}
      action={<LinkButton onClick={() => onNavigate('budget')}>Open Budget</LinkButton>}
    >
      <CashFlowCard summary={flowMonth} />
    </Card>
  )
  const spendingCard = (
    <Card
      title="Spending"
      testId="dash-card-spending"
      period={<PeriodSelect value={spendOffset} onChange={setSpendOffset} label="Spending period" />}
      action={<LinkButton onClick={() => onNavigate('budget')}>Open Budget</LinkButton>}
    >
      <SpendingCard summary={spendMonth} />
    </Card>
  )
  const incomeSpendingCard = (
    <Card title="Income vs spending" testId="dash-card-income-spending" period={<span className="dash-period-text">Last 6 months</span>}>
      <IncomeSpendingCard months={recentMonths(budget, thisMonth)} />
    </Card>
  )
  const accountsCard = (
    <Card
      title="Accounts"
      testId="dash-card-accounts"
      period={<span className="dash-period-text">From your spreadsheet</span>}
      action={<LinkButton onClick={() => onNavigate('finance')}>Open Accounts</LinkButton>}
    >
      <AccountsCard accounts={budget.accounts} />
    </Card>
  )

  // Step 49: the headline cards, Profit & loss, Where it went, and Goals with the adviser's note.
  const monthNow = budgetMonth(budget, thisMonth)
  const monthBefore = budgetMonth(budget, addMonths(thisMonth, -1))
  const sixMonths = recentMonths(budget, thisMonth)
  const netWorthCard = (
    <Card label="Net worth" className="dash-kpi-card is-dark" testId="dash-card-net-worth">
      <NetWorthHeadline netWorth={budget.netWorth} />
    </Card>
  )
  const incomeCard = (
    <Card label="Income" className="dash-kpi-card" testId="dash-card-income">
      <IncomeHeadline summary={monthNow} lastMonth={monthBefore} />
    </Card>
  )
  const spentCard = (
    <Card label="Spending" className="dash-kpi-card" testId="dash-card-spent">
      <SpendingHeadline summary={monthNow} />
    </Card>
  )
  const billsDueCard = (
    <Card label="Bills to pay" className="dash-kpi-card" testId="dash-card-bills-due">
      <BillsHeadline total={totalOf(bills)} count={bills.length} hasMissing={bills.some((b) => b.amount == null) && bills.some((b) => b.amount != null)} />
    </Card>
  )
  const pnlCard = (
    <Card
      title="Profit & loss"
      label="Profit and loss"
      testId="dash-card-pnl"
      period={<PeriodSelect value={flowOffset} onChange={setFlowOffset} label="Profit and loss period" />}
      action={<LinkButton onClick={() => onNavigate('report')}>Open Monthly Report</LinkButton>}
    >
      <ProfitLoss summary={flowMonth} months={sixMonths} />
    </Card>
  )
  const whereCard = (
    <Card
      title="Where it went"
      testId="dash-card-where"
      period={<PeriodSelect value={spendOffset} onChange={setSpendOffset} label="Where it went period" />}
      action={<LinkButton onClick={() => onNavigate('budget')}>Open Budget</LinkButton>}
    >
      <WhereItWent summary={spendMonth} />
    </Card>
  )
  const adviserCard = (
    <Card label="Adviser's note" className="dash-adviser-card is-dark" testId="dash-card-adviser">
      <AdviserNote line={adviceForDay(budget.insights, today)} />
    </Card>
  )
  const goalsCard = (
    <Card
      title="Goals"
      testId="dash-card-goals"
      action={<LinkButton onClick={() => onNavigate('finance')}>Open Other Financials</LinkButton>}
    >
      <GoalsList goals={budget.goals} />
    </Card>
  )

  // Step 50: Bills this month, the Statement and Today's agenda.
  const billTableCard = (
    <Card
      title="Bills this month"
      testId="dash-card-bill-table"
      action={<LinkButton onClick={() => onNavigate('bills')}>Open Bills</LinkButton>}
    >
      <BillsTable table={billsThisMonth(billList, today)} onOpen={() => onNavigate('bills')} />
    </Card>
  )
  const statementCard = (
    <Card
      title="Statement"
      testId="dash-card-statement"
      action={<LinkButton onClick={() => onNavigate('finance')}>Open Other Financials</LinkButton>}
    >
      <Statement statement={netWorthStatement(budget.netWorth, monthNow)} />
    </Card>
  )
  const agendaCard = (
    <Card
      title="Today’s agenda"
      label="Today's agenda"
      testId="dash-card-agenda"
      action={<LinkButton onClick={() => onNavigate('today')}>Open Today</LinkButton>}
    >
      <Agenda
        items={todayAgenda(tasks, billList, dates, today)}
        categoryLabel={(id) => categories.get(id)?.label}
        onToggle={onToggle}
        onEdit={onEdit}
        onOpenBills={() => onNavigate('bills')}
        onOpenDates={() => onNavigate('dates')}
      />
    </Card>
  )

  const layout = layoutOf(dashboard)

  return (
    <HiddenContext.Provider value={hidden}>
      <div className="view is-wide dashboard">
      <header className="view-header">
        <div>
          <p className="eyebrow">{formatLongDate(now)}</p>
          <h1>
            {greetingFor(now)}
            {name ? `, ${name}` : ''}
          </h1>
          <p className="subtitle">
            {remaining === 0
              ? total === 0
                ? 'Nothing scheduled for today.'
                : 'Everything for today is done. Nice work.'
              : `You have ${plural(remaining, 'task')} left today.`}
            {time.planned > 0 && ` ${formatDuration(time.planned)} planned.`}
          </p>
        </div>
        {!hidden.narrow && onDashboard && !editingDash && (
          <button type="button" className="button button-ghost dash-edit-button" onClick={() => setEditingDash(true)}>
            <PencilIcon size={14} /> Edit Dashboard
          </button>
        )}
        <button type="button" className="button button-primary fab" onClick={() => onAdd(today)}>
          <PlusIcon size={16} /> <span className="fab-label">Add task</span>
        </button>
      </header>

      {!name && (
        <div className="notice">
          Want a personal greeting?{' '}
          <button type="button" className="text-button" onClick={onGoToSettings}>
            Add your name in Settings
          </button>
        </div>
      )}

      {overdue.length > 0 && (
        <section className="dash-alert" aria-label="Overdue">
          <div>
            <strong>
              {plural(overdue.length, 'overdue task')}
            </strong>
            <span className="dash-alert-list">
              {overdue
                .slice(0, 3)
                .map((t) => t.title)
                .join(' · ')}
              {overdue.length > 3 ? ` · +${overdue.length - 3} more` : ''}
            </span>
          </div>
          <button type="button" className="button button-ghost button-small" onClick={() => onNavigate('today')}>
            Review in Today
          </button>
        </section>
      )}

      {hidden.narrow ? (
        <>
          {/* Phone: one column, sections in this order (Edit Home hides any of them). */}
          {todayCard}
          {statsCard}
          {billsCard}
          {datesCard}
          {healthCard}
          {travelCard}
          {budgetCard}
          {financeCard}
          {insightsCard}
          {weekCard}
          {habitsCard}
          {projectsCard}
          {waitingCard}
        </>
      ) : (
        <>
          {/* Computer: tiles in the saved order and widths (Edit Dashboard changes them). */}
          {editingDash && (
            <DashEditBar layout={layout} onChange={onDashboard} onReset={() => onDashboard(null)} onDone={() => setEditingDash(false)} />
          )}
          <DashTiles
            layout={layout}
            editing={editingDash}
            onChange={onDashboard}
            cards={{
              'net-worth': netWorthCard,
              income: incomeCard,
              spent: spentCard,
              'bills-due': billsDueCard,
              pnl: pnlCard,
              where: whereCard,
              adviser: adviserCard,
              'bill-table': billTableCard,
              statement: statementCard,
              agenda: agendaCard,
              goals: goalsCard,
              today: todayCard,
              'cash-flow': cashFlowCard,
              accounts: accountsCard,
              dates: datesCard,
              spending: spendingCard,
              'income-spending': incomeSpendingCard,
              health: healthCard,
              bills: billsCard,
              insights: insightsCard,
              travel: travelCard,
              finance: financeCard,
              stats: statsCard,
              week: weekCard,
              habits: habitsCard,
              projects: projectsCard,
              waiting: waitingCard,
            }}
          />
        </>
      )}

      {hidden.narrow && (
        <button type="button" className="button button-ghost dash-edit-home" onClick={() => setEditingHome(true)}>
          <PencilIcon size={14} /> Edit Home
        </button>
      )}
      {editingHome && <EditHomeDialog hidden={hidden} onClose={() => setEditingHome(false)} />}
      </div>
    </HiddenContext.Provider>
  )
}
