// Practising flashcards (Step 225): a card you know comes back after 1, 3, 7, 14, then 30 days; one you
// missed starts again tomorrow. New cards are added a few a day.

import { addDays } from '../dates'
import { makeId } from '../tasks'
import { DECKS } from './deck'

const GAPS = [1, 1, 3, 7, 14, 30]
export const NEW_A_DAY = 10
/** At most this many in one go, about ten minutes. */
export const ROUND = 40

/** Every deck, your own cards included; `open` once its chapter is begun. */
export function decks(af) {
  const begun = (r) => Boolean(r?.done || r?.skip || r?.steps)
  const all = DECKS.map((d) => ({ ...d, open: !d.opens || begun(af.items[d.opens]) || d.cards.some((c) => af.cards[c.id]) }))
  return [...all, { id: 'mine', name: 'My cards', subject: null, open: true, cards: af.myCards.map((c) => ({ ...c, deck: 'mine' })) }].map((d) => ({
    ...d,
    known: d.cards.filter((c) => (af.cards[c.id]?.box ?? 0) >= 4).length,
    seen: d.cards.filter((c) => af.cards[c.id]).length,
  }))
}

/** Cards to go through today: the ones due, then a few new ones, taken from the open decks in turn. */
export function dueCards(af, today, deckId = null) {
  const open = decks(af).filter((d) => (deckId ? d.id === deckId : d.open))
  const cards = open.flatMap((d) => d.cards)
  const due = cards.filter((c) => af.cards[c.id] && af.cards[c.id].due <= today)
  // A new card answered today is in box 0 or 1 and due tomorrow, so today's new ones can be counted.
  const started = Object.values(af.cards).filter((c) => c.box <= 1 && c.due === addDays(today, 1)).length
  const fresh = open.map((d) => d.cards.filter((c) => !af.cards[c.id]))
  const turns = []
  for (let i = 0; turns.length < NEW_A_DAY && fresh.some((l) => l[i]); i += 1) for (const l of fresh) if (l[i]) turns.push(l[i])
  const room = deckId ? NEW_A_DAY : Math.max(0, NEW_A_DAY - started)
  return [...due.sort((a, b) => (af.cards[a.id].due < af.cards[b.id].due ? -1 : 1)), ...turns.slice(0, room)].slice(0, ROUND)
}

/** The cards to practice when you pick a deck: what's due in it, else its first twenty. */
export function practiceOf(af, today, deck) {
  const due = dueCards(af, today, deck.id)
  return due.length ? due : deck.cards.slice(0, 20)
}

export function answerCard(af, id, knew, today) {
  const box = knew ? Math.min(5, (af.cards[id]?.box ?? 0) + 1) : 0
  return { ...af, cards: { ...af.cards, [id]: { box, due: addDays(today, GAPS[box]) } } }
}
export const addCard = (af, front, back) => ({ ...af, myCards: [...af.myCards, { id: `card-${makeId()}`, front: front.trim().slice(0, 200), back: back.trim().slice(0, 500) }] })
export const removeCard = (af, id) => ({ ...af, myCards: af.myCards.filter((c) => c.id !== id), cards: Object.fromEntries(Object.entries(af.cards).filter(([k]) => k !== id)) })
