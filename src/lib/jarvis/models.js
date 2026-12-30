// Which Claude answers when JARVIS talks freely (Step 281): Haiku, or Sonnet, which thinks better and costs about
// twenty times as much. Picked in Settings or by saying so, or for one question: "Ask Sonnet to plan my week".

import { plainWords } from './words'

export const MODELS = [
  { id: 'haiku', label: 'Haiku' },
  { id: 'sonnet', label: 'Sonnet' },
]
export const modelName = (id) => MODELS.find((m) => m.id === id)?.label ?? 'Claude'
/** Which one it was, from what Claude's own service calls it: "claude-sonnet-…". */
export const modelOf = (full) => (/sonnet/i.test(full ?? '') ? 'sonnet' : 'haiku')

// (With what a microphone makes of the names.)
const NAME = '(?:claude )?(sonnets?|sonett?|sonnett|sonic|haikus?|hiku|high ?(?:coo|coup|ku)|hi ?(?:coo|ku))'
const named = (word) => (/^so/i.test(word) ? 'sonnet' : 'haiku')
const POLITE = '(?:(?:please|can you|could you|jarvis) )*'
const SWITCH = new RegExp(`^${POLITE}(?:(?:switch|change|go|move|swap)(?: (?:back|over|claude|yourself|models?|the model))* to|use|stay (?:on|with)) ${NAME}(?: (?:please|now|again|mode|instead|from now on|for everything|all the time))*$`)
const WHICH = new RegExp(`^(?:(?:which|what) (?:claude |ai )?(?:model|claude|version)(?: of claude)? (?:are you|is this|do you use|am i)(?: .*)?|(?:are you|is this|am i)(?: (?:on|using|running|talking to|running on))? ${NAME}(?: now| right now)?)$`)
const ONCE = new RegExp(`^${POLITE}(ask|use|try) ${NAME}(?:(?: to answer)?(?: (?:for )?(?:just )?(?:this(?: one| time| question)?|once|now)))*(?:[,:]\\s*|\\s+(?:to\\s+)?|$)(.*)$`, 'i')
const SAME = /^(?:that|this|it|again|instead|the same(?: thing| question)?|that again|(?:my|the) last (?:one|question))$/

const switched = (t) => {
  const m = t.match(SWITCH)
  return m ? named(m[1]) : null
}

/**
 * "Ask Sonnet to plan my week": { model, words: "Plan my week" }, or null when no one is asked by name.
 * "Ask Sonnet that again" takes `before`, what was said last. No words at all: it was only called.
 */
export function askedByName(said, before = '') {
  if (switched(plainWords(said))) return null
  const m = said.trim().match(ONCE)
  if (!m || (/^sonic$/i.test(m[2]) && !/^ask$/i.test(m[1]))) return null // (“Try Sonic for lunch” is a place)
  const words = m[3].trim()
  const plain = plainWords(words)
  if (!plain) return { model: named(m[2]), words: '' }
  if (SAME.test(plain)) return { model: named(m[2]), words: before }
  return { model: named(m[2]), words: words.charAt(0).toUpperCase() + words.slice(1) }
}

const PAGE = { label: 'JARVIS settings', view: 'settings:jarvis' }

/** ctx.free, ctx.model: how it's set. Its answer can have `model`, to switch to, or `once`, who gets the next question. */
export const MODEL = {
  id: 'model',
  examples: ['Switch to Sonnet', 'Ask Sonnet to plan my week'],
  changes: false,
  hear: (t, { said }) => {
    const to = switched(t)
    if (to) return { to }
    if (WHICH.test(t)) return { which: true }
    const once = askedByName(said)
    return once && { once: once.model }
  },
  run: ({ to, once }, { free, model = 'haiku' }) => {
    if (!free) return { say: ['I go by my own rules just now, without Claude.', '“Talk freely”, in my settings, changes that.'], choices: [PAGE] }
    if (once) return { say: [`What shall I ask ${modelName(once)}?`], once }
    if (!to) return { say: [`${modelName(model)} is doing the thinking.`, `Say “switch to ${modelName(model === 'haiku' ? 'sonnet' : 'haiku')}” whenever you like.`] }
    if (to === model) return { say: [`${modelName(to)} is already at work.`] }
    return { say: to === 'sonnet' ? ['Sonnet it is, on this device.', 'A better thinker, though slower and dearer.'] : ['Haiku it is, on this device.', 'Quick, and easy on the purse.'], model: to }
  },
}
