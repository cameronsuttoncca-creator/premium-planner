// The Calendar on a computer fills the window without scrolling (Step 231): its weeks share the height
// there is, so how many things a day can show depends on how tall a week came out.
import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import { useNarrowScreen } from './useNarrowScreen'

/** The same rule as the "one page" part of src/styles/calendar.css. Smaller windows scroll as before. */
const ROOM = '(min-width: 900px) and (min-height: 500px)'
/** In the Heirloom the month never scrolls, on a tablet held upright either (Step 248). */
const IN_BOOK = '(min-width: 761px)'

/** [ref for the month grid, the height of one of its days (`cell`) in px]; the height is null where the page scrolls. */
export function useFitRows(cell, weeks, inBook = false) {
  const fits = useNarrowScreen(inBook ? IN_BOOK : ROOM)
  const [height, setHeight] = useState(null)
  const node = useRef(null)
  const watcher = useRef(null)
  const measure = useCallback(() => setHeight(node.current?.querySelector(cell)?.clientHeight ?? null), [cell])
  const ref = useCallback(
    (grid) => {
      watcher.current?.disconnect()
      watcher.current = null
      node.current = grid
      if (!grid || typeof ResizeObserver !== 'function') return
      watcher.current = new ResizeObserver(measure)
      watcher.current.observe(grid)
      measure()
    },
    [measure],
  )
  // A month with 6 weeks shares the same height between more days.
  useLayoutEffect(measure, [measure, weeks, fits])
  return [ref, fits ? height : null]
}
