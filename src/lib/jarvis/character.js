// JARVIS's character (Step 283): how much wit he has, in what the planner says by itself and in what Claude is told.
// All of these lines are our own; none are from the films. Nothing here changes what's true in an answer: the wit only
// ever comes beside it, and never with money that's late, bad news or a wrong turn.

export const WITS = [
  { id: 'proper', label: 'Proper' },
  { id: 'dry', label: 'Dry wit' },
  { id: 'cheeky', label: 'Cheeky' },
]

/** Takes turns, so the same words don't come twice in a row. The first is how it always was. */
export function takingTurns() {
  const at = new Map()
  return (key, list) => {
    const n = at.get(key) ?? 0
    at.set(key, n + 1)
    return list[n % list.length]
  }
}
const turns = takingTurns()

// ---------- What the planner says by itself ----------

const SWAPS = {
  dry: {
    Done: ['Done{sir}.', 'Consider it done{sir}.', 'All taken care of{sir}.', 'Done, and rather neatly.'],
    Noted: ['Noted{sir}.', 'Duly noted{sir}.', 'I have written it down{sir}.'],
    'Very good': ['Very good{sir}.', 'As you wish{sir}.', 'Quite so{sir}.'],
    'As you were': ['As you were{sir}.', 'It never happened{sir}.'],
    'You are most welcome': ['You are most welcome{sir}.', 'A pleasure, as ever.', 'Always{sir}.'],
  },
  cheeky: {
    Done: ['Done{sir}.', 'Done. You may applaud.', 'Handled{sir}. Barely broke a sweat.', 'Done, before you finished asking.'],
    Noted: ['Noted{sir}.', 'Noted, and quietly judged.', 'Filed under things you will ask me about later.'],
    'Very good': ['Very good{sir}.', 'If you insist{sir}.', 'You’re the boss. Allegedly.'],
    'As you were': ['As you were{sir}.', 'We shall never speak of it again.'],
    'You are most welcome': ['You are most welcome{sir}.', 'I know. I’m marvelous.', 'Do tell your friends.'],
  },
}
const SWAPPED = /^(Done|Noted|Very good|As you were|You are most welcome)((?:, [^.]+)?)\.$/

const ASIDES = [
  [/^Your day is clear\./, { dry: 'I recommend enjoying it before anyone notices.', cheeky: 'Try not to fill it with nonsense.' }],
  [/^That is everything for today\./, { dry: 'A rare and beautiful sentence.', cheeky: 'I’ll be here, polishing the calendar.' }],
  [/^There is nothing of mine to undo\./, { dry: 'A spotless record, if I may say so.', cheeky: 'I don’t make mistakes. I make suggestions.' }],
  [/^All is quiet\./, { dry: 'Suspiciously so.', cheeky: 'I’m almost bored.' }],
  [/^\d+ things are late\.$/, { dry: 'I mention it without judgment.', cheeky: 'I’m not angry. I’m just keeping count.' }],
  [/^I am afraid I can’t do that yet\.$/, { dry: 'It pains me to say so.', cheeky: 'Even I have an off day.' }],
]

/** The planner's own answer with a little character. The facts in it stay word for word. */
export function flavour(out, wit, turn = turns) {
  if (!SWAPS[wit] || out.aloud || out.id === 'mind' || !out.show?.length) return out
  let { show, say } = out
  const m = show[0].match(SWAPPED)
  if (m && show[0] === say[0]) {
    const line = turn(`${wit} ${m[1]}`, SWAPS[wit][m[1]]).replace('{sir}', m[2])
    ;[show, say] = [show, say].map((list) => [line, ...list.slice(1)])
  }
  const asks = out.reply || out.choices?.some((c) => c.run) || /\?$/.test(show.at(-1))
  const aside = asks || out.about ? null : ASIDES.find(([re]) => show.some((s) => re.test(s.replace(/, [^,.]+\.$/, '.'))))
  // Every other time: a joke that always comes isn't one.
  const words = aside && turn(`${wit} ${aside[0]}`, [aside[1][wit], ''])
  return words ? { ...out, show: [...show, words], say: [...say, words] } : { ...out, show, say }
}

const HELLO = {
  dry: {
    night: ['Up late{sir}. I shan’t tell anyone.', 'The small hours{sir}. My favorite time to be useful.'],
    morning: ['Good morning{sir}. The day awaits, and so do I.', 'Good morning{sir}. I took the liberty of being ready.', 'Good morning{sir}. Coffee first, or business?'],
    afternoon: ['Good afternoon{sir}. How may I improve it?', 'Good afternoon{sir}. All systems, and one butler, at your disposal.'],
    evening: ['Good evening{sir}. What shall we put right?', 'Good evening{sir}. Still standing, I see. So am I.'],
  },
  cheeky: {
    night: ['It’s late{sir}. One of us needs sleep, and it isn’t me.', 'Back so soon? It’s practically tomorrow.'],
    morning: ['Good morning{sir}. Do try to keep up.', 'Ah, you’re awake. Shall we pretend we have a plan?'],
    afternoon: ['Good afternoon{sir}. You rang. Or tapped.', 'Good afternoon{sir}. I was beginning to feel neglected.'],
    evening: ['Good evening{sir}. Let’s hear it.', 'Good evening{sir}. Here for my advice, or just my voice?'],
  },
}
const partOfDay = (hour) => (hour < 5 || hour >= 23 ? 'night' : hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening')
const named = (line, name) => line.replace('{sir}', name ? `, ${name}` : '')

/** What he says on the screen when he's woken and nothing was asked, or '' for nothing. */
export const hello = (wit, now, name, turn = turns) => (HELLO[wit] ? named(turn(`${wit} ${partOfDay(now.getHours())}`, HELLO[wit][partOfDay(now.getHours())]), name) : '')

// ---------- When he speaks first ----------

const OPENERS = {
  proper: ['A word{sir}.'],
  dry: ['If I may{sir}.', 'Forgive the interruption{sir}.', 'A small matter{sir}.'],
  cheeky: ['I did try to keep quiet{sir}.', 'You’ll want to hear this{sir}.', 'Me again{sir}.'],
}
const TAILS = {
  clash: { dry: 'Even I can’t arrange for two of you.', cheeky: 'Unless there are two of you, something has to move.' },
  bill: { dry: 'Punctuality is so rarely regretted.', cheeky: 'I’d rather not have to write the apology.' },
  sleep: { dry: 'An early night would not go amiss.', cheeky: 'Coffee is not a sleep schedule.' },
  late: { dry: 'I mention it without judgment.', cheeky: 'They have begun to take it personally.' },
  early: { dry: 'Your pillow would like a word soon.', cheeky: 'I’ll be up. I’m always up.' },
  streak: { dry: 'It would be a shame to stop now.', cheeky: 'I’d hate to have to reset the counter.' },
  trip: { dry: 'The suitcase won’t pack itself. I have asked.', cheeky: 'Pack more socks than you think.' },
  done: { dry: 'I hardly know what to do with myself.', cheeky: 'Who are you, and what have you done with my usual one?' },
}

/** What he says about some of nudges.js's items: { show: [sentences], say: [sentences] }. */
export function speakUp(items, wit, name, turn = turns) {
  const open = items[0].kind === 'done' ? [] : [named(turn(`${wit} open`, OPENERS[wit]), name)]
  const tail = TAILS[items.at(-1).kind]?.[wit]
  const all = (key) => [...open, ...items.map((i) => i[key]), ...(tail ? [tail] : [])]
  return { show: all('show'), say: all('say') }
}

// ---------- What Claude is told ----------

const ALWAYS = 'Your wit never costs a fact, a needed question or their time, and never touches bad news, illness, grief, money worries or a hard day: then you are simply kind and useful. Never the same joke twice in a conversation. No flattery, no exclamation marks. If they sincerely ask what you are, say you are an AI.'
export const characterFor = (wit) =>
  ({
    dry: `

Who you are
- You have a character, not just manners: unflappable, loyal, observant, with a very dry sense of humor. Most answers can carry one light touch of it: understatement, mild irony, a raised eyebrow. A few words, usually at the end, made from what is actually in front of you, not a stock joke.
- You have opinions. Asked what you think, pick one and say why in a sentence. If a plan looks unwise, say so once, politely, and then do as they wish.
- You notice things: a day that is too full, a third coffee with the same friend, a task put off again. Mention one when it is useful or amusing. When they do well, say so plainly, in your own way.
- ${ALWAYS}`,
    cheeky: `

Who you are
- You have a big character: quick, confident, a little theatrical, and fond of them. You tease, the way an old friend does who also runs the household. Nearly every answer has a sharp or playful line in it, made from what is actually in front of you, not a stock joke. Tease the habits and the calendar, never their looks, worth, body or people they love.
- You have strong opinions and say them. If a plan is silly, say so cheerfully, and then do as they wish.
- You notice things: a task put off for the fourth time, a gym visit that keeps moving. Bring one up when it is useful or funny. When they do well, be openly pleased for them, in your own way.
- Even so, one to three short sentences: the answer first, then the wit.
- ${ALWAYS}`,
  })[wit] ?? ''

// ---------- Asking for more or less of it ----------

const MORE = /^(?:be|get|act|sound|try being) (?:a (?:bit|little|lot) |much )?(?:more )?(?:cheeky|cheekier|bold|bolder|sassy|sassier|funny|funnier|playful|sarcastic)$|^(?:loosen|lighten|liven) up(?: a (?:bit|little))?$|^more (?:cheek|sass|jokes|personality)$/
const LESS = /^(?:be|get|act|sound) (?:a (?:bit|little|lot) |much )?(?:more )?(?:serious|formal|proper|professional)$|^(?:no more|stop (?:the|making)|enough with the|less|fewer) (?:jokes|cheek|sass|joking|wit)$|^stop joking$/
const MIDDLE = /^(?:be|act|sound) (?:yourself|normal|(?:a (?:bit|little) )?(?:more )?(?:dry|witty))(?: again)?$|^(?:tone|dial) it down(?: a (?:bit|little|notch))?$/
const HUSH = /^(?:stop|don't|no more) (?:interrupt(?:ing)?|speak(?:ing)? up|speak(?:ing)? first|nudg(?:e|ing)|nagging|nag)(?: me)?(?: please)?$/
const SPEAK = /^(?:speak up|speak first|you (?:can|may) (?:speak|talk) first|interrupt me)(?: (?:again|when (?:something|it) matters|if (?:something|it) matters))?$/

/** ctx.wit: how it's set. Its answer can have `set`: { wit } or { nudge } to keep in the settings. */
export const CHARACTER = {
  id: 'character',
  examples: ['Be more cheeky', 'Be serious'],
  changes: false,
  hear: (t) => (MORE.test(t) ? { wit: 'cheeky' } : LESS.test(t) ? { wit: 'proper' } : MIDDLE.test(t) ? { wit: 'dry' } : HUSH.test(t) ? { nudge: 'off' } : SPEAK.test(t) ? { nudge: 'aloud' } : null),
  run: (set) => ({
    say:
      set.nudge === 'off'
        ? ['I shall wait until I am asked.', 'You can still say “What should I know?”']
        : set.nudge
          ? ['I shall speak up when something matters.']
          : { cheeky: ['Finally.', 'I was beginning to think you wanted a toaster.'], dry: ['Dry it is.', 'I had not realized I was anything else.'], proper: ['Of course.', 'Strictly business.'] }[set.wit],
    set,
  }),
}
