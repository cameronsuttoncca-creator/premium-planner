// Phone size (Step 95): on a phone the whole app can be shown smaller ("zoomed out"), like
// pinching out once. It works by telling the phone's browser to start at a smaller scale, so the
// page gets more room and everything keeps its proportions. Computers ignore it (they stay 100%).
// The choice is kept on each device only (it isn't synced), because screens differ.

export const PHONE_SIZES = [100, 90, 85, 80]
export const DEFAULT_PHONE_SIZE = 85
export const PHONE_SIZE_KEY = 'premium-planner:phone-size'

/** One of the sizes above; anything else becomes the default. */
export function cleanPhoneSize(value) {
  const n = Number(value)
  return PHONE_SIZES.includes(n) ? n : DEFAULT_PHONE_SIZE
}

/** The viewport tag's content for a size (85 → initial-scale 0.85). */
export const viewportContent = (size) => `width=device-width, initial-scale=${cleanPhoneSize(size) / 100}`

export function readPhoneSize(storage = globalThis.localStorage) {
  try {
    const v = storage?.getItem(PHONE_SIZE_KEY)
    return v == null ? DEFAULT_PHONE_SIZE : cleanPhoneSize(v)
  } catch {
    return DEFAULT_PHONE_SIZE
  }
}

export function savePhoneSize(size, storage = globalThis.localStorage) {
  try {
    storage?.setItem(PHONE_SIZE_KEY, String(cleanPhoneSize(size)))
  } catch {
    // Private windows can block storage; the size still applies until the app is closed.
  }
}

/** Point the page's viewport tag at a size (index.html does the same before the app starts). */
export function applyPhoneSize(size, doc = globalThis.document) {
  const meta = doc?.querySelector('meta[name="viewport"]')
  if (meta) meta.setAttribute('content', viewportContent(size))
  // Step 189: the stylesheet uses this to keep text and tap areas readable at every size.
  doc?.documentElement?.style?.setProperty('--phone-zoom', String(cleanPhoneSize(size) / 100))
}
