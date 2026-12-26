// Step 242: the covers and index pages of the Journal look on a computer, as in the design concepts (6 and 7).
//   - JournalCovers, "All journals": a cover for each journal, with a little of what is inside on the front.
//   - JournalIndex: Wealth, Planner or Life opened at its front: the contents on the left, how things stand on the right.
// They only point the way: every figure comes from lib/journalIndex.js and opens the page it belongs to.

import { daysBetween, fromDateKey } from '../lib/dates'
import { formatTime } from '../lib/time'
import { formatMoney } from '../lib/money'
import { nextSevenDays } from '../lib/homeRooms'
import { heroFacts } from '../lib/lifeDash'
import { comingUp, haveAndOwe, overviewBand } from '../lib/wealthOverview'
import { projectsOverview } from '../lib/projects'
import { bookYear } from '../lib/books'
import { formatHours, healthSummary } from '../lib/health'
import { nextTrip } from '../lib/travel'
import { habitCover, lifeAhead, pageNote, pocketSlip, shortDay } from '../lib/journalIndex'
import { NAV } from './nav'
import { EdgeTabs } from './JournalEdge'
import { PlusIcon } from './Icons'

const whole = (n) => formatMoney(n, { whole: true })
const SECTIONS = NAV.filter((g) => !g.alone)
const longDay = (key) => fromDateKey(key).toLocaleDateString('en-US', { month: 'long', day: 'numeric' })

/** Covers, Wealth, Planner, Life: the way round between these four pages. */
function Ways({ view, onNavigate }) {
  return (
    <nav className="ji-ways" aria-label="Journals">
      {[['covers', 'All journals'], ...SECTIONS.map((g) => [`index:${g.id}`, g.title])].map(([id, label]) => (
        <button key={id} type="button" aria-current={id === view ? 'page' : undefined} onClick={() => id !== view && onNavigate(id)}>
          {label}
        </button>
      ))}
    </nav>
  )
}

// ---------- The covers ----------

const Label = ({ name, note }) => (
  <span className="ji-label">
    <b>{name}</b>
    {note && <small>{note}</small>}
  </span>
)

function CalendarArt() {
  return (
    <svg className="ji-art" viewBox="0 0 140 150" aria-hidden="true">
      <rect x="4" y="14" width="132" height="126" />
      <path d="M4 44h132M36 4v20M104 4v20M37 44v96M70 44v96M103 44v96M4 76h132M4 108h132" />
    </svg>
  )
}

const ART = {
  travel: (
    <svg className="ji-art" viewBox="0 0 126 126" aria-hidden="true">
      <circle cx="63" cy="63" r="58" />
      <circle cx="63" cy="63" r="42" strokeWidth="1.5" />
      <path d="M30 74 96 44 74 92 62 72Z" />
    </svg>
  ),
  books: (
    <svg className="ji-art" viewBox="0 0 172 260" aria-hidden="true">
      <rect x="1" y="1" width="170" height="258" />
      <rect x="7" y="7" width="158" height="246" strokeWidth="0.8" />
      <path d="M86 30c-14 0-20 10-20 18 0 10 8 14 14 10M86 30c14 0 20 10 20 18 0 10-8 14-14 10M86 30V74M58 74h56M86 230c-14 0-20-10-20-18 0-10 8-14 14-10M86 230c14 0 20-10 20-18 0-10-8-14-14-10M86 230v-44M58 186h56" />
    </svg>
  ),
  health: (
    <svg className="ji-art" viewBox="0 0 150 60" aria-hidden="true">
      <path d="M2 34h38l10-18 16 34 14-44 12 28h56" />
    </svg>
  ),
  airforce: (
    <svg className="ji-art" viewBox="0 0 158 70" aria-hidden="true">
      <path d="M79 8l7.6 17.5 19 1.7-14.4 12.5 4.3 18.6L79 48.5 62.5 58.3l4.3-18.6-14.4-12.5 19-1.7ZM2 26h42M12 36h34M22 46h22M156 26h-42M146 36h-34M136 46h-22" />
    </svg>
  ),
}

function Squares({ shares }) {
  return (
    <span className="ji-squares" aria-hidden="true">
      {shares.map((s, i) => (
        <i key={i} className={s === null ? 'is-ahead' : ''} style={s ? { '--share': `${Math.round((0.25 + s * 0.75) * 100)}%` } : undefined} />
      ))}
    </span>
  )
}

/** What is drawn on each cover. `note` is the page's own few words (pageNote). */
function Front({ id, note, d, today }) {
  const year = today.slice(0, 4)
  switch (id) {
    case 'today':
      return (
        <>
          <b>Today</b>
          <span className="ji-under">{fromDateKey(today).toLocaleDateString('en-US', { month: 'long' })}</span>
          <span className="ji-tucked">{note}</span>
        </>
      )
    case 'planner':
      return (
        <>
          <CalendarArt />
          <span className="ji-year">{year}</span>
          <i className="ji-ribbon" />
        </>
      )
    case 'habits':
      return (
        <>
          <b>Habits</b>
          <Squares shares={habitCover(d.habits, today)} />
        </>
      )
    case 'projects':
      return (
        <>
          <b>Projects</b>
          {projectsOverview(d.projects, d.tasks, today)
            .rows.slice(0, 3)
            .map((r) => (
              <span key={r.project.id} className="ji-divider">
                {r.project.name}
              </span>
            ))}
        </>
      )
    case 'review':
      return (
        <>
          <span className="ji-plate">
            <b>{year}</b>
            <small>Year in review</small>
          </span>
        </>
      )
    case 'notes':
      return <Label name="Notes" note={note} />
    case 'budget':
      return <Label name="Budget" note={note} />
    case 'recipes':
      return <Label name="Recipes" note={note} />
    default:
      return (
        <>
          <b>{{ travel: 'Travel', books: 'Books', health: 'Health', airforce: 'Air Force' }[id]}</b>
          {ART[id]}
          {note && <span className="ji-foot">{note.replace(' a night', '')}</span>}
        </>
      )
  }
}

const COVERS = [
  ['today', 'Today'],
  ['planner', 'Calendar'],
  ['habits', 'Habits'],
  ['notes', 'Notes'],
  ['projects', 'Projects'],
  ['budget', 'Budget'],
  ['travel', 'Travel'],
  ['books', 'Books'],
  ['recipes', 'Recipes'],
  ['health', 'Health'],
  ['airforce', 'Air Force'],
  ['review', 'Year in review'],
]

function JournalCovers({ d, today, onNavigate }) {
  return (
    <div className="view ji-covers">
      <header className="ji-top">
        <h1>All journals</h1>
        <Ways view="covers" onNavigate={onNavigate} />
      </header>
      <ul className="ji-shelf" data-testid="journal-covers">
        {COVERS.map(([id, name]) => {
          const note = pageNote(id, d, today)
          return (
            <li key={id}>
              <button type="button" onClick={() => onNavigate(id)} data-testid={`cover-${id}`} aria-label={note && note !== name ? `${name}: ${note}` : name}>
                <span className="ji-book" aria-hidden="true">
                  <span className={`ji-board is-${id}`}>
                    <Front {...{ id, note, d, today }} />
                  </span>
                </span>
                <span className="ji-name">{name}</span>
                {note && <span className="ji-note">{note}</span>}
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

// ---------- The index pages ----------

const WHOLE_NAMES = { networth: 'Accounts', planner: 'Calendar', today: 'Today', completed: 'Done', travel: 'Travel', bills: 'Bills' }
/** Every page of a section, those behind a page's own tabs too: [{ id, label }]. */
const pagesOf = (g) =>
  [...g.items, ...(g.id === 'planner' ? NAV.find((x) => x.id === 'calendar').items : [])].flatMap((item) => (item.tabs ?? [item]).map((t) => ({ id: t.id, label: WHOLE_NAMES[t.id] ?? t.label })))

function Figure({ label, value, big, circled, bad }) {
  return (
    <div className={`${big ? 'is-big' : ''} ${circled ? 'is-circled' : ''}`}>
      <dt>{label}</dt>
      <dd className={bad ? 'is-bad' : ''}>{value}</dd>
    </div>
  )
}

function Lines({ title, items, empty }) {
  return (
    <section>
      <h3>{title}</h3>
      {items.length ? (
        <ul className="ji-lines">
          {items.map((x) => (
            <li key={x.id}>
              <button type="button" onClick={x.open}>
                <span className={x.late ? 'is-bad' : ''}>{x.when}</span>
                <span>{x.name}</span>
                {x.value && <span>{x.value}</span>}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="ji-none">{empty}</p>
      )}
    </section>
  )
}

function Bars({ title, rows, empty }) {
  return (
    <section>
      <h3>{title}</h3>
      {rows.length ? (
        <ul className="ji-bars">
          {rows.map((r) => (
            <li key={r.id}>
              <span title={r.name}>{r.name}</span>
              <span>
                <i style={{ width: `${Math.max(2, Math.min(100, r.share * 100))}%` }} />
              </span>
              <span>{r.value}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="ji-none">{empty}</p>
      )}
    </section>
  )
}

function WealthSide({ d, today, go, onAddTransaction }) {
  const b = overviewBand(d.budget, today)
  const have = haveAndOwe(d.budget?.accounts, d.budget?.goals)
  const top = Math.max(1, ...have.map((x) => Math.abs(x.value)))
  return (
    <>
      <dl className="ji-figures">
        {b.netWorth != null && <Figure big label="Net worth" value={whole(b.netWorth)} />}
        {b.month && <Figure label="Kept this month" value={whole(b.month.kept)} bad={b.month.kept < 0} />}
        {b.left && <Figure label="Left to spend" value={whole(b.left.remaining)} circled bad={b.left.remaining < 0} />}
      </dl>
      {b.left?.perDay > 0 && b.left.remaining > 0 && <p className="ji-pen is-red">{whole(b.left.perDay)} a day</p>}
      <Lines
        title="Coming up"
        empty="No bills or paydays in the next two weeks."
        items={comingUp({ bills: d.bills, paychecks: d.paychecks, today }, 14, 4).map((x) => ({ id: x.id, when: x.late ? 'Late' : shortDay(x.date), late: x.late, name: x.name, value: x.amount ? formatMoney(Math.abs(x.amount)) : '', open: () => go(x.kind === 'bill' ? 'bills' : 'paychecks') }))}
      />
      <Bars title="What you have and owe" empty="Your accounts show here once they are in the app." rows={have.map((x) => ({ id: x.id, name: x.label, share: Math.abs(x.value) / top, value: whole(Math.abs(x.value)) }))} />
      <div className="ji-buttons">
        <button type="button" className="button is-main" onClick={onAddTransaction}>
          <PlusIcon size={13} /> Transaction
        </button>
        <button type="button" className="button" onClick={() => go('networth')}>
          Accounts
        </button>
      </div>
    </>
  )
}

function PlannerSide({ d, today, go, onEdit, onAdd }) {
  const f = heroFacts(d, today)
  const week = nextSevenDays({ tasks: d.tasks, bills: [], dates: d.dates }, today)
    .flatMap((day) => day.items.map((x) => ({ ...x, date: day.key })))
    .slice(0, 6)
  const rows = projectsOverview(d.projects, d.tasks, today).rows.filter((r) => r.total > 0)
  return (
    <>
      <dl className="ji-figures">
        <Figure big label="Left today" value={f.tasks.left} />
        <Figure label="Done this week" value={f.doneWeek} />
        {f.habits.total > 0 && <Figure label="Habits on target" value={`${f.habits.met} of ${f.habits.total}`} circled />}
      </dl>
      {f.tasks.overdue > 0 && <p className="ji-pen is-red">{f.tasks.overdue} late</p>}
      <Lines
        title="The next 7 days"
        empty="Nothing planned for the next 7 days."
        items={week.map((x) => ({ id: x.id, when: x.date === today ? 'Today' : shortDay(x.date), name: x.title, value: x.time ? formatTime(x.time) : '', open: () => (x.task ? onEdit(x.task) : go('dates')) }))}
      />
      <Bars title="Projects" empty="No open projects with tasks." rows={rows.slice(0, 3).map((r) => ({ id: r.project.id, name: r.project.name, share: r.done / r.total, value: `${r.done} of ${r.total}` }))} />
      <div className="ji-buttons">
        <button type="button" className="button is-main" onClick={() => onAdd(today)}>
          <PlusIcon size={13} /> Task
        </button>
        <button type="button" className="button" onClick={() => go('planner')}>
          Calendar
        </button>
      </div>
    </>
  )
}

function LifeSide({ d, today, go }) {
  const trip = nextTrip(d.travel?.trips ?? [], today)
  const until = trip ? Math.max(0, daysBetween(today, trip.startDate)) : null
  const y = bookYear(d.books?.items ?? [], d.books?.goals ?? {}, today)
  const sleep = healthSummary(d.health?.entries ?? [], today).avgSleep
  const reading = (d.books?.items ?? []).filter((b) => b.status === 'reading').sort((a, b) => (b.progress ?? 0) - (a.progress ?? 0))
  return (
    <>
      <dl className="ji-figures">
        {trip && <Figure big label={`${until === 1 ? 'Day' : 'Days'} to ${trip.name}`} value={until} />}
        <Figure label="Books this year" value={y.goal ? `${y.done} of ${y.goal}` : y.done} big={!trip} circled />
        {sleep != null && <Figure label="Average sleep" value={formatHours(sleep)} />}
      </dl>
      <Lines
        title="Coming up"
        empty="No dates or trips coming up."
        items={lifeAhead(d, today, 5).map((x) => ({ id: x.id, when: shortDay(x.date), name: x.name, value: x.days === 0 ? 'Today' : x.days === 1 ? 'Tomorrow' : `${x.days} days`, open: () => go(x.view) }))}
      />
      <Bars title="Reading now" empty="No book on the go." rows={reading.slice(0, 3).map((b) => ({ id: b.id, name: b.title, share: (b.progress ?? 0) / 100, value: b.progress == null ? '' : `${b.progress}%` }))} />
      <div className="ji-buttons">
        <button type="button" className="button" onClick={() => go('dates')}>
          Dates
        </button>
        <button type="button" className="button" onClick={() => go('health')}>
          Health log
        </button>
      </div>
    </>
  )
}

const RIGHT = {
  wealth: ['Where you stand', WealthSide],
  planner: ['The week ahead', PlannerSide],
  life: ['What’s ahead', LifeSide],
}

function JournalIndex({ section, d, today, onNavigate, ...actions }) {
  const g = SECTIONS.find((x) => x.id === section)
  const pages = pagesOf(g)
  const [heading, Side] = RIGHT[section]
  const slip = pocketSlip(section, d, today)
  return (
    <div className={`view ji-open is-${section}`}>
      <Ways view={`index:${section}`} onNavigate={onNavigate} />
      <div className="ji-binding">
        <div className="ji-leaf is-contents">
          <h1>{g.title}</h1>
          <p className="ji-sub">
            {today.slice(0, 4)}, {pages.length} pages
          </p>
          <ol className="ji-contents" data-testid="journal-contents">
            {pages.map((p) => (
              <li key={p.id}>
                <button type="button" onClick={() => onNavigate(p.id)}>
                  <span>{p.label}</span>
                  <i aria-hidden="true" />
                  <span>{pageNote(p.id, d, today)}</span>
                </button>
              </li>
            ))}
          </ol>
          <div className="ji-pocket">
            {slip && (
              <button type="button" onClick={() => onNavigate(slip.view)}>
                <span>{slip.text}</span>
                <small>{slip.note}</small>
              </button>
            )}
          </div>
        </div>
        <div className="ji-leaf is-now">
          <header>
            <h2>{heading}</h2>
            <span>{longDay(today)}</span>
          </header>
          <Side d={d} today={today} go={onNavigate} {...actions} />
        </div>
        <i className="ji-elastic" aria-hidden="true" />
        <EdgeTabs section={section} view={null} onSelect={onNavigate} />
      </div>
    </div>
  )
}

/** The covers, or one section's index. */
export function JournalFront({ section, ...rest }) {
  return section ? <JournalIndex section={section} {...rest} /> : <JournalCovers {...rest} />
}
