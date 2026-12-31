// What you set on Travel's Map yourself (Step 289): travel.atlas = { home: { name, at } or null, pins: { key: { at } } }.
// `at` is [longitude, latitude]; the keys are the places' in atlas.js. Read with the rest of your data, so it's kept apart
// from the map itself, which is only read in when you open it.

const MAX_PINS = 500
const round = (n) => Math.round(n * 1000) / 1000
const cleanAt = (at) => (Array.isArray(at) && at.length === 2 && at.every((n) => Number.isFinite(n)) && Math.abs(at[0]) <= 180 && Math.abs(at[1]) <= 90 ? at.map(round) : null)

export function normalizeAtlas(raw) {
  const r = raw && typeof raw === 'object' ? raw : {}
  const at = cleanAt(r.home?.at)
  const home = at ? { name: typeof r.home.name === 'string' ? r.home.name.trim().slice(0, 80) : '', at } : null
  const pins = {}
  if (r.pins && typeof r.pins === 'object' && !Array.isArray(r.pins))
    for (const [key, pin] of Object.entries(r.pins).slice(0, MAX_PINS)) {
      const spot = cleanAt(pin?.at)
      if (spot && key) pins[key.slice(0, 200)] = { at: spot }
    }
  return { home, pins }
}
export const setHome = (atlas, home) => normalizeAtlas({ ...atlas, home })
export const setPin = (atlas, key, at) => normalizeAtlas({ ...atlas, pins: { ...atlas.pins, [key]: { at } } })
