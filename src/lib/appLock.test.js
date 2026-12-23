import { beforeEach, describe, expect, it } from 'vitest'
import { AWAY_MS, checkPin, locksNow, markSeen, readLock, removeLock, saveLock, waitAfter } from './appLock'

const memory = () => {
  const kept = new Map()
  return { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v), removeItem: (k) => kept.delete(k), kept }
}
const NOW = 1_800_000_000_000

describe('the app lock (Step 206)', () => {
  let store
  let tab
  beforeEach(() => {
    store = memory()
    tab = memory()
  })

  it('is off until switched on, and the PIN is never kept as typed', async () => {
    expect(readLock(store)).toBe(null)
    expect(locksNow({ now: NOW, store, tab })).toBe(false)
    await saveLock('2580', 'abc', store)
    expect([...store.kept.values()].join()).not.toContain('2580')
    expect(readLock(store).credentialId).toBe('abc')
    removeLock(store)
    expect(readLock(store)).toBe(null)
  })

  it('only takes 4 to 8 numbers', async () => {
    for (const bad of ['123', '123456789', '12a4', '']) await expect(saveLock(bad, null, store)).rejects.toThrow('4 to 8')
  })

  it('opens for the right PIN and not for a wrong one', async () => {
    await saveLock('2580', null, store)
    expect(await checkPin('2581', { now: NOW, store })).toEqual({ ok: false, wait: 0 })
    expect(await checkPin('2580', { now: NOW, store })).toEqual({ ok: true, wait: 0 })
  })

  it('makes you wait after 5 wrong PINs, even for the right one, and starts over once it opens', async () => {
    await saveLock('2580', null, store)
    let r
    for (let i = 0; i < 5; i++) r = await checkPin('0000', { now: NOW, store })
    expect(r).toEqual({ ok: false, wait: 30_000 })
    expect(await checkPin('2580', { now: NOW + 10_000, store })).toEqual({ ok: false, wait: 20_000 })
    expect((await checkPin('2580', { now: NOW + 30_000, store })).ok).toBe(true)
    expect(readLock(store).tries).toBe(0)
  })

  it('waits longer each time, up to 15 minutes', () => {
    expect([4, 5, 6, 7, 30].map(waitAfter)).toEqual([0, 30_000, 60_000, 120_000, 900_000])
  })

  it('locks when opened, and after 5 minutes away', async () => {
    await saveLock('2580', null, store)
    expect(locksNow({ now: NOW, store, tab })).toBe(true)
    markSeen(NOW, tab)
    expect(locksNow({ now: NOW + AWAY_MS, store, tab })).toBe(false)
    expect(locksNow({ now: NOW + AWAY_MS + 1, store, tab })).toBe(true)
    expect(locksNow({ now: NOW - 1000, store, tab })).toBe(true)
  })
})
