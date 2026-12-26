// Step 242: the Heirloom. In the Journal look on a computer the whole app is one book lying open on a desk, and there
// is no side menu. This file is everything around the two pages: the leather, the chapters as coloured edges, the
// chapter's pages as tabs along the top, the folded corners, the ribbons, the cover, and the leaf that turns.
// The pages themselves are the app's own (<main>), which stays where it is in the page, so nothing typed is lost
// when the look or the window changes. The map of the book is lib/book.js.

import { Component, useEffect, useMemo, useRef, useState } from 'react'
import { CHAPTERS, around, bookPages, chapterOf, findPage, isForward, pageAt, pageNumber } from '../lib/book'
import { markOpened, readLast, readRibbons, saveLast, saveRibbons, toggleRibbon, wasOpened } from '../lib/ribbons'
import { Rosette } from './BookParts'
import { PlusIcon } from './Icons'

const calm = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
const MOST_PARTS = 7000 // a page with more on it than this (years of transactions) turns as plain paper

// ---------- The leaf that turns ----------

/** A picture of the open pages: a copy nobody can click, focus or read out twice. */
function pictureOf(main) {
  if (!main || main.getElementsByTagName('*').length > MOST_PARTS) return null
  const copy = main.cloneNode(true)
  copy.classList.add('is-picture')
  for (const el of [copy, ...copy.querySelectorAll('[id], [data-testid], [name]')]) for (const a of ['id', 'data-testid', 'name']) el.removeAttribute(a)
  return { copy, scroll: main.scrollTop }
}

/** Half of a picture: the left or the right page. */
function half(picture, side) {
  const page = document.createElement('div')
  page.className = `hb-half is-${side}`
  if (picture) page.append(picture.copy)
  return page
}

/** Watches where the book is open. When that changes it keeps a picture of the old pages and turns a leaf over the new ones. */
class LeafTurner extends Component {
  getSnapshotBeforeUpdate(prev) {
    if (prev.place === this.props.place || this.props.still || calm()) return null
    const main = document.querySelector('.app > .main')
    return { old: pictureOf(main), again: pictureOf(main), forward: this.props.isForward(prev.place, this.props.place) }
  }
  componentDidUpdate(_props, _state, snap) {
    if (!snap) return
    this.stop?.()
    const app = document.querySelector('.app')
    const fresh = pictureOf(app.querySelector(':scope > .main'))
    const [lifts, lands] = snap.forward ? ['right', 'left'] : ['left', 'right']
    const turn = document.createElement('div')
    turn.className = `hb-turn ${snap.forward ? 'is-forward' : 'is-back'}`
    turn.setAttribute('aria-hidden', 'true')
    turn.inert = true
    const leaf = document.createElement('div')
    leaf.className = 'hb-leaf'
    leaf.append(half(snap.old, lifts), half(fresh, lands))
    turn.append(half(snap.again, lands), leaf)
    app.append(turn)
    // A copy starts at its top; put each where its page was.
    for (const p of [snap.old, snap.again]) if (p) p.copy.scrollTop = p.scroll
    const done = () => {
      clearTimeout(timer)
      turn.remove()
      this.stop = null
    }
    const timer = setTimeout(done, 1100) // in case the window is hidden and the end is never told
    leaf.addEventListener('animationend', (e) => e.target === leaf && done())
    this.stop = done
  }
  componentWillUnmount() {
    this.stop?.()
  }
  render() {
    return null
  }
}

// ---------- The cover ----------

const Corner = ({ at }) => (
  <g transform={at}>
    <path d="M0 74C0 34 34 0 74 0M0 60C0 27 27 0 60 0" />
    <path d="M14 44c-8 4-8 14 0 14s12-10 4-16M44 14c4-8 14-8 14 0S48 26 42 18" />
    <path d="M20 38c2-10 8-16 18-18-2 10-8 16-18 18z" fill="currentColor" fillOpacity=".5" />
    <circle cx="44" cy="44" r="3.4" />
  </g>
)

function Cover({ name, year, last, onOpen, onToday, onLast, opening, onOpened }) {
  const cover = useRef(null)
  useEffect(() => cover.current?.focus({ preventScroll: true }), [])
  return (
    <div className={`hb-closed ${opening ? 'is-opening' : ''}`} role="group" aria-label="Your book, closed">
      <div className="hb-slips">
        <button type="button" className="hb-slip" onClick={onToday}>
          Straight to today
        </button>
        {last && (
          <button type="button" className="hb-slip is-kraft" onClick={onLast}>
            Where you were, {pageNumber(last)}
          </button>
        )}
      </div>
      <button type="button" className="hb-cover" ref={cover} onClick={onOpen} onAnimationEnd={(e) => e.target === e.currentTarget && opening && onOpened()} aria-label="Open the book" data-testid="heirloom-cover">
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
          <span className="hb-cover-name">{name || 'My book'}</span>
          <span className="hb-cover-line">Volume {year}, never finished</span>
        </span>
        <span className="hb-cover-inside" />
      </button>
      <p className="hb-cover-help">Press the cover to open the book. Turn pages at the folded corners, or press a colored edge to jump to a chapter.</p>
    </div>
  )
}

// ---------- The book ----------

export function Book({ place, projects, counts, name, today, onGo, onNew, newOpen, onSearch, syncStatus }) {
  const pages = useMemo(() => bookPages(projects), [projects])
  const page = pageAt(pages, place)
  const chapter = chapterOf(page)
  const { back, next } = around(pages, place)
  const [ribbons, setRibbons] = useState(readRibbons)
  const [cover, setCover] = useState(() => (wasOpened() ? 'open' : 'closed')) // 'closed' | 'opening' | 'open'
  const [lastPage] = useState(() => pageAt(pages, readLast()))
  const [typed, setTyped] = useState('')
  const [said, setSaid] = useState('')
  const go = (p) => p && onGo(p.place)

  const openCover = (to) => {
    markOpened()
    setCover(calm() ? 'open' : 'opening')
    if (to) onGo(to)
  }
  // Anything that opens a page (a reminder, a shortcut, the Back button) opens the cover too.
  const [closedAt, setClosedAt] = useState(place)
  if (cover === 'closed' && place !== closedAt) setCover('open')
  const close = () => {
    setClosedAt(place)
    setCover('closed')
  }
  useEffect(() => {
    const app = document.querySelector('.app')
    const main = app?.querySelector(':scope > .main')
    if (!main) return undefined
    if (cover === 'open') markOpened()
    else app.dataset.closed = cover
    main.inert = cover !== 'open' // nothing under a closed cover can be reached
    return () => {
      delete app.dataset.closed
      main.inert = false
    }
  }, [cover])
  useEffect(() => {
    if (cover === 'open' && !['plate', 'home'].includes(place)) saveLast(place)
  }, [place, cover])

  // In a small window a long row of tabs scrolls: the page you are on is always in it.
  useEffect(() => {
    document.querySelector('.hb-tabs [aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [place])

  // The page's number is written under what is on it: it waits while there is more to scroll to.
  useEffect(() => {
    const app = document.querySelector('.app')
    const main = app?.querySelector(':scope > .main')
    if (!main) return undefined
    const look = () => app.toggleAttribute('data-more', main.scrollHeight - main.scrollTop - main.clientHeight > 40)
    const sizes = new ResizeObserver(look)
    for (const el of [main, ...main.children]) sizes.observe(el)
    main.addEventListener('scroll', look, { passive: true })
    return () => {
      sizes.disconnect()
      main.removeEventListener('scroll', look)
      app.removeAttribute('data-more')
    }
  }, [place])

  // The left and right arrows turn the pages, unless something on the page is in use.
  const turn = useRef(null)
  useEffect(() => {
    turn.current = (way) => (cover === 'open' ? go(way < 0 ? back : next) : undefined)
  })
  useEffect(() => {
    const onKey = (e) => {
      if (!['ArrowLeft', 'ArrowRight'].includes(e.key) || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || e.defaultPrevented) return
      const on = document.activeElement
      if ((on && on !== document.body && !on.closest('.hb-corner')) || document.querySelector('[role="dialog"], [role="menu"]')) return
      turn.current(e.key === 'ArrowLeft' ? -1 : 1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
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
      {(back || place === 'plate') && (
        <button type="button" className="hb-corner is-left" onClick={() => (back ? go(back) : close())} aria-label={back ? `Turn back a page, to ${back.label}` : 'Close the book'}>
          <i aria-hidden="true" />
          {page && page.n > 1 && (
            <span className="hb-number" aria-hidden="true">
              {pageNumber(page)}
            </span>
          )}
        </button>
      )}
      {next && (
        <button type="button" className="hb-corner is-right" onClick={() => go(next)} aria-label={`Turn the page, to ${next.label}`}>
          <i aria-hidden="true" />
        </button>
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
          <form className="hb-jump" onSubmit={jump}>
            <label>
              Page
              <input inputMode="numeric" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={page?.n > 1 ? String(page.n) : '302'} maxLength={3} />
            </label>
            <button type="submit">Go</button>
          </form>
        </div>
      </div>

      {cover !== 'open' && (
        <Cover
          name={name}
          year={today.slice(0, 4)}
          last={lastPage}
          opening={cover === 'opening'}
          onOpen={() => openCover(null)}
          onToday={() => openCover('today')}
          onLast={() => openCover(lastPage.place)}
          onOpened={() => setCover('open')}
        />
      )}
      <LeafTurner place={place} still={cover !== 'open'} isForward={(from, to) => isForward(pages, from, to)} />
    </>
  )
}
