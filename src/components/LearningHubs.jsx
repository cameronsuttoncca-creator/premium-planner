// Step 151 (Direction A, "five rooms"): the front pages of Library and Practice.
// Library = books and links, every study note, and timelines & trees in one place.
// Practice = flashcards and exams: review all, start an exam, your decks and your saved exams.
import { useState } from 'react'
import { LibraryPage, NoteTable } from './LearningLibrary'
import { AtlasPage } from './LearningTimelines'
import { shortDate } from './learningFormat'
import { queue, decks, retention, estimateMinutes } from '../lib/flashcards'
import { resultsInOrder, resultScore } from '../lib/exams'
import { timelinesFor, treesFor } from '../lib/timelines'

// ---------- Library ----------

export function LibraryHub({ l, now, narrow, kind, setKind, openSource, openNote, openTimeline, openTree, setForm }) {
  const [subjectId, setSubjectId] = useState('')
  const [q, setQ] = useState('')
  const books = l.sources ?? []
  const notes = l.notes ?? []
  const atlas = timelinesFor(l).length + treesFor(l).length
  const words = q.trim().toLowerCase()
  const shownNotes = [...notes]
    .filter((n) => !subjectId || n.subjectId === subjectId)
    .filter((n) => !words || (n.title ?? '').toLowerCase().includes(words))
    .sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''))
  const kinds = [
    ['books', 'Books', books.length],
    ['notes', 'Notes', notes.length],
    ['atlas', 'Timelines & trees', atlas],
  ]
  return (
    <div className="lc-desk lc-hub" data-testid="learning-library">
      <div className="lc-ttl">
        <div>
          <h1>Library</h1>
          <div className="lc-meta">Everything you learn from and everything you've written, in one place.</div>
        </div>
        <div className="lc-ttl-btns">
          {kind === 'atlas' ? (
            <>
              <button type="button" className="lc-btn" onClick={() => setForm({ type: 'timeline' })}>
                ＋ Timeline
              </button>
              <button type="button" className="lc-btn" onClick={() => setForm({ type: 'tree' })}>
                ＋ Family tree
              </button>
            </>
          ) : (
            <>
              <button type="button" className="lc-btn" onClick={() => setForm({ type: 'source' })}>
                ＋ Book or link
              </button>
              <button type="button" className="lc-btn lc-btn-p" onClick={() => setForm({ type: 'newNote' })}>
                ＋ Note
              </button>
            </>
          )}
        </div>
      </div>
      <div className="lc-tabs" role="tablist" aria-label="Library sections">
        {kinds.map(([id, label, n]) => (
          <button key={id} type="button" role="tab" aria-selected={kind === id} className={kind === id ? 'is-on' : ''} onClick={() => setKind(id)}>
            {label}
            <small>{n}</small>
          </button>
        ))}
      </div>
      {kind === 'books' && <LibraryPage l={l} now={now} narrow={narrow} openSource={openSource} openNote={openNote} setForm={setForm} embedded />}
      {kind === 'notes' && (
        <section className="lc-pn" data-testid="learning-all-notes">
          <div className="lc-hub-tools">
            <input type="search" className="lc-in" placeholder="Find a note" aria-label="Find a note" value={q} onChange={(e) => setQ(e.target.value)} />
            <select className="lc-in" value={subjectId} onChange={(e) => setSubjectId(e.target.value)} aria-label="Subject">
              <option value="">All subjects</option>
              {l.subjects
                .filter((s) => notes.some((n) => n.subjectId === s.id))
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
            </select>
          </div>
          <NoteTable l={l} notes={shownNotes} openNote={openNote} empty={notes.length ? 'No notes match.' : 'No study notes yet. Press ＋ Note to write one.'} />
        </section>
      )}
      {kind === 'atlas' && <AtlasPage l={l} narrow={narrow} openTimeline={openTimeline} openTree={openTree} setForm={setForm} embedded />}
    </div>
  )
}

// ---------- Practice ----------

export function PracticePage({ l, now, narrow, startReview, openCards, openExams, openFromNotes, openResult, startCfg, setForm }) {
  const due = queue(l, {}, now)
  const cards = l.cards ?? []
  const ret = retention(cards, now)
  const list = decks(l, now).filter((d) => d.topicId || !decks(l, now).some((x) => x.subjectId === d.subjectId && x.topicId))
  const exams = l.exams ?? []
  const results = resultsInOrder(l)
  const last = results[0]
  const bestOf = (id) => {
    const rs = results.filter((r) => r.examId === id)
    return rs.length ? Math.max(...rs.map(resultScore)) : null
  }
  const lastOf = (id) => results.find((r) => r.examId === id)?.date ?? null
  const shownExams = narrow ? exams.slice(0, 4) : exams.slice(0, 8)
  return (
    <div className="lc-desk lc-hub" data-testid="learning-practice">
      <div className="lc-ttl">
        <div>
          <h1>Practice</h1>
          <div className="lc-meta">Flashcards and exams: everything that tests what you know.</div>
        </div>
        {!narrow && (
          <div className="lc-ttl-btns">
            <button type="button" className="lc-btn" onClick={() => setForm({ type: 'import' })}>
              Import cards
            </button>
            <button type="button" className="lc-btn" onClick={() => openFromNotes()}>
              Cards from notes
            </button>
            <button type="button" className="lc-btn" onClick={() => setForm({ type: 'card' })}>
              ＋ Card
            </button>
            <button type="button" className="lc-btn" onClick={() => setForm({ type: 'question' })}>
              ＋ Question
            </button>
          </div>
        )}
      </div>

      {l.attempt && (
        <div className="lc-ex-resume" role="status">
          <span>
            <b>{l.attempt.name}</b> is in progress.
          </span>
          <button type="button" className="lc-btn lc-btn-p" onClick={() => startCfg(null)}>
            Resume
          </button>
        </div>
      )}

      <div className="lc-pr-heroes">
        <section className="lc-pr-hero is-navy" data-testid="learning-pr-cards">
          <div>
            <div className="lc-pr-k">Flashcards</div>
            <b className="lc-pr-big">{due.length ? `${due.length} to study` : 'All caught up'}</b>
            <div className="lc-pr-s">
              {due.length ? `about ${estimateMinutes(due)} min · ` : ''}
              {cards.length} cards{ret != null ? ` · you remembered ${ret}% this month` : ''}
            </div>
          </div>
          <button type="button" className="lc-btn lc-btn-gd" disabled={!due.length} onClick={() => startReview({})}>
            Review all
          </button>
        </section>
        <section className="lc-pr-hero" data-testid="learning-pr-exams">
          <div>
            <div className="lc-pr-k">Exams</div>
            <b className="lc-pr-big">{exams.length} saved</b>
            <div className="lc-pr-s">
              {(l.questions ?? []).length} questions
              {last ? ` · last: ${last.name}, ${resultScore(last)}%` : ''}
            </div>
          </div>
          <button type="button" className="lc-btn lc-btn-p" onClick={() => openExams('bank')}>
            Build an exam
          </button>
        </section>
      </div>

      <div className="lc-pr-cols">
        <section className="lc-pn" data-testid="learning-pr-decks">
          <div className="lc-pn-h">
            <h3 className="lc-lab">Decks</h3>
            <button type="button" className="lc-link" onClick={() => openCards('browse')}>
              All cards ({cards.length}) ›
            </button>
          </div>
          {list.length === 0 ? (
            <p className="lc-empty">No cards yet. Write one with ＋ Card, make them from your notes, or import a deck from Anki or Quizlet.</p>
          ) : (
            list.map((d) => {
              const known = d.cards ? Math.round(((d.cards - d.new - d.learning) / d.cards) * 100) : 0
              return (
                <div key={d.key} className="lc-pr-row">
                  <span className="lc-pr-main">
                    <b>{d.name}</b>
                    <span className="lc-fa lc-xs">
                      {d.cards} cards{d.due ? ` · ${d.due} due` : ''}
                      {d.new ? ` · ${d.new} new` : ''}
                    </span>
                  </span>
                  {!narrow && (
                    <span className="lc-pr-bar" title={`${known}% known`}>
                      <span className="lc-oc-bar">
                        <i style={{ width: `${known}%` }} />
                      </span>
                      <span className="lc-fa lc-xs">{known}% known</span>
                    </span>
                  )}
                  <button type="button" className="lc-btn" onClick={() => startReview(d.topicId ? { topicId: d.topicId } : { subjectId: d.subjectId })} aria-label={`Review ${d.name}`}>
                    Review
                  </button>
                </div>
              )
            })
          )}
        </section>
        <section className="lc-pn" data-testid="learning-pr-saved">
          <div className="lc-pn-h">
            <h3 className="lc-lab">Saved exams</h3>
            <span className="lc-pr-links">
              <button type="button" className="lc-link" onClick={() => openExams('bank')}>
                Question bank ({(l.questions ?? []).length}) ›
              </button>
              <button type="button" className="lc-link" onClick={() => openExams('saved')}>
                Manage ›
              </button>
            </span>
          </div>
          {exams.length === 0 ? (
            <p className="lc-empty">No saved exams yet. Build one from your question bank and press Save exam.</p>
          ) : (
            shownExams.map((e) => {
              const best = bestOf(e.id)
              const when = lastOf(e.id)
              return (
                <div key={e.id} className="lc-pr-row">
                  <span className="lc-pr-main">
                    <b>{e.name}</b>
                    <span className="lc-fa lc-xs">
                      {e.count} questions{when ? ` · last taken ${shortDate(when)}` : ' · not taken yet'}
                    </span>
                  </span>
                  {best != null && (
                    <button type="button" className={`lc-link lc-pr-score ${best < 70 ? 'lc-ex-bad' : 'lc-ex-ok'}`} onClick={() => openResult(results.find((r) => r.examId === e.id).id)} aria-label={`Best ${best}%, open the last result`}>
                      {best}%
                    </button>
                  )}
                  <button type="button" className="lc-btn" disabled={!!l.attempt} onClick={() => startCfg(e)} aria-label={`Start ${e.name}`}>
                    Start
                  </button>
                </div>
              )
            })
          )}
          {exams.length > shownExams.length && (
            <button type="button" className="lc-link lc-xs lc-pr-more" onClick={() => openExams('saved')}>
              + {exams.length - shownExams.length} more
            </button>
          )}
        </section>
      </div>
    </div>
  )
}
