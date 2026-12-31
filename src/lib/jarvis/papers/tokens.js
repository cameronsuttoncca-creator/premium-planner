// Words as the numbers the language model knows them by (Step 291): BERT's own steps, small letters only.
// A word it doesn't have is cut into the longest pieces it does have: "kayaking" → "kayak", "##ing".

const LONGEST_WORD = 100
export const MOST_TOKENS = 512

/** vocab: the model's own list, one piece on each line. Gives encode(text) → the numbers, with its start and end. */
export function createTokenizer(vocab) {
  const ids = new Map(vocab.replace(/\r/g, '').trimEnd().split('\n').map((piece, i) => [piece, i]))
  const [start, end, unknown] = ['[CLS]', '[SEP]', '[UNK]'].map((x) => ids.get(x))
  const wordToIds = (word) => {
    if (word.length > LONGEST_WORD) return [unknown]
    const out = []
    for (let from = 0; from < word.length; ) {
      let to = word.length
      let id
      for (; to > from; to--) {
        id = ids.get((from ? '##' : '') + word.slice(from, to))
        if (id !== undefined) break
      }
      if (to === from) return [unknown]
      out.push(id)
      from = to
    }
    return out
  }
  return function encode(text) {
    const plain = text
      .toLowerCase()
      .normalize('NFD')
      .replace(/\p{Mn}+/gu, '')
      .replace(/[\p{Cc}\p{Cf}\uFFFD]/gu, (c) => (/\s/.test(c) ? ' ' : ''))
    // Every mark is a word of its own, and so is every Chinese character.
    const words = plain.match(/[\p{P}$+<=>^`|~]|\p{sc=Han}|(?:(?!\p{sc=Han})[^\s\p{P}$+<=>^`|~])+/gu) ?? []
    const out = [start]
    for (const w of words) {
      out.push(...wordToIds(w))
      if (out.length >= MOST_TOKENS) break
    }
    return [...out.slice(0, MOST_TOKENS - 1), end]
  }
}
