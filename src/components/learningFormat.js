// Small date helpers shared by the Learning center's pages (Steps 110–111).
import { fromDateKey, todayKey } from '../lib/dates'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
export const shortDate = (key) => {
  if (!key) return '—'
  const d = fromDateKey(key)
  return `${MONTHS[d.getMonth()]} ${d.getDate()}`
}
export const longDate = (key) => (key ? `${shortDate(key)}, ${key.slice(0, 4)}` : '—')
export const stampDate = (iso) => (iso ? todayKey(new Date(iso)) : null)
