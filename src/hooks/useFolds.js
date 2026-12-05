// Phone only: cards that fold down to one line when you tap their title.
// Which cards are folded is remembered on this device (under `storageKey`).
// On a computer nothing folds.
import { useState } from 'react'
import { useNarrowScreen } from './useNarrowScreen'

// `cards` (optional) is { all, older }: every card, and the cards there were before the app kept track
// (Step 26). A card added later starts folded if it's in `foldedAtFirst`, even on a device that
// already remembers its choices.
export function useFolds(storageKey, foldedAtFirst, cards = null) {
  const all = cards?.all
  const narrow = useNarrowScreen()
  const [folded, setFolded] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey))
      if (Array.isArray(saved)) {
        if (!all) return saved
        const seen = JSON.parse(localStorage.getItem(`${storageKey}:seen`))
        const known = Array.isArray(seen) ? seen : cards.older
        const next = [...saved, ...foldedAtFirst.filter((t) => !known.includes(t) && !saved.includes(t))]
        localStorage.setItem(`${storageKey}:seen`, JSON.stringify(all))
        localStorage.setItem(storageKey, JSON.stringify(next))
        return next
      }
      if (all) localStorage.setItem(`${storageKey}:seen`, JSON.stringify(all))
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
