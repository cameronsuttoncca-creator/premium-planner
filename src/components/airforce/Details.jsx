// One assignment in full (Step 225): what to do, how to finish it, and every way to move it. Plus the two
// forms that finish one: a study score, and how a workout went.

import { useState } from 'react'
import { Modal } from '../Modal'
import { Files } from '../Study'
import { minutesText, sortFiles, subjectName } from '../../lib/study'
import { addDays } from '../../lib/dates'
import { LEVEL_NAMES, dayText, doneWhen, goalOf, kindName, longDayText, lookOf, minutesOf, pagesText, statusOf, titleOf, typed } from '../../lib/airforce/looks'
import { EXAMS, linksFor, percentOf, planItem, weakest } from '../../lib/airforce/plan'
import { parseRun, runTime, scoreCheck, PASSING } from '../../lib/airforce/standards'
import { workoutAdvice } from '../../lib/airforce/schedule'
import { Checklist } from './Checklist'
import { DateBox, FormButtons, NumberField } from './Parts'

const FELT = [
  { id: 'easy', name: 'Easy' },
  { id: 'good', name: 'Good' },
  { id: 'hard', name: 'Too hard' },
]

/** Delay, pick a day, skip, or mark the day as not available. */
function MoveBox({ e, today, onMove, onSkip, onDayOut, check }) {
  const [date, setDate] = useState('')
  const from = e.date < today ? today : e.date
  const move = (d) => onMove(e, d)
  const no = date && check ? check(date) : null
  return (
    <section className="af-move" aria-label="Move it">
      <h3 className="st-sub">Can’t do it {e.date === today ? 'today' : 'that day'}?</h3>
      <div className="af-buttons">
        {[[1, '1 day later'], [2, '2 days'], [7, '1 week']].map(([n, name]) => (
          <button key={n} type="button" className="button button-ghost button-small" onClick={() => move(addDays(from, n))}>
            {name}
          </button>
        ))}
        <button type="button" className="button button-ghost button-small" onClick={() => onSkip(e)}>
          Skip it
        </button>
        <button type="button" className="button button-ghost button-small" onClick={() => onDayOut(from)}>
          I’m not available this day
        </button>
      </div>
      <div className="af-pick">
        <DateBox label="Or move it to" value={date} min={today} onChange={(d) => setDate(d ?? '')} data-saves-now="" />
        <button type="button" className="button button-ghost" disabled={!date || date < today || no?.ok === false} onClick={() => move(date)}>
          Move
        </button>
      </div>
      {no?.ok === false && <p className="field-error" role="alert">{no.why}</p>}
      {no?.ok && no.changed.map((x) => (
        <p key={x.date} className="bl-muted">
          {dayText(x.date)} {x.what}.
        </p>
      ))}
    </section>
  )
}

function StudyBody({ e, af, plan, onStep, onVideo }) {
  const x = e.item
  const r = af.items[x.id]
  const notes = sortFiles(af.files.filter((f) => (x.chapter && new RegExp(`\\b(ch|chapter)[ ._-]*0*${x.chapter}\\b`, 'i').test(f.name.replace(/_/g, ' '))) || (x.subject && f.subject === x.subject && x.kind !== 'lesson')))
  const links = linksFor(x)
  const waits = !e.done && x.after.filter((id) => !af.items[id]?.done && !af.items[id]?.skip).map((id) => planItem(id)?.title).filter(Boolean)
  const missed = x.again ? af.items[x.again] : null
  return (
    <>
      {e.part && !e.done && <p className="af-note">This day is too short for all of it. Do what fits in {minutesText(e.minutes)}, tick it off, and the rest waits for you.</p>}
      <Checklist item={x} record={r} onStep={onStep} onVideo={onVideo} />
      {x.pages && (
        <p>
          <b>In the book:</b> {pagesText(x.pages)}
          {x.chapter ? `, Chapter ${x.chapter}` : ''}
        </p>
      )}
      {x.note && (
        <p className="af-note">
          <b>Watch out:</b> {x.note}
        </p>
      )}
      {missed && <p className="bl-muted">Last time: {missed.right} of {missed.total}.</p>}
      {x.kind === 'weak' && !x.again && (
        <ul className="af-points">
          {weakest(af, plan.items).map((s) => (
            <li key={s.id}>
              {s.name}: {s.pct}%
            </li>
          ))}
          {!weakest(af, plan.items).length && <li>Your weakest subjects show here once you’ve entered some scores.</li>}
        </ul>
      )}
      {x.parts && (
        <table className="af-table">
          <thead>
            <tr>
              <th>Part</th>
              <th>Questions</th>
              <th>Minutes</th>
              {r?.parts && <th>Right</th>}
            </tr>
          </thead>
          <tbody>
            {x.parts.map(([id, n, m]) => (
              <tr key={id}>
                <td>{subjectName(id)}</td>
                <td>{n}</td>
                <td>{m}</td>
                {r?.parts && <td>{r.parts[id] ? `${r.parts[id].right} (${percentOf(r.parts[id])}%)` : '—'}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {x.know?.length > 0 && (
        <>
          <h3 className="st-sub">Key points</h3>
          <ul className="af-points">
            {x.know.map((k) => (
              <li key={k}>{k}</li>
            ))}
          </ul>
        </>
      )}
      {x.rules?.length > 0 && (
        <>
          <h3 className="st-sub">Rules to know</h3>
          <ul className="af-points">
            {x.rules.map((k) => (
              <li key={k}>{k}</li>
            ))}
          </ul>
        </>
      )}
      <h3 className="st-sub">Goal</h3>
      <p>{goalOf(x)}</p>
      <h3 className="st-sub">Done when</h3>
      <p>{doneWhen(x)}</p>
      {waits?.length > 0 && <p className="bl-muted">Comes after: {waits.join(', ')}.</p>}
      {(notes.length > 0 || links.length > 0) && <h3 className="st-sub">Your notes, videos and guides</h3>}
      {notes.length > 0 && <Files files={notes} />}
      {links.length > 0 && (
        <ul className="af-links">
          {links.map((l) => (
            <li key={l.url}>
              <a href={l.url} target="_blank" rel="noopener noreferrer">
                {l.name}
              </a>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}

function WorkoutBody({ e, af }) {
  const s = e.session
  const log = e.log
  const check = af.checks[e.date]
  return (
    <>
      {log && (
        <p className="af-do">
          {[FELT.find((f) => f.id === log.felt)?.name, log.pushups != null && `${log.pushups} push-ups`, log.situps != null && `${log.situps} sit-ups`, log.miles && `${log.miles} miles`, log.minutes && minutesText(log.minutes)].filter(Boolean).join(' · ')}
        </p>
      )}
      {log?.note && <p className="af-do">{log.note}</p>}
      {log && check && <CheckResult check={check} group={af.group} />}
      <ol className="af-parts">
        {s.parts.map((p, i) => (
          <li key={i}>
            <b>{p.name}</b>
            <span>{p.amount}</span>
            {p.how && <small>{p.how}</small>}
          </li>
        ))}
      </ol>
      <h3 className="st-sub">Recovery</h3>
      <p>{s.recovery}</p>
      <h3 className="st-sub">Done when</h3>
      <p>{s.complete}</p>
      <p className="bl-muted">
        {s.kind === 'check' ? 'The same three events as the Air Force’s fitness test.' : s.added ? 'This week was added after the Air Force’s 14-week plan, to build up to 2 miles.' : `Week ${s.week} of the Air Force’s 14-week plan${s.kind === 'light' ? ', cut down because you trained the day before' : ''}.`}
      </p>
    </>
  )
}

export function CheckResult({ check, group }) {
  const s = scoreCheck(check, group)
  const points = (n) => (n == null ? '' : ` (${n} ${n === 1 ? 'point' : 'points'})`)
  return (
    <p className="af-do">
      {[check.pushups != null && `${check.pushups} push-ups${points(s.pushups)}`, check.situps != null && `${check.situps} sit-ups${points(s.situps)}`, check.run && `2 miles in ${runTime(check.run)}${points(s.run)}`, s.waist != null && `waist${points(s.waist)}`].filter(Boolean).join(' · ')}
      {s.total != null && (
        <b>
          {' '}
          Total {s.total} of 100: {s.passed ? 'a pass' : `not a pass yet (${PASSING} and every minimum)`}.
        </b>
      )}
    </p>
  )
}

/** The panel for one assignment. */
export function Details({ e, af, plan, today, onClose, onFinish, onUndo, onTimer, onMove, onSkip, onDayOut, onStep, onVideo }) {
  const study = e.type === 'study'
  const status = statusOf(e)
  const minutes = minutesOf(e)
  const timer = study ? e.item.kind === 'exam' || e.item.questions : true
  return (
    <Modal title={titleOf(e)} onClose={onClose} width={560} presentation="drawer" className="af-details">
      <div data-testid="af-details" style={{ '--af': lookOf(e).color }}>
        <p className="af-meta">
          <span className="af-chip">{study ? lookOf(e).name : e.session.category}</span>
          <span>{longDayText(e.date)}</span>
          <span>{minutesText(minutes)}</span>
          {study && <span>{kindName(e)}</span>}
          {study && <span>{LEVEL_NAMES[e.item.level]}</span>}
          {status && <em className="af-tag">{status}</em>}
          {study && percentOf(af.items[e.item.id]) != null && <em className="af-tag">{percentOf(af.items[e.item.id])}%</em>}
        </p>
        <div className="af-main-buttons">
          {e.done ? (
            <>
              <button type="button" className="button button-ghost" onClick={() => onUndo(e)}>
                Not done after all
              </button>
              {!e.part && (
                <button type="button" className="button button-ghost" onClick={() => onFinish(e)}>
                  Change what I entered
                </button>
              )}
            </>
          ) : (
            <button type="button" className="button button-primary" onClick={() => onFinish(e)}>
              {e.part ? 'Done for today' : study && (e.item.questions || e.item.parts) ? 'Enter score and finish' : 'Mark done'}
            </button>
          )}
          {timer && !e.done && (
            <button type="button" className="button button-ghost" onClick={() => onTimer(e)}>
              Start timer
            </button>
          )}
        </div>
        {study ? <StudyBody e={e} af={af} plan={plan} onStep={onStep} onVideo={onVideo} /> : <WorkoutBody e={e} af={af} />}
        {!e.done && <MoveBox e={e} today={today} onMove={onMove} onSkip={onSkip} onDayOut={onDayOut} check={study ? null : (d) => (d === e.date ? { ok: false, why: 'It’s already on that day.' } : workoutAdvice(af, plan, d, e.date))} />}
      </div>
    </Modal>
  )
}

/** Finish an assignment that has a score. */
export function ScoreDialog({ e, af, today, onSave, onClose }) {
  const x = e.item
  const was = af.items[x.id] ?? {}
  const exam = EXAMS.find((i) => i.id === x.id)
  const [right, setRight] = useState(was.right ?? '')
  const [parts, setParts] = useState(() => Object.fromEntries((exam?.parts ?? []).map(([id]) => [id, was.parts?.[id]?.right ?? ''])))
  const [minutes, setMinutes] = useState(was.minutes ?? '')
  const [date, setDate] = useState(was.done ?? today)
  const [error, setError] = useState('')
  const submit = (ev) => {
    ev.preventDefault()
    const spent = typed(minutes, 1, 1440)
    if (Number.isNaN(spent)) return setError('Enter the minutes as a whole number, or leave it empty.')
    if (!date || date > today) return setError('Pick today or an earlier day.')
    const out = { minutes: spent }
    if (exam) {
      out.parts = {}
      for (const [id, n] of exam.parts) {
        const v = typed(parts[id], 0, n)
        if (Number.isNaN(v)) return setError(`${subjectName(id)} has ${n} questions: enter 0 to ${n}.`)
        if (v != null) out.parts[id] = { right: v, total: n }
      }
      if (!Object.keys(out.parts).length) return setError('Enter how many you got right in at least one part.')
    } else if (x.questions) {
      const v = typed(right, 0, x.questions)
      if (v == null || Number.isNaN(v)) return setError(`Enter how many of the ${x.questions} you got right.`)
      Object.assign(out, { right: v, total: x.questions })
    }
    onSave(e, date, out)
  }
  return (
    <Modal title={exam ? `${x.title}: your scores` : x.questions ? 'How did it go?' : x.title} onClose={onClose} width={460}>
      <form className="task-form" onSubmit={submit} noValidate>
        {exam ? (
          <div className="af-scores">
            {exam.parts.map(([id, n]) => (
              <NumberField key={id} label={`${subjectName(id)} (of ${n})`} min="0" max={n} value={parts[id]} onChange={(v) => setParts({ ...parts, [id]: v })} />
            ))}
          </div>
        ) : (
          x.questions && <NumberField label={`Right answers, out of ${x.questions}`} min="0" max={x.questions} value={right} onChange={setRight} hint={x.note} />
        )}
        <div className="field-row">
          <NumberField label="Minutes it took (optional)" value={minutes} onChange={setMinutes} placeholder={String(x.minutes)} />
          <DateBox label="Done on" value={date} max={today} onChange={setDate} />
        </div>
        {error && <p className="field-error" role="alert">{error}</p>}
        <FormButtons onClose={onClose} save="Save and finish" />
      </form>
    </Modal>
  )
}

/** Finish a workout or a fitness check, or (with no workout) add a check on its own. */
export function WorkoutDialog({ e = null, af, today, times = {}, onSave, onClose }) {
  const isCheck = !e || e.session.kind === 'check'
  const was = e?.log ?? {}
  const wasCheck = (e?.done && af.checks[e.date]) || {}
  const [felt, setFelt] = useState(was.felt ?? 'good')
  const [push, setPush] = useState((isCheck ? wasCheck.pushups : was.pushups) ?? '')
  const [sit, setSit] = useState((isCheck ? wasCheck.situps : was.situps) ?? '')
  const timed = Object.values(times)[0]
  const [run, setRun] = useState(wasCheck.run ? runTime(wasCheck.run) : isCheck && timed ? runTime(timed) : '')
  const [miles, setMiles] = useState(was.miles ?? '')
  const [minutes, setMinutes] = useState(was.minutes ?? '')
  const [waist, setWaist] = useState(wasCheck.waist ?? '')
  const [height, setHeight] = useState(wasCheck.height ?? Object.keys(af.checks).sort().map((d) => af.checks[d].height).findLast(Boolean) ?? '')
  const [note, setNote] = useState(was.note ?? '')
  const [date, setDate] = useState(e?.done ? e.date : e && e.date < today ? e.date : today)
  const [error, setError] = useState('')
  const decimal = (v, max) => (String(v).trim() === '' ? null : Number(v) > 0 && Number(v) <= max ? Number(v) : NaN)
  const submit = (ev) => {
    ev.preventDefault()
    const v = { pushups: typed(push, 0, 2000), situps: typed(sit, 0, 2000), miles: decimal(miles, 100), minutes: typed(minutes, 1, 600) }
    if (Object.values(v).some(Number.isNaN)) return setError('Check the numbers: whole numbers for reps and minutes, miles like 1.5.')
    if (!date || date > today) return setError('Pick today or an earlier day.')
    if (e && af.workouts[date] && !(e.done && date === e.date)) return setError('There’s already a workout on that day.')
    const log = e && { kind: e.session.kind, week: e.session.week, felt, ...Object.fromEntries(Object.entries(isCheck ? { minutes: v.minutes, miles: null } : v).filter(([, x]) => x != null)), ...(note.trim() ? { note: note.trim() } : {}) }
    if (!isCheck) return onSave(e, date, log)
    const seconds = run.trim() ? parseRun(run) : null
    if (run.trim() && (!seconds || seconds < 300)) return setError('Enter the 2-mile time as minutes and seconds, like 19:45.')
    const body = { waist: decimal(waist, 90), height: decimal(height, 100) }
    if (Object.values(body).some(Number.isNaN) || (body.waist && body.waist < 15) || (body.height && body.height < 40)) return setError('Enter your waist and height in inches.')
    const check = Object.fromEntries(Object.entries({ pushups: v.pushups, situps: v.situps, run: seconds, ...body }).filter(([, x]) => x != null))
    if (check.pushups == null && check.situps == null && !check.run) return setError('Enter at least one result.')
    onSave(e, date, log, check)
  }
  return (
    <Modal title={isCheck ? 'Fitness check results' : 'How was the workout?'} onClose={onClose} width={480}>
      <form className="task-form" onSubmit={submit} noValidate>
        {e && (
          <fieldset className="field af-felt">
            <legend className="field-label">How did it feel?</legend>
            {FELT.map((f) => (
              <label key={f.id}>
                <input type="radio" name="felt" value={f.id} checked={felt === f.id} onChange={() => setFelt(f.id)} /> {f.name}
              </label>
            ))}
            <span className="af-hint">You move up a week after three sessions that were easy or good.</span>
          </fieldset>
        )}
        <div className="field-row">
          <NumberField label={isCheck ? 'Push-ups in 1 minute' : 'Push-ups in all (optional)'} value={push} onChange={setPush} />
          <NumberField label={isCheck ? 'Sit-ups in 1 minute' : 'Sit-ups in all (optional)'} value={sit} onChange={setSit} />
        </div>
        {isCheck ? (
          <>
            <label className="field">
              <span className="field-label">2-mile time (minutes:seconds)</span>
              <input type="text" value={run} onChange={(ev) => setRun(ev.target.value)} placeholder="24:30" autoComplete="off" />
            </label>
            <details className="af-more">
              <summary>Waist and height, for the full score (optional)</summary>
              <div className="field-row">
                <NumberField label="Waist (inches)" inputMode="decimal" step="0.5" value={waist} onChange={setWaist} />
                <NumberField label="Height (inches)" inputMode="decimal" step="0.5" value={height} onChange={setHeight} />
              </div>
            </details>
          </>
        ) : (
          <div className="field-row">
            <NumberField label="Miles covered (optional)" inputMode="decimal" step="0.1" value={miles} onChange={setMiles} />
            <NumberField label="Minutes (optional)" value={minutes} onChange={setMinutes} placeholder={String(e.session.minutes)} />
          </div>
        )}
        {e && (
          <label className="field">
            <span className="field-label">Notes (optional)</span>
            <input type="text" value={note} onChange={(ev) => setNote(ev.target.value)} maxLength={500} />
          </label>
        )}
        <DateBox label="Done on" value={date} max={today} onChange={setDate} />
        {error && <p className="field-error" role="alert">{error}</p>}
        <FormButtons onClose={onClose} save="Save" />
      </form>
    </Modal>
  )
}
