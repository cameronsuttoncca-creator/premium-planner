import { describe, expect, it } from 'vitest'
import { DEFAULT_LOOK, emptyData, normalizeData } from './storage'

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
