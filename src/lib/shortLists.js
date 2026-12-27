// Step 250: long lists in the Heirloom. A page shows the first rows of a list, and the note on it opens the rest: the
// paper the list is on is lifted off the page and lies over it as one tall sticky note that scrolls.
// Here: which lists a page has, how many of their rows show, and the lifting. lib/fitPages.js decides how many fit.

/** Drawn or filled in as one thing, or not a list at all. */
const NOT_ROWS = 'button, svg, canvas, img, form, figure, select, nav, thead, header, fieldset, [role="img"], .chart, .month-grid, .fc-grid, .af-grid, .af-cal, [class*="strip"], [data-whole], .visually-hidden'
const LISTS = 'ul, ol, tbody, dl, [data-rows]' // (`data-rows`: a list made of other parts)
/** A page's own paper, not one lying on it. */
const PAGE = '.main, .view, .jb-book > *, .jm-page, .jh-page, .js-left, .js-right'
/** The app's own way to a longer list, and how many more there are. */
const MORE = /^Show (?:all (\d+)|(\d+) more|more \((\d+) left\)|earlier|all$)/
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
  const go = (el, root) => {
    if (el.matches(NOT_ROWS)) return false
    const kids = kidsOf(el)
    let rows = []
    if (el.matches(LISTS)) rows = kids
    else {
      const kinds = Map.groupBy ? Map.groupBy(kids, kindOf) : kids.reduce((m, k) => m.set(kindOf(k), [...(m.get(kindOf(k)) ?? []), k]), new Map())
      rows = [...kinds.values()].sort((a, b) => b.length - a.length)[0] ?? []
      if (rows.length < 4 || rows[0].matches('p, label, button, h2, h3')) rows = []
    }
    const [first, last] = [rows[0]?.getBoundingClientRect(), rows.at(-1)?.getBoundingClientRect()]
    // (A list of one or two rows counts with the others on its paper: the days of Done.)
    const down = rows.length > 0 && (el.matches(LISTS) || rows.length > 2) && (rows.length < 3 || last.top > first.top + 20)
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
    for (const p of papers) if (open(p).length > 1 && !p.matches(NOT_ROWS)) found.set(p, { rows: open(p), holders: [] })
  } else for (const el of els) if (shows(el)) go(el, el)
  return [...found].filter(([, l]) => blocks || l.rows.length > 2).map(([paper, { rows, holders }]) => shortList(paper, rows, holders, blocks))
}

function shortList(paper, rows, holders, blocks) {
  const isHead = rows.map((r) => r.matches(HEADING) || (r.matches('tr') && r.children.length === 1))
  let n = rows.length
  const tops = rows.map((r) => r.getBoundingClientRect())
  const least = Math.max(0, ...holders.map((h) => Number(h.closest('[data-least]')?.dataset.least ?? 0)))
  const count = isHead.filter((h) => !h).length
  const more = [...paper.querySelectorAll('button'), ...(paper.parentElement?.querySelectorAll(':scope > button, :scope > div > button') ?? [])].find((b) => MORE.test(b.textContent.trim()))
  const [, all, plus, left] = more?.textContent.trim().match(MORE) ?? []
  const parts = holders.length > 1 ? holders.map((h) => outermost(h, paper, holders)) : []
  return {
    paper,
    rows,
    blocks,
    title: '',
    marked: false,
    least,
    // 0: it isn't known, or the paper has more than one kind of list on it.
    count: more && !all && !plus && !left ? 0 : new Set(holders.map(kindOf)).size > 1 && !paper.closest('[data-of]') ? -1 : Number(all) || count + Number(plus ?? left ?? 0),
    says: holders[0]?.closest('[data-all]')?.dataset.all,
    of: (paper.closest('[data-of]') ?? paper.querySelector('[data-of]'))?.dataset.of,
    get hidden() {
      return n < rows.length
    },
    showing: () => n,
    each: () => Math.max((tops.at(-1).bottom - tops[0].top) / rows.length, 8),
    tall: () => rows.slice(0, n).reduce((sum, r) => sum + r.getBoundingClientRect().height, 0),
    show(to) {
      n = to
      let last = to
      while (last > 1 && to < rows.length && isHead[last - 1]) last-- // no heading without a row under it
      last = Math.max(last, isHead.indexOf(false) + 1)
      rows.forEach((r, i) => r.toggleAttribute('data-cut', i >= last))
      // A week with none of its rows showing goes, its name and all.
      parts.forEach((part, i) => part !== holders[i] && part.toggleAttribute('data-cut', [...holders[i].children].every((c) => c.hasAttribute('data-cut'))))
      if (more && paper.contains(more)) more.toggleAttribute('data-cut', to < rows.length)
      let around = paper.parentElement
      while (getComputedStyle(around).display === 'contents') around = around.parentElement
      const { display, flexDirection } = getComputedStyle(around)
      if (to < rows.length) paper.dataset.short = display.includes('grid') ? 'grid' : display.includes('flex') && flexDirection === 'column' ? 'column' : ''
      else delete paper.dataset.short
    },
  }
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

/** Lift the list's paper off the page: it lies over it with every row, and the page keeps its shape until it is back. */
export function openList(paper) {
  const undo = []
  const set = (el, name, value) => {
    const was = el.style.getPropertyValue(name)
    el.style.setProperty(name, value)
    undo.push(() => (was ? el.style.setProperty(name, was) : el.style.removeProperty(name)))
  }
  const beside = [...paper.parentElement.children].filter((c) => c !== paper).map((el) => ({ el, was: el.getBoundingClientRect() }))
  const place = paper.getBoundingClientRect()
  const main = paper.closest('.main').getBoundingClientRect()
  for (let el = paper.parentElement; el && !el.matches('.main'); el = el.parentElement) {
    if (getComputedStyle(el).display === 'contents') continue
    set(el, 'box-sizing', 'border-box')
    set(el, 'min-height', `${el.offsetHeight}px`)
  }
  set(paper, '--paper-width', `${Math.round(place.width)}px`)
  set(paper, '--paper-margin', getComputedStyle(paper).paddingLeft) // tick boxes may be in the margin
  set(paper, 'display', getComputedStyle(paper).display)
  const side = place.width > main.width * 0.6 ? 'both' : (place.left + place.right) / 2 < main.left + main.width / 2 ? 'left' : 'right'
  paper.dataset.lifted = side
  paper.popover = 'auto'
  paper.showPopover()
  paper.scrollTop = 0
  // What was under it or beside it stays where it was.
  for (const { el, was } of beside) {
    if (!was.width) continue
    const now = el.getBoundingClientRect()
    if (Math.abs(now.width - was.width) > 1) set(el, 'width', `${was.width}px`)
    const then = el.getBoundingClientRect()
    const [x, y] = [was.left - then.left, was.top - then.top]
    if (Math.abs(x) > 0.5 || Math.abs(y) > 0.5) set(el, 'translate', `${x}px ${y}px`)
  }
  const onPress = (e) => {
    const b = paper.getBoundingClientRect()
    if (e.target === paper && e.clientX > b.right - 56 && e.clientY < b.top + 56) paper.hidePopover() // the cross in its corner
  }
  const back = (e) => {
    if (e.target !== paper || e.newState !== 'closed') return
    paper.removeEventListener('beforetoggle', back)
    paper.removeEventListener('click', onPress)
    // Before the next frame is drawn, but after the browser has closed it.
    requestAnimationFrame(() => {
      paper.removeAttribute('popover')
      delete paper.dataset.lifted
      for (const f of undo.reverse()) f()
      paper.dispatchEvent(new CustomEvent('book:back', { bubbles: true }))
    })
  }
  paper.addEventListener('beforetoggle', back)
  paper.addEventListener('click', onPress)
}
