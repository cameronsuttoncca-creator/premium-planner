import { describe, expect, it } from 'vitest'
import { leafAt, leafEdges, pageBreaks, turnLeaf } from './pageBreaks'

const rows = (n, h = 40, top = 0) => Array.from({ length: n }, (_, i) => ({ top: top + i * h, bottom: top + (i + 1) * h }))

describe('where a long page of the book is cut into leaves (Step 247)', () => {
  it('leaves a page that fits alone', () => {
    expect(pageBreaks(rows(10), 0, 400)).toEqual([0])
    expect(pageBreaks([], 0, 400)).toEqual([0])
  })

  it('cuts between rows, never through one', () => {
    expect(pageBreaks(rows(25), 0, 410)).toEqual([0, 400, 800])
  })

  it('takes papers that stand side by side together', () => {
    const parts = [{ top: 0, bottom: 260 }, { top: 300, bottom: 520 }, { top: 280, bottom: 390 }]
    // 300 to 520 is too tall for this leaf; moving the cut up to 300 lands in the other paper, so it goes over too.
    expect(pageBreaks(parts, 0, 400)).toEqual([0, 280])
  })

  it('cuts as few papers as it can when they overlap all the way down', () => {
    const parts = [{ top: 0, bottom: 300 }, { top: 0, bottom: 250 }, { top: 260, bottom: 520 }, { top: 310, bottom: 480 }]
    expect(pageBreaks(parts, 0, 400)).toEqual([0, 310])
  })

  it('sends a heading over with what is under it', () => {
    const parts = [...rows(9), { top: 360, bottom: 400, heading: true }, ...rows(5, 40, 400)]
    expect(pageBreaks(parts, 0, 410)).toEqual([0, 360])
  })

  it('starts the next leaf at the next thing, not in the gap before it', () => {
    expect(pageBreaks([{ top: 0, bottom: 380 }, { top: 430, bottom: 700 }], 0, 400)).toEqual([0, 430])
  })

  it('cuts only what is taller than a whole leaf', () => {
    expect(pageBreaks([{ top: 0, bottom: 1000 }], 0, 400)).toEqual([0, 400, 800])
  })

  it('sends a card over that would show only its first lines', () => {
    const parts = [...rows(8), ...rows(10, 40, 350)] // a card of ten rows, from 340 on
    const card = [{ top: 340, bottom: 760 }]
    expect(pageBreaks(parts, 0, 400)).toEqual([0, 390])
    expect(pageBreaks(parts, 0, 420, card)).toEqual([0, 350])
  })

  it('trims a leaf under its last thing, and leaves a card its own foot', () => {
    const parts = [{ top: 10, bottom: 300 }, { top: 340, bottom: 700 }]
    expect(leafEdges(parts, [10, 340], 400)).toEqual([
      { from: -Infinity, to: 308 },
      { from: 314, to: null },
    ])
    expect(leafEdges(parts, [10, 340], 400, [{ top: 0, bottom: 325 }])[0].to).toBe(325)
  })

  it('finds the leaf something is on', () => {
    expect([0, 390, 400, 900].map((y) => leafAt([0, 400, 800], y))).toEqual([0, 0, 1, 2])
  })

  it('turns both pages, and one with nothing more on it stays', () => {
    const counts = { left: 3, right: 2 }
    expect(turnLeaf({ left: 0, right: 0 }, counts, 1)).toEqual({ left: 1, right: 1 })
    expect(turnLeaf({ left: 1, right: 1 }, counts, 1)).toEqual({ left: 2, right: 1 })
    expect(turnLeaf({ left: 2, right: 1 }, counts, 1)).toBeNull()
    expect(turnLeaf({ left: 2, right: 1 }, counts, -1)).toEqual({ left: 1, right: 1 })
    expect(turnLeaf({ left: 1, right: 1 }, counts, -1)).toEqual({ left: 0, right: 0 })
    expect(turnLeaf({ left: 0, right: 0 }, counts, -1)).toBeNull()
    // Turned back into from the page after it, an opening lies at its last leaf.
    expect(turnLeaf({ left: Infinity, right: Infinity }, counts, -1)).toEqual({ left: 1, right: 1 })
  })
})
