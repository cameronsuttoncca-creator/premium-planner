// The events both sides of the Calendar show (Step 233): your own and Google's, less the categories you've
// unticked, with the panel's button and the event form. One place, so the Calendar and the Finance calendar can't disagree.

import { useState } from 'react'
import { copiedAlready, emptyCalendar, eventItems } from '../lib/calendarEvents'
import { eventsByDay } from '../lib/googleCalendar'
import { googleItems } from '../lib/planExtras'
import { NO_GOOGLE, useGoogleCalendar } from '../hooks/useGoogleCalendar'
import { useHiddenCalendars } from '../hooks/useHiddenCalendars'
import { EventForm } from './CalendarEvents'
import { GoogleCalendars } from './GoogleCalendars'

/**
 * `month` is the one on the screen, `also` other months whose events are wanted too, `addDay` the day a new
 * event starts on. Returns { on(day) → items, open(item), addOn(day), any, button, form }.
 */
export function useCalendarEvents({ google, calendar, actions, have, today, month, also, from, to, addDay, startAdding = false }) {
  const cal = useGoogleCalendar(calendar?.googleOff ? NO_GOOGLE : google, month, also)
  const [hidden, toggle] = useHiddenCalendars()
  const [form, setForm] = useState(startAdding ? { day: today } : null) // null | { day } (new) | { event, start }
  const isCopied = copiedAlready(calendar)
  const theirs = googleItems(eventsByDay(cal.events.filter((e) => !hidden.has(e.calendarId) && !isCopied(e.id)), from, to), cal.calendars ?? [])
  const own = eventItems(calendar, from, to, hidden)
  const addOn = (day) => setForm({ day })
  return {
    on: (key) => [...(own[key] ?? []), ...(theirs[key] ?? [])],
    open: (item) => {
      const event = calendar?.events.find((e) => e.id === item.own)
      if (event) setForm({ event, start: item.start })
    },
    addOn,
    any: Boolean(cal.calendars || calendar?.events.length),
    button: <GoogleCalendars cal={cal} hidden={hidden} onToggle={toggle} google={google} calendar={calendar} actions={actions} have={have} today={today} onAdd={() => addOn(addDay)} />,
    form: form && <EventForm key={form.event?.id ?? 'new'} {...form} calendar={calendar ?? emptyCalendar()} actions={actions} onClose={() => setForm(null)} />,
  }
}
