// Asks SimpleFIN for a report (https://www.simplefin.org/protocol.html).
//
// How it's joined up: you'd get a setup token on SimpleFIN's site. It works once, and is swapped for an access
// address holding a name and a password that can read, and never move, money. That address is a secret: it
// belongs in the service, never in the planner's code, its saved data or a chat.

import { readReport } from '../src/lib/bankFeed/report'

const DAY = 86400
const HOST = /(^|\.)simplefin\.org$/
const HEADERS = { 'user-agent': 'planner-bank-feed', accept: 'application/json' }
/** The service allows about 24 requests a day; one a day is plenty. Pending charges need more than a few days. */
export const WINDOW = 30

const checked = (address) => {
  const url = URL.canParse(address) ? new URL(address) : null
  if (url?.protocol !== 'https:' || !HOST.test(url.hostname)) throw new Error("That isn't a SimpleFIN address.")
  return url
}

/** Swaps a setup token for the access address. It works once. */
export async function claim(token, fetcher = fetch) {
  let address = ''
  try {
    address = atob(String(token).trim())
  } catch {
    // Said below.
  }
  const res = await fetcher(checked(address).href, { method: 'POST', headers: HEADERS, body: '' })
  if (res.status === 403) throw new Error('This setup token was already used. If that was not you, switch it off on SimpleFIN and make a new one.')
  if (!res.ok) throw new Error(`SimpleFIN answered ${res.status}.`)
  return checked((await res.text()).trim()).href
}

/** Asks for the last `WINDOW` days, pending ones too, and reads the answer. */
export async function getReport(access, { zone, today, fetcher = fetch }) {
  const url = checked(access)
  const key = btoa(`${decodeURIComponent(url.username)}:${decodeURIComponent(url.password)}`)
  url.username = url.password = ''
  const start = Date.parse(`${today}T00:00:00Z`) / 1000 - WINDOW * DAY
  const res = await fetcher(`${url.href.replace(/\/$/, '')}/accounts?version=2&pending=1&start-date=${start}`, { headers: { ...HEADERS, authorization: `Basic ${key}` } })
  if (res.status === 403) throw new Error('SimpleFIN no longer accepts this connection. Make a new setup token on its site.')
  if (res.status === 402) throw new Error('The SimpleFIN subscription needs paying.')
  if (!res.ok) throw new Error(`SimpleFIN answered ${res.status}.`)
  return { ...readReport(await res.json(), { zone, today }), since: new Date((start + DAY) * 1000).toISOString().slice(0, 10) }
}
