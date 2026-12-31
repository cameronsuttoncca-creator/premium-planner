// What JARVIS understands (Steps 268 and 270). Fixed rules, not AI, like the Money Vault's questions: the same words
// always do the same thing, and nothing is sent anywhere to be understood.
//
// Every ability is one entry in COMMANDS; the ones about your days are in plan.js, money in money.js, adding in adds.js, the Air Force
// page in force.js, and food, health, books and trips in life.js:
//   id, group, examples   what to say to get it, and its heading under "What can you do?"
//   changes        whether it can change anything in the planner. If so its answer has a `change` (below)
//   days           it reads a day, so "next Friday" is asked about when that could be two days
//   hear(t, ctx)   what was asked, or null when it isn't this one. t: small letters and no punctuation; ctx.said has both
//   run(asked, ctx)  the answer: { say: [sentences], about, panel, go, search, choices, reply, close, lookUp, change, it, cook }
//     A sentence can be a pair, [what's shown, what's said out loud], when it has an amount in it ('' says nothing)
//     go: a page to open; search: words to look up; about: see briefing.js; choices, reply: a question (see words.js)
//     change: { make(data) → the new data, back: what to say once it's undone }. It's made in one go, and undone the
//       same way for every command (changes.js). Money, and several things at once, are only changed after a yes,
//       and nothing here deletes (Claude can, into the Trash and after a yes: tools.js)
//     it: { kind, id }, what "it" means in the next thing said ("make it 7"); cook: the recipe being read out
//
// The first command that hears something answers, so the more particular ones come first.

import { isSearchable, matchDestinations } from '../search'
import { fromDateKey, todayKey } from '../dates'
import { formatTime } from '../time'
import { clockKey } from '../dashboard'
import { eveningWrapUp, morningBriefing } from './briefing'
import { CHARACTER } from './character'
import { FORCE } from './force'
import { LIFE } from './life'
import { MODEL } from './models'
import { MONEY } from './money'
import { quiet, sayDay, whatsNext } from './next'
import { RECALL } from './memory'
import { HEADS_UP } from './nudges'
import { ADDS, ADD_MONEY } from './adds'
import { PAPERS_COMMAND } from './papers/ask'
import { PLAN } from './plan'
import { unsureDay } from './when'
import { chosen, plainWords, tidy } from './words'

export { plainWords } from './words'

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
  cardplan: 'card plan|cards plan|cards to carry|rewards plan',
  report: 'report|reports|monthly report',
  vault: 'vault|money vault',
  close: 'month close|month end|month end close|monthly close|close (?:the|my) month',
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
  airforce: 'air force|study plan|asvab',
  'airforce:jobs': 'jobs|job matcher|air force jobs',
  'airforce:cards': 'flashcards|flash cards',
  review: 'year in review|my year',
  settings: 'settings|preferences|options',
  'settings:jarvis': 'your settings|jarvis settings|voice settings',
  search: 'search',
}
const WORD_TO_VIEW = new Map(Object.entries(PAGE_WORDS).flatMap(([view, words]) => words.split('|').map((w) => [w, view])))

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

// (These would be taken for "what's next?" or for a page.)
const BEFORE_NEXT = ['study', 'cook-on', 'day']
/** The headings under "What can you do?". */
export const GROUPS = ['Any time', 'Planner', 'Money', 'Air Force', 'Life']
const only = (list, ids) => list.filter((c) => ids.includes(c.id))
const but = (list, ids) => list.filter((c) => !ids.includes(c.id))

export const COMMANDS = [
  ...only(LIFE, BEFORE_NEXT),
  {
    id: 'undo',
    examples: ['Undo that'],
    changes: true,
    hear: (t) => (/^(undo( (that|it|this|the last (one|change)))?|take (that|it) back|put (that|it|them) back|change (it|that|them) back)$/.test(t) ? {} : null),
    run: (_, { last }) => (last ? { say: ['As you were.', last.back, ...(last.part ? ['Some of it was changed since, so I left that alone.'] : [])], undo: true, it: null } : { say: ['There is nothing of mine to undo.'] }),
  },
  ...RECALL,
  PAPERS_COMMAND,
  HEADS_UP,
  CHARACTER,
  MODEL,
  {
    id: 'aloud',
    examples: ['Say the amounts'],
    changes: false,
    hear: (t) => (/^(?:(?:say|read|tell me|speak) (?:it |that |them |me )?(?:(?:with )?(?:the |all the )?(?:amounts?|numbers?|figures?)|out loud|aloud)(?: (?:out loud|aloud|please))?)$/.test(t) ? {} : null),
    run: (_, { silent }) => (silent ? { say: silent, aloud: true } : { say: ['There is no amount to say.'] }),
  },
  {
    id: 'delete',
    examples: [],
    changes: false,
    hear: (t) => {
      const words = t.match(/^(?:delete|remove|erase|get rid of|throw away|clear|cancel) (?:the |my |all (?:of )?(?:the |my )?)?(.+)$/)?.[1]
      return words ? { words } : null
    },
    run: ({ words }) => ({ say: ['I leave deleting to you.', 'I can find it, and you can delete it yourself.'], lookUp: isSearchable(words) ? words : null }),
  },
  ...ADDS,
  ...ADD_MONEY,
  ...MONEY,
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
    id: 'hello',
    examples: [],
    changes: false,
    hear: (t) => (/^(hello|hi|hey|yo|are you (there|up|awake)|you there)$/.test(t) ? { say: ['At your service.'] } : /^(who|what) are you$|^what's your name$/.test(t) ? { say: ['I am JARVIS. I keep your planner in order, and you on time.'] } : /^how are you( (today|doing))*$/.test(t) ? { say: ['All systems in order, thank you.', 'More to the point, how are you?'] } : null),
    run: ({ say }) => ({ say }),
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
      say: ['I can brief you, look after your days, your money, your training, your kitchen and your trips, and open any page.', 'Whatever I change, “undo that” puts back.'],
      panel: {
        title: 'You can say',
        groups: GROUPS.map((title) => ({ id: title, title, rows: COMMANDS.filter((c) => c.id !== 'help' && (c.group ?? GROUPS[0]) === title).flatMap((c) => c.examples.map((x) => [`“${x}”`, ''])) })),
      },
    }),
  },
  ...only(FORCE, BEFORE_NEXT),
  ...only(PLAN, BEFORE_NEXT),
  {
    id: 'next',
    examples: ['What’s next?', 'What’s left today?'],
    changes: false,
    hear: (t) =>
      /^(next|(what's|whats|what is|what else is) (up )?(next|coming up)( .*)?|what('s| is|s)? (left|on|happening|planned|due)( for)?( me)? (today|now)|what (should|do) i (do|have)( (next|now|today|left|left today|to do|to do today|on today|going on))*|what's (on )?my (day|schedule|list|to do list)( .*)?|what do i (need|have|still have) to do( (now|today|still|next))*)$/.test(t) ? {} : null,
    run: (_, { data, now }) => whatsNext(data, now),
  },
  {
    id: 'clock',
    examples: ['What day is it?'],
    changes: false,
    hear: (t) => (/^(what time is it|what's the time|what is the time)( now)?$/.test(t) ? { time: true } : /^(what day is it|what's the date|what is the date|what's today's date|what is today's date|what day is today)( today)?$/.test(t) ? { time: false } : null),
    run: ({ time }, { now }) => ({ say: [time ? `It is ${formatTime(clockKey(now))}.` : `It is ${fromDateKey(todayKey(now)).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}.`] }),
  },
  ...but(LIFE, BEFORE_NEXT),
  ...but(FORCE, BEFORE_NEXT),
  ...but(PLAN, BEFORE_NEXT),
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

/** Said instead of an answer to its question. */
const DROP_IT = /^(never ?mind|cancel( that)?|forget (it|that)|nothing|stop|skip (it|that))$/

/** What to do about something said: { id, ...the answer }, or null when it isn't understood. */
function understand(said, ctx) {
  const t = plainWords(said)
  // An answer to what it just asked comes first.
  const pick = ctx.pick ?? chosen(t, ctx.choices ?? [])
  if (pick) return pick.run ? { id: 'choice', ...pick.run(ctx) } : { id: 'choice', say: [`Opening ${pick.label.replace(/^Open /, '')}.`], go: pick.view }
  if (ctx.reply) {
    if (DROP_IT.test(t)) return { id: 'choice', say: ['Very good.'] }
    const out = ctx.reply(t, ctx)
    if (out) return { id: 'choice', ...out }
  }
  for (const c of COMMANDS) {
    const asked = c.hear(t, ctx)
    if (!asked) continue
    const unsure = c.days ? unsureDay(ctx.said, ctx.now) : null
    if (unsure) {
      const today = todayKey(ctx.now)
      const label = (day) => fromDateKey(day).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })
      return {
        id: 'which-day',
        say: [`Do you mean ${sayDay(unsure.days[0], today).replace(/^on /, 'this ')}, or the one after?`],
        choices: unsure.days.map((day, i) => ({ label: label(day), hear: (x) => (i ? /^(the )?(one after|next one|week after|following (one|week))$/ : /^(this (one|\w+day)|tomorrow|the first)$/).test(x), run: (later) => understand(ctx.said.replace(unsure.match, day), { ...later, said: ctx.said.replace(unsure.match, day), pick: null, choices: null, reply: null, it: ctx.it }) })),
      }
    }
    return { id: c.id, ...c.run(asked, ctx) }
  }
  return null
}

/**
 * The answer to something said or typed. ctx: { data, now, places, name, parts, last, choices, reply, it, cook, pick, papers }
 *   places: [{ view, label, words }] (the menu's pages and your projects); parts: what a briefing tells
 *   papers: { on, list } of the papers on this device. An answer about them has `papers`, for answer.js to look in them
 *   last: what "undo that" would take back: { back, part }, or null
 *   choices, reply: the question in the answer just before this one; pick: the choice that was tapped
 *   it, cook: what the answers so far were about; silent: the last answer's sentences, when they had amounts that weren't said
 * It has `show`, the sentences as they're shown, and `say`, the same ones as they're said: without amounts, and '' for
 * one that isn't said. aloud: it's the last answer again, with its amounts.
 */
export function answer(text, ctx) {
  const said = tidy(text)
  if (!plainWords(said)) return { id: null, say: ['Yes? I am listening.'], show: ['Yes? I am listening.'] }
  const out = understand(said, { ...ctx, said }) ?? { id: null, say: ['I am afraid I can’t do that yet.'], lookUp: isSearchable(plainWords(said)) ? plainWords(said) : null }
  const pairs = out.say.map((s) => (Array.isArray(s) ? s : [s, s])).filter(([shown]) => shown)
  // An amount is shown, and not said out loud unless that's asked for.
  return { ...out, ...(out.aloud ? { show: out.say, say: out.say } : { show: withName(pairs.map(([shown]) => shown), ctx.name), say: withName(pairs.map(([, said]) => quiet(said)), ctx.name) }) }
}
