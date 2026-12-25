// Putting the study plan back (Step 234). The plan itself never changes: it's the book's order, laid out from
// today. What can change it is saved beside it: assignments moved or skipped, days marked, and the study
// limits. This lists those, so any of them can be taken back. Finished work, scores, notes, vacations and
// workout days are not touched.

import { DAY_KINDS, MINUTES } from '../airforce'
import { minutesText } from '../study'
import { dayText } from './looks'
import { PLAN } from './plan'
import { setDay, unskipItem } from './schedule'

const unmove = (af, id) => {
  const { on: _on, from: _from, moves: _moves, ...rest } = af.items[id] ?? {}
  const { [id]: _was, ...others } = af.items
  return { ...af, items: Object.keys(rest).length ? { ...others, [id]: rest } : others }
}

/** What differs from the plan as it was made: [{ id, text, change: af → af }]. Days and moves in the past have no effect. */
export function planChanges(af, today) {
  const out = []
  if (Object.entries(MINUTES).some(([d, m]) => af.minutes[d] !== m))
    out.push({ id: 'minutes', text: `Your daily study limits were changed. Back to ${minutesText(MINUTES[0])} Sunday to Wednesday and ${minutesText(MINUTES[6])} Thursday to Saturday`, change: (x) => ({ ...x, minutes: { ...MINUTES } }) })
  for (const x of PLAN) {
    const r = af.items[x.id]
    if (!r || r.done) continue
    if (r.skip) out.push({ id: `skip-${x.id}`, text: `${x.title} was skipped`, change: (a) => unskipItem(a, x.id) })
    else if (r.on > today) out.push({ id: `move-${x.id}`, text: `${x.title} was moved to ${dayText(r.on, today)} or later`, change: (a) => unmove(a, x.id) })
  }
  for (const [date, d] of Object.entries(af.days).sort(([a], [b]) => (a < b ? -1 : 1))) {
    if (date < today || (!d.kind && d.minutes == null)) continue
    const what = [d.kind && DAY_KINDS.find((k) => k.id === d.kind)?.name.toLowerCase(), d.minutes != null && `up to ${minutesText(d.minutes)} of study`].filter(Boolean).join(', ')
    out.push({ id: `day-${date}`, text: `${dayText(date, today)} was marked: ${what}`, change: (a) => setDay(a, date, { kind: null, minutes: null }) })
  }
  return out
}
