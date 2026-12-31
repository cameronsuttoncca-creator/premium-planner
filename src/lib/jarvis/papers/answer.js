// What JARVIS shows from your papers (Step 291): always the passage itself, with its paper and page, so you can see
// where an answer comes from and whether it's right.

import { withName } from '../commands'
import { quiet } from '../next'
import { keysOf } from './rank'

const SHOWN = 3
// How sure it has to be that a passage is about what was asked. Tried on twenty questions about real papers, and on
// eight that had nothing to do with them.
const CLOSE = 0.3
const NEAR = 0.2
const fits = ({ words, meaning }) => (meaning == null ? words >= 0.6 : meaning >= CLOSE || (meaning >= 0.25 && words >= 0.9))
const maybe = ({ words, meaning }) => (meaning == null ? words > 0.2 : meaning >= NEAR || words >= 0.4)

/** "Apartment lease, page 4" */
export const placeOf = ({ paper, page }) => `${paper}${page ? `, page ${page}` : ''}`

export const passagesPanel = (passages, title = 'From your papers') => ({ title, papers: true, groups: passages.map((p, i) => ({ id: `paper-${i}`, title: placeOf(p), rows: [[p.text, '']] })) })

/** Is it a question, so that it's worth looking for in your papers when nothing else understood it? */
const ASKS = /^(?:what|when|where|who|whose|which|how|why|is|are|was|were|am|do|does|did|can|could|may|should|will|would|have|has|had)\b/i

/**
 * An answer with what your papers say, when it's about them: asked for, or a question nothing else could answer.
 * out: the answer so far; search(about, { only }): see shelf.js.
 */
export async function withPapers(out, said, { papers, name, search }) {
  const asked = out.papers ?? null
  const lost = !asked && !out.id && papers?.on && papers.list.length > 0 && ASKS.test(said.trim())
  if (!asked && !lost) return out
  const found = await search(asked?.about ?? said, { only: asked?.only ?? null, most: SHOWN })
  const [best] = found
  const answer = (say, more) => ({ ...out, papers: undefined, id: 'papers', show: withName(say, name), say: withName(say.map(quiet), name), ...more })
  if (lost && !(best && fits(best))) return out
  if (!best || !maybe(best)) return answer(['I found nothing about that in your papers.'], {})
  const where = `is in ${best.paper}${best.page ? `, on page ${best.page}` : ''}.`
  const say = lost ? `The closest in your papers ${where}` : fits(best) || best.words >= 0.6 ? `The closest I have ${where}` : `I am not sure it answers that, but the closest I have ${where}`
  return answer([say], { panel: passagesPanel(found.filter(maybe)) })
}

const MARK = /\s*\[\s*P\d+(?:\s*,\s*P\d+)*\s*\]/g
/** Claude's words without the marks that say which passage each thing is from. */
export const withoutMarks = (text) => text.replace(MARK, '')

/** The passages Claude used, as a panel. given: Map of mark → passage. words: what it said, with its marks. */
export function usedPanel(words, given) {
  if (!given.size) return null
  const marks = new Set((words.match(MARK) ?? []).flatMap((m) => m.match(/P\d+/g)))
  const used = [...given].filter(([mark]) => marks.has(mark)).map(([, p]) => p)
  if (used.length) return passagesPanel(used.slice(0, SHOWN))
  // It didn't say which: the one that has most of its words.
  const said = new Set(keysOf(words))
  const score = (p) => new Set(keysOf(p.text).filter((k) => said.has(k))).size
  const [closest] = [...given.values()].sort((a, b) => score(b) - score(a))
  return passagesPanel([closest], 'Closest in your papers')
}
