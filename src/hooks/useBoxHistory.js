// Undo for a diagram's boxes in the card form (Step 133).
import { useRef, useState } from 'react'

/** Undo for a list of boxes: keeps the last 30 versions. Typing in a name counts as one change. */
export function useBoxHistory(initial) {
  const [boxes, setNow] = useState(initial)
  const [past, setPast] = useState([])
  const typing = useRef(false)
  const setBoxes = (next, isTyping = false) => {
    if (!isTyping || !typing.current) setPast((p) => [...p.slice(-29), boxes])
    typing.current = isTyping
    setNow(next)
  }
  const undo = () => {
    if (!past.length) return
    typing.current = false
    setNow(past.at(-1))
    setPast((p) => p.slice(0, -1))
  }
  return { boxes, setBoxes, history: { length: past.length, undo } }
}
