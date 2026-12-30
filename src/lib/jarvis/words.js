// Small things every JARVIS command needs (Step 270): cleaning up what was said, finding what a name means, and
// asking a short question when it could be several.

import { simplify } from '../search'

// "Let's" and the rest say nothing about what's wanted.
const LEAD = /^(?:(?:hey|hi|hello|ok|okay|yo) jarvis\b|jarvis\b|(?:please|could you|would you|will you|can you|i want to|i'd like to|let's)(?= \w))[\s,.!]*/i
const TAIL = /[\s,]+(?:jarvis|please)$/i

const HOURS = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve']
// A microphone can write an hour as a word: "make it seven", "at three pm".
const SPOKEN = new RegExp(`\\b(at|make it|make that|until|till|(?:move|push|change|reschedule|switch) .+ to) (${HOURS.join('|')})(?= ?(?:[ap]m\\b|o'clock|today|tonight|tomorrow|on |in the |$))`, 'gi')

/** What was said, with its capitals, without politeness, its name and the full stop: "Add Dentist at 3 pm". */
export function tidy(text) {
  let t = String(text ?? '')
    .replace(/[’‘]/g, "'")
    .replace(/\b(what|when|where|how|who)s\b/gi, "$1's") // typed without its apostrophe
    .replace(/\b([ap])\.\s?m\b\.?/gi, '$1m')
    .replace(/\s+/g, ' ')
    .trim()
  for (let was = null; was !== t; ) {
    was = t
    t = t.replace(/[\s.!?,]+$/, '').replace(LEAD, '').replace(TAIL, '').trim()
  }
  return t.replace(SPOKEN, (_, before, hour) => `${before} ${HOURS.indexOf(hour.toLowerCase()) + 1}`)
}

/** The same in small letters with only letters and numbers, for the rules to read. */
export const plainWords = (text) =>
  simplify(tidy(text))
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9' ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

/** A title as it would be typed: a capital first, no full stop. */
export const asTitle = (text) => {
  const t = text.replace(/^[\s:,"“”-]+|[\s:,"“”.-]+$/g, '')
  return t.charAt(0).toUpperCase() + t.slice(1)
}

const PAST = { paid: 'pay', bought: 'buy', made: 'make', did: 'do', took: 'take', sent: 'send', ran: 'run', went: 'go', wrote: 'write', got: 'get', fed: 'feed', swept: 'sweep', done: 'do', drank: 'drink', ate: 'eat', swam: 'swim', rode: 'ride', met: 'meet', gave: 'give', told: 'tell', brought: 'bring', cut: 'cut', hung: 'hang', drove: 'drive' }
const SKIP = new Set(['the', 'my', 'a', 'an', 'our', 'to', 'with', 'for', 'of', 'on', 'at', 'and', 'some'])
const stem = (w) => PAST[w] ?? (w.length > 3 ? w.replace(/'s$/, '').replace(/(?:ing|ed|es|s|e)$/, '') : w)
const stems = (text) => plainWords(text).split(' ').filter((w) => w && !SKIP.has(w)).map(stem)

/**
 * The things a name means, best only: one with exactly that name, else those with all of its words, else those whose
 * own words were all said ("the laundry from this morning"). `exactly`: only the first of those.
 */
export function matching(words, items, nameOf = (x) => x.name, exactly = false) {
  const said = stems(words)
  if (!said.length) return []
  const all = items.map((item) => ({ item, name: stems(nameOf(item)) })).filter((x) => x.name.length)
  const tiers = [
    all.filter((x) => x.name.join(' ') === said.join(' ')),
    all.filter((x) => said.every((w) => x.name.includes(w))),
    all.filter((x) => x.name.every((w) => said.includes(w)) && x.name.length * 2 >= said.length),
  ]
  if (exactly) tiers.length = 1
  return (tiers.find((t) => t.length) ?? []).map((x) => x.item)
}

// ---------- Questions ----------
//
// An answer can carry `choices`: buttons that can also be said. Each is { label, view } (a page), or
// { label, run(ctx) } which gives the next answer. `hear` is what else counts as saying it. It can also carry
// `reply(t, ctx)`, for an answer that isn't one of a few. Both only count for the very next thing said.

export const YES = /^(yes|yes do|yep|yeah|yup|sure|ok|okay|of course|go ahead|do it|do that|please do|correct|right|that's right)( (please|sir|do it|do that|go ahead|move (it|them)( all)?|replace it))?( to tomorrow)?$/
export const NO = /^(no|nope|nah|not now|leave (it|them|those|that)( there| alone| as it is)?|don't( (move|replace) (it|them))?|no (leave|don't move|keep) (it|them))( thanks?| thank you)?$/

/** A yes-or-no question's two buttons. */
export const yesOrNo = ({ yes, run, no, stay, hearYes = /(?!)/, hearNo = /(?!)/ }) => [
  { label: yes, main: true, run, hear: (t) => YES.test(t) || hearYes.test(t) },
  { label: no, run: () => ({ say: ['Very good.', stay] }), hear: (t) => NO.test(t) || hearNo.test(t) },
]

const ORDINALS = [/^(the )?(first|1st|top)( one)?$|^(number )?(one|1)$/, /^(the )?(second|2nd)( one)?$|^(number )?(two|2)$/, /^(the )?(third|3rd)( one)?$|^(number )?(three|3)$/, /^(the )?(fourth|4th)( one)?$|^(number )?(four|4)$/]

/** The choice that was said: its name, some of its words when no other has them, or "the second one". */
export function chosen(t, choices = []) {
  const heard = choices.find((c) => plainWords(c.label) === t || c.hear?.(t))
  if (heard) return heard
  const at = ORDINALS.findIndex((o) => o.test(t))
  if (at >= 0) return choices[at] ?? null
  const words = stems(t)
  const fits = words.length && words.length <= 6 ? choices.filter((c) => words.every((w) => stems(c.label).includes(w))) : []
  return fits.length === 1 ? fits[0] : null
}

/**
 * Do something with the one thing a name means. None: `none`. Several: ask which, up to four.
 * label(item) tells them apart ("Dentist, on Friday").
 */
export function withOne(found, { label, run, none }) {
  if (!found.length) return none
  if (found.length === 1) return run(found[0])
  if (found.length > 4) return { say: [`I found ${found.length} of those.`, 'Could you say a little more of the name?'], panel: { title: 'It could be', rows: found.slice(0, 12).map((x) => [label(x), '']) } }
  return { say: ['Which one do you mean?'], choices: found.map((x) => ({ label: label(x), run: (ctx) => run(x, ctx) })) }
}
