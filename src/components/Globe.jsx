// The globe on Travel's Map (Step 289). The land and the trips' lines are drawn on a canvas; the places on top are real
// buttons, so they can be pressed, tabbed to and read out. Drag it to turn it; pinch, scroll or press + and − to go
// closer; or use the arrow keys. Its colours are the --gl- ones in atlas.css, so each look has its own.

import { geoBounds, geoDistance, geoGraticule10, geoPath } from 'd3-geo'
import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react'
import { countryKey, plainName } from '../lib/atlas/names'
import { CLOSEST, between, cleanView, dragged, facing, placeNames, projectionFor, spotAt } from '../lib/atlas/view'

const FLIGHT = 700
const NUDGE = 60 // pixels an arrow key turns it by
const NET = geoGraticule10()
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches

/** How far a country reaches from its middle, so the ones out of sight needn't be drawn. */
const reaches = new WeakMap()
function reachOf(shape) {
  if (!reaches.has(shape)) {
    const [[w, s], [e, n]] = geoBounds(shape)
    const mid = [w > e ? ((w + e + 360) / 2 + 180) % 360 - 180 : (w + e) / 2, (s + n) / 2]
    const far = Math.max(...[[w, s], [w, n], [e, s], [e, n], [mid[0], s], [mid[0], n], [w, mid[1]], [e, mid[1]]].map((c) => geoDistance(mid, c)))
    reaches.set(shape, { mid, far: e - w > 170 || w > e ? Math.PI : far })
  }
  return reaches.get(shape)
}

function paint(canvas, atlas, size, view, moving, { lines, states, countries }) {
  const css = getComputedStyle(canvas)
  const ink = (name) => css.getPropertyValue(`--gl-${name}`).trim() || '#888'
  const sharp = Math.min(2, window.devicePixelRatio || 1)
  if (canvas.width !== Math.round(size.w * sharp) || canvas.height !== Math.round(size.h * sharp)) {
    canvas.width = Math.round(size.w * sharp)
    canvas.height = Math.round(size.h * sharp)
  }
  const c = canvas.getContext('2d')
  c.setTransform(sharp, 0, 0, sharp, 0, 0)
  c.clearRect(0, 0, size.w, size.h)
  c.lineJoin = 'round'
  c.lineCap = 'round'
  const p = projectionFor(view, size)
  const path = geoPath(p, c)
  // While it turns, the outlines may be a little rough; they're sharp again when it stops.
  const land = atlas.outlines(((moving ? 2 : 0.6) / p.scale()) * (180 / Math.PI))
  const draw = (what) => {
    c.beginPath()
    path(what)
  }
  const [cx, cy] = p.translate()
  c.beginPath()
  c.arc(cx, cy, p.scale(), 0, Math.PI * 2)
  c.fillStyle = ink('sea')
  c.fill()
  c.lineWidth = 1
  c.strokeStyle = ink('net')
  draw(NET)
  c.stroke()

  const eye = p.invert([size.w / 2, size.h / 2]) ?? [view.lon, view.lat]
  const sight = Math.min(Math.PI / 2 + 0.6, Math.asin(Math.min(1, Math.hypot(size.w / 2, size.h / 2) / p.scale())) * 1.7 + 0.05)
  const seen = ({ shape }) => {
    const { mid, far } = reachOf(shape)
    return geoDistance(mid, eye) < sight + far
  }
  const fill = (list, colour) => {
    c.fillStyle = colour
    c.beginPath()
    for (const x of list) path(x.shape)
    c.fill()
  }
  const near = land.countries.filter(seen)
  const been = (x) => countries.has(countryKey(x.name))
  fill(near.filter((x) => !been(x)), ink('land'))
  fill(near.filter(been), ink('been'))
  if (states.size) fill(land.states.filter((x) => states.has(plainName(x.name)) && seen(x)), ink('been'))
  c.strokeStyle = ink('border')
  if (view.zoom > 1.5) {
    c.lineWidth = 0.6
    draw(land.borders.states)
    c.stroke()
  }
  c.lineWidth = 0.9
  draw(land.borders.countries)
  c.stroke()

  // Lines: the quiet ones first, the picked one and what's ahead over them.
  for (const line of [...lines].sort((a, b) => a.strength - b.strength)) {
    c.strokeStyle = ink(line.ahead ? 'ahead' : 'line')
    c.globalAlpha = [0.18, 0.5, 1][line.strength]
    c.lineWidth = line.strength === 2 ? 2.4 : 1.3
    c.setLineDash(line.ahead ? [5, 5] : [])
    draw({ type: 'LineString', coordinates: line.points })
    c.stroke()
  }
  c.setLineDash([])
  c.globalAlpha = 1
  c.strokeStyle = ink('rim')
  c.lineWidth = 1.5
  c.beginPath()
  c.arc(cx, cy, p.scale(), 0, Math.PI * 2)
  c.stroke()
  return p
}

/**
 * pins: [{ id, name, at, kind: 'been' | 'ahead' | 'home', count }], the most important first; `picked` is one's id.
 * lines: [{ id, points, ahead, strength: 0 | 1 | 2 }]. `start` is the view it opens on. `ref` has fly(view).
 * While `placing`, pressing the globe calls onSpot([longitude, latitude]) instead.
 */
export function Globe({ ref, atlas, pins, picked, lines, states, countries, start, onPin, placing = false, spot = null, onSpot, label, children }) {
  const frame = useRef(null)
  const canvas = useRef(null)
  const dots = useRef(new Map())
  const view = useRef(null)
  const flight = useRef(0)
  const size = useRef({ w: 0, h: 0 })
  const [ready, setReady] = useState(false)
  const now = useRef(null)
  now.current = { pins, lines, states, countries, picked, spot }

  const moving = useRef(false)
  const settle = useRef(0)
  const show = () => {
    const s = size.current
    if (!s.w || !view.current) return
    const { pins, lines, states, countries, picked, spot } = now.current
    const p = paint(canvas.current, atlas, s, view.current, moving.current, { lines, states, countries })
    const out = []
    for (const pin of pins) {
      const el = dots.current.get(pin.id)
      if (!el) continue
      const [x, y] = p(pin.at) ?? []
      const on = facing(view.current, pin.at) && x > 4 && y > 4 && x < s.w - 4 && y < s.h - 4
      el.hidden = !on
      if (!on) continue
      el.style.transform = `translate(${Math.round(x * 10) / 10}px, ${Math.round(y * 10) / 10}px)`
      const text = el.lastElementChild
      out.push({ id: pin.id, el, x, y, r: pin.count > 1 ? 10 : 7, w: text.offsetWidth, h: text.offsetHeight })
    }
    const over = [...frame.current.querySelectorAll(':scope > :not(canvas, .gl-pin, .gl-spot)')].map((el) => [el.offsetLeft, el.offsetTop, el.offsetLeft + el.offsetWidth, el.offsetTop + el.offsetHeight])
    const sides = placeNames(out.sort((a, b) => Number(b.id === picked) - Number(a.id === picked)), s, over)
    for (const o of out) o.el.dataset.side = sides[o.id]
    const mark = dots.current.get('spot')
    if (mark) {
      const xy = spot && facing(view.current, spot) ? p(spot) : null
      mark.hidden = !xy
      if (xy) mark.style.transform = `translate(${xy[0]}px, ${xy[1]}px)`
    }
    frame.current.dataset.zoom = view.current.zoom.toFixed(2)
    frame.current.dataset.at = `${view.current.lon.toFixed(1)},${view.current.lat.toFixed(1)}`
  }
  const waiting = useRef(0)
  const soon = () => {
    cancelAnimationFrame(waiting.current)
    waiting.current = requestAnimationFrame(show)
  }
  const stopped = () => {
    moving.current = false
    show()
  }
  const look = (next) => {
    cancelAnimationFrame(flight.current)
    clearTimeout(settle.current)
    view.current = cleanView(next)
    moving.current = true
    settle.current = setTimeout(stopped, 160)
    soon()
  }
  const fly = (to) => {
    cancelAnimationFrame(flight.current)
    const from = view.current
    const goal = typeof to === 'function' ? to(size.current, from) : to
    if (!from || calm()) return look(goal)
    const began = performance.now()
    const go = (t) => {
      const part = Math.min(1, Math.max(0, (t - began) / FLIGHT))
      view.current = between(from, goal, part * part * (3 - 2 * part))
      moving.current = part < 1
      show()
      if (part < 1) flight.current = requestAnimationFrame(go)
    }
    flight.current = requestAnimationFrame(go)
  }
  useImperativeHandle(ref, () => ({ fly }))

  // Its size: from its own box, before any zoom the page is drawn with.
  useLayoutEffect(() => {
    const el = frame.current
    const measure = () => {
      const next = { w: el.clientWidth, h: el.clientHeight }
      if (!next.w || !next.h) return
      size.current = next
      view.current ??= cleanView(start(next))
      show()
      setReady(true)
    }
    measure()
    const watch = new ResizeObserver(measure)
    watch.observe(el)
    return () => {
      watch.disconnect()
      cancelAnimationFrame(flight.current)
      cancelAnimationFrame(waiting.current)
      clearTimeout(settle.current)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [atlas])
  useLayoutEffect(show)
  // The names are measured, so they're placed again once their lettering has arrived; and a new look has new colours.
  useEffect(() => {
    document.fonts?.ready.then(soon)
    const watch = new MutationObserver(soon)
    watch.observe(document.documentElement, { attributes: true })
    return () => watch.disconnect()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // ---------- Turning it ----------
  const fingers = useRef(new Map())
  const moved = useRef(false)
  /** A pointer's place in the globe's own pixels (the page may be drawn smaller, as the Heirloom's are). */
  const spotOf = (e) => {
    const box = frame.current.getBoundingClientRect()
    return [((e.clientX - box.left) * size.current.w) / box.width, ((e.clientY - box.top) * size.current.h) / box.height]
  }
  const down = (e) => {
    if (e.button > 0 || e.target.closest('[data-over]')) return
    if (fingers.current.size === 0) moved.current = false
    fingers.current.set(e.pointerId, spotOf(e))
  }
  const move = (e) => {
    const was = fingers.current.get(e.pointerId)
    if (!was || !view.current) return
    const is = spotOf(e)
    if (!moved.current) {
      if (Math.hypot(is[0] - was[0], is[1] - was[1]) < 5 && fingers.current.size === 1) return
      moved.current = true
      frame.current.setPointerCapture(e.pointerId)
    }
    const other = [...fingers.current].find(([id]) => id !== e.pointerId)?.[1]
    let next = dragged(view.current, (is[0] - was[0]) / (other ? 2 : 1), (is[1] - was[1]) / (other ? 2 : 1), size.current)
    if (other) next = { ...next, zoom: (next.zoom * Math.max(10, Math.hypot(is[0] - other[0], is[1] - other[1]))) / Math.max(10, Math.hypot(was[0] - other[0], was[1] - other[1])) }
    fingers.current.set(e.pointerId, is)
    look(next)
  }
  const up = (e) => fingers.current.delete(e.pointerId)
  // (React's own wheel listener can't stop the page from scrolling.)
  useEffect(() => {
    const el = frame.current
    const wheel = (e) => {
      if (!view.current || e.target.closest('[data-over]')) return
      const zoom = view.current.zoom * Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : e.ctrlKey ? 0.01 : 0.002))
      // As far as it goes: the page may scroll on.
      if ((zoom <= 1 && view.current.zoom <= 1) || (zoom >= CLOSEST && view.current.zoom >= CLOSEST)) return
      e.preventDefault()
      look({ ...view.current, zoom })
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const closer = (by) => fly((_, v) => cleanView({ ...v, zoom: v.zoom * by }))
  const keys = (e) => {
    if (e.target !== frame.current) return
    const turn = { ArrowLeft: [NUDGE, 0], ArrowRight: [-NUDGE, 0], ArrowUp: [0, NUDGE], ArrowDown: [0, -NUDGE] }[e.key]
    if (turn) look(dragged(view.current, ...turn, size.current))
    else if (e.key === '+' || e.key === '=') closer(1.6)
    else if (e.key === '-') closer(1 / 1.6)
    else return
    e.preventDefault()
    e.stopPropagation() // (in the Heirloom the arrow keys turn the page)
  }
  const pressed = (e) => {
    if (!placing || moved.current || e.target.closest('[data-over]')) return
    const at = spotAt(view.current, size.current, spotOf(e))
    if (at) onSpot(at.map((n) => Math.round(n * 1000) / 1000))
  }
  const keep = (id) => (el) => (el ? dots.current.set(id, el) : dots.current.delete(id))
  return (
    <div
      ref={frame}
      className={`gl-frame ${placing ? 'is-placing' : ''} ${ready ? '' : 'is-waiting'}`}
      role="group"
      aria-label={label}
      tabIndex={0}
      data-testid="globe"
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onKeyDown={keys}
      onClick={pressed}
    >
      <canvas ref={canvas} aria-hidden="true" />
      {pins.map((pin) => (
        <button
          key={pin.id}
          ref={keep(pin.id)}
          type="button"
          hidden
          className={`gl-pin is-${pin.kind} ${pin.count > 1 ? 'is-often' : ''}`}
          aria-pressed={picked === pin.id}
          aria-label={pin.count > 1 ? `${pin.name}, ${pin.count} visits` : pin.name}
          data-testid="globe-pin"
          onClick={() => !placing && !moved.current && onPin(pin.id)}
        >
          <i>{pin.count > 1 ? pin.count : ''}</i>
          <span>{pin.name}</span>
        </button>
      ))}
      {placing && <span ref={keep('spot')} className="gl-spot" hidden aria-hidden="true" />}
      <div className="gl-zoom" data-over>
        <button type="button" onClick={() => closer(1.6)} aria-label="Closer">
          +
        </button>
        <button type="button" onClick={() => closer(1 / 1.6)} aria-label="Farther">
          −
        </button>
      </div>
      {children}
    </div>
  )
}
