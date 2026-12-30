// What JARVIS understands (Step 268). Fixed rules, not AI, like the Money Vault's questions: the same words
// always do the same thing, and nothing is sent anywhere to be understood.
//
// Every ability is one entry in COMMANDS:
//   id, examples   what to say to get it
//   changes        whether it changes anything in the planner. If so its answer has `change`: { moves }, and
//                  "undo that" answers with `undo`: the moves to take back
//   hear(text)     what was asked, or null when it isn't this one
//   run(asked, ctx)  the answer: { say: [sentences], about, panel, go, search, choices, close, offer, change, undo }
//     about, offer: see briefing.js. An offer is made with a question, and only a yes right after it takes it up
//     go: a page to open; search: words to look up; choices: [{ label, view }] when it could mean several

import { isSearchable, matchDestinations, simplify } from '../search'
import { fromDateKey, todayKey } from '../dates'
import { formatTime } from '../time'
import { clockKey } from '../dashboard'
import { eveningWrapUp, morningBriefing, movedWords } from './briefing'
import { quiet, whatsNext } from './next'

/** Everyday words for pages, besides the names in the menu. */
const PAGE_WORDS = {
  home: 'home|home page|start|dashboard|contents',
  planner: 'calendar|schedule|my month|my week|planner',
  upcoming: 'agenda|upcoming|coming up',
  dates: 'dates|important dates|birthdays',
  dashboard: 'wealth|wealth overview|overview|money|finances',
  budget: 'budget|budgets',
  transactions: 'transactions|spending|purchases|expenses',
  bills: 'bills|subscriptions|bills and income',
  paychecks: 'paychecks|paycheck|income|pay',
  networth: 'net worth|accounts|balances|my net worth',
  savings: 'savings|goals|savings goals|savings and goals',
  debt: 'debt|debts|loans',
  investments: 'investments|investing|stocks',
  whichcard: 'cards|credit cards|card guide|which card',
  report: 'report|reports|monthly report',
  vault: 'vault|money vault',
  today: 'today|to do|to do list|to dos|tasks|task list',
  completed: 'done|completed|finished|finished tasks',
  projects: 'projects|project list',
  habits: 'habits|routines|habits and routines',
  notes: 'notes|note',
  travel: 'travel|trips|trip|travels',
  bucket: 'bucket list|someday',
  books: 'books|reading|reading list|library',
  recipes: 'recipes|cookbook|groceries|grocery list|meal plan|kitchen',
  health: 'health|health log|workouts',
  airforce: 'air force|study plan|asvab|jobs|job matcher',
  review: 'year in review|my year',
  settings: 'settings|preferences|options',
  'settings:jarvis': 'your settings|jarvis settings|voice settings',
  search: 'search',
}
const WORD_TO_VIEW = new Map(Object.entries(PAGE_WORDS).flatMap(([view, words]) => words.split('|').map((w) => [w, view])))

/** What was said, without what doesn't matter: capitals, punctuation, its name and politeness. */
export function plainWords(text) {
  let t = simplify(text ?? '')
    .replace(/[’‘]/g, "'")
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9' ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  for (let was = null; was !== t; ) {
    was = t
    t = t.replace(/^(hey|hi|hello|ok|okay|yo) jarvis\b ?|^jarvis\b ?|^(please|could you|would you|will you|can you|i want to|i'd like to|let's) (?=\w)| (jarvis|please)$/g, '').trim()
  }
  return t
}

/** The page meant by some words: { view, label }, or { choices } when it could be several, or null. */
export function findPage(words, places) {
  const q = words.replace(/^(the|my|our) /, '').replace(/ (page|tab|screen)$/, '')
  if (!q) return null
  const labelOf = (view) => places.find((p) => p.view === view)?.label ?? null
  const known = WORD_TO_VIEW.get(words) ?? WORD_TO_VIEW.get(q)
  if (known) return { view: known, label: known === 'settings:jarvis' ? 'my settings' : (labelOf(known) ?? q) }
  const exact = places.find((p) => plainWords(p.label) === q)
  if (exact) return { view: exact.view, label: exact.label }
  const found = matchDestinations(places, q.replace(/^project /, ''), 5)
  if (found.length > 1) return { choices: found.slice(0, 4).map((p) => ({ label: p.label, view: p.view })) }
  return found.length ? { view: found[0].view, label: found[0].label } : null
}

const OPEN = /^(?:open(?: up)?|go to|go|show(?: me)?|take me to|bring up|pull up|switch to|see) (.+)$/

const YES = /^(yes|yes do|yep|yeah|sure|ok|okay|of course|go ahead|do it|do that|please do)( (please|sir|do it|do that|go ahead|move (it|them)( all)?))?( to tomorrow)?$|^(yes )?move (it|them|those|that)( all)?( to tomorrow)?$/
const NO = /^(no|nope|nah|not now|leave (it|them|those|that)( there| alone)?|don't( move (it|them))?|no (leave|don't move) (it|them))( thanks?| thank you)?$/

export const COMMANDS = [
  {
    // The two answers to an offer. Only heard right after one.
    id: 'accept',
    examples: [],
    changes: true,
    hear: (t, { offer }) => (offer && YES.test(t) ? { moves: offer } : null),
    run: ({ moves }) => ({ say: movedWords(moves).done, change: { moves } }),
  },
  {
    id: 'decline',
    examples: [],
    changes: false,
    hear: (t, { offer }) => (offer && NO.test(t) ? {} : null),
    run: (_, { offer }) => ({ say: ['Very good.', `${offer.length === 1 ? 'It stays' : 'They stay'} where ${offer.length === 1 ? 'it is' : 'they are'}.`] }),
  },
  {
    id: 'undo',
    examples: ['Undo that'],
    changes: true,
    hear: (t) => (/^(undo( (that|it|this|the last (one|change)))?|take (that|it) back|put (that|it|them) back|change (it|that|them) back)$/.test(t) ? {} : null),
    run: (_, { last }) => (last ? { say: movedWords(last).back, undo: last } : { say: ['There is nothing of mine to undo.'] }),
  },
  {
    id: 'morning',
    examples: ['Good morning'],
    changes: false,
    hear: (t) => (/^(good (morning|afternoon)|morning|(give me |start |read |do )?(me )?(my |the |a )?((morning|daily) )?(briefing|brief|rundown)|brief me( on (my|the) day)?|(what does|how does|how is|how's) my day look(ing)?( like)?( today)?|(run|walk|talk) me through (my|the) day|catch me up)$/.test(t) ? {} : null),
    run: (_, { data, now, parts }) => morningBriefing(data, now, parts),
  },
  {
    id: 'evening',
    examples: ['Wrap up my day'],
    changes: false,
    hear: (t) => (/^(good evening|wrap (it |things |this )?up( (my|the) day)?|((my|the|an?|evening|daily) )*wrap ?up|(end|finish|close|review) (my|the) day|day review|how did i do( today)?|what (did i|have i) (do|done|finish|finished|get done|complete|completed|accomplish)( today)?)$/.test(t) ? {} : null),
    run: (_, { data, now, parts }) => eveningWrapUp(data, now, parts),
  },
  {
    id: 'close',
    examples: ['That’s all'],
    changes: false,
    hear: (t) => (/^(never ?mind|close|cancel|dismiss|go away|stop|good ?bye|bye|good night|that's all|that will be all|that'll be all|no thanks?|(no )?thank you|thanks)$/.test(t) ? { thanks: /thank/.test(t) } : null),
    run: ({ thanks }) => ({ say: [thanks ? 'You are most welcome.' : 'Very good.'], close: true }),
  },
  {
    id: 'help',
    examples: ['What can you do?'],
    changes: false,
    hear: (t) => (/^(help|help me|what can (you|i) (do|say|ask)( .*)?|what do you do|commands)$/.test(t) ? {} : null),
    run: () => ({
      say: ['I can brief you in the morning, wrap up your evening, tell you what is next, open any page, and look things up.', 'The rest of my duties are on their way.'],
      panel: { title: 'You can say', rows: COMMANDS.filter((c) => c.id !== 'help' && c.examples.length).map((c) => [`“${c.examples[0]}”`, '']) },
    }),
  },
  {
    id: 'next',
    examples: ['What’s next?', 'What’s left today?'],
    changes: false,
    hear: (t) =>
      /^(next|(what's|whats|what is|what else is) (up )?(next|coming up)( .*)?|what('s| is|s)? (left|on|happening|planned|due)( for)?( me)? (today|now)|what (should|do) i (do|have)( (next|now|today|left|left today|to do|to do today|on today|going on))*|what's (on )?my (day|schedule)( .*)?)$/.test(t) ? {} : null,
    run: (_, { data, now }) => whatsNext(data, now),
  },
  {
    id: 'clock',
    examples: ['What day is it?'],
    changes: false,
    hear: (t) => (/^(what time is it|what's the time|what is the time)( now)?$/.test(t) ? { time: true } : /^(what day is it|what's the date|what is the date|what's today's date|what is today's date|what day is today)( today)?$/.test(t) ? { time: false } : null),
    run: ({ time }, { now }) => ({ say: [time ? `It is ${formatTime(clockKey(now))}.` : `It is ${fromDateKey(todayKey(now)).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}.`] }),
  },
  {
    id: 'search',
    examples: ['Find passport'],
    changes: false,
    hear: (t) => {
      const words = t.match(/^(?:search(?: for)?|find(?: me)?|look up|look for|where is|where's) (.+)$/)?.[1].replace(/^(the|my) /, '')
      return words && isSearchable(words) ? { words } : null
    },
    run: ({ words }) => ({ say: [`Looking up ${quiet(words)}.`], search: words }),
  },
  {
    id: 'open',
    examples: ['Open my budget'],
    changes: false,
    hear: (t, { places }) => {
      const words = t.match(OPEN)?.[1]
      if (words) return { words, page: findPage(words, places) }
      // A page's name on its own is enough, when it's exactly that.
      const page = WORD_TO_VIEW.has(t) || places.some((p) => plainWords(p.label) === t) ? findPage(t, places) : null
      return page ? { words: t, page } : null
    },
    run: ({ words, page }) => {
      if (!page) return { say: [`I can’t find a page called ${quiet(words)}.`], lookUp: words }
      if (page.choices) return { say: ['Which one would you like?'], choices: page.choices }
      return { say: [`Opening ${page.label}.`], go: page.view }
    },
  },
]

/** Put what it calls you at the end of the first sentence: "Next is Lunch, at noon, Sir." */
export const withName = (say, name) => (name && say.length ? [say[0].replace(/([.?!])$/, `, ${name}$1`), ...say.slice(1)] : say)

/**
 * The answer to something said or typed. ctx: { data, now, places, name, parts, offer, last }
 *   places: [{ view, label, words }] (the menu's pages and your projects); parts: what a briefing tells
 *   offer: what the answer just before this offered; last: the moves it made last that can still be undone
 */
export function answer(said, ctx) {
  const t = plainWords(said)
  if (!t) return { id: null, say: withName(['Yes? I am listening.'], '') }
  for (const c of COMMANDS) {
    const asked = c.hear(t, ctx)
    if (!asked) continue
    const out = c.run(asked, ctx)
    return { id: c.id, ...out, say: withName(out.say, ctx.name) }
  }
  return { id: null, say: withName(['I am afraid I can’t do that yet.'], ctx.name), lookUp: isSearchable(t) ? t : null }
}
