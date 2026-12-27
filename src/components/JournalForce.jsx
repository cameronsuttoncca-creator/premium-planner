// Step 246: the Air Force chapter's four openings in the Heirloom: the study calendar beside a panel of gauges (801), the road
// through the study book (803), the drawers of flashcards (805) and the fitness page (807). The plan, the buttons
// and the pop-ups are the page's own (AirForce.jsx, airforce/Tabs.jsx); only where they lie and the drawings are here.

import { useState } from 'react'
import { answerCard, decks, dueCards, practiceOf } from '../lib/airforce/cards'
import { CHAPTERS } from '../lib/airforce/curriculum'
import { dayText } from '../lib/airforce/looks'
import { overview } from '../lib/airforce/overview'
import { EXAMS, studyMinutes } from '../lib/airforce/plan'
import { limitsFor } from '../lib/airforce/standards'
import { LAST_WEEK } from '../lib/airforce/workouts'
import { needle, scoreChart, studyRoad } from '../lib/journalLast'
import { minutesText } from '../lib/study'
import { Clip, Tape } from './BookParts'
import { RoundStamp, Spread } from './JournalMoney'
import { LogCards, LogDialogs, NotesCard } from './Study'
import { DueCards, MyCards, Practice } from './airforce/Cards'
import { Added, AsvabFacts, Away, Chapters, CheckWords, Checks, Delayed, Exams, Milestones, Program, Records, Rows, Skipped, Stand, Subjects, WorkoutsDone } from './airforce/Tabs'

const ARC = 'M-49.1 34.4A60 60 0 1 1 49.1 34.4'
const TICKS = Array.from({ length: 11 }, (_, i) => i)

function Gauge({ name, pct, sub }) {
  return (
    <li>
      <svg viewBox="-84 -84 168 168" role="img" aria-label={`${name}: ${pct}%`}>
        <circle r="79" fill="#1d1a19" stroke="#b9b3a6" strokeWidth="7" />
        <circle r="71" fill="#28231f" stroke="#0d0b0a" strokeWidth="2" />
        <path d={ARC} fill="none" stroke="#5a5148" strokeWidth="7" />
        {TICKS.map((i) => (
          <path key={i} d={`M0-64V${i % 5 ? -55 : -48}`} transform={`rotate(${-125 + i * 25})`} stroke="#f6e7c6" strokeWidth={i % 5 ? 1.6 : 3} />
        ))}
        <g className="jf-dial-n">
          <text x="-30" y="26">0</text>
          <text y="-31">50</text>
          <text x="29" y="26">100</text>
        </g>
        <text className="jf-dial-big" y="58">{pct}%</text>
        <path d="M-4 8 0-56 4 8Z" fill="#e2603f" transform={`rotate(${needle(pct)})`} />
        <circle r="8" fill="#b9b3a6" />
      </svg>
      <b>{name}</b>
      <small>{sub}</small>
    </li>
  )
}

/** 801: the calendar and today's orders, beside the gauges and what's ahead. */
export function ForceCalendar({ af, plan, today, on, notes, calendar, orders, sheet, onVacations }) {
  const o = overview(af, plan, today)
  const month = new Date(`${today}T12:00:00`).toLocaleDateString('en-US', { month: 'long' })
  return (
    <Spread
      className="jf-orders"
      left={
        <>
          {notes}
          {calendar}
          {orders}
        </>
      }
      right={
        <>
          <ul className="jf-panel" aria-label="Overall" data-testid="af-gauges">
            <Gauge name="Everything" pct={o.allPct} sub={`${o.total} of ${o.all} done`} />
            <Gauge name={month} pct={o.monthPct} sub={`${o.monthDone} of ${o.monthAll} done`} />
            <Gauge name="Study" pct={o.studyPct} sub={`${minutesText(studyMinutes(af)) || '0 min'} so far`} />
            <Gauge name="Workouts" pct={o.workoutsPct} sub={`${o.workoutsDone} done, week ${o.state.n} of ${LAST_WEEK}`} />
          </ul>
          <div className="jm-pair jf-ahead">
            <section className="bl-card jf-points" aria-label="Milestones">
              <h2>Checkpoints</h2>
              <Milestones o={o} today={today} />
            </section>
            <section className="bl-card jf-moved" aria-label="Moved and away">
              <h2>Moved or away</h2>
              <Delayed o={o} on={on} />
              <h3>Vacations</h3>
              <Away o={o} today={today} />
              <button type="button" className="text-button" onClick={onVacations}>
                Add or change
              </button>
            </section>
          </div>
          {sheet}
        </>
      }
    />
  )
}

/** The way through the study book: every chapter and test is a stop that opens it. */
function Road({ af, plan, today, on, target }) {
  const { stops, rows } = studyRoad(CHAPTERS, EXAMS, plan.items, af.items)
  const at = stops.find((s) => s.here)
  const chapters = stops.filter((s) => !s.test)
  const entry = (id) => plan.entries.find((e) => e.id === id)
  const end = stops.at(-1)
  const label = `${chapters.filter((s) => s.done).length} of ${chapters.length} chapters done${at ? `; you are at ${at.test ? at.name : `chapter ${at.name}`}` : ''}`
  return (
    <section className="jf-road" style={{ '--rows': rows }} aria-label={label} data-testid="jl-trail">
      <svg className="jf-line" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <polyline points={stops.map((s) => `${s.x},${s.y}`).join(' ')} vectorEffect="non-scaling-stroke" />
      </svg>
      <span className="jf-flag" style={{ left: `${end.x}%`, top: `${end.y}%` }} aria-hidden="true">
        <svg width="78" height="66" viewBox="0 0 78 66">
          <path d="M3 66V2" stroke="#fbeccb" strokeWidth="3" />
          <path d="M3 3h72L60 18l15 15H3Z" fill="#b5432f" />
        </svg>
        <b>{target ?? 'Ready'}</b>
      </span>
      <ol>
        {stops.map((s) => {
          const e = s.id && entry(s.id)
          const word = `${s.test ? '' : `Chapter ${s.name}: `}${s.title}${s.done ? ', done' : s.here ? ', you are here' : ''}`
          const inside = (
            <>
              <i aria-hidden="true">{s.done ? '✓' : s.test ? '★' : s.name}</i>
              <span>{s.title}</span>
            </>
          )
          return (
            <li key={s.key} className={`${s.test ? 'is-test' : ''} ${s.done ? 'is-done' : ''} ${s.here ? 'is-here' : ''}`} style={{ left: `${s.x}%`, top: `${s.y}%` }}>
              {e ? (
                <button type="button" onClick={() => on.onOpen(e)} aria-label={word} title={`${word} (${dayText(e.date, today)})`}>
                  {inside}
                </button>
              ) : (
                <p aria-label={word}>{inside}</p>
              )}
            </li>
          )
        })}
      </ol>
    </section>
  )
}

function ScoreLine({ af }) {
  const chart = scoreChart(af)
  if (!chart) return null
  const { goal, points } = chart
  const said = `Practice AFQT scores ${points.map((p) => p.value).join(', ')}${goal ? `, goal ${goal.value}` : ''}`
  return (
    <figure className="jf-scores" role="img" aria-label={said} data-testid="af-scores">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        {goal && <path className="is-goal" d={`M0 ${goal.y}H100`} vectorEffect="non-scaling-stroke" />}
        <polyline points={points.map((p) => `${p.x},${p.y}`).join(' ')} vectorEffect="non-scaling-stroke" />
      </svg>
      {goal && (
        <em style={{ top: `${goal.y}%` }} aria-hidden="true">
          goal, {goal.value}
        </em>
      )}
      {points.map((p) => (
        <b key={p.id} style={{ left: `${p.x}%`, top: `${p.y}%` }} aria-hidden="true">
          <span>{p.value}</span>
        </b>
      ))}
    </figure>
  )
}

/** 803: the road, and the practice tests, notes and study time on ruled paper. */
export function ForceStudy({ af, plan, today, google, onChange, on, onPutBack }) {
  const [open, setOpen] = useState(null)
  const o = overview(af, plan, today)
  const say = (d) => (d === today ? 'Today' : dayText(d, today))
  return (
    <>
      <Spread
        className="jf-study"
        data-testid="af-study"
        left={
          <>
            <Road af={af} plan={plan} today={today} on={on} target={af.afqt} />
            <Subjects af={af} plan={plan} today={today} />
            <Chapters af={af} plan={plan} today={today} on={on} />
          </>
        }
        right={
          <>
            <ScoreLine af={af} />
            <div className="jm-pair">
              <div className="jm-stack">
                <div className="jf-clipped">
                  <Clip />
                  <Exams af={af} plan={plan} today={today} on={on} />
                </div>
                <section className="bl-card jf-facts" aria-label="ASVAB">
                  <h2>How it stands</h2>
                  <AsvabFacts af={af} o={o} />
                </section>
                <Skipped af={af} plan={plan} onPutBack={onPutBack} />
              </div>
              <div className="jm-stack">
                <section className="bl-card jf-next" aria-label="Coming up">
                  <h2>Coming up</h2>
                  <Rows entries={o.nextStudy.slice(0, 5)} on={on} empty="Nothing left to study." date={say} />
                </section>
                <LogCards study={af} today={today} onOpen={setOpen} />
              </div>
            </div>
            <NotesCard study={af} google={google} onChange={onChange} onEdit={(id) => setOpen({ kind: 'file', id })} />
          </>
        }
      />
      <LogDialogs study={af} today={today} onChange={onChange} open={open} onOpen={setOpen} />
    </>
  )
}

/** 805: a drawer for every deck, and the cards for today. */
export function ForceCards({ af, today, onChange }) {
  const [cards, setCards] = useState(null)
  const due = dueCards(af, today)
  const all = decks(af).filter((d) => d.cards.length)
  return (
    <Spread
      className="jf-cards"
      left={
        <ul className="jf-drawers" aria-label="Decks">
          {all.map((d) => (
            <li key={d.id} data-testid="af-deck">
              <button type="button" onClick={() => setCards({ of: d.id, list: practiceOf(af, today, d) })} aria-label={`Practice ${d.name}`}>
                <span className="jf-in" aria-hidden="true" />
                <span className="jf-front">
                  <span className="jf-label">
                    <b>{d.name}</b>
                    <small>{d.open ? `${d.known} of ${d.cards.length} known well` : `${d.cards.length} cards, opens with its chapter`}</small>
                  </span>
                  <span className="jf-known" role="img" aria-label={`${d.known} of ${d.cards.length} known well, ${d.seen} started`}>
                    <i style={{ width: `${(d.known / d.cards.length) * 100}%` }} />
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      }
      right={
        <>
          {cards ? (
            <Practice key={cards.of} cards={cards.list} onAnswer={(id, yes) => onChange((x) => answerCard(x, id, yes, today))} onClose={() => setCards(null)} />
          ) : (
            <DueCards due={due} onStart={(list) => setCards({ of: 'due', list })} />
          )}
          <p className="jm-pen">Press a drawer to practice that deck.</p>
          <MyCards af={af} onChange={onChange} />
        </>
      }
    />
  )
}

/** 807: where you stand against the minimums, the program, the checks and the records. */
export function ForceFitness({ af, plan, today, on, onCheck, onDeleteCheck }) {
  const o = overview(af, plan, today)
  const need = limitsFor(af.group)
  const last = (k) => Object.keys(af.checks).sort().reverse().map((d) => af.checks[d][k]).find((v) => v != null) ?? (k === 'run' ? null : af.base[k])
  const met = [last('pushups') >= need.pushups.min, last('situps') >= need.situps.min, last('run') != null && last('run') <= need.run.min].filter(Boolean).length
  const say = (d) => (d === today ? 'Today' : dayText(d, today))
  return (
    <Spread
      className="jf-fit"
      data-testid="af-fitness"
      left={
        <>
          <div className="jf-taped">
            <Tape tone="is-blue" />
            <Stand af={af} onCheck={onCheck} />
          </div>
          <div className="jm-row">
            <RoundStamp big={`${met} of 3`} small="met" tone={met === 3 ? 'is-green' : ''} />
            <section className="bl-card jf-next" aria-label="Coming up">
              <h2>Coming up</h2>
              <Rows entries={o.nextWorkouts.slice(0, 4)} on={on} empty="No workouts planned." date={say} />
              <p className="bl-muted">
                <CheckWords o={o} today={today} />
              </p>
            </section>
          </div>
          <Added />
        </>
      }
      right={
        <>
          <div className="jm-pair">
            <div className="jm-stack">
              <div className="jf-clipped">
                <Clip />
                <Records af={af} plan={plan} today={today} />
              </div>
              <Checks af={af} today={today} onDeleteCheck={onDeleteCheck} />
            </div>
            <WorkoutsDone plan={plan} today={today} on={on} />
          </div>
          <Program af={af} today={today} />
        </>
      }
    />
  )
}
