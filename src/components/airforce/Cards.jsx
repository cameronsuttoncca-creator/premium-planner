// Flashcards (Step 225): go through what's due, or practice one deck; and add cards of your own.

import { useState } from 'react'
import { addCard, answerCard, decks, dueCards, practiceOf, removeCard } from '../../lib/airforce/cards'
import { DeleteTwice } from '../Study'
import { Bar } from './Parts'

export function Practice({ cards, onAnswer, onClose }) {
  const [i, setI] = useState(0)
  const [shown, setShown] = useState(false)
  const [knew, setKnew] = useState(0)
  const card = cards[i]
  const answer = (yes) => {
    onAnswer(card.id, yes)
    if (yes) setKnew(knew + 1)
    setShown(false)
    setI(i + 1)
  }
  if (!card)
    return (
      <section className="bl-card af-card-end" data-testid="af-practice">
        <h2>Done for now</h2>
        <p>
          You knew {knew} of {cards.length}. The ones you missed come back tomorrow.
        </p>
        <button type="button" className="button button-primary" onClick={onClose}>
          Back to the decks
        </button>
      </section>
    )
  return (
    <section className="bl-card af-practice" aria-label="Flashcard" data-testid="af-practice">
      <p className="bl-muted">
        Card {i + 1} of {cards.length}
      </p>
      <button type="button" className="af-flash" onClick={() => setShown(true)} aria-expanded={shown}>
        <b>{card.front}</b>
        {shown ? <span>{card.back}</span> : <small>Say the answer, then tap to check</small>}
      </button>
      {shown ? (
        <div className="af-timer-buttons">
          <button type="button" className="button button-ghost" onClick={() => answer(false)}>
            Missed it
          </button>
          <button type="button" className="button button-primary" onClick={() => answer(true)}>
            Knew it
          </button>
        </div>
      ) : (
        <div className="af-timer-buttons">
          <button type="button" className="button button-primary" onClick={() => setShown(true)}>
            Show answer
          </button>
        </div>
      )}
      <button type="button" className="text-button" onClick={onClose}>
        Stop
      </button>
    </section>
  )
}

export const DueCards = ({ due, onStart }) => (
  <section className="bl-card af-due" data-testid="af-due">
    <h2 className="nw-card-title">Today’s cards</h2>
    <p>{due.length ? `${due.length} to go through, about ${Math.max(1, Math.round(due.length / 4))} minutes.` : 'You’re done for today. Cards you know come back after a few days, then after weeks.'}</p>
    {due.length > 0 && (
      <button type="button" className="button button-primary" onClick={() => onStart(due)}>
        Start
      </button>
    )}
  </section>
)
export function MyCards({ af, onChange }) {
  const [front, setFront] = useState('')
  const [back, setBack] = useState('')
  const add = (e) => {
    e.preventDefault()
    if (!front.trim() || !back.trim()) return
    onChange((x) => addCard(x, front, back))
    setFront('')
    setBack('')
  }
  return (
    <section className="bl-card">
      <h2 className="nw-card-title">My cards</h2>
      <form className="task-form" onSubmit={add}>
        <label className="field">
          <span className="field-label">Front</span>
          <input type="text" value={front} onChange={(e) => setFront(e.target.value)} maxLength={200} autoComplete="off" />
        </label>
        <label className="field">
          <span className="field-label">Back</span>
          <input type="text" value={back} onChange={(e) => setBack(e.target.value)} maxLength={500} autoComplete="off" />
        </label>
        <button type="submit" className="button button-ghost" disabled={!front.trim() || !back.trim()}>
          Add card
        </button>
      </form>
      <ul className="af-list">
        {af.myCards.map((c) => (
          <li key={c.id}>
            <span className="af-list-name">
              {c.front}
              <small>{c.back}</small>
            </span>
            <DeleteTwice what={`the card ${c.front}`} onDelete={() => onChange((x) => removeCard(x, c.id))} />
          </li>
        ))}
      </ul>
    </section>
  )
}

export function CardsTab({ af, today, onChange }) {
  const [cards, setCards] = useState(null)
  const due = dueCards(af, today)
  const all = decks(af)
  if (cards) return <Practice cards={cards} onAnswer={(id, yes) => onChange((x) => answerCard(x, id, yes, today))} onClose={() => setCards(null)} />
  return (
    <div className="nw-grid">
      <div className="nw-side">
        <DueCards due={due} onStart={setCards} />
        <section className="bl-card" aria-label="Decks">
          <h2 className="nw-card-title">Decks</h2>
          <ul className="af-list">
            {all.filter((d) => d.cards.length).map((d) => (
              <li key={d.id} data-testid="af-deck">
                <span className="af-list-name">
                  {d.name}
                  <small>
                    {d.open ? `${d.seen} of ${d.cards.length} started, ${d.known} known well` : 'Joins your daily cards when you start its chapter'}
                  </small>
                </span>
                <Bar value={d.known} total={d.cards.length} label={`${d.name}: ${d.known} of ${d.cards.length} known well`} />
                <button type="button" className="text-button" onClick={() => setCards(practiceOf(af, today, d))}>
                  Practice
                </button>
              </li>
            ))}
          </ul>
        </section>
      </div>
      <aside className="nw-side" aria-label="Your own cards">
        <MyCards af={af} onChange={onChange} />
      </aside>
    </div>
  )
}
