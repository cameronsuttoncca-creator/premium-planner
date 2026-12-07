// The desktop Dashboard layout (Step 46): which tiles show, in what order, and how wide.
//
// Saved in the data as `dashboard`: null means the starting layout; otherwise
// { v, tiles: [{ id, size, height? }], hidden: [id], lineUp? }. Step 49: the grid has 4
// columns; size is how many a tile spans (1 Small, 2 Medium, 3 Large, 4 Full). v is the
// layout version: a layout saved before Step 49 (no v) or Step 50 (v 2) is replaced once by the new starting layout. height (Step 47) is a set height
// in pixels, or missing for "Fit" (as tall as its content). lineUp stretches Fit tiles to
// the tallest tile in their row. Tiles fill each row left to right in order,
// and a tile that doesn't fit what's left of a row starts the next row (as the browser's
// grid places them). The phone's Home has its own settings and doesn't use this.

export const COLUMNS = 4
export const LAYOUT_VERSION = 3

export const SIZES = [
  { id: 1, label: 'Small' },
  { id: 2, label: 'Medium' },
  { id: 3, label: 'Large' },
  { id: 4, label: 'Full' },
]

/** Every desktop tile, in the starting order, with its starting size. `hidden` ones start in "Hidden tiles". */
export const DASH_TILES = [
  { id: 'net-worth', name: 'Net worth', size: 1 },
  { id: 'income', name: 'Income', size: 1 },
  { id: 'spent', name: 'Spending', size: 1 },
  { id: 'bills-due', name: 'Bills to pay', size: 1 },
  { id: 'pnl', name: 'Profit & loss', size: 2 },
  { id: 'where', name: 'Where it went', size: 1 },
  { id: 'adviser', name: "Adviser's note", size: 1 },
  { id: 'bill-table', name: 'Bills this month', size: 2 },
  { id: 'statement', name: 'Statement', size: 1 },
  { id: 'agenda', name: "Today's agenda", size: 1 },
  { id: 'goals', name: 'Goals', size: 4 },
  { id: 'bills', name: 'Bills & payments', size: 1, hidden: true },
  { id: 'today', name: 'Today', size: 2, hidden: true },
  { id: 'cash-flow', name: 'Cash flow', size: 1, hidden: true },
  { id: 'accounts', name: 'Accounts', size: 1, hidden: true },
  { id: 'dates', name: 'Important dates', size: 1, hidden: true },
  { id: 'spending', name: 'Spending by category', size: 1, hidden: true },
  { id: 'income-spending', name: 'Income vs spending', size: 1, hidden: true },
  { id: 'health', name: 'Health', size: 1, hidden: true },
  { id: 'insights', name: 'Money insights', size: 1, hidden: true },
  { id: 'travel', name: 'Next trip', size: 1, hidden: true },
  { id: 'finance', name: 'Other Financials', size: 1, hidden: true },
  { id: 'stats', name: 'Your stats', size: 1, hidden: true },
  { id: 'week', name: 'This week', size: 4, hidden: true },
  { id: 'habits', name: 'Habits & routines', size: 2, hidden: true },
  { id: 'projects', name: 'Projects', size: 1, hidden: true },
  { id: 'waiting', name: 'Waiting on others', size: 1, hidden: true },
]

const KNOWN = new Map(DASH_TILES.map((t) => [t.id, t]))
export const tileName = (id) => KNOWN.get(id)?.name ?? id

/** Set heights snap to this many pixels and stay between MIN_HEIGHT and MAX_HEIGHT. */
export const HEIGHT_STEP = 20
export const MIN_HEIGHT = 100
export const MAX_HEIGHT = 1400

/** A height rounded to the step and kept in range; null for anything that isn't a number. */
export function snapHeight(px) {
  const n = Number(px)
  if (px == null || px === '' || !Number.isFinite(n)) return null
  return Math.min(MAX_HEIGHT, Math.max(MIN_HEIGHT, Math.round(n / HEIGHT_STEP) * HEIGHT_STEP))
}

const cleanSize = (size, fallback) => (Number.isInteger(size) && size >= 1 && size <= COLUMNS ? size : fallback)

/** The starting layout. */
export const defaultLayout = () => ({
  v: LAYOUT_VERSION,
  tiles: DASH_TILES.map(({ id, size }) => ({ id, size })),
  hidden: DASH_TILES.filter((t) => t.hidden).map((t) => t.id),
  lineUp: true,
})

/**
 * Check and clean a saved layout. Unknown tiles are dropped, repeats removed, and any tile
 * added to the app later appears at the end. Returns null for "the starting layout"
 * (also for a layout from before Step 49, which had 3 columns, or before Step 50).
 */
export function normalizeDashLayout(raw) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.tiles) || raw.v !== LAYOUT_VERSION) return null
  const seen = new Set()
  const tiles = []
  for (const t of raw.tiles) {
    if (!t || !KNOWN.has(t.id) || seen.has(t.id)) continue
    seen.add(t.id)
    const tile = { id: t.id, size: cleanSize(t.size, KNOWN.get(t.id).size) }
    const height = snapHeight(t.height)
    if (height) tile.height = height
    tiles.push(tile)
  }
  for (const t of DASH_TILES) if (!seen.has(t.id)) tiles.push({ id: t.id, size: t.size })
  const hidden = [...new Set((Array.isArray(raw.hidden) ? raw.hidden : []).filter((id) => KNOWN.has(id)))]
  const layout = { v: LAYOUT_VERSION, tiles, hidden }
  return raw.lineUp === true ? { ...layout, lineUp: true } : layout
}

/** The layout to use (the saved one, or the starting one). */
export const layoutOf = (saved) => normalizeDashLayout(saved) ?? defaultLayout()

/** The tiles that show, in order: [{ id, size }]. */
export const visibleTiles = (layout) => layout.tiles.filter((t) => !layout.hidden.includes(t.id))

/** Where each showing tile lands: { [id]: { row, col } } (both from 0). */
export function placeTiles(tiles) {
  const at = {}
  let row = 0
  let col = 0
  for (const t of tiles) {
    if (col + t.size > COLUMNS) {
      row++
      col = 0
    }
    at[t.id] = { row, col }
    col += t.size
    if (col >= COLUMNS) {
      row++
      col = 0
    }
  }
  return at
}

/** Move a tile so it sits just before (or after) another one. */
export function moveTile(layout, id, targetId, after = false) {
  if (id === targetId) return layout
  const tile = layout.tiles.find((t) => t.id === id)
  if (!tile) return layout
  const rest = layout.tiles.filter((t) => t.id !== id)
  const i = rest.findIndex((t) => t.id === targetId)
  if (i === -1) return layout
  rest.splice(after ? i + 1 : i, 0, tile)
  return { ...layout, tiles: rest }
}

/**
 * Move a showing tile one step: 'left' / 'right' swap it with its neighbour; 'up' / 'down'
 * put it in the row above or below, nearest the column it is in now. Hidden tiles keep
 * their place in the list.
 */
export function nudgeTile(layout, id, dir) {
  const shown = visibleTiles(layout)
  const i = shown.findIndex((t) => t.id === id)
  if (i === -1) return layout
  if (dir === 'left') return i === 0 ? layout : moveTile(layout, id, shown[i - 1].id)
  if (dir === 'right') return i === shown.length - 1 ? layout : moveTile(layout, id, shown[i + 1].id, true)
  // Up / down: try every place in the list and keep the one that puts the tile in the
  // nearest row above (or below), as close as possible to its column and its old place.
  const { row, col } = placeTiles(shown)[id]
  const others = shown.filter((t) => t.id !== id)
  let best = null
  for (let k = 0; k <= others.length; k++) {
    const order = [...others.slice(0, k), shown[i], ...others.slice(k)]
    const p = placeTiles(order)[id]
    if (dir === 'up' ? p.row >= row : p.row <= row) continue
    const score = [Math.abs(p.row - row), Math.abs(p.col - col), Math.abs(k - i)]
    if (!best || better(score, best.score) < 0) best = { k, score }
  }
  if (!best) return layout
  if (best.k === 0) return moveTile(layout, id, others[0].id)
  return moveTile(layout, id, others[best.k - 1].id, true)
}

// Compare [a, b, c] scores: smaller first number wins, then the second, then the third.
const better = (x, y) => x[0] - y[0] || x[1] - y[1] || x[2] - y[2]

export const canNudge = (layout, id, dir) => nudgeTile(layout, id, dir) !== layout

export const resizeTile = (layout, id, size) => ({
  ...layout,
  tiles: layout.tiles.map((t) => (t.id === id ? { ...t, size: cleanSize(size, t.size) } : t)),
})

export const hideTile = (layout, id) => (layout.hidden.includes(id) ? layout : { ...layout, hidden: [...layout.hidden, id] })

/** Set a tile's height in pixels (snapped), or null for Fit. */
export function setTileHeight(layout, id, px) {
  const height = snapHeight(px)
  return {
    ...layout,
    tiles: layout.tiles.map((t) => {
      if (t.id !== id) return t
      const { height: _old, ...rest } = t
      return height ? { ...rest, height } : rest
    }),
  }
}

/** Taller / Shorter buttons: change the height by `delta` from what the tile is now (`current` pixels). */
export const stepTileHeight = (layout, id, current, delta) => setTileHeight(layout, id, (current ?? MIN_HEIGHT) + delta)

/** The "Line up rows" switch. */
export function setLineUp(layout, on) {
  const { lineUp: _old, ...rest } = layout
  return on ? { ...rest, lineUp: true } : rest
}

/** Show a hidden tile again; it goes back to the end so it's easy to find. */
export function showTile(layout, id) {
  if (!layout.hidden.includes(id)) return layout
  const tile = layout.tiles.find((t) => t.id === id)
  return { ...layout, tiles: [...layout.tiles.filter((t) => t.id !== id), tile], hidden: layout.hidden.filter((h) => h !== id) }
}
