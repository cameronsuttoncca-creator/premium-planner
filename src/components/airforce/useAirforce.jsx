// What the Air Force plan can do, wherever it's shown (Steps 225 and 230): its page, and today's part of it on
// Home. Holds the plan, the open pop-up, and what ticking, moving, skipping and finishing each do.

import { useMemo, useState } from 'react'
import { newAirforce } from '../../lib/airforce'
import { addDays } from '../../lib/dates'
import { subjectName } from '../../lib/study'
import { PASS, carryOver } from '../../lib/airforce/plan'
import { dayText, titleOf } from '../../lib/airforce/looks'
import { dayInfo, finishItem, finishPart, finishWorkout, moveDay, moveItem, moveWorkout, saveVideo, schedule, setDay, skipItem, skipWorkout, tickStep, undoItem, undoPart, undoWorkout, workoutAdvice } from '../../lib/airforce/schedule'
import { DayDialog } from './DayDialog'
import { Details, ScoreDialog, WorkoutDialog } from './Details'
import { RestoreDialog } from './Restore'
import { SettingsDialog, VacationsDialog } from './Settings'
import { TimerDialog } from './Timer'

const BLANK = newAirforce()

/** Put back what a change replaced, and leave anything changed elsewhere since alone. */
const undoing = (before, after) => {
  const keys = Object.keys(after).filter((k) => after[k] !== before[k])
  return (x) => ({ ...x, ...Object.fromEntries(keys.map((k) => [k, before[k]])) })
}

/** An exam's parts as timer steps, with a moment between them. */
const examSteps = (x) => x.parts.flatMap(([id, n, minutes], i) => [...(i ? [{ type: 'rest', name: 'Get ready for the next part', seconds: 30 }] : []), { type: 'run', name: subjectName(id), seconds: minutes * 60, set: `${n} questions` }])

/** A day's steps of a chapter for the timer; one that carries on gets the time that's left that day. */
function stepTimes(e) {
  const list = e.item.steps.filter((s) => e.keys.includes(s.key))
  const before = list.slice(0, -1).reduce((n, s) => n + s.minutes, 0)
  return list.map((s, i) => ({ type: 'run', name: s.name, seconds: Math.max(5, i + 1 < list.length ? s.minutes : e.minutes - before) * 60 }))
}

export function useAirforce({ data, today, onChange, onToast, startOpen = null }) {
  // Work done in the plans before Step 227 counts toward the chapters.
  const af = useMemo(() => carryOver(data ?? BLANK), [data])
  const change = (make) => onChange((x) => make(carryOver(x)))
  const [open, setOpen] = useState(startOpen ? { kind: 'entry', id: startOpen } : null) // { kind, id | date | … }
  const plan = useMemo(() => schedule(af, today), [af, today])
  const close = () => setOpen(null)
  // The start of an assignment can be gone after a tick; then it's the assignment itself.
  const find = (id) => plan.entries.find((e) => e.id === id) ?? plan.entries.find((e) => e.id === id.split('~')[0])

  /** Make a change and say what it did, with a way back. `text` can look at the new plan. */
  const act = (make, text) => {
    const next = make(af)
    change(make)
    const after = schedule(next, today)
    const ends = plan.finish && after.finish && after.finish !== plan.finish && !after.entries.some((e) => e.done !== (find(e.id)?.done ?? false)) ? ` The study plan now ends ${dayText(after.finish, today)}.` : ''
    onToast({ text: `${typeof text === 'function' ? text(after) : text}${ends}`, undo: () => change(undoing(af, next)) })
  }

  const onOpen = (e) => setOpen({ kind: 'entry', id: e.id })
  const finish = (e, extra = {}) => {
    if (e.type === 'workout') return setOpen({ kind: 'workout', id: e.id, ...extra })
    // Steps of a chapter that carries on: tick them, and leave the rest.
    if (!e.done && e.item.steps.some((s) => !e.keys.includes(s.key) && !af.items[e.item.id]?.steps?.[s.key])) {
      act((x) => finishPart(x, e.item.id, e.keys, today), (after) => {
        const next = after.entries.find((n) => n.item?.id === e.item.id && !n.done)
        return next ? `Done for now. Next: ${titleOf(next)}, ${dayText(next.date, today)}.` : 'Done for now.'
      })
      return close()
    }
    if (e.item.questions || e.item.parts) return setOpen({ kind: 'score', id: e.id })
    if (e.done) return setOpen({ kind: 'score', id: e.id })
    act((x) => finishItem(x, e.id, today, { minutes: extra.minutes }), `Done: ${e.item.title}.`)
    close()
  }
  const undo = (e) => {
    act((x) => (e.type !== 'study' ? undoWorkout(x, e.date) : e.part ? undoPart(x, e.item.id, e.date) : undoItem(x, e.id)), `${titleOf(e)} is back in the plan.`)
    close()
  }
  const onTick = (e) => (e.done ? undo(e) : finish(e))
  const saveScore = (e, date, details) => {
    act(
      (x) => finishItem(x, e.id, date, details),
      `Done: ${e.item.title}.${details.total && (details.right / details.total) * 100 < PASS ? ` That’s under ${PASS}%, so look at what you missed before you move on.` : ''}`,
    )
    close()
  }
  const saveWorkout = (e, date, log, check) => {
    act((x) => {
      if (!e) return { ...x, checks: { ...x.checks, [date]: check } }
      let next = e.done ? undoWorkout(x, e.date) : x
      // Done ahead of time: its own day is free again.
      if (!e.done && date === today && e.date > today) next = skipWorkout(next, e.date)
      return finishWorkout(next, date, log, check)
    }, e ? `Done: ${titleOf(e)}.` : 'Results saved.')
    close()
  }
  const move = (e, date) => {
    if (e.type === 'workout') {
      const advice = workoutAdvice(af, plan, date, e.date)
      if (!advice.ok) return onToast({ text: advice.why })
      if (!dayInfo(af, date).workout && advice.away) return onToast({ text: `That day is in ${advice.away.name}. To train anyway, tap the day and add a workout.` })
      act((x) => moveWorkout(x, e.date, date), `Workout moved to ${dayText(date, today)}.${advice.changed.map((c) => ` ${dayText(c.date)} ${c.what}.`).join('')}`)
    } else
      act((x) => moveItem(x, e.item.id, date, e.keys[0]), (after) => {
        const at = after.entries.find((n) => n.item?.id === e.item.id && !n.done && n.keys.includes(e.keys[0]))?.date
        return at === date ? `Moved to ${dayText(at, today)}. What comes after it moved too.` : at ? (date < e.date ? `Chapters go in order, so it’s on ${dayText(at, today)}. If you do it sooner, just tick it off.` : `${dayText(date, today)} has no room for it, so it’s on ${dayText(at, today)}.`) : 'Moved.'
      })
    close()
  }
  const later = (e) => {
    const next = addDays(e.date < today ? today : e.date, 1)
    if (e.type === 'workout' && (!workoutAdvice(af, plan, next, e.date).ok || dayInfo(af, next).away)) return skip(e)
    move(e, next)
  }
  const skip = (e) => {
    act((x) => (e.type === 'study' ? skipItem(x, e.item.id) : skipWorkout(x, e.date)), e.type === 'study' ? 'Skipped. You can put it back on the Study tab.' : 'Skipped. The program carries on with the next workout, so nothing piles up.')
    close()
  }
  /** Ticking a step. The last one finishes the assignment (and asks for the score, if it has one). */
  const step = (e, item, key, on) => {
    const left = item.steps.filter((s) => s.key !== key && !af.items[item.id]?.steps?.[s.key])
    if (on && !left.length) return finish({ ...e, id: item.id, keys: item.steps.map((s) => s.key), done: false, part: false })
    change((x) => tickStep(x, item.id, key, on ? today : null))
  }
  const changeDay = (date, fields, text) => act((x) => setDay(x, date, fields), text)
  const dayOut = (date) => {
    changeDay(date, { kind: 'out', minutes: null, workout: null }, `${dayText(date)} is marked not available. Everything on it moved.`)
    close()
  }
  const startTimer = (e) => setOpen({ kind: 'timer', id: e.id })
  const on = { onOpen, onTick, onLater: later, onDay: (date) => setOpen({ kind: 'day', date }) }

  const popups = () => {
    if (!open) return null
    if (open.kind === 'custom') return <TimerDialog title="Timer" onClose={close} />
    if (open.kind === 'vacations') return <VacationsDialog af={af} today={today} onChange={change} onSay={(text) => onToast({ text })} onClose={close} />
    if (open.kind === 'settings')
      return (
        <SettingsDialog
          af={af}
          today={today}
          onClose={close}
          onRestore={() => setOpen({ kind: 'restore' })}
          onSave={(make) => {
            act(make, 'Settings saved.')
            close()
          }}
        />
      )
    if (open.kind === 'restore')
      return (
        <RestoreDialog
          af={af}
          today={today}
          onClose={close}
          onRestore={(make) => {
            act(make, 'The study plan is restored.')
            close()
          }}
        />
      )
    if (open.kind === 'check') return <WorkoutDialog af={af} today={today} onSave={saveWorkout} onClose={close} />
    if (open.kind === 'day')
      return <DayDialog key={open.date} date={open.date} af={af} plan={plan} today={today} onDay={changeDay} onOpen={onOpen} onTick={onTick} onClose={close} onMoveAll={(date, days, to) => (act((x) => moveDay(x, plan, date, days), `Study from ${dayText(date)} moved to ${dayText(to, today)}, as far as it fits.`), close())} />
    const e = find(open.id)
    if (!e) return null
    if (open.kind === 'score') return <ScoreDialog e={e} af={af} today={today} onSave={saveScore} onClose={close} />
    if (open.kind === 'workout') return <WorkoutDialog e={e} af={af} today={today} times={open.times} onSave={saveWorkout} onClose={close} />
    if (open.kind === 'timer') {
      const steps = e.type === 'workout' ? e.session.steps : e.item.parts ? examSteps(e.item) : stepTimes(e)
      return <TimerDialog title={titleOf(e)} steps={steps} finishText="Mark done" onFinish={(times) => finish(e, { times })} onClose={() => setOpen({ kind: 'entry', id: e.id })} />
    }
    return <Details key={e.id} e={e} af={af} plan={plan} today={today} onClose={close} onFinish={finish} onUndo={undo} onTimer={startTimer} onMove={move} onSkip={skip} onDayOut={dayOut} onStep={(item, key, on) => step(e, item, key, on)} onVideo={(item, url) => change((x) => saveVideo(x, item.id, url))} />
  }

  return { af, change, plan, act, on, setOpen, popups }
}
