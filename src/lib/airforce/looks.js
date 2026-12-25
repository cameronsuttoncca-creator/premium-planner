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
  exam: { name: 'Practice exams', color: '#14306b' },
  other: { name: 'Strategy and mixed review', color: '#7a5546' },
}
export const WORKOUT_LOOKS = {
  main: { name: 'Run and strength', color: '#c62f3b' },
  light: { name: 'Lighter day', color: '#d9708a' },
  speed: { name: 'Faster intervals', color: '#a81d74' },
  check: { name: 'Fitness check', color: '#b8860b' },
}
export const lookOf = (e) =>
  e.type === 'workout' ? WORKOUT_LOOKS[e.session.kind] : e.item.kind === 'exam' || e.item.kind === 'check' ? STUDY_LOOKS.exam : (STUDY_LOOKS[e.item.subject] ?? STUDY_LOOKS.other)

const KIND_NAMES = { lesson: 'Lesson', questions: 'Questions', review: 'Review', exam: 'Practice exam', check: 'Exam review', weak: 'Weak areas', cat: 'Computer-style practice', prep: 'Final preparation' }
export const kindName = (e) => (e.type === 'workout' ? e.session.category : KIND_NAMES[e.item.kind])
export const titleOf = (e) => (e.type === 'workout' ? e.session.title : `${partWord(e)}${e.item.title}`)
/** An assignment too long for its day is started there and finished later. */
const partWord = (e) => (!e.part ? '' : e.done ? 'Started: ' : 'Start: ')
/** A few words for a calendar square. */
export const shortOf = (e) => (e.type === 'workout' ? (e.session.kind === 'check' ? 'Fitness check' : `Wk ${e.session.week}: ${e.session.short.toLowerCase()}`) : `${partWord(e)}${e.item.short}`)
export const minutesOf = (e) => (e.type === 'workout' ? (e.log?.minutes ?? e.session.minutes) : (e.minutes ?? e.item.minutes))

export const pagesText = (p) => (!p ? '' : Array.isArray(p[0]) ? `pp. ${p.map((r) => (r[0] === r[1] ? r[0] : r.join('–'))).join(', ')}` : p[0] === p[1] ? `p. ${p[0]}` : `pp. ${p[0]}–${p[1]}`)
export const LEVEL_NAMES = { 1: 'Easy', 2: 'Medium', 3: 'Hard' }

const say = (date, options) => fromDateKey(date).toLocaleDateString('en-US', options)
/** "Thu, Feb 4", with the year when it isn't this one. */
export const dayText = (date, today) => say(date, { weekday: 'short', month: 'short', day: 'numeric', ...(today && date.slice(0, 4) !== today.slice(0, 4) ? { year: 'numeric' } : {}) })
export const longDayText = (date) => say(date, { weekday: 'long', month: 'long', day: 'numeric' })
export const monthText = (date) => say(date, { month: 'long', year: 'numeric' })

/** What counts as finishing an assignment. */
export function doneWhen(x) {
  if (x.kind === 'exam') return 'You took every part with the timer and entered your scores.'
  if (x.questions) return `You answered all ${x.questions}, marked them, and entered your score. 80% or more means you’re ready to move on; less brings the topic back in two days.`
  if (x.kind === 'lesson') return x.fix ? 'You can redo every missed question correctly from a blank page.' : 'You did the reading and the exercises, and can explain each key point with the book closed.'
  if (x.kind === 'check') return 'Every miss has a reason next to it and has been redone correctly.'
  return 'You did every part of the task.'
}
/** What an assignment is for. */
export function goalOf(x) {
  if (x.kind === 'exam') return `${x.what}. Find out where you stand under test conditions.`
  if (x.kind === 'check' || x.fix) return 'Turn every miss into something you know.'
  if (x.kind === 'weak') return 'Lift your lowest scores first.'
  if (x.kind === 'review') return 'Bring it back before you forget it.'
  if (x.questions) return 'Check that you can use what you learned.'
  return x.know?.length ? `Understand and use: ${x.know.slice(0, 3).join(', ')}.` : 'Learn it well enough to use without the book.'
}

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
