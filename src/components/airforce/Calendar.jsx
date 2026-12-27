// The Air Force calendar (Step 225): month (what opens first) or week, showing study and workouts
// together or one of them. Every view draws the same plan, so a change shows everywhere at once.

import { useState } from 'react'
import { addDays, fromDateKey } from '../../lib/dates'
import { SHOWS, STUDY_LOOKS, WORKOUT_LOOKS, dayText, longDayText, lookOf, minutesOf, monthText, shortOf, titleOf } from '../../lib/airforce/looks'
import { dayInfo, readyBy } from '../../lib/airforce/schedule'
import { dayKind } from '../../lib/airforce'
import { minutesText } from '../../lib/study'
import { ChevronIcon } from '../Icons'
import { Choice, EntryRow } from './Parts'

const sunday = (d) => addDays(d, -fromDateKey(d).getDay())

/** What's special about a day: a vacation, a changed work day, a big date. */
function dayTags(af, plan, date) {
  const info = dayInfo(af, date)
  return [
    af.test === date && { text: 'ASVAB', big: true },
    af.ship === date && { text: 'Basic Training', big: true },
    readyBy(af) === date && !af.test && { text: 'Ready by', big: true },
    plan.finish === date && { text: 'Study plan ends', big: true },
    plan.end === date && { text: 'Week 20 done', big: true },
    info.away && { text: info.away.name, away: true },
    info.kind && { text: dayKind(info.kind).name },
  ].filter(Boolean)
}
/** A day inside the plan with no workout planned. */
const isRest = (af, plan, date) => date >= (af.start ?? plan.today) && !dayInfo(af, date).away && !(plan.days.get(date) ?? []).some((e) => e.type === 'workout') && date <= plan.stop

function DayList({ date, entries, af, plan, show, onOpen, onTick, onLater, onDay, today }) {
  const tags = dayTags(af, plan, date)
  const minutes = entries.filter((e) => e.type === 'study').reduce((n, e) => n + minutesOf(e), 0)
  return (
    <section className={`af-day ${date === today ? 'is-today' : ''}`} aria-label={longDayText(date)} data-testid="af-day" data-date={date}>
      <header>
        <button type="button" className="af-day-name" onClick={() => onDay(date)}>
          {date === today ? `Today, ${dayText(date).split(', ')[1]}` : dayText(date, today)}
        </button>
        {tags.map((t) => (
          <em key={t.text} className={`af-tag ${t.big ? 'is-big' : ''}`}>
            {t.text}
          </em>
        ))}
        <span className="bl-muted">{minutes ? `${minutesText(minutes)} of study` : ''}</span>
        <button type="button" className="text-button" onClick={() => onDay(date)} aria-label={`Change ${longDayText(date)}`}>
          Change day
        </button>
      </header>
      {entries.length > 0 && (
        <ul className="af-rows">
          {entries.map((e) => (
            <EntryRow key={e.id} e={e} onOpen={onOpen} onTick={onTick} onLater={date >= today ? onLater : null} />
          ))}
        </ul>
      )}
      {show !== 'study' && isRest(af, plan, date) && <p className="af-rest">Rest day: no workout. A walk or easy stretching is fine.</p>}
      {!entries.length && show === 'study' && <p className="af-rest">No study planned.</p>}
    </section>
  )
}

export function CalendarTab({ af, plan, today, narrow, view, setView, ...on }) {
  const { mode, show, anchor } = view
  const [picked, setPicked] = useState(null)
  const month = anchor.slice(0, 7)
  const keep = (e) => show === 'all' || e.type === show
  const list = (d) => (plan.days.get(d) ?? []).filter(keep)
  const shift = (n) => {
    setPicked(null)
    if (mode === 'week') return setView({ ...view, anchor: addDays(anchor, 7 * n) })
    const [y, m] = month.split('-').map(Number)
    const next = new Date(y, m - 1 + n, 1)
    const key = `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}`
    setView({ ...view, anchor: key === today.slice(0, 7) ? today : `${key}-01` })
  }
  const first = mode === 'month' ? sunday(`${month}-01`) : sunday(anchor)
  const weeks = []
  if (mode === 'month') for (let w = first; w.slice(0, 7) <= month; w = addDays(w, 7)) weeks.push(Array.from({ length: 7 }, (_, i) => addDays(w, i)))
  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(first, i))
  const title = mode === 'month' ? monthText(`${month}-01`) : `${dayText(first).split(', ')[1]} – ${dayText(weekDays[6]).split(', ')[1]}`
  const shownDays = mode === 'month' ? weeks.flat().filter((d) => d.slice(0, 7) === month) : weekDays
  const inView = shownDays.flatMap(list)
  const done = inView.filter((e) => e.done).length
  const selected = picked && picked.slice(0, 7) === month ? picked : null
  const legend = [...(show === 'workout' ? [] : Object.values(STUDY_LOOKS)), ...(show === 'study' ? [] : Object.values(WORKOUT_LOOKS))]

  return (
    <section className="bl-card af-cal" aria-label={SHOWS.find((s) => s.id === show).title} data-testid="af-calendar">
      <div className="af-cal-bar">
        <div className="af-cal-move">
          <button type="button" className="icon-button" onClick={() => shift(-1)} aria-label={`Previous ${mode}`}>
            <ChevronIcon style={{ transform: 'rotate(90deg)' }} />
          </button>
          <h2>{title}</h2>
          <button type="button" className="icon-button" onClick={() => shift(1)} aria-label={`Next ${mode}`}>
            <ChevronIcon style={{ transform: 'rotate(-90deg)' }} />
          </button>
          <button type="button" className="button button-ghost button-small" onClick={() => (setPicked(null), setView({ ...view, anchor: today }))}>
            Today
          </button>
        </div>
        <Choice label="Calendar shows" options={SHOWS} value={show} onPick={(id) => setView({ ...view, show: id })} />
        <Choice label="Month or week" options={[{ id: 'month', name: 'Month' }, { id: 'week', name: 'Week' }]} value={mode} onPick={(id) => setView({ ...view, mode: id, anchor: id === 'week' && month === today.slice(0, 7) ? today : (selected ?? anchor) })} />
      </div>
      <p className="bl-muted af-cal-done">
        {inView.length ? `${done} of ${inView.length} done this ${mode} (${Math.round((done / inView.length) * 100)}%)` : `Nothing planned this ${mode}`}
      </p>

      {mode === 'month' ? (
        <>
          <div className="af-grid" role="grid" aria-label={title}>
            <div role="row" className="af-grid-row af-grid-head">
              {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
                <span key={d} role="columnheader">
                  {narrow ? d[0] : d}
                </span>
              ))}
            </div>
            {weeks.map((w) => (
              <div key={w[0]} role="row" className="af-grid-row">
                {w.map((d) => {
                  if (d.slice(0, 7) !== month) return <div key={d} role="gridcell" className="af-cell is-outside" />
                  const entries = list(d)
                  const tags = dayTags(af, plan, d)
                  const label = `${longDayText(d)}: ${[...tags.map((t) => t.text), ...entries.map((e) => `${titleOf(e)}${e.done ? ', done' : ''}`)].join('; ') || 'nothing planned'}`
                  const cls = `af-cell ${d === today ? 'is-today' : ''} ${tags.some((t) => t.away) ? 'is-away' : ''} ${d < today ? 'is-past' : ''} ${narrow && selected === d ? 'is-picked' : ''}`
                  if (narrow)
                    return (
                      <div key={d} role="gridcell" className={cls}>
                        <button type="button" onClick={() => setPicked(d)} aria-label={label} aria-pressed={selected === d} data-date={d}>
                          <span className="af-num">{Number(d.slice(8))}</span>
                          <span className="af-dots" aria-hidden="true">
                            {entries.slice(0, 4).map((e) => (
                              <i key={e.id} className={`is-${e.type} ${e.done ? 'is-done' : ''}`} style={{ '--af': lookOf(e).color }}>
                                {e.done ? '✓' : ''}
                              </i>
                            ))}
                          </span>
                        </button>
                      </div>
                    )
                  return (
                    <div key={d} role="gridcell" className={cls} data-date={d}>
                      <button type="button" className="af-cell-day" onClick={() => on.onDay(d)} aria-label={`Change ${longDayText(d)}`}>
                        <span className="af-num">{Number(d.slice(8))}</span>
                        {tags.length > 0 ? <em className={tags[0].big ? 'is-big' : ''}>{tags.map((t) => t.text).join(', ')}</em> : show !== 'study' && isRest(af, plan, d) && <em className="is-quiet">Rest</em>}
                      </button>
                      {entries.map((e) => (
                        <button
                          key={e.id}
                          type="button"
                          className={`af-entry is-${e.type} ${e.item?.kind === 'exam' ? 'is-exam' : ''} ${e.done ? 'is-done' : ''}`}
                          style={{ '--af': lookOf(e).color }}
                          data-id={e.id}
                          onClick={() => on.onOpen(e)}
                          title={`${titleOf(e)} (${minutesText(minutesOf(e))})`}
                          aria-label={`${titleOf(e)}${e.done ? ', done' : e.late ? ', carried over' : e.moved ? ', moved' : ''}`}
                        >
                          {e.done ? '✓ ' : e.late || e.moved ? '↷ ' : ''}
                          {shortOf(e)}
                        </button>
                      ))}
                    </div>
                  )
                })}
              </div>
            ))}
          </div>
          {narrow && selected && <DayList date={selected} entries={list(selected)} af={af} plan={plan} show={show} today={today} {...on} />}
        </>
      ) : (
        <div className="af-week">
          {weekDays.map((d) => (
            <DayList key={d} date={d} entries={list(d)} af={af} plan={plan} show={show} today={today} {...on} />
          ))}
        </div>
      )}

      <details className="af-legend">
        <summary>What the colors mean</summary>
        <ul>
          {legend.map((l) => (
            <li key={l.name}>
              <i style={{ '--af': l.color }} aria-hidden="true" /> {l.name}
            </li>
          ))}
          <li>✓ done</li>
          <li>↷ moved or carried over</li>
        </ul>
      </details>
    </section>
  )
}
