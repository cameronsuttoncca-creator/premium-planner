import { describe, expect, it } from 'vitest'
import { newAirforce } from '../airforce'
import { NEW_A_DAY, ROUND, addCard, answerCard, decks, dueCards, removeCard } from './cards'
import { DECKS } from './deck'

const D = '2027-02-01'
describe('flashcards', () => {
  it('every card has two sides and its own id', () => {
    const all = DECKS.flatMap((d) => d.cards)
    expect(all.length).toBeGreaterThan(300)
    expect(new Set(all.map((c) => c.id)).size).toBe(all.length)
    for (const c of all) expect(c.front && c.back && /^[a-z]+-[a-z0-9-]+$/.test(c.id), JSON.stringify(c)).toBeTruthy()
  })
  it('decks open with their chapter', () => {
    const open = (af) => decks(af).filter((d) => d.open).map((d) => d.id)
    expect(open(newAirforce())).toEqual(['vocab', 'mine'])
    expect(open({ ...newAirforce(), items: { 'c06-01_02': { steps: { read: D } } } })).toEqual(['vocab', 'math', 'mine'])
  })
  it('known cards come back later and later; missed ones tomorrow', () => {
    let af = newAirforce()
    const [first, second] = dueCards(af, D)
    expect(dueCards(af, D)).toHaveLength(NEW_A_DAY)
    af = answerCard(answerCard(af, first.id, true, D), second.id, false, D)
    expect(af.cards[first.id]).toEqual({ box: 1, due: '2027-02-02' })
    expect(af.cards[second.id]).toEqual({ box: 0, due: '2027-02-02' })
    expect(dueCards(af, D)).toHaveLength(NEW_A_DAY - 2)
    af = answerCard(af, first.id, true, '2027-02-02')
    expect(af.cards[first.id]).toEqual({ box: 2, due: '2027-02-05' })
    expect(dueCards(af, '2027-02-02').map((c) => c.id)).toContain(second.id)
    expect(dueCards(af, '2027-02-02').map((c) => c.id)).not.toContain(first.id)
  })
  it('never more than one sitting, and your own cards count', () => {
    let af = addCard(newAirforce(), ' Knot ', 'One nautical mile an hour')
    expect(af.myCards[0]).toMatchObject({ front: 'Knot' })
    expect(dueCards(af, D).some((c) => c.front === 'Knot')).toBe(true)
    af = answerCard(af, af.myCards[0].id, true, D)
    expect(removeCard(af, af.myCards[0].id)).toMatchObject({ myCards: [], cards: {} })
    for (const c of DECKS[0].cards) af = answerCard(af, c.id, false, D)
    expect(dueCards(af, '2027-02-10')).toHaveLength(ROUND)
  })
})
