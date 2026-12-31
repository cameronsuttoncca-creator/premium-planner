// Reminders while the app is closed (Step 208).
//
// The app works out what to say for the next three weeks, locks the wording, and hands the list to the
// planner's own service (/service), which sends each one to your phone when it's due. The service sees
// the times but can't read the words: the key is in your planner's data, which only your devices have.
// This file works out the list; useReminders.js sends it.

import { ownPaceIds } from './ownPace'
import { addDays, daysBetween, fromDateKey, todayKey } from './dates'
import { CHECK_IN_DAYS, balancesAge, needsCheckIn } from './accountsApp'
import { billsBetween } from './bills'
import { datesNow } from './importantDates'
import { linesFor } from './jarvis/nudges'
import { getPlannerDays } from './planner'
import { isOpen } from './tasks'
import { formatDuration, formatTime, isValidTime } from './time'

export const DAYS_AHEAD = 21
export const MINUTES_BEFORE = 10
export const EVENING_AT = '19:00'
const MOST = 250
export const JUST_NOW_MS = 5 * 60_000 // due moments ago: still in the list, so replacing it can't lose one
const DATE_DAYS = [7, 3, 1, 0] // a date is mentioned when its reminder starts, then on these days before it

// ---------- The choices (data.settings.reminders) ----------

const toText = (bytes) => btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')
const toBytes = (s) => Uint8Array.from(atob(s.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0))
const newKey = () => toText(crypto.getRandomValues(new Uint8Array(32)))

/** What reminders start out as when they're first turned on. */
export const newReminders = (hide = false) => ({ key: newKey(), morning: true, morningAt: '07:30', tasks: true, balances: true, evening: true, hide })

/** Saved choices, cleaned; null when reminders were never turned on. */
export function normalizeReminders(raw) {
  if (!raw || typeof raw !== 'object' || typeof raw.key !== 'string' || !/^[\w-]{43}$/.test(raw.key)) return null
  return { key: raw.key, morning: raw.morning !== false, morningAt: isValidTime(raw.morningAt) ? raw.morningAt : '07:30', tasks: raw.tasks !== false, balances: raw.balances !== false, evening: raw.evening !== false, hide: raw.hide === true }
}

// ---------- What to say, and when ----------

/** That time on that day, on this device's clock. */
function moment(dayKey, time) {
  const d = fromDateKey(dayKey)
  const [h, m] = time.split(':').map(Number)
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, m).getTime()
}
const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
const names = (list, most) => (list.length > most ? `${list.slice(0, most).join(', ')} and ${list.length - most} more` : list.join(', '))

/** One morning's parts, most useful first: tasks, bills, dates. Empty when there's nothing to say. */
export function morningParts({ tasks = [], bills = [], dates = [], projects = [] }, day, days, today) {
  const mine = days[day]
  const act = (t) => isOpen(t) && t.status !== 'waiting'
  const due = mine.tasks.filter(act).length + mine.previews.filter((p) => act(p.task)).length
  // Step 290: these are worked out days ahead, and a session of an own-pace project is never late.
  const easy = ownPaceIds(projects)
  const late = tasks.filter((t) => act(t) && t.dueDate && t.dueDate < day && !easy.has(t.projectId)).length
  const parts = []
  if (due) parts.push(`${count(due, 'task')} today${late ? `, ${late} late` : ''}`)
  else if (late) parts.push(count(late, 'late task'))
  const owed = billsBetween(bills, today, day, today).filter((b) => b.date === day || (b.date < day && !b.bill.autopay))
  const dueBills = owed.filter((b) => b.date === day).map((b) => b.bill.name)
  const lateBills = [...new Set(owed.filter((b) => b.date < day).map((b) => b.bill.name))]
  if (dueBills.length) parts.push(`${names(dueBills, 2)} due`)
  if (lateBills.length) parts.push(lateBills.length === 1 ? `${lateBills[0]} is late` : `${lateBills.length} bills late`)
  const soon = datesNow(dates, day)
    .filter((d) => !d.done && d.date && d.date >= day)
    .map((d) => ({ title: d.title, away: daysBetween(day, d.date), starts: d.remindDays }))
    .filter((d) => d.away <= d.starts && (d.away === d.starts || DATE_DAYS.includes(d.away)))
    .sort((a, b) => a.away - b.away)
  for (const d of soon.slice(0, 2)) parts.push(`${d.title} ${d.away === 0 ? 'is today' : d.away === 1 ? 'is tomorrow' : `in ${d.away} days`}`)
  return parts
}

/**
 * Balances that need updating (Step 222): the first morning they're over 30 days old, then weekly until
 * they're updated. { age } on those mornings, else null. Only when accounts are kept in the app.
 */
export function balancesOn(data, day) {
  if (data.settings?.moneySource !== 'app' || !needsCheckIn(data.budget, day)) return null
  // No date to count from (never updated, or only the spreadsheet's own count of days): Mondays.
  if (!data.budget.accounts.list.some((a) => !a.closed && a.updatedOn)) return fromDateKey(day).getDay() === 1 ? { age: null } : null
  const age = balancesAge(data.budget, day)
  return (age - CHECK_IN_DAYS - 1) % 7 === 0 ? { age } : null
}

/**
 * Everything to send from now on, soonest first: [{ at, keep, note: { title, body, tag } }].
 * `keep` is how many seconds it's still worth delivering (a phone that was off gets it later).
 */
export function planReminders(data, prefs, now = new Date()) {
  const today = todayKey(now)
  const last = addDays(today, DAYS_AHEAD - 1)
  const from = now.getTime() - JUST_NOW_MS
  const days = getPlannerDays(data.tasks ?? [], today, last, today)
  const list = []
  for (let day = today; day <= last; day = addDays(day, 1)) {
    if (prefs.morning) {
      const parts = morningParts(data, day, days, today)
      const old = prefs.balances ? balancesOn(data, day) : null
      const alone = old && !parts.length // nothing else to say: tapping it opens your balances
      if (old) parts.push('Balances need updating')
      if (alone && old.age != null) parts.push(`Last done ${old.age} days ago`)
      const [first, ...rest] = parts
      if (first) {
        const note = prefs.hide ? { title: 'Good morning', body: 'Your day is ready to look at.' } : { title: first, body: rest.join(' · ') }
        list.push({ at: moment(day, prefs.morningAt), keep: 6 * 3600, note: { ...note, tag: `day-${day}`, ...(alone ? { open: 'balances' } : {}) } })
      }
    }
    // Step 283: the evening before, only when tomorrow has something to know about.
    const ahead = prefs.evening ? linesFor(data, addDays(day, 1), today) : []
    if (ahead.length) {
      const note = prefs.hide ? { title: 'JARVIS', body: 'A word about tomorrow, when you have a moment.' } : { title: `JARVIS: ${ahead[0]}`, body: ahead.slice(1).join(' · ') }
      list.push({ at: moment(day, EVENING_AT), keep: 4 * 3600, note: { ...note, tag: `ahead-${day}`, open: 'jarvis' } })
    }
    if (!prefs.tasks) continue
    for (const t of [...days[day].tasks, ...days[day].previews.map((p) => p.task)]) {
      if (!isOpen(t) || !t.time) continue
      const at = moment(day, t.time) - MINUTES_BEFORE * 60_000
      // Added or changed with less than 10 minutes to go: you know about it already.
      if (at <= now.getTime() && Date.parse(t.updatedAt ?? t.createdAt) > at) continue
      const note = prefs.hide ? { title: 'Premium Planner', body: 'You have a reminder.' } : { title: t.title, body: `At ${formatTime(t.time)}${t.duration ? ` · ${formatDuration(t.duration)}` : ''}` }
      list.push({ at, keep: 30 * 60, note: { ...note, tag: `task-${t.id}-${day}` } })
    }
  }
  return list
    .filter((i) => i.at > from)
    .sort((a, b) => a.at - b.at)
    .slice(0, MOST)
}

// ---------- Locking the words ----------

/** Locks one notification with the planner's key. The phone's helper (service-worker.js) unlocks it. */
export async function lockNote({ title, body, tag, open }, key) {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const k = await crypto.subtle.importKey('raw', toBytes(key), 'AES-GCM', false, ['encrypt'])
  const said = new TextEncoder().encode(JSON.stringify({ title: title.slice(0, 200), body: body.slice(0, 500), tag, open }))
  const locked = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, said))
  return toText(new Uint8Array([...iv, ...locked]))
}

export const lockAll = (list, key) => Promise.all(list.map(async ({ at, keep, note }) => ({ at, keep, text: await lockNote(note, key) })))
