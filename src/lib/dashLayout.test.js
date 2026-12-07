import { describe, expect, it } from 'vitest'
import {
  DASH_TILES,
  LAYOUT_VERSION,
  canNudge,
  defaultLayout,
  hideTile,
  layoutOf,
  moveTile,
  normalizeDashLayout,
  nudgeTile,
  placeTiles,
  resizeTile,
  setLineUp,
  setTileHeight,
  snapHeight,
  stepTileHeight,
  showTile,
  visibleTiles,
} from './dashLayout'
import { normalizeData } from './storage'

const ids = (layout) => visibleTiles(layout).map((t) => t.id)
// A small made-up layout: three rows of four Small tiles.
const grid = () => ({ v: LAYOUT_VERSION, tiles: 'abcdefghijkl'.split('').map((id) => ({ id, size: 1 })), hidden: [] })
const v = LAYOUT_VERSION

describe('desktop Dashboard layout', () => {
  it('starts with the statement layout (older tiles hidden, rows lined up), and cleans a saved layout', () => {
    expect(layoutOf(null)).toEqual(defaultLayout())
    const start = defaultLayout()
    expect(start.tiles).toHaveLength(DASH_TILES.length)
    expect(ids(start)).toEqual(['net-worth', 'income', 'spent', 'bills-due', 'pnl', 'where', 'adviser', 'bill-table', 'statement', 'agenda', 'goals'])
    expect(start.hidden).toContain('health')
    expect(start.hidden).toContain('week')
    expect(start.hidden).toEqual(expect.arrayContaining(['bills', 'today']))
    expect(start.lineUp).toBe(true)
    const at = placeTiles(visibleTiles(start))
    expect(at['net-worth']).toEqual({ row: 0, col: 0 })
    expect(at['bills-due']).toEqual({ row: 0, col: 3 })
    expect(at.pnl).toEqual({ row: 1, col: 0 })
    expect(at.adviser).toEqual({ row: 1, col: 3 })
    expect(at['bill-table']).toEqual({ row: 2, col: 0 })
    expect(at.statement).toEqual({ row: 2, col: 2 })
    expect(at.agenda).toEqual({ row: 2, col: 3 })
    expect(at.goals).toEqual({ row: 3, col: 0 }) // full width underneath
    const saved = normalizeDashLayout({
      v,
      tiles: [{ id: 'week', size: 2 }, { id: 'nope', size: 1 }, { id: 'today', size: 9 }, { id: 'week', size: 1 }],
      hidden: ['bills', 'bills', 'nope'],
    })
    expect(saved.tiles.slice(0, 2)).toEqual([{ id: 'week', size: 2 }, { id: 'today', size: 2 }]) // a bad width falls back to the starting one
    expect(saved.tiles).toHaveLength(DASH_TILES.length) // tiles it didn't mention come at the end
    expect(saved.hidden).toEqual(['bills'])
    expect(normalizeDashLayout('junk')).toBeNull()
  })

  it('replaces a layout saved before Step 49 (3 columns, no version) once with the new starting layout', () => {
    const old = { tiles: [{ id: 'today', size: 3 }], hidden: ['bills'], lineUp: true }
    expect(normalizeDashLayout(old)).toBeNull()
    expect(normalizeDashLayout({ ...old, v: 2 })).toBeNull() // and one from Step 49, once more for Step 50
    expect(layoutOf(old)).toEqual(defaultLayout())
    // Once changed, the new layout keeps its version, so it isn't replaced again.
    const changed = resizeTile(defaultLayout(), 'today', 4)
    expect(normalizeDashLayout(changed)).toEqual(changed)
    expect(showTile(hideTile(changed, 'pnl'), 'pnl').v).toBe(v)
  })

  it('places tiles in rows of four; a tile too wide for the rest of a row starts the next one', () => {
    const at = placeTiles([{ id: 'a', size: 1 }, { id: 'b', size: 2 }, { id: 'c', size: 2 }, { id: 'd', size: 1 }, { id: 'e', size: 4 }])
    expect(at).toEqual({ a: { row: 0, col: 0 }, b: { row: 0, col: 1 }, c: { row: 1, col: 0 }, d: { row: 1, col: 2 }, e: { row: 2, col: 0 } })
  })

  it('drags a tile before or after another', () => {
    expect(ids(moveTile(grid(), 'a', 'd'))).toEqual('bcadefghijkl'.split(''))
    expect(ids(moveTile(grid(), 'a', 'd', true))).toEqual('bcdaefghijkl'.split(''))
    expect(moveTile(grid(), 'a', 'a')).toEqual(grid())
  })

  it('arrow buttons move left, right, up and down a row', () => {
    expect(ids(nudgeTile(grid(), 'b', 'left'))).toEqual('bacdefghijkl'.split(''))
    expect(ids(nudgeTile(grid(), 'b', 'right'))).toEqual('acbdefghijkl'.split(''))
    // f (row 1, second column) up → row 0, second column
    let l = nudgeTile(grid(), 'f', 'up')
    expect(placeTiles(visibleTiles(l)).f).toEqual({ row: 0, col: 1 })
    // a (row 0, left) down → row 1, left
    l = nudgeTile(grid(), 'a', 'down')
    expect(placeTiles(visibleTiles(l)).a).toEqual({ row: 1, col: 0 })
    // the first tile can't go left or up; the last row can't go down
    expect(canNudge(grid(), 'a', 'left')).toBe(false)
    expect(canNudge(grid(), 'b', 'up')).toBe(false)
    expect(canNudge(grid(), 'j', 'down')).toBe(false)
    expect(canNudge(grid(), 'l', 'right')).toBe(false)
  })

  it('moving down past a full-width tile puts the tile below it', () => {
    const l = { tiles: [{ id: 'a', size: 1 }, { id: 'b', size: 1 }, { id: 'c', size: 1 }, { id: 'e', size: 1 }, { id: 'w', size: 4 }, { id: 'd', size: 1 }], hidden: [] }
    const after = nudgeTile(l, 'a', 'down')
    expect(ids(after)).toEqual(['b', 'c', 'e', 'w', 'a', 'd'])
  })

  it('resizes, hides and shows again (at the end)', () => {
    let l = resizeTile(grid(), 'a', 4)
    expect(placeTiles(visibleTiles(l)).b).toEqual({ row: 1, col: 0 })
    expect(resizeTile(grid(), 'a', 7).tiles[0].size).toBe(1)
    l = hideTile(grid(), 'b')
    expect(ids(l)).toEqual('acdefghijkl'.split(''))
    expect(ids(nudgeTile(l, 'c', 'left'))).toEqual('cadefghijkl'.split('')) // hidden tiles are skipped
    l = showTile(l, 'b')
    expect(ids(l).at(-1)).toBe('b')
    expect(l.hidden).toEqual([])
  })

  it('sets heights (snapped to 20 px, 100 to 1400), Fit, and the Line up rows switch', () => {
    expect([snapHeight(333), snapHeight(20), snapHeight(9999), snapHeight(null), snapHeight('x')]).toEqual([340, 100, 1400, null, null])
    let l = setTileHeight(grid(), 'a', 333)
    expect(l.tiles[0]).toEqual({ id: 'a', size: 1, height: 340 })
    expect(stepTileHeight(l, 'a', 340, 40).tiles[0].height).toBe(380)
    expect(stepTileHeight(l, 'a', 120, -40).tiles[0].height).toBe(100) // never below the minimum
    l = resizeTile(moveTile(l, 'a', 'c', true), 'a', 2)
    expect(l.tiles.find((t) => t.id === 'a')).toEqual({ id: 'a', size: 2, height: 340 }) // moving and widening keep it
    expect(setTileHeight(l, 'a', null).tiles.find((t) => t.id === 'a')).toEqual({ id: 'a', size: 2 }) // Fit
    expect(setLineUp(l, true).lineUp).toBe(true)
    expect('lineUp' in setLineUp(setLineUp(l, true), false)).toBe(false)
    const saved = normalizeDashLayout({ v, tiles: [{ id: 'today', size: 1, height: 455 }, { id: 'week', size: 4, height: 'tall' }], hidden: [], lineUp: true })
    expect(saved.tiles.slice(0, 2)).toEqual([{ id: 'today', size: 1, height: 460 }, { id: 'week', size: 4 }])
    expect(saved.lineUp).toBe(true)
    expect(normalizeDashLayout({ v, tiles: [], lineUp: 'yes' }).lineUp).toBeUndefined()
  })

  it('is saved with the data; older data starts with the starting layout', () => {
    expect(normalizeData({ version: 11, tasks: [] }).dashboard).toBeNull()
    const dashboard = hideTile(resizeTile(defaultLayout(), 'today', 2), 'bills')
    expect(normalizeData({ version: 12, tasks: [], dashboard }).dashboard).toEqual(dashboard)
  })
})
