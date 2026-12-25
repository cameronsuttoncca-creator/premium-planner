// The Air Force page (Step 225): getting ready for the ASVAB and Basic Military Training on one calendar.
// It opens on the month. Everything shown comes from schedule() (lib/airforce/schedule.js), worked out
// again after every change; this file holds the tabs, the open pop-ups and what each button does.

import { useMemo, useState } from 'react'
import { newAirforce } from '../lib/airforce'
import { addDays } from '../lib/dates'
import { FILE_SCOPE, SignInNeeded } from '../lib/googleApi'
import { minutesText, subjectName } from '../lib/study'
import { dueCards } from '../lib/airforce/cards'
import { PASS, carryOver } from '../lib/airforce/plan'
import { dayText, minutesOf, titleOf } from '../lib/airforce/looks'
import { dayInfo, finishItem, finishPart, finishWorkout, moveDay, moveItem, moveWorkout, saveVideo, schedule, setDay, skipItem, skipWorkout, tickStep, tooLate, undoItem, undoPart, undoWorkout, unskipItem, workoutAdvice } from '../lib/airforce/schedule'
import { useNarrowScreen } from '../hooks/useNarrowScreen'
import { CalendarTab } from './airforce/Calendar'
import { CardsTab } from './airforce/Cards'
import { DayDialog } from './airforce/DayDialog'
import { Details, ScoreDialog, WorkoutDialog } from './airforce/Details'
import { EntryRow } from './airforce/Parts'
import { SettingsDialog, Setup, VacationsDialog } from './airforce/Settings'
import { FitnessTab, OverviewTab, StudyTab } from './airforce/Tabs'
import { TimerDialog } from './airforce/Timer'

const TABS = [
  { id: 'calendar', name: 'Calendar' },
  { id: 'overview', name: 'Overview' },
  { id: 'study', name: 'Study' },
  { id: 'fitness', name: 'Fitness' },
  { id: 'cards', name: 'Flashcards' },
]
const AFTER = 'airforce'
const NO_PERMISSION = 'Google didn’t give permission to save files. Try again and tick the Drive box.'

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

/** Saving the plan as a Google Sheet, or updating the one made before. */
function SheetButton({ af, plan, google, onChange }) {
  const [state, setState] = useState({ busy: '', error: '' })
  const save = async () => {
    setState({ busy: 'Saving…', error: '' })
    try {
      let token = google.getToken(FILE_SCOPE)
      if (!token) {
        const next = await google.signIn([FILE_SCOPE], AFTER)
        if (!next.scopes.includes(FILE_SCOPE)) throw new Error(NO_PERMISSION)
        token = next.token
      }
      const { saveSheet } = await import('../lib/airforce/sheet')
      const sheet = await saveSheet(token, af, plan)
      onChange((x) => ({ ...x, sheet }))
      setState({ busy: '', error: '' })
    } catch (e) {
      if (e instanceof SignInNeeded) google.expire()
      setState({ busy: '', error: e instanceof SignInNeeded ? 'Google needs you to sign in again. Press the button once more.' : e instanceof TypeError ? 'Could not reach Google. Check your internet and try again.' : e.message || 'Could not save the Sheet.' })
    }
  }
  return (
    <section className="bl-card af-sheet" aria-label="Google Sheets" data-testid="af-sheet">
      <div className="st-head">
        <h2 className="nw-card-title">Copy in Google Sheets</h2>
        <button type="button" className="button button-ghost" onClick={save} disabled={!google || Boolean(state.busy)}>
          {state.busy || (af.sheet ? 'Update the Sheet' : 'Save to Google Sheets')}
        </button>
      </div>
      {state.error && <p className="field-error" role="alert">{state.error}</p>}
      {af.sheet && (
        <p role="status">
          <a href={af.sheet.link} target="_blank" rel="noopener noreferrer">
            Open the Sheet
          </a>
          {af.sheet.savedAt && <span className="bl-muted"> · saved {new Date(af.sheet.savedAt).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</span>}
        </p>
      )}
      <p className="bl-muted">
        Study plan, workout program and both calendars in one color-coded Sheet. It’s a one-way copy: it doesn’t follow later changes by itself, so press the button again to update it, and edits made in the Sheet don’t come back here. (Your devices stay in step through the app’s own Sync, which is separate.)
      </p>
    </section>
  )
}

export function AirForceView({ data, trips = [], today, google, onChange, onToast, startTab = 'calendar' }) {
  // Work done in the plans before Step 227 counts toward the chapters.
  const af = useMemo(() => carryOver(data ?? BLANK), [data])
  const change = (make) => onChange((x) => make(carryOver(x)))
  const narrow = useNarrowScreen()
  const [tab, setTab] = useState(startTab)
  const [view, setView] = useState({ mode: 'month', show: 'all', anchor: today })
  const [open, setOpen] = useState(null) // { kind, id | date | … }
  const plan = useMemo(() => schedule(af, today), [af, today])
  const late = useMemo(() => (af.start ? tooLate(af, plan) : null), [af, plan])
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

  const upcoming = trips.filter((t) => t.startDate && (t.endDate ?? t.startDate) >= today && !['cancelled', 'completed'].includes(t.status))
  const head = (
    <header className="nw-head af-head">
      <div>
        <p className="nw-eyebrow">ASVAB and Basic Training</p>
        <h1>Air Force</h1>
      </div>
      <div className="nw-head-right">
        <button type="button" className="button button-ghost" onClick={() => setOpen({ kind: 'custom' })}>
          Timer
        </button>
        {af.start && (
          <>
            <button type="button" className="button button-ghost" onClick={() => setOpen({ kind: 'vacations' })}>
              Vacations
            </button>
            <button type="button" className="button button-ghost" onClick={() => setOpen({ kind: 'settings' })}>
              Settings
            </button>
          </>
        )}
      </div>
    </header>
  )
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
          onSave={(make) => {
            act(make, 'Settings saved.')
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

  if (!af.start)
    return (
      <div className="view af-page" data-testid="airforce">
        {head}
        <Setup af={af} today={today} trips={upcoming} onSave={(make) => (change(make), onToast({ text: 'Your plan is ready.' }))} />
        {popups()}
      </div>
    )

  const todays = plan.days.get(today) ?? []
  const info = dayInfo(af, today)
  const cards = dueCards(af, today).length
  const left = todays.filter((e) => !e.done)
  const notYet = af.start > today
  return (
    <div className="view af-page" data-testid="airforce">
      {head}
      <nav className="view-switch af-tabs" aria-label="Air Force pages">
        {TABS.map((t) => (
          <button key={t.id} type="button" aria-pressed={tab === t.id} onClick={() => setTab(t.id)}>
            {t.name}
          </button>
        ))}
      </nav>
      {late && (
        <section className="bl-card af-warn" role="alert" data-testid="af-late">
          <h2 className="nw-card-title">The study plan ends {late.days === 1 ? 'a day' : `${late.days} days`} too late</h2>
          <p>
            It ends {dayText(plan.finish, today)}, and you want to be ready by {dayText(late.by, today)}. Nothing gets crammed in by itself. You could:
          </p>
          <ul className="af-rows">
            {late.options.map((o) => (
              <li key={o.id} className="af-next">
                <span>
                  {o.text}
                  <small className="bl-muted"> ends {o.finish ? dayText(o.finish, today) : 'right away'}</small>
                </span>
                <button type="button" className="button button-ghost button-small" onClick={() => act(o.change, 'Plan changed.')}>
                  Do this
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {plan.unplaced > 0 && (
        <p className="af-note" role="alert">
          {plan.unplaced} {plan.unplaced === 1 ? 'assignment doesn’t' : 'assignments don’t'} fit anywhere: they need a longer day than you have. Raise the study minutes in Settings.
        </p>
      )}
      {(tab === 'calendar' || tab === 'overview') && (
        <section className="bl-card af-today" aria-label="Today" data-testid="af-today">
          <div className="st-head">
            <h2 className="nw-card-title">Today</h2>
            <span className="bl-muted">
              {notYet ? `Your plan starts ${dayText(af.start, today)}` : info.away ? `${info.away.name}: enjoy the break` : left.length ? `${minutesText(left.reduce((n, e) => n + minutesOf(e), 0))} to go` : todays.length ? 'All done. Nice work.' : 'Nothing planned'}
            </span>
            <button type="button" className="text-button" onClick={() => setOpen({ kind: 'day', date: today })}>
              Change today
            </button>
          </div>
          {todays.length > 0 && (
            <ul className="af-rows">
              {todays.map((e) => (
                <EntryRow key={e.id} e={e} onOpen={onOpen} onTick={onTick} onLater={later} />
              ))}
            </ul>
          )}
          {!notYet && !info.away && cards > 0 && (
            <p className="af-cards-due">
              <button type="button" className="text-button" onClick={() => setTab('cards')}>
                {cards} flashcards to go through
              </button>
            </p>
          )}
        </section>
      )}
      {tab === 'calendar' && <CalendarTab af={af} plan={plan} today={today} narrow={narrow} view={view} setView={setView} {...on} />}
      {tab === 'overview' && <OverviewTab af={af} plan={plan} today={today} on={on} onTab={setTab} onVacations={() => setOpen({ kind: 'vacations' })} />}
      {tab === 'study' && <StudyTab af={af} plan={plan} today={today} google={google} onChange={change} on={on} onPutBack={(x) => act((a) => unskipItem(a, x.id), `${x.title} is back in the plan.`)} />}
      {tab === 'fitness' && <FitnessTab af={af} plan={plan} today={today} on={on} onCheck={() => setOpen({ kind: 'check' })} onDeleteCheck={(date) => act((x) => ({ ...x, checks: Object.fromEntries(Object.entries(x.checks).filter(([d]) => d !== date)) }), 'Results deleted.')} />}
      {tab === 'cards' && <CardsTab af={af} today={today} onChange={change} />}
      {(tab === 'calendar' || tab === 'overview') && <SheetButton af={af} plan={plan} google={google} onChange={change} />}
      {popups()}
    </div>
  )
}
const BLANK = newAirforce()
