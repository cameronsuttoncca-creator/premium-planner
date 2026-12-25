// Your own events on the Calendar (Step 232): the form to add or change one, your categories, and copying
// everything over from Google Calendar so it no longer has to be connected.

import { useEffect, useState } from 'react'
import { alreadyHere, choiceFor, createCategory, createEvent, endBefore, EVENT_COLOR, readGoogleCalendar, repeatChoices, repeatText, skipDay, startsBetween, updateEvent } from '../lib/calendarEvents'
import { addDays, fromDateKey, isValidDateKey } from '../lib/dates'
import { CALENDAR_SCOPE, CalendarApiOff, listCalendars, listWholeCalendar } from '../lib/googleCalendar'
import { SignInNeeded } from '../lib/googleApi'
import { wideScreen } from '../hooks/useNarrowScreen'
import { PlusIcon } from './Icons'
import { ConfirmDialog, Modal } from './Modal'

const plural = (n, word, many = `${word}s`) => `${n} ${n === 1 ? word : many}`
const shortDay = (key) => fromDateKey(key).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })
const fullDay = (key) => fromDateKey(key).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
const NEW = '+new'

/** `event` (with `start`, the day it was opened on) to change one, or `day` for a new one. */
export function EventForm({ event = null, start = null, day, calendar, actions, onClose }) {
  const [title, setTitle] = useState(event?.title ?? '')
  const [category, setCategory] = useState(event ? (event.category ?? '') : (calendar.categories[0]?.id ?? ''))
  const [newName, setNewName] = useState('')
  const [newColor, setNewColor] = useState(EVENT_COLOR)
  const [date, setDate] = useState(event?.date ?? day)
  const [endDate, setEndDate] = useState(event?.endDate ?? '')
  const [time, setTime] = useState(event?.time ?? '')
  const [endTime, setEndTime] = useState(event?.endTime ?? '')
  const [choice, setChoice] = useState(() => (event ? choiceFor(event.repeat, event.date) : 'none'))
  const [every, setEvery] = useState(String(event?.repeat?.interval ?? 1))
  const [until, setUntil] = useState(event?.until ?? '')
  const [notes, setNotes] = useState(event?.notes ?? '')
  const [error, setError] = useState('')
  const [deleting, setDeleting] = useState(false)

  const known = isValidDateKey(date) ? date : (event?.date ?? day)
  const choices = [...(choice === 'keep' ? [{ id: 'keep', label: repeatText(event.repeat, event.date), repeat: event.repeat }] : []), ...repeatChoices(known)]
  const picked = choices.find((c) => c.id === choice) ?? choices.find((c) => c.id === 'none')
  const unit = picked.repeat?.unit
  const pickDate = (value) => {
    setDate(value)
    setError('')
    // A repeat only Google could make belongs to the day it was made for; another day gets the plain one.
    if (choice === 'keep' && isValidDateKey(value)) setChoice(event.repeat.unit)
    if (choice === 'month-last') setChoice('month')
  }

  const submit = (e) => {
    e.preventDefault()
    if (!title.trim()) return setError('Please give the event a name.')
    if (!isValidDateKey(date)) return setError('Please choose a day.')
    if (endDate && endDate < date) return setError('The last day can’t be before the first.')
    if (time && endTime && endTime <= time && !(endDate > date)) return setError('The end time must be after the start time.')
    const n = Number(every)
    if (picked.repeat && (!Number.isInteger(n) || n < 1 || n > 365)) return setError('Repeat every must be a whole number from 1 to 365.')
    if (picked.repeat && until && until < date) return setError('It can’t stop repeating before its first day.')
    if (category === NEW && !newName.trim()) return setError('Please name the new category.')
    const added = category === NEW ? createCategory({ name: newName, color: newColor }) : null
    const fields = {
      title,
      category: added?.id ?? (category || null),
      date,
      endDate: endDate > date ? endDate : null,
      time: time || null,
      endTime: time ? endTime || null : null,
      repeat: picked.repeat ? { ...picked.repeat, interval: n } : null,
      until: until || null,
      notes,
    }
    actions.change((c) => ({
      ...c,
      categories: added ? [...c.categories, added] : c.categories,
      events: event ? c.events.map((x) => (x.id === event.id ? updateEvent(x, fields) : x)) : [...c.events, createEvent(fields)],
    }))
    onClose()
  }
  const changeThis = (change) => {
    actions.change((c) => ({ ...c, events: c.events.map((x) => (x.id === event.id ? change(x) : x)) }))
    onClose()
  }
  const remove = () => {
    actions.remove(event.id)
    onClose()
  }
  const first = event && startsBetween(event, event.date, addDays(event.date, 800))[0] === start

  if (deleting)
    return (
      <Modal title={`Delete “${event.title}”?`} onClose={() => setDeleting(false)} labelledBy="event-delete-title" sheet={false} width={420}>
        <div className="ce-delete" data-testid="event-delete">
          <button type="button" className="button button-ghost" onClick={() => changeThis((x) => skipDay(x, start))}>
            Only {shortDay(start)}
          </button>
          {!first && (
            <button type="button" className="button button-ghost" onClick={() => changeThis((x) => endBefore(x, start))}>
              {shortDay(start)} and every one after
            </button>
          )}
          <button type="button" className="button button-danger-ghost" onClick={remove}>
            All of them
          </button>
          <button type="button" className="button button-ghost" onClick={() => setDeleting(false)}>
            Cancel
          </button>
        </div>
      </Modal>
    )

  return (
    <Modal title={event ? 'Edit event' : 'New event'} onClose={onClose} labelledBy="event-form-title">
      <form onSubmit={submit} className="task-form" noValidate data-testid="event-form">
        <label className="field">
          <span className="field-label">Name</span>
          <input
            type="text"
            value={title}
            onChange={(e) => {
              setTitle(e.target.value)
              setError('')
            }}
            maxLength={200}
            autoFocus={wideScreen()}
          />
        </label>
        <label className="field">
          <span className="field-label">Category</span>
          <select value={category} onChange={(e) => setCategory(e.target.value)}>
            {calendar.categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
            <option value="">No category</option>
            <option value={NEW}>New category…</option>
          </select>
        </label>
        {category === NEW && (
          <div className="ce-cat-fields">
            <input type="color" value={newColor} onChange={(e) => setNewColor(e.target.value)} aria-label="Color of the new category" />
            <input
              type="text"
              value={newName}
              onChange={(e) => {
                setNewName(e.target.value)
                setError('')
              }}
              maxLength={60}
              placeholder="Name of the category"
              aria-label="Name of the new category"
            />
          </div>
        )}
        <div className="field-row">
          <label className="field">
            <span className="field-label">Day</span>
            <input type="date" value={date} onChange={(e) => pickDate(e.target.value)} />
          </label>
          <label className="field">
            <span className="field-label">Last day (optional)</span>
            <input type="date" value={endDate} min={date || undefined} onChange={(e) => setEndDate(e.target.value)} />
          </label>
        </div>
        <div className="field-row">
          <label className="field">
            <span className="field-label">Time (optional)</span>
            <input type="time" value={time} onChange={(e) => setTime(e.target.value)} />
          </label>
          {time && (
            <label className="field">
              <span className="field-label">End time (optional)</span>
              <input type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} />
            </label>
          )}
        </div>
        <label className="field">
          <span className="field-label">Repeats</span>
          <select
            value={picked.id}
            onChange={(e) => {
              setChoice(e.target.value)
              if (e.target.value !== 'keep' && choice === 'keep') setEvery('1')
            }}
          >
            {choices.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        </label>
        {unit && (
          <div className="field-row">
            <label className="field">
              <span className="field-label">Every how many {unit}s</span>
              <input type="number" min={1} max={365} value={every} onChange={(e) => setEvery(e.target.value)} />
            </label>
            <label className="field">
              <span className="field-label">Stops after (optional)</span>
              <input type="date" value={until} min={date || undefined} onChange={(e) => setUntil(e.target.value)} />
            </label>
          </div>
        )}
        <label className="field">
          <span className="field-label">Notes (optional)</span>
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} maxLength={2000} />
        </label>
        {event?.repeat && <p className="field-hint">Changes apply every time it repeats, past days too.</p>}
        {error && (
          <p className="field-error" role="alert">
            {error}
          </p>
        )}
        <div className="modal-actions">
          {event && (
            <button type="button" className="button button-danger-ghost form-delete" onClick={() => (event.repeat && start ? setDeleting(true) : remove())}>
              Delete
            </button>
          )}
          <button type="button" className="button button-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="button button-primary">
            {event ? 'Save' : 'Add event'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

/** A category's name and colour. */
function CategoryForm({ category, count, actions, onClose }) {
  const [name, setName] = useState(category.name)
  const [color, setColor] = useState(category.color)
  const [asking, setAsking] = useState(false)
  const save = (e) => {
    e.preventDefault()
    if (!name.trim()) return
    actions.change((c) => ({ ...c, categories: c.categories.map((x) => (x.id === category.id ? { ...x, name: name.trim(), color } : x)) }))
    onClose()
  }
  if (asking)
    return (
      <ConfirmDialog
        title="Delete this category?"
        message={count ? `Its ${plural(count, 'event')} will stay on your calendar without a category.` : 'It has no events.'}
        confirmLabel="Delete category"
        onConfirm={() => {
          actions.change((c) => ({ ...c, categories: c.categories.filter((x) => x.id !== category.id), events: c.events.map((x) => (x.category === category.id ? { ...x, category: null } : x)) }))
          onClose()
        }}
        onCancel={() => setAsking(false)}
      />
    )
  return (
    <Modal title="Edit category" onClose={onClose} labelledBy="event-category-title" width={420}>
      <form onSubmit={save} className="task-form" data-testid="event-category-form">
        <div className="ce-cat-fields">
          <input type="color" value={color} onChange={(e) => setColor(e.target.value)} aria-label="Color" />
          <input type="text" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} aria-label="Name" />
        </div>
        <div className="modal-actions">
          <button type="button" className="button button-danger-ghost form-delete" onClick={() => setAsking(true)}>
            Delete
          </button>
          <button type="button" className="button button-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="button button-primary">
            Save
          </button>
        </div>
      </form>
    </Modal>
  )
}

/** Your categories, each with a tick to show it, in the Calendar's panel. */
export function OwnCategories({ calendar, hidden, onToggle, onAdd, actions }) {
  const [editing, setEditing] = useState(null)
  const count = (id) => calendar.events.filter((e) => e.category === id).length
  return (
    <section className="ce-own" data-testid="event-categories">
      {calendar.categories.length > 0 && <p className="fc-fine">Tick the categories to show.</p>}
      {calendar.categories.map((c) => (
        <div key={c.id} className="ce-cat">
          <label className="fc-check" title={c.name}>
            <input type="checkbox" checked={!hidden.has(c.id)} onChange={() => onToggle(c.id)} />
            <i className="fc-dot" style={{ background: c.color }} aria-hidden="true" />
            <span className="fc-check-name">{c.name}</span>
          </label>
          <small>{count(c.id)}</small>
          <button type="button" className="text-button" onClick={() => setEditing(c)} aria-label={`Edit ${c.name}`}>
            Edit
          </button>
        </div>
      ))}
      <button type="button" className="button button-ghost button-small" onClick={onAdd}>
        <PlusIcon size={14} /> Add event
      </button>
      {editing && <CategoryForm category={editing} count={count(editing.id)} actions={actions} onClose={() => setEditing(null)} />}
    </section>
  )
}

/** Reads everything in your Google calendars, lists what still has a day to come, and copies what's ticked. */
export function CopyFromGoogle({ google, calendar, have, today, actions, onClose }) {
  const [found, setFound] = useState(null) // [{ calendar, entries }]
  const [error, setError] = useState('')
  const [off, setOff] = useState(new Set())
  const [tries, setTries] = useState(0)
  useEffect(() => {
    let stopped = false
    const read = async () => {
      const token = google.getToken(CALENDAR_SCOPE)
      if (!token) throw new SignInNeeded()
      const cals = await listCalendars(token)
      return Promise.all(cals.map(async (c) => ({ calendar: c, entries: readGoogleCalendar(await listWholeCalendar(token, c.id), c.id, today) })))
    }
    read().then(
      (list) => {
        if (stopped) return
        const groups = list.filter((g) => g.entries.length)
        setFound(groups)
        // Calendars you only follow (like holidays) start unticked.
        setOff(new Set(groups.filter((g) => !g.calendar.mine).flatMap((g) => g.entries.map((x) => x.event.id))))
      },
      (e) => {
        if (stopped) return
        setError(e instanceof SignInNeeded ? 'Your Google sign-in has run out. Close this, sign in again, then copy.' : e instanceof CalendarApiOff ? 'The Google Calendar API is switched off in your Google Cloud project.' : `Nothing was copied. ${e.message || 'Google Calendar could not be read.'}`)
      },
    )
    return () => {
      stopped = true
    }
  }, [google, today, tries])

  const copied = new Set((calendar?.events ?? []).map((e) => e.id))
  const all = (found ?? []).flatMap((g) => g.entries)
  const can = (x) => !x.broken && !copied.has(x.event.id)
  const chosen = all.filter((x) => can(x) && !off.has(x.event.id))
  const twins = new Map(all.filter(can).map((x) => [x.event.id, alreadyHere(x.event, have)]))
  const twinsOn = chosen.filter((x) => twins.get(x.event.id))
  const calendarsUsed = new Set(chosen.map((x) => x.event.category)).size
  const flip = (ids, on) =>
    setOff((was) => {
      const next = new Set(was)
      for (const id of ids) if (on) next.delete(id)
      else next.add(id)
      return next
    })

  return (
    <Modal title="Copy from Google Calendar" onClose={onClose} labelledBy="gcal-copy-title" width={620}>
      <div className="ce-copy" data-testid="gcal-copy">
        {error ? (
          <>
            <p className="field-error" role="alert">
              {error}
            </p>
            <button
              type="button"
              className="button button-ghost button-small"
              onClick={() => {
                setError('')
                setTries((n) => n + 1)
              }}
            >
              Try again
            </button>
          </>
        ) : !found ? (
          <p className="fc-fine">Reading everything in your Google calendars…</p>
        ) : !all.length ? (
          <p className="fc-fine">Your Google calendars have no events from today on.</p>
        ) : (
          <>
            <p className="fc-fine">Events that are over are left out. Copying doesn’t change anything in Google, and afterwards the planner stops reading it.</p>
            {twinsOn.length > 0 && (
              <p className="ce-twins" data-testid="gcal-copy-twins">
                {plural(twinsOn.length, 'event looks', 'events look')} like something you already have here, so {twinsOn.length === 1 ? 'it' : 'they'} would show twice.{' '}
                <button type="button" className="text-button" onClick={() => flip(twinsOn.map((x) => x.event.id), false)}>
                  Leave {twinsOn.length === 1 ? 'it' : 'them'} out
                </button>
              </p>
            )}
            {found.map((g) => {
              const ids = g.entries.filter(can).map((x) => x.event.id)
              const on = ids.filter((id) => !off.has(id)).length
              return (
                <fieldset key={g.calendar.id} className="ce-group" data-testid="gcal-copy-group">
                  <legend>
                    <label className="fc-check">
                      <input type="checkbox" checked={on > 0} disabled={!ids.length} ref={(el) => el && (el.indeterminate = on > 0 && on < ids.length)} onChange={() => flip(ids, on < ids.length)} />
                      <i className="fc-dot" style={{ background: g.calendar.color }} aria-hidden="true" />
                      <span className="fc-check-name">{g.calendar.name}</span>
                    </label>
                  </legend>
                  {g.entries.map((x) => (
                    <label key={x.event.id} className="ce-event" data-testid="gcal-copy-event">
                      <input type="checkbox" checked={can(x) && !off.has(x.event.id)} disabled={!can(x)} onChange={(e) => flip([x.event.id], e.target.checked)} />
                      <span>
                        <b>{x.event.title}</b>
                        <small>
                          {x.broken
                            ? 'Can’t be copied: it repeats in a way the planner can’t follow. Add it by hand.'
                            : [x.event.repeat ? repeatText(x.event.repeat, x.event.date) : null, `next ${fullDay(x.next)}`, x.changes.length ? `${plural(x.changes.length, 'changed day')}` : null].filter(Boolean).join(' · ')}
                        </small>
                        {copied.has(x.event.id) ? <small className="ce-have">Already copied</small> : twins.get(x.event.id) && <small className="ce-have">Also in {twins.get(x.event.id)}</small>}
                      </span>
                    </label>
                  ))}
                </fieldset>
              )
            })}
          </>
        )}
        <div className="modal-actions">
          <button type="button" className="button button-ghost" onClick={onClose}>
            Cancel
          </button>
          {all.length > 0 && !error && (
            <button
              type="button"
              className="button button-primary"
              disabled={!chosen.length}
              onClick={() => {
                actions.copy(found.map((g) => g.calendar), chosen)
                actions.say(`${plural(chosen.length, 'event')} copied. The planner no longer reads Google Calendar.`)
                onClose()
              }}
            >
              Copy {plural(chosen.length, 'event')} in {plural(calendarsUsed, 'category', 'categories')}
            </button>
          )}
        </div>
      </div>
    </Modal>
  )
}
