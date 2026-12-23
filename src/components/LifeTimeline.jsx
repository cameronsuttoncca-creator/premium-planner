// Step 135: the Timeline view of Year in review. On a computer (Meridian): filter chips, then each
// year as a spine of moments (or a plain list), with the year's reflection beside it; clicking a
// moment opens where it lives (or edits your own moment). On a phone: chips and a list by year.
import { useMemo, useState } from 'react'
import { MOMENT_KINDS, TIMELINE_GROUPS, lifeTimeline, momentProblem, removeMoment, saveMoment, shortWhen, timelineCounts, timelineYears } from '../lib/lifeTimeline'
import { Modal } from './Modal'
import { BookIcon, CheckIcon, DollarIcon, FlagIcon, PlaneIcon, PlusIcon, ChevronIcon } from './Icons'

// Above this many moments, the spine folds its earlier years.
const LONG_SPINE = 12

const ICONS = { trip: PlaneIcon, book: BookIcon, check: CheckIcon, money: DollarIcon, flag: FlagIcon }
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
 * year, yearPicker, reflection (computer): the chosen year, its box, and that year's reflection card, drawn beside the moments.
 */
export function LifeTimelineView({ data, now, today, narrow, modeSwitch, year = null, yearPicker = null, reflection = null, updateMoments, onNavigate }) {
  const events = useMemo(() => lifeTimeline(data, today), [data, today])
  const [group, setGroup] = useState('all')
  const [look, setLook] = useState('spine') // computer only: 'spine' or 'list'
  const [form, setForm] = useState(null) // null | {} (new) | moment (edit)
  const [opened, setOpened] = useState([]) // computer: earlier years opened on the spine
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
  const openYear = (y) => setOpened((list) => (list.includes(y) ? list : [...list, y]))
  const save = (f) => {
    updateMoments((list) => saveMoment(list, f, now))
    openYear(Number(f.date.slice(0, 4))) // so the moment just saved is on screen
    setForm(null)
  }
  const del = (id) => {
    updateMoments((list) => removeMoment(list, id))
    setForm(null)
  }
  // A long spine starts with the newest year and the chosen one; earlier years open from one line each.
  const folded = (y) => look === 'spine' && group === 'all' && events.length > LONG_SPINE && y !== years[0]?.year && y !== year && !opened.includes(y)
  const jump = (y) => {
    openYear(y)
    document.getElementById(`lt-year-${y}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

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
  const row = (e) => (
    <li key={e.id}>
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
    </li>
  )
  const empty = (
    <p className="lt-empty" data-testid="lt-empty">
      {events.length ? 'Nothing of this kind yet.' : 'As trips, books, goals and check-ins add up, they appear here. You can also add your own moments.'}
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

  const GROUP_TONE = { travel: 'is-teal', books: 'is-acc', money: 'is-pos', goals: 'is-vio', moments: 'is-warn' }
  const groupLabel = (id) => (id === 'moments' ? 'Moment' : TIMELINE_GROUPS.find((g) => g.id === id)?.label ?? '')
  return (
    <div className="view lb lb-timeline" data-testid="life-timeline">
      <header className="lb-head">
        <div className="lb-head-text">
          <p className="lb-crumb">Life</p>
          <h1 className="lb-title">Year in review</h1>
          <p className="lb-head-sub" data-testid="lt-subtitle">
            {events.length ? `Your life since ${first}: ${events.length} ${events.length === 1 ? 'moment' : 'moments'} from ${first} to today, newest first` : 'Add a moment to start'}
          </p>
        </div>
        <div className="lb-head-actions">
          {modeSwitch}
          {yearPicker}
        </div>
      </header>
      <div className="lb-tl-tools">
        <div className="lb-fchips" role="group" aria-label="Show">
          {[{ id: 'all', label: 'All' }, ...TIMELINE_GROUPS].map((g) => (
            <button key={g.id} type="button" className="lb-fchip" aria-pressed={group === g.id} onClick={() => setGroup(g.id)} data-testid={`lt-chip-${g.id}`}>
              {g.label}
              <span className="lb-fchip-n">{counts[g.id]}</span>
            </button>
          ))}
        </div>
        <div className="lb-tl-right">
          <div className="lb-seg" role="tablist" aria-label="Look">
            {[
              ['list', 'List'],
              ['spine', 'Spine'],
            ].map(([id, label]) => (
              <button key={id} type="button" role="tab" aria-selected={look === id} onClick={() => setLook(id)}>
                {label}
              </button>
            ))}
          </div>
          <button type="button" className="lb-btn is-pri" onClick={() => setForm({})}>
            <PlusIcon size={15} /> Add a moment
          </button>
        </div>
      </div>

      <div className={reflection ? 'lb-split lb-tl-split' : ''}>
        <section className="lb-card lb-tl-card" aria-label="Moments">
          {years.length > 1 && (
            <nav className="lb-tl-jump" aria-label="Jump to a year">
              <span className="lb-sub">Jump to</span>
              {years.map((y) => (
                <button key={y.year} type="button" className="lb-link" onClick={() => jump(y.year)}>
                  {y.year}
                </button>
              ))}
            </nav>
          )}
          {years.length === 0 && empty}
          <div className={look === 'spine' ? 'lb-tl is-spine' : 'lb-tl is-list'} data-testid={look === 'spine' ? 'lt-spine' : 'lt-list'}>
            {years.map((y) => (
              <section key={y.year} id={`lt-year-${y.year}`} className="lb-tl-year" aria-label={String(y.year)}>
                <h2 className="lb-tl-year-h">
                  <b>{y.year}</b>
                  <span className="lb-sub">{y.summary}</span>
                </h2>
                {folded(y.year) ? (
                  <button type="button" className="lb-link lb-tl-fold" onClick={() => openYear(y.year)} data-testid="lt-fold">
                    Show {y.events.length} {y.events.length === 1 ? 'moment' : 'moments'} from {y.year}
                  </button>
                ) : (
                  <ol>
                    {y.events.map((e) => (
                      <li key={e.id}>
                        <button type="button" className="lb-tl-row" onClick={() => open(e)} data-testid="lt-row">
                          <span className="lb-tl-when">{shortWhen(e.date)}</span>
                          <i className={`lb-tl-dot ${GROUP_TONE[e.group] ?? ''}`} aria-hidden="true" />
                          <span className="lb-tl-what">
                            <span className="lb-tl-title">
                              <b>{e.title}</b>
                              <span className={`lb-chip ${GROUP_TONE[e.group] ?? ''}`}>{groupLabel(e.group)}</span>
                            </span>
                            {e.detail && <span className="lb-sub">{e.detail}</span>}
                          </span>
                          <span className="lb-tl-go">{e.momentId ? 'Edit' : 'Open'}</span>
                        </button>
                      </li>
                    ))}
                  </ol>
                )}
              </section>
            ))}
          </div>
        </section>
        {reflection && <aside className="lb-col">{reflection}</aside>}
      </div>
      {formEl}
    </div>
  )
}
