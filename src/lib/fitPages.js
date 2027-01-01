// Step 247: nothing scrolls in the Heirloom. Step 250: and every page is one opening. A page too long for its paper is
// made to fit, in this order:
//  1. it is drawn a little smaller;
//  2. its long lists show only their first rows, with a sticky note that opens the whole list (`shorten`);
//  3. the last small papers of a page are folded into sticky notes at its foot, which open over the page;
//  4. what is still too long shows as much as fits, and opens the same way.
// Only the pages in LEAVES (lib/book.js) carry on overleaf instead (lib/pageBreaks.js decides where they are cut).
// The app's own elements are only measured and marked, never moved, so everything typed stays, and taking the marks
// off (`unfit`) gives the page back as it was.

import { leafAt, leafEdges, pageBreaks } from './pageBreaks'
import { claimMore, listsIn, markRest, openFolded, openList } from './shortLists'

const SMALLER = [0.97, 0.94, 0.91] // no smaller than this: the words have to stay easy to read
const SMALLEST = [0.88, 0.84, 0.8, 0.76, 0.72]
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
export const openPaper = () => document.querySelector('.in-book > .main :is([data-folded], [data-list]):popover-open')
export const closePaper = () => canFold() && openPaper()?.hidePopover()

/** Lay a folded paper over its page. */
export function unfold(el) {
  if (!el?.isConnected || el.matches(':popover-open')) return
  if (el.hasAttribute('data-list')) openList(el)
  else if (el.hasAttribute('data-folded')) openFolded(el)
}

function fold(el, label, side) {
  const { width } = el.getBoundingClientRect()
  el.setAttribute('data-folded', side)
  // Opened, it is written on notebook paper like every note, unless it is a thing itself (an envelope, a boarding pass).
  el.toggleAttribute('data-bare', !el.matches('[data-thing]'))
  el.style.setProperty('--paper-width', px(width))
  el.style.setProperty('--paper-margin', getComputedStyle(el).paddingLeft) // tick boxes may be in the margin
  el.popover = 'auto'
  const undo = () => {
    el.removeAttribute('data-folded')
    el.removeAttribute('data-bare')
    el.removeAttribute('popover')
    el.style.removeProperty('--paper-width')
    el.style.removeProperty('--paper-margin')
  }
  marks.push(undo)
  return { el, label, side, undo }
}

/**
 * Make `main`'s two pages fit. `at` is the leaf each one is open at: { left, right }, for the pages with `leaves`.
 * Returns the sticky notes there are, on lists (`cuts`) and at the foot of a page (`notes`), and what there is to turn to.
 */
export function fitPages(main, at, leaves = false) {
  unfit()
  slid = {}
  main.scrollTop = 0
  const none = { counts: { left: 1, right: 1 }, notes: [], more: {}, cuts: [] }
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
    // (What is folded away in a closed `details` still has a size.)
    return r.width > 1 && r.height > 1 && getComputedStyle(el).visibility !== 'hidden' && (el.checkVisibility?.() ?? true)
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
    // (A shortened list's paper ends where its note is stuck.)
    const short = els.flatMap((el) => [...(el.matches('[data-short]') ? [el] : []), ...el.querySelectorAll('[data-short]')]).filter(shows)
    const end = Math.max(...parts.map((p) => p.bottom), ...short.map((el) => box(el).bottom + 18))
    return { side, els, parts, start, room: room0 - start, over: end - room0 }
  }
  const both = () => {
    layOut()
    return [measure('left'), measure('right')]
  }

  const help = { box, shows, loose, drawnOn }
  if (alone) return { ...none, cuts: canFold() ? fitInner(main, partsOf, help) : [] }

  // What is on a note whatever the page looks like, so it is always in the same place: `data-foot`.
  const always = canFold() && !leaves ? [...main.querySelectorAll('[data-foot]')].filter(shows).map((el) => fold(el, labelOf(el), box(el).left < middle - 34 ? 'left' : 'right')) : []

  // ---------- 1. A little smaller ----------
  shareOut(main, box, frame, (size) => {
    zoom = size
    for (const v of views) size === 1 ? v.style.removeProperty('zoom') : v.style.setProperty('zoom', size)
  })
  let columns = both()
  // (`data-one-size`: what is on one page is picked on the other. Only that other one, named here, says how big the
  // pages are drawn, or everything would change size with every pick.)
  const oneSize = main.querySelector('[data-one-size]')?.dataset.oneSize
  const forSize = () => (oneSize ? columns.filter((c) => c.side === oneSize) : columns)
  const flows = main.querySelector('[data-flow]') !== null
  const shrink = () => {
    const worst = Math.max(...forSize().map((c) => c.over / Math.max(c.room, 1)))
    if (worst <= 0 || (worst > 0.36 && !flows)) return
    for (const size of SMALLER) {
      zoom = size
      for (const v of views) v.style.setProperty('zoom', size)
      columns = both()
      // (The more of a list over two pages shows, the better: it stays small even when its end goes on a note.)
      if (forSize().every((c) => c.over <= 0) || (flows && size === SMALLER.at(-1))) {
        marks.push(() => views.forEach((v) => v.style.removeProperty('zoom')))
        // (The page's own color goes on to its foot. The trip plan, whose two pages have their own, asks for the size.)
        for (const v of views) style(v, '--drawn-at', size)
        if (flows) for (const v of views) (style(v, 'min-height', px(frame.height / size)), style(v, 'align-content', 'start'))
        return
      }
    }
    zoom = 1
    for (const v of views) v.style.removeProperty('zoom')
    columns = both()
  }
  // (`data-notes-first`: a page that is made to fit as it is; only what comes and goes on it is folded.)
  if (!main.querySelector('[data-notes-first]')) shrink()

  // ---------- 2. Short lists, and sticky notes ----------
  const notes = []
  const cuts = []
  const sides = across ? ['left'] : ['left', 'right']
  const over = (side) => measure(side).over
  // A row of a list goes with its list, not by itself.
  const mayFold = (el, lists) => !el.matches('button, a') && !el.closest('[data-stays]') && !lists.some((l) => l.rows.includes(el))
  const foldLow = (side, lists = []) => {
    const { over: long, room } = measure(side)
    if (long <= 0) return
    const low = papersOf(side)
      .slice(1)
      .map((el) => ({ el, b: box(el), label: labelOf(el) }))
      // A long list is what its page is for: it is shortened, not put away.
      .filter((p) => p.label && mayFold(p.el, lists) && p.b.height > 40 && p.b.height < room * MOST_FOLDED && !(p.b.height > room * 0.3 && lists.some((l) => p.el.contains(l.paper))))
      .sort((a, b) => b.b.bottom - a.b.bottom)
      .slice(0, 7)
    const tried = (set) => {
      const from = marks.length
      const mine = set.map((p) => fold(p.el, p.label, sideOf(p.b, side)))
      const does = over(side) <= 0
      if (!does) for (const undo of marks.splice(from)) undo()
      return does ? mine : null
    }
    const tall = (set) => Math.max(...set.map((p) => p.b.bottom)) - Math.min(...set.map((p) => p.b.top))
    // The last paper if that is enough, else the one before it, …; else two, else three.
    const sets = [low.map((p) => [p]), low.flatMap((p, i) => low.slice(i + 1).map((q) => [q, p]))].map((some) => some.filter((set) => tall(set) < room * MOST_FOLDED))
    const three = low.slice(0, MOST_NOTES).reverse()
    const order = [...sets.flat(), ...(three.length === MOST_NOTES && tall(three) < room * MOST_FOLDED ? [three] : [])]
    for (const set of order) {
      const mine = tried([...set].sort((x, y) => (x.el.compareDocumentPosition(y.el) & 4 ? -1 : 1)))
      if (mine) return void notes.push(...mine)
    }
  }
  // One paper after another, from the foot up, until the page fits.
  const foldAll = (side, lists) => {
    const low = papersOf(side)
      .slice(1)
      .map((el) => ({ el, b: box(el), label: labelOf(el) }))
      .filter((p) => p.label && mayFold(p.el, lists))
      .sort((a, b) => b.b.bottom - a.b.bottom)
    for (const p of low) {
      const long = over(side)
      if (long <= 0 || notes.length >= 8) return
      const from = marks.length
      const mine = fold(p.el, p.label, sideOf(p.b, side))
      if (over(side) < long - 1) notes.push(mine)
      else for (const undo of marks.splice(from)) undo()
    }
  }
  const sideOf = (b, side) => (across ? ((b.left + b.right) / 2 < middle ? 'left' : 'right') : side)
  const papersOf = (side) => {
    // (A whole page is never put on a note: only the papers on it.)
    const open = (el) => (loose(el) || el.matches('[data-papers], .jm-page, .jh-page, .js-left, .js-right') ? [...el.children].flatMap(open) : [el])
    let papers = pages[side].flatMap(open).filter((c) => shows(c) && !drawnOn(c))
    while (papers.length === 1 && !papers[0].matches('[data-paper], .bl-card, .dash-card')) {
      const within = [...papers[0].children].flatMap(open).filter((c) => shows(c) && !drawnOn(c))
      if (!within.length) break
      papers = within
    }
    return papers
  }
  const undoable = (undo) => marks.push(undo)
  if (canFold() && !leaves) {
    const all = Object.fromEntries(sides.map((side) => [side, listsIn(pages[side], help)]))
    for (const l of claimMore(sides.flatMap((side) => all[side]), main)) {
      undoable(markRest(l))
      l.show(l.rows.length)
    }
    const worst = () => Math.max(...sides.map(over))
    const cut = (least) => {
      for (const side of sides) shorten(all[side], () => over(side), least, undoable)
      // Two papers in one row across the fold: the row only gets shorter once both have.
      if (!across && !oneSize && worst() > 0) shorten([...all.left, ...all.right], worst, least, undoable)
    }
    const first = main.querySelector('[data-fold-first]') !== null // its small papers before any of its rows
    if (first) for (const side of sides) foldAll(side, all[side])
    cut(4)
    for (const side of sides) foldLow(side, all[side])
    cut(2)
    for (const side of sides) foldAll(side, all[side])
    cut(1)
    for (const side of sides)
      for (const how of [{ stays: false }, { blocks: true }]) {
        if (over(side) <= 0) break
        // Then the lists whose every row was to stay, and then whatever else is on a paper.
        const more = listsIn(pages[side], help, how).filter((x) => how.blocks || x.rows.some((row) => row.matches('[data-stays]')))
        shorten(more, () => over(side), 1, undoable)
        all[side].push(...more)
      }
    // A small window, and nothing left to put on a note: smaller still, rather than another leaf.
    const long = oneSize ? over(oneSize) : worst()
    if (long > 0) {
      const was = zoom
      const to = (size) => {
        zoom = size
        for (const v of views) v.style.setProperty('zoom', size)
        // (The page's own color goes on to its foot.)
        for (const v of views) if (views.length === 1) (v.style.setProperty('min-height', px(frame.height / size)), v.style.setProperty('align-content', 'start'))
      }
      if (![...SMALLER, ...SMALLEST].some((size) => (to(size), (oneSize ? over(oneSize) : worst()) <= 0)) && worst() > long / 2) {
        to(was) // it is as tall as the window whatever its size
        for (const v of views) (v.style.removeProperty('min-height'), v.style.removeProperty('align-content'))
        if (was === 1) for (const v of views) v.style.removeProperty('zoom')
      }
      marks.push(() => views.forEach((v) => (v.style.removeProperty('zoom'), v.style.removeProperty('min-height'), v.style.removeProperty('align-content'))))
    }
    // Whatever there turned out to be room for comes back: a few rows, the papers, then more rows.
    const lists = sides.flatMap((side) => all[side])
    lengthen(lists.filter((l) => l.blocks), worst)
    lengthen(lists.filter((l) => !l.blocks), worst, first ? Infinity : 4)
    for (const n of [...notes].reverse()) {
      n.undo()
      if (worst() <= 0) notes.splice(notes.indexOf(n), 1)
      else Object.assign(n, fold(n.el, n.label, n.side))
    }
    lengthen(lists.filter((l) => !l.blocks), worst)
    // (One note for a paper and what lies on it. A day that still shows says itself that there is more of it.)
    const noted = lists.filter((l) => l.hidden && !l.paper.closest('[data-folded]'))
    for (const l of noted) if (!cuts.some((c) => c.el === l.paper) && !noted.some((o) => o.paper !== l.paper && o.paper.contains(l.paper) && !(o.paper.matches('.jm-page') && !l.paper.hasAttribute('data-cut')))) cuts.push(noteFor(l, box))
    // Two that would be stuck on top of each other: the one on the paper that holds the other opens both.
    const doubled = (c) => cuts.some((o) => o !== c && o.el.contains(c.el) && Math.abs(o.style.top - c.style.top) < 44 && Math.abs(o.style.left - c.style.left) < 120)
    for (const c of cuts.filter(doubled)) cuts.splice(cuts.indexOf(c), 1)
  } else if (canFold() && !across) for (const side of sides) foldLow(side)
  // A list that ends at the foot of its page: its note goes above the ones there, not over them.
  for (const c of cuts) if ([...notes, ...always].some((n) => n.side === (c.style.left < middle + 20 ? 'left' : 'right'))) c.style.top = Math.min(c.style.top, Math.round(frame.height) - FOOT - 4)
  if (notes.length || cuts.length || zoom !== 1) {
    columns = both()
    if (zoom === 1 && leaves) shrink()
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
  return { counts, notes: [...notes, ...always], more, cuts, across }
}

let asked = { about: '', shares: new Set() }
/**
 * `data-flow`: one list that goes on from the left page to the right one, a part of it on each (the timeline). Says how
 * many of its rows the left page should have, so that nothing in the middle is ever on a note, only its end.
 */
function shareOut(main, box, frame, draw) {
  const [left, right] = main.querySelectorAll('[data-flow]')
  if (!right) return
  const foot = frame.height - FOOT - 22
  let at = 0
  for (const size of [1, ...SMALLER]) {
    draw(size)
    const rows = [...left.children, ...right.children].map((el) => box(el).height)
    const total = rows.reduce((sum, h) => sum + h, 0)
    const roomLeft = foot - box(left).top
    const roomRight = foot - box(right.closest('.jm-page')).top
    let used = 0
    at = 0
    // As much on the left as there is room for, but no more than half when all of it fits.
    while (at < rows.length && (at === 0 || (used + rows[at] <= roomLeft && !(total - used <= roomRight && used >= total - used)))) used += rows[at++]
    if (total - used <= roomRight) break
  }
  // Rather not in the middle of a category (`data-first`: a row with a heading over it): all of it goes on the right
  // page when there is room.
  const all = [...left.children, ...right.children]
  const heights = all.map((el) => box(el).height)
  let head = at
  while (head > 0 && head < all.length && !all[head].hasAttribute('data-first')) head--
  if (head > 0 && heights.slice(head).reduce((sum, h) => sum + h, 0) <= foot - box(right.closest('.jm-page')).top) at = head
  draw(1)
  // Each share is asked for once for the same rows on the same page: two that each lead to the other would go on for good.
  const about = [frame.width, frame.height, left.closest('.jm-spread').className, left.textContent.length + right.textContent.length].join()
  if (asked.about !== about) asked = { about, shares: new Set() }
  if (at === left.children.length || asked.shares.has(at)) return
  // (Not heard yet when the page has only just been put up: then it asks to be fitted again.)
  if (!left.dispatchEvent(new CustomEvent('book:flow', { detail: at, cancelable: true }))) asked.shares.add(at)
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

/**
 * Hide the last rows of these lists, the longest first, until `over()` is 0. Each keeps `least` rows. (Where two papers
 * lie side by side the page only gets shorter once both have; `lengthen` gives back what turned out not to matter.)
 */
function shorten(lists, over, least, undoable) {
  for (let i = 0; i < 60; i++) {
    const long = over()
    if (long <= 0) break
    const [list] = lists.filter((l) => l.showing() > Math.max(least, least > 1 ? l.least : 0)).sort((a, b) => b.tall() - a.tall())
    if (!list) break
    if (!list.marked) undoable(markRest(list))
    const n = list.showing()
    list.show(Math.max(least, least > 1 ? list.least : 0, n - Math.max(1, Math.floor(long / list.each() / 2))))
  }
}

/** Row after row where there is room for them after all, a row each in turn. */
function lengthen(lists, over, most = Infinity) {
  const before = Math.max(over(), 0) // a page that is too long all the same gets no longer
  const short = new Set(lists.filter((l) => l.hidden && l.showing() < most))
  for (let i = 0; i < 40 && short.size; i++)
    for (const list of short) {
      const n = list.showing()
      list.show(n + 1)
      if (over() > before) {
        list.show(n)
        short.delete(list)
      } else if (!list.hidden || list.showing() >= most) short.delete(list)
    }
}

/** The note on a short list: where it is stuck, and what it says. */
function noteFor(list, box) {
  const b = box(list.paper)
  const title = labelOf(list.paper) || list.title
  list.paper.dataset.list = title
  const label = list.says ?? (list.blocks || list.count < 1 || list.rest < 1 ? 'See the rest' : `${list.rest} more${list.of ? ` ${list.rest === 1 ? list.of.replace(/ies$/, 'y').replace(/s$/, '') : list.of}` : ''}`)
  return { el: list.paper, title, label, style: { left: Math.round(b.right), top: Math.round(b.bottom) } }
}

/** The day beside the month is a small page of its own. */
function fitInner(main, partsOf, help) {
  const { box } = help
  return [...main.querySelectorAll(INNER)].flatMap((el) => {
    el.scrollTop = 0
    const kids = [...el.children]
    const over = () => {
      const b = box(el)
      const parts = partsOf(kids, b.height * 0.2)
      return parts.length ? Math.max(...parts.map((p) => p.bottom)) - b.bottom + 4 : 0
    }
    if (over() <= 0) return []
    const lists = [...listsIn(kids, help), ...listsIn([el], help, { blocks: true })].map((l) => Object.assign(l, { paper: el }))
    const undoable = (undo) => marks.push(undo)
    shorten(lists.slice(0, -1), over, 1, undoable)
    shorten(lists.slice(-1), over, 1, undoable)
    lengthen(lists, over)
    const cut = lists.filter((l) => l.hidden)
    if (!cut.length) return []
    const count = cut.length === 1 && !cut[0].blocks && cut[0].count > 0
    const note = noteFor(cut[0], box)
    const rest = count && cut[0].rest
    const b = box(el)
    return [{ ...note, label: rest > 0 ? `${rest} more` : 'The rest of the day', style: { left: Math.round(b.right), top: Math.round(b.bottom) } }]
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
  const paper = el.closest?.('[data-folded]') ?? el.closest?.('[data-cut]')?.closest('[data-list]')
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
