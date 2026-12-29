// Step 255: pages of the Heirloom that are written on the page itself, not on papers lying on it: the Agenda (107), the
// important dates (108), the goals (406) and, from Step 256, what is done (109), the net worth (306) and the recipes
// (601 to 613, the left page). The timeline's list (903), the settings (990) and a trip's plan are
// written the same way by their own files. How it looks: styles/journalInk.css, on a view with `is-ink`.

import { useFlow } from '../hooks/useFlow'
import { useCategories } from '../hooks/useCategories'
import { fromDateKey } from '../lib/dates'
import { dateStatus, reminderWindow } from '../lib/importantDates'
import { finishNote } from '../lib/journal'
import { inWords, yearAhead } from '../lib/journalLast'
import { netWorthStory, STALE_DAYS } from '../lib/financeOverview'
import { sinceStart } from '../lib/journalMoney'
import { formatMoney } from '../lib/money'
import { isHighProtein, minutesText } from '../lib/recipes'
import { groupBucket } from '../lib/travel'
import { Spread } from './JournalMoney'
import { ExtraRow } from './PlanExtras'
import { TaskItem } from './TaskItem'

const say = (key, options) => fromDateKey(key).toLocaleDateString(undefined, options)
const longDay = (key) => say(key, { weekday: 'long', month: 'long', day: 'numeric' })
/** Under a date: its weekday, and with the first of a month the month as well: "Fri, Jan" (not "Jan Fri"). */
const dayName = (key, before) => `${say(key, { weekday: 'short' })}${key.slice(0, 7) === before.slice(0, 7) ? '' : `, ${say(key, { month: 'short' })}`}`
const away = (n) => (n === 1 ? 'tomorrow' : `in ${n} days`)

/** 107: what is next, then a day after another with its date in the margin; `side` is the right page. */
export function WrittenAgenda({ next, kinds, agenda, empty, foot, today, onOpenDay, onOpenItem, itemProps, side }) {
  const categories = useCategories()
  const days = agenda.flatMap((g) => g.days)
  return (
    <Spread
      className="ji-agenda"
      left={
        <>
          {next && (
            <section className="ji-next" aria-label="Next up" data-stays data-testid="urgent-cards">
              <span className="ji-pen" aria-hidden="true">
                next!
              </span>
              <p data-testid="urgent-card">
                <button type="button" onClick={() => itemProps.onEdit(next.task)}>
                  <mark>{next.task.title}</mark>
                </button>
                <small>
                  {next.when} · {categories.get(next.task.category).label}
                </small>
              </p>
              <button type="button" className="button" onClick={() => itemProps.onToggle(next.task.id)}>
                Done
              </button>
            </section>
          )}
          <div className="ji-kinds" data-stays>
            {kinds}
          </div>
          <section aria-label="Countdown" data-testid="countdown-list" data-note="The days ahead">
            {days.length === 0 && <p className="empty-state">{empty}</p>}
            {days.map((d, i) => (
              <div key={d.key} className="ji-day">
                <button type="button" className="ji-date" onClick={() => onOpenDay?.(d.key)} aria-label={`Open ${longDay(d.key)} in the Calendar`} title="Open this day in the Calendar">
                  <b>{Number(d.key.slice(8))}</b>
                  <small>{dayName(d.key, days[i - 1]?.key ?? today)}</small>
                </button>
                <ul className="task-list">
                  {[
                    ...d.extras.map((item) => (right) => <ExtraRow key={item.id} item={item} day={d.key} onOpen={onOpenItem} right={right} />),
                    ...d.tasks.map((t) => (right) => <TaskItem key={t.id} task={t} today={today} showDate={false} aside={right} {...itemProps} />),
                  ].map((row, at) => row(at === 0 ? <span className="ji-when">{away(d.away)}</span> : null))}
                </ul>
              </div>
            ))}
            {foot && <p className="field-hint">{foot}</p>}
          </section>
        </>
      }
      right={side}
    />
  )
}

/** 108: the dates month by month, and the year ahead with their days ringed. */
export function WrittenDates({ groups, dates, today, onEdit, onDone, needs, done }) {
  return (
    <Spread
      className="ji-dates"
      left={
        <section aria-label="Coming up" data-testid="dates-coming-up" data-of="dates" data-note="Coming up">
          {groups.length === 0 && <p className="empty-state">No dates yet. Add a renewal, deadline, birthday or event.</p>}
          {groups.map((g) => (
            <div key={g.key} data-testid="dates-month">
              <h3>{g.key === 'past' ? g.label : say(`${g.key}-01`, { month: 'long', ...(g.key.slice(0, 4) !== today.slice(0, 4) && { year: 'numeric' }) })}</h3>
              <ul>
                {g.items.map((item) => {
                  const status = dateStatus(item, today)
                  return (
                    <li key={item.id} className={`ji-daterow is-${status.key}`} data-testid="date-row">
                      <span className={reminderWindow(item, today).started ? 'ji-ringed' : ''}>{Number(item.date.slice(8))}</span>
                      <p>
                        <button type="button" onClick={() => onEdit(item)}>
                          {item.title}
                        </button>
                        <small>{[item.endDate && `until ${say(item.endDate, { month: 'short', day: 'numeric' })}`, item.category, item.yearly && 'every year'].filter(Boolean).join(', ')}</small>
                      </p>
                      <span className="ji-dots" aria-hidden="true" />
                      <span className="ji-when" data-testid="date-countdown">
                        {say(item.date, { weekday: 'short' })}, {status.label.toLowerCase()}
                      </span>
                      <button type="button" className="button" onClick={() => onDone(item)} aria-label={`Mark "${item.title}" done`}>
                        Done
                      </button>
                    </li>
                  )
                })}
              </ul>
            </div>
          ))}
        </section>
      }
      right={
        <>
          <section className="ji-year" aria-label="The year ahead" data-stays data-note="The year ahead" data-testid="dates-year">
            <h2>The year ahead</h2>
            <div data-whole>
              {yearAhead(dates, today).map((m) => (
                <div key={m.key} role="group" aria-label={m.name}>
                  <h3 aria-hidden="true">{m.label}</h3>
                  <p>
                    {m.days.map((d, i) => (
                      <span key={d.key} style={i ? undefined : { gridColumnStart: m.from }} className={d.key === today ? 'is-today' : ''}>
                        {d.items.length ? (
                          <button type="button" className="ji-ringed" onClick={() => onEdit(d.items[0])} aria-label={`${longDay(d.key)}: ${d.items.map((x) => x.title).join(', ')}`} title={d.items.map((x) => x.title).join(', ')}>
                            {i + 1}
                          </button>
                        ) : (
                          i + 1
                        )}
                      </span>
                    ))}
                  </p>
                </div>
              ))}
            </div>
          </section>
          {needs}
          {done}
        </>
      }
    />
  )
}

/** 406: every goal on one list that goes on from the left page to the right, a category after another. */
export function WrittenGoals({ items, onEdit, onToggle, onAdd }) {
  const rows = groupBucket(items).flatMap((g) => g.items.map((item, i) => ({ item, group: i === 0 ? g : null })))
  const [flow, left, right] = useFlow('goals', rows)
  const says = (item) =>
    [item.location, item.status === 'in-progress' && 'in progress', item.status !== 'done' && item.priority === 'high' && 'high priority', item.status === 'done' && item.doneOn && say(item.doneOn, { month: 'short', year: 'numeric' })].filter(Boolean).join(', ')
  // A category too long for the rest of the left page: its name is over the part on the right as well.
  const goesOn = right?.length > 0 && !right[0].group ? rows.slice(0, left.length).findLast((r) => r.group)?.group.name : undefined
  const side = (list, ref, on) => (
    <section aria-label="Goals" data-of="goals" data-note="Goals">
      <ul ref={ref} data-flow="" data-goes-on={on}>
        {list.map(({ item, group }) => (
          <li key={item.id} className={group ? 'is-first' : ''} data-first={group ? '' : undefined}>
            {group && (
              <header data-testid="bucket-group">
                <h2>{group.name}</h2>
                <small data-testid="bucket-group-count">
                  {group.items.filter((i) => i.status === 'done').length} of {group.items.length} done
                </small>
                <button type="button" className="text-button" onClick={() => onAdd(group.name === 'Other' ? '' : group.name)} aria-label={`Add to ${group.name}`}>
                  + Add one
                </button>
              </header>
            )}
            <div className={`ji-goal ${item.status === 'done' ? 'is-done' : ''}`} data-testid="bucket-row">
              <input type="checkbox" checked={item.status === 'done'} onChange={() => onToggle(item.id)} aria-label={`Done: ${item.title}`} />
              <p>
                <button type="button" className="bill-name" onClick={() => onEdit(item)}>
                  {item.title}
                </button>
                <small>{says(item)}</small>
              </p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
  return (
    <Spread
      className="ji-goals"
      left={rows.length ? side(left, flow) : <p className="empty-state">No goals yet. Add experiences, places and milestones you want to reach.</p>}
      right={rows.length > 0 && side(right, undefined, goesOn)}
    />
  )
}

/** 109: what is done, crossed off day by day, and a stroke for every task of the last fourteen days. */
export function WrittenDone({ days, more, empty, bars, busiest, today, itemProps }) {
  const gap = Math.min(10, 190 / Math.max(1, ...bars.map((b) => b.n)))
  return (
    <Spread
      className="ji-done"
      left={
        <section className="co-list" aria-label="Done by day" data-of="tasks" data-note="Done by day">
          {days.length === 0 && <p className="empty-state">{empty}</p>}
          {days.map((d, i) => (
            <div key={d.key} className="ji-day" data-testid="journal-day" data-day={d.key}>
              <h3 className="ji-date" aria-label={`${longDay(d.key)}, ${d.done} done`}>
                <b>{Number(d.key.slice(8))}</b>
                <small>{d.key === today ? 'today' : dayName(d.key, days[i - 1]?.key ?? today)}</small>
              </h3>
              <ul className="task-list">
                {d.tasks.map((t) => {
                  const { time, timing } = finishNote(t)
                  const late = t.completed && timing?.kind === 'late'
                  return (
                    <TaskItem
                      key={t.id}
                      task={t}
                      today={today}
                      showDate={false}
                      {...itemProps}
                      aside={
                        <span className={`ji-when ${late ? 'is-late' : ''}`} data-testid="finish-note" title={`${t.completed ? 'Finished' : 'Cancelled'} at ${time}`}>
                          {!t.completed ? 'cancelled' : late ? `${timing.days} ${timing.days === 1 ? 'day' : 'days'} late` : t.dueDate ? 'on time' : ''}
                        </span>
                      }
                    />
                  )
                })}
              </ul>
            </div>
          ))}
          {more}
        </section>
      }
      right={
        <section aria-label="Tasks done in the last 14 days" data-stays data-testid="done-14">
          <h2>Last 14 days</h2>
          <div className="ji-strokes">
            {bars.map((b) => (
              <span key={b.key} className={b.key === today ? 'is-today' : ''} title={`${say(b.key, { month: 'short', day: 'numeric' })}: ${b.n} done`}>
                <span className="visually-hidden">
                  {say(b.key, { month: 'short', day: 'numeric' })}: {b.n} done
                </span>
                {Array.from({ length: b.n }, (_, i) => (
                  <i key={i} aria-hidden="true" style={{ height: gap }} />
                ))}
              </span>
            ))}
          </div>
          <p className="ji-axis" aria-hidden="true">
            <span>{say(bars[0].key, { month: 'long', day: 'numeric' })}</span>
            <span>today</span>
          </p>
          {busiest && (
            <p className="ji-pen ji-remark" data-testid="journal-busiest">
              Busiest this week: {busiest.label}, {busiest.count} crossed off
            </p>
          )}
        </section>
      }
    />
  )
}

const dollars = (n) => formatMoney(n, { whole: true }).replace('-', '−')

/** The net worth of every month as one line in blue ink; the last one in red. */
function WorthLine({ history }) {
  const points = history.filter((h) => h.netWorth != null)
  if (points.length < 2) return null
  const W = 540
  const H = 225
  const values = points.map((p) => p.netWorth)
  const lo = Math.min(...values)
  const hi = Math.max(...values)
  const x = (i) => 26 + (i / (points.length - 1)) * (W - 60)
  const y = (v) => 44 + ((hi - v) / (hi - lo || 1)) * (H - 96)
  const every = Math.ceil(points.length / 7)
  const last = points.length - 1
  return (
    <svg className="ji-worthline" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Net worth by month: ${points.map((p) => `${p.month} ${dollars(p.netWorth)}`).join(', ')}`} data-testid="worth-line">
      <path className="is-rule" d={[0, 1, 2, 3].map((i) => `M0 ${44 + (i * (H - 96)) / 3}H${W}`).join('')} />
      <path className="is-floor" d={`M0 ${H - 28}H${W}`} />
      <path className="is-line" d={points.map((p, i) => `${i ? 'L' : 'M'}${x(i)} ${y(p.netWorth)}`).join('')} />
      {points.map((p, i) => (
        <g key={p.month}>
          {(points.length <= 14 || i === last) && <circle cx={x(i)} cy={y(p.netWorth)} r={i === last ? 5.5 : 4} className={i === last ? 'is-now' : ''} />}
          {(last - i) % every === 0 && (
            <text x={x(i)} y={H - 7} textAnchor="middle">
              {p.month.slice(0, 3)}
            </text>
          )}
        </g>
      ))}
      <text className="is-pen" x={W} y={y(points[last].netWorth) - 15} textAnchor="end">
        {dollars(points[last].netWorth)}
      </text>
    </svg>
  )
}

/** One side of the books: every account (or, with none, the lines of the spreadsheet), the biggest first. */
function Accounts({ title, testId, rows, sum, cardOfMonth, onEdit }) {
  return (
    <section aria-label={title} data-stays data-of="accounts" data-note={title} data-testid={testId}>
      <h2>{title}</h2>
      {rows.length === 0 ? (
        <p className="empty-state">{testId === 'liabilities-list' ? 'Nothing. Well done.' : 'Nothing listed yet.'}</p>
      ) : (
        <ul className="ji-accounts">
          {[...rows]
            .sort((a, b) => (b.balance ?? 0) - (a.balance ?? 0))
            .map((a) => {
              const stale = a.daysSince != null && a.daysSince > STALE_DAYS
              const about = [a.name === cardOfMonth && 'card of the month', a.institution && !a.name.includes(a.institution) && a.institution, a.limit != null && `${a.used ?? 0}% of ${dollars(a.limit)} used`].filter(Boolean).join(', ')
              return (
                <li key={a.id ?? a.name} data-testid="account-row">
                  {onEdit ? (
                    <button type="button" onClick={() => onEdit(a)} aria-label={`Change ${a.name}`}>
                      {a.name}
                    </button>
                  ) : (
                    <b>{a.name}</b>
                  )}
                  <small title={about || undefined}>
                    {about}
                    {stale && <em>{about ? ', ' : ''}checked {a.daysSince} days ago</em>}
                  </small>
                  <span className="ji-dots" aria-hidden="true" />
                  <i>{sum && a.balance ? `${Math.round((a.balance / sum) * 100)}%` : ''}</i>
                  <span className="ji-amount">{a.balance == null ? '—' : formatMoney(a.balance).replace('-', '−')}</span>
                </li>
              )
            })}
        </ul>
      )}
    </section>
  )
}

/** 306: every account under what you own and what you owe, and on the right how it went month by month. */
export function WrittenWorth({ accounts, netWorth, figures: f, today, onEdit, updated }) {
  const history = netWorth?.history ?? []
  const sides = accounts
    ? [accounts.list.filter((a) => a.group !== 'cards' && a.group !== 'loans'), accounts.list.filter((a) => a.group === 'cards' || a.group === 'loans')]
    : [netWorth?.assetItems, netWorth?.liabilityItems].map((items) => (items ?? []).filter((i) => i.amount).map((i) => ({ name: i.name, balance: i.amount })))
  const rise = sinceStart(history, f.net, today)
  const story = (netWorth ? netWorthStory(netWorth) : []).filter((line) => !line.startsWith('Your net worth')) // the title says that
  return (
    <Spread
      className="ji-worth"
      data-testid="networth-tab"
      left={
        <>
          <Accounts title="What you own" testId="assets-list" rows={sides[0]} sum={f.own} cardOfMonth={accounts?.cardOfMonth} onEdit={onEdit} />
          <Accounts title="What you owe" testId="liabilities-list" rows={sides[1]} sum={f.owe} cardOfMonth={accounts?.cardOfMonth} onEdit={onEdit} />
          {f.net != null && (
            <p className="ji-left" data-stays>
              {f.net < 0 ? 'Still to pay back' : 'What’s left is yours'}
              <span className="ji-dots" aria-hidden="true" />
              <b data-testid="register-total">{formatMoney(f.net).replace('-', '−')}</b>
            </p>
          )}
        </>
      }
      right={
        <>
          {history.length > 1 && (
            <section aria-label="Month by month" data-stays data-note="Month by month">
              <h2>
                Month by month{' '}
                {rise && (
                  <small className="ji-pen">
                    {rise.change > 0 ? 'up' : 'down'} {dollars(Math.abs(rise.change))} since {rise.since}
                  </small>
                )}
              </h2>
              <WorthLine history={history} />
            </section>
          )}
          {story.length > 0 && (
            <section aria-label="What it says" data-stays data-note="What it says" data-testid="networth-story">
              <h2>What it says</h2>
              <div data-whole>
                {story.map((line) => (
                  <p key={line}>{line}</p>
                ))}
              </div>
            </section>
          )}
          {history.length > 0 && (
            <section aria-label="Month-end history" data-of="months" data-note="Month-end history">
              <h2>Month ends</h2>
              <table className="ji-months" data-testid="networth-months">
                <thead>
                  <tr>
                    <th scope="col">Month</th>
                    <th scope="col">Own</th>
                    <th scope="col">Owe</th>
                    <th scope="col">Net worth</th>
                    <th scope="col">Change</th>
                  </tr>
                </thead>
                <tbody>
                  {[...history].reverse().map((m) => (
                    <tr key={m.month}>
                      <td>{m.month}</td>
                      <td>{m.assets == null ? '' : dollars(m.assets)}</td>
                      <td>{m.liabilities == null ? '' : dollars(m.liabilities)}</td>
                      <td>{m.netWorth == null ? '' : dollars(m.netWorth)}</td>
                      <td className={m.change < 0 ? 'is-down' : ''}>{m.change == null ? '' : `${m.change < 0 ? '−' : '+'}${dollars(Math.abs(m.change))}`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}
          {updated && (
            <p className="ji-pen ji-remark" data-testid="finance-updated">
              {updated}
            </p>
          )}
        </>
      }
    />
  )
}

/** 601 to 613, the left page: the recipes of one kind as on a menu, the one that is open ringed. */
export function RecipeMenu({ title, total, groups, titled, selected, empty, query, onQuery, onOpen, onAdd, flash }) {
  const shown = groups.reduce((n, g) => n + g.list.length, 0)
  return (
    <div className={`ji-menu ${shown > 9 ? 'is-long' : ''}`}>
      <header className="page-head" data-stays>
        <h1 data-testid="recipes-headline">{title}</h1>
        <p data-testid="recipes-subtitle">
          <span>
            {query ? `${shown} found` : `${total ? inWords(total) : 'no'} ${total === 1 ? 'recipe' : 'recipes'}`}
          </span>
        </p>
      </header>
      <section className="recipe-list-card" data-stays data-of="recipes" aria-label={title}>
        {shown === 0 && <p className="empty-state">{empty}</p>}
        {groups.map((g) => (
          <div key={g.id}>
            {titled && <h2>{g.label}</h2>}
            <ul>
              {g.list.map((r) => (
                <li key={r.id}>
                  <button type="button" className={r.id === selected?.id ? 'is-selected' : ''} aria-current={r.id === selected?.id ? 'true' : undefined} onClick={() => onOpen(r.id)} data-testid="recipe-item">
                    <span className="ji-dish">
                      <span className="recipe-item-name">{r.name}</span>
                      {r.favorite && (
                        <span className="ji-star">
                          <span aria-hidden="true">★</span>
                          <span className="visually-hidden"> Favourite</span>
                        </span>
                      )}{' '}
                      <small>{[isHighProtein(r) && 'high protein', r.freezerLife && 'freezes well'].filter(Boolean).join(', ')}</small>
                    </span>
                    <span className="ji-dots" aria-hidden="true" />
                    <span className="ji-when">{minutesText(r.totalMin)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </section>
      <footer data-stays>
        <input type="search" value={query} onChange={(e) => onQuery(e.target.value)} placeholder="Find a recipe…" aria-label="Search recipes" />
        <button type="button" className="button" onClick={onAdd}>
          + Add recipe
        </button>
      </footer>
      {flash}
    </div>
  )
}
