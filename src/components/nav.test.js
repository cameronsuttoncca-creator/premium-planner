import { describe, expect, it } from 'vitest'
import { GROUPS } from './navGroups'
import { NAV, navCount, navItemOf, pageTabs, sectionOf } from './nav'

// Every view id the app can show on a computer, with where it sits in the sidebar: [entry id, group id, has tabs].
const VIEWS = {
  dashboard: ['dashboard', 'wealth', false],
  budget: ['budget', 'wealth', false],
  transactions: ['transactions', 'wealth', false],
  bills: ['bills', 'wealth', true],
  fincal: ['bills', 'wealth', true],
  paychecks: ['bills', 'wealth', true],
  networth: ['networth', 'wealth', true],
  savings: ['networth', 'wealth', true],
  debt: ['networth', 'wealth', true],
  investments: ['networth', 'wealth', true],
  finance: ['networth', 'wealth', true],
  whichcard: ['whichcard', 'wealth', false],
  report: ['report', 'wealth', false],
  today: ['today', 'planner', true],
  completed: ['today', 'planner', true],
  planner: ['planner', 'planner', true],
  upcoming: ['planner', 'planner', true],
  dates: ['planner', 'planner', true],
  projects: ['projects', 'planner', false],
  habits: ['habits', 'planner', false],
  notes: ['notes', 'planner', false],
  travel: ['travel', 'life', true],
  bucket: ['travel', 'life', true],
  books: ['books', 'life', false],
  recipes: ['recipes', 'life', false],
  health: ['health', 'life', false],
  review: ['review', 'life', false],
}

describe('the sidebar (Step 196, Meridian)', () => {
  it('has Money, Plan and Life, with these entries in this order', () => {
    expect(NAV.map((g) => g.title)).toEqual(['Wealth', 'Planner', 'Life'])
    expect(NAV.map((g) => g.items.map((i) => i.label))).toEqual([
      ['Overview', 'Budget', 'Transactions', 'Bills & income', 'Net worth', 'Cards', 'Reports'],
      ['Today', 'Calendar', 'Projects', 'Habits', 'Notes'],
      ['Travel', 'Books', 'Recipes', 'Health', 'Year in review'],
    ])
  })

  it('holds every page of the phone hubs exactly once (as an entry, a tab or an "also"), except Home and Settings', () => {
    const held = NAV.flatMap((g) => g.items.flatMap((i) => [...new Set([i.id, ...(i.tabs ?? []).map((t) => t.id), ...(i.also ?? [])])]))
    expect(new Set(held).size).toBe(held.length)
    const all = GROUPS.flatMap((g) => g.items.map((i) => i.id)).filter((id) => !['home', 'settings'].includes(id))
    expect([...held].sort()).toEqual([...all].sort())
    expect([...held].sort()).toEqual(Object.keys(VIEWS).sort())
  })

  it("an entry with tabs opens on its first tab, which is the entry's own view", () => {
    for (const item of NAV.flatMap((g) => g.items)) if (item.tabs) expect(item.tabs[0].id).toBe(item.id)
  })

  it.each(Object.entries(VIEWS))('%s sits under its entry and group', (view, [entry, group, tabbed]) => {
    expect(navItemOf(view).id).toBe(entry)
    expect(sectionOf(view)).toBe(group)
    const tabs = pageTabs(view)
    expect(tabs.length > 1).toBe(tabbed)
    if (tabbed && view !== 'finance') expect(tabs.map((t) => t.id)).toContain(view)
  })

  it('names the tabs of the grouped pages', () => {
    const labels = (view) => pageTabs(view).map((t) => t.label)
    expect(labels('paychecks')).toEqual(['Bills', 'Calendar', 'Paychecks'])
    expect(labels('debt')).toEqual(['Accounts', 'Goals', 'Debt', 'Investments'])
    expect(labels('completed')).toEqual(['To do', 'Done'])
    expect(labels('dates')).toEqual(['Calendar', 'Agenda', 'Dates'])
    expect(labels('bucket')).toEqual(['Travel', 'Someday'])
    expect(labels('budget')).toEqual([])
  })

  it('reads views with a part after the colon', () => {
    expect(navItemOf('project:x').id).toBe('projects')
    expect(sectionOf('project:x')).toBe('planner')
    expect(pageTabs('project:x')).toEqual([])
    expect(navItemOf('finance:debt').id).toBe('networth')
    expect(sectionOf('finance:debt')).toBe('wealth')
    expect(pageTabs('finance:debt').map((t) => t.id)).toEqual(['networth', 'savings', 'debt', 'investments'])
    expect(navItemOf('settings:data')).toBe(null)
    expect(sectionOf('settings:data')).toBe('settings')
    expect(pageTabs('settings:data')).toEqual([])
  })

  it('Home, Settings and Search have no entry and no tabs', () => {
    for (const view of ['home', 'settings', 'search', undefined]) {
      expect(navItemOf(view)).toBe(null)
      expect(pageTabs(view)).toEqual([])
    }
    expect(sectionOf('home')).toBe('home')
    expect(sectionOf(undefined)).toBe('home')
    expect(sectionOf('settings')).toBe('settings')
    expect(sectionOf('search')).toBe(null)
  })

  it('counts what waits on an entry', () => {
    const today = NAV[1].items[0]
    expect(navCount(today, { today: 3 })).toBe(3)
    expect(navCount(today, {})).toBe(0)
    expect(navCount(today, undefined)).toBe(0)
  })
})
