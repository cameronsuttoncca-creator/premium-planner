// Step 247: nothing scrolls in the Heirloom. Every opening is made to fit its two pages, in this order:
//  1. a page a little too long is drawn a little smaller;
//  2. the last small papers of a page are folded into sticky notes at its foot, which open over the page;
//  3. what is still too long goes on overleaf (lib/pageBreaks.js decides where it is cut).
// The app's own elements are only measured and marked, never moved: a leaf is the same page slid up and trimmed.
// So everything typed stays, and taking the marks off (`unfit`) gives the page back as it was.

import { leafAt, leafEdges, pageBreaks } from './pageBreaks'

const SMALLER = [0.97, 0.94, 0.91] // no smaller than this: the words have to stay easy to read
const FOOT = 50 // the strip along the bottom with the corners, the page's number and the sticky notes
const MOST_NOTES = 3
const MOST_FOLDED = 0.55 // of the page: when more than this would be folded away, it goes on overleaf instead
const AROUND = 40 // shadows, tape and paper clips may stick out this far past a page's sides

/** Stay at the top of every leaf: the title and its buttons. */
const PINNED = '.page-head, .jb-tools, .pj-back, .view-header'
/** One drawing, though it has many parts. */
const WHOLE = 'svg, canvas, img, .month-grid, .fc-grid, [data-whole]'
/** Fits by itself, or is laid across both pages on purpose. */
const LEAVE_ALONE = '.jb-binder, .jb-sheet, [data-fits]'
/** Has a small run of its own inside a page: the day beside the month. */
const INNER = '.day-panel, .fc-next'
const TITLE = 'h2, h3, h4, .card-title, .nw-card-title'

const px = (n) => `${Math.round(n * 100) / 100}px`

/** Browsers disagree on what a zoomed element's place is counted in. 1, or what to multiply it by. */
let honest = null
function zoomCounts() {
  if (honest === null) {
    const el = document.createElement('div')
    el.style.cssText = 'position:absolute;visibility:hidden;width:10px;height:1px;zoom:2'
    document.body.append(el)
    honest = el.getBoundingClientRect().width > 15
    el.remove()
  }
  return honest
}

/** What is marked on the page now, to take off again. */
let marks = []
let shrunk = null
let slid = {} // the pages that go on overleaf: { left: { tops, leaf, start, els } }
const style = (el, name, value) => {
  el.style.setProperty(name, value)
  marks.push(() => el.style.removeProperty(name))
}
export function unfit() {
  for (const undo of marks.splice(0)) undo()
  shrunk = null
}

/** Folded papers are popovers, so the browser lays the open one over everything and closes it with Escape or a press outside. */
const canFold = () => typeof HTMLElement !== 'undefined' && 'popover' in HTMLElement.prototype
export const openPaper = () => document.querySelector('.in-book > .main [data-folded]:popover-open')
export const closePaper = () => canFold() && openPaper()?.hidePopover()

/** Lay a folded paper over its page. */
export function unfold(el) {
  if (!el?.isConnected || !el.hasAttribute('data-folded') || el.matches(':popover-open')) return
  el.showPopover()
}

function fold(el, label, side) {
  const { width } = el.getBoundingClientRect()
  const looks = getComputedStyle(el)
  el.setAttribute('data-folded', side)
  // A part written straight on the page gets a paper of its own when it is opened.
  el.toggleAttribute('data-bare', looks.backgroundImage === 'none' && /^rgba\(.*, 0\)$|^transparent$/.test(looks.backgroundColor))
  el.style.setProperty('--paper-width', px(width))
  el.popover = 'auto'
  marks.push(() => {
    el.removeAttribute('data-folded')
    el.removeAttribute('data-bare')
    el.removeAttribute('popover')
    el.style.removeProperty('--paper-width')
  })
  return { el, label, side }
}

/** Lay `main`'s pages on their leaves. `at` is the leaf each one is open at: { left, right, inner }. Returns what there is to turn to. */
export function fitPages(main, at) {
  unfit()
  slid = {}
  main.scrollTop = 0
  const none = { counts: { left: 1, right: 1 }, notes: [], more: {}, inner: [] }
  const frame = main.getBoundingClientRect()
  if (!frame.width || !frame.height) return none
  const middle = frame.left + frame.width / 2
  let zoom = 1
  const box = (el) => {
    const r = el.getBoundingClientRect()
    const k = zoom !== 1 && !zoomCounts() ? zoom : 1
    return { top: r.top * k - frame.top, bottom: r.bottom * k - frame.top, left: r.left * k, right: r.right * k, width: r.width * k, height: r.height * k }
  }
  const shows = (el) => {
    // (`.visually-hidden`: a chart's table for screen readers is as tall as its rows, though nothing of it is seen.)
    if (el.nodeType !== 1 || el.hasAttribute('data-folded') || el.matches('.visually-hidden')) return false
    const r = el.getBoundingClientRect()
    return r.width > 1 && r.height > 1 && getComputedStyle(el).visibility !== 'hidden'
  }
  const loose = (el) => getComputedStyle(el).display === 'contents'
  const drawnOn = (el) => el.getAttribute('aria-hidden') === 'true' && ['absolute', 'fixed'].includes(getComputedStyle(el).position)

  // ---------- Which papers are on which page ----------
  const pages = { left: [], right: [] }
  let under = [] // papers that lie across both pages with others on them
  let across = false // something lies across both pages, so they turn together
  let pinned = { left: 0, right: 0 }
  const views = [...main.children].filter((el) => el.matches('.view, .hb-spread'))
  const sort = (el) => {
    if (loose(el)) return [...el.children].forEach(sort)
    if (!shows(el) || el.matches('.modal-backdrop') || drawnOn(el)) return
    const b = box(el)
    const isLeft = b.right < middle + 34
    const isRight = b.left > middle - 34
    if (el.matches(PINNED)) {
      if (!isRight) pinned.left = Math.max(pinned.left, b.bottom)
      if (!isLeft) pinned.right = Math.max(pinned.right, b.bottom)
      return
    }
    if (isLeft) pages.left.push(el)
    else if (isRight) pages.right.push(el)
    else if (el.children.length && !el.matches('table, form, p, ul:not(:has(> li > *))') && !el.matches(WHOLE) && !el.hasAttribute('data-across')) {
      under.push(el)
      ;[...el.children].forEach(sort)
    }
    else {
      across = true
      pages.left.push(el)
    }
  }
  const alone = main.querySelector(LEAVE_ALONE)
  const layOut = () => {
    pages.left = []
    pages.right = []
    under = []
    across = false
    pinned = { left: 0, right: 0 }
    views.forEach((v) => [...v.children].forEach(sort))
    if (across) {
      pages.left = [...pages.left, ...pages.right]
      pages.right = []
    }
  }

  // ---------- What may not be cut ----------
  const partsOf = (els, most) => {
    const parts = []
    parts.cards = []
    const go = (el) => {
      if (loose(el)) return [...el.children].forEach(go)
      if (!shows(el) || drawnOn(el) || el.matches('.modal-backdrop')) return
      const b = box(el)
      const inside = el.matches(WHOLE) || el.matches('[data-together]') ? [] : [...el.children].filter((c) => loose(c) || (shows(c) && !drawnOn(c)))
      if (b.height <= most || !inside.length) parts.push({ top: b.top, bottom: b.bottom, heading: b.height < 90 && (el.matches(`h1, thead, .section-title, ${TITLE}`) || Boolean(el.matches('header'))) })
      else {
        parts.cards.push({ top: b.top, bottom: b.bottom })
        inside.forEach(go)
      }
    }
    els.forEach(go)
    return parts
  }
  const measure = (side) => {
    const els = pages[side]
    const room0 = frame.height - FOOT
    const parts = partsOf(els, room0 * 0.2)
    if (!parts.length) return { side, els, parts, start: 0, room: room0, over: 0 }
    const start = Math.max(Math.min(...parts.map((p) => p.top)), 0)
    const end = Math.max(...parts.map((p) => p.bottom))
    return { side, els, parts, start, room: room0 - start, over: end - room0 }
  }
  const both = () => {
    layOut()
    return [measure('left'), measure('right')]
  }

  if (alone) return { ...none, inner: fitInner(main, at, box, partsOf) }

  // ---------- 1. A little smaller ----------
  let columns = both()
  const shrink = () => {
    const worst = Math.max(...columns.map((c) => c.over / Math.max(c.room, 1)))
    if (worst <= 0 || worst > 0.36) return
    for (const size of SMALLER) {
      zoom = size
      for (const v of views) v.style.setProperty('zoom', size)
      columns = both()
      if (columns.every((c) => c.over <= 0)) return void marks.push(() => views.forEach((v) => v.style.removeProperty('zoom')))
    }
    zoom = 1
    for (const v of views) v.style.removeProperty('zoom')
    columns = both()
  }
  // (`data-notes-first`: a page that is made to fit as it is; only what comes and goes on it is folded.)
  if (!main.querySelector('[data-notes-first]')) shrink()

  // ---------- 2. Sticky notes ----------
  const notes = []
  if (canFold() && !across)
    for (const side of ['left', 'right']) {
      const { over, room } = columns.find((c) => c.side === side)
      if (over <= 0) continue
      const open = (el) => (loose(el) || el.matches('[data-papers]') ? [...el.children].flatMap(open) : [el])
      let papers = pages[side].flatMap(open)
      while (papers.length === 1 && !papers[0].matches('[data-paper], .bl-card, .dash-card')) papers = [...papers[0].children].flatMap(open).filter((c) => shows(c) && !drawnOn(c))
      const low = papers
        .slice(1)
        .map((el) => ({ el, b: box(el), label: labelOf(el) }))
        .filter((p) => p.label && !p.el.matches('[data-stays]') && p.b.height > 40 && p.b.height < room * MOST_FOLDED)
        .sort((a, b) => b.b.bottom - a.b.bottom)
        .slice(0, 7)
      const tried = (set) => {
        const from = marks.length
        const mine = set.map((p) => fold(p.el, p.label, side))
        const does = measure(side).over <= 0
        if (!does) for (const undo of marks.splice(from)) undo()
        return does ? mine : null
      }
      const tall = (set) => Math.max(...set.map((p) => p.b.bottom)) - Math.min(...set.map((p) => p.b.top))
      // The last paper if that is enough, else the one before it, …; else two, else three.
      const sets = [low.map((p) => [p]), low.flatMap((p, i) => low.slice(i + 1).map((q) => [q, p]))].map((some) => some.filter((set) => tall(set) < room * MOST_FOLDED))
      const three = low.slice(0, MOST_NOTES).reverse()
      const order = [...sets.flat(), ...(three.length === MOST_NOTES && tall(three) < room * MOST_FOLDED ? [three] : [])]
      for (const set of order) {
        const mine = tried([...set].sort((x, y) => papers.indexOf(x.el) - papers.indexOf(y.el)))
        if (!mine) continue
        notes.push(...mine)
        break
      }
    }
  if (notes.length) {
    columns = both()
    if (zoom === 1) shrink()
  }
  shrunk = zoom

  // ---------- 3. Overleaf ----------
  const counts = { left: 1, right: 1 }
  const more = {}
  const slides = {}
  for (const c of columns) {
    if (c.over <= 0 || !c.parts.length) continue
    const tops = pageBreaks(c.parts, c.start, c.room, c.parts.cards)
    const edges = leafEdges(c.parts, tops, c.room, c.parts.cards)
    counts[c.side] = tops.length
    const leaf = Math.min(at[c.side] ?? 0, tops.length - 1)
    slides[c.side] = { side: c.side, edge: edges[leaf], tops, leaf, start: c.start, els: c.els }
    if (leaf < tops.length - 1) more[c.side] = titleIn(c.els, box, tops[leaf + 1], tops[leaf + 2] ?? Infinity)
    trim(c.els, box, tops[leaf], edges[leaf], c.start, zoom)
  }
  slid = slides
  // A paper across both pages goes, a half at a time, with what lies on it.
  if (Object.keys(slides).length)
    for (const el of across ? [] : under) {
      const b = box(el)
      const gone = ({ side, edge }) => side && (b.bottom <= edge.from + 1 || (edge.to !== null && b.top >= edge.to - 1))
      const [l, r] = ['left', 'right'].map((side) => gone(slides[side] ?? {}))
      if (l || r) style(el, 'clip-path', l && r ? 'inset(100%)' : `inset(-${AROUND}px ${r ? '50%' : `-${AROUND}px`} -${AROUND}px ${l ? '50%' : `-${AROUND}px`})`)
    }
  return { counts, notes, more, inner: [], across }
}

/** Show the part of these papers between the edges `from` and `to` (null: to their end), slid so that `top` is at `start`. */
function trim(els, box, top, { from, to }, start, zoom) {
  const cut = els.map((el) => ({ el, b: box(el) }))
  for (const { el, b } of cut) {
    const over = b.top < from - 1 ? px((from - b.top) / zoom) : `-${AROUND}px`
    const bottom = to !== null && b.bottom > to ? px((b.bottom - to) / zoom) : `-${AROUND}px`
    if (top !== start) style(el, 'translate', `0 ${px((start - top) / zoom)}`)
    style(el, 'clip-path', b.bottom <= from + 1 || (to !== null && b.top >= to - 1) ? 'inset(100%)' : `inset(${over} -${AROUND}px ${bottom})`)
  }
}

/** The day beside the month carries on on a small leaf of its own, turned by the note at its foot. */
function fitInner(main, at, box, partsOf) {
  return [...main.querySelectorAll(INNER)].flatMap((el, i) => {
    el.scrollTop = 0
    const b = box(el)
    const kids = [...el.children]
    const parts = partsOf(kids, b.height * 0.2)
    const start = Math.min(...parts.map((p) => p.top))
    const end = Math.max(...parts.map((p) => p.bottom))
    if (!parts.length || end <= b.bottom + 1) return []
    const tops = pageBreaks(parts, start, b.bottom - start - 34)
    const leaf = Math.min(at.inner?.[i] ?? 0, tops.length - 1)
    trim(kids, box, tops[leaf], { from: leaf ? tops[leaf] : -Infinity, to: tops[leaf + 1] ?? null }, start, 1)
    return [{ i, leaf, count: tops.length, style: { left: b.left, top: b.bottom - 32, width: b.width } }]
  })
}

/** A title's own words, without the count or the date some of them carry behind them. */
function wordsOf(title) {
  if (!title) return ''
  if (title.children.length === 0 || !title.firstChild) return title.textContent
  const walk = document.createTreeWalker(title, NodeFilter.SHOW_TEXT)
  while (walk.nextNode()) if (walk.currentNode.data.trim()) return walk.currentNode.data
  return ''
}

/** What a folded paper's note says: its own title. */
function labelOf(el) {
  const words = (el.dataset.note || wordsOf(el.querySelector(TITLE)) || el.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim()
  return words.length > 26 ? `${words.slice(0, 24).trim()}…` : words
}

/** The first title on the next leaf, so the note can say what is overleaf. */
function titleIn(els, box, from, to) {
  for (const el of els)
    for (const t of el.querySelectorAll(TITLE)) {
      const b = box(t)
      if (b.height > 1 && b.top >= from - 1 && b.top < to && b.top < from + 60) return wordsOf(t).replace(/\s+/g, ' ').trim()
    }
  return ''
}

/** Where something is in the book now: on a folded paper, or on another leaf: { paper } or { side, leaf }; null when it shows. */
export function whereIs(el) {
  const paper = el.closest?.('[data-folded]')
  if (paper) return paper.matches(':popover-open') ? null : { paper }
  for (const [side, s] of Object.entries(slid)) {
    if (!s.els.some((p) => p.contains(el))) continue
    const main = el.closest('.main')
    const k = shrunk && shrunk !== 1 && !zoomCounts() ? shrunk : 1
    const y = el.getBoundingClientRect().top * k - main.getBoundingClientRect().top + main.scrollTop - s.start + s.tops[s.leaf]
    const leaf = leafAt(s.tops, y)
    return leaf === s.leaf ? null : { side, leaf }
  }
  return null
}

/** Another page within the page (a recipe, a book, a trip's plan): start at its top. */
export function toPageTop() {
  const main = document.querySelector('.main')
  main?.scrollTo?.(0, 0)
  main?.dispatchEvent(new CustomEvent('book:top'))
}

/** Bring something on the page into sight: in the book by turning to it, anywhere else by scrolling. */
export function bringIntoView(el, options) {
  if (!el) return
  if (el.closest('.in-book > .main')) el.dispatchEvent(new CustomEvent('book:show', { bubbles: true }))
  else el.scrollIntoView?.(options)
}
