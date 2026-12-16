import { describe, it, expect } from 'vitest'
import { normalizeLearning, searchLearning } from './learning'
import { addCards } from './flashcards'
import {
  yearFrom,
  yearLabel,
  rangeLabel,
  yearsBetween,
  saveTimeline,
  saveEvent,
  saveEra,
  removeEra,
  eventProblem,
  rulerLayout,
  chronicle,
  saveTree,
  savePerson,
  removePerson,
  focusView,
  treeLayout,
  parentChoices,
  personProblem,
  cardSuggestions,
  normalizeTrees,
  timelineOf,
  treeOf,
} from './timelines'

const base = () => normalizeLearning(null)
const subId = (l) => l.subjects[0].id

describe('years', () => {
  it('reads BCE as negative, has no year 0 and labels sensibly', () => {
    expect(yearFrom('490', true)).toBe(-490)
    expect(yearFrom('1,066', false)).toBe(1066)
    expect(yearFrom('0', false)).toBe(null)
    expect(yearLabel(-490)).toBe('490 BCE')
    expect(yearLabel(30, true)).toBe('c. 30 CE')
    expect(yearLabel(1066)).toBe('1066')
    expect(rangeLabel({ year: -1550, endYear: -1070 })).toBe('1550–1070 BCE')
    expect(rangeLabel({ year: -27, endYear: 14 })).toBe('27 BCE – 14 CE')
    expect(yearsBetween(-1, 1)).toBe(1)
    expect(yearsBetween(-490, -480)).toBe(10)
  })
})

describe('timelines', () => {
  const build = () => {
    let l = base()
    const t = saveTimeline(l, { subjectId: subId(l), name: 'Test kingdoms' })
    l = t.learning
    const era = saveEra(l, t.id, { name: 'Early age', start: -3000, end: -2000 })
    l = era.learning
    l = saveEvent(l, t.id, { title: 'Founding', year: -2900, approx: true }).learning
    l = saveEvent(l, t.id, { title: 'Great wall', year: -2500, endYear: -2400 }).learning
    l = saveEvent(l, t.id, { title: 'Late event', year: -1000 }).learning
    return { l, id: t.id, eraId: era.id }
  }
  it('saves events and eras and checks the form', () => {
    const { l, id } = build()
    const tl = timelineOf(l, id)
    expect(tl.events).toHaveLength(3)
    expect(tl.eras).toHaveLength(1)
    expect(eventProblem({ title: 'x', year: '' })).toMatch(/year/)
    expect(eventProblem({ title: 'x', year: -10, endYear: -20 })).toMatch(/after/)
    expect(eventProblem({ title: 'x', year: -10, endYear: 5 })).toBe('')
  })
  it('lays out a ruler with eras and lanes, and groups the list by era', () => {
    const { l, id } = build()
    const r = rulerLayout(timelineOf(l, id))
    expect(r.min).toBeLessThan(-3000)
    expect(r.max).toBeGreaterThan(-1000)
    expect(r.eras[0].width).toBeGreaterThan(0)
    expect(r.events.map((e) => e.title)).toEqual(['Founding', 'Great wall', 'Late event'])
    expect(r.events[0].era.name).toBe('Early age')
    expect(r.ticks.length).toBeGreaterThan(2)
    const g = chronicle(timelineOf(l, id))
    expect(g.map((x) => x.era?.name ?? null)).toEqual(['Early age', null])
    expect(g[0].events).toHaveLength(2)
  })
  it('keeps events when their era is removed', () => {
    const { l, id, eraId } = build()
    const after = timelineOf(removeEra(l, id, eraId), id)
    expect(after.eras).toHaveLength(0)
    expect(after.events).toHaveLength(3)
  })
  it('survives a save and reload, and drops timelines whose subject is gone', () => {
    const { l, id } = build()
    const again = normalizeLearning(JSON.parse(JSON.stringify(l)))
    expect(timelineOf(again, id).events).toHaveLength(3)
    const gone = normalizeLearning({ ...l, subjects: l.subjects.slice(1) })
    expect(gone.timelines).toHaveLength(0)
  })
  it('suggests date and era cards, and leaves out ones already made', () => {
    const { l, id } = build()
    const s = cardSuggestions(l, { kind: 'timeline', id })
    const when = s.find((x) => x.origin.endsWith(':when') && x.front.includes('Great wall'))
    expect(when.back).toBe('2500–2400 BCE')
    expect(s.some((x) => x.kind === 'Era' && x.back === 'Early age')).toBe(true)
    const l2 = addCards(l, [when]).learning
    expect(cardSuggestions(l2, { kind: 'timeline', id }).some((x) => x.origin === when.origin)).toBe(false)
  })
  it('is found by search', () => {
    const { l } = build()
    expect(searchLearning(l, ['great', 'wall']).some((x) => x.kind === 'timeline')).toBe(true)
  })
})

describe('family trees', () => {
  const build = () => {
    let l = base()
    const t = saveTree(l, { subjectId: subId(l), name: 'Test family' })
    l = t.learning
    const add = (f) => {
      const r = savePerson(l, t.id, f)
      l = r.learning
      return r.id
    }
    const a = add({ name: 'Ann' })
    const b = add({ name: 'Bob', partners: [a] })
    const c = add({ name: 'Cal', parents: [a, b] })
    const d = add({ name: 'Dee', parents: [a, b] })
    const e = add({ name: 'Eve', parents: [c] })
    return { l, id: t.id, a, b, c, d, e }
  }
  it('keeps partners on both sides and works out children and siblings', () => {
    const { l, id, a, b, c, d } = build()
    const tree = treeOf(l, id)
    expect(tree.people.find((p) => p.id === a).partners).toEqual([b])
    const f = focusView(tree, c)
    expect(f.parents.map((p) => p.name).sort()).toEqual(['Ann', 'Bob'])
    expect(f.siblings.map((p) => p.id)).toEqual([d])
    expect(f.children.map((p) => p.name)).toEqual(['Eve'])
  })
  it('never lets someone be their own ancestor', () => {
    const { l, id, a, e } = build()
    const tree = treeOf(l, id)
    expect(parentChoices(tree, a).some((p) => p.id === e)).toBe(false)
    expect(personProblem(tree, { id: a, name: 'Ann', parents: [e] })).toMatch(/ancestor/)
    const raw = { people: [{ id: 'x', name: 'X', parents: ['y'] }, { id: 'y', name: 'Y', parents: ['x'] }], subjectId: 's', name: 'Loop' }
    const [clean] = normalizeTrees([raw], { subjects: new Set(['s']), topics: new Set(), notes: new Set() })
    expect(clean.people.filter((p) => p.parents.length).length).toBe(1)
  })
  it('lays out generations with partners side by side', () => {
    const { l, id, a, b, c, e } = build()
    const lay = treeLayout(treeOf(l, id))
    expect(lay.rows).toHaveLength(3)
    expect(lay.pos[a].row).toBe(0)
    expect(lay.pos[c].row).toBe(1)
    expect(lay.pos[e].row).toBe(2)
    expect(Math.abs(lay.pos[a].col - lay.pos[b].col)).toBe(1)
    expect(lay.couples).toHaveLength(1)
    expect(lay.families.find((f) => f.parents.length === 2).children).toHaveLength(2)
  })
  it('removing a person removes the links to them', () => {
    const { l, id, a, c } = build()
    const tree = treeOf(removePerson(l, id, a), id)
    expect(tree.people.find((p) => p.id === c).parents).not.toContain(a)
    expect(tree.people.some((p) => p.partners.includes(a))).toBe(false)
  })
  it('suggests parent, partner and children cards', () => {
    const { l, id } = build()
    const s = cardSuggestions(l, { kind: 'tree', id })
    expect(s.find((x) => x.front === "Who are Cal's parents?").back).toMatch(/Ann and Bob|Bob and Ann/)
    expect(s.find((x) => x.front === "Name Ann's children.").back).toBe('Cal and Dee')
    expect(s.some((x) => x.kind === 'Partner')).toBe(true)
  })
})
