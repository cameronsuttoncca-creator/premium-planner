import { describe, expect, it } from 'vitest'
import {
  DASH_TILES,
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
// A small made-up layout: three rows of three Small tiles.
const grid = () => ({ tiles: 'abcdefghi'.split('').map((id) => ({ id, size: 1 })), hidden: [] })

describe('desktop Dashboard layout', () => {
  it('starts with every tile, and cleans a saved layout', () => {
    expect(layoutOf(null)).toEqual(defaultLayout())
    expect(defaultLayout().tiles).toHaveLength(DASH_TILES.length)
    const saved = normalizeDashLayout({
      tiles: [{ id: 'week', size: 2 }, { id: 'nope', size: 1 }, { id: 'today', size: 9 }, { id: 'week', size: 1 }],
      hidden: ['bills', 'bills', 'nope'],
    })
    expect(saved.tiles.slice(0, 2)).toEqual([{ id: 'week', size: 2 }, { id: 'today', size: 1 }])
    expect(saved.tiles).toHaveLength(DASH_TILES.length) // tiles it didn't mention come at the end
    expect(saved.hidden).toEqual(['bills'])
    expect(normalizeDashLayout('junk')).toBeNull()
  })

  it('places tiles in rows of three; a tile too wide for the rest of a row starts the next one', () => {
    const at = placeTiles([{ id: 'a', size: 1 }, { id: 'b', size: 1 }, { id: 'c', size: 2 }, { id: 'd', size: 1 }, { id: 'e', size: 3 }])
    expect(at).toEqual({ a: { row: 0, col: 0 }, b: { row: 0, col: 1 }, c: { row: 1, col: 0 }, d: { row: 1, col: 2 }, e: { row: 2, col: 0 } })
  })

  it('drags a tile before or after another', () => {
    expect(ids(moveTile(grid(), 'a', 'd'))).toEqual('bcadefghi'.split(''))
    expect(ids(moveTile(grid(), 'a', 'd', true))).toEqual('bcdaefghi'.split(''))
    expect(moveTile(grid(), 'a', 'a')).toEqual(grid())
  })

  it('arrow buttons move left, right, up and down a row', () => {
    expect(ids(nudgeTile(grid(), 'b', 'left'))).toEqual('bacdefghi'.split(''))
    expect(ids(nudgeTile(grid(), 'b', 'right'))).toEqual('acbdefghi'.split(''))
    // e (row 1, middle) up → row 0, middle
    let l = nudgeTile(grid(), 'e', 'up')
    expect(placeTiles(visibleTiles(l)).e).toEqual({ row: 0, col: 1 })
    // a (row 0, left) down → row 1, left
    l = nudgeTile(grid(), 'a', 'down')
    expect(placeTiles(visibleTiles(l)).a).toEqual({ row: 1, col: 0 })
    // the first tile can't go left or up; the last row can't go down
    expect(canNudge(grid(), 'a', 'left')).toBe(false)
    expect(canNudge(grid(), 'b', 'up')).toBe(false)
    expect(canNudge(grid(), 'h', 'down')).toBe(false)
    expect(canNudge(grid(), 'i', 'right')).toBe(false)
  })

  it('moving down past a full-width tile puts the tile below it', () => {
    const l = { tiles: [{ id: 'a', size: 1 }, { id: 'b', size: 1 }, { id: 'c', size: 1 }, { id: 'w', size: 3 }, { id: 'd', size: 1 }], hidden: [] }
    const after = nudgeTile(l, 'a', 'down')
    expect(ids(after)).toEqual(['b', 'c', 'w', 'a', 'd'])
  })

  it('resizes, hides and shows again (at the end)', () => {
    let l = resizeTile(grid(), 'a', 3)
    expect(placeTiles(visibleTiles(l)).b).toEqual({ row: 1, col: 0 })
    expect(resizeTile(grid(), 'a', 7).tiles[0].size).toBe(1)
    l = hideTile(grid(), 'b')
    expect(ids(l)).toEqual('acdefghi'.split(''))
    expect(ids(nudgeTile(l, 'c', 'left'))).toEqual('cadefghi'.split('')) // hidden tiles are skipped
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
    const saved = normalizeDashLayout({ tiles: [{ id: 'today', size: 1, height: 455 }, { id: 'week', size: 3, height: 'tall' }], hidden: [], lineUp: true })
    expect(saved.tiles.slice(0, 2)).toEqual([{ id: 'today', size: 1, height: 460 }, { id: 'week', size: 3 }])
    expect(saved.lineUp).toBe(true)
    expect(normalizeDashLayout({ tiles: [], lineUp: 'yes' }).lineUp).toBeUndefined()
  })

  it('is saved with the data; older data starts with the starting layout', () => {
    expect(normalizeData({ version: 11, tasks: [] }).dashboard).toBeNull()
    const dashboard = hideTile(resizeTile(defaultLayout(), 'today', 2), 'bills')
    expect(normalizeData({ version: 12, tasks: [], dashboard }).dashboard).toEqual(dashboard)
  })
})
