// The Study page (Step 109, design SD1 "Subject tiles"): a navy band with the cards due today,
// a tile per subject, and a subject page with its decks and cards. Review shows one card at a
// time: show the answer, then Again / Hard / Good / Easy (spaced repetition, see lib/study.js).
// Cards are added by hand, pasted as a list, or imported from a CSV file (Quizlet, Anki).
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  GRADES,
  GRADE_LABELS,
  SUBJECT_COLORS,
  addCards,
  deckStats,
  lastSevenDays,
  logReview,
  minutesFor,
  newDeck,
  newSubject,
  nextLabel,
  parseCardFile,
  parsePastedCards,
  rateCard,
  removeDeck,
  removeSubject,
  studyQueue,
  studyStreak,
  subjectStats,
  weekSummary,
} from '../lib/study'
import { useNarrowScreen } from '../hooks/useNarrowScreen'
import { Modal } from './Modal'

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

export function StudyView({ study, now, update, startAdding = false }) {
  const narrow = useNarrowScreen()
  const [screen, setScreen] = useState({ kind: 'home' }) // home | subject (id) | review (subjectId?, deckId?)
  const [adding, setAdding] = useState(startAdding ? {} : null) // { subjectId?, deckId? }
  const [importing, setImporting] = useState(null)
  const [editingSubject, setEditingSubject] = useState(null) // 'new' or a subject
  const [editingCard, setEditingCard] = useState(null)
  const [message, setMessage] = useState('')

  const stats = useMemo(() => subjectStats(study, now), [study, now])
  const queue = studyQueue(study, now)
  const streak = studyStreak(study.log, now)
  const week = weekSummary(study.log, now)
  const subject = screen.kind === 'subject' ? study.subjects.find((s) => s.id === screen.id) : null

  useEffect(() => {
    if (screen.kind === 'subject' && !subject) setScreen({ kind: 'home' })
  }, [screen.kind, subject])

  const say = (m) => {
    setMessage(m)
    window.setTimeout(() => setMessage(''), 6000)
  }

  if (screen.kind === 'review') {
    return (
      <Review
        study={study}
        now={now}
        scope={screen}
        update={update}
        onEdit={setEditingCard}
        onDone={() => setScreen(screen.back ?? { kind: 'home' })}
        editing={editingCard}
        onCloseEdit={() => setEditingCard(null)}
      />
    )
  }

  const modals = (
    <>
      {adding && (
        <AddCards
          study={study}
          start={adding}
          onClose={() => setAdding(null)}
          onAdd={(subjectId, deckId, cards, again) => {
            const r = addCards(study, subjectId, deckId, cards, new Date())
            update(() => r.study)
            say(r.added ? `Added ${plural(r.added, 'card')}${r.duplicates ? `; ${plural(r.duplicates, 'card')} you already had were skipped` : ''}.` : 'Those cards are already in that deck.')
            if (!again) setAdding(null)
            return r.added
          }}
        />
      )}
      {importing && (
        <ImportCards
          study={study}
          start={importing}
          onClose={() => setImporting(null)}
          onAdd={(subjectId, deckId, cards) => {
            const r = addCards(study, subjectId, deckId, cards, new Date())
            update(() => r.study)
            say(`Imported ${plural(r.added, 'card')}${r.newDecks ? ` into ${plural(r.newDecks, 'new deck')}` : ''}${r.duplicates ? `; ${plural(r.duplicates, 'repeat')} skipped` : ''}.`)
            setImporting(null)
          }}
        />
      )}
      {editingSubject && (
        <SubjectForm
          subject={editingSubject === 'new' ? null : editingSubject}
          cardCount={editingSubject === 'new' ? 0 : (stats.find((s) => s.id === editingSubject.id)?.cards ?? 0)}
          onClose={() => setEditingSubject(null)}
          onSave={(name, color) => {
            if (editingSubject === 'new') {
              const s = newSubject(name, color)
              update((st) => ({ ...st, subjects: [...st.subjects, s], decks: [...st.decks, newDeck(s.id, 'General')] }))
            } else update((st) => ({ ...st, subjects: st.subjects.map((x) => (x.id === editingSubject.id ? { ...x, name: name.trim(), color } : x)) }))
            setEditingSubject(null)
          }}
          onDelete={() => {
            update((st) => removeSubject(st, editingSubject.id))
            setEditingSubject(null)
            setScreen({ kind: 'home' })
          }}
        />
      )}
      {editingCard && <CardForm study={study} card={editingCard} update={update} onClose={() => setEditingCard(null)} />}
    </>
  )

  if (subject) {
    return (
      <div className="view study-view" data-testid="study-subject">
        <SubjectPage
          study={study}
          now={now}
          subject={subject}
          stat={stats.find((s) => s.id === subject.id)}
          narrow={narrow}
          update={update}
          onBack={() => setScreen({ kind: 'home' })}
          onReview={(deckId) => setScreen({ kind: 'review', subjectId: subject.id, deckId, back: { kind: 'subject', id: subject.id } })}
          onAdd={(deckId) => setAdding({ subjectId: subject.id, deckId })}
          onImport={() => setImporting({ subjectId: subject.id })}
          onEditSubject={() => setEditingSubject(subject)}
          onEditCard={setEditingCard}
        />
        {message && (
          <p className="study-message" role="status">
            {message}
          </p>
        )}
        {modals}
      </div>
    )
  }

  const days = lastSevenDays(study.log, now)
  return (
    <div className="view study-view" data-testid="study-view">
      {!narrow && (
        <header className="view-header">
          <h1>Study</h1>
        </header>
      )}
      <section className={`study-band ${narrow ? 'is-phone' : ''}`} data-testid="study-band">
        <div>
          <p className="study-eyebrow">Today</p>
          <p className="study-due" data-testid="study-due">
            {queue.length ? plural(queue.length, 'card') + ' due' : study.cards.length ? 'All caught up' : 'No cards yet'}
            {!narrow && queue.length > 0 && <small> about {minutesFor(queue.length)} min</small>}
          </p>
          <p className="study-band-sub">
            {narrow && queue.length > 0 ? `about ${minutesFor(queue.length)} min · ` : ''}
            {streak ? `${streak}-day streak` : 'Study today to start a streak'}
          </p>
          <div className="study-streak" aria-label="The last 7 days">
            {days.map((d) => (
              <i key={d.key} className={d.studied ? 'is-on' : ''} title={d.key} />
            ))}
          </div>
        </div>
        <div className="study-band-actions">
          {!narrow && (
            <button type="button" className="button study-ghost" onClick={() => setAdding({})}>
              ＋ Add cards
            </button>
          )}
          <button type="button" className="button study-gold" disabled={!queue.length} onClick={() => setScreen({ kind: 'review' })} data-testid="study-review-all">
            {narrow ? 'Review all' : `Review all ${queue.length || ''}`.trim()}
          </button>
        </div>
      </section>

      {message && (
        <p className="study-message" role="status">
          {message}
        </p>
      )}

      <div className="study-tiles" data-testid="study-tiles">
        {stats.map((s) => (
          <button key={s.id} type="button" className="study-tile" style={{ '--c': s.color }} onClick={() => setScreen({ kind: 'subject', id: s.id })} data-testid="study-tile" aria-label={`${s.name}: ${plural(s.cards, 'card')}, ${s.due} due`}>
            {s.due > 0 && <span className="study-tile-due">{s.due}</span>}
            <span className="study-tile-name">{s.name}</span>
            <span className="study-tile-sub">{s.cards ? `${plural(s.cards, 'card')} · ${s.known}% known` : 'No cards yet'}</span>
            <span className="study-meter">
              <i style={{ width: `${s.known}%` }} />
            </span>
          </button>
        ))}
        <button type="button" className="study-tile is-new" onClick={() => setEditingSubject('new')}>
          <span className="study-tile-name">＋ New subject</span>
        </button>
      </div>

      <div className="study-foot">
        {narrow && (
          <button type="button" className="button button-ghost" onClick={() => setAdding({})}>
            ＋ Add cards
          </button>
        )}
        <button type="button" className="button button-ghost" onClick={() => setImporting({})}>
          Import CSV
        </button>
      </div>
      {!narrow && (
        <section className="card study-week">
          <p className="study-eyebrow is-gold">This week</p>
          <p>{week.reviews ? `${plural(week.reviews, 'card')} reviewed · ${week.percentRight}% right` : 'Nothing reviewed in the last 7 days yet.'}</p>
        </section>
      )}
      {modals}
    </div>
  )
}

// ---------- A subject: its decks and cards ----------

function SubjectPage({ study, now, subject, stat, narrow, update, onBack, onReview, onAdd, onImport, onEditSubject, onEditCard }) {
  const decks = study.decks.filter((d) => d.subjectId === subject.id)
  const [open, setOpen] = useState(null)
  const [naming, setNaming] = useState(false)
  const [deckName, setDeckName] = useState('')
  const due = stat?.due ?? 0
  const addDeck = (e) => {
    e.preventDefault()
    if (!deckName.trim()) return
    update((st) => ({ ...st, decks: [...st.decks, newDeck(subject.id, deckName)] }))
    setDeckName('')
    setNaming(false)
  }
  return (
    <>
      <button type="button" className="text-button study-back" onClick={onBack}>
        ‹ Study
      </button>
      <header className="study-subject-head" style={{ '--c': subject.color }}>
        <div>
          <h1 className="study-subject-title">{subject.name}</h1>
          <p className="view-subtitle">
            {plural(stat?.cards ?? 0, 'card')} · {stat?.known ?? 0}% known · {due} due today
          </p>
        </div>
        <div className="study-subject-actions">
          <button type="button" className="button button-ghost button-small" onClick={onEditSubject}>
            Edit subject
          </button>
          <button type="button" className="button button-primary" disabled={!due} onClick={() => onReview(null)} data-testid="study-review-subject">
            Review {due || ''}
          </button>
        </div>
      </header>

      <div className="study-buttons">
        <button type="button" className="button button-ghost button-small" onClick={() => onAdd(null)}>
          ＋ Add cards
        </button>
        <button type="button" className="button button-ghost button-small" onClick={onImport}>
          Import CSV
        </button>
        <button type="button" className="button button-ghost button-small" onClick={() => setNaming(true)}>
          ＋ New deck
        </button>
      </div>
      {naming && (
        <form className="study-deck-name" onSubmit={addDeck}>
          <input autoFocus aria-label="New deck name" placeholder="Deck name (e.g. Skeletal system)" value={deckName} onChange={(e) => setDeckName(e.target.value)} />
          <button type="submit" className="button button-primary button-small">
            Add deck
          </button>
          <button type="button" className="text-button" onClick={() => setNaming(false)}>
            Cancel
          </button>
        </form>
      )}

      <ul className="study-decks" data-testid="study-decks">
        {decks.map((d) => {
          const ds = deckStats(study, d.id, now)
          const cards = study.cards.filter((c) => c.deckId === d.id)
          const isOpen = open === d.id
          return (
            <li key={d.id} className="study-deck" data-testid="study-deck">
              <div className="study-deck-row">
                <button type="button" className="study-deck-main" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : d.id)}>
                  <span className="study-deck-name-text">{d.name}</span>
                  <span className="study-deck-sub">
                    {plural(ds.cards, 'card')} · {ds.known}% known{ds.fresh ? ` · ${ds.fresh} new` : ''}
                  </span>
                </button>
                {ds.due > 0 && <b className="study-deck-due">{ds.due} due</b>}
                {!narrow && (
                  <button type="button" className="button button-ghost button-small" disabled={!ds.due} onClick={() => onReview(d.id)}>
                    Review
                  </button>
                )}
              </div>
              {isOpen && (
                <div className="study-deck-body">
                  <div className="study-deck-tools">
                    {narrow && ds.due > 0 && (
                      <button type="button" className="button button-primary button-small" onClick={() => onReview(d.id)}>
                        Review {ds.due}
                      </button>
                    )}
                    <button type="button" className="button button-ghost button-small" onClick={() => onAdd(d.id)}>
                      ＋ Add cards here
                    </button>
                    {decks.length > 1 && (
                      <button
                        type="button"
                        className="text-button study-danger"
                        onClick={() => window.confirm(`Delete the deck "${d.name}" and its ${plural(cards.length, 'card')}?`) && update((st) => removeDeck(st, d.id))}
                      >
                        Delete deck
                      </button>
                    )}
                  </div>
                  {cards.length === 0 ? (
                    <p className="empty-state">No cards in this deck yet.</p>
                  ) : (
                    <ul className="study-cards">
                      {cards.slice(0, 200).map((c) => (
                        <li key={c.id}>
                          <button type="button" className="study-card-row" onClick={() => onEditCard(c)} data-testid="study-card">
                            <span className="study-card-front">{c.front}</span>
                            <span className="study-card-back">{c.back}</span>
                          </button>
                        </li>
                      ))}
                      {cards.length > 200 && <li className="field-hint">Showing the first 200 of {cards.length}.</li>}
                    </ul>
                  )}
                </div>
              )}
            </li>
          )
        })}
      </ul>
    </>
  )
}

// ---------- Review ----------

function Review({ study, now, scope, update, onDone, onEdit, editing, onCloseEdit }) {
  const narrow = useNarrowScreen()
  // The queue is fixed when the session starts; "Again" puts a card back at the end.
  const [ids, setIds] = useState(() => studyQueue(study, now, scope).map((c) => c.id))
  const [pos, setPos] = useState(0)
  const [shown, setShown] = useState(false)
  const [done, setDone] = useState({ n: 0, right: 0 })
  const total = ids.length
  const card = study.cards.find((c) => c.id === ids[pos])
  const subjectOf = (c) => {
    const deck = study.decks.find((d) => d.id === c.deckId)
    const subject = study.subjects.find((s) => s.id === deck?.subjectId)
    return { deck, subject }
  }

  const rate = (grade) => {
    if (!card) return
    const t = new Date()
    update((st) => ({ ...st, cards: st.cards.map((c) => (c.id === card.id ? rateCard(c, grade, t) : c)), log: logReview(st.log, grade, t) }))
    setDone((d) => ({ n: d.n + 1, right: d.right + (grade === 'again' ? 0 : 1) }))
    if (grade === 'again') setIds((list) => [...list, card.id])
    setPos((p) => p + 1)
    setShown(false)
  }
  const rateRef = useRef(rate)
  rateRef.current = rate

  useEffect(() => {
    const onKey = (e) => {
      if (editing || e.target.closest?.('input, textarea, select')) return
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault()
        setShown(true)
      } else if (/^[1-4]$/.test(e.key)) {
        setShown((s) => {
          if (s) rateRef.current(GRADES[Number(e.key) - 1])
          return s
        })
      } else if (e.key === 'Escape') onDone()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [editing, onDone])

  if (!card) {
    return (
      <div className="view study-view study-review" data-testid="study-review">
        <section className="card study-finished" data-testid="study-finished">
          <p className="study-eyebrow is-gold">All done</p>
          <h1 className="study-finished-title">{done.n ? `${plural(done.n, 'card')} reviewed` : 'Nothing to review'}</h1>
          {done.n > 0 && <p className="view-subtitle">{Math.round((done.right / done.n) * 100)}% right the first time or after a retry. See you tomorrow.</p>}
          <button type="button" className="button button-primary" onClick={onDone}>
            Back
          </button>
        </section>
      </div>
    )
  }
  const { deck, subject } = subjectOf(card)
  return (
    <div className="view study-view study-review" data-testid="study-review">
      <div className="study-review-top">
        <button type="button" className="text-button study-back" onClick={onDone}>
          ‹ Stop
        </button>
        <span className="study-review-where">
          <span className="study-dot" style={{ '--c': subject?.color }} />
          {subject?.name}
          {deck && deck.name !== 'General' ? ` · ${deck.name}` : ''}
        </span>
        <span className="study-review-count" data-testid="study-count">
          {Math.min(pos + 1, total)} of {total}
        </span>
      </div>
      <div className="study-progress">
        <i style={{ width: `${(pos / total) * 100}%` }} />
      </div>
      <section className="study-flash" data-testid="study-card-face">
        <p className="study-flash-label">Question</p>
        <p className="study-flash-q">{card.front}</p>
        {shown && (
          <p className="study-flash-a" data-testid="study-answer">
            {card.back}
          </p>
        )}
      </section>
      {shown ? (
        <div className="study-rate" role="group" aria-label="How well did you know it?">
          {GRADES.map((g, i) => (
            <button key={g} type="button" className={`study-rate-${g}`} onClick={() => rate(g)} aria-keyshortcuts={String(i + 1)}>
              {GRADE_LABELS[g]}
              <small>{nextLabel(card, g)}</small>
            </button>
          ))}
        </div>
      ) : (
        <button type="button" className="button button-primary study-show" onClick={() => setShown(true)} data-testid="study-show">
          Show answer
        </button>
      )}
      <p className="field-hint study-keys">
        {shown ? 'Under each button: when you’ll see the card again.' : ''}
        {!narrow && ' Keys: Space shows the answer · 1 2 3 4 rate it · Esc stops.'}{' '}
        <button type="button" className="text-button" onClick={() => onEdit(card)}>
          Edit card
        </button>
      </p>
      {editing && <CardForm study={study} card={editing} update={update} onClose={onCloseEdit} />}
    </div>
  )
}

// ---------- Forms ----------

function DeckSelect({ study, value, onChange, label = 'Subject · Deck' }) {
  return (
    <label className="txf-field">
      <span>{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)} aria-label={label}>
        {study.subjects.map((s) => (
          <optgroup key={s.id} label={s.name}>
            {study.decks
              .filter((d) => d.subjectId === s.id)
              .map((d) => (
                <option key={d.id} value={d.id}>
                  {s.name} · {d.name}
                </option>
              ))}
          </optgroup>
        ))}
      </select>
    </label>
  )
}

const firstDeck = (study, subjectId) => study.decks.find((d) => !subjectId || d.subjectId === subjectId)?.id ?? ''

function AddCards({ study, start, onClose, onAdd }) {
  const [mode, setMode] = useState('one')
  const [deckId, setDeckId] = useState(start.deckId ?? firstDeck(study, start.subjectId))
  const [front, setFront] = useState('')
  const [back, setBack] = useState('')
  const [pasted, setPasted] = useState('')
  const frontRef = useRef(null)
  const subjectId = study.decks.find((d) => d.id === deckId)?.subjectId
  const list = parsePastedCards(pasted)
  const save = (again) => {
    if (mode === 'one') {
      if (!front.trim() || !back.trim()) return
      onAdd(subjectId, deckId, [{ front, back, deck: '' }], again)
      setFront('')
      setBack('')
      frontRef.current?.focus()
    } else if (list.cards.length) onAdd(subjectId, deckId, list.cards, false)
  }
  return (
    <Modal title="Add cards" onClose={onClose} labelledBy="study-add-title" width={520}>
      <form
        className="study-form"
        data-testid="study-add"
        onSubmit={(e) => {
          e.preventDefault()
          save(false)
        }}
      >
        <div className="txf-kinds4" role="radiogroup" aria-label="How">
          {[
            ['one', 'Front & back'],
            ['list', 'Paste a list'],
          ].map(([id, label]) => (
            <label key={id} className={mode === id ? 'is-selected' : ''}>
              <input type="radio" name="study-add-mode" checked={mode === id} onChange={() => setMode(id)} />
              {label}
            </label>
          ))}
        </div>
        <DeckSelect study={study} value={deckId} onChange={setDeckId} />
        {mode === 'one' ? (
          <>
            <label className="txf-field">
              <span>Front</span>
              <textarea ref={frontRef} autoFocus rows={3} value={front} onChange={(e) => setFront(e.target.value)} placeholder="The question" />
            </label>
            <label className="txf-field">
              <span>Back</span>
              <textarea rows={3} value={back} onChange={(e) => setBack(e.target.value)} placeholder="The answer" />
            </label>
          </>
        ) : (
          <label className="txf-field">
            <span>One card per line</span>
            <textarea rows={8} value={pasted} onChange={(e) => setPasted(e.target.value)} placeholder={'Zeus - King of the gods\nRa - Egyptian sun god'} />
            <small className="field-hint">
              Split front and back with a tab, “ - ” or “: ”.{' '}
              {pasted.trim() ? `${plural(list.cards.length, 'card')} ready${list.skipped ? `, ${list.skipped} lines without a back skipped` : ''}.` : ''}
            </small>
          </label>
        )}
        <div className="txf-actions study-form-actions">
          {mode === 'one' ? (
            <>
              <button type="button" className="button button-ghost" disabled={!front.trim() || !back.trim()} onClick={() => save(true)}>
                Save &amp; add another
              </button>
              <button type="submit" className="button button-primary" disabled={!front.trim() || !back.trim()}>
                Save
              </button>
            </>
          ) : (
            <button type="submit" className="button button-primary" disabled={!list.cards.length}>
              Add {plural(list.cards.length, 'card')}
            </button>
          )}
        </div>
      </form>
    </Modal>
  )
}

function ImportCards({ study, start, onClose, onAdd }) {
  const [deckId, setDeckId] = useState(firstDeck(study, start.subjectId))
  const [file, setFile] = useState(null) // { name, cards, skipped }
  const [error, setError] = useState('')
  const subjectId = study.decks.find((d) => d.id === deckId)?.subjectId
  const named = new Set((file?.cards ?? []).map((c) => c.deck).filter(Boolean))
  const pick = async (e) => {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f) return
    setError('')
    try {
      const r = parseCardFile(await f.text())
      if (!r.cards.length) setError('No cards found. Each line needs a front and a back, separated by a comma or a tab.')
      setFile({ name: f.name, ...r })
    } catch {
      setError('That file could not be read.')
    }
  }
  return (
    <Modal title="Import cards" onClose={onClose} labelledBy="study-import-title" width={520}>
      <div className="study-form" data-testid="study-import">
        <p className="field-hint">
          A CSV or tab-separated file: front, back, and an optional third column naming the deck. Quizlet (Export) and Anki (Notes in plain text) files work. The file is read on this device only.
        </p>
        <label className="button button-ghost study-file">
          Choose file
          <input type="file" accept=".csv,.tsv,.txt,text/csv,text/plain" className="visually-hidden" onChange={pick} aria-label="Card file" />
        </label>
        {error && (
          <p className="tx-error" role="alert">
            {error}
          </p>
        )}
        {file && file.cards.length > 0 && (
          <>
            <p className="study-file-sum" data-testid="study-import-sum">
              <b>{file.name}</b>: {plural(file.cards.length, 'card')}
              {file.skipped ? ` (${plural(file.skipped, 'line')} without a back skipped)` : ''}
              {named.size ? `, in ${plural(named.size, 'deck')} named in the file` : ''}.
            </p>
            <ul className="study-preview">
              {file.cards.slice(0, 3).map((c, i) => (
                <li key={i}>
                  <b>{c.front}</b> → {c.back}
                </li>
              ))}
            </ul>
          </>
        )}
        <DeckSelect study={study} value={deckId} onChange={setDeckId} label={named.size ? 'Subject (and deck for cards with no deck named)' : 'Into'} />
        <div className="txf-actions study-form-actions">
          <button type="button" className="button button-primary" disabled={!file?.cards.length} onClick={() => onAdd(subjectId, deckId, file.cards)}>
            Add {file?.cards.length ? plural(file.cards.length, 'card') : 'cards'}
          </button>
        </div>
      </div>
    </Modal>
  )
}

function CardForm({ study, card, update, onClose }) {
  const [front, setFront] = useState(card.front)
  const [back, setBack] = useState(card.back)
  const [deckId, setDeckId] = useState(card.deckId)
  const [sure, setSure] = useState(false)
  return (
    <Modal title="Edit card" onClose={onClose} labelledBy="study-card-title" width={520}>
      <form
        className="study-form"
        data-testid="study-card-form"
        onSubmit={(e) => {
          e.preventDefault()
          if (!front.trim() || !back.trim()) return
          update((st) => ({ ...st, cards: st.cards.map((c) => (c.id === card.id ? { ...c, front: front.trim(), back: back.trim(), deckId } : c)) }))
          onClose()
        }}
      >
        <DeckSelect study={study} value={deckId} onChange={setDeckId} />
        <label className="txf-field">
          <span>Front</span>
          <textarea rows={3} value={front} onChange={(e) => setFront(e.target.value)} />
        </label>
        <label className="txf-field">
          <span>Back</span>
          <textarea rows={3} value={back} onChange={(e) => setBack(e.target.value)} />
        </label>
        <div className="txf-actions study-form-actions">
          <button
            type="button"
            className={sure ? 'button button-danger' : 'text-button txf-delete'}
            onClick={() => {
              if (!sure) return setSure(true)
              update((st) => ({ ...st, cards: st.cards.filter((c) => c.id !== card.id) }))
              onClose()
            }}
          >
            {sure ? 'Delete for sure' : 'Delete'}
          </button>
          <button type="submit" className="button button-primary txf-save">
            Save
          </button>
        </div>
      </form>
    </Modal>
  )
}

function SubjectForm({ subject, cardCount, onClose, onSave, onDelete }) {
  const [name, setName] = useState(subject?.name ?? '')
  const [color, setColor] = useState(subject?.color ?? SUBJECT_COLORS[8])
  const [sure, setSure] = useState(false)
  return (
    <Modal title={subject ? 'Edit subject' : 'New subject'} onClose={onClose} labelledBy="study-subject-title" width={460}>
      <form
        className="study-form"
        data-testid="study-subject-form"
        onSubmit={(e) => {
          e.preventDefault()
          if (name.trim()) onSave(name, color)
        }}
      >
        <label className="txf-field">
          <span>Name</span>
          <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Astronomy" />
        </label>
        <div className="txf-field">
          <span>Colour</span>
          <div className="study-swatches" role="radiogroup" aria-label="Colour">
            {SUBJECT_COLORS.map((c) => (
              <label key={c} className={color === c ? 'is-selected' : ''} style={{ '--c': c }}>
                <input type="radio" name="study-colour" checked={color === c} onChange={() => setColor(c)} aria-label={c} />
              </label>
            ))}
          </div>
        </div>
        <div className="txf-actions study-form-actions">
          {subject && (
            <button type="button" className={sure ? 'button button-danger' : 'text-button txf-delete'} onClick={() => (sure ? onDelete() : setSure(true))}>
              {sure ? `Delete with ${plural(cardCount, 'card')}` : 'Delete subject'}
            </button>
          )}
          <button type="submit" className="button button-primary txf-save" disabled={!name.trim()}>
            Save
          </button>
        </div>
      </form>
    </Modal>
  )
}
