// The live connection to your spreadsheet: reads the Transactions, Net Worth Tracker,
// Debt Payoff Planner, Savings Tracker and Financial Goals tabs straight from Google Sheets (read-only) when the app opens,
// when you come back to it (at most every 10 minutes), and when you press "Refresh now".
// If something goes wrong, the last good numbers are kept and a message says what to fix.

import { useCallback, useEffect, useRef, useState } from 'react'
import { FINANCE_FIELDS, parseSheetLink, parseTransactionRows, sameTransactions } from '../lib/budget'
import { SHEETS_SCOPE, SignInNeeded } from '../lib/googleApi'
import { sheetTitle, tabRows, transactionRows } from '../lib/sheets'
import {
  DEBT_TAB,
  GOALS_TAB,
  INVESTMENTS_TAB,
  NET_WORTH_TAB,
  REPORT_TAB,
  SAVINGS_TAB,
  parseDebtRows,
  parseGoalsRows,
  parseInvestmentRows,
  parseNetWorthRows,
  parseReportRows,
  keepFlowsYear,
  parseSavingsRows,
} from '../lib/finance'
import {
  ACCOUNTS_TAB,
  ANNUAL_TAB,
  EXPENSE_TAB,
  INCOME_TAB,
  MAIN_TAB,
  OVERVIEW_TAB,
  parseAccountRows,
  parseAnnualRows,
  parseExpenseRows,
  parseIncomeRows,
  parseInsightRows,
  parseOverviewRows,
} from '../lib/moneyTabs'
import { stableStringify } from '../lib/sync'
import { parsePaycheckLog } from '../lib/paychecks'

export const REFRESH_EVERY_MS = 10 * 60 * 1000
const CHECKED_KEY = 'premium-planner:sheet-checked'

const loadChecked = () => {
  try {
    return localStorage.getItem(CHECKED_KEY)
  } catch {
    return null
  }
}

/** `actions`: { connect(sheet, transactions), replace(transactions), replaceFinance({ debt, savings }), disconnect(), reconnect() } */
/** Step 101: with `appMode` (Money source: App) nothing is read automatically; only Copy reads the spreadsheet. */
export function useSheets(budget, actions, google, { appMode = false } = {}) {
  const budgetRef = useRef(budget)
  budgetRef.current = budget
  const busy = useRef(false)
  const appRef = useRef(appMode)
  appRef.current = appMode
  const [status, setStatus] = useState('idle') // idle | refreshing | sign-in | error
  const [error, setError] = useState(null)
  const [financeError, setFinanceError] = useState(null) // a problem with the Net Worth, Debt, Savings or Goals tab
  const [paycheckError, setPaycheckError] = useState(null) // a problem reading a month's paychecks
  const forceNext = useRef(false) // read everything right after linking a spreadsheet
  const financeTried = useRef(false) // read the other tabs once even within 10 minutes, if never read before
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

  /** The Paycheck Log on the Income Tracker tab (Step 85). Months you've edited in the app are kept. */
  const readPaycheckLog = useCallback(
    (rows, { month = null, force = false } = {}) => {
      const result = parsePaycheckLog(rows)
      if (result.error) {
        setPaycheckError(result.error)
        return false
      }
      if (month && !result.months[month]) {
        setPaycheckError('The Paycheck Log on your Income Tracker tab has no paychecks for this month yet.')
        return false
      }
      actions.mergePaychecks(result.months, { forceMonth: force ? month : null })
      setPaycheckError(null)
      return true
    },
    [actions],
  )

  /** Read the Debt, Savings, Goals, Net Worth, Investment and Monthly Reports tabs; a problem with one doesn't stop the others. */
  const readFinance = useCallback(
    async (token, id) => {
      const found = {}
      const problems = []
      for (const [tab, parse, field] of [
        [DEBT_TAB, parseDebtRows, 'debt'],
        [SAVINGS_TAB, parseSavingsRows, 'savings'],
        [GOALS_TAB, parseGoalsRows, 'goals'],
        [NET_WORTH_TAB, parseNetWorthRows, 'netWorth'],
        [INVESTMENTS_TAB, parseInvestmentRows, 'investments'],
        [REPORT_TAB, parseReportRows, 'report'],
        [ACCOUNTS_TAB, parseAccountRows, 'accounts'],
        [OVERVIEW_TAB, parseOverviewRows, 'overview'],
        [INCOME_TAB, parseIncomeRows, 'income'],
        [EXPENSE_TAB, parseExpenseRows, 'expenses'],
        [ANNUAL_TAB, parseAnnualRows, 'annual'],
        [MAIN_TAB, parseInsightRows, 'insights'],
      ]) {
        try {
          const rows = await tabRows(token, id, tab)
          if (tab === INCOME_TAB) readPaycheckLog(rows)
          const result = parse(rows)
          if (field === 'savings' && result.savings) result.savings = keepFlowsYear(budgetRef.current.savings, result.savings)
          if (result.error) problems.push(result.error)
          else if (stableStringify(result[field]) !== stableStringify(budgetRef.current[field])) found[field] = result[field]
        } catch (e) {
          if (e instanceof SignInNeeded) throw e
          problems.push(e.message)
        }
      }
      if (Object.keys(found).length) actions.replaceFinance(found)
      setFinanceError(problems.length ? `${problems.join(' ')} The last numbers from that tab are kept.` : null)
      return problems
    },
    [actions, readPaycheckLog],
  )

  /** Read the tabs again. Without `force`, at most every 10 minutes. */
  const refresh = useCallback(
    async ({ force = false, copy = false } = {}) => {
      const sheet = budgetRef.current.sheet
      if (!sheet) return null
      if (appRef.current && !copy) return null
      const b = budgetRef.current
      // Step 85.3: savings read before Step 85.2 has no monthly contributions yet, so read it once more.
      const neverRead = !financeTried.current && (FINANCE_FIELDS.some((f) => !b[f]) || (b.savings && !b.savings.flows?.length))
      force = force || copy || forceNext.current || neverRead
      const token = google.getToken(SHEETS_SCOPE)
      if (!token) {
        setStatus(google.isWaiting() ? 'refreshing' : 'sign-in')
        return null
      }
      if (globalThis.navigator?.onLine === false) return { error: 'You’re offline. Copy again when you’re back online.' }
      const last = checkedRef.current ? new Date(checkedRef.current).getTime() : 0
      if (!force && Date.now() - last < REFRESH_EVERY_MS) return null
      if (busy.current) return copy ? { error: 'Already reading your spreadsheet. Try again in a moment.' } : null
      busy.current = true
      forceNext.current = false
      financeTried.current = true
      setStatus('refreshing')
      try {
        const result = parseTransactionRows(await transactionRows(token, sheet.id), 'sheet')
        if (result.error) throw new Error(result.error)
        if (!sameTransactions(result.transactions, budgetRef.current.transactions, budgetRef.current.categories, budgetRef.current.sheetDeleted)) actions.replace(result.transactions)
        const problems = await readFinance(token, sheet.id)
        const when = new Date().toISOString()
        markChecked(when)
        if (copy) actions.markCopied(when)
        setError(null)
        setStatus('idle')
        return { problems }
      } catch (e) {
        if (e instanceof SignInNeeded) {
          google.expire()
          setStatus('sign-in')
          return { error: 'Google sign-in ran out. Press Copy again to sign in.' }
        }
        setError(`${e.message} Your last transactions are kept.`)
        setStatus('error')
        return { error: `${e.message} Your last copy is kept.` }
      } finally {
        busy.current = false
      }
    },
    [actions, google, markChecked, readFinance],
  )

  // When the app opens, after signing in, and when a spreadsheet is linked.
  useEffect(() => {
    refresh()
  }, [refresh, budget.sheet?.id, appMode])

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

  /** Read the Paycheck Log now (the Paychecks page's "Refresh from spreadsheet"). `force` replaces your edits to `month`. */
  const loadPaychecks = useCallback(
    async (month, { force = false } = {}) => {
      const sheet = budgetRef.current.sheet
      if (!sheet) return false
      let token = google.getToken(SHEETS_SCOPE)
      try {
        if (!token) token = (await google.signIn()).token
        const ok = readPaycheckLog(await tabRows(token, sheet.id, INCOME_TAB), { month, force })
        // Step 85.3: also re-read the Savings Tracker, for the Distribution accounts card.
        try {
          const read = parseSavingsRows(await tabRows(token, sheet.id, SAVINGS_TAB))
          const savings = keepFlowsYear(budgetRef.current.savings, read.savings)
          if (!read.error && stableStringify(savings) !== stableStringify(budgetRef.current.savings)) actions.replaceFinance({ savings })
        } catch (e) {
          if (e instanceof SignInNeeded) throw e
        }
        return ok
      } catch (e) {
        if (e instanceof SignInNeeded) {
          google.expire()
          setStatus('sign-in')
        } else setPaycheckError(e.message)
        return false
      }
    },
    [actions, google, readPaycheckLog],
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
    setPaycheckError(null)
    setStatus('idle')
  }, [actions, markChecked])

  /** Step 108.3: link the last spreadsheet again in one tap; the effect above then reads it fresh. */
  const reconnect = useCallback(() => {
    forceNext.current = true
    actions.reconnect()
    setError(null)
    setFinanceError(null)
    setStatus('idle')
  }, [actions])

  /** Step 101: read every tab once more and keep it in the app (Settings → Copy). Must start from a click. */
  const copyAll = useCallback(async () => {
    if (!budgetRef.current.sheet) return { error: 'No spreadsheet is linked. Link it on the Budget page first.' }
    try {
      if (!google.getToken(SHEETS_SCOPE)) await google.signIn()
    } catch (e) {
      return { error: e.message }
    }
    return refresh({ copy: true })
  }, [google, refresh])

  /** Sign in again after the hourly sign-in ran out, then refresh. */
  const signIn = useCallback(async () => {
    try {
      await google.signIn([], 'sheets')
      await refresh({ force: true })
    } catch (e) {
      setError(e.message)
    }
  }, [google, refresh])

  return {
    // Step 101: on App, the money pages act as if nothing is linked (no Refresh, no sign-in prompts).
    connected: Boolean(budget.sheet) && !appMode,
    linked: Boolean(budget.sheet),
    appMode,
    copyAll,
    sheet: budget.sheet,
    lastSheet: budget.sheet ? null : budget.lastSheet ?? null,
    status: budget.sheet && !appMode ? status : 'off',
    error,
    financeError,
    paycheckError,
    loadPaychecks,
    checkedAt,
    refresh,
    preview,
    connect,
    disconnect,
    reconnect,
    signIn,
  }
}
