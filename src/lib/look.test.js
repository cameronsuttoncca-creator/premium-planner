import { describe, expect, it } from 'vitest'
import { DEFAULT_LOOK, inDarkHours, lookNow } from './look'
import { emptyData, normalizeData } from './storage'

describe('colour look (Settings → Look)', () => {
  it('starts on Navy & gold', () => {
    expect(DEFAULT_LOOK).toBe('wealth')
    expect(emptyData().settings.look).toBe('wealth')
  })

  it('gives older saved data the default look', () => {
    expect(normalizeData({ version: 13, tasks: [], settings: { name: 'Sam' } }).settings.look).toBe('wealth')
    expect(normalizeData({ version: 1, tasks: [] }).settings.look).toBe('wealth')
  })

  it('keeps a chosen look', () => {
    expect(normalizeData({ version: 13, tasks: [], settings: { look: 'navy' } }).settings.look).toBe('navy')
    expect(normalizeData({ version: 13, tasks: [], settings: { look: 'wealth' } }).settings.look).toBe('wealth')
  })

  it('ignores an unknown look', () => {
    expect(normalizeData({ version: 13, tasks: [], settings: { look: 'purple' } }).settings.look).toBe('wealth')
    expect(normalizeData({ version: 13, tasks: [], settings: { look: 7 } }).settings.look).toBe('wealth')
  })
})

describe('dark by itself (Step 209)', () => {
  const at = (h, m = 0) => new Date(2026, 11, 24, h, m)
  const settings = (s) => normalizeData({ version: 38, tasks: [], settings: s }).settings

  it('is dark from evening to morning, past midnight', () => {
    const s = settings({ look: 'schedule', darkFrom: '20:00', darkUntil: '07:00' })
    expect(lookNow(s, at(19, 59), true)).toBe('wealth')
    expect(lookNow(s, at(20), false)).toBe('navy')
    expect(lookNow(s, at(0), false)).toBe('navy')
    expect(lookNow(s, at(6, 59), false)).toBe('navy')
    expect(lookNow(s, at(7), false)).toBe('wealth')
  })

  it('works within one day, and equal times mean never', () => {
    expect(inDarkHours(at(13), '12:00', '14:00')).toBe(true)
    expect(inDarkHours(at(14), '12:00', '14:00')).toBe(false)
    expect(inDarkHours(at(12), '12:00', '12:00')).toBe(false)
  })

  it('follows the device', () => {
    const s = settings({ look: 'device' })
    expect(lookNow(s, at(12), true)).toBe('navy')
    expect(lookNow(s, at(23), false)).toBe('wealth')
  })

  it('leaves a picked look alone at any hour', () => {
    expect(lookNow(settings({ look: 'wealth' }), at(23), true)).toBe('wealth')
    expect(lookNow(settings({ look: 'navy' }), at(12), false)).toBe('navy')
  })

  it('uses 8 PM to 7 AM when no real times are saved', () => {
    expect(settings({ look: 'schedule', darkFrom: '25:00', darkUntil: 5 })).toMatchObject({ look: 'schedule', darkFrom: '20:00', darkUntil: '07:00' })
  })
})
