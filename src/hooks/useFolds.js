// Phone only: cards that fold down to one line when you tap their title.
// Which cards are folded is remembered on this device (under `storageKey`).
// On a computer nothing folds.
import { useState } from 'react'
import { useNarrowScreen } from './useNarrowScreen'

export function useFolds(storageKey, foldedAtFirst) {
  const narrow = useNarrowScreen()
  const [folded, setFolded] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey))
      if (Array.isArray(saved)) return saved
    } catch {
      /* nothing saved yet */
    }
    return foldedAtFirst
  })
  const toggle = (title) =>
    setFolded((list) => {
      const next = list.includes(title) ? list.filter((t) => t !== title) : [...list, title]
      try {
        localStorage.setItem(storageKey, JSON.stringify(next))
      } catch {
        /* not saved; still works until the app is closed */
      }
      return next
    })
  return { narrow, isFolded: (title) => narrow && folded.includes(title), toggle }
}
