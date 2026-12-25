import { describe, expect, it } from 'vitest'
import { fitDay, shareRows } from './fitDay'
import { fitInside } from './picture'

describe('fitDay (Step 231)', () => {
  it('shows everything when it fits, with names on two lines when there is room for that too', () => {
    expect(fitDay(80, 2)).toEqual({ shown: 2, roomy: true })
    expect(fitDay(80, 3)).toEqual({ shown: 3, roomy: false })
    expect(fitDay(80, 0)).toEqual({ shown: 0, roomy: true })
  })
  it('leaves room for "+N more" when it doesn’t, and never more rows than the height', () => {
    for (let h = 0; h < 200; h += 3)
      for (let n = 0; n < 12; n++) {
        const { shown, roomy } = fitDay(h, n)
        expect(shown).toBeLessThanOrEqual(n)
        if (shown < n) expect(shown === 0 || shown * 22 - 3 + 16 <= h).toBe(true)
        else expect(n === 0 || n * (roomy ? 38 : 22) - 3 <= h).toBe(true)
      }
  })
  it('shares the rows: dates first, then bills and events, without pushing every task out', () => {
    expect(shareRows(3, 1, 5, 5)).toEqual({ dates: 1, extras: 1, tasks: 1 })
    expect(shareRows(4, 0, 1, 9)).toEqual({ dates: 0, extras: 1, tasks: 3 })
    expect(shareRows(4, 0, 9, 1)).toEqual({ dates: 0, extras: 3, tasks: 1 })
    expect(shareRows(2, 0, 3, 0)).toEqual({ dates: 0, extras: 2, tasks: 0 })
    expect(shareRows(0, 2, 3, 1)).toEqual({ dates: 0, extras: 0, tasks: 0 })
    for (let r = 0; r < 8; r++)
      for (let d = 0; d < 3; d++)
        for (let e = 0; e < 5; e++)
          for (let t = 0; t < 5; t++) {
            const s = shareRows(r, d, e, t)
            expect(s.dates + s.extras + s.tasks, `${r} ${d} ${e} ${t}`).toBe(Math.min(r, d + e + t))
          }
  })
})

describe('fitInside', () => {
  it('shrinks a photo to fit and never enlarges one', () => {
    expect(fitInside(3000, 4000, 360)).toEqual([270, 360])
    expect(fitInside(200, 300, 360)).toEqual([200, 300])
    expect(fitInside(9000, 1, 360)).toEqual([360, 1])
  })
})
