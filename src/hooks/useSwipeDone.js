// Swiping a task to the right finishes it (Step 206, phone only: it answers to a finger, not a mouse).
// The row follows the finger; let go past the mark and it's done, before it and it slides back.

import { useRef, useState } from 'react'

export const SWIPE_MARK = 92 // how far the row has to go
const EDGE = 24 // the screen's edge belongs to the phone's own Back swipe

/** Where a swipe has got to: null until it's clearly sideways, then how far (never left of where it began). */
export function swipeBy(from, to) {
  const x = to.x - from.x
  const y = to.y - from.y
  if (Math.abs(y) > Math.abs(x) || x < 8) return null
  return Math.min(x, SWIPE_MARK * 1.6)
}

/** { dx, handlers }: put the handlers on the row and move it by dx. `onDone` null switches swiping off. */
export function useSwipeDone(onDone) {
  const [dx, setDx] = useState(0)
  const from = useRef(null)
  const far = useRef(0)
  const swiped = useRef(false)
  const end = (finish) => {
    const go = finish && far.current >= SWIPE_MARK
    from.current = null
    far.current = 0
    setDx(0)
    if (!go) return
    navigator.vibrate?.(12)
    onDone()
  }
  if (!onDone) return { dx: 0, handlers: {} }
  return {
    dx,
    handlers: {
      onPointerDown: (e) => {
        swiped.current = false
        if (e.pointerType !== 'touch' || !e.isPrimary || e.clientX < EDGE) return
        from.current = { x: e.clientX, y: e.clientY }
      },
      onPointerMove: (e) => {
        if (!from.current) return
        const by = swipeBy(from.current, { x: e.clientX, y: e.clientY })
        if (by === null && !far.current) return
        far.current = by ?? 0
        swiped.current = true
        setDx(far.current)
      },
      onPointerUp: () => from.current && end(true),
      onPointerCancel: () => from.current && end(false),
      // The finger coming up after a swipe isn't a tap on the task.
      onClickCapture: (e) => {
        if (!swiped.current) return
        swiped.current = false
        e.preventDefault()
        e.stopPropagation()
      },
    },
  }
}
