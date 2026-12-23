// Automatic checks for coming back from Google's sign-in page. Run with: npm test

import { describe, expect, it } from 'vitest'
import { loadAuth, saveAuth } from './googleApi'
import { PENDING_KEY, leaveForGoogle, serviceAddress, takeReturn } from './signInService'

function pretendWindow(href) {
  const kept = new Map()
  const win = {
    location: { href, assign: (to) => (win.went = to) },
    history: { state: { ppBack: 2 }, replaceState: (state, _t, to) => Object.assign(win, { state, shown: to }) },
    localStorage: { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v), removeItem: (k) => kept.delete(k) },
  }
  return win
}
const page = 'https://planner.test/planner/'

describe('signing in through the service', () => {
  it('goes to Google and accepts only the answer to that request, once', async () => {
    const win = pretendWindow(`${page}?add=task#x`)
    await leaveForGoogle(['scope-a'], 'sync', win)
    const asked = new URL(win.went).searchParams
    expect([asked.get('redirect_uri'), asked.get('scope'), asked.get('access_type'), asked.get('prompt')]).toEqual([page, 'openid email scope-a', 'offline', 'consent'])
    const { verifier } = JSON.parse(win.localStorage.getItem(PENDING_KEY))
    expect(win.went).not.toContain(verifier)
    win.location.href = `${page}?state=${asked.get('state')}&code=abc&scope=s`
    expect(takeReturn(win)).toEqual({ after: 'sync', code: 'abc', verifier })
    expect([win.shown, win.state]).toEqual([page, { ppBack: 2 }])
    expect(takeReturn(win)).toMatchObject({ after: null, error: expect.any(String) })
  })
  it('turns away another request’s answer, an old one, and a cancelled one', async () => {
    const setUp = async (query, age = 0) => {
      const win = pretendWindow(page)
      await leaveForGoogle([], 'sync', win)
      const state = new URL(win.went).searchParams.get('state')
      win.location.href = `${page}?${query.replace('STATE', state)}`
      return takeReturn(win, Date.now() + age)
    }
    expect(await setUp('state=other&code=abc')).toMatchObject({ after: null, error: expect.stringMatching(/finish/) })
    expect((await setUp('state=STATE&code=abc', 16 * 60_000)).code).toBeUndefined()
    expect(await setUp('state=STATE&error=access_denied')).toEqual({ after: 'sync', error: 'Google sign-in was cancelled.' })
    expect(takeReturn(pretendWindow(`${page}?add=task`))).toBeNull()
  })
  it('reads the service address, and keeps the pass with the sign-in', () => {
    const doc = (content) => ({ querySelector: () => (content === null ? null : { getAttribute: () => content }) })
    expect([serviceAddress(doc(' https://a.test/ ')), serviceAddress(doc('')), serviceAddress(doc(null)), serviceAddress(undefined)]).toEqual(['https://a.test', '', '', ''])
    const { localStorage } = pretendWindow(page)
    saveAuth({ token: null, expiresAt: 0, scopes: ['a'], pass: 'sealed' }, localStorage)
    expect(loadAuth(localStorage)).toEqual({ token: null, expiresAt: 0, scopes: ['a'], pass: 'sealed' })
  })
})
