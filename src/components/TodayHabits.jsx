// The "Habits and routines" card on the computer Today page: today's habits to tick (count ones go
// up by 1) and today's routines, whose steps open and tick right here. Same rules as the Habits page.

import { useState } from 'react'
import { describeStreak, habitProgress, habitStreak, isOneTick, tickAmount, tickedToday } from '../lib/habits'
import { dayProgress, routinesForDay } from '../lib/routines'
import { CheckIcon } from './Icons'
import { PhoneCard } from './MoneyPhone'

const num = (n) => String(Math.round(n * 100) / 100)

/** One habit: press it to tick it for today (or add 1); press a ticked one to take it back. */
function HabitLine({ habit, today, onLog, onOpen }) {
  const done = tickedToday(habit, today)
  const add = tickAmount(habit, today)
  const one = isOneTick(habit)
  const p = habitProgress(habit, today)
  const streak = habitStreak(habit, today)
  const label = add ? `${done ? 'Take 1 off' : 'Add 1 to'} "${habit.name}" for today` : `Open "${habit.name}" in Habits`
  return (
    <li>
      <button
        type="button"
        className={`plx-habit ${done ? 'is-on' : ''}`}
        aria-pressed={done}
        aria-label={label}
        title={streak ? `${label} · ${describeStreak(habit, streak)} in a row` : label}
        onClick={() => (add ? onLog(habit.id, today, add) : onOpen())}
        data-testid="today-habit"
      >
        <span className={`plx-tick ${one || done ? '' : 'is-count'}`}>{done ? <CheckIcon size={12} /> : one ? null : '+1'}</span>
        <span className="plx-habit-name">{habit.name}</span>
        {!one && (
          <span className="plx-habit-count">
            {num(p.done)}/{num(p.target)}
          </span>
        )}
      </button>
    </li>
  )
}

/** One of today's routines: tick what is left in one go, or open its steps and tick them one by one. */
export function RoutineLine({ routine, today, onToggle }) {
  const [open, setOpen] = useState(false)
  const { done, total, complete } = dayProgress(routine, today)
  const ticked = new Set(routine.checks[today] ?? [])
  const left = routine.steps.filter((s) => !ticked.has(s.id))
  return (
    <li data-testid="today-routine">
      <div className={`plx-routine ${complete ? 'is-on' : ''}`}>
        <button
          type="button"
          className="plx-routine-tick"
          aria-label={complete ? `"${routine.name}" is done: show its steps` : `Finish "${routine.name}"`}
          title={complete ? 'Done. Open the steps to untick one' : 'Tick every step that is left'}
          onClick={() => (complete ? setOpen(true) : left.forEach((s) => onToggle(routine.id, today, s.id)))}
        >
          <span className="plx-tick">{complete && <CheckIcon size={12} />}</span>
        </button>
        <span className="plx-routine-text">
          <span className="plx-habit-name">{routine.name}</span>
          <span className="plx-routine-count" data-testid="today-routine-count">
            {done} of {total} {total === 1 ? 'step' : 'steps'}
            {left.length > 0 ? ` · next: ${left[0].title}` : ' · all done'}
          </span>
        </span>
        <button type="button" className="text-button" aria-expanded={open} aria-label={`${open ? 'Hide' : 'Show'} the steps of "${routine.name}"`} onClick={() => setOpen(!open)}>
          {open ? 'Hide' : 'Steps'}
        </button>
      </div>
      {open && (
        <ul className="plx-steps">
          {routine.steps.map((s) => {
            const on = ticked.has(s.id)
            return (
              <li key={s.id}>
                <button
                  type="button"
                  className={`plx-habit is-step ${on ? 'is-on' : ''}`}
                  aria-pressed={on}
                  aria-label={`${on ? 'Untick' : 'Tick'} "${s.title}" (${routine.name})`}
                  onClick={() => onToggle(routine.id, today, s.id)}
                >
                  <span className="plx-tick">{on && <CheckIcon size={11} />}</span>
                  <span className="plx-habit-name">{s.title}</span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </li>
  )
}

export function TodayHabits({ habits, routines, today, onLogHabit, onToggleStep, onOpenHabits }) {
  const active = (habits ?? []).filter((h) => !h.archived)
  const todays = routinesForDay(routines ?? [], today).flatMap((g) => g.routines)
  if (active.length + todays.length === 0) return null
  return (
    <section className="bl-card" aria-label="Today's habits and routines" data-testid="today-habits">
      <div className="td-list-head">
        <h2 className="nw-card-title">{todays.length ? 'Habits and routines' : 'Habits'}</h2>
        <button type="button" className="text-button" onClick={onOpenHabits} aria-label="Open Habits">
          Habits ›
        </button>
      </div>
      {active.length > 0 && (
        <ul className="plx-habits">
          {active.map((h) => (
            <HabitLine key={h.id} habit={h} today={today} onLog={onLogHabit} onOpen={onOpenHabits} />
          ))}
        </ul>
      )}
      {todays.length > 0 && (
        <ul className="plx-habits plx-routines">
          {todays.map((r) => (
            <RoutineLine key={r.id} routine={r} today={today} onToggle={onToggleStep} />
          ))}
        </ul>
      )}
    </section>
  )
}

/** The phone's Today (Step 206): today's habits as a row of circles; tap one to tick it, or to add 1. */
export function PhoneHabits({ habits, today, onLogHabit, onOpenHabits }) {
  const active = (habits ?? []).filter((h) => !h.archived)
  if (!active.length) return null
  const done = active.filter((h) => habitProgress(h, today).met || tickedToday(h, today)).length
  return (
    <PhoneCard title="Habits" link={`${done} of ${active.length} done`} linkLabel="Open Habits" onLink={onOpenHabits} testId="today-habits">
      <ul className="phone-habits">
        {active.map((h) => {
          const on = tickedToday(h, today)
          const add = tickAmount(h, today)
          const p = habitProgress(h, today)
          return (
            <li key={h.id}>
              <button
                type="button"
                className={`phone-habit ${on || p.met ? 'is-on' : ''}`}
                aria-pressed={on}
                aria-label={add ? `${on ? 'Take 1 off' : 'Add 1 to'} "${h.name}" for today` : `Open "${h.name}" in Habits`}
                onClick={() => (add ? onLogHabit(h.id, today, add) : onOpenHabits())}
                data-testid="today-habit"
              >
                <span className="phone-habit-ring">{on || p.met ? <CheckIcon size={18} /> : isOneTick(h) ? null : `${num(p.done)}/${num(p.target)}`}</span>
                <span className="phone-habit-name">{h.name}</span>
              </button>
            </li>
          )
        })}
      </ul>
    </PhoneCard>
  )
}

/** Today's routines on the phone, with the same rows as the computer. */
export function PhoneRoutines({ routines, today, onToggleStep, onOpenHabits }) {
  const todays = routinesForDay(routines ?? [], today).flatMap((g) => g.routines)
  if (!todays.length) return null
  return (
    <PhoneCard title="Routines" link="Habits" linkLabel="Open Habits & Routines" onLink={onOpenHabits} testId="today-routines">
      <ul className="plx-habits plx-routines">
        {todays.map((r) => (
          <RoutineLine key={r.id} routine={r} today={today} onToggle={onToggleStep} />
        ))}
      </ul>
    </PhoneCard>
  )
}
