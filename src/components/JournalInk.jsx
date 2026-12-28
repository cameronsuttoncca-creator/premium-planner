// Step 255: pages of the Heirloom that are written on the page itself, not on papers lying on it: the Agenda (107), the
// important dates (108) and the goals (406). The timeline's list (903), the settings (990) and a trip's plan are
// written the same way by their own files. How it looks: styles/journalInk.css, on a view with `is-ink`.

import { useFlow } from '../hooks/useFlow'
import { useCategories } from '../hooks/useCategories'
import { fromDateKey } from '../lib/dates'
import { dateStatus, reminderWindow } from '../lib/importantDates'
import { yearAhead } from '../lib/journalLast'
import { groupBucket } from '../lib/travel'
import { Spread } from './JournalMoney'
import { ExtraRow } from './PlanExtras'
import { TaskItem } from './TaskItem'

const say = (key, options) => fromDateKey(key).toLocaleDateString(undefined, options)
const longDay = (key) => say(key, { weekday: 'long', month: 'long', day: 'numeric' })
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
                  <small>{d.key.slice(0, 7) === (days[i - 1]?.key ?? today).slice(0, 7) ? say(d.key, { weekday: 'short' }) : say(d.key, { weekday: 'short', month: 'short' })}</small>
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
  const side = (list, ref) => (
    <section aria-label="Goals" data-of="goals" data-note="Goals">
      <ul ref={ref} data-flow="">
        {list.map(({ item, group }) => (
          <li key={item.id} className={group ? 'is-first' : ''}>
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
      right={rows.length > 0 && side(right)}
    />
  )
}
