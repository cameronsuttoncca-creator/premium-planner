// Where in the world a place is, from its name (Step 289). The outlines, towns and sights all come with the app, so
// nothing about your trips is looked up online. `loadAtlas()` reads them in the first time the Map is opened.

import { geoArea, geoBounds, geoCentroid } from 'd3-geo'
import { feature, mesh } from 'topojson-client'
import { LANDMARKS } from './landmarks'
import { countryKey, isUS, plainName } from './names'

const US = 'United States'
const STATE_CODES = { AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California', CO: 'Colorado', CT: 'Connecticut', DE: 'Delaware', DC: 'District of Columbia', FL: 'Florida', GA: 'Georgia', HI: 'Hawaii', ID: 'Idaho', IL: 'Illinois', IN: 'Indiana', IA: 'Iowa', KS: 'Kansas', KY: 'Kentucky', LA: 'Louisiana', ME: 'Maine', MD: 'Maryland', MA: 'Massachusetts', MI: 'Michigan', MN: 'Minnesota', MS: 'Mississippi', MO: 'Missouri', MT: 'Montana', NE: 'Nebraska', NV: 'Nevada', NH: 'New Hampshire', NJ: 'New Jersey', NM: 'New Mexico', NY: 'New York', NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio', OK: 'Oklahoma', OR: 'Oregon', PA: 'Pennsylvania', RI: 'Rhode Island', SC: 'South Carolina', SD: 'South Dakota', TN: 'Tennessee', TX: 'Texas', UT: 'Utah', VT: 'Vermont', VA: 'Virginia', WA: 'Washington', WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming' }

/** The middle of a country or state: of its biggest piece, so islands far away don't pull it into the sea. */
function middle(f) {
  const { type, coordinates } = f.geometry
  if (type !== 'MultiPolygon') return geoCentroid(f)
  const parts = coordinates.map((c) => ({ type: 'Polygon', coordinates: c }))
  return geoCentroid(parts.reduce((a, b) => (geoArea(b) > geoArea(a) ? b : a)))
}

/** The same outlines with fewer corners: none nearer than `gap` degrees to the last, so they are quicker to draw. */
function coarser(world, gap) {
  const [kx, ky] = world.transform.scale
  const arcs = world.arcs.map((arc) => {
    let [x, y, px, py] = [0, 0, 0, 0]
    const out = []
    arc.forEach(([dx, dy], i) => {
      x += dx
      y += dy
      if (i > 0 && i < arc.length - 1 && Math.hypot((x - px) * kx, (y - py) * ky) < gap) return
      out.push([x - px, y - py])
      px = x
      py = y
    })
    return out
  })
  return { ...world, arcs }
}
/** What's left of a country: pieces too small to have a shape now are left out (one could be read as the whole globe). */
function whole(f) {
  const { type, coordinates } = f.geometry
  const parts = (type === 'MultiPolygon' ? coordinates : [coordinates]).filter((rings) => {
    const area = geoArea({ type: 'Polygon', coordinates: [rings[0]] })
    return area > 1e-9 && area < Math.PI
  })
  return parts.length ? { ...f, geometry: { type: 'MultiPolygon', coordinates: parts } } : null
}
const GAPS = [0.5, 0.2, 0] // degrees between corners, the simplest first

/** `{ find, findWritten, search, countries, outlines }` from the two files. */
export function makeAtlas(world, { names, towns }) {
  const drawings = new Map()
  /** { countries, states, borders } drawn as simply as they can be while nothing is off by more than `slack` degrees. */
  function outlines(slack) {
    const gap = GAPS.find((g) => g <= slack)
    if (!drawings.has(gap)) {
      const w = gap ? coarser(world, gap) : world
      const read = (key) =>
        feature(w, w.objects[key])
          .features.map((f) => ({ name: f.properties.n, shape: gap ? whole(f) : f }))
          .filter((x) => x.shape)
      const lines = (key) => mesh(w, w.objects[key], (a, b) => a !== b)
      drawings.set(gap, { countries: read('countries'), states: read('states'), borders: { countries: lines('countries'), states: lines('states') } })
    }
    return drawings.get(gap)
  }
  const { countries, states } = outlines(0)
  const countryOf = new Map(countries.map((c) => [plainName(c.name), c]))
  const stateOf = new Map(states.map((s) => [plainName(s.name), s]))
  for (const [code, name] of Object.entries(STATE_CODES)) stateOf.set(code.toLowerCase(), stateOf.get(plainName(name)))

  // Every town and sight under its plain name: { name, country, state, at, rank } (rank 0 = the biggest of its area)
  const byName = new Map()
  const all = []
  const add = (entry, words) => {
    all.push([plainName(entry.name), entry])
    for (const w of words) {
      const k = plainName(w)
      if (!byName.has(k)) byName.set(k, [])
      byName.get(k).push(entry)
    }
  }
  const sights = []
  for (const [name, country, lon, lat, other = ''] of LANDMARKS) {
    const entry = { name, country, state: '', at: [lon, lat], rank: -1 }
    const words = [name, ...other.split('|').filter(Boolean)]
    add(entry, words)
    for (const w of words) sights.push([plainName(w), entry])
  }
  for (const [where, list] of Object.entries(towns)) {
    const [c, code] = where.split('-')
    list.split(';').forEach((t, rank) => {
      const [name, lon, lat] = t.split('|')
      add({ name, country: names[c], state: STATE_CODES[code] ?? '', at: [lon / 100, lat / 100], rank }, [name])
    })
  }

  const boxes = new Map()
  /** Is this sight in that state (or just off its coast)? */
  const near = (at, state) => {
    if (!boxes.has(state)) boxes.set(state, geoBounds(state.shape))
    const [[w, s], [e, n]] = boxes.get(state)
    const lon = w > e && at[0] < 0 ? at[0] + 360 : at[0]
    return lon > w - 0.6 && lon < (w > e ? e + 360 : e) + 0.6 && at[1] > s - 0.6 && at[1] < n + 0.6
  }
  const fits = (x, state, country) =>
    (!country || countryKey(x.country) === country) && (!state || (countryKey(x.country) === 'united states' && (x.state ? plainName(x.state) === plainName(state.name) : near(x.at, state))))

  /**
   * { at, country, state, rough } for a place's name, with its state and country if they're known; null if it isn't
   * here. `rough`: only its state or country was found, so it's in the middle of that.
   */
  function find(text, { state = '', country = '' } = {}) {
    const words = plainName(String(text ?? '').replace(/\([^)]*\)/g, ' '))
    const st = country && !isUS(country) ? undefined : stateOf.get(plainName(state))
    const land = country ? countryKey(country) : st ? 'united states' : ''
    if (words) {
      const hits = (byName.get(words) ?? []).filter((x) => fits(x, st, land))
      // A town in a state you named comes before a famous sight; a bare name is the famous one.
      const best = hits.sort((a, b) => (st ? (a.state ? 0 : 1) - (b.state ? 0 : 1) : 0) || a.rank - b.rank)[0]
      if (best) return { ...best, rough: false }
      const inside = sights.filter(([w, x]) => ` ${words} `.includes(` ${w} `) && w.length > 5 && fits(x, st, land)).sort((a, b) => b[0].length - a[0].length)[0]
      if (inside) return { ...inside[1], rough: false }
    }
    const area = st ?? countryOf.get(land) ?? (words && !land ? (stateOf.get(words.length > 2 ? words : '') ?? countryOf.get(countryKey(words))) : null)
    if (!area) return null
    const inUS = states.includes(area)
    return { name: area.name, country: inUS ? US : area.name, state: inUS ? area.name : '', at: middle(area.shape).map((n) => Math.round(n * 100) / 100), rough: true }
  }

  /** "Galveston, Texas" or "Cozumel, Mexico": the place, then what it's in. */
  function findWritten(text) {
    const [first, ...rest] = String(text ?? '').split(',').map((t) => t.trim()).filter(Boolean)
    if (!first) return null
    const last = rest.at(-1) ?? ''
    const state = stateOf.has(plainName(last)) ? last : rest.length > 1 && stateOf.has(plainName(rest.at(-2))) ? rest.at(-2) : ''
    const country = countryOf.has(countryKey(last)) && !(state && state === last) ? last : ''
    return find(first, { state, country })
  }

  /** What you might mean while typing: up to `n` places, the exact and the well known first. */
  function search(typed, n = 6) {
    const [first, area = ''] = String(typed ?? '').split(',').map(plainName)
    if (first.length < 2) return []
    const inArea = (x) => !area || [x.country, x.state].some((v) => plainName(v).startsWith(area)) || (area.length === 2 && plainName(stateOf.get(area)?.name) === plainName(x.state || '-'))
    const seen = new Set()
    return all
      .filter(([w, x]) => w.startsWith(first) && inArea(x))
      .sort(([a, x], [b, y]) => (b === first) - (a === first) || x.rank - y.rank || a.localeCompare(b))
      .map(([, x]) => ({ name: x.name, where: x.state || x.country, at: x.at }))
      .filter((x) => !seen.has(`${x.name}|${x.where}`) && seen.add(`${x.name}|${x.where}`))
      .slice(0, n)
  }

  return { find, findWritten, search, countries, outlines }
}

let loading = null
export function loadAtlas() {
  loading ??= Promise.all([import('./world.json'), import('./towns.json')]).then(
    ([world, towns]) => makeAtlas(world.default, towns.default),
    (e) => {
      loading = null // so the next visit tries again
      throw e
    },
  )
  return loading
}
