// Step 242: the book's ribbons and the page it was last open at. Like the look itself they are remembered on this
// device only, and aren't in your saved data.

export const RIBBONS_KEY = 'premium-planner:ribbons'
export const LAST_KEY = 'premium-planner:last-page'
export const OPENED_KEY = 'premium-planner:book-open' // for as long as the window is open
export const MOST_RIBBONS = 5
export const FIRST_RIBBONS = ['today']

const read = (store, key) => {
  try {
    return store()?.getItem(key) ?? null
  } catch {
    return null
  }
}
const write = (store, key, value) => {
  try {
    store()?.setItem(key, value)
  } catch {
    // A private window can block storage; the ribbons then last until the app is closed.
  }
}
const local = () => globalThis.localStorage
const session = () => globalThis.sessionStorage

export function readRibbons() {
  try {
    const list = JSON.parse(read(local, RIBBONS_KEY))
    return Array.isArray(list) ? [...new Set(list.filter((p) => typeof p === 'string'))].slice(0, MOST_RIBBONS) : FIRST_RIBBONS
  } catch {
    return FIRST_RIBBONS
  }
}
export const saveRibbons = (list) => write(local, RIBBONS_KEY, JSON.stringify(list))

/** Put a ribbon at a page, or take it out. A sixth one pushes out the oldest. */
export const toggleRibbon = (list, place) => (list.includes(place) ? list.filter((p) => p !== place) : [...list, place].slice(-MOST_RIBBONS))

export const readLast = () => read(local, LAST_KEY)
export const saveLast = (place) => write(local, LAST_KEY, place)

/** The cover is only closed when the app has just been opened, not after a reload. */
export const wasOpened = () => read(session, OPENED_KEY) === 'yes'
export const markOpened = () => write(session, OPENED_KEY, 'yes')
export const markClosed = () => write(session, OPENED_KEY, 'no')
