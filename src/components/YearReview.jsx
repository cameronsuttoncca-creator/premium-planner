// Step 134 (D1, design YR1): Year in review — a navy band with six headline numbers, then one card
// per area (Money, Planner & habits, Travel & bucket list, Reading, learning & health) with three
// figures, a small month chart and highlights, then your own reflection. On a phone: a curved navy
// band with four numbers and a row per area that opens it.
import { useMemo, useState } from 'react'
import { useNarrowScreen } from '../hooks/useNarrowScreen'
import { formatMoney } from '../lib/money'
import { REFLECTION_FIELDS, reviewYears, setReflection, yearReview } from '../lib/yearReview'
import { Modal } from './Modal'
import { LifeTimelineView } from './LifeTimeline'
import { BookIcon, CheckIcon, PlaneIcon, WalletIcon, PencilIcon, ChevronIcon } from './Icons'

const MONTH_LETTERS = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D']
const whole = (n) => formatMoney(n, { whole: true })
const signedMoney = (n) => `${n < 0 ? '−' : '+'}${whole(Math.abs(n))}`
const num = (n) => (Number.isInteger(n) ? n.toLocaleString() : n.toLocaleString(undefined, { maximumFractionDigits: 1 }))
const dash = '—'

function Change({ value, kind, year, light, invert = false }) {
  if (value === null || value === undefined) return null
  if (value === 0) return <span className={`yr-chg ${light ? 'is-light' : ''}`}>same as {year}</span>
  const up = value > 0
  const text = kind === 'money' ? whole(Math.abs(value)) : num(Math.abs(value))
  return (
    <span className={`yr-chg ${up !== invert ? 'is-up' : 'is-down'} ${light ? 'is-light' : ''}`}>
      {up ? '▲' : '▼'} {text} vs {year}
    </span>
  )
}

function sixValue(s) {
  if (s.value === null || s.value === undefined) return dash
  if (s.key === 'kept') return whole(s.value)
  if (s.key === 'worth') return signedMoney(s.value)
  if (s.key === 'study') return `${num(s.value)} h`
  return num(s.value)
}
const sixLabel = (s) => (s.key === 'trips' ? `trips · ${s.extra} new ${s.extra === 1 ? 'state' : 'states'}` : s.key === 'study' ? 'studied' : s.label)

function MonthBars({ values, label }) {
  const max = Math.max(1, ...values.map((v) => Math.abs(v)))
  return (
    <figure className="yr-bars-wrap" aria-label={label}>
      <div className="yr-bars">
        {values.map((v, i) => (
          <i key={i} className={v < 0 ? 'is-neg' : ''} style={{ height: `${v === 0 ? 0 : Math.max(6, (Math.abs(v) / max) * 100)}%` }} title={`${MONTH_LETTERS[i]}: ${v}`} />
        ))}
      </div>
      <div className="yr-bars-labels" aria-hidden="true">
        {MONTH_LETTERS.map((m, i) => (
          <span key={i}>{m}</span>
        ))}
      </div>
    </figure>
  )
}

/** The four area cards' contents, shared by the computer cards and the phone panels. */
function areas(r, last) {
  const m = r.money
  const p = r.planner
  const t = r.travel
  const g = r.growth
  const lm = last?.money.has ? last.money : null
  const lp = last?.planner.has ? last.planner : null
  const lt = last?.travel.has ? last.travel : null
  const lg = last?.growth.has ? last.growth : null
  const ch = (a, b) => (b === null || b === undefined || a === null || a === undefined ? null : Math.round((a - b) * 100) / 100)
  return [
    {
      id: 'money',
      title: 'Money',
      Icon: WalletIcon,
      tone: 'gold',
      has: m.has,
      empty: 'No transactions this year yet.',
      figs: [
        { value: whole(m.income), label: 'came in', change: ch(m.income, lm?.income), kind: 'money' },
        { value: whole(m.spent), label: 'went out', change: ch(m.spent, lm?.spent), kind: 'money', lowerIsBetter: true },
        { value: m.debtPaid === null ? dash : whole(m.debtPaid), label: 'debt paid off', change: ch(m.debtPaid, lm?.debtPaid), kind: 'money' },
      ],
      bars: m.months.map((x) => x.kept),
      barsLabel: 'Kept each month',
      highlights: [
        m.best && ['Best month', `${m.best.name} (${whole(m.best.kept)} kept)`],
        m.topCategory && ['Biggest cost', `${m.topCategory.name} ${whole(m.topCategory.amount)}`],
        m.rewards !== null && m.rewards > 0 && ['Rewards', whole(m.rewards)],
      ].filter(Boolean),
    },
    {
      id: 'planner',
      title: 'Planner & habits',
      Icon: CheckIcon,
      tone: 'green',
      has: p.has,
      empty: 'No finished tasks or habits this year yet.',
      figs: [
        { value: num(p.tasksDone), label: 'tasks done', change: ch(p.tasksDone, lp?.tasksDone) },
        { value: p.longestStreak ? `${p.longestStreak.days} days` : dash, label: 'longest streak', change: ch(p.longestStreak?.days ?? null, lp?.longestStreak?.days ?? null) },
        { value: p.routinesKept === null ? dash : `${p.routinesKept}%`, label: 'routines kept', change: ch(p.routinesKept, lp?.routinesKept) },
      ],
      bars: p.months,
      barsLabel: 'Tasks each month',
      highlights: [
        p.busiestMonth && ['Busiest month', p.busiestMonth],
        p.mostKeptHabit && ['Most kept habit', `${p.mostKeptHabit.name} (${p.mostKeptHabit.days} days)`],
        p.longestStreak && ['Longest streak', p.longestStreak.name],
      ].filter(Boolean),
    },
    {
      id: 'travel',
      title: 'Travel & bucket list',
      Icon: PlaneIcon,
      tone: 'blue',
      has: t.has,
      empty: 'No trips or goals done this year yet.',
      figs: [
        { value: num(t.trips), label: t.trips === 1 ? 'trip' : 'trips', change: ch(t.trips, lt?.trips) },
        { value: `${t.newStates} · ${t.newCountries}`, label: 'new states · countries' },
        { value: num(t.goalsDone), label: 'goals done', change: ch(t.goalsDone, lt?.goalsDone) },
      ],
      bars: null,
      highlights: [
        t.tripNames.length > 0 && ['Trips', t.tripNames.join(', ')],
        t.topStop && ['Top rated stop', `${t.topStop.name} (${t.topStop.rating}/10)`],
        t.experiences > 0 && ['Experiences', String(t.experiences)],
        t.goalNames.length > 0 && ['Goals done', t.goalNames.slice(0, 3).join(', ')],
      ].filter(Boolean),
    },
    {
      id: 'growth',
      title: 'Reading, learning & health',
      Icon: BookIcon,
      tone: 'purple',
      has: g.has,
      empty: 'No books, study or health logs this year yet.',
      figs: [
        { value: num(g.booksFinished), label: 'books finished', change: ch(g.booksFinished, lg?.booksFinished) },
        { value: `${num(g.studyHours)} h · ${num(g.cardsReviewed)}`, label: 'studied · cards', change: ch(g.studyHours, lg?.studyHours) },
        { value: g.avgSleep === null ? dash : `${g.avgSleep} h`, label: 'average sleep', change: ch(g.avgSleep, lg?.avgSleep) },
      ],
      bars: null,
      highlights: [
        g.favouriteBook && ['Favourite book', `${g.favouriteBook.title} (${'★'.repeat(g.favouriteBook.rating)})`],
        g.topSubject && ['Most studied', `${g.topSubject.name} (${num(g.topSubject.hours)} h)`],
        g.workouts > 0 && ['Workouts', String(g.workouts)],
        g.examsPassed > 0 && ['Exams passed', String(g.examsPassed)],
      ].filter(Boolean),
    },
  ]
}

function AreaBody({ a, lastYear }) {
  if (!a.has) return <p className="yr-empty">{a.empty}</p>
  return (
    <>
      <dl className="yr-figs">
        {a.figs.map((f) => (
          <div key={f.label}>
            <dt>{f.label}</dt>
            <dd>{f.value}</dd>
            {lastYear && f.change !== null && f.change !== undefined && <Change value={f.change} kind={f.kind} year={lastYear} invert={f.lowerIsBetter} />}
          </div>
        ))}
      </dl>
      {a.bars && <MonthBars values={a.bars} label={a.barsLabel} />}
      {a.highlights.length > 0 && (
        <ul className="yr-hi">
          {a.highlights.map(([k, v]) => (
            <li key={k}>
              {k}: <b>{v}</b>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}

function Reflection({ year, value, onChange }) {
  return (
    <div className="yr-refl-boxes">
      {REFLECTION_FIELDS.map((f) => (
        <label key={f.id} className="yr-refl-box">
          <span>{f.label}</span>
          <textarea value={value?.[f.id] ?? ''} placeholder={f.hint} onChange={(e) => onChange(f.id, e.target.value)} aria-label={`${f.label} for ${year}`} rows={4} />
        </label>
      ))}
    </div>
  )
}

export function YearReviewView({ data, now, today, update, updateMoments, onNavigate }) {
  const narrow = useNarrowScreen()
  const years = useMemo(() => reviewYears(data, today), [data, today])
  const [year, setYear] = useState(() => {
    // In early January, open on last year (the one just finished).
    const y = Number(today.slice(0, 4))
    return today.slice(5) <= '01-15' && years.includes(y - 1) ? y - 1 : y
  })
  const [open, setOpen] = useState(null) // phone: area id or 'reflection'
  // Step 135: Summary (the year's figures) or Timeline (your life, year by year).
  const [mode, setMode] = useState('summary')
  const review = useMemo(() => yearReview(data, year, today), [data, year, today])
  const lastYear = review.last ? year - 1 : null
  const list = areas(review.now, review.last)
  const reflection = data.yearReviews?.[String(year)] ?? null
  const save = (field, value) => update((reviews) => setReflection(reviews ?? {}, year, field, value, now))
  const isCurrent = String(year) === today.slice(0, 4)
  const range = isCurrent ? `Jan 1 – ${new Date(`${today}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}, ${year}` : `Jan 1 – Dec 31, ${year}`

  const yearPicker = (
    <label className="yr-year">
      <span className="visually-hidden">Year</span>
      <select value={year} onChange={(e) => setYear(Number(e.target.value))} aria-label="Year" data-testid="yr-year">
        {years.map((y) => (
          <option key={y} value={y}>
            {y}
          </option>
        ))}
      </select>
    </label>
  )

  const modeSwitch = (
    <div className="yr-seg" role="tablist" aria-label="View">
      {[
        ['summary', 'Summary'],
        ['timeline', 'Timeline'],
      ].map(([id, label]) => (
        <button key={id} type="button" role="tab" aria-selected={mode === id} className={mode === id ? 'is-on' : ''} onClick={() => setMode(id)}>
          {label}
        </button>
      ))}
    </div>
  )
  if (mode === 'timeline') return <LifeTimelineView data={data} now={now} today={today} narrow={narrow} modeSwitch={modeSwitch} updateMoments={updateMoments} onNavigate={onNavigate} />

  if (narrow) {
    const four = review.six.filter((s) => ['kept', 'tasks', 'books', 'study'].includes(s.key))
    const openArea = list.find((a) => a.id === open)
    return (
      <div className="view yr-view yr-phone">
        <section className="ph-band yr-band-ph" data-testid="yr-band">
          <div className="yr-ph-top">
            <p className="ph-date">Year in review</p>
            {yearPicker}
          </div>
          <h1>Your {year}</h1>
          <dl className="ph-stats">
            {four.map((s) => (
              <div key={s.key} data-testid={`yr-six-${s.key}`}>
                <dt>{sixLabel(s)}</dt>
                <dd>{sixValue(s)}</dd>
              </div>
            ))}
          </dl>
        </section>
        <div className="lt-ph-head">{modeSwitch}</div>
        <ul className="yr-ph-rows">
          {list.map((a) => (
            <li key={a.id}>
              <button type="button" onClick={() => setOpen(a.id)} data-testid={`yr-row-${a.id}`}>
                <span className={`yr-ico is-${a.tone}`}>
                  <a.Icon size={16} />
                </span>
                <span className="yr-ph-text">
                  <b>{a.title}</b>
                  <small>{a.has ? `${a.figs[0].value} ${a.figs[0].label}` : 'Nothing yet'}</small>
                </span>
                <ChevronIcon size={16} />
              </button>
            </li>
          ))}
          <li>
            <button type="button" onClick={() => setOpen('reflection')} data-testid="yr-row-reflection">
              <span className="yr-ico is-gold">
                <PencilIcon size={16} />
              </span>
              <span className="yr-ph-text">
                <b>Your reflection</b>
                <small>{reflection ? 'Written' : 'Highlights, lessons, goals'}</small>
              </span>
              <ChevronIcon size={16} />
            </button>
          </li>
        </ul>
        {openArea && (
          <Modal title={`${openArea.title} · ${year}`} onClose={() => setOpen(null)} sheet>
            <div className="yr-sheet">
              <AreaBody a={openArea} lastYear={lastYear} />
            </div>
          </Modal>
        )}
        {open === 'reflection' && (
          <Modal title={`Your ${year} reflection`} onClose={() => setOpen(null)} sheet>
            <Reflection year={year} value={reflection} onChange={save} />
          </Modal>
        )}
      </div>
    )
  }

  return (
    <div className="view yr-view is-wide">
      <header className="view-header">
        <div>
          <p className="eyebrow">Life</p>
          <h1>Your {year} in review</h1>
          <p className="subtitle" data-testid="yr-subtitle">
            {range}
            {lastYear ? ` · compared with ${lastYear}` : ''}
          </p>
        </div>
        <div className="yr-head-actions">
          {modeSwitch}
          {yearPicker}
          <button
            type="button"
            className="button"
            onClick={() => {
              const box = document.querySelector('#yr-reflection textarea')
              box?.scrollIntoView({ behavior: 'smooth', block: 'center' })
              box?.focus({ preventScroll: true })
            }}
          >
            <PencilIcon size={15} /> Edit reflection
          </button>
        </div>
      </header>

      <section className="yr-band" data-testid="yr-band" aria-label="The year in six numbers">
        <p className="yr-band-k">The year in six numbers</p>
        <dl className="yr-six">
          {review.six.map((s) => (
            <div key={s.key} data-testid={`yr-six-${s.key}`}>
              <dd>{sixValue(s)}</dd>
              <dt>{sixLabel(s)}</dt>
              {lastYear && <Change value={s.change} kind={s.kind} year={lastYear} light />}
            </div>
          ))}
        </dl>
      </section>

      {!review.now.has && <p className="yr-empty yr-empty-all">Nothing recorded for {year} yet. As you use the app, this page fills itself in.</p>}

      <div className="yr-grid">
        {list.map((a) => (
          <section key={a.id} className="card yr-card" data-testid={`yr-card-${a.id}`} aria-labelledby={`yr-h-${a.id}`}>
            <h2 id={`yr-h-${a.id}`}>
              <span className={`yr-ico is-${a.tone}`}>
                <a.Icon size={15} />
              </span>
              {a.title}
            </h2>
            <AreaBody a={a} lastYear={lastYear} />
          </section>
        ))}
      </div>

      <section className="card yr-refl" id="yr-reflection" data-testid="yr-reflection" aria-labelledby="yr-refl-h">
        <h2 id="yr-refl-h">Your reflection</h2>
        <p className="yr-refl-sub">Saved as you type, kept with this year and synced.</p>
        <Reflection year={year} value={reflection} onChange={save} />
      </section>
    </div>
  )
}
