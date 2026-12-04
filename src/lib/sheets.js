// Reading your spreadsheet's tabs straight from Google Sheets (read-only):
// Transactions (Budget), Debt Payoff Planner and Savings Tracker (Debt & Savings).

import { call } from './googleApi'
import { SHEET_TAB } from './budget'

const API = 'https://sheets.googleapis.com/v4/spreadsheets'

/** The spreadsheet's name. Throws a friendly error if it can't be opened. */
export async function sheetTitle(token, id) {
  try {
    const res = await call(token, `${API}/${id}?fields=properties.title`)
    return (await res.json()).properties?.title ?? ''
  } catch (e) {
    if (e.status === 404 || e.status === 403) throw new Error("This spreadsheet couldn't be opened. Check the link, and that it's in the Google account you signed in with.")
    throw e
  }
}

/** All cells of one tab, as rows (the way they look in the sheet, e.g. "-$12.50"). */
export async function tabRows(token, id, tab) {
  const range = encodeURIComponent(`'${tab}'!A1:Z`)
  try {
    const res = await call(token, `${API}/${id}/values/${range}?valueRenderOption=FORMATTED_VALUE`)
    return (await res.json()).values ?? []
  } catch (e) {
    if (e.status === 400) throw new Error(`Your spreadsheet has no tab named "${tab}". If you renamed it, change it back to "${tab}".`)
    if (e.status === 404 || e.status === 403) throw new Error("Your spreadsheet couldn't be opened. It may have been moved or deleted, or it's in a different Google account.")
    throw e
  }
}

/** All cells of the Transactions tab. */
export const transactionRows = (token, id) => tabRows(token, id, SHEET_TAB)
