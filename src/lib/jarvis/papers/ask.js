// Asking about your papers (Step 291). The rules here only work out what you're asking; looking takes a moment, so
// an answer has `papers: { about, only }`, and answer.js does the rest.

import { matching } from '../words'

const PAPERS = '(?:papers|documents|paperwork)'
const ALL = new RegExp(`^${PAPERS}$`)
const LOOK = [
  new RegExp(`^(?:look|check|search|see)(?: up)?(?: in| through)? my ${PAPERS} (?:for |about |to see |and (?:tell me|find|see) )?(.+)$`),
  new RegExp(`^(?:find|look up|look for|search for) (.+) in my ${PAPERS}$`),
  new RegExp(`^(?:according to|in) my ${PAPERS} (.+)$`),
  new RegExp(`^(.+) according to my ${PAPERS}$`),
]
const SAYS = /^what (?:do|does|did) (?:my|the|our) (.+?) say(?: (?:about|on|regarding) (.+))?$/
const WHICH = new RegExp(`^(?:what|which) ${PAPERS} (?:do you have|do you know|can you read|have you (?:read|got)|are there)$`)

/** What's asked, and in which paper: { about, only }, or { list: true }, or null. list: [{ id, name }]. */
export function askedOf(t, list) {
  if (WHICH.test(t)) return { list: true }
  for (const p of LOOK) {
    const about = t.match(p)?.[1]
    if (about) return { about, only: null }
  }
  const says = t.match(SAYS)
  if (!says) return null
  const [, which, about = ''] = says
  if (ALL.test(which)) return { about, only: null }
  const found = matching(which, list)
  return found.length ? { about, only: found.length === 1 ? found[0].id : null, which: found.length === 1 ? found[0].name : null } : null
}

const plural = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`
const SETTINGS = [{ label: 'Open my settings', view: 'settings:jarvis' }]

export const PAPERS_COMMAND = {
  id: 'papers',
  group: 'Life',
  examples: ['Look in my papers for late fees'],
  changes: false,
  hear: (t, { papers }) => askedOf(t, papers?.list ?? []),
  run({ about, only, which, list }, { papers }) {
    if (!papers?.on) return { say: ['I don’t read your papers yet.', 'You can turn that on in my settings.'], choices: SETTINGS }
    if (!papers.list.length) return { say: ['I have no papers yet.', 'You can add some in my settings.'], choices: SETTINGS }
    if (list) return { say: [`I have ${plural(papers.list.length, 'paper')} on this device.`], panel: { title: 'Your papers', rows: papers.list.map((p) => [p.name, p.pages ? plural(p.pages, 'page') : '']) } }
    if (!about) return { say: [which ? `What shall I look for in ${which}?` : 'What shall I look for?'], reply: (t) => ({ say: ['One moment.'], papers: { about: t, only } }) }
    return { say: ['One moment.'], papers: { about, only } }
  },
}
