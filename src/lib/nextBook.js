// What to read next (Step 282): the waiting books in order of how well they fit what you have been reading, with the
// reasons in words. It is worked out on the device, from the books alone: the series you are in, the genres and length
// of your last ten books, and the authors you go back to. Stars only count a little, as most books here have five.

import { fromDateKey } from './dates'

const LAST = 10 // "your last ten books"
const SHORT = 260 // pages
const TINY = 50 // a single short story isn't a short book
const WEIGHTS = { series: 3, genre: 2.2, author: 0.6, size: 0.5 }

export const NEXT_WAYS = [
  { id: 'best', label: 'Best match' },
  { id: 'short', label: 'Something short' },
  { id: 'change', label: 'A change' },
  { id: 'longest', label: 'Waiting longest' },
]

const plain = (s) => (s ?? '').trim().toLowerCase()
const SERIES = /\(([^()#]*?),?\s*#\s*(\d+(?:\.\d+)?)[^()]*\)\s*$/

/** "Low Tide (Harbour Lights #2)" → { name: 'Harbour Lights', n: 2 }, or null. */
export function seriesOf(title) {
  const m = SERIES.exec(title ?? '')
  return m && m[1].trim() ? { name: m[1].trim(), n: Number(m[2]) } : null
}
/** The title without its "(Series, #2)". */
export const shortTitle = (title) => (seriesOf(title) ? title.replace(SERIES, '').trim() || title : title)

/** "MM Romance" → "MM romance": a genre inside a sentence. */
export const genreWords = (genre) => genre.split(' ').map((w) => (/^[A-Z]{2,3}$/.test(w) ? w : w.toLowerCase())).join(' ')

const seriesKey = (book) => {
  const s = seriesOf(book.title)
  return s ? `${plain(s.name).replace(/^the /, '')}|${plain(book.author)}` : null
}
const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length
const STARS = ['', 'one star', 'two stars', 'three stars', 'four stars', 'five stars']
const SMALL = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine']

/** What you have read, looked at once for every waiting book. */
function readerOf(items) {
  const done = items.filter((b) => b.status === 'finished').sort((a, b) => (a.finishedOn ?? '').localeCompare(b.finishedOn ?? ''))
  const last = done.slice(-LAST)
  const genres = new Map()
  for (const b of last) if (b.genre) genres.set(plain(b.genre), (genres.get(plain(b.genre)) ?? 0) + 1)
  const sizes = last.map((b) => b.pages).filter(Boolean)
  const main = [...genres].sort((a, b) => b[1] - a[1])[0]
  return { done, last, genres, main: main ? { name: main[0], n: main[1] } : null, usual: sizes.length >= 3 ? mean(sizes) : null, reading: items.filter((b) => b.status === 'reading') }
}

/** The books you could begin now: from each series only the next one, and nothing you said no to or that has no name yet. */
function startable(items) {
  const read = new Map() // the furthest you are in each series
  for (const b of items) {
    const key = b.status === 'want' ? null : seriesKey(b)
    if (key) read.set(key, Math.max(read.get(key) ?? 0, seriesOf(b.title).n))
  }
  const out = []
  const first = new Map()
  for (const b of items) {
    if (b.status !== 'want' || b.skip || /^untitled\b/i.test(b.title)) continue
    const key = seriesKey(b)
    if (!key) {
      out.push(b)
      continue
    }
    const { n } = seriesOf(b.title)
    const at = read.get(key) ?? 0
    // Ahead of where you are comes before what you passed over, and a whole number before a short story like #0.5.
    const rank = [n > at ? 0 : 1, at === 0 && n < 1 ? 1 : 0, n]
    const was = first.get(key)
    const d = was ? rank[0] - was.rank[0] || rank[1] - was.rank[1] || rank[2] - was.rank[2] : -1
    if (d < 0) first.set(key, { book: b, rank })
  }
  return [...out, ...[...first.values()].map((f) => f.book)]
}

/** One waiting book against what you have read: a score, and the reasons for (yes) and against (no). */
function weigh(book, me, items, way) {
  const yes = []
  const no = []
  let score = 0
  const s = seriesOf(book.title)
  const key = seriesKey(book)
  const inSeries = key ? me.done.filter((b) => seriesKey(b) === key).sort((a, b) => seriesOf(a.title).n - seriesOf(b.title).n) : []
  const before = inSeries.filter((b) => seriesOf(b.title).n < s.n)
  const open = key ? me.reading.find((b) => seriesKey(b) === key && seriesOf(b.title).n < s.n) : null

  if (before.length) {
    const stars = before.map((b) => b.rating).filter(Boolean)
    const liked = stars.length ? mean(stars) : 4.5
    const fresh = me.done.slice(-4).includes(before.at(-1)) ? 1.5 : 1
    if (liked >= 3) score += WEIGHTS.series * fresh * (liked / 5)
    const same = stars.length === before.length && stars.every((n) => n === stars[0])
    const it = `It’s book ${s.n} of ${s.name}.`
    if (before.length === 1) {
      const was = `book ${seriesOf(before[0].title).n}`
      if (liked >= 3) yes.push(stars.length ? `${it} You gave ${was} ${STARS[stars[0]]}.` : `${it} You’ve finished ${was}.`)
      else no.push(`${it} You gave ${was} ${STARS[stars[0]]}.`)
    } else {
      const words = SMALL[before.length] ?? before.length
      const line = same ? `${it} You gave the ${words} you’ve read before it ${STARS[stars[0]]} each.` : `${it} You’ve read ${words} of the books before it.`
      if (liked >= 3) yes.push(line)
      else no.push(line)
    }
  } else if (open) {
    score += WEIGHTS.series
    yes.push(`It comes after ${shortTitle(open.title)}, which you’re reading.`)
  } else if (s && s.n >= 2) {
    score -= 1
    no.push(`It’s book ${s.n} of ${s.name}, and you haven’t finished the ones before it.`)
  }

  if (s && !Number.isInteger(s.n)) score -= 0.8 // a short story between two books

  const author = plain(book.author)
  const theirs = author ? me.done.filter((b) => plain(b.author) === author) : []
  const others = theirs.filter((b) => !inSeries.includes(b))
  if (theirs.length) {
    const liked = mean(theirs.map((b) => b.rating ?? 4.5)) / 5
    score += WEIGHTS.author * Math.min(1, Math.log2(1 + theirs.length) / 3) * liked
    if (others.length === 1 && others[0].rating >= 4) yes.push(`You${before.length ? ' also' : ''} gave this author’s ${shortTitle(others[0].title)} ${STARS[others[0].rating]}.`)
    else if (others.length) yes.push(`You’ve finished ${SMALL[theirs.length] ?? theirs.length} books by ${book.author}.`)
  } else if (author && !open && me.reading.some((b) => plain(b.author) === author)) {
    score += WEIGHTS.author * 0.4
    yes.push(`You’re reading another book by ${book.author}.`)
  }

  const g = book.genre ? me.genres.get(plain(book.genre)) ?? 0 : 0
  if (way === 'change') {
    if (me.main) yes.push(`${me.main.n} of your last ${me.last.length} books were ${genreWords(me.last.find((b) => plain(b.genre) === me.main.name).genre)}. This is ${genreWords(book.genre)}.`)
  } else if (g) {
    score += WEIGHTS.genre * (g / me.last.length)
    if (g >= 3) yes.push(`${g} of your last ${me.last.length} books were ${genreWords(book.genre)}.`)
  }

  if (book.pages) {
    if (way === 'short') yes.push(`It’s short: ${book.pages} pages.`)
    if (me.usual) {
      score += WEIGHTS.size * Math.exp(-Math.abs(Math.log(book.pages / me.usual)))
      const usual = Math.round(me.usual / 10) * 10
      if (book.pages > 400 && book.pages > me.usual * 1.4) no.push(`It’s long: ${book.pages.toLocaleString('en-US')} pages. Your recent books run about ${usual}.`)
      else if (way !== 'short' && yes.length < 3 && Math.abs(book.pages / me.usual - 1) <= 0.25) yes.push(`At ${book.pages} pages, it’s about your usual length.`)
    }
  }

  const since = book.createdAt?.slice(0, 10)
  if (since > '1971' && (way === 'longest' || !yes.length)) yes.unshift(`It’s been on your list since ${fromDateKey(since).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}.`)
  if (s && !before.length && !open && s.n <= 1 && yes.length < 3) {
    const more = items.filter((b) => b !== book && b.status === 'want' && seriesKey(b) === key).length
    if (more) yes.push(`It starts ${s.name}, with ${more} more on your list.`)
  }
  return { book, score, yes: yes.slice(0, 3), no: no.slice(0, 1) }
}

const older = (a, b) => (a.book.createdAt ?? '').localeCompare(b.book.createdAt ?? '') || a.book.title.localeCompare(b.book.title)

/**
 * The waiting books for one way of choosing, best first: { list: [{ book, score, yes, no }], why }. When the list is
 * empty, `why` says what is missing: 'none' (nothing waits), 'passed' (you said no to every one), 'pages' or 'genres' (no waiting book has them), 'fit' (none is like that).
 */
export function nextBooks(items, way = 'best') {
  const me = readerOf(items)
  const all = startable(items)
  let pool = all
  let why = items.some((b) => b.status === 'want') ? 'passed' : 'none'
  if (all.length && way === 'short') {
    pool = all.filter((b) => b.pages && b.pages >= TINY && b.pages <= SHORT)
    why = all.some((b) => b.pages) ? 'fit' : 'pages'
  } else if (all.length && way === 'change') {
    // The genres you keep reading are out; one book of a kind among your last ten isn't a habit.
    pool = all.filter((b) => b.genre && (me.genres.get(plain(b.genre)) ?? 0) < 2)
    why = all.some((b) => b.genre) && me.main ? 'fit' : 'genres'
    if (!me.main) pool = []
  }
  const list = pool.map((b) => weigh(b, me, items, way))
  list.sort(way === 'longest' ? older : (a, b) => b.score - a.score || older(a, b))
  return { list, why: list.length ? '' : why }
}

/** Three others to stand beside a pick: the next best, then a short one and a change when choosing the best match. */
export function besides(items, way, picked) {
  const taken = new Set([picked])
  const out = []
  const add = (x) => {
    if (!x || taken.has(x.book.id) || out.length === 3) return
    taken.add(x.book.id)
    out.push(x)
  }
  const { list } = nextBooks(items, way)
  const free = (l) => l.find((x) => !taken.has(x.book.id))
  add(free(list))
  if (way === 'best') for (const other of ['short', 'change']) add(free(nextBooks(items, other).list))
  for (const x of list) add(x)
  return out
}
