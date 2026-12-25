// Today's part of the Air Force plan, for Home (Step 230): what's left to do, or one line saying why
// there's nothing and what comes next.

import { addDays } from '../dates'
import { dayText, shortOf } from './looks'
import { dayInfo } from './schedule'

/** "Ch 5: problems, videos", or "Workout: run + strength". */
export const homeName = (e) => (e.type === 'workout' && e.session.kind !== 'check' ? `Workout: ${e.session.short.toLowerCase()}` : shortOf(e))

export function homeToday(af, plan, today) {
  const todays = plan.days.get(today) ?? []
  const left = todays.filter((e) => !e.done)
  if (left.length) return { left, line: null }
  const when = (date) => (date === addDays(today, 1) ? 'tomorrow' : dayText(date, today))
  const open = plan.entries.filter((e) => !e.done && e.date > today).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
  const { away } = dayInfo(af, today)
  if (af.start > today) return { left, line: `Your plan starts ${when(af.start)}` }
  if (away) {
    const study = open.find((e) => e.type === 'study')
    return { left, line: `${away.name}: enjoy the break${study ? `. Study starts again ${when(study.date)}` : ''}` }
  }
  const next = open[0] ? `Next: ${homeName(open[0])}, ${when(open[0].date)}` : null
  if (todays.length) return { left, line: `Done for today${next ? `. ${next}` : ''}` }
  return { left, line: next ? `Rest day. ${next}` : 'Everything in the plan is done' }
}
