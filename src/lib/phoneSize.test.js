import { describe, expect, it } from 'vitest'
import { DEFAULT_PHONE_SIZE, PHONE_SIZE_KEY, applyPhoneSize, cleanPhoneSize, readPhoneSize, savePhoneSize, viewportContent } from './phoneSize'

const memory = () => {
  const m = new Map()
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) }
}

describe('phone size', () => {
  it('keeps only the four sizes, and starts at 85%', () => {
    expect(DEFAULT_PHONE_SIZE).toBe(85)
    expect(cleanPhoneSize(90)).toBe(90)
    expect(cleanPhoneSize('80')).toBe(80)
    expect(cleanPhoneSize(50)).toBe(85)
    expect(cleanPhoneSize('big')).toBe(85)
  })

  it('turns a size into the viewport setting', () => {
    expect(viewportContent(100)).toBe('width=device-width, initial-scale=1')
    expect(viewportContent(85)).toBe('width=device-width, initial-scale=0.85')
  })

  it('tells the stylesheet too, so text and buttons stay big enough (Step 189)', () => {
    const set = {}
    const doc = { querySelector: () => ({ setAttribute: (k, v) => (set[k] = v) }), documentElement: { style: { setProperty: (k, v) => (set[k] = v) } } }
    applyPhoneSize(80, doc)
    expect(set).toEqual({ content: 'width=device-width, initial-scale=0.8', '--phone-zoom': '0.8' })
  })

  it('is remembered on the device, and reading never fails', () => {
    const s = memory()
    expect(readPhoneSize(s)).toBe(85)
    savePhoneSize(90, s)
    expect(s.getItem(PHONE_SIZE_KEY)).toBe('90')
    expect(readPhoneSize(s)).toBe(90)
    s.setItem(PHONE_SIZE_KEY, '42')
    expect(readPhoneSize(s)).toBe(85)
    expect(readPhoneSize({ getItem: () => { throw new Error('blocked') } })).toBe(85)
  })
})
