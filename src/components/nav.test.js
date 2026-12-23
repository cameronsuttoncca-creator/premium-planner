import { describe, expect, it } from 'vitest'
import { GROUPS } from './navGroups'
import { NAV, navCount, navItemOf, pageTabs, sectionOf } from './nav'

// Every view id the app can show on a computer, with where it sits in the sidebar: [entry id, group id, has tabs].
const VIEWS = {
  dashboard: ['dashboard', 'money', false],
  budget: ['budget', 'money', false],
  transactions: ['transactions', 'money', false],
  bills: ['bills', 'money', true],
  fincal: ['bills', 'money', true],
  paychecks: ['bills', 'money', true],
  networth: ['networth', 'money', true],
  savings: ['networth', 'money', true],
  debt: ['networth', 'money', true],
  investments: ['networth', 'money', true],
  finance: ['networth', 'money', true],
  whichcard: ['whichcard', 'money', false],
  report: ['report', 'money', false],
  today: ['today', 'plan', true],
  completed: ['today', 'plan', true],
  planner: ['planner', 'plan', true],
  upcoming: ['planner', 'plan', true],
  dates: ['planner', 'plan', true],
  projects: ['projects', 'plan', false],
  habits: ['habits', 'plan', false],
  notes: ['notes', 'plan', false],
  travel: ['travel', 'life', false],
  bucket: ['travel', 'life', false],
  books: ['books', 'life', false],
  recipes: ['recipes', 'life', false],
  health: ['health', 'life', false],
  review: ['review', 'life', false],
}

describe('the sidebar (Step 196, Meridian)', () => {
  it('has Money, Plan and Life, with these entries in this order', () => {
    expect(NAV.map((g) => g.title)).toEqual(['Money', 'Plan', 'Life'])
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
    expect(labels('bucket')).toEqual([]) // Travel draws its own switch, with Someday on it
    expect(labels('budget')).toEqual([])
  })

  it('reads views with a part after the colon', () => {
    expect(navItemOf('project:x').id).toBe('projects')
    expect(sectionOf('project:x')).toBe('plan')
    expect(pageTabs('project:x')).toEqual([])
    expect(navItemOf('finance:debt').id).toBe('networth')
    expect(sectionOf('finance:debt')).toBe('money')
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
