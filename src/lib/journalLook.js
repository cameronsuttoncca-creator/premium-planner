// The Journal look (Step 235): a trial on this computer only. It lies on top of Navy & gold, and its own
// stylesheet, lettering and textures are only read in once it is on, so the other two looks never meet them.
// Like the phone size it is remembered on this device and isn't in your saved data, so it doesn't sync.

import { useSyncExternalStore } from 'react'
import { useNarrowScreen, wideScreen } from '../hooks/useNarrowScreen'

export const JOURNAL_KEY = 'premium-planner:journal-look'

// (A window that blocks storage throws as soon as localStorage is named, so that happens inside the try.)
export function readJournal(storage) {
  try {
    return (storage ?? globalThis.localStorage)?.getItem(JOURNAL_KEY) === 'on'
  } catch {
    return false
  }
}

export function saveJournal(on, storage) {
  try {
    const place = storage ?? globalThis.localStorage
    if (on) place?.setItem(JOURNAL_KEY, 'on')
    else place?.removeItem(JOURNAL_KEY)
  } catch {
    // Private windows can block storage; the look still applies until the app is closed.
  }
}

let on = readJournal()
let ready = false // its stylesheet has arrived
const listeners = new Set()
const tell = () => listeners.forEach((l) => l())
const subscribe = (l) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

/** Read in the stylesheet, once. If it can't be had (no connection), the app simply stays in Navy & gold. */
async function load() {
  if (ready) return
  try {
    await import('../styles/journalPages.css')
    ready = true
  } catch {
    // Tried again the next time the look is chosen or the app is opened.
  }
}

/** Before the first drawing, so the page never starts in one look and changes to the other. */
export const journalAtStart = () => (on && wideScreen() ? load() : Promise.resolve())

/** Turn it on or off on this computer. */
export async function setJournal(next) {
  on = next
  saveJournal(next)
  tell()
  if (!next) return
  await load()
  tell()
}

/** `chosen`: picked in Settings. `shown`: on the page now (a computer-sized window, with its stylesheet in). */
export function useJournalLook() {
  const chosen = useSyncExternalStore(subscribe, () => on)
  const loaded = useSyncExternalStore(subscribe, () => ready)
  const wide = !useNarrowScreen()
  return { chosen, shown: chosen && loaded && wide, wide }
}
