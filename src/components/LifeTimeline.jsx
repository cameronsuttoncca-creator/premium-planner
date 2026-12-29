// Step 135 (E2, design LT2 "Ledger by year", plus LT1's spine as a second look): the Timeline
// view of Year in review. A "Jump to" year list, filter chips, then each year with a one-line
// summary and a row per moment; clicking one opens where it lives (or edits your own moment).
// On a phone: chips and a list by year. In the book (Step 246) the moments hang on a string, with the list a press away.
import { useMemo, useState } from 'react'
import { MOMENT_KINDS, TIMELINE_GROUPS, lifeTimeline, momentProblem, saveMoment, shortWhen, timelineCounts, timelineYears } from '../lib/lifeTimeline'
import { Modal } from './Modal'
import { CheckIcon, DollarIcon, FlagIcon, PlaneIcon, PlusIcon, ChevronIcon } from './Icons'
import { PageEyebrow } from './PageEyebrow'
import { bringIntoView } from '../lib/fitPages'
import { useJournalLook } from '../lib/journalLook'
import { nameOn } from '../lib/journalLast'
import { MomentLedger, MomentString } from './JournalYear'

const ICONS = { trip: PlaneIcon, check: CheckIcon, money: DollarIcon, flag: FlagIcon }
const StarGlyph = () => (
  <span aria-hidden="true" className="lt-star">
    ★
  </span>
)

function Mark({ e }) {
  const I = ICONS[e.icon]
  return <span className={`lt-ico is-${e.group}`}>{I ? <I size={14} /> : <StarGlyph />}</span>
}

function MomentForm({ initial, today, onSave, onDelete, onClose }) {
  const [f, setF] = useState(() => initial ?? { title: '', date: today, kind: 'Life event', note: '' })
  const [error, setError] = useState(null)
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })
  const submit = (e) => {
    e.preventDefault()
    const p = momentProblem(f, today)
    if (p) return setError(p)
    onSave(f)
  }
  return (
    <Modal title={initial?.id ? 'Edit moment' : 'Add a moment'} onClose={onClose} width={460}>
      <form className="lt-form" onSubmit={submit} noValidate>
        <label className="field">
          <span>What happened</span>
          <input value={f.title} onChange={set('title')} placeholder="Moved to a new city" autoFocus maxLength={200} />
        </label>
        <div className="lt-form-row">
          <label className="field">
            <span>Date</span>
            <input type="date" value={f.date} max={today} onChange={set('date')} />
          </label>
          <label className="field">
            <span>Kind</span>
            <select value={f.kind} onChange={set('kind')}>
              {MOMENT_KINDS.map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </label>
        </div>
        <label className="field">
          <span>Note (optional)</span>
          <textarea value={f.note} onChange={set('note')} rows={3} maxLength={2000} />
        </label>
        {error && (
          <p className="field-error" role="alert">
            {error}
          </p>
        )}
        <div className="lt-form-actions">
          {initial?.id && (
            <button type="button" className="button button-danger-ghost" onClick={() => onDelete(initial.id)}>
              Delete
            </button>
          )}
          <span className="lt-grow" />
          <button type="button" className="button" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="button button-primary">
            {initial?.id ? 'Save' : 'Add moment'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

/**
 * modeSwitch: the Summary / Timeline switch from Year in review, shown in this view's header.
 */
export function LifeTimelineView({ data, now, today, narrow, modeSwitch, updateMoments, deleteMoment, onNavigate }) {
  const events = useMemo(() => lifeTimeline(data, today), [data, today])
  const [group, setGroup] = useState('all')
  const { shown: journal } = useJournalLook()
  const [lookPicked, setLook] = useState(null)
  const look = lookPicked ?? (journal ? 'string' : 'list') // computer only: 'list' or 'spine', and in the book 'string' or 'list'
  const [form, setForm] = useState(null) // null | {} (new) | moment (edit)
  const counts = timelineCounts(events)
  const shown = group === 'all' ? events : events.filter((e) => e.group === group)
  const years = timelineYears(shown)
  const allYears = timelineYears(events)
  const first = allYears.length ? allYears[allYears.length - 1].year : null

  const open = (e) => {
    if (e.momentId) {
      const m = (data.moments ?? []).find((x) => x.id === e.momentId)
      if (m) setForm(m)
    } else if (e.view) onNavigate(e.view)
  }
  const save = (f) => {
    updateMoments((list) => saveMoment(list, f, now))
    setForm(null)
  }
  const del = (id) => {
    deleteMoment(id)
    setForm(null)
  }
  const jump = (y) => bringIntoView(document.getElementById(`lt-year-${y}`), { behavior: 'smooth', block: 'start' })

  const chips = (
    <div className="lt-chips" role="group" aria-label="Show">
      {[{ id: 'all', label: 'All' }, ...TIMELINE_GROUPS].map((g) => (
        <button key={g.id} type="button" className={`lt-chip ${group === g.id ? 'is-on' : ''}`} aria-pressed={group === g.id} onClick={() => setGroup(g.id)} data-testid={`lt-chip-${g.id}`}>
          {g.id !== 'all' && <i className={`lt-dot is-${g.id}`} aria-hidden="true" />}
          {g.label}
          {!narrow && <span className="lt-chip-n">{counts[g.id]}</span>}
        </button>
      ))}
    </div>
  )
  const line = (e) => (
    <button type="button" className="lt-row" onClick={() => open(e)} data-testid="lt-row">
      {!narrow && <span className="lt-when">{shortWhen(e.date)}</span>}
      <Mark e={e} />
      <span className="lt-what">
        <b>{e.title}</b>
        <small>{narrow ? `${shortWhen(e.date)} · ${e.detail}` : e.detail}</small>
      </span>
      {!narrow && <span className="lt-detail">{e.detail}</span>}
      <ChevronIcon size={15} />
    </button>
  )
  // In the book a moment is written on the page (Step 255): a dot on the line of the years, its name and its date.
  const written = (e) => (
    <button type="button" className="ji-moment" onClick={() => open(e)} data-testid="lt-row">
      <i className={`lt-dot is-${e.group}`} aria-hidden="true" />
      <b>{nameOn(e.title, e.date)}</b> <small>{e.detail.replace(/^Trip · /, '')}</small>
      <span className="ji-dots" aria-hidden="true" />
      <span className="ji-when">{shortWhen(e.date)}</span>
    </button>
  )
  const row = (e) => <li key={e.id}>{line(e)}</li>
  const empty = (
    <p className="lt-empty" data-testid="lt-empty">
      {events.length ? 'Nothing of this kind yet.' : 'As trips, goals and check-ins add up, they appear here. You can also add your own moments.'}
    </p>
  )
  const formEl = form && <MomentForm initial={form.id ? form : null} today={today} onSave={save} onDelete={del} onClose={() => setForm(null)} />

  if (narrow) {
    return (
      <div className="view yr-view yr-phone lt-view" data-testid="life-timeline">
        <div className="lt-ph-head">
          {modeSwitch}
          <button type="button" className="button button-primary" onClick={() => setForm({})}>
            <PlusIcon size={15} /> Moment
          </button>
        </div>
        {chips}
        {years.length === 0
          ? empty
          : years.map((y) => (
              <section key={y.year} className="lt-year" aria-label={String(y.year)}>
                <h2 className="lt-year-head">
                  <b>{y.year}</b>
                  <span>{y.events.length} {y.events.length === 1 ? 'moment' : 'moments'}</span>
                </h2>
                <ul className="lt-list">{y.events.map(row)}</ul>
              </section>
            ))}
        {formEl}
      </div>
    )
  }

  const lookSwitch = (
    <div className="yr-seg" role="tablist" aria-label="Look">
      {[...(journal ? [['string', 'String']] : []), ['list', 'List'], ...(journal ? [] : [['spine', 'Spine']])].map(([id, label]) => (
        <button key={id} type="button" role="tab" aria-selected={look === id} className={look === id ? 'is-on' : ''} onClick={() => setLook(id)}>
          {label}
        </button>
      ))}
    </div>
  )
  const jumpNav = (
    <nav className="card lt-jump" aria-label="Jump to a year">
      <p className="lt-jump-k">Jump to</p>
      {years.map((y) => (
        <button key={y.year} type="button" onClick={() => jump(y.year)}>
          {y.year}
          <span>{y.events.length}</span>
        </button>
      ))}
    </nav>
  )
  const drawn = (years) =>
    look === 'spine' ? (
      <div className="lt-spine" data-testid="lt-spine">
        {years.map((y) => (
          <section key={y.year} id={`lt-year-${y.year}`} aria-label={String(y.year)}>
            <h2 className="lt-pill">{y.year}</h2>
            <ol>
              {y.events.map((e, i) => (
                <li key={e.id} className={i % 2 ? 'is-r' : 'is-l'}>
                  <button type="button" className="card lt-card" onClick={() => open(e)}>
                    <Mark e={e} />
                    <span className="lt-what">
                      <b>{e.title}</b>
                      <small>
                        {shortWhen(e.date)} · {e.detail}
                      </small>
                    </span>
                  </button>
                </li>
              ))}
            </ol>
          </section>
        ))}
      </div>
    ) : (
      years.map((y) => (
        <section key={y.year} id={`lt-year-${y.year}`} className="lt-year" aria-label={String(y.year)}>
          <h2 className="lt-year-head">
            <b>{y.year}</b>
            <span>{y.summary}</span>
          </h2>
          <ul className="lt-list">{y.events.map(row)}</ul>
        </section>
      ))
    )
  const controls = (
    <div className="jy-controls">
      <div className="yr-tabs">{lookSwitch}</div>
      {chips}
    </div>
  )
  const none = years.length === 0 && empty

  return (
    <div className={`view yr-view is-wide lt-view ${journal ? 'is-ink' : ''}`} data-testid="life-timeline">
      <header className="nw-head page-head">
        <div>
          <PageEyebrow className="nw-eyebrow" section="Life" page="Year in review" />
          <h1>{first ? `Your life since ${first}` : 'Your life, year by year'}</h1>
          <span className="nw-updated" data-testid="lt-subtitle">
            {events.length ? `${events.length} ${events.length === 1 ? 'moment' : 'moments'} from ${first} to today · newest first` : 'Add a moment to start'}
          </span>
        </div>
        <div className="nw-head-right page-tools">
          <button type="button" className="button button-primary" onClick={() => setForm({})}>
            <PlusIcon size={15} /> Add a moment
          </button>
        </div>
      </header>
      {journal ? (
        look === 'string' ? (
          <MomentString years={years} when={shortWhen} onOpen={open} controls={controls} empty={none} />
        ) : (
          <MomentLedger years={years} row={written} controls={controls} empty={none} />
        )
      ) : (
        <>
          <div className="yr-tabs">
            {modeSwitch}
            {lookSwitch}
          </div>

          <div className="lt-layout">
            {jumpNav}
            <div className="lt-main">
              {chips}
              {none}
              {years.length > 0 && drawn(years)}
            </div>
          </div>
        </>
      )}
      {formEl}
    </div>
  )
}
