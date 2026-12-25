// The timer (Step 225): runs a workout's steps, an exam's parts, or intervals of your own. It beeps and
// buzzes at each change where the device can, and keeps the screen on while it runs.

import { useEffect, useRef, useState } from 'react'
import { Modal } from '../Modal'
import { clock, customSteps, finished, fresh, goTo, leftInAll, pause, running, start, tick } from '../../lib/airforce/timer'
import { typed } from '../../lib/airforce/looks'
import { minutesText } from '../../lib/study'
import { FormButtons, NumberField } from './Parts'

const QUIET = 'premium-planner:timer-quiet'
const remembered = () => {
  try {
    return localStorage.getItem(QUIET) === '1'
  } catch {
    return false
  }
}

/** Short beeps, made on the device; the sound has to be woken by a tap first. */
function useBeep() {
  const audio = useRef(null)
  const wake = () => {
    const Audio = window.AudioContext ?? window.webkitAudioContext
    if (!Audio) return
    audio.current ??= new Audio()
    audio.current.resume?.()
  }
  const beep = (pitch, long) => {
    const a = audio.current
    if (!a) return
    const o = a.createOscillator()
    const g = a.createGain()
    o.frequency.value = pitch
    o.connect(g)
    g.connect(a.destination)
    g.gain.setValueAtTime(0.25, a.currentTime)
    g.gain.exponentialRampToValueAtTime(0.001, a.currentTime + long)
    o.start()
    o.stop(a.currentTime + long)
  }
  useEffect(() => () => void audio.current?.close?.(), [])
  return { wake, beep }
}

function Runner({ steps, onFinish, finishText, onRunning }) {
  const [t, setT] = useState(() => fresh(steps))
  const [quiet, setQuiet] = useState(remembered)
  const [times, setTimes] = useState({}) // how long the open steps took, in seconds
  const { wake, beep } = useBeep()
  const last = useRef({ i: 0, s: null })
  const on = running(t)
  const over = finished(t, steps)
  const step = over ? null : steps[t.i]

  useEffect(() => {
    if (!on) return
    const id = setInterval(() => setT((x) => tick(x, steps, Date.now())), 200)
    return () => clearInterval(id)
  }, [on, steps])
  useEffect(() => onRunning(on || (t.i > 0 && !over)), [on, t.i, over, onRunning])
  // Keep the screen on while it runs, also after coming back to the app.
  useEffect(() => {
    if (!on || !navigator.wakeLock) return
    let lock = null
    let gone = false
    const ask = () => document.visibilityState === 'visible' && navigator.wakeLock.request('screen').then((l) => (gone ? l.release() : (lock = l)), () => {})
    ask()
    document.addEventListener('visibilitychange', ask)
    return () => {
      gone = true
      document.removeEventListener('visibilitychange', ask)
      lock?.release?.()
    }
  }, [on])
  // A beep for each of the last three seconds, and a longer one at each change.
  const seconds = step && !step.open ? Math.ceil(t.left / 1000) : null
  useEffect(() => {
    const was = last.current
    last.current = { i: t.i, s: seconds }
    if (was.i !== t.i) {
      if (!quiet) beep(over ? 1320 : 990, 0.6)
      navigator.vibrate?.(over ? [200, 100, 200] : 250)
    } else if (on && !quiet && seconds !== was.s && seconds <= 3 && seconds > 0) beep(660, 0.12)
  }, [t.i, seconds]) // eslint-disable-line react-hooks/exhaustive-deps

  const go = (i) => {
    const now = tick(t, steps, Date.now())
    if (step?.open && i > t.i) setTimes((x) => ({ ...x, [step.name]: Math.round(now.left / 1000) }))
    setT(goTo(now, steps, i, Date.now()))
  }
  const toggle = () => {
    wake()
    setT(on ? pause(t, steps, Date.now()) : start(t, Date.now()))
  }
  const again = () => {
    setTimes({})
    last.current = { i: 0, s: null }
    setT(fresh(steps))
  }

  return (
    <div className="af-timer" data-testid="af-timer">
      <div className={`af-clock is-${step?.type ?? 'done'}`}>
        <p className="af-clock-name">{over ? 'All done' : step.name}</p>
        <p className="af-clock-time" role="timer" aria-label={over ? 'Finished' : step.open ? 'Time so far' : 'Time left'}>
          {over ? '✓' : clock(t.left, step.open)}
        </p>
        <p className="af-clock-note" aria-live="polite">
          {over ? 'Nice work.' : [step.set, step.note].filter(Boolean).join(' · ')}
        </p>
        <p className="af-clock-next">{over ? '' : steps[t.i + 1] ? `Next: ${steps[t.i + 1].name}${steps[t.i + 1].seconds ? `, ${clock(steps[t.i + 1].seconds * 1000)}` : ''}` : 'Last step'}</p>
      </div>
      {over ? (
        <div className="af-timer-buttons">
          <button type="button" className="button button-ghost" onClick={again}>
            Start over
          </button>
          <button type="button" className="button button-primary" onClick={() => onFinish(times)}>
            {finishText}
          </button>
        </div>
      ) : (
        <div className="af-timer-buttons">
          <button type="button" className="button button-ghost" onClick={() => go(t.i - 1)} disabled={t.i === 0}>
            Back
          </button>
          <button type="button" className="button button-primary af-go" onClick={toggle}>
            {on ? 'Pause' : t.i === 0 && t.left === fresh(steps).left ? 'Start' : 'Resume'}
          </button>
          <button type="button" className="button button-ghost" onClick={() => go(t.i + 1)}>
            {step.open ? 'Next (finished)' : 'Next'}
          </button>
        </div>
      )}
      <p className="af-timer-foot">
        <span>
          {over ? '' : `Step ${t.i + 1} of ${steps.length} · about ${minutesText(Math.max(1, Math.round(leftInAll(t, steps) / 60_000)))} left`}
        </span>
        <button type="button" className="text-button" onClick={again}>
          Reset
        </button>
        <button
          type="button"
          className="text-button"
          aria-pressed={!quiet}
          onClick={() => {
            setQuiet(!quiet)
            try {
              localStorage.setItem(QUIET, quiet ? '0' : '1')
            } catch {
              /* only a convenience */
            }
          }}
        >
          Sound {quiet ? 'off' : 'on'}
        </button>
      </p>
      <ol className="af-steps">
        {steps.map((s, i) => (
          <li key={i} className={i === t.i ? 'is-now' : i < t.i ? 'is-past' : ''}>
            <button type="button" onClick={() => go(i)} aria-current={i === t.i ? 'step' : undefined}>
              <span>{s.name}</span>
              <small>{s.set}</small>
              <b>{s.open ? 'timed' : clock(s.seconds * 1000)}</b>
            </button>
          </li>
        ))}
      </ol>
    </div>
  )
}

/** Set up intervals of your own. */
function CustomForm({ onStart, onClose }) {
  const [work, setWork] = useState('60')
  const [rest, setRest] = useState('30')
  const [rounds, setRounds] = useState('5')
  const [error, setError] = useState('')
  const submit = (e) => {
    e.preventDefault()
    const v = { work: typed(work, 1, 7200), rest: typed(rest, 0, 7200) ?? 0, rounds: typed(rounds, 1, 99) }
    if (!(v.work && v.rounds && v.rest >= 0)) return setError('Enter whole numbers: work and rest in seconds, and 1 to 99 rounds.')
    onStart(customSteps(v))
  }
  return (
    <form className="task-form" onSubmit={submit} noValidate>
      <div className="af-three">
        <NumberField label="Work (seconds)" value={work} onChange={setWork} />
        <NumberField label="Rest (seconds)" value={rest} onChange={setRest} />
        <NumberField label="Rounds" value={rounds} onChange={setRounds} />
      </div>
      {error && <p className="field-error" role="alert">{error}</p>}
      <FormButtons onClose={onClose} save="Set timer" />
    </form>
  )
}

/** `steps` null = make your own intervals. `onFinish` gets the open steps' times. */
export function TimerDialog({ title, steps: given = null, onClose, onFinish = null, finishText = 'Close' }) {
  const [steps, setSteps] = useState(given)
  const [busy, setBusy] = useState(false)
  const [asking, setAsking] = useState(false)
  return (
    <Modal title={title} onClose={() => (busy ? setAsking(true) : onClose())} width={460} className="af-timer-dialog">
      {asking && (
        <div className="modal-ask" role="alertdialog" aria-label="Stop the timer?">
          <span>Stop the timer? It won’t remember where you were.</span>
          <span className="modal-ask-buttons">
            <button type="button" className="button button-ghost button-small" onClick={() => setAsking(false)} autoFocus>
              Keep going
            </button>
            <button type="button" className="button button-danger button-small" onClick={onClose}>
              Stop
            </button>
          </span>
        </div>
      )}
      {steps ? <Runner steps={steps} onRunning={setBusy} finishText={finishText} onFinish={(times) => (onFinish ? onFinish(times) : onClose())} /> : <CustomForm onStart={setSteps} onClose={onClose} />}
    </Modal>
  )
}
