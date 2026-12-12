// The Google sign-in shared by Sync and the live spreadsheet connection.
// Remembered on this device for about an hour; after that a click is needed to sign in again.

import { useCallback, useMemo, useRef, useState } from 'react'
import * as googleApi from '../lib/googleApi'

const SIGNED_OUT = { token: null, expiresAt: 0, scopes: [] }

export function useGoogleAuth() {
  const [auth, setAuth] = useState(() => googleApi.loadAuth())
  const authRef = useRef(auth)

  const store = useCallback((next) => {
    authRef.current = next
    googleApi.saveAuth(next)
    setAuth(next)
  }, [])

  /** Open Google's sign-in (must be started by a click). */
  const signIn = useCallback(async (extraScopes = []) => {
    const next = await googleApi.signIn(Array.isArray(extraScopes) ? extraScopes : [])
    store(next)
    return next
  }, [store])

  /** Google said the sign-in no longer works. */
  const expire = useCallback(() => store({ ...authRef.current, token: null, expiresAt: 0 }), [store])

  const signOut = useCallback(async () => {
    const { token } = authRef.current
    store(SIGNED_OUT)
    if (token) await googleApi.signOut(token)
  }, [store])

  /** A usable sign-in for this permission right now, or null. */
  const getToken = useCallback((scope) => googleApi.usableToken(authRef.current, scope), [])

  // The same object until the sign-in changes, so screens don't redo work on every redraw.
  return useMemo(() => ({ auth, signIn, expire, signOut, getToken }), [auth, signIn, expire, signOut, getToken])
}
