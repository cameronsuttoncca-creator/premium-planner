// Automatic checks for the shared Google sign-in. Run with: npm test

import { describe, expect, it } from 'vitest'
import { DRIVE_SCOPE, SHEETS_SCOPE, loadAuth, saveAuth, usableToken } from './googleApi'

const memory = (init = {}) => {
  const m = new Map(Object.entries(init))
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) }
}

describe('the Google sign-in on this device', () => {
  it('is usable only before it runs out (a minute early) and only for permissions it includes', () => {
    const auth = { token: 't', expiresAt: 200_000, scopes: [DRIVE_SCOPE] }
    expect(usableToken(auth, DRIVE_SCOPE, 100_000)).toBe('t')
    expect(usableToken(auth, SHEETS_SCOPE, 100_000)).toBeNull() // needs signing in again to allow Sheets
    expect(usableToken(auth, DRIVE_SCOPE, 150_000)).toBeNull()
  })
  it('saves and loads; a sign-in kept by the older sync code still works (Drive only)', () => {
    const storage = memory({ 'premium-planner:sync': JSON.stringify({ enabled: true, token: 'old', tokenExpiresAt: 5 }) })
    expect(loadAuth(storage)).toEqual({ token: 'old', expiresAt: 5, scopes: [DRIVE_SCOPE] })
    saveAuth({ token: 'new', expiresAt: 9, scopes: [DRIVE_SCOPE, SHEETS_SCOPE] }, storage)
    expect(loadAuth(storage).scopes).toContain(SHEETS_SCOPE)
    expect(loadAuth(memory())).toEqual({ token: null, expiresAt: 0, scopes: [] })
  })
})
