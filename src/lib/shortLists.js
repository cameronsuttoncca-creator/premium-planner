// Step 250: long lists in the Heirloom. A page shows the first rows of a list, and the note on it opens the rest: the
// paper the list is on is lifted off the page and lies over it as one tall sticky note that scrolls. (Step 251: with
// only the rows that aren't on the page, which stays lying under it as it was.)

import { keepLying } from './pagePicture'
// Here: which lists a page has, how many of their rows show, and the lifting. lib/fitPages.js decides how many fit.

/** Drawn or filled in as one thing, or not a list at all. */
const NOT_ROWS = 'button, svg, canvas, img, form, figure, select, nav, thead, header, fieldset, [role="img"], .chart, .month-grid, .fc-grid, .af-grid, .af-cal, [class*="strip"], [data-whole], .visually-hidden'
const LISTS = 'ul, ol, tbody, dl, [data-rows]' // (`data-rows`: a list made of other parts)
/** A page's own paper, not one lying on it. */
const PAGE = '.main, .view, .jb-book > *, .jm-page, .jh-page, .js-left, .js-right'
/** The app's own way to a longer list, and how many more there are. */
const MORE = /^Show (?:all (\d+)|(\d+) more|more \((\d+) left\)|earlier|all$)/
/** … and back to the short one. */
const LESS = /^Show (?:fewer|last \d+)$/
const wordsOn = (button) => button.textContent.replace(/\s+/g, ' ').trim()
/** A row that is a heading for the ones under it. */
const HEADING = 'h2, h3, h4, .section-title, [class*="-group"]:is(tr, li), [data-heading]'

const kindOf = (el) => `${el.tagName} ${el.classList[0] ?? ''}`

/** Has a paper of its own: something is painted behind it. */
export function isPaper(el) {
  const looks = getComputedStyle(el)
  const clear = /^transparent$|^rgba\(.*, 0(\.[0-2]\d*)?\)$/.test(looks.backgroundColor)
  return !clear || looks.backgroundImage !== 'none' || looks.boxShadow !== 'none'
}

/**
 * The lists on these papers: [{ paper, count, showing(), show(n), … }]. All the lists on one paper are one list (the
 * weeks of the Agenda). With `blocks`, whatever a paper holds counts as its rows: for a paper that is too long without
 * having a list on it.
 */
export function listsIn(els, { shows, loose, drawnOn }, { blocks = false, stays = true } = {}) {
  const kidsOf = (el) => [...el.children].flatMap((c) => (loose(c) ? kidsOf(c) : shows(c) && !drawnOn(c) ? [c] : []))
  const found = new Map() // paper → { rows, holders }
  const paperOf = (el, root) => {
    for (let p = el; p; p = p.parentElement) {
      if (p.matches(PAGE)) break
      if (isPaper(p) && !p.matches(LISTS) && !p.matches('table')) return p
      if (p === root) break
    }
    // Written straight on the page: the part with its title, or else just the list.
    const part = el.closest('section, article, figure')
    if (part && root.contains(part) && part !== root) return part
    return el.matches('tbody') ? (el.parentElement.parentElement === root ? el.parentElement : el.parentElement.parentElement) : el
  }
  const add = (holder, rows, root) => {
    const paper = paperOf(holder, root)
    const list = found.get(paper) ?? { rows: [], holders: [] }
    list.rows.push(...rows)
    list.holders.push(holder)
    found.set(paper, list)
  }
  // (A page of days with its own words for a note: when every day may go on it, two of them are a list too.)
  const few = (el) => !stays && el.closest('[data-all]') !== null && !el.matches(LISTS)
  const go = (el, root) => {
    if (el.matches(NOT_ROWS)) return false
    const kids = kidsOf(el)
    let rows = []
    if (el.matches(LISTS)) rows = kids
    else {
      const kinds = Map.groupBy ? Map.groupBy(kids, kindOf) : kids.reduce((m, k) => m.set(kindOf(k), [...(m.get(kindOf(k)) ?? []), k]), new Map())
      rows = [...kinds.values()].sort((a, b) => b.length - a.length)[0] ?? []
      if (rows.length < (few(el) ? 2 : 4) || rows[0].matches('p, label, button, h2, h3')) rows = []
    }
    const [first, last] = [rows[0]?.getBoundingClientRect(), rows.at(-1)?.getBoundingClientRect()]
    // (A list of one or two rows counts with the others on its paper: the days of Done.)
    const down = rows.length > 0 && (el.matches(LISTS) || rows.length > 2 || few(el)) && (rows.length < 3 || last.top > first.top + 20)
    // Rows that are papers themselves (folders, cards) go one by one. Otherwise a list within the rows comes first.
    // (`data-stays`: every one of them stays in sight, a day of a trip, so each gets shorter instead.)
    if (down && isPaper(rows[0]) && !rows[0].matches(stays ? 'tr, td, [data-stays]' : 'tr, td')) return add(el, rows, root), true
    const deeper = kids.filter((k) => k.getBoundingClientRect().height > (el.matches(LISTS) ? 90 : 20)).map((k) => go(k, root))
    if (deeper.some(Boolean)) return true
    if (down) add(el, rows, root)
    return down
  }
  if (blocks) {
    const open = (el) => {
      const kids = kidsOf(el)
      return kids.length === 1 && !kids[0].matches(NOT_ROWS) ? open(kids[0]) : kids
    }
    const papers = els.flatMap((el) => (isPaper(el) ? [el] : kidsOf(el).length > 1 ? kidsOf(el) : [el]))
    for (const p of papers) if (open(p).length > 1 && !p.matches(NOT_ROWS) && !p.matches('[data-thing]')) found.set(p, { rows: open(p), holders: [] })
  } else for (const el of els) if (shows(el)) go(el, el)
  return [...found].filter(([, l]) => blocks || l.rows.length > 2 || (!stays && l.rows.length > 1 && l.holders.some(few))).map(([paper, { rows, holders }]) => shortList(paper, rows, holders, blocks))
}

function shortList(paper, rows, holders, blocks) {
  const isHead = rows.map((r) => r.matches(HEADING) || (r.matches('tr') && r.children.length === 1))
  const blank = rows.map((r) => r.getAttribute('aria-hidden') === 'true') // ruled for later: nothing is missed without them
  let n = rows.length
  const tops = rows.map((r) => r.getBoundingClientRect())
  const least = Math.max(0, ...holders.map((h) => Number(h.closest('[data-least]')?.dataset.least ?? 0)))
  // (A row that is a list itself, a string of moments, counts for what is on it.)
  const sizes = rows.map((r, i) => (isHead[i] || blank[i] ? 0 : r.matches('ul, ol') ? r.children.length : 1))
  const count = sizes.reduce((a, b) => a + b, 0)
  let more = null // the app's own button for a longer list: the note takes its place (`claimMore`)
  const parts = holders.length > 1 ? holders.map((h) => outermost(h, paper, holders)) : []
  return {
    paper,
    rows,
    blocks,
    title: '',
    marked: false,
    least,
    // 0: it isn't known, or the paper has more than one kind of list on it.
    get count() {
      const [, all, plus, left] = (more && wordsOn(more).match(MORE)) ?? []
      if (more && !all && !plus && !left) return 0
      return new Set(holders.map(kindOf)).size > 1 && !paper.closest('[data-of]') ? -1 : Number(all) || count + Number(plus ?? left ?? 0)
    },
    /** How many rows of it aren't on the page. */
    get rest() {
      return this.count - sizes.reduce((sum, size, i) => sum + (rows[i].hasAttribute('data-cut') ? 0 : size), 0)
    },
    get more() {
      return more
    },
    set more(button) {
      more = button
      MORE_OF.set(paper, button)
      more.dataset.more = ''
    },
    says: holders[0]?.closest('[data-all]')?.dataset.all,
    of: (paper.closest('[data-of]') ?? paper.querySelector('[data-of]'))?.dataset.of,
    get hidden() {
      return blank.slice(n).includes(false) || Boolean(more)
    },
    showing: () => n,
    each: () => Math.max((tops.at(-1).bottom - tops[0].top) / rows.length, 8),
    tall: () => rows.slice(0, n).reduce((sum, r) => sum + r.getBoundingClientRect().height, 0),
    show(to) {
      n = to
      if (!paper.isConnected) return // the app has put something else in its place (another month)
      let last = to
      while (last > 1 && to < rows.length && isHead[last - 1]) last-- // no heading without a row under it
      last = Math.max(last, isHead.indexOf(false) + 1)
      rows.forEach((r, i) => r.toggleAttribute('data-cut', i >= last))
      // A week with none of its rows showing goes, its name and all.
      parts.forEach((part, i) => part !== holders[i] && part.toggleAttribute('data-cut', [...holders[i].children].every((c) => c.hasAttribute('data-cut'))))
      more?.toggleAttribute('data-more', to < Infinity)
      let around = paper.parentElement
      while (getComputedStyle(around).display === 'contents') around = around.parentElement
      const { display, flexDirection } = getComputedStyle(around)
      if (this.hidden && to < Infinity) paper.dataset.short = display.includes('grid') ? 'grid' : display.includes('flex') && flexDirection === 'column' ? 'column' : ''
      else delete paper.dataset.short
    },
  }
}

/** The app's own button on a list's paper, for when its note is open. */
const MORE_OF = new WeakMap()

/** Give each "Show more" on the page to the list it is for. From then on that list has a note, however short it is. */
export function claimMore(lists, root) {
  for (const button of root.querySelectorAll('button')) {
    if (!MORE.test(wordsOn(button))) continue
    let owner = null
    for (let near = button.parentElement, up = 0; near && !owner && up < 4 && !near.matches('.view, .main'); near = near.parentElement, up++)
      owner = lists.filter((l) => !l.blocks && !l.more && (near.contains(l.paper) || l.paper === near)).sort((a, b) => b.rows.length - a.rows.length)[0]
    if (owner) owner.more = button
  }
  return lists.filter((l) => l.more)
}

/** The biggest part of `paper` that has only this list in it. */
function outermost(holder, paper, holders) {
  let part = holder
  while (part.parentElement !== paper && !holders.some((h) => h !== holder && part.parentElement.contains(h))) part = part.parentElement
  return part
}

/** Mark a list as shortened; returns what takes every mark off again. */
export function markRest(list) {
  list.marked = true
  return () => {
    list.show(Infinity)
    list.paper.removeAttribute('data-short')
    list.paper.removeAttribute('data-list')
  }
}

const TITLES = 'h1, h2, h3, h4, thead, caption, header, .section-title, [data-heading]'

/** Mark what of `paper` is on the page already. Its title stays on it, and the names of the groups that go on. */
function markSeen(paper) {
  const seen = []
  const cut = (el) => el.hasAttribute('data-cut')
  const goesOn = (el) => cut(el) || el.querySelector('[data-cut]') !== null
  const go = (el) => {
    if (getComputedStyle(el).display === 'none') return
    const kids = [...el.children]
    const width = el.getBoundingClientRect().width
    const on = kids.filter(goesOn).map((k) => k.getBoundingClientRect())
    // The date or the name down the side of rows that go on. (Without it they would move into its narrow column too.)
    const names = (kid) => {
      const b = kid.getBoundingClientRect()
      return b.width < width * 0.4 && on.some((o) => o.width && b.top < o.bottom - 4 && b.bottom > o.top + 4 && (b.right <= o.left + 4 || b.left >= o.right - 4))
    }
    kids.forEach((kid, i) => {
      if (cut(kid)) return
      if (goesOn(kid)) return go(kid)
      if (!el.matches(LISTS) && names(kid)) return
      // A heading among the rows, with some of its own still to come.
      const next = kids.findIndex((k, at) => at > i && k.matches(HEADING))
      const heads = kid.matches(HEADING) || (kid.matches('tr') && kid.children.length === 1)
      if (heads && kids.slice(i + 1, next < 0 ? undefined : next).some(goesOn)) return
      if (!el.matches(LISTS) && (kid.matches(TITLES) || kid.querySelector(':scope > :is(h1, h2, h3, h4)')) && !kid.querySelector(LISTS) && kid.offsetHeight < 110) return
      seen.push(kid)
    })
  }
  go(paper)
  for (const el of seen) el.setAttribute('data-seen', '')
  return () => [paper, ...paper.querySelectorAll('[data-seen]'), ...seen].forEach((el) => el.removeAttribute('data-seen'))
}

/** A table that is wider than its note gets a wider note. */
export function widen(paper) {
  const more = paper.scrollWidth - paper.clientWidth
  if (more < 2) return
  paper.style.setProperty('--wider', `${more + 2}px`)
  const back = (e) => {
    if (e.newState !== 'closed') return
    paper.style.removeProperty('--wider')
    paper.removeEventListener('toggle', back)
  }
  paper.addEventListener('toggle', back)
}

/** Rows that have come into a list that was on the page as a whole: the list shows again, without the rows it had. */
function showNew(paper, changes) {
  const added = changes.flatMap((c) => [...c.addedNodes]).filter((n) => n.nodeType === 1 && paper.contains(n))
  for (const row of added) {
    let part = row.parentElement.closest('[data-seen]')
    if (!part || !paper.contains(part)) continue
    part.removeAttribute('data-seen')
    for (; part !== row; part = [...part.children].find((k) => k.contains(row)))
      if (part.matches(LISTS)) for (const k of part.children) if (!added.some((n) => k.contains(n))) k.setAttribute('data-seen', '')
  }
}

/** The app keeps very long lists back in parts. On an open note the next part comes by itself as the end gets near. */
function readAll(paper, main, buttons, onGone) {
  const pressed = new Map()
  const readOn = () => {
    if (paper.scrollHeight - paper.scrollTop - paper.clientHeight > 600) return
    for (const button of buttons) {
      const words = wordsOn(button)
      if (!button.isConnected || !MORE.test(words) || pressed.get(button) === words) continue
      pressed.set(button, words)
      button.click()
    }
  }
  const grown = new MutationObserver((changes) => {
    showNew(paper, changes)
    if (paper.isConnected) return readOn()
    // The app has taken the paper away while it was open (nothing says that it is closed then).
    grown.disconnect()
    onGone?.()
  })
  grown.observe(main, { subtree: true, childList: true, characterData: true })
  paper.addEventListener('scroll', readOn, { passive: true })
  readOn()
  return () => {
    paper.removeEventListener('scroll', readOn)
    grown.disconnect()
  }
}
/** So its page is as short as it was. */
const showFewer = (buttons) => buttons.forEach((b) => b.isConnected && LESS.test(wordsOn(b)) && b.click())

/** The cross in the corner of a note is a part of the note itself. */
function onCross(e) {
  const paper = e.currentTarget
  const b = paper.getBoundingClientRect()
  if (e.target === paper && e.clientX > b.right - 56 && e.clientY < b.top + 56) paper.hidePopover()
}

/** Open a paper that is on a note as a whole, with all of the lists on it. */
export function openFolded(paper) {
  const buttons = [...paper.querySelectorAll('[data-more]')]
  paper.showPopover()
  // Things side by side on it: the cross is in the corner above them, not one of them.
  const { display, flexDirection, gridTemplateColumns } = getComputedStyle(paper)
  paper.toggleAttribute('data-beside', (display.includes('flex') && flexDirection.startsWith('row')) || (display.includes('grid') && gridTemplateColumns.includes(' ')))
  widen(paper)
  paper.scrollTop = 0
  const stop = readAll(paper, paper.closest('.main'), buttons)
  if (paper.hasAttribute('data-bare')) paper.addEventListener('click', onCross)
  const back = (e) => {
    if (e.target !== paper || e.newState !== 'closed') return
    paper.removeEventListener('toggle', back)
    paper.removeEventListener('click', onCross)
    paper.removeAttribute('data-beside')
    stop()
    showFewer(buttons)
  }
  paper.addEventListener('toggle', back)
}

/** Lift the list's paper off the page: it lies over it with the rest of its rows, and the page looks as it did until it is back. */
export function openList(paper) {
  const main = paper.closest('.main')
  const undo = []
  const set = (el, name, value) => {
    const was = el.style.getPropertyValue(name)
    el.style.setProperty(name, value)
    undo.push(() => (was ? el.style.setProperty(name, was) : el.style.removeProperty(name)))
  }
  const takeAway = keepLying(main)
  const place = paper.getBoundingClientRect()
  const spread = main.getBoundingClientRect()
  set(paper, '--paper-width', `${Math.round(place.width)}px`)
  set(paper, '--paper-margin', getComputedStyle(paper).paddingLeft) // tick boxes may be in the margin
  set(paper, 'display', getComputedStyle(paper).display)
  paper.dataset.lifted = place.width > spread.width * 0.6 ? 'both' : (place.left + place.right) / 2 < spread.left + spread.width / 2 ? 'left' : 'right'
  undo.push(markSeen(paper))
  paper.popover = 'auto'
  paper.showPopover()
  widen(paper)
  paper.scrollTop = 0
  const buttons = [MORE_OF.get(paper)].filter(Boolean)
  const stop = readAll(paper, main, buttons, takeAway)
  const back = (e) => {
    if (e.target !== paper || e.newState !== 'closed') return
    paper.removeEventListener('beforetoggle', back)
    paper.removeEventListener('click', onCross)
    stop()
    // Before the next frame is drawn, but after the browser has closed it.
    requestAnimationFrame(() => {
      paper.removeAttribute('popover')
      delete paper.dataset.lifted
      for (const f of undo.reverse()) f()
      showFewer(buttons)
      paper.dispatchEvent(new CustomEvent('book:back', { bubbles: true }))
      requestAnimationFrame(takeAway) // once the page has been fitted again
    })
  }
  paper.addEventListener('beforetoggle', back)
  paper.addEventListener('click', onCross)
}
