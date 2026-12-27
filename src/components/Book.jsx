// Step 242: the Heirloom. In the Journal look on a computer the whole app is one book lying open on a desk, and there
// is no side menu. This file is everything around the two pages: the leather, the chapters as coloured edges, the
// chapter's pages as tabs along the top, the folded corners, the ribbons, the cover, and the leaf that turns.
// The pages themselves are the app's own (<main>), which stays where it is in the page, so nothing typed is lost
// when the look or the window changes. The map of the book is lib/book.js.

import { Component, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { LEAVES, CHAPTERS, around, bookPages, chapterOf, findPage, isForward, pageAt, pageNumber } from '../lib/book'
import { closePaper, fitPages, openPaper, unfit, unfold, whereIs } from '../lib/fitPages'
import { turnLeaf } from '../lib/pageBreaks'
import { markClosed, markOpened, readLast, readRibbons, saveLast, saveRibbons, toggleRibbon, wasOpened } from '../lib/ribbons'
import { Rosette } from './BookParts'
import { PlusIcon } from './Icons'

const calm = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
const mainOf = () => document.querySelector('.app > .main')

// ---------- The leaf that turns ----------

const IN_A_TABLE = 'table, thead, tbody, tr, td, th, colgroup, col, svg, svg *, option'

/**
 * A picture of one of the open pages: a copy nobody can click, focus or read out twice. What isn't on that page
 * (the page beside it, the leaves before and after) is copied as an empty box of the same size, so even a page
 * with a year of purchases behind it is a small picture, and turning it is quick.
 */
function pictureOf(main, side) {
  if (!main) return null
  const frame = main.getBoundingClientRect()
  const middle = frame.left + frame.width / 2
  const [from, to] = side === 'left' ? [frame.left, middle] : [middle, frame.right]
  const copy = (node) => {
    if (node.nodeType !== 1) return node.cloneNode()
    const r = node.getBoundingClientRect()
    const away = r.width > 0 && (r.right < from - 60 || r.left > to + 60 || r.bottom < frame.top - 60 || r.top > frame.bottom + 60)
    if (away && !node.matches(IN_A_TABLE)) {
      const blank = node.cloneNode()
      const looks = getComputedStyle(node)
      if (looks.display !== 'contents') Object.assign(blank.style, { width: looks.width, height: looks.height, visibility: 'hidden', flex: 'none' })
      return blank
    }
    const own = node.cloneNode()
    if ('checked' in node) own.toggleAttribute('checked', node.checked)
    if (node.tagName === 'INPUT') own.setAttribute('value', node.value)
    for (const child of node.childNodes) own.append(copy(child))
    if (node.tagName === 'SELECT') own.selectedIndex = node.selectedIndex
    if (node.tagName === 'TEXTAREA') own.value = node.value
    for (const name of ['id', 'data-testid', 'name', 'popover', 'autofocus']) own.removeAttribute(name)
    return own
  }
  const picture = copy(main)
  picture.classList.add('is-picture')
  return picture
}

/** Half of a picture: the left or the right page. */
function half(picture, side) {
  const page = document.createElement('div')
  page.className = `hb-half is-${side}`
  if (picture) page.append(picture)
  const shade = document.createElement('i')
  shade.className = 'hb-shade'
  page.append(shade)
  return page
}

const TURN = { duration: 760, easing: 'cubic-bezier(0.42, 0.02, 0.24, 1)', fill: 'both' }

/** Watches where the book is open. When that changes it keeps a picture of the old pages and turns a leaf over the new ones. */
class LeafTurner extends Component {
  getSnapshotBeforeUpdate(prev) {
    if (prev.at === this.props.at || this.props.still || calm()) return null
    const forward = this.props.isForward(prev.at, this.props.at)
    const [lifts, lands] = forward ? ['right', 'left'] : ['left', 'right']
    const main = mainOf()
    return { forward, lifts, lands, up: pictureOf(main, lifts), under: pictureOf(main, lands) }
  }
  componentDidUpdate(_props, _state, snap) {
    if (this.props.still) this.stop?.() // the cover is closing over it
    if (!snap) return
    this.stop?.()
    const app = document.querySelector('.app')
    const turn = document.createElement('div')
    turn.className = `hb-turn ${snap.forward ? 'is-forward' : 'is-back'}`
    turn.setAttribute('aria-hidden', 'true')
    turn.inert = true
    const leaf = document.createElement('div')
    leaf.className = 'hb-leaf'
    leaf.append(half(snap.up, snap.lifts))
    turn.append(half(snap.under, snap.lands), leaf)
    app.append(turn) // the old pages lie over the new ones until the leaf moves
    let frame = 0
    const done = () => {
      clearTimeout(timer)
      cancelAnimationFrame(frame)
      turn.remove()
      this.stop = null
    }
    const timer = setTimeout(done, 1600) // in case the window is hidden and the end is never told
    this.stop = done
    // The new page is photographed a moment later, once it has settled, and the leaf moves a moment after that, once
    // the pictures are drawn. Doing it all at once is what made the turn start with a jerk.
    frame = requestAnimationFrame(() => {
      leaf.append(half(pictureOf(mainOf(), snap.lands), snap.lands))
      frame = requestAnimationFrame(() => {
        const far = snap.forward ? -180 : 180
        leaf.animate([{ transform: 'rotateY(0deg)' }, { transform: `rotateY(${far}deg)` }], TURN).onfinish = done
        // The light: the lifting page darkens as it stands up, the landing one brightens, and its shadow crosses the page under it.
        const [face, back] = leaf.querySelectorAll('.hb-shade')
        face.animate([{ opacity: 0 }, { opacity: 0.9, offset: 0.5 }, { opacity: 0.9 }], TURN)
        back.animate([{ opacity: 0.9 }, { opacity: 0.9, offset: 0.5 }, { opacity: 0 }], TURN)
        turn.querySelector(':scope > .hb-half > .hb-shade').animate([{ opacity: 0 }, { opacity: 0.35, offset: 0.5 }, { opacity: 0.8 }], TURN)
      })
    })
  }
  componentWillUnmount() {
    this.stop?.()
  }
  render() {
    return null
  }
}

// ---------- Making every page fit ----------

const ONE_LEAF = { left: 1, right: 1 }

/** Fits the open pages to the paper whenever they change, before they are drawn (lib/fitPages.js). Has to come before the LeafTurner. */
function PageFitter({ place, at, still, onFit, onShow, onTop }) {
  const now = useRef({ at, last: '', waiting: false })
  const fit = useCallback(() => {
    const main = mainOf()
    if (!main) return
    // A paper lying open on the page is being used: wait until it is put back.
    if (openPaper()) return void (now.current.waiting = true)
    now.current.waiting = false
    const found = fitPages(main, now.current.at, LEAVES.includes(now.current.place))
    const said = JSON.stringify([found.counts, found.more, found.cuts.map((c) => [c.label, c.title, c.style]), found.notes.map((n) => [n.side, n.label])])
    const papers = [...found.notes, ...found.cuts].map((n) => n.el)
    const same = said === now.current.last && papers.every((el, i) => el === now.current.papers[i])
    Object.assign(now.current, { last: said, papers })
    if (!same) onFit({ ...found, place: now.current.place })
  }, [onFit])
  useLayoutEffect(() => {
    if (now.current.place !== place) now.current.last = ''
    Object.assign(now.current, { at, place })
    if (still) unfit()
    else fit()
  }, [place, at, still, fit])
  useEffect(() => {
    const main = mainOf()
    if (!main || still) return undefined
    const app = main.parentElement
    const changed = new MutationObserver(fit)
    changed.observe(main, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class', 'open', 'hidden'] })
    const sized = new ResizeObserver(fit)
    sized.observe(main)
    // A pop-up would come up under the open paper, so the paper is put back first.
    const pops = new MutationObserver((list) => list.some((m) => [...m.addedNodes].some((n) => n.nodeType === 1 && n.matches('.modal-backdrop, [role="dialog"], [role="menu"]'))) && closePaper())
    pops.observe(app, { childList: true })
    const onToggle = (e) => e.newState === 'closed' && now.current.waiting && fit()
    const onHome = () => (main.scrollTop = main.scrollLeft = 0) // the book is never scrolled, whatever asks for it
    const show = (e) => {
      const at = whereIs(e.target)
      if (openPaper()?.contains(e.target) === false) closePaper() // it is under or behind the open paper
      if (at?.paper) unfold(at.paper)
      else if (at) onShow(at)
    }
    // Another month or another list starts at its first leaf.
    const onPick = (e) => e.target.closest?.('.page-head, .jb-tools')?.contains(e.target) && e.target.closest('select, .icon-button, .view-switch button') && onTop()
    main.addEventListener('toggle', onToggle, true)
    main.addEventListener('scroll', onHome, { passive: true })
    main.addEventListener('focusin', show)
    main.addEventListener('book:show', show)
    main.addEventListener('book:top', onTop)
    main.addEventListener('book:back', fit)
    main.addEventListener('change', onPick)
    main.addEventListener('click', onPick)
    main.addEventListener('load', fit, true)
    window.addEventListener('beforeprint', unfit)
    window.addEventListener('afterprint', fit)
    let here = true
    document.fonts?.ready.then(() => here && fit())
    return () => {
      here = false
      for (const o of [changed, sized, pops]) o.disconnect()
      main.removeEventListener('toggle', onToggle, true)
      main.removeEventListener('scroll', onHome)
      main.removeEventListener('focusin', show)
      main.removeEventListener('book:show', show)
      main.removeEventListener('book:top', onTop)
      main.removeEventListener('book:back', fit)
      main.removeEventListener('change', onPick)
      main.removeEventListener('click', onPick)
      main.removeEventListener('load', fit, true)
      window.removeEventListener('beforeprint', unfit)
      window.removeEventListener('afterprint', fit)
    }
  }, [still, fit, onShow, onTop])
  // Another look, or a window the size of a phone: a list that is open goes back to its page first.
  useEffect(
    () => () => {
      document.querySelector('[data-lifted]:popover-open')?.hidePopover()
      unfit()
    },
    [],
  )
  return null
}

/** The sticky notes at the foot of a page: its folded papers, and what is overleaf. */
function FootNotes({ side, notes, count, leaf, more, onTurn }) {
  const mine = notes.filter((n) => n.side === side)
  if (!mine.length && count < 2) return null
  const last = leaf >= count - 1
  return (
    <div className={`hb-feet is-${side}`}>
      {mine.map((n, i) => (
        <button key={`${n.label}${i}`} type="button" className="hb-note" onClick={() => unfold(n.el)} aria-haspopup="dialog" title={`Open “${n.label}”`}>
          {n.label}
        </button>
      ))}
      {count > 1 && (
        <button type="button" className="hb-note is-overleaf" onClick={() => onTurn(last ? -1 : 1)} data-testid={`overleaf-${side}`}>
          <span>{last ? 'Back a leaf' : more ? `Overleaf: ${more}` : 'More overleaf'}</span>
          <small>
            {leaf + 1} of {count}
          </small>
        </button>
      )}
    </div>
  )
}

/** Does the thing in use need the arrow keys itself? An empty box to type in doesn't. */
function usesArrows(el) {
  if (!el || el === document.body) return false
  if (el.closest('[role="menu"], [role="listbox"], [role="slider"], [role="radiogroup"], [contenteditable="true"]') || el.tagName === 'SELECT') return true
  if (el.tagName === 'TEXTAREA') return el.value !== ''
  if (el.tagName !== 'INPUT') return false
  if (['checkbox', 'button', 'submit', 'reset', 'file', 'image'].includes(el.type)) return false
  return !['text', 'search', 'email', 'tel', 'url', 'password'].includes(el.type) || el.value !== ''
}
const WAY = { ArrowLeft: -1, ArrowUp: -1, PageUp: -1, ArrowRight: 1, ArrowDown: 1, PageDown: 1 }

// ---------- The cover ----------

const Corner = ({ at }) => (
  <g transform={at}>
    <path d="M0 74C0 34 34 0 74 0M0 60C0 27 27 0 60 0" />
    <path d="M14 44c-8 4-8 14 0 14s12-10 4-16M44 14c4-8 14-8 14 0S48 26 42 18" />
    <path d="M20 38c2-10 8-16 18-18-2 10-8 16-18 18z" fill="currentColor" fillOpacity=".5" />
    <circle cx="44" cy="44" r="3.4" />
  </g>
)

/** `state`: 'closed', 'opening' or 'closing'. `end`: the front of the book, or its back after the last page. */
function Cover({ state, end, last, onOpen, onToday, onLast, onFront, onDone }) {
  const cover = useRef(null)
  const isBack = end === 'back'
  const inside = useRef(null)
  useEffect(() => {
    if (state === 'closed') cover.current?.focus({ preventScroll: true })
  }, [state, end])
  // The page on that side goes over with the cover.
  useLayoutEffect(() => {
    if (state === 'closed') return undefined
    const page = half(pictureOf(mainOf(), isBack ? 'right' : 'left'), isBack ? 'right' : 'left')
    inside.current.append(page)
    return () => page.remove()
  }, [state, isBack])
  return (
    <div className={`hb-closed is-${state} ${isBack ? 'is-end' : ''}`} role="group" aria-label={isBack ? 'Your book, closed at the back' : 'Your book, closed'}>
      <div className="hb-slips">
        {isBack ? (
          <button type="button" className="hb-slip" onClick={onFront}>
            Front cover
          </button>
        ) : (
          <button type="button" className="hb-slip" onClick={onToday}>
            Straight to today
          </button>
        )}
        {last && !isBack && (
          <button type="button" className="hb-slip is-kraft" onClick={onLast}>
            Where you were, {pageNumber(last)}
          </button>
        )}
      </div>
      <button type="button" className="hb-cover" ref={cover} onClick={onOpen} onAnimationEnd={(e) => e.target === e.currentTarget && onDone()} aria-label={isBack ? 'Open the book at its last page' : 'Open the book'} data-testid={isBack ? 'heirloom-back' : 'heirloom-cover'}>
        <span className="hb-cover-face">
          <svg className="hb-cover-frame" viewBox="0 0 560 760" preserveAspectRatio="none" fill="none" stroke="currentColor" aria-hidden="true">
            <rect x="20" y="20" width="520" height="720" strokeWidth="2.2" />
            <rect x="28" y="28" width="504" height="704" strokeWidth=".9" />
            <Corner at="translate(36 36)" />
            <Corner at="translate(524 36) scale(-1 1)" />
            <Corner at="translate(36 724) scale(1 -1)" />
            <Corner at="translate(524 724) scale(-1 -1)" />
          </svg>
          <Rosette className="hb-cover-rosette" />
          {!isBack && <span className="hb-cover-name">Premium Planner</span>}
        </span>
        <span className="hb-cover-inside" ref={inside} aria-hidden="true" />
      </button>
      <p className="hb-cover-help">{isBack ? 'That was the last page. Press the cover, or the left arrow, to go back in.' : 'Press the cover to open the book. Turn pages at the folded corners or with the arrow keys, or press a colored edge to jump to a chapter.'}</p>
    </div>
  )
}

// ---------- The book ----------

export function Book({ place, projects, counts, onGo, onNew, newOpen, onSearch, syncStatus }) {
  const pages = useMemo(() => bookPages(projects), [projects])
  const page = pageAt(pages, place)
  const chapter = chapterOf(page)
  const { back, next } = around(pages, place)
  const [ribbons, setRibbons] = useState(readRibbons)
  const [cover, setCover] = useState(() => (wasOpened() ? 'open' : 'closed')) // 'closed' | 'opening' | 'open' | 'closing'
  const [end, setEnd] = useState('front') // the side of the book that is up when it is closed
  const [lastPage, setLastPage] = useState(() => pageAt(pages, readLast()))
  const [typed, setTyped] = useState('')
  const [said, setSaid] = useState('')

  // ---------- The leaves of the page it lies open at ----------
  const [sheet, setSheet] = useState({ place, left: 0, right: 0 })
  const [fitted, setFitted] = useState(null)
  const [arriving, setArriving] = useState(null) // the page being turned back into: it opens at its last leaf
  const [turned, setTurned] = useState({ n: 0, way: 1 }) // leaves turned without leaving the page
  if (sheet.place !== place) {
    const from = arriving === place ? Infinity : 0
    setSheet({ place, left: from, right: from })
    setArriving(null)
  }
  const fit = fitted?.place === place ? fitted : null
  const leaves = fit?.counts ?? ONE_LEAF
  const leafOf = (side) => Math.min(sheet[side], leaves[side] - 1)
  const lie = (to, way) => {
    setSheet((s) => ({ ...s, ...to }))
    setTurned((t) => ({ n: t.n + 1, way }))
  }
  const showLeaf = useCallback(({ side, leaf }) => {
    setSheet((s) => ({ ...s, [side]: leaf }))
    setTurned((t) => ({ n: t.n + 1, way: 1 }))
  }, [])
  const toTop = useCallback(() => setSheet((s) => (s.left || s.right ? { ...s, left: 0, right: 0 } : s)), [])

  const go = (p) => {
    if (!p) return
    closePaper()
    if (p.place === place) toTop()
    else onGo(p.place)
  }

  const openCover = (to) => {
    markOpened()
    setCover(calm() ? 'open' : 'opening')
    if (to) onGo(to)
  }
  // Anything that opens a page (a reminder, a shortcut, the Back button) opens the cover too.
  const [closedAt, setClosedAt] = useState(place)
  if (cover === 'closed' && place !== closedAt) setCover('open')
  const close = (side = 'front') => {
    closePaper()
    markClosed()
    setClosedAt(place)
    setLastPage(['plate', 'home', 'settings'].includes(place) ? pageAt(pages, readLast()) : page)
    setEnd(side)
    setCover(calm() ? 'closed' : 'closing')
  }
  useEffect(() => {
    const app = document.querySelector('.app')
    const main = mainOf()
    if (!main) return undefined
    if (cover === 'open') markOpened()
    else {
      app.dataset.closed = cover
      app.dataset.end = end
    }
    main.inert = cover !== 'open' // nothing under a closed cover can be reached
    return () => {
      delete app.dataset.closed
      delete app.dataset.end
      main.inert = false
    }
  }, [cover, end])
  useEffect(() => {
    if (cover === 'open' && !['plate', 'home'].includes(place)) saveLast(place)
  }, [place, cover])

  // In a small window a long row of tabs scrolls: the page you are on is always in it.
  useEffect(() => {
    document.querySelector('.hb-tabs [aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [place])

  // One leaf on or back: the next leaf of this page, else the next page, else the cover.
  const turnPage = (way) => {
    if (cover !== 'open') {
      if (cover === 'closed' && way === (end === 'back' ? -1 : 1)) openCover(null)
      return
    }
    closePaper()
    const to = turnLeaf(sheet, leaves, way)
    if (to) return lie(to, way)
    const page = way < 0 ? back : next
    if (!page) return close(way < 0 ? 'front' : 'back')
    if (way < 0) setArriving(page.place)
    onGo(page.place)
  }
  // The arrow keys turn the pages everywhere (Page Up and Page Down too), unless what is in use needs them itself; so does a swipe.
  const turn = useRef(null)
  useEffect(() => {
    turn.current = turnPage
  })
  useEffect(() => {
    const busy = () => document.querySelector('[role="dialog"], [role="menu"]')
    const onKey = (e) => {
      const way = WAY[e.key]
      if (!way || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || e.defaultPrevented || usesArrows(document.activeElement) || busy()) return
      e.preventDefault()
      turn.current(way)
    }
    let from = null
    const onDown = (e) => {
      const t = e.touches[0]
      from = e.touches.length === 1 && !busy() && !openPaper() && !e.target.closest('input, select, textarea, [draggable="true"], .hours, .hb-tabs') ? { x: t.clientX, y: t.clientY, at: e.timeStamp } : null
    }
    const onUp = (e) => {
      if (!from) return
      const { clientX, clientY } = e.changedTouches[0]
      const [x, y] = [clientX - from.x, clientY - from.y]
      if (Math.abs(x) > 60 && Math.abs(y) < Math.abs(x) / 2 && e.timeStamp - from.at < 800) turn.current(x < 0 ? 1 : -1)
      from = null
    }
    const app = document.querySelector('.app')
    window.addEventListener('keydown', onKey)
    app?.addEventListener('touchstart', onDown, { passive: true })
    app?.addEventListener('touchend', onUp, { passive: true })
    return () => {
      window.removeEventListener('keydown', onKey)
      app?.removeEventListener('touchstart', onDown)
      app?.removeEventListener('touchend', onUp)
    }
  }, [])

  const mark = (p) => {
    const list = toggleRibbon(ribbons, p)
    setRibbons(list)
    saveRibbons(list)
  }
  const jump = (e) => {
    e.preventDefault()
    const found = findPage(pages, typed)
    if (!found) return setSaid(typed.trim() ? `There’s no page ${typed.trim()}` : 'Type a page number')
    setSaid('')
    setTyped('')
    go(found)
  }

  const here = CHAPTERS.findIndex((c) => c.id === chapter?.id)
  const passed = page?.n >= 970 ? CHAPTERS.length : here + 1 // the chapters whose edges are on the left
  const tabs = chapter ? pages.filter((p) => p.chapter === chapter.id && !p.place.startsWith('chapter:')) : page?.n >= 970 ? pages.filter((p) => p.n >= 970) : []
  const marked = ribbons.map((r) => pageAt(pages, r)).filter(Boolean)
  const isMarked = ribbons.includes(place)
  const edge = (c, i) => (
    <button key={c.id} type="button" className={`hb-edge is-${c.id}`} style={{ '--i': i }} aria-current={c.id === chapter?.id ? 'true' : undefined} onClick={() => onGo(`chapter:${c.id}`)} title={`${c.title}, page ${c.n}`}>
      <span>{c.short}</span>
    </button>
  )

  return (
    <>
      <div className="hb-board" aria-hidden="true" />
      <nav className="hb-edges" aria-label="Chapters">
        <div className="is-left">{CHAPTERS.slice(0, passed).map(edge)}</div>
        <div className="is-right">{CHAPTERS.slice(passed).map((c, i) => edge(c, i + passed))}</div>
      </nav>
      <div className="hb-top">
        {tabs.length > 1 && (
          <nav className="section-tabs hb-tabs" aria-label={chapter ? `Pages in ${chapter.title}` : 'Pages at the back'}>
            {tabs.map((t) => (
              <button key={t.place} type="button" className={`section-tab ${t.place === place ? 'is-active' : ''}`} onClick={() => go(t)} aria-current={t.place === place ? 'page' : undefined} title={`Page ${t.n}`}>
                <span className="tab-label">{t.label}</span>
                {counts?.[t.place] > 0 && <span className="nav-count">{counts[t.place]}</span>}
              </button>
            ))}
          </nav>
        )}
        <div className="hb-top-tools">
          {syncStatus}
          <button type="button" className={`nav-new ${newOpen ? 'is-open' : ''}`} onClick={onNew} aria-haspopup="menu" aria-expanded={newOpen}>
            <PlusIcon size={13} /> New
          </button>
        </div>
      </div>

      <div className="hb-gutter" aria-hidden="true" />
      <button type="button" className="hb-corner is-left" onClick={() => turnPage(-1)} aria-label={leafOf('left') || leafOf('right') ? 'Turn back a leaf' : back ? `Turn back a page, to ${back.label}` : 'Close the book'}>
        <i aria-hidden="true" />
        {page && page.n > 1 && (
          <span className="hb-number" aria-hidden="true">
            {pageNumber(page)}
          </span>
        )}
      </button>
      <button type="button" className="hb-corner is-right" onClick={() => turnPage(1)} aria-label={leafOf('left') < leaves.left - 1 || leafOf('right') < leaves.right - 1 ? 'Turn to the next leaf' : next ? `Turn the page, to ${next.label}` : 'Close the book'}>
        <i aria-hidden="true" />
      </button>
      {fit && cover === 'open' && (
        <>
          {['left', 'right'].map((side) => (
            <FootNotes key={side} side={side} notes={fit.notes} count={leaves[side]} leaf={leafOf(side)} more={fit.more[side]} onTurn={turnPage} />
          ))}
          {fit.cuts.map((c, i) => (
            <button key={i} type="button" className="hb-note is-on-list" style={c.style} onClick={() => unfold(c.el)} aria-haspopup="dialog" aria-label={[c.label, c.title].filter(Boolean).join(': ')} data-testid="list-note">
              {c.label}
            </button>
          ))}
        </>
      )}

      <div className="hb-foot">
        <nav className="hb-ribbons" aria-label="Ribbons">
          {marked.map((p, i) => (
            <button key={p.place} type="button" className="hb-ribbon" style={{ '--i': i }} onClick={() => go(p)}>
              <span>
                {p.label}, {p.n}
              </span>
            </button>
          ))}
        </nav>
        <div className="hb-tools">
          <span className="hb-said" role="status">
            {said}
          </span>
          {page && page.n > 1 && (
            <button type="button" className="hb-tool" onClick={() => mark(place)} aria-pressed={isMarked}>
              {isMarked ? 'Take the ribbon out' : 'Put a ribbon here'}
            </button>
          )}
          <button type="button" className="hb-tool" onClick={() => onGo('home')}>
            Contents
          </button>
          <button type="button" className="hb-tool" onClick={onSearch} title="Look anything up (or press “/”)">
            Search
          </button>
          <button type="button" className="hb-tool" onClick={() => go(pageAt(pages, 'settings'))} aria-current={place === 'settings' ? 'page' : undefined}>
            Settings
          </button>
          <button type="button" className="hb-tool" onClick={() => close()}>
            Close book
          </button>
          <form className="hb-jump" onSubmit={jump}>
            <label>
              Page
              <input inputMode="numeric" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={page?.n > 1 ? String(page.n) : '302'} maxLength={3} />
            </label>
            <button type="submit">Go</button>
          </form>
        </div>
      </div>

      <PageFitter place={place} at={sheet} still={cover === 'closed'} onFit={setFitted} onShow={showLeaf} onTop={toTop} />
      <LeafTurner at={`${place}#${turned.n}`} still={cover !== 'open'} isForward={(from, to) => (from.split('#')[0] === to.split('#')[0] ? turned.way > 0 : isForward(pages, from.split('#')[0], to.split('#')[0]))} />
      {cover !== 'open' && (
        <Cover
          state={cover}
          end={end}
          last={lastPage}
          onOpen={() => openCover(null)}
          onToday={() => openCover('today')}
          onLast={() => openCover(lastPage.place)}
          onFront={() => setEnd('front')}
          onDone={() => setCover((c) => (c === 'opening' ? 'open' : 'closed'))}
        />
      )}
    </>
  )
}
