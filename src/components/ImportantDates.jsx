// The Important Dates page (Step 41): renewals, deadlines, birthdays and events, each with a
// countdown and "remind me X days before". Also the strip on Today and the import preview.

import { useState } from 'react'
import { daysBetween, formatLongDate, fromDateKey, todayKey } from '../lib/dates'
import {
  DATE_CATEGORIES,
  DEFAULT_REMIND_DAYS,
  MAX_REMIND_DAYS,
  canUndo,
  dateStatus,
  groupDates,
  lastDay,
  reminderWindow,
} from '../lib/importantDates'
import { useNarrowScreen, wideScreen } from '../hooks/useNarrowScreen'
import { ChevronIcon, CloseIcon, PlusIcon, RepeatIcon } from './Icons'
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

/** `actions`: { add, edit, remove, done, undo } */
export function ImportantDatesView({ dates, now, actions, startAdding = false }) {
  const today = todayKey(now)
  const [form, setForm] = useState(startAdding ? {} : null) // null | {} (new) | { item }
  const [toDelete, setToDelete] = useState(null)
  const [showAll, setShowAll] = useState(false)
  const narrow = useNarrowScreen()
  const [kind, setKind] = useState('') // '' = all kinds (computer only)
  const [allDone, setAllDone] = useState(false)
  const [doneOpen, setDoneOpen] = useState(false)
  const kinds = [...new Set(dates.map((d) => d.category).filter(Boolean))].sort((a, b) => a.localeCompare(b))
  const kindPick = !narrow && kinds.includes(kind) ? kind : ''
  const shownDates = kindPick ? dates.filter((d) => d.category === kindPick) : dates
  const { upcoming, needsDate, done } = groupDates(shownDates)
  const next = upcoming.find((d) => lastDay(d) >= today) ?? null
  const edit = (item) => setForm({ item })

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

  const formNode = form && (
    <DateForm
      key={form.item?.id ?? 'new'}
      item={form.item}
      today={today}
      panel={!narrow}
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
  )

  // The computer's countdown list: what has passed and is still open, what is reminding now, then the rest.
  const shownItems = showAll ? upcoming : upcoming.slice(0, AGENDA_LIMIT)
  const deskHidden = upcoming.length - shownItems.length
  const isReminding = (d) => lastDay(d) >= today && reminderWindow(d, today).started
  const deskGroups = [
    { key: 'past', label: 'Past, still open', testId: 'stat-overdue-dates', all: past },
    { key: 'reminding', label: 'Reminding you now', testId: 'stat-reminding', all: upcoming.filter(isReminding) },
    { key: 'coming', label: 'Coming up', testId: 'stat-coming', all: upcoming.filter((d) => lastDay(d) >= today && !isReminding(d)) },
  ]
    .map((g) => ({ ...g, count: g.all.length, items: g.all.filter((d) => shownItems.includes(d)) }))
    .filter((g) => g.items.length)
  const then = next ? upcoming.find((d) => d !== next && lastDay(d) >= today) : null

  return (
    <div className={`view dates-view ${narrow ? '' : 'is-wide pa-page pa-narrow pa-dates'} ${!narrow && form ? 'has-panel' : ''}`}>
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
        <header className="pa-head">
          <div className="pa-head-text">
            <p className="pa-crumb">Plan</p>
            <h1 data-testid="dates-subtitle">
              {next ? `Next: ${next.title}, ${dateStatus(next, today).label.toLowerCase()}` : dates.length ? 'Nothing coming up' : 'Important dates'}
            </h1>
            <p className="pa-sentence">
              {next
                ? [longDate(next.date, today), then && `then ${then.title} ${dateStatus(then, today).label.toLowerCase()}`].filter(Boolean).join(' · ')
                : 'Renewals, deadlines, birthdays and events, with a reminder before each one'}
            </p>
          </div>
          <div className="pa-tools">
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
      {!narrow && (
        <div className={`pa-dates-body ${form ? 'has-panel' : ''}`}>
          <div className="pa-dates-main">
            {kinds.length > 1 && (
              <div className="pa-kinds" role="group" aria-label="Kind of date">
                <button type="button" className="pa-pill" aria-pressed={kindPick === ''} onClick={() => setKind('')}>
                  All
                </button>
                {kinds.map((k) => (
                  <button key={k} type="button" className="pa-pill" aria-pressed={kindPick === k} onClick={() => setKind(k)}>
                    {k}
                  </button>
                ))}
              </div>
            )}
            <section className="pa-card pa-flush pa-countdown" aria-labelledby="dates-coming-title" data-testid="dates-coming-up">
              <h2 className="visually-hidden" id="dates-coming-title">
                Coming up
              </h2>
              {deskGroups.length === 0 && <p className="pa-empty">{upcoming.length ? 'Nothing else is coming up.' : 'No dates yet. Add a renewal, deadline, birthday or event.'}</p>}
              {deskGroups.map((g) => (
                <div key={g.key} className={`pa-dates-group is-${g.key}`} data-testid="dates-group" data-group={g.key}>
                  <h3 className="pa-band" data-testid={g.testId}>
                    {g.label} <b className="section-count">{g.count}</b>
                  </h3>
                  <ul className="pa-date-rows">
                    {g.items.map((item) => (
                      <CountRow key={item.id} item={item} today={today} onEdit={() => edit(item)} onDone={() => actions.done(item.id)} />
                    ))}
                  </ul>
                </div>
              ))}
              {(deskHidden > 0 || (showAll && upcoming.length > AGENDA_LIMIT) || needsDate.length > 0) && (
                <div className="pa-dates-foot">
                  {(deskHidden > 0 || showAll) && upcoming.length > AGENDA_LIMIT && (
                    <button type="button" className="pa-link dates-show-more" onClick={() => setShowAll(!showAll)}>
                      {showAll ? 'Show fewer' : `Show ${deskHidden} more`}
                    </button>
                  )}
                  {needsDate.length > 0 && (
                    <section className="pa-needs" aria-labelledby="needs-date-title" data-testid="dates-needs-date">
                      <h3 id="needs-date-title" data-testid="stat-needs-date">
                        Needs a date <b className="section-count">{needsDate.length}</b>
                      </h3>
                      <ul>
                        {needsDate.map((item) => (
                          <li key={item.id} data-testid="date-row">
                            <button type="button" className="pa-needs-name" onClick={() => edit(item)}>
                              {item.title}
                            </button>
                            <span className="pa-needs-sub">{item.category || 'No category'}</span>
                            <button type="button" className="button button-small" onClick={() => edit(item)} aria-label={`Set a date for "${item.title}"`}>
                              Set date
                            </button>
                          </li>
                        ))}
                      </ul>
                    </section>
                  )}
                </div>
              )}
            </section>

            {done.length > 0 && (
              <section className="pa-dates-done" aria-labelledby="dates-done-title" data-testid="dates-done">
                <button type="button" className="pa-fold" aria-expanded={doneOpen} onClick={() => setDoneOpen(!doneOpen)} id="dates-done-title">
                  <ChevronIcon size={14} />
                  <b>Done</b> <span className="section-count">{done.length}</span>
                  {!doneOpen && <span className="pa-fold-names">Dates you marked done, with Undo</span>}
                </button>
                {doneOpen && (
                  <div className="pa-card pa-flush">
                    <ul className="pa-done-rows">
                      {done.slice(0, allDone ? done.length : 5).map((item) => (
                        <li key={item.id} data-testid="date-done-row">
                          <span className="pa-done-main">
                            <button type="button" className="pa-done-name" onClick={() => edit(item)}>
                              {item.title}
                            </button>
                            <span className="pa-needs-sub">
                              {[item.doneOn ? `Done ${fmt(item.doneOn, { month: 'short', day: 'numeric' })}` : 'Done', item.category].filter(Boolean).join(' · ')}
                            </span>
                          </span>
                          <button type="button" className="button button-small" onClick={() => actions.undo(item.id)} aria-label={`Undo done for "${item.title}"`}>
                            Undo
                          </button>
                        </li>
                      ))}
                    </ul>
                    {done.length > 5 && (
                      <button type="button" className="pa-link dates-show-more" onClick={() => setAllDone(!allDone)}>
                        {allDone ? 'Show fewer' : `Show all ${done.length}`}
                      </button>
                    )}
                  </div>
                )}
              </section>
            )}
          </div>
          {form && <aside className="pa-panel-slot" aria-label={form.item ? 'Edit date' : 'New date'}>{formNode}</aside>}
        </div>
      )}

      {narrow && formNode}
      {toDelete && (
        <ConfirmDialog
          title="Delete this date?"
          message={`"${toDelete.title}" will be deleted. This can't be undone.`}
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
        {item.endDate && <span className="dates-block-to">to {item.endDate.slice(0, 7) === item.date.slice(0, 7) ? Number(item.endDate.slice(8, 10)) : shortDate(item.endDate, today)}</span>}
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

/** The countdown as a large figure: "5 days", "2 days ago", or a word (Today, Tomorrow, On now…). Its text is the status label. */
function BigCount({ item, today }) {
  const status = dateStatus(item, today)
  const ahead = status.label.match(/^In (\d+) days$/)
  const ago = status.label.match(/^(\d+) (days?) ago$/)
  return (
    <span className={`pa-count is-${status.key}`} data-testid="date-countdown">
      {ahead ? (
        <>
          <span className="visually-hidden">In </span>
          <b>{ahead[1]}</b>
          <small> days</small>
        </>
      ) : ago ? (
        <>
          <b>{ago[1]}</b>
          <small> {ago[2]} ago</small>
        </>
      ) : (
        <b className="is-word">{status.label}</b>
      )}
    </span>
  )
}

/** One date on the computer's countdown list: the day count, the name and its details, its kind, and Done. */
function CountRow({ item, today, onEdit, onDone }) {
  const status = dateStatus(item, today)
  return (
    <li className={`pa-date-row is-${status.key}`} data-testid="date-row">
      <span className="pa-date-main">
        <span className="pa-date-title">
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
            status.key === 'overdue' ? `Was ${dateText(item, today)}` : dateText(item, today),
            item.endDate && plural(daysBetween(item.date, item.endDate) + 1, 'day'),
            status.key === 'overdue' ? 'still open' : item.remindDays === 0 ? 'Reminds on the day' : `Reminds ${plural(item.remindDays, 'day')} before`,
          ]
            .filter(Boolean)
            .join(' · ')}
        </span>
      </span>
      {item.category && <span className="pa-chip">{item.category}</span>}
      <BigCount item={item} today={today} />
      <button type="button" className="button button-small pa-date-done" onClick={onDone} aria-label={`Mark "${item.title}" done`}>
        {status.key === 'overdue' ? 'Mark done' : 'Done'}
      </button>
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

function DateForm({ item, today, onSave, onDelete, onUndo, onClose, panel = false }) {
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

  const fields = (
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
  )

  // On a computer the form is a panel beside the list (P-Dates-C); on a phone it is a sheet.
  if (panel)
    return (
      <section className="pa-card pa-panel" aria-labelledby="date-form-title" onKeyDown={(e) => e.key === 'Escape' && onClose()}>
        <header className="pa-panel-head">
          <h2 id="date-form-title">{editing ? 'Edit date' : 'New date'}</h2>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close">
            <CloseIcon size={16} />
          </button>
        </header>
        {fields}
      </section>
    )

  return (
    <Modal title={editing ? 'Edit date' : 'New important date'} onClose={onClose} labelledBy="date-form-title">
      {fields}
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
