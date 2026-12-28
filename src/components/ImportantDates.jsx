// The Important Dates page (Step 41): renewals, deadlines, birthdays and events, each with a
// countdown and "remind me X days before". Also the strip on Today and the import preview.

import { useState } from 'react'
import { daysBetween, formatLongDate, fromDateKey, todayKey } from '../lib/dates'
import {
  DATE_CATEGORIES,
  DEFAULT_REMIND_DAYS,
  MAX_REMIND_DAYS,
  agendaGroups,
  canUndo,
  dateStatus,
  datesGlance,
  groupDates,
  lastDay,
  reminderWindow,
} from '../lib/importantDates'
import { useJournalLook } from '../lib/journalLook'
import { useNarrowScreen, wideScreen } from '../hooks/useNarrowScreen'
import { PlusIcon, RepeatIcon } from './Icons'
import { WrittenDates } from './JournalInk'
import { ConfirmDialog, Modal } from './Modal'
import { GroupTitle, PhoneRow, Rows } from './MoneyPhone'

const fmt = (key, options) => fromDateKey(key).toLocaleDateString(undefined, options)
const longDate = (key, today) =>
  fmt(key, { weekday: 'short', month: 'short', day: 'numeric', ...(key.slice(0, 4) === today.slice(0, 4) ? {} : { year: 'numeric' }) })
const plural = (n, word) => `${n} ${n === 1 ? word : `${word}s`}`
const shortDate = (key, today) => fmt(key, { month: 'short', day: 'numeric', ...(key.slice(0, 4) === today.slice(0, 4) ? {} : { year: 'numeric' }) })

/** "Sat, Dec 19", or "Dec 19 – Dec 27" for a date with an end date. */
const dateText = (item, today) =>
  item.endDate ? `${shortDate(item.date, today)} – ${shortDate(item.endDate, today)}` : longDate(item.date, today)

/** The countdown chip: "In 5 days", "Today", "3 days ago". */
export function Countdown({ item, today }) {
  const status = dateStatus(item, today)
  return (
    <span className={`date-countdown is-${status.key}`} data-testid="date-countdown">
      {status.label}
    </span>
  )
}

/** The figures of the page as a sentence, for the book: "One reminder is on Today now. 2 more within a month." */
function glanceText({ reminding, thisMonth, overdue, needsDate }) {
  const say = (n, one, many) => (n === 1 ? one : n ? many.replace('#', n) : '')
  return [
    say(reminding, '1 is on your Today list now.', '# are on your Today list now.'),
    say(thisMonth, '1 comes within a month.', '# come within a month.'),
    say(overdue, '1 is past and still open.', '# are past and still open.'),
    say(needsDate, '1 still needs a date.', '# still need a date.'),
  ].filter(Boolean).join(' ')
}

/** `actions`: { add, edit, remove, done, undo } */
export function ImportantDatesView({ dates, now, actions, startAdding = false }) {
  const today = todayKey(now)
  const [form, setForm] = useState(startAdding ? {} : null) // null | {} (new) | { item }
  const [toDelete, setToDelete] = useState(null)
  const [showAll, setShowAll] = useState(false)
  const narrow = useNarrowScreen()
  const inBook = useJournalLook().shown
  const [kind, setKind] = useState('') // '' = all kinds (computer only)
  const [allDone, setAllDone] = useState(false)
  const kinds = [...new Set(dates.map((d) => d.category).filter(Boolean))].sort((a, b) => a.localeCompare(b))
  const kindPick = !narrow && kinds.includes(kind) ? kind : ''
  const shownDates = kindPick ? dates.filter((d) => d.category === kindPick) : dates
  const { upcoming, needsDate, done } = groupDates(shownDates)
  const next = upcoming.find((d) => lastDay(d) >= today) ?? null
  const edit = (item) => setForm({ item })
  const glance = datesGlance(shownDates, today)

  // Show the first 10 dates across the month headings, then "Show N more".
  let left = showAll || inBook ? Infinity : AGENDA_LIMIT
  const groups = agendaGroups(shownDates, today)
    .map((g) => {
      const items = g.items.slice(0, Math.max(0, left))
      left -= items.length
      return { ...g, items }
    })
    .filter((g) => g.items.length)
  const hidden = upcoming.length - groups.reduce((n, g) => n + g.items.length, 0)

  const needsCard = needsDate.length > 0 && (
    <section className="dash-card dates-card" aria-labelledby="needs-date-title" data-testid="dates-needs-date">
      <h2 className="dates-card-title tone-warning" id="needs-date-title">
        Needs a date <span className="section-count">{needsDate.length}</span>
      </h2>
      <ul className="dates-mini-list">
        {needsDate.map((item) => (
          <li key={item.id} data-testid="date-row">
            <button type="button" className="dates-mini-name" onClick={() => edit(item)}>
              {item.title}
            </button>
            <span className="dates-mini-sub">{item.category || 'No category'} · add a date</span>
          </li>
        ))}
      </ul>
    </section>
  )

  const doneCard = done.length > 0 && (
    <section className="dash-card dates-card" aria-labelledby="dates-done-title" data-testid="dates-done">
      <h2 className="dates-card-title tone-success" id="dates-done-title">
        Done <span className="section-count">{done.length}</span>
      </h2>
      <ul className="dates-mini-list">
        {done.slice(0, narrow ? 10 : allDone ? done.length : 5).map((item) => (
          <li key={item.id} data-testid="date-done-row">
            <span className="dates-mini-main">
              <button type="button" className="dates-mini-name is-done" onClick={() => edit(item)}>
                {item.title}
              </button>
              <span className="dates-mini-sub">
                {[item.doneOn ? `Done ${fmt(item.doneOn, { month: 'short', day: 'numeric' })}` : 'Done', item.category].filter(Boolean).join(' · ')}
              </span>
            </span>
            <button type="button" className="text-button bill-undo" onClick={() => actions.undo(item.id)} aria-label={`Undo done for "${item.title}"`}>
              Undo
            </button>
          </li>
        ))}
      </ul>
      {!narrow && done.length > 5 && (
        <button type="button" className="text-button dates-show-more" onClick={() => setAllDone(!allDone)}>
          {allDone ? 'Show fewer' : `Show all ${done.length}`}
        </button>
      )}
    </section>
  )
  const past = upcoming.filter((d) => lastDay(d) < today)
  const soon = upcoming.filter((d) => d.date >= today)

  return (
    <div className={`view dates-view ${narrow ? '' : 'is-wide'} ${inBook ? 'is-ink' : ''}`}>
      {narrow ? (
        <header className="view-header">
          <div>
            <p className="eyebrow">{formatLongDate(now)}</p>
            <h1>Important Dates</h1>
            <p className="subtitle" data-testid="dates-subtitle">
              {next
                ? `Next: ${next.title}, ${dateStatus(next, today).label.toLowerCase()}.`
                : dates.length
                  ? 'Nothing coming up.'
                  : 'Renewals, deadlines, birthdays and events, with a reminder before each one.'}
            </p>
          </div>
          <button type="button" className="button button-primary fab" onClick={() => setForm({})}>
            <PlusIcon size={16} /> <span className="fab-label">Add date</span>
          </button>
        </header>
      ) : (
        <header className="page-head nw-head">
          <div>
            <p className="nw-eyebrow">Planner · Important Dates</p>
            <h1 data-testid="dates-subtitle">
              {next ? `Next: ${next.title}, ${dateStatus(next, today).label.toLowerCase()}` : dates.length ? 'Nothing coming up' : 'Important dates'}
            </h1>
            <span className="nw-updated">{(inBook && glanceText(glance)) || 'Renewals, deadlines, birthdays and events, with a reminder before each one'}</span>
          </div>
          <div className="page-tools nw-head-right">
            {kinds.length > 1 && (
              <select className="planner-filter" value={kindPick} onChange={(e) => setKind(e.target.value)} aria-label="Kind of date">
                <option value="">All kinds</option>
                {kinds.map((k) => (
                  <option key={k} value={k}>
                    {k}
                  </option>
                ))}
              </select>
            )}
            <button type="button" className="button button-primary" onClick={() => setForm({})}>
              <PlusIcon size={16} /> Add date
            </button>
          </div>
        </header>
      )}

      {narrow && (
        <PhoneDates
          upcoming={upcoming}
          next={next}
          today={today}
          needsCard={needsCard}
          doneCard={doneCard}
          needsCount={needsDate.length}
          doneCount={done.length}
          onEdit={edit}
          onDone={(item) => actions.done(item.id)}
        />
      )}
      {inBook && <WrittenDates groups={groups} dates={upcoming} today={today} onEdit={edit} onDone={(item) => actions.done(item.id)} needs={needsCard} done={doneCard} />}
      {!narrow && !inBook && (
      <>
      <section className="nw-strip" aria-label="Important dates at a glance" data-testid="dates-next-card">
        <div data-testid="stat-reminding">
          <span className="nw-label">Reminding now</span>
          <b>{glance.reminding}</b>
          <small>on your Today list</small>
        </div>
        <div data-testid="stat-this-month">
          <span className="nw-label">Within a month</span>
          <b>{glance.thisMonth}</b>
          <small>{glance.thisMonth ? `first: ${shortDate(soon[0].date, today)}` : 'nothing yet'}</small>
        </div>
        <div data-testid="stat-overdue-dates">
          <span className="nw-label">Past, still open</span>
          <b className={glance.overdue ? 'bl-neg' : undefined}>{glance.overdue}</b>
          <small>{past[0]?.title ?? 'all handled'}</small>
        </div>
        <div data-testid="stat-needs-date">
          <span className="nw-label">Needs a date</span>
          <b>{glance.needsDate}</b>
          <small>{needsDate[0]?.title ?? 'none waiting'}</small>
        </div>
      </section>
      <div className="nw-grid dates-desk">
        <section className="bl-card dates-agenda" aria-labelledby="dates-coming-title" data-testid="dates-coming-up">
          <h2 className="visually-hidden" id="dates-coming-title">
            Coming up
          </h2>
          {groups.length === 0 ? (
            <p className="empty-state">No dates yet. Add a renewal, deadline, birthday or event.</p>
          ) : (
            groups.map((g) => (
              <div key={g.key} className={`dates-month ${g.key === 'past' ? 'is-past' : ''}`} data-testid="dates-month">
                <h3 className="dates-month-head">
                  {g.label} <span className="dates-month-count">{g.items.length}</span>
                </h3>
                <ul className="dates-agenda-list">
                  {g.items.map((item) => (
                    <AgendaRow key={item.id} item={item} today={today} onEdit={() => edit(item)} onDone={() => actions.done(item.id)} />
                  ))}
                </ul>
              </div>
            ))
          )}
          {(hidden > 0 || showAll) && upcoming.length > AGENDA_LIMIT && (
            <button type="button" className="text-button dates-show-more" onClick={() => setShowAll(!showAll)}>
              {showAll ? 'Show fewer' : `Show ${hidden} more`}
            </button>
          )}
        </section>
        <div className="nw-side dates-side">
          {needsCard}
          {doneCard}
          {!needsCard && !doneCard && (
            <section className="bl-card">
              <h2 className="nw-card-title">Done</h2>
              <p className="section-empty">Dates you mark done show here, with Undo.</p>
            </section>
          )}
        </div>
      </div>
      </>
      )}

      {form && (
        <DateForm
          item={form.item}
          today={today}
          onClose={() => setForm(null)}
          onSave={(fields) => {
            if (form.item) actions.edit(form.item.id, fields)
            else actions.add(fields)
            setForm(null)
          }}
          onUndo={form.item && canUndo(form.item) && !form.item.done ? () => (actions.undo(form.item.id), setForm(null)) : null}
          onDelete={() => {
            setToDelete(form.item)
            setForm(null)
          }}
        />
      )}
      {toDelete && (
        <ConfirmDialog
          title="Delete this date?"
          message={`"${toDelete.title}" will be deleted. You can get it back from Settings → Trash for 30 days.`}
          onCancel={() => setToDelete(null)}
          onConfirm={() => {
            actions.remove(toDelete.id)
            setToDelete(null)
          }}
        />
      )}
    </div>
  )
}

const AGENDA_LIMIT = 10
const PHONE_SHOWN = 4

/** Phones (Step 94, ID1): the next date with Done, rows for what needs a look, then the next few dates. */
function PhoneDates({ upcoming, next, today, needsCard, doneCard, needsCount, doneCount, onEdit, onDone }) {
  const [sheet, setSheet] = useState(null) // 'past' | 'reminding' | 'needs' | 'done'
  const [more, setMore] = useState(false)
  const past = upcoming.filter((d) => dateStatus(d, today).key === 'overdue')
  const reminding = upcoming.filter((d) => d !== next && dateStatus(d, today).key !== 'overdue' && reminderWindow(d, today).started)
  const coming = upcoming.filter((d) => d !== next && dateStatus(d, today).key !== 'overdue')
  const shown = more ? coming : coming.slice(0, PHONE_SHOWN)
  const names = (list) => list.slice(0, 3).map((d) => d.title).join(', ') + (list.length > 3 ? '…' : '')
  const row = (item) => <AgendaRow key={item.id} item={item} today={today} onEdit={() => onEdit(item)} onDone={() => onDone(item)} />
  const sheetList = sheet === 'past' ? past : sheet === 'reminding' ? reminding : null
  return (
    <>
      {next ? (
        <section className="phone-summary" data-testid="dates-phone-next" aria-label="Next date">
          <div className="phone-summary-top">
            <div>
              <span className="phone-eyebrow">Next up</span>
              <p className="phone-big phone-big-title">
                <button type="button" className="phone-big-link" onClick={() => onEdit(next)}>
                  {next.title}
                </button>
              </p>
              <p className="phone-summary-line">
                {[dateStatus(next, today).label, dateText(next, today), next.yearly && 'every year'].filter(Boolean).join(' · ')}
              </p>
            </div>
            <button type="button" className="phone-gold-pill" onClick={() => onDone(next)} aria-label={`Mark "${next.title}" done`}>
              Done
            </button>
          </div>
        </section>
      ) : (
        <p className="phone-note">{upcoming.length ? 'Nothing coming up.' : 'No dates yet. Tap ＋ to add a renewal, deadline, birthday or event.'}</p>
      )}

      {(past.length > 0 || reminding.length > 0) && (
        <Rows label="Needs a look" testId="dates-phone-rows">
          {past.length > 0 && (
            <PhoneRow title="Past, still open" sub={names(past)} num={past.length} numTone="danger" onClick={() => setSheet('past')} testId="stat-overdue-dates" />
          )}
          {reminding.length > 0 && <PhoneRow title="Reminding now" sub={names(reminding)} num={reminding.length} onClick={() => setSheet('reminding')} testId="stat-reminding" />}
        </Rows>
      )}

      {coming.length > 0 && (
        <>
          <GroupTitle>Coming up · {coming.length}</GroupTitle>
          <ul className="phone-list dates-phone-list" aria-label="Coming up" data-testid="dates-coming-up">
            {shown.map(row)}
          </ul>
        </>
      )}
      {(coming.length > PHONE_SHOWN || needsCount > 0 || doneCount > 0) && (
        <p className="phone-links">
          {coming.length > PHONE_SHOWN && (
            <button type="button" className="phone-text-link" onClick={() => setMore(!more)}>
              {more ? 'Show fewer' : `Show ${coming.length - PHONE_SHOWN} more`}
            </button>
          )}
          {needsCount > 0 && (
            <button type="button" className="phone-text-link" onClick={() => setSheet('needs')} data-testid="stat-needs-date">
              Needs a date ({needsCount})
            </button>
          )}
          {doneCount > 0 && (
            <button type="button" className="phone-text-link" onClick={() => setSheet('done')}>
              Done ({doneCount})
            </button>
          )}
        </p>
      )}

      {sheetList && (
        <Modal title={sheet === 'past' ? 'Past, still open' : 'Reminding now'} onClose={() => setSheet(null)}>
          <ul className="phone-list dates-phone-list">{sheetList.map(row)}</ul>
        </Modal>
      )}
      {sheet === 'needs' && (
        <Modal title="Needs a date" onClose={() => setSheet(null)}>
          {needsCard}
        </Modal>
      )}
      {sheet === 'done' && (
        <Modal title="Done" onClose={() => setSheet(null)}>
          {doneCard}
        </Modal>
      )}
    </>
  )
}

/** One date in the agenda: date block, title and details, reminder bar, countdown and Done. */
function AgendaRow({ item, today, onEdit, onDone }) {
  const status = dateStatus(item, today)
  const win = reminderWindow(item, today)
  const past = status.key === 'overdue'
  const block = past ? 'is-past' : win.started ? 'is-reminding' : ''
  return (
    <li className={`dates-agenda-row is-${status.key}`} data-testid="date-row">
      <span className={`dates-block ${block}`} aria-hidden="true">
        <span className="dates-block-wd">{fmt(item.date, { weekday: 'short' })}</span>
        <span className="dates-block-day">{Number(item.date.slice(8, 10))}</span>
        {item.endDate && <span className="dates-block-to">to {item.endDate.slice(0, 7) === item.date.slice(0, 7) ? Number(item.endDate.slice(8, 10)) : fromDateKey(item.endDate).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</span>}
      </span>
      <span className="dates-agenda-main">
        <span className="dates-agenda-title">
          <button type="button" className="bill-name" onClick={onEdit}>
            {item.title}
          </button>
          {item.yearly && (
            <span className="date-yearly" title="Every year">
              <RepeatIcon size={13} /> every year
            </span>
          )}
        </span>
        <span className="sub-detail">
          {[
            dateText(item, today),
            item.category,
            item.endDate && plural(daysBetween(item.date, item.endDate) + 1, 'day'),
            item.remindDays === 0 ? 'Reminds on the day' : `Reminds ${plural(item.remindDays, 'day')} before`,
          ]
            .filter(Boolean)
            .join(' · ')}
        </span>
      </span>
      <span className="dates-agenda-end">
        <Countdown item={item} today={today} />
        <button type="button" className="button button-ghost button-small" onClick={onDone} aria-label={`Mark "${item.title}" done`}>
          Done
        </button>
      </span>
    </li>
  )
}

/** Where a date's reminder stands, shown when you open the date. */
function reminderText(item, today) {
  if (dateStatus(item, today).key === 'overdue') return 'Still open — mark it done or move it.'
  const win = reminderWindow(item, today)
  const day = fmt(win.start, { weekday: 'short', month: 'short', day: 'numeric' })
  return win.started ? `On your Today list since ${day}.` : `Shows on Today from ${day}.`
}

function DateForm({ item, today, onSave, onDelete, onUndo, onClose }) {
  const editing = Boolean(item)
  const [title, setTitle] = useState(item?.title ?? '')
  const [date, setDate] = useState(item?.date ?? '')
  const [endDate, setEndDate] = useState(item?.endDate ?? '')
  const [category, setCategory] = useState(item?.category ?? '')
  const [remindDays, setRemindDays] = useState(String(item?.remindDays ?? DEFAULT_REMIND_DAYS))
  const [yearly, setYearly] = useState(item?.yearly ?? false)
  const [notes, setNotes] = useState(item?.notes ?? '')
  const [error, setError] = useState('')

  const submit = (e) => {
    e.preventDefault()
    if (!title.trim()) return setError('Please give the date a name.')
    const n = Number(remindDays)
    if (!Number.isInteger(n) || n < 0 || n > MAX_REMIND_DAYS) return setError(`Remind me must be a whole number of days from 0 to ${MAX_REMIND_DAYS}.`)
    if (endDate && !date) return setError('Add the start date too, or clear the end date.')
    if (endDate && endDate < date) return setError('The end date can’t be before the start date.')
    onSave({ title, date: date || null, endDate: endDate && endDate > date ? endDate : null, category, remindDays: n, yearly, notes })
  }

  return (
    <Modal title={editing ? 'Edit date' : 'New important date'} onClose={onClose} labelledBy="date-form-title">
      <form onSubmit={submit} className="task-form" noValidate data-testid="date-form">
        <label className="field">
          <span className="field-label">Name</span>
          <input
            type="text"
            value={title}
            onChange={(e) => {
              setTitle(e.target.value)
              setError('')
            }}
            placeholder="e.g. Car registration renewal, Mom's birthday"
            maxLength={200}
            autoFocus={wideScreen()}
          />
        </label>
        <div className="field-row">
          <label className="field">
            <span className="field-label">Date (optional)</span>
            <input
              type="date"
              value={date}
              onChange={(e) => {
                setDate(e.target.value)
                setError('')
              }}
              aria-label="Date"
            />
          </label>
          <label className="field">
            <span className="field-label">End date (optional)</span>
            <input
              type="date"
              value={endDate}
              min={date || undefined}
              onChange={(e) => {
                setEndDate(e.target.value)
                setError('')
              }}
              aria-label="End date"
            />
          </label>
        </div>
        <p className="field-hint">Add an end date for something that lasts more than a day, like a trip or a conference.</p>
        <div className="field-row">
          <label className="field">
            <span className="field-label">Category (optional)</span>
            <input type="text" list="date-categories" value={category} onChange={(e) => setCategory(e.target.value)} maxLength={60} placeholder="e.g. Renewal" />
            <datalist id="date-categories">
              {DATE_CATEGORIES.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </label>
          <label className="field">
            <span className="field-label">Remind me (days before)</span>
            <input
              type="number"
              min={0}
              max={MAX_REMIND_DAYS}
              value={remindDays}
              onChange={(e) => {
                setRemindDays(e.target.value)
                setError('')
              }}
              aria-label="Remind me (days before)"
            />
          </label>
        </div>
        {editing && item.date && !item.done && (
          <p className="field-hint" data-testid="date-reminder-text">
            {reminderText(item, today)}
          </p>
        )}
        <label className="field checkbox-field">
          <input type="checkbox" checked={yearly} onChange={(e) => setYearly(e.target.checked)} />
          <span>
            Every year
            <span className="field-hint">It moves to next year by itself once the day has passed, or as soon as you press Done.</span>
          </span>
        </label>
        {!date && <p className="field-hint">No date yet? It waits under &ldquo;Needs a date&rdquo; until you add one.</p>}
        <label className="field">
          <span className="field-label">Notes (optional)</span>
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} maxLength={2000} />
        </label>
        {editing && item.yearly && item.doneOn && !item.done && (
          <p className="field-hint">Last done {fmt(item.doneOn, { month: 'short', day: 'numeric', year: 'numeric' })}.</p>
        )}
        {error && (
          <p className="field-error" role="alert">
            {error}
          </p>
        )}
        <div className="modal-actions">
          {editing && (
            <button type="button" className="button button-danger-ghost form-delete" onClick={onDelete}>
              Delete
            </button>
          )}
          {onUndo && (
            <button type="button" className="button button-ghost" onClick={onUndo}>
              Undo last Done
            </button>
          )}
          <button type="button" className="button button-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="button button-primary">
            {editing ? 'Save' : 'Add date'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

// ---------- Import ----------

/** Shows exactly what an important dates file will do, before anything changes. */
export function DatesImportDialog({ plan, onCancel, onConfirm }) {
  const { updates, additions } = plan
  const describe = (e) => [e.date ? [e.date, e.endDate].filter(Boolean).map((k) => fmt(k, { month: 'short', day: 'numeric', year: 'numeric' })).join(' – ') : 'no date yet', e.category, e.yearly && 'every year'].filter(Boolean).join(' · ')
  return (
    <Modal title="Import important dates?" onClose={onCancel} width={560} labelledBy="dates-import-title">
      <p className="modal-message">Nothing else changes, and no dates are removed. You can edit any of these afterwards.</p>
      {updates.length > 0 && (
        <section className="import-group" data-testid="dates-import-updates">
          <h3 className="routine-group-title">
            Update {plural(updates.length, 'existing date')}
          </h3>
          <ul className="import-list">
            {updates.map(({ entry, item }) => (
              <li key={item.id}>
                <span>{item.title}</span>
                <span className="import-detail">{describe({ ...entry, date: entry.date ?? item.date })}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {additions.length > 0 && (
        <section className="import-group" data-testid="dates-import-additions">
          <h3 className="routine-group-title">
            Add {plural(additions.length, 'new date')}
          </h3>
          <ul className="import-list">
            {additions.map((e) => (
              <li key={e.title}>
                <span>{e.title}</span>
                <span className="import-detail">{describe(e)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <div className="modal-actions">
        <button type="button" className="button button-ghost" onClick={onCancel}>
          Cancel
        </button>
        <button type="button" className="button button-primary" onClick={onConfirm} disabled={updates.length + additions.length === 0}>
          Import dates
        </button>
      </div>
    </Modal>
  )
}
