// Which pieces of your papers answer something (Step 291): by their words, and by what they mean when the language
// model is here. Everything is worked out on the device.

const COMMON = new Set(
  "a an the i i'm i've i'd im me my mine we us our you your he she they them their his her it its this that these those there here of in on at to for from by with without about into over under and or but if so as than then is am are was were be been being do does did done doing have has had having can could will would shall should may might must what what's whats when when's where where's which who who's whom whose why how how's much many long far often any some all no not don't doesn't get gets got getting give gives tell show find look say says said know need want let please paper papers document documents page jarvis sir ok okay".split(' '),
)
const TOP = 20 // how fast a place in a list loses weight, when two lists are put together
const WORDS_COUNT = 0.5 // next to what it means: tried on twenty questions about real papers

/** The words that count in a text, without their endings: "Paying the pets' fees" → pay, pet, fee. */
export const keysOf = (text) =>
  (text.toLowerCase().replace(/[’‘]/g, "'").normalize('NFD').replace(/\p{Mn}+/gu, '').match(/[\p{L}\p{N}](?:[\p{L}\p{N}.'-]*[\p{L}\p{N}])?/gu) ?? [])
    .flatMap((w) => (COMMON.has(w) ? [] : w.split('-')))
    .map(stem)
    .filter((w) => w.length > 1 || /\d/.test(w))
function stem(word) {
  const w = word.replace(/'s?$/, '')
  if (w.length < 4 || /\d/.test(w)) return w
  const one = w.replace(/ies$/, 'y').replace(/(?<=[^s])s$/, '')
  const cut = one.replace(/(?:ing|ed|e)$/, '')
  return cut.length < 3 ? one : cut
}

const dot = (a, b) => {
  let sum = 0
  for (let i = 0; i < a.length; i++) sum += a[i] * b[i]
  return sum
}

/**
 * all: [{ keys: [words], vector: numbers or null }], one for each piece. asked: { keys, vector }.
 * Gives [{ at, words, meaning }], best first: at is its place in `all`; words, how much of what was asked is in it
 * (0 to 1, rare words counting most); meaning, how close it is (up to 1), or null without the model.
 */
export function rank(all, asked) {
  const n = all.length
  const wanted = [...new Set(asked.keys)]
  const length = all.reduce((sum, p) => sum + p.keys.length, 0) / (n || 1)
  const counts = all.map((p) => {
    const c = new Map(wanted.map((w) => [w, 0]))
    for (const k of p.keys) if (c.has(k)) c.set(k, c.get(k) + 1)
    return c
  })
  const rare = new Map(
    wanted.map((w) => {
      const has = counts.filter((c) => c.get(w)).length
      return [w, Math.log(1 + (n - has + 0.5) / (has + 0.5))]
    }),
  )
  const most = wanted.reduce((sum, w) => sum + rare.get(w), 0)
  const scored = all.map((p, at) => {
    let words = 0
    let has = 0
    for (const [w, f] of counts[at]) {
      if (!f) continue
      has += rare.get(w)
      words += (rare.get(w) * f * 2.2) / (f + 1.2 * (0.25 + (0.75 * p.keys.length) / length))
    }
    return { at, score: words, words: most ? has / most : 0, meaning: asked.vector && p.vector ? dot(asked.vector, p.vector) : null, points: 0 }
  })
  const add = (list, weight) => list.forEach((s, i) => (s.points += weight / (TOP + i)))
  add(scored.filter((s) => s.score > 0).sort((a, b) => b.score - a.score), WORDS_COUNT)
  add(scored.filter((s) => s.meaning != null).sort((a, b) => b.meaning - a.meaning), 1)
  return scored.filter((s) => s.points).sort((a, b) => b.points - a.points).map(({ at, words, meaning }) => ({ at, words, meaning }))
}
