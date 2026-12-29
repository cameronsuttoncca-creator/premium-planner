// Draws a port's offline map (Step 261) from OpenStreetMap and saves it in src/lib/ports/.
// Run by hand when a port is added:  node scripts/port-map.mjs cozumel -86.985,20.472,-86.940,20.516
// The four numbers are the map's edges: west, south, east, north. `--from file.osm` reads a downloaded extract instead.
// The app only ever reads the saved file, so its maps need no internet. © OpenStreetMap contributors (ODbL).

import { readFileSync, writeFileSync } from 'node:fs'

const [id, edges, flag, file] = process.argv.slice(2)
const [W, S, E, N] = (edges ?? '').split(',').map(Number)
if (!/^[a-z-]+$/.test(id ?? '') || ![W, S, E, N].every(Number.isFinite)) {
  console.error('Usage: node scripts/port-map.mjs <port> <west,south,east,north> [--from file.osm]')
  process.exit(1)
}
const xml = flag === '--from' ? readFileSync(file, 'utf8') : await (await fetch(`https://api.openstreetmap.org/api/0.6/map?bbox=${edges}`)).text()

// ---------- Reading the extract ----------
const attr = (s, k) => s.match(new RegExp(` ${k}="([^"]*)"`))?.[1]
const nodes = new Map()
for (const [, head] of xml.matchAll(/<node( [^>]*?)\/?>/g)) nodes.set(attr(head, 'id'), [Number(attr(head, 'lon')), Number(attr(head, 'lat'))])
const ways = new Map()
for (const [, head, body] of xml.matchAll(/<way( [^>]*)>([\s\S]*?)<\/way>/g)) {
  const points = [...body.matchAll(/<nd ref="(\d+)"/g)].map(([, r]) => nodes.get(r)).filter(Boolean)
  ways.set(attr(head, 'id'), { points, tags: Object.fromEntries([...body.matchAll(/<tag k="([^"]*)" v="([^"]*)"/g)].map(([, k, v]) => [k, v])) })
}

// ---------- Fitting it to the map ----------
const WIDE = 1000
const k = WIDE / (E - W)
const ky = k / Math.cos((((N + S) / 2) * Math.PI) / 180)
const height = Math.round((N - S) * ky)
const at = ([lon, lat]) => [(lon - W) * k, (N - lat) * ky]

/** Leaves out points that make no visible difference (Douglas-Peucker). */
function simpler(p, slack) {
  if (p.length < 3) return p
  const [a, b] = [p[0], p[p.length - 1]]
  const len = Math.hypot(b[0] - a[0], b[1] - a[1])
  let worst = 0
  let far = 0
  for (let i = 1; i < p.length - 1; i++) {
    const d = len ? Math.abs((b[0] - a[0]) * (a[1] - p[i][1]) - (a[0] - p[i][0]) * (b[1] - a[1])) / len : Math.hypot(p[i][0] - a[0], p[i][1] - a[1])
    if (d > worst) [worst, far] = [d, i]
  }
  return worst <= slack ? [a, b] : [...simpler(p.slice(0, far + 1), slack).slice(0, -1), ...simpler(p.slice(far), slack)]
}
const closed = (p) => p.length > 3 && p[0][0] === p[p.length - 1][0] && p[0][1] === p[p.length - 1][1]
const inside = ([x, y]) => x >= 0 && x <= WIDE && y >= 0 && y <= height
const area = (p) => Math.abs(p.reduce((n, [x, y], i) => { const [u, v] = p[(i + 1) % p.length]; return n + x * v - u * y }, 0) / 2) // prettier-ignore
const draw = (p, shut) => {
  const r = p.map(([x, y]) => `${Math.round(x * 10) / 10} ${Math.round(y * 10) / 10}`)
  return `M${r.join('L')}${shut ? 'Z' : ''}`
}
/** The part of a line from a to b that's on the map, or null. */
function clip(a, b) {
  let [t0, t1] = [0, 1]
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]]
  for (const [p, q] of [[-dx, a[0]], [dx, WIDE - a[0]], [-dy, a[1]], [dy, height - a[1]]]) { // prettier-ignore
    if (p === 0) {
      if (q < 0) return null
    } else if (p < 0) t0 = Math.max(t0, q / p)
    else t1 = Math.min(t1, q / p)
  }
  return t0 >= t1 ? null : [t0, t1].map((t) => [a[0] + t * dx, a[1] + t * dy])
}
/** A line cut to the map: the pieces of it that show. */
function pieces(p) {
  const out = []
  let run = null
  for (let i = 1; i < p.length; i++) {
    const seg = clip(p[i - 1], p[i])
    if (!seg) { run = null; continue } // prettier-ignore
    if (run && Math.hypot(run[run.length - 1][0] - seg[0][0], run[run.length - 1][1] - seg[0][1]) < 1e-6) run.push(seg[1])
    else out.push((run = [...seg]))
  }
  return out
}

// ---------- The land: the coast's lines joined up, with the land on their left ----------
const coast = [...ways.values()].filter((w) => w.tags.natural === 'coastline' && w.points.length > 1).map((w) => [...w.points])
const lines = []
const same = (a, b) => a[0] === b[0] && a[1] === b[1]
while (coast.length) {
  const line = coast.shift()
  for (let i; (i = coast.findIndex((c) => same(c[0], line[line.length - 1]) || same(c[c.length - 1], line[0]))) >= 0 && !same(line[0], line[line.length - 1]); ) {
    const [c] = coast.splice(i, 1)
    if (same(c[0], line[line.length - 1])) line.push(...c.slice(1))
    else line.unshift(...c.slice(0, -1))
  }
  lines.push(line)
}
const land = []
const open = []
for (const line of lines.map((l) => l.map(at))) {
  if (closed(line) && line.every(inside)) land.push(line)
  else {
    const parts = pieces(line)
    if (closed(line) && parts.length > 1 && Math.hypot(parts[0][0][0] - parts.at(-1).at(-1)[0], parts[0][0][1] - parts.at(-1).at(-1)[1]) < 1e-6) parts[0].unshift(...parts.pop().slice(0, -1))
    open.push(...parts.filter((p) => p.length > 1))
  }
}
// How far round the map's edge a point is, going the way that keeps the land on the left (down the west side first).
const round = 2 * (WIDE + height)
const corners = [[0, height], [WIDE, height], [WIDE, 0], [0, 0]] // prettier-ignore
const along = ([x, y]) => {
  const e = 0.01
  if (x <= e) return y
  if (y >= height - e) return height + x
  if (x >= WIDE - e) return height + WIDE + (height - y)
  return height * 2 + WIDE + (WIDE - x)
}
const cornerAt = [height, height + WIDE, 2 * height + WIDE, round]
const ahead = (from, to) => (((to - from) % round) + round) % round
const left = [...open]
while (left.length) {
  const ring = [...left.shift()]
  const begin = along(ring[0])
  for (;;) {
    const here = along(ring[ring.length - 1])
    const next = left.map((l, i) => ({ i, d: ahead(here, along(l[0])) })).sort((a, b) => a.d - b.d)[0]
    const home = ahead(here, begin)
    const to = next && next.d < home ? next.d : home
    ring.push(...corners.map((c, i) => ({ c, d: ahead(here, cornerAt[i]) })).filter((x) => x.d < to).sort((a, b) => a.d - b.d).map((x) => x.c)) // prettier-ignore
    if (!next || next.d >= home) break
    ring.push(...left.splice(next.i, 1)[0])
  }
  land.push(ring)
}

// ---------- Everything on it ----------
const layers = { land: land.map((p) => draw(simpler(p, 0.5), true)), green: [], sand: [], water: [], pier: [], pierLine: [], road: [], street: [], path: [], building: [] }
const MAIN = ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'primary_link', 'secondary_link']
const SMALL = ['residential', 'unclassified', 'living_street', 'pedestrian', 'service']
const PATHS = ['footway', 'path', 'track', 'cycleway', 'steps']
for (const { points, tags: t } of ways.values()) {
  const p = points.map(at)
  if (p.length < 2 || !p.some(inside)) continue
  const shut = closed(p)
  const shape = (layer, least, slack = 0.5) => shut && area(p) >= least && layers[layer].push(draw(simpler(p, slack), true))
  const line = (layer) => pieces(p).forEach((x) => x.length > 1 && layers[layer].push(draw(simpler(x, 0.4), false)))
  if (t.man_made === 'pier') t.area === 'yes' ? shape('pier', 1, 0.2) : line('pierLine')
  else if (t.building) shape('building', 14, 0.4)
  else if (t.natural === 'beach' || t.natural === 'sand') shape('sand', 20)
  else if (['wood', 'scrub', 'wetland', 'grassland'].includes(t.natural) || ['park', 'garden', 'golf_course'].includes(t.leisure) || ['forest', 'grass', 'recreation_ground'].includes(t.landuse)) shape('green', 60)
  else if (t.natural === 'water' || t.leisure === 'swimming_pool') shape('water', 8, 0.3)
  else if (MAIN.includes(t.highway)) line('road')
  else if (SMALL.includes(t.highway) && t.service !== 'parking_aisle' && t.service !== 'driveway') line('street')
  else if (PATHS.includes(t.highway) && t.footway !== 'crossing') line('path')
}
const map = { box: [W, S, E, N], width: WIDE, height, layers: Object.fromEntries(Object.entries(layers).map(([name, list]) => [name, list.join('')])) }
const out = new URL(`../src/lib/ports/${id}.json`, import.meta.url)
writeFileSync(out, `${JSON.stringify(map)}\n`)
console.log(`${id}: ${WIDE} × ${height}, ${Math.round(JSON.stringify(map).length / 1024)} KB, ${land.length} pieces of land`)
