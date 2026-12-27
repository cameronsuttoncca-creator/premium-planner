import { describe, expect, it } from 'vitest'
import { ENDPAPERS, ENDPAPER_KEY, JOURNAL_KEY, readEndpaper, readJournal, saveJournal, setEndpaper } from './journalLook'
import { isBigKey } from './bigStore'
import { LOOKS } from './look'

const fakeStorage = () => {
  const map = new Map()
  return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, v), removeItem: (k) => map.delete(k) }
}

describe('the Journal look (this device only)', () => {
  it('is off until it is turned on, and leaves nothing behind when it is turned off', () => {
    const s = fakeStorage()
    expect(readJournal(s)).toBe(false)
    saveJournal(true, s)
    expect(readJournal(s)).toBe(true)
    saveJournal(false, s)
    expect(readJournal(s)).toBe(false)
    expect(s.getItem(JOURNAL_KEY)).toBe(null)
  })

  it('is off when storage is blocked', () => {
    const blocked = { getItem: () => { throw new Error('no') }, setItem: () => { throw new Error('no') } }
    expect(readJournal(blocked)).toBe(false)
    expect(() => saveJournal(true, blocked)).not.toThrow()
    // Some windows refuse even to name it; this is read as the app starts, so it must not stop there.
    const was = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, get: () => { throw new Error('denied') } })
    try {
      expect(readJournal()).toBe(false)
      expect(() => saveJournal(true)).not.toThrow()
    } finally {
      if (was) Object.defineProperty(globalThis, 'localStorage', was)
      else delete globalThis.localStorage
    }
  })

  it('stays out of the saved data', () => {
    expect(isBigKey(JOURNAL_KEY)).toBe(false)
    expect(LOOKS).not.toContain('journal')
  })
})

describe('the endpaper (Step 247)', () => {
  it('is the quiet green cloth until another is chosen, and anything unknown is the cloth again', () => {
    const s = fakeStorage()
    expect(readEndpaper(s)).toBe('cloth')
    for (const { id } of ENDPAPERS) {
      setEndpaper(id, s)
      expect(readEndpaper(s)).toBe(id)
    }
    s.setItem(ENDPAPER_KEY, 'wallpaper')
    expect(readEndpaper(s)).toBe('cloth')
  })
})
