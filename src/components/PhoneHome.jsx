// Step 206: the phone's Home (design A): what's left to spend, today's tasks and what's coming up, then
// (Step 213) a small line each for reading and health. The greeting is in the header (TabBar.jsx); everything else is one tap away.

import { useState } from 'react'
import { daysBetween } from '../lib/dates'
import { formatTime } from '../lib/time'
import { subtaskProgress } from '../lib/tasks'
import { phoneHomeRows } from '../lib/lifeDash'
import { leftNote, overviewBand } from '../lib/wealthOverview'
import { formatMoney } from '../lib/money'
import { useCategories } from '../hooks/useCategories'
import { ChargeAlerts } from './ChargeAlerts'
import { PhoneCard, PhoneRow, TaskLine } from './MoneyPhone'

const whole = (n) => formatMoney(Math.abs(n), { whole: true })
const lateText = (due, today) => {
  const n = daysBetween(due, today)
  return n === 1 ? 'Yesterday' : `${n} days late`
}

/** Left to spend this month, or what was kept when there's no plan. Nothing when no money is kept here. */
export function LeftCard({ band, onOpen }) {
  const { left, month } = band
  if (!left && !month) return null
  const pct = left && left.planned > 0 ? Math.min(100, Math.max(0, Math.round((left.spent / left.planned) * 100))) : null
  const over = left ? left.remaining < 0 : month.kept < 0
  return (
    <button type="button" className={`phone-summary is-link ${over ? 'is-over' : ''}`} onClick={onOpen} data-testid="phone-left">
      <span className="phone-eyebrow">{left ? (over ? 'Over plan' : 'Left to spend') : over ? 'More out than in' : 'Kept this month'}</span>
      <span className="phone-big">{whole(left ? left.remaining : month.kept)}</span>
      <span className="phone-summary-line">{left ? leftNote(left) : `${whole(month.income)} in · ${whole(month.spent)} out`}</span>
      {pct != null && (
        <span className="phone-meter" aria-hidden="true">
          <i style={{ width: `${pct}%` }} />
        </span>
      )}
    </button>
  )
}

export function PhoneHome({ tasks: t, dp, tp, reading, healthy, budget, bills, paychecks, balancesDue, reviewReady, name, today, onNavigate, onToggle, onEdit, onGoToSettings, alerts = [], alertActions, airforce = null }) {
  const categories = useCategories()
  const [training, setTraining] = useState(0) // study and workouts still to do today (Step 230)
  const left = t.left + training
  const coming = phoneHomeRows({ bills, paychecks, dp, tp, balancesDue, reviewReady }, today)
  const line = (task) => {
    const steps = subtaskProgress(task)
    return [categories.get(task.category)?.label, task.time && formatTime(task.time), steps && `${steps.done} of ${steps.total} steps`].filter(Boolean).join(' · ')
  }
  return (
    <div className="view life-dash phone-home">
      {!name && (
        <p className="ph-note">
          Want a personal greeting?{' '}
          <button type="button" className="text-button" onClick={onGoToSettings}>
            Add your name in Settings
          </button>
        </p>
      )}

      <LeftCard band={overviewBand(budget, today)} onOpen={() => onNavigate('budget')} />
      <ChargeAlerts alerts={alerts} actions={alertActions} onSeeAll={() => onNavigate('transactions')} />

      <PhoneCard title={left ? `Today · ${left} left` : 'Today'} link="See all" linkLabel="All tasks" onLink={() => onNavigate('today')} testId="phone-home-today">
        {t.next.length === 0 ? (
          training === 0 && <p className="phone-empty">{t.total ? 'Every task for today is done. Nice work.' : 'No tasks due today.'}</p>
        ) : (
          <ul className="phone-rows">
            {t.next.map(({ task, late }) => (
              <TaskLine key={task.id} task={task} sub={line(task)} tag={late ? lateText(task.dueDate, today) : null} onToggle={onToggle} onEdit={onEdit} />
            ))}
          </ul>
        )}
        {airforce?.({ phone: true, onLeft: setTraining })}
      </PhoneCard>

      <PhoneCard title="Coming up" link="Calendar" onLink={() => onNavigate('planner')} testId="phone-home-coming">
        {coming.passed > 0 && (
          <button type="button" className="ph-alert" onClick={() => onNavigate('dates')} data-testid="life-dates-passed">
            {coming.passed === 1 ? '1 past date' : `${coming.passed} past dates`} not marked done ›
          </button>
        )}
        {coming.rows.length === 0 ? (
          <p className="phone-empty">Nothing coming up.</p>
        ) : (
          <ul className="phone-rows">
            {coming.rows.map((r) => (
              <li key={r.id}>
                <PhoneRow title={r.label} sub={r.sub} num={r.value ?? null} numTone={r.tone} chevron={r.value == null} onClick={() => onNavigate(r.view)} testId="life-coming" />
              </li>
            ))}
          </ul>
        )}
      </PhoneCard>

      {(reading || healthy) && (
        <section className="phone-card2" aria-label="Reading and health" data-testid="phone-home-life">
          <ul className="phone-rows">
            {reading && (
              <li>
                <PhoneRow title="Reading" sub={reading.title} num={reading.value} chevron={!reading.value} onClick={() => onNavigate('books')} testId="home-reading" />
              </li>
            )}
            {healthy && (
              <li>
                <PhoneRow title="Health" sub={`${healthy.value} · ${healthy.day}`} onClick={() => onNavigate('health')} testId="home-health" />
              </li>
            )}
          </ul>
        </section>
      )}
    </div>
  )
}
