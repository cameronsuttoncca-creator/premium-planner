import { describe, expect, it } from 'vitest'
import { GROUPS } from './navGroups'
import { SECTIONS, sectionOf } from './topNav'

describe('top bar sections (Step 153)', () => {
  it('every page in the old menu groups appears in exactly one section, except Home, Learning, Settings and Other Financials (phone-only, Step 164)', () => {
    const inSections = SECTIONS.flatMap((s) => s.pages.map((p) => p.id))
    expect(new Set(inSections).size).toBe(inSections.length)
    const all = GROUPS.flatMap((g) => g.items.map((i) => i.id)).filter((id) => !['home', 'learning', 'settings', 'finance'].includes(id))
    expect([...all].sort()).toEqual([...inSections].sort())
  })

  it('uses short labels in the page tabs', () => {
    const wealth = SECTIONS.find((s) => s.id === 'wealth').pages
    expect(wealth.map((p) => p.short).slice(0, 3)).toEqual(['Overview', 'Safe to spend', 'Budget'])
    expect(wealth.find((p) => p.id === 'fincal').short).toBe('Calendar')
  })

  it('finds the section a view belongs to', () => {
    expect(sectionOf(undefined)).toBe('home')
    expect(sectionOf('home')).toBe('home')
    expect(sectionOf('learning')).toBe('learning')
    expect(sectionOf('budget')).toBe('wealth')
    expect(sectionOf('finance:debt')).toBe('wealth')
    expect(sectionOf('project:abc')).toBe('planner')
    expect(sectionOf('travel')).toBe('life')
    expect(sectionOf('settings')).toBe(null)
    expect(sectionOf('search')).toBe(null)
  })
})
