// Changing one day (Step 225): a day off, off early, overtime, not available, or your own number of
// minutes; whether to work out; and moving everything on it.

import { useState } from 'react'
import { Modal } from '../Modal'
import { DAY_KINDS, kindMinutes } from '../../lib/airforce'
import { addDays, fromDateKey } from '../../lib/dates'
import { dayText, longDayText, typed } from '../../lib/airforce/looks'
import { dayInfo, workoutAdvice } from '../../lib/airforce/schedule'
import { minutesText } from '../../lib/study'
import { EntryRow, NumberField } from './Parts'

export function DayDialog({ date, af, plan, today, onDay, onMoveAll, onOpen, onTick, onClose }) {
  const info = dayInfo(af, date)
  const own = af.days[date] ?? {}
  const entries = plan.days.get(date) ?? []
  const [minutes, setMinutes] = useState(String(info.limit))
  const past = date < today
  const workout = entries.find((e) => e.type === 'workout')
  const openStudy = entries.filter((e) => e.type === 'study' && !e.done)
  const advice = !past && !workout ? workoutAdvice(af, plan, date) : null
  const kind = own.kind ?? (own.minutes != null ? 'own' : null)
  const pick = (id) => {
    const k = DAY_KINDS.find((x) => x.id === id)
    const weekday = fromDateKey(date).getDay()
    const most = k ? kindMinutes(af, id, weekday) : af.minutes[weekday]
    onDay(date, k ? { kind: k.id, minutes: null, ...(k.id === 'out' ? { workout: null } : {}) } : { kind: null, minutes: null, workout: null }, k ? `${dayText(date)}: ${k.name.toLowerCase()}, up to ${minutesText(most)} of study.` : `${dayText(date)} is back to normal.`)
    setMinutes(String(most))
  }
  const n = typed(minutes, 0, 600)
  return (
    <Modal title={longDayText(date)} onClose={onClose} width={500} className="af-daydialog">
      <div data-testid="af-daydialog">
        {info.away && (
          <p className="af-note">
            {info.away.name}: {info.away.minutes || info.away.workout ? 'partly active' : 'a full break'}. What you choose here is an exception for this day only.
          </p>
        )}
        {entries.length > 0 ? (
          <ul className="af-rows">
            {entries.map((e) => (
              <EntryRow key={e.id} e={e} onOpen={onOpen} onTick={onTick} />
            ))}
          </ul>
        ) : (
          <p className="bl-muted">Nothing planned.</p>
        )}
        {!past && (
          <>
            <h3 className="st-sub">What kind of day is it?</h3>
            <div className="af-buttons" role="group" aria-label="Kind of day">
              <button type="button" className="af-pill" aria-pressed={!kind} onClick={() => pick(null)}>
                Normal
              </button>
              {DAY_KINDS.map((k) => (
                <button key={k.id} type="button" className="af-pill" aria-pressed={kind === k.id} onClick={() => pick(k.id)}>
                  {k.name}
                </button>
              ))}
            </div>
            <div className="af-pick">
              <NumberField label="Most study time that day (minutes)" value={minutes} onChange={setMinutes} data-saves-now="" />
              <button type="button" className="button button-ghost" disabled={n == null || Number.isNaN(n) || n === info.limit} onClick={() => onDay(date, { minutes: n, ...(own.kind === 'out' && n ? { kind: null } : {}) }, `${dayText(date)}: up to ${minutesText(n)} of study.`)}>
                Set
              </button>
            </div>
            <h3 className="st-sub">Workout</h3>
            {workout ? (
              <p className="af-line">
                <span>{workout.done ? 'Done.' : workout.session.title}</span>
                {!workout.done && (
                  <button type="button" className="button button-ghost button-small" onClick={() => onDay(date, { workout: false }, `No workout on ${dayText(date)}. The program carries on with the next one.`)}>
                    No workout this day
                  </button>
                )}
              </p>
            ) : (
              <>
                <p className="af-line">
                  <span>{advice.ok ? `You could do: ${advice.session.title}, ${minutesText(advice.session.minutes)}.` : advice.why}</span>
                  {advice.ok && (
                    <button type="button" className="button button-ghost button-small" onClick={() => onDay(date, { workout: true }, `Workout added on ${dayText(date)}.`)}>
                      Add a workout
                    </button>
                  )}
                </p>
                {advice.ok && advice.changed.map((x) => (
                  <p key={x.date} className="bl-muted">
                    {dayText(x.date)} {x.what}.
                  </p>
                ))}
              </>
            )}
            {openStudy.length > 0 && (
              <>
                <h3 className="st-sub">Move all of this day’s study</h3>
                <div className="af-buttons">
                  {[[1, '1 day later'], [2, '2 days'], [7, '1 week']].map(([d, name]) => (
                    <button key={d} type="button" className="button button-ghost button-small" onClick={() => onMoveAll(date, d, addDays(date, d))}>
                      {name}
                    </button>
                  ))}
                </div>
              </>
            )}
          </>
        )}
      </div>
    </Modal>
  )
}
