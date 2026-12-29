import { beforeEach, describe, expect, it } from 'vitest'
import { NAV } from '../components/nav'
import { CHAPTERS, around, bookIndex, bookPages, chapterIdOf, chapterOf, findPage, isForward, pageAt, pageNumber, placeOf } from './book'
import { FIRST_RIBBONS, MOST_RIBBONS, readRibbons, saveRibbons, toggleRibbon } from './ribbons'

const projects = [{ id: 'a', name: 'Porch' }, { id: 'b', name: 'Tires' }]
const pages = bookPages(projects)

describe('the book’s map', () => {
  it('has a page for everything the menu had', () => {
    const views = NAV.flatMap((g) => g.items.flatMap((i) => i.tabs?.map((t) => t.id) ?? [i.id]))
    for (const view of ['home', 'search', 'settings', ...views]) expect(pageAt(pages, placeOf(view)), view).toBeTruthy()
  })
  it('numbers each page once, rising through the book', () => {
    const n = pages.map((p) => p.n)
    expect(new Set(n).size).toBe(n.length)
    expect(n).toEqual([...n].sort((a, b) => a - b))
  })
  it('keeps every page inside its chapter’s hundred', () => {
    for (const c of CHAPTERS) for (const p of c.pages) expect(Math.floor(p.n / 100) * 100).toBe(c.n)
  })
  it('gives each project a page of its own', () => {
    expect(pageAt(pages, 'project:b')).toMatchObject({ n: 211, label: 'Tires', chapter: 'plan' })
    expect(chapterOf(pageAt(pages, 'project:b')).title).toBe('The Plan')
  })
  it('turns from cover to cover', () => {
    let page = pages[0]
    let turned = 0
    while (around(pages, page.place).next) {
      page = around(pages, page.place).next
      turned += 1
    }
    expect(turned).toBe(pages.length - 1)
    expect(page.place).toBe('settings')
    expect(around(pages, 'plate').back).toBe(null)
    expect(around(pages, 'nowhere')).toEqual({ back: null, next: null })
  })
  it('knows which way to turn', () => {
    expect(isForward(pages, 'today', 'budget')).toBe(true)
    expect(isForward(pages, 'budget', 'today')).toBe(false)
  })
  it('finds a page by its number, or the opening it is on', () => {
    expect(findPage(pages, '302').place).toBe('budget')
    expect(findPage(pages, ' 106 ').place).toBe('planner@month')
    expect(findPage(pages, '999').place).toBe('settings')
    expect(findPage(pages, '300').place).toBe('chapter:money')
    expect(findPage(pages, '1').place).toBe('home')
    for (const bad of ['', 'abc', '1000', '-3', null]) expect(findPage(pages, bad)).toBe(null)
  })
  it('reads the app’s views', () => {
    expect(placeOf('planner', 'week')).toBe('planner@week')
    expect(placeOf('settings:data')).toBe('settings')
    expect(placeOf('recipes', 'month', 'plan')).toBe('recipes@plan')
    expect(chapterIdOf('recipes@plan')).toBe('kitchen')
    expect(findPage(pages, '604').place).toBe('recipes@lunch')
    expect(placeOf('project:a')).toBe('project:a')
    expect(pageNumber(pages[0]) + pageNumber(pages[1]) + pageNumber(pages[3])).toBe('i101')
  })
  it('knows whose paper a page is on', () => {
    expect(['chapter:money', 'budget', 'project:a', 'planner@week', 'home', 'settings'].map(chapterIdOf)).toEqual(['money', 'money', 'plan', 'days', null, null])
  })
  it('has an index by the alphabet, with other names for pages', () => {
    const index = bookIndex(projects)
    const names = index.map((e) => e.label)
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)))
    expect(new Set(names).size).toBe(names.length)
    expect(index.find((e) => e.label === 'Groceries')).toEqual({ label: 'Groceries', place: 'recipes@grocery', n: 617 })
    expect(index.find((e) => e.label === 'Porch').n).toBe(210)
    expect(index.every((e) => e.n > 1)).toBe(true)
  })
})

describe('ribbons', () => {
  const kept = new Map()
  beforeEach(() => {
    kept.clear()
    globalThis.localStorage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) }
  })
  it('starts with one at Today and remembers yours', () => {
    expect(readRibbons()).toEqual(FIRST_RIBBONS)
    saveRibbons(toggleRibbon(readRibbons(), 'budget'))
    expect(readRibbons()).toEqual(['today', 'budget'])
    saveRibbons([])
    expect(readRibbons()).toEqual([])
  })
  it('survives something odd in storage', () => {
    kept.set('premium-planner:ribbons', '{"no":')
    expect(readRibbons()).toEqual(FIRST_RIBBONS)
    kept.set('premium-planner:ribbons', '[1,"today","today"]')
    expect(readRibbons()).toEqual(['today'])
  })
  it('takes one out, and makes room for a new one', () => {
    expect(toggleRibbon(['today', 'budget'], 'today')).toEqual(['budget'])
    const full = Array.from({ length: MOST_RIBBONS }, (_, i) => `p${i}`)
    expect(toggleRibbon(full, 'new')).toEqual([...full.slice(1), 'new'])
  })
})
