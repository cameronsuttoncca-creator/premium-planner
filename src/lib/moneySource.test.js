import { describe, expect, it } from 'vitest'
import { canKeepInApp, copiedText, copySummary } from './moneySource'
import { emptyBudget, normalizeBudget } from './budget'
import { normalizeData } from './storage'

describe('money source (Step 101)', () => {
  it('lists only what the app holds', () => {
    const budget = { ...emptyBudget(), transactions: [{}, {}], accounts: { list: [{}, {}, {}] }, overview: { cards: [{}] }, report: { month: 'x' } }
    const paychecks = { months: { '2026-11': { checks: [{}, {}] }, '2026-12': { checks: [{}] } } }
    expect(copySummary(budget, paychecks)).toEqual([
      { label: 'Transactions', value: '2' },
      { label: 'Accounts', value: '3' },
      { label: 'Paychecks', value: '3' },
      { label: 'Cards', value: '1' },
      { label: 'Monthly reports', value: '✓' },
    ])
    expect(copySummary(emptyBudget(), null)).toEqual([])
  })

  it('only lets you keep money in the app once there is something to keep', () => {
    expect(canKeepInApp(emptyBudget())).toBe(false)
    expect(canKeepInApp({ ...emptyBudget(), copiedAt: '2026-12-13T09:40:00Z' })).toBe(true)
  })

  it('saves the setting and the copy time, defaulting to the spreadsheet', () => {
    expect(normalizeData({ tasks: [] }).settings.moneySource).toBe('sheet')
    expect(normalizeData({ tasks: [], settings: { moneySource: 'app' } }).settings.moneySource).toBe('app')
    expect(normalizeData({ tasks: [], settings: { moneySource: 'x' } }).settings.moneySource).toBe('sheet')
    expect(normalizeBudget({ copiedAt: '2026-12-13T09:40:00Z' }).copiedAt).toBe('2026-12-13T09:40:00Z')
    expect(copiedText(null)).toBe('Not copied yet')
    expect(copiedText('2026-12-13T15:40:00')).toMatch(/^Last copied Dec 13, 3:40/)
  })
})
