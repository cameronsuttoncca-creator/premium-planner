import { describe, expect, it } from 'vitest'
import { SWIPE_MARK, swipeBy } from './useSwipeDone'

const from = { x: 100, y: 100 }

describe('swiping a task to finish it (Step 206)', () => {
  it('ignores scrolling, small moves and swipes to the left', () => {
    expect(swipeBy(from, { x: 110, y: 160 })).toBe(null)
    expect(swipeBy(from, { x: 105, y: 100 })).toBe(null)
    expect(swipeBy(from, { x: 20, y: 100 })).toBe(null)
  })
  it('follows the finger, up to a stop a little past the mark', () => {
    expect(swipeBy(from, { x: 150, y: 110 })).toBe(50)
    expect(swipeBy(from, { x: 600, y: 100 })).toBe(SWIPE_MARK * 1.6)
  })
})
