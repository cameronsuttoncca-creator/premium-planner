// The live connection to your spreadsheet: reads the Transactions, Debt Payoff Planner
// and Savings Tracker tabs straight from Google Sheets (read-only) when the app opens,
// when you come back to it (at most every 10 minutes), and when you press "Refresh now".
// If something goes wrong, the last good numbers are kept and a message says what to fix.

import { useCallback, useEffect, useRef, useState } from 'react'
import { parseSheetLink, parseTransactionRows, sameTransactions } from '../lib/budget'
import { SHEETS_SCOPE, SignInNeeded } from '../lib/googleApi'
import { sheetTitle, tabRows, transactionRows } from '../lib/sheets'
import { DEBT_TAB, SAVINGS_TAB, parseDebtRows, parseSavingsRows } from '../lib/finance'
import { stableStringify } from '../lib/sync'

export const REFRESH_EVERY_MS = 10 * 60 * 1000
const CHECKED_KEY = 'premium-planner:sheet-checked'

const loadChecked = () => {
  try {
    return localStorage.getItem(CHECKED_KEY)
  } catch {
    return null
  }
}

/** `actions`: { connect(sheet, transactions), replace(transactions), replaceFinance({ debt, savings }), disconnect() } */
export function useSheets(budget, actions, google) {
  const budgetRef = useRef(budget)
  budgetRef.current = budget
  const busy = useRef(false)
  const [status, setStatus] = useState('idle') // idle | refreshing | sign-in | error
  const [error, setError] = useState(null)
  const [financeError, setFinanceError] = useState(null) // a problem with the Debt or Savings tab
  const forceNext = useRef(false) // read everything right after linking a spreadsheet
  const financeTried = useRef(false) // read debt & savings once even within 10 minutes, if never read before
  const [checkedAt, setCheckedAt] = useState(loadChecked)
  const checkedRef = useRef(checkedAt)

  const markChecked = useCallback((when) => {
    checkedRef.current = when
    setCheckedAt(when)
    try {
      if (when) localStorage.setItem(CHECKED_KEY, when)
      else localStorage.removeItem(CHECKED_KEY)
    } catch {
      /* not critical */
    }
  }, [])

  /** Read the Debt Payoff Planner and Savings Tracker tabs; a problem with one doesn't stop the other. */
  const readFinance = useCallback(
    async (token, id) => {
      const found = {}
      const problems = []
      for (const [tab, parse, field] of [
        [DEBT_TAB, parseDebtRows, 'debt'],
        [SAVINGS_TAB, parseSavingsRows, 'savings'],
      ]) {
        try {
          const result = parse(await tabRows(token, id, tab))
          if (result.error) problems.push(result.error)
          else if (stableStringify(result[field]) !== stableStringify(budgetRef.current[field])) found[field] = result[field]
        } catch (e) {
          if (e instanceof SignInNeeded) throw e
          problems.push(e.message)
        }
      }
      if (found.debt || found.savings) actions.replaceFinance(found)
      setFinanceError(problems.length ? `${problems.join(' ')} The last debt and savings numbers are kept.` : null)
    },
    [actions],
  )

  /** Read the tabs again. Without `force`, at most every 10 minutes. */
  const refresh = useCallback(
    async ({ force = false } = {}) => {
      const sheet = budgetRef.current.sheet
      if (!sheet) return
      const neverRead = !financeTried.current && (!budgetRef.current.debt || !budgetRef.current.savings)
      force = force || forceNext.current || neverRead
      const token = google.getToken(SHEETS_SCOPE)
      if (!token) return setStatus('sign-in')
      if (globalThis.navigator?.onLine === false) return
      const last = checkedRef.current ? new Date(checkedRef.current).getTime() : 0
      if (!force && Date.now() - last < REFRESH_EVERY_MS) return
      if (busy.current) return
      busy.current = true
      forceNext.current = false
      financeTried.current = true
      setStatus('refreshing')
      try {
        const result = parseTransactionRows(await transactionRows(token, sheet.id), 'sheet')
        if (result.error) throw new Error(result.error)
        if (!sameTransactions(result.transactions, budgetRef.current.transactions)) actions.replace(result.transactions)
        await readFinance(token, sheet.id)
        markChecked(new Date().toISOString())
        setError(null)
        setStatus('idle')
      } catch (e) {
        if (e instanceof SignInNeeded) {
          google.expire()
          setStatus('sign-in')
        } else {
          setError(`${e.message} Your last transactions are kept.`)
          setStatus('error')
        }
      } finally {
        busy.current = false
      }
    },
    [actions, google, markChecked, readFinance],
  )

  // When the app opens, after signing in, and when a spreadsheet is linked.
  useEffect(() => {
    refresh()
  }, [refresh, budget.sheet?.id])

  // When you come back to the app, or the internet comes back.
  useEffect(() => {
    const onVisible = () => document.visibilityState === 'visible' && refresh()
    const onOnline = () => refresh()
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', onOnline)
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('online', onOnline)
    }
  }, [refresh])

  /** Sign in (if needed) and read a spreadsheet, to preview before linking it. Must start from a click. */
  const preview = useCallback(
    async (link) => {
      const id = parseSheetLink(link)
      if (!id) throw new Error('That doesn’t look like a Google Sheets link. Copy it from your browser’s address bar while the spreadsheet is open.')
      let token = google.getToken(SHEETS_SCOPE)
      if (!token) token = (await google.signIn()).token
      const title = await sheetTitle(token, id)
      const result = parseTransactionRows(await transactionRows(token, id), 'sheet')
      if (result.error) throw new Error(result.error)
      return { sheet: { id, title }, result }
    },
    [google],
  )

  const connect = useCallback(
    ({ sheet, result }) => {
      actions.connect(sheet, result.transactions)
      forceNext.current = true // also read the Debt and Savings tabs straight away
      markChecked(new Date().toISOString())
      setError(null)
      setStatus('idle')
    },
    [actions, markChecked],
  )

  const disconnect = useCallback(() => {
    actions.disconnect()
    markChecked(null)
    setError(null)
    setFinanceError(null)
    setStatus('idle')
  }, [actions, markChecked])

  /** Sign in again after the hourly sign-in ran out, then refresh. */
  const signIn = useCallback(async () => {
    try {
      await google.signIn()
      await refresh({ force: true })
    } catch (e) {
      setError(e.message)
    }
  }, [google, refresh])

  return {
    connected: Boolean(budget.sheet),
    sheet: budget.sheet,
    status: budget.sheet ? status : 'off',
    error,
    financeError,
    checkedAt,
    refresh,
    preview,
    connect,
    disconnect,
    signIn,
  }
}
