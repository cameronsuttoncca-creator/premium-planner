// How the globe is looked at (Step 289): a view is { lon, lat, zoom }, the spot in the middle and how close it is
// (1 = the whole globe). Closer in, the globe leans back a little, so its edge still shows above the land.

import { geoDistance, geoOrthographic } from 'd3-geo'

export const CLOSEST = 60
const RAD = Math.PI / 180
const LEAN = 32
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n))
const around = (lon) => ((((lon + 180) % 360) + 360) % 360) - 180

export const cleanView = ({ lon, lat, zoom }) => ({ lon: around(lon), lat: clamp(lat, -85, 85), zoom: clamp(zoom, 1, CLOSEST) })
export const radiusOf = ({ w, h }) => Math.max(40, Math.min(w, h) * 0.46)
const leanOf = (zoom) => LEAN * clamp((zoom - 1) / 1.5, 0, 1)

/** d3's projection for a view of this size. */
export function projectionFor(view, size) {
  const scale = radiusOf(size) * view.zoom
  const lean = leanOf(view.zoom)
  return geoOrthographic()
    .rotate([-view.lon, lean - view.lat])
    .scale(scale)
    .translate([size.w / 2, size.h / 2 + scale * Math.sin(lean * RAD)])
    .clipAngle(90)
    .clipExtent([[-20, -20], [size.w + 20, size.h + 20]])
    .precision(0.6)
}

/** Is this spot on the side facing us? */
export const facing = (view, at) => geoDistance([view.lon, view.lat - leanOf(view.zoom)], at) < 88 * RAD

/** Turned by dragging this many pixels. */
export function dragged(view, dx, dy, size) {
  const scale = radiusOf(size) * view.zoom
  return cleanView({ ...view, lon: view.lon - dx / scale / RAD / Math.max(0.25, Math.cos(view.lat * RAD)), lat: view.lat + dy / scale / RAD / Math.cos(leanOf(view.zoom) * RAD) })
}

/** The spot under these pixels, or null off the globe's edge. */
export function spotAt(view, size, [x, y]) {
  const p = projectionFor(view, size)
  const [cx, cy] = p.translate()
  if (Math.hypot(x - cx, y - cy) > p.scale()) return null
  const at = p.invert([x, y])
  return at?.every(Number.isFinite) ? at : null
}

/** The closest view that shows all of these spots, or the whole globe. */
export function viewOf(points, size, { closest = 7, room = 0.8 } = {}) {
  if (!points.length) return { lon: -40, lat: 22, zoom: 1 }
  const [first] = points
  const lons = points.map(([lon]) => first[0] + around(lon - first[0])) // side by side, even across the date line
  const lats = points.map(([, lat]) => lat)
  const mid = (l) => (Math.min(...l) + Math.max(...l)) / 2
  let view = cleanView({ lon: mid(lons), lat: mid(lats), zoom: 1 })
  if (points.some((p) => geoDistance(p, [view.lon, view.lat]) > 65 * RAD)) return view
  view.zoom = closest
  for (let i = 0; i < 30; i++) {
    const p = projectionFor(view, size).clipAngle(null).clipExtent(null)
    const xy = points.map(p)
    const [w, h] = [0, 1].map((k) => Math.max(...xy.map((q) => q[k])) - Math.min(...xy.map((q) => q[k])))
    const [x, y] = [0, 1].map((k) => mid(xy.map((q) => q[k])))
    const over = Math.max(w / (size.w * room), h / (size.h * room))
    view = dragged(view, size.w / 2 - x, size.h / 2 - y, size)
    if (over <= 1.01) break
    view = cleanView({ ...view, zoom: Math.max(1, view.zoom / over) })
    if (view.zoom === 1) break
  }
  return view
}

/** Part of the way from one view to another, the short way round. */
export const between = (a, b, t) => cleanView({ lon: a.lon + around(b.lon - a.lon) * t, lat: a.lat + (b.lat - a.lat) * t, zoom: Math.exp(Math.log(a.zoom) + (Math.log(b.zoom) - Math.log(a.zoom)) * t) })

/**
 * Which names fit without lying over each other or a dot. `pins`: [{ id, x, y, r, w, h }], the most important first; `used` boxes
 * ([left, top, right, bottom]) are already used, by the buttons over the globe. Returns { id: side }, with '' where there's no room.
 */
export function placeNames(pins, size, used = []) {
  const taken = [...pins.map((p) => [p.x - p.r, p.y - p.r, p.x + p.r, p.y + p.r]), ...used]
  const free = (box, own) => box[0] >= 2 && box[1] >= 2 && box[2] <= size.w - 2 && box[3] <= size.h - 2 && taken.every((t, i) => i === own || box[2] < t[0] || box[0] > t[2] || box[3] < t[1] || box[1] > t[3])
  const out = {}
  pins.forEach((p, i) => {
    const gap = p.r + 3
    const boxes = {
      right: [p.x + gap, p.y - p.h / 2, p.x + gap + p.w, p.y + p.h / 2],
      left: [p.x - gap - p.w, p.y - p.h / 2, p.x - gap, p.y + p.h / 2],
      above: [p.x - p.w / 2, p.y - gap - p.h, p.x + p.w / 2, p.y - gap],
      below: [p.x - p.w / 2, p.y + gap, p.x + p.w / 2, p.y + gap + p.h],
    }
    const side = Object.keys(boxes).find((k) => free(boxes[k], i)) ?? ''
    out[p.id] = side
    if (side) taken.push(boxes[side])
  })
  return out
}
