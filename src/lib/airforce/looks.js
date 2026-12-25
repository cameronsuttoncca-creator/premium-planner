// Names and colours for what's on the Air Force calendar (Step 225). Study subjects are cool or earthy
// colours, workouts are reds, pinks and gold, and no colour is used by both. The page, the legend and the
// Google Sheet all read them from here.

import { fromDateKey } from '../dates'

export const STUDY_LOOKS = {
  ar: { name: 'Arithmetic Reasoning', color: '#2f6fd0' },
  mk: { name: 'Mathematics Knowledge', color: '#4b45b8' },
  wk: { name: 'Word Knowledge', color: '#8a4fc4' },
  pc: { name: 'Paragraph Comprehension', color: '#12807a' },
  gs: { name: 'General Science', color: '#3b8a3f' },
  mc: { name: 'Mechanical Comprehension', color: '#c96a12' },
  ei: { name: 'Electronics Information', color: '#0e8fb5' },
  as: { name: 'Auto and Shop', color: '#6b7280' },
  ao: { name: 'Assembling Objects', color: '#7c7a1c' },
  exam: { name: 'Practice tests', color: '#14306b' },
  other: { name: 'Test strategy and tips', color: '#7a5546' },
}
export const WORKOUT_LOOKS = {
  main: { name: 'Run and strength', color: '#c62f3b' },
  light: { name: 'Lighter day', color: '#d9708a' },
  speed: { name: 'Faster intervals', color: '#a81d74' },
  check: { name: 'Fitness check', color: '#b8860b' },
}
export const lookOf = (e) =>
  e.type === 'workout' ? WORKOUT_LOOKS[e.session.kind] : e.item.kind === 'exam' ? STUDY_LOOKS.exam : (STUDY_LOOKS[e.item.subject] ?? STUDY_LOOKS.other)

const KIND_NAMES = { chapter: 'Chapter', exam: 'Practice test' }
export const kindName = (e) => (e.type === 'workout' ? e.session.category : KIND_NAMES[e.item.kind])
/** The steps a day has for an assignment, in a word each: "read, notes", or "start reading" when a step carries on. */
export function stepWords(e) {
  const of = (key) => e.item.steps.find((s) => s.key === key).word
  const carriesOn = e.more ? e.keys.at(-1) : null
  return [...new Set(e.keys.map((k) => (k === carriesOn ? `start ${of(k).replace('read', 'reading')}` : of(k))))].join(', ')
}
const allOf = (e) => !e.more && e.keys.length === e.item.steps.length
export const titleOf = (e) => (e.type === 'workout' ? e.session.title : allOf(e) ? e.item.title : `${e.item.title} (${stepWords(e)})`)
/** A few words for a calendar square. */
export const shortOf = (e) => (e.type === 'workout' ? (e.session.kind === 'check' ? 'Fitness check' : `Wk ${e.session.week}: ${e.session.short.toLowerCase()}`) : e.item.kind === 'exam' ? e.item.short : `${e.item.short}: ${stepWords(e)}`)
export const minutesOf = (e) => (e.type === 'workout' ? (e.log?.minutes ?? e.session.minutes) : (e.minutes ?? e.item.minutes))

export const pagesText = (p) => (!p ? '' : p[0] === p[1] ? `p. ${p[0]}` : `pp. ${p[0]}–${p[1]}`)

const say = (date, options) => fromDateKey(date).toLocaleDateString('en-US', options)
/** "Thu, Feb 4", with the year when it isn't this one. */
export const dayText = (date, today) => say(date, { weekday: 'short', month: 'short', day: 'numeric', ...(today && date.slice(0, 4) !== today.slice(0, 4) ? { year: 'numeric' } : {}) })
export const longDayText = (date) => say(date, { weekday: 'long', month: 'long', day: 'numeric' })
export const monthText = (date) => say(date, { month: 'long', year: 'numeric' })

export const statusOf = (e) => (e.done ? 'Done' : e.late ? 'Carried over' : e.moved ? 'Moved' : null)

/** What the calendar can show. */
export const SHOWS = [
  { id: 'all', name: 'Combined', title: 'Study and workouts' },
  { id: 'study', name: 'Study', title: 'ASVAB study' },
  { id: 'workout', name: 'Workouts', title: 'Basic Training workouts' },
]

/** A whole number typed into a box: null when empty, NaN when it's no good. */
export const typed = (text, min = 0, max = 9999) => {
  if (String(text).trim() === '') return null
  const n = Number(text)
  return Number.isInteger(n) && n >= min && n <= max ? n : NaN
}
