// The Google sign-in shared by Sync, the live spreadsheet, the calendar and Drive backups.
//
// Google's access lasts about an hour. With the sign-in service (Step 191) this device also keeps a
// sealed pass, and gets a new hour by itself. Without it, a click is needed to sign in again.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import * as googleApi from '../lib/googleApi'
import { PassEnded, finishSignIn, leaveForGoogle, renewAccess, serviceAddress, serviceReady, takeReturn } from '../lib/signInService'

const SIGNED_OUT = { token: null, expiresAt: 0, scopes: [] }
const EARLY_MS = 5 * 60_000 // renew this long before the hour is up
const RETRY_MS = 5 * 60_000 // after a renewal that didn't get through
const REST_MS = 60_000 // never renew more often than this
const LONGEST_MS = 60 * 60_000

const canRenew = (auth) => Boolean(auth.pass && serviceAddress())
const fresh = (auth, spare = EARLY_MS) => Boolean(auth.token) && auth.expiresAt - spare > Date.now()
const isOnline = () => globalThis.navigator?.onLine !== false

// Coming back from Google happens once per page load, whatever React redraws.
let back
const cameBack = () => (back === undefined ? (back = takeReturn()) : back)
let finishing = null

export function useGoogleAuth() {
  const [auth, setAuth] = useState(() => googleApi.loadAuth())
  const authRef = useRef(auth)
  const [waiting, setWaiting] = useState(() => Boolean(cameBack()?.code) || (canRenew(auth) && !fresh(auth, 60_000) && isOnline()))
  const [returned, setReturned] = useState(null) // { after, ok, error } once back from Google's page
  const running = useRef(null)
  const noCalendar = useRef(false)
  const lastRenewed = useRef(0)
  const lastFailed = useRef(0)

  const store = useCallback((next) => {
    authRef.current = next
    googleApi.saveAuth(next)
    setAuth(next)
  }, [])

  /** Another hour, without a click. True when there is usable access afterwards. */
  const renew = useCallback(() => {
    if (running.current) return running.current
    const work = async () => {
      // Another window may have renewed, signed in or signed out since.
      const saved = googleApi.loadAuth()
      if (saved.pass !== authRef.current.pass || (fresh(saved) && saved.token !== authRef.current.token)) store(saved)
      if (fresh(authRef.current)) return true
      if (!canRenew(authRef.current) || !isOnline() || Date.now() - lastRenewed.current < REST_MS) return fresh(authRef.current, 60_000)
      const { pass } = authRef.current
      if (!fresh(authRef.current, 60_000)) setWaiting(true)
      try {
        const next = await renewAccess(pass)
        if (googleApi.loadAuth().pass !== pass) return fresh(authRef.current, 60_000) // signed out or in again meanwhile
        lastRenewed.current = Date.now()
        store({ ...next, pass })
        return true
      } catch (e) {
        if (e instanceof PassEnded && googleApi.loadAuth().pass === pass) store({ ...authRef.current, pass: undefined })
        lastFailed.current = Date.now()
        return fresh(authRef.current, 60_000)
      }
    }
    running.current = work().finally(() => {
      running.current = null
      setWaiting(false)
    })
    return running.current
  }, [store])

  // Back from Google's page: swap the one-time code for access and a pass.
  useEffect(() => {
    const answer = cameBack()
    if (!answer || returned) return
    let stopped = false
    finishing ??= answer.code ? finishSignIn(answer).then((next) => ({ next }), (e) => ({ error: e.message })) : Promise.resolve({ error: answer.error })
    finishing.then(({ next, error }) => {
      if (stopped) return
      if (next) {
        lastRenewed.current = Date.now()
        store(next)
      }
      setWaiting(false)
      setReturned({ after: answer.after, ok: Boolean(next), error: error ?? null })
    })
    return () => {
      stopped = true
    }
  }, [returned, store])

  // Renew shortly before the hour is up, when you come back to the app, and when the internet returns.
  useEffect(() => {
    if (!canRenew(auth) || (cameBack()?.code && !returned)) return
    let timer = null
    let ended = false
    const again = (ms) => {
      if (ended) return
      clearTimeout(timer)
      timer = setTimeout(tick, Math.min(Math.max(ms, 0), LONGEST_MS))
    }
    const tick = () => renew().then(() => again(fresh(authRef.current) ? authRef.current.expiresAt - EARLY_MS - Date.now() + 1000 : RETRY_MS))
    const onVisible = () => document.visibilityState === 'visible' && !fresh(authRef.current) && again(0)
    if (fresh(auth)) again(auth.expiresAt - EARLY_MS - Date.now() + 1000)
    else tick()
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', onVisible)
    return () => {
      ended = true
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('online', onVisible)
    }
  }, [auth, renew, returned])

  /**
   * Sign in (must be started by a click). With `after`, and the service set up, this leaves the app for
   * Google's page and the app opens again afterwards (see `returned`). Without it, or when the service
   * can't be reached, Google's window opens over the app and access lasts about an hour.
   */
  const signIn = useCallback(async (extraScopes = [], after = null) => {
    const extra = Array.isArray(extraScopes) ? extraScopes : []
    // With your events kept in the planner, only connecting the calendar again asks for it (Step 232).
    const base = noCalendar.current && after !== 'calendar' ? googleApi.SCOPES.filter((s) => s !== googleApi.CALENDAR_SCOPE) : googleApi.SCOPES
    const wanted = [...base, ...extra]
    if (canRenew(authRef.current) && (await renew()) && wanted.every((s) => authRef.current.scopes.includes(s))) return authRef.current
    if (after && (await serviceReady())) {
      await leaveForGoogle(wanted, after)
      return new Promise(() => {}) // the page is closing
    }
    const next = await googleApi.signIn(extra, base)
    const { pass } = authRef.current
    store(pass ? { ...next, pass } : next)
    return authRef.current
  }, [renew, store])

  /** Google said the access no longer works. */
  const expire = useCallback(() => store({ ...authRef.current, token: null, expiresAt: 0 }), [store])

  /** Forget the sign-in on this device. */
  const signOut = useCallback(async () => {
    const { token } = authRef.current
    store(SIGNED_OUT)
    // Telling Google ends the sign-in on every device, so not with the service: this is one device.
    if (token && !serviceAddress()) await googleApi.signOut(token)
  }, [store])

  const skipCalendar = useCallback((off) => {
    noCalendar.current = off
  }, [])

  /** Usable access for this permission right now, or null. */
  const getToken = useCallback((scope) => googleApi.usableToken(authRef.current, scope), [])

  /** Is access on its way? Screens then wait instead of asking you to sign in. */
  const isWaiting = useCallback(
    () => waiting || (canRenew(authRef.current) && !fresh(authRef.current, 60_000) && isOnline() && Date.now() - Math.max(lastRenewed.current, lastFailed.current) >= REST_MS),
    [waiting],
  )

  // The same object until the sign-in changes, so screens don't redo work on every redraw.
  return useMemo(
    () => ({ auth, signIn, expire, signOut, getToken, isWaiting, returned, skipCalendar, stays: canRenew(auth) }),
    [auth, signIn, expire, signOut, getToken, isWaiting, returned, skipCalendar],
  )
}
