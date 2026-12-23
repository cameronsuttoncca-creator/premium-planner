// Year in review (Step 134). On a computer (Meridian): a dark card with the year in one sentence, six
// figures, a card per area (Money, Planner & habits, Travel & bucket list, Reading & health), your
// reflection, and the year month by month behind a link. Timeline shows your life as a spine with the
// reflection beside it. On a phone: a curved band with four numbers and a row per area that opens it.
import { useEffect, useMemo, useState } from 'react'
import { useNarrowScreen } from '../hooks/useNarrowScreen'
import { formatMoney } from '../lib/money'
import { REFLECTION_FIELDS, freezeYear, hasReflection, reviewYears, saveReflection, shownSix, yearReview, yearsToFreeze } from '../lib/yearReview'
import { Modal } from './Modal'
import { LifeTimelineView } from './LifeTimeline'
import { BookIcon, CheckIcon, PlaneIcon, WalletIcon, PencilIcon, ChevronIcon } from './Icons'

const MONTH_LETTERS = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D']
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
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
  return num(s.value)
}
const sixLabel = (s) => (s.key === 'trips' ? `${s.value === 1 ? 'trip' : 'trips'} · ${s.extra} new ${s.extra === 1 ? 'state' : 'states'}` : s.key === 'workouts' ? (s.value === 1 ? 'workout' : 'workouts') : s.label)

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
      note: 'Kept = money in (income) − money out (spending and bills, less money back). Moving money between your own accounts isn\u2019t counted.',
      highlights: [
        m.best && ['Best month', `${m.best.name} (${whole(m.best.kept)} kept)`],
        m.topCategory && ['Biggest cost', `${m.topCategory.name} ${whole(m.topCategory.amount)}`],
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
      title: 'Reading & health',
      Icon: BookIcon,
      tone: 'purple',
      has: g.has,
      empty: 'No books or health logs this year yet.',
      figs: [
        { value: num(g.booksFinished), label: 'books finished', change: ch(g.booksFinished, lg?.booksFinished) },
        { value: num(g.workouts ?? 0), label: 'workouts', change: ch(g.workouts ?? null, lg?.workouts) },
        { value: g.avgSleep === null ? dash : `${g.avgSleep} h`, label: 'average sleep', change: ch(g.avgSleep, lg?.avgSleep) },
      ],
      bars: null,
      highlights: [
        g.favouriteBook && ['Favourite book', `${g.favouriteBook.title} (${'★'.repeat(g.favouriteBook.rating)})`],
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
      {a.note && (
        <p className="yr-note" data-testid={`yr-note-${a.id}`}>
          {a.note}
        </p>
      )}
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

/** Item 16: the reflection window: edit the three boxes, then Save or Cancel. */
function ReflectionEditor({ year, value, onSave, onClose, sheet }) {
  const [draft, setDraft] = useState(() => Object.fromEntries(REFLECTION_FIELDS.map((f) => [f.id, value?.[f.id] ?? ''])))
  return (
    <Modal title={`Your ${year} reflection`} onClose={onClose} sheet={sheet}>
      <form
        className="yr-refl-form"
        data-testid="yr-refl-form"
        onSubmit={(e) => {
          e.preventDefault()
          onSave(draft)
          onClose()
        }}
      >
        <div className="yr-refl-boxes">
          {REFLECTION_FIELDS.map((f, i) => (
            <label key={f.id} className="yr-refl-box">
              <span>{f.label}</span>
              <textarea
                value={draft[f.id]}
                placeholder={f.hint}
                onChange={(e) => setDraft((d) => ({ ...d, [f.id]: e.target.value }))}
                aria-label={`${f.label} for ${year}`}
                rows={4}
                autoFocus={i === 0}
              />
            </label>
          ))}
        </div>
        <div className="form-actions">
          <button type="button" className="button" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="button button-primary">
            Save reflection
          </button>
        </div>
      </form>
    </Modal>
  )
}

// ---------- Computer (Meridian) ----------

/** How a figure compares with last year, as plain words: "$2,310 more than 2025". */
function Versus({ value, kind, year, invert = false }) {
  if (value === null || value === undefined || !year) return null
  if (value === 0) return <span className="lb-sub">same as {year}</span>
  const up = value > 0
  const text = kind === 'money' ? whole(Math.abs(value)) : num(Math.abs(value))
  return (
    <span className="lb-sub">
      <span className={up !== invert ? 'lb-pos' : 'lb-neg'}>
        {text} {up ? 'more' : 'less'}
      </span>{' '}
      than {year}
    </span>
  )
}

/** The year in one sentence, and a second line, both made only from the figures on the page. */
function shortVersion(six, r) {
  const v = (key) => six.find((s) => s.key === key)?.value ?? null
  const kept = v('kept')
  const worth = v('worth')
  const tasks = v('tasks')
  const list = (parts) => (parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : parts[0] ?? '')
  const main = [
    kept !== null && (kept >= 0 ? `kept ${whole(kept)}` : `spent ${whole(-kept)} more than came in`),
    worth !== null && worth !== 0 && (worth > 0 ? `finished ${whole(worth)} wealthier` : `saw net worth fall by ${whole(-worth)}`),
    tasks ? `got ${num(tasks)} ${tasks === 1 ? 'task' : 'tasks'} done` : null,
  ].filter(Boolean)
  const books = v('books')
  const trips = v('trips')
  const workouts = v('workouts')
  const more = [
    books ? `finished ${num(books)} ${books === 1 ? 'book' : 'books'}` : null,
    trips ? `took ${num(trips)} ${trips === 1 ? 'trip' : 'trips'}` : null,
    workouts ? `logged ${num(workouts)} ${workouts === 1 ? 'workout' : 'workouts'}` : null,
  ].filter(Boolean)
  const best = r.money.has && r.money.best ? ` Your best month for money was ${r.money.best.name}.` : ''
  return {
    title: main.length ? `You ${list(main)}.` : 'Nothing recorded for this year yet.',
    text: more.length ? `You also ${list(more)}.${best}` : best.trim(),
  }
}

function DeskArea({ a, lastYear }) {
  return (
    <section className="lb-card lb-area" data-testid={`yr-card-${a.id}`} aria-labelledby={`yr-h-${a.id}`}>
      <div className="lb-card-h">
        <span className={`lb-area-ico is-${a.id}`} aria-hidden="true">
          <a.Icon size={15} />
        </span>
        <h2 id={`yr-h-${a.id}`}>{a.title}</h2>
      </div>
      {!a.has ? (
        <p className="lb-sub">{a.empty}</p>
      ) : (
        <>
          <dl className="lb-area-figs">
            {a.figs.map((f) => (
              <div key={f.label}>
                <dt className="lb-lbl">{f.label}</dt>
                <dd className="lb-mid">{f.value}</dd>
                <Versus value={f.change} kind={f.kind} year={lastYear} invert={f.lowerIsBetter} />
              </div>
            ))}
          </dl>
          {a.highlights.length > 0 && (
            <ul className="lb-area-hi">
              {a.highlights.map(([k, v]) => (
                <li key={k}>
                  <span className="lb-sub">{k}</span>
                  <b>{v}</b>
                </li>
              ))}
            </ul>
          )}
          {a.note && (
            <p className="lb-sub" data-testid={`yr-note-${a.id}`}>
              {a.note}
            </p>
          )}
        </>
      )}
    </section>
  )
}

/** P-Year-B: a row per figure the app keeps by month, as twelve bars. */
function DeskMonths({ rows, year, currentMonth }) {
  return (
    <section className="lb-card lb-months" aria-label={`${year} month by month`} data-testid="yr-months">
      <div className="lb-card-h">
        <h2>Month by month</h2>
        <span className="lb-sub">The figures the app keeps for each month of {year}</span>
      </div>
      {rows.map((row) => {
        const max = Math.max(1, ...row.values.map((v) => Math.abs(v)))
        return (
          <div key={row.id} className="lb-months-row">
            <div className="lb-months-fig">
              <span className="lb-lbl">{row.label}</span>
              <b className="lb-mid">{row.total}</b>
              {row.best && <span className="lb-sub">best month {row.best}</span>}
            </div>
            <figure className="lb-months-bars" aria-label={`${row.label} each month`}>
              {row.values.map((v, i) => (
                <div key={i} title={`${MONTH_NAMES[i]}: ${row.format(v)}`}>
                  <i className={`${v < 0 ? 'is-neg' : ''} ${i === currentMonth ? 'is-now' : ''}`} style={{ height: `${v === 0 ? 0 : Math.max(5, (Math.abs(v) / max) * 100)}%` }} />
                  <span>{MONTH_NAMES[i]}</span>
                </div>
              ))}
            </figure>
          </div>
        )
      })}
    </section>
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
  const [open, setOpen] = useState(null) // phone: the open area's id
  // Step 135: Summary (the year's figures) or Timeline (your life, year by year).
  const [mode, setMode] = useState('summary')
  const [editing, setEditing] = useState(false)
  const [months, setMonths] = useState(false) // computer: the month-by-month card is open
  const saved = data.yearReviews?.[String(year)] ?? null
  const live = useMemo(() => yearReview(data, year, today), [data, year, today])
  // Item 17: a finished year shows its frozen copy, so later changes can't alter it.
  const review = saved?.frozen?.review ?? live
  const frozenAt = saved?.frozen?.at ?? null
  const six = shownSix(review)
  // Freeze every finished year (from Jan 15 of the next year) that isn't frozen yet.
  const due = yearsToFreeze(data.yearReviews, years, today).join(',')
  useEffect(() => {
    if (!due) return
    update((reviews) => due.split(',').reduce((r, y) => freezeYear(r, Number(y), yearReview(data, Number(y), today), now), reviews ?? {}))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [due])
  const freezeNow = () => update((reviews) => freezeYear(reviews ?? {}, year, live, now))
  const canFinish = !frozenAt && year < Number(today.slice(0, 4))
  const lastYear = review.last ? year - 1 : null
  const list = areas(review.now, review.last)
  const reflection = saved
  const save = (values) => update((reviews) => saveReflection(reviews ?? {}, year, values, now))
  const editor = editing && <ReflectionEditor year={year} value={reflection} onSave={save} onClose={() => setEditing(false)} sheet={narrow} />
  const frozenNote = frozenAt ? (
    <p className="yr-frozen" data-testid="yr-frozen">
      Figures kept as they were on {new Date(frozenAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}, so later changes don&apos;t alter them.{' '}
      <button type="button" className="text-button" onClick={freezeNow}>
        Update figures
      </button>
    </p>
  ) : canFinish ? (
    <p className="yr-frozen" data-testid="yr-frozen">
      {year} is over. Its figures will be kept as they are on Jan 15.{' '}
      <button type="button" className="text-button" onClick={freezeNow} data-testid="yr-finish">
        Finish the year now
      </button>
    </p>
  ) : null
  const isCurrent = String(year) === today.slice(0, 4)
  const range = isCurrent ? `Jan 1 – ${new Date(`${today}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}, ${year}` : `Jan 1 – Dec 31, ${year}`

  const yearPicker = (
    <label className={narrow ? 'yr-year' : 'lb-year'}>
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
    <div className={narrow ? 'yr-seg' : 'lb-seg'} role="tablist" aria-label="View">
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
  const reflectionCard = (compact) => (
    <section className="lb-card lb-refl" id="yr-reflection" data-testid="yr-reflection" aria-labelledby="yr-refl-h">
      <div className="lb-card-h">
        <h2 id="yr-refl-h">{compact ? `Reflection on ${year}` : 'Reflection'}</h2>
        {!compact && <span className="lb-sub">In your own words</span>}
        <button type="button" className="lb-link lb-more" onClick={() => setEditing(true)} data-testid="yr-edit-reflection">
          {hasReflection(reflection) ? 'Edit reflection' : 'Write your reflection'}
        </button>
      </div>
      <dl className={`lb-refl-read ${compact ? 'is-stacked' : ''}`} data-testid="yr-refl-read">
        {REFLECTION_FIELDS.map((f) => (
          <div key={f.id}>
            <dt>{f.label}</dt>
            <dd className={reflection?.[f.id] ? '' : 'is-empty'}>{reflection?.[f.id] || 'Not written yet'}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
  if (mode === 'timeline')
    return (
      <LifeTimelineView
        data={data}
        now={now}
        today={today}
        narrow={narrow}
        modeSwitch={modeSwitch}
        updateMoments={updateMoments}
        onNavigate={onNavigate}
        year={year}
        yearPicker={yearPicker}
        reflection={
          <>
            {reflectionCard(true)}
            {editor}
          </>
        }
      />
    )

  if (narrow) {
    const four = six.filter((s) => ['kept', 'tasks', 'books', 'workouts'].includes(s.key))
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
            <button type="button" onClick={() => setEditing(true)} data-testid="yr-row-reflection">
              <span className="yr-ico is-gold">
                <PencilIcon size={16} />
              </span>
              <span className="yr-ph-text">
                <b>Your reflection</b>
                <small>{hasReflection(reflection) ? 'Written' : 'Highlights, lessons, goals'}</small>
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
        {frozenNote}
        {editor}
      </div>
    )
  }

  const short = shortVersion(six, review.now)
  const bestOf = (values) => {
    const top = Math.max(...values)
    return top > 0 ? MONTH_NAMES[values.indexOf(top)] : null
  }
  const monthRows = [
    review.now.money.has && {
      id: 'kept',
      label: 'Kept',
      total: whole(review.now.money.kept),
      values: review.now.money.months.map((m) => m.kept),
      best: review.now.money.best?.name ?? null,
      format: whole,
    },
    review.now.planner.has &&
      Array.isArray(review.now.planner.months) && {
        id: 'tasks',
        label: 'Tasks done',
        total: num(review.now.planner.tasksDone),
        values: review.now.planner.months,
        best: bestOf(review.now.planner.months),
        format: num,
      },
  ].filter(Boolean)

  return (
    <div className="view lb lb-year-view">
      <header className="lb-head">
        <div className="lb-head-text">
          <p className="lb-crumb">Life</p>
          <h1 className="lb-title">Your {year} in review</h1>
          <p className="lb-head-sub" data-testid="yr-subtitle">
            {range}
            {lastYear ? ` · compared with ${lastYear}` : ''}
          </p>
        </div>
        <div className="lb-head-actions">
          {modeSwitch}
          {yearPicker}
        </div>
      </header>

      <section className="lb-card is-dark lb-year-hero" aria-label={`${year}, the short version`}>
        <p className="lb-lbl">{year}, the short version</p>
        <p className="lb-year-line" data-testid="yr-short">
          {short.title}
        </p>
        {short.text && <p className="lb-year-more">{short.text}</p>}
      </section>

      <section className="lb-card is-flush" data-testid="yr-band" aria-label="The year in six numbers">
        <dl className="lb-six">
          {six.map((s) => (
            <div key={s.key} data-testid={`yr-six-${s.key}`}>
              <dt className="lb-lbl">{sixLabel(s)}</dt>
              <dd className="lb-big">{sixValue(s)}</dd>
              <Versus value={s.change} kind={s.kind} year={lastYear} />
            </div>
          ))}
        </dl>
      </section>

      {frozenNote && <div className="lb-frozen">{frozenNote}</div>}
      {!review.now.has && <p className="lb-note">Nothing recorded for {year} yet. As you use the app, this page fills itself in.</p>}

      <div className="lb-g2">
        {list.map((a) => (
          <DeskArea key={a.id} a={a} lastYear={lastYear} />
        ))}
      </div>

      {reflectionCard(false)}

      {monthRows.length > 0 && (
        <>
          <button type="button" className="lb-link lb-back" aria-expanded={months} onClick={() => setMonths(!months)} data-testid="yr-months-toggle">
            {months ? `Hide ${year} month by month` : `See ${year} month by month`}
          </button>
          {months && <DeskMonths rows={monthRows} year={year} currentMonth={isCurrent ? Number(today.slice(5, 7)) - 1 : -1} />}
        </>
      )}
      {editor}
    </div>
  )
}
