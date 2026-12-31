// A paper in pieces small enough to find and to read (Step 291): about 110 words each, never over two pages, and each
// one starting with the last lines of the one before, so nothing falls between two.

const WORDS = 110
const AGAIN = 3 // lines
const TOO_FEW = 12 // words that aren't worth a piece of their own, after another one
const LONG_LINE = 60 // words: a whole paragraph on one line is cut at its sentences

const count = (text) => (text.match(/\S+/g) ?? []).length

/** Lines worth keeping: without empty ones and the dotted or drawn lines of a form. */
export function linesOf(text) {
  return text
    .split(/\n/)
    .map((l) => l.replace(/_{3,}|\.{4,}|(?:\. ){4,}/g, ' ').replace(/\s+/g, ' ').trim())
    .filter((l) => /[\p{L}\p{N}]/u.test(l))
    .flatMap((l) => (count(l) > LONG_LINE ? sentences(l) : [l]))
}

function sentences(line) {
  const out = []
  for (const s of line.split(/(?<=[.!?;:]["”’)]?)\s+/)) {
    if (out.length && count(out.at(-1)) + count(s) <= LONG_LINE) out[out.length - 1] += ` ${s}`
    else out.push(s)
  }
  // Without a single stop in it: by its words.
  return out.flatMap((s) => (count(s) > WORDS ? (s.match(new RegExp(`(?:\\S+\\s*){1,${LONG_LINE}}`, 'g')) ?? []).map((x) => x.trim()) : [s]))
}

/** pages: [{ page, text }] → [{ page, text }]. page is null for a kind of file that has none. */
export function passagesOf(pages) {
  const out = []
  for (const { page, text } of pages) {
    let lines = []
    let words = 0
    let fresh = 0 // words that no piece has yet
    let first = true
    const put = () => {
      out.push({ page, text: lines.join('\n') })
      first = false
      fresh = 0
    }
    for (const line of linesOf(text)) {
      const n = count(line)
      lines.push(line)
      words += n
      fresh += n
      if (words < WORDS) continue
      put()
      const last = lines.slice(-AGAIN)
      lines = count(last.join(' ')) < WORDS / 2 ? last : []
      words = count(lines.join(' '))
    }
    if (fresh && (first || fresh > TOO_FEW)) put()
    else if (fresh && !first) out[out.length - 1].text += `\n${lines.slice(-Math.max(1, lines.length - AGAIN)).join('\n')}`
  }
  return out
}
