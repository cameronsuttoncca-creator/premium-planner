// The Learning center's flashcards (Step 112): decks, review sessions, the card form,
// cards made from study notes, and importing Anki / Quizlet exports.
import { useEffect, useMemo, useRef, useState } from 'react'
import { Modal } from './Modal'
import { Panel, RailSection } from './LearningParts'
import { shortDate } from './learningFormat'
import { subjectOf, topicOf, categoryOf, topicCode } from '../lib/learning'
import {
  GRADES, GRADE_LABELS, CARD_TYPE_LABELS, NEW_PER_DAY, queue, decks, deckStats, forecast, reviewStreak, reviewedToday, retention,
  hardestCards, estimateMinutes, schedule, intervalText, gradeCard, clozePieces, cardPrompt, cardProblem, addCards, saveCard,
  removeCard, setSuspended, resetCard, suggestionsFromNotes, parseDeckText, logReviewTime, CARD_TYPES, DIAGRAM_PROMPT, PICTURE_PROMPT,
} from '../lib/flashcards'
import { todayKey } from '../lib/dates'
import { addImage, imageOf } from '../lib/cardImages'
import { PicturePicker, PicturePreview, DiagramEditor, DiagramTools, BoxNames, CardPicture, ZoomView } from './LearningPictures'
import { useBoxHistory } from '../hooks/useBoxHistory'

const STATE_LABELS = { new: 'New', learning: 'Learning', review: 'Review' }

function CardFace({ card, reveal, l, onZoom }) {
  if (card.type === 'picture' || card.type === 'diagram') {
    const pic = l ? imageOf(l, card.imageId) : null
    const ask = card.front || (card.type === 'diagram' ? DIAGRAM_PROMPT : PICTURE_PROMPT)
    return (
      <>
        <CardPicture card={card} pic={pic} reveal={reveal} onZoom={onZoom && pic ? (layer) => onZoom({ pic, layer }) : null} />
        <div className="lc-fc-q lc-fc-q-pic">{ask}</div>
        {reveal && <div className="lc-fc-a">{card.back}</div>}
      </>
    )
  }
  if (card.type === 'cloze') {
    return (
      <div className="lc-fc-q">
        {clozePieces(card.front, card.blank, reveal).map((p, i) =>
          p.kind === 'text' ? <span key={i}>{p.text}</span> : <mark key={i} className={p.kind === 'blank' ? 'lc-fc-blank' : 'lc-fc-fill'}>{p.text}</mark>,
        )}
        {reveal && card.back && <div className="lc-fc-a lc-fc-extra">{card.back}</div>}
      </div>
    )
  }
  return (
    <>
      <div className="lc-fc-q">{card.front}</div>
      {reveal && <div className="lc-fc-a">{card.back}</div>}
    </>
  )
}

function deckName(l, deck) {
  if (deck?.topicId) return topicOf(l, deck.topicId)?.name ?? 'Topic'
  if (deck?.subjectId) return subjectOf(l, deck.subjectId)?.name ?? 'Subject'
  return 'All decks'
}

// ---------- The Flashcards page ----------

export function CardsPage({ l, now, narrow, tab, setTab, openDesk, startReview, setForm, openFromNotes }) {
  const all = l.cards ?? []
  const today = queue(l, {}, now)
  const list = decks(l, now)
  const ret = retention(all, now)
  const streak = reviewStreak(l, now)
  return (
    <div className="lc-desk" data-testid="learning-cards">
      {!narrow && (
        <div className="lc-crumb">
          <button type="button" className="lc-link" onClick={openDesk}>
            Learning
          </button>
          <i>›</i>Flashcards
        </div>
      )}
      <div className="lc-ttl">
        <div>
          <h1>Flashcards</h1>
          <div className="lc-meta">Spaced repetition: each card comes back just before you'd forget it. Grade yourself honestly and the intervals do the rest.</div>
        </div>
        <div className="lc-ttl-btns">
          <button type="button" className="lc-btn" onClick={() => setForm({ type: 'import' })}>
            Import
          </button>
          <button type="button" className="lc-btn" onClick={() => openFromNotes()}>
            From notes
          </button>
          <button type="button" className="lc-btn" onClick={() => setForm({ type: 'card' })}>
            ＋ Card
          </button>
          <button type="button" className="lc-btn lc-btn-p" disabled={!today.length} onClick={() => startReview({})}>
            Review {today.length || ''}
          </button>
        </div>
      </div>

      <div className="lc-strip">
        <div>
          <b>{today.length}</b>
          <span>in today's queue · ~{today.length ? estimateMinutes(today) : 0} min</span>
        </div>
        <div>
          <b>{reviewedToday(l, now)}</b>
          <span>reviewed today</span>
        </div>
        <div>
          <b>{ret == null ? '—' : `${ret}%`}</b>
          <span>recalled · 30 days</span>
        </div>
        <div>
          <b>{streak}</b>
          <span>day review streak</span>
        </div>
        <div>
          <b>{all.length}</b>
          <span>cards · {all.filter((c) => c.state === 'new' && !c.suspended).length} new</span>
        </div>
      </div>

      <div className="lc-tabs" role="tablist" aria-label="Flashcard sections">
        {[
          ['decks', 'Decks', list.filter((d) => !d.topicId).length],
          ['browse', 'Browse', all.length],
        ].map(([id, label, n]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} className={tab === id ? 'is-on' : ''} onClick={() => setTab(id)}>
            {label}
            <small>{n}</small>
          </button>
        ))}
      </div>

      {tab === 'browse' ? (
        <BrowseCards l={l} narrow={narrow} setForm={setForm} />
      ) : all.length === 0 ? (
        <Panel title="Decks">
          <p className="lc-empty">
            No cards yet. Write one with ＋ Card, turn your study notes into cards with From notes, or bring in a deck exported from Anki or Quizlet with Import.
          </p>
        </Panel>
      ) : (
        <>
          <Panel title="Decks" right={`${list.filter((d) => !d.topicId).length} subject${list.filter((d) => !d.topicId).length === 1 ? '' : 's'}`} flush testId="learning-decks">
            {narrow ? (
              <div className="lc-plist">
                {list
                  .filter((d) => !d.topicId)
                  .map((d) => (
                    <button key={d.key} type="button" className="lc-prow" onClick={() => startReview({ subjectId: d.subjectId })} disabled={!queue(l, { subjectId: d.subjectId }, now).length}>
                      <span className="lc-prow-1">
                        <span className="lc-code">{d.code}</span>
                        <b>{d.name}</b>
                      </span>
                      <span className="lc-prow-2">
                        <span className={d.due ? 'lc-fc-due' : 'lc-fa'}>{d.due} due</span>
                        <span className="lc-fa">{d.new} new</span>
                        <span className="lc-fa">{d.cards} cards</span>
                      </span>
                    </button>
                  ))}
              </div>
            ) : (
              <div className="lc-tbl-wrap">
                <table className="lc-tbl">
                  <thead>
                    <tr>
                      <th className="lc-code" aria-label="Subject" />
                      <th>Deck</th>
                      <th className="r">Cards</th>
                      <th className="r">Due</th>
                      <th className="r">New</th>
                      <th>Mature</th>
                      <th className="r">Recall</th>
                      <th className="r">Next</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {list.map((d) => {
                      const cat = categoryOf(l, subjectOf(l, d.subjectId)?.categoryId)
                      const q = queue(l, { subjectId: d.subjectId, topicId: d.topicId }, now).length
                      const live = d.cards - d.suspended
                      const pct = live ? Math.round((d.mature / live) * 100) : 0
                      return (
                        <tr key={d.key} className={d.topicId ? 'lc-fc-sub' : 'lc-fc-top'}>
                          <td className="lc-code">
                            {!d.topicId && <span className="lc-sw" style={{ '--c': cat?.color ?? 'var(--text-faint)' }} aria-hidden="true" />} {d.code}
                          </td>
                          <td>{d.topicId ? <span className="lc-fc-ind">{d.name}</span> : <b>{d.name}</b>}</td>
                          <td className="r lc-n">{d.cards}</td>
                          <td className={`r lc-n ${d.due ? 'lc-fc-due' : 'lc-fa'}`}>{d.due}</td>
                          <td className="r lc-n lc-fa">{d.new}</td>
                          <td>
                            <span className="lc-prog" style={{ '--c': cat?.color }} title={`${d.mature} mature (${21}+ day interval), ${d.young} young, ${d.learning} learning`}>
                              <span className="lc-prog-bar" aria-hidden="true">
                                <i style={{ width: `${pct}%` }} />
                              </span>
                              <span className="lc-n">{pct}%</span>
                            </span>
                          </td>
                          <td className="r lc-n">{d.retention == null ? '—' : `${d.retention}%`}</td>
                          <td className="r lc-n lc-fa">{d.next ? (d.next <= todayKey(now) ? 'today' : shortDate(d.next)) : '—'}</td>
                          <td className="r">
                            <button type="button" className="lc-btn lc-btn-q" disabled={!q} onClick={() => startReview({ subjectId: d.subjectId, topicId: d.topicId })} aria-label={`Review ${d.name}`}>
                              Review
                            </button>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
          <div className={narrow ? 'lc-cols' : 'lc-cols lc-c2'}>
            <Panel title="Due · next 14 days" right={`${forecast(l, now, 14).reduce((a, d) => a + d.count, 0)} reviews`}>
              <ForecastChart days={forecast(l, now, 14)} />
            </Panel>
            <Panel title="Hardest cards" flush testId="learning-hardest">
              {hardestCards(l).length === 0 ? (
                <p className="lc-empty">Cards you keep forgetting show here.</p>
              ) : (
                <table className="lc-tbl lc-tbl-tight">
                  <thead>
                    <tr>
                      <th>Card</th>
                      <th className="r">Lapses</th>
                      <th className="r">Ease</th>
                    </tr>
                  </thead>
                  <tbody>
                    {hardestCards(l).map((c) => (
                      <tr key={c.id} className="lc-click" onClick={() => setForm({ type: 'card', cardId: c.id })}>
                        <td className="lc-fc-cell">{cardPrompt(c)}</td>
                        <td className="r lc-n">{c.lapses}</td>
                        <td className="r lc-n lc-fa">{Math.round(c.ease * 100)}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </Panel>
          </div>
        </>
      )}
    </div>
  )
}

function ForecastChart({ days }) {
  const max = Math.max(5, ...days.map((d) => d.count))
  const W = 360
  const H = 100
  const L0 = 24
  const bw = (W - L0) / days.length
  return (
    <svg className="lc-chart" viewBox={`0 0 ${W} ${H + 18}`} role="img" aria-label={`Reviews due over the next ${days.length} days`} data-testid="learning-forecast">
      <line x1={L0} x2={W} y1={H} y2={H} className="lc-axis" />
      <line x1={L0} x2={W} y1={H / 2} y2={H / 2} className="lc-grid" />
      <text x="0" y={H / 2 + 3} className="lc-ax-t">
        {Math.round(max / 2)}
      </text>
      {days.map((d, i) => {
        const h = (d.count / max) * (H - 6)
        return (
          <g key={d.date}>
            <rect x={L0 + i * bw + 2} y={H - h} width={bw - 4} height={h} className={i === 0 ? 'lc-bar is-now' : 'lc-bar'}>
              <title>{`${i === 0 ? 'Today' : shortDate(d.date)}: ${d.count} due`}</title>
            </rect>
            {i % 3 === 0 && (
              <text x={L0 + i * bw + bw / 2} y={H + 13} textAnchor="middle" className="lc-ax-t">
                {i === 0 ? 'Today' : shortDate(d.date)}
              </text>
            )}
          </g>
        )
      })}
    </svg>
  )
}

function BrowseCards({ l, narrow, setForm }) {
  const [q, setQ] = useState('')
  const [subjectId, setSubjectId] = useState('')
  const words = q.trim().toLowerCase()
  const shown = (l.cards ?? [])
    .filter((c) => !subjectId || c.subjectId === subjectId)
    .filter((c) => !words || [c.front, c.back, c.tags].join(' ').toLowerCase().includes(words))
  const subjects = l.subjects.filter((s) => (l.cards ?? []).some((c) => c.subjectId === s.id))
  return (
    <Panel title="All cards" right={`${shown.length} of ${(l.cards ?? []).length}`} flush testId="learning-browse">
      <div className="lc-reg-tools">
        <select className="lc-inp" value={subjectId} onChange={(e) => setSubjectId(e.target.value)} aria-label="Subject">
          <option value="">All subjects</option>
          {subjects.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
        <input className="lc-inp" type="search" placeholder="Search cards…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search cards" />
      </div>
      {shown.length === 0 ? (
        <p className="lc-empty">{(l.cards ?? []).length ? 'No cards match.' : 'No cards yet.'}</p>
      ) : narrow ? (
        <div className="lc-plist">
          {shown.slice(0, 200).map((c) => (
            <button key={c.id} type="button" className="lc-prow" onClick={() => setForm({ type: 'card', cardId: c.id })}>
              <span className="lc-prow-1">
                <b>{cardPrompt(c)}</b>
              </span>
              <span className="lc-prow-2">
                <span className="lc-fa">{c.suspended ? 'Suspended' : STATE_LABELS[c.state]}</span>
                <span className="lc-fa">{c.due ? shortDate(c.due) : '—'}</span>
              </span>
            </button>
          ))}
        </div>
      ) : (
        <div className="lc-tbl-wrap">
          <table className="lc-tbl">
            <thead>
              <tr>
                <th>Front</th>
                <th>Back</th>
                <th>Type</th>
                <th>Deck</th>
                <th>State</th>
                <th className="r">Due</th>
                <th className="r">Interval</th>
                <th className="r">Lapses</th>
              </tr>
            </thead>
            <tbody>
              {shown.slice(0, 300).map((c) => {
                const t = topicOf(l, c.topicId)
                return (
                  <tr key={c.id} className={`lc-click ${c.suspended ? 'lc-fc-off' : ''}`} onClick={() => setForm({ type: 'card', cardId: c.id })}>
                    <td className="lc-fc-cell">{cardPrompt(c)}</td>
                    <td className="lc-fc-cell lc-fa">{c.type === 'cloze' ? `{{${clozePieces(c.front, c.blank, true).find((p) => p.kind === 'filled')?.text ?? ''}}}` : c.back}</td>
                    <td className="lc-fa lc-mono">{CARD_TYPE_LABELS[c.type].toUpperCase()}</td>
                    <td className="lc-fa">{t ? `${topicCode(l, t)} ${t.name}` : subjectOf(l, c.subjectId)?.name}</td>
                    <td className="lc-fa">{c.suspended ? 'Suspended' : STATE_LABELS[c.state]}</td>
                    <td className="r lc-n lc-fa">{c.due ? shortDate(c.due) : '—'}</td>
                    <td className="r lc-n lc-fa">{c.state === 'new' ? '—' : intervalText(c.interval)}</td>
                    <td className="r lc-n lc-fa">{c.lapses || ''}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          {shown.length > 300 && <p className="lc-empty">Showing the first 300 — search to narrow it down.</p>}
        </div>
      )}
    </Panel>
  )
}

export function CardsRail({ l, now, startReview, openFromNotes }) {
  const today = queue(l, {}, now)
  const bySubject = l.subjects
    .map((s) => ({ s, stats: deckStats(l, { subjectId: s.id }, now), q: queue(l, { subjectId: s.id }, now).length }))
    .filter((x) => x.stats.cards)
  const ideas = l.subjects.reduce((a, s) => a + suggestionsFromNotes(l, s.id).length, 0)
  return (
    <>
      <RailSection title="Today's queue" testId="learning-queue">
        <div className="lc-fc-big">
          <b>{today.length}</b> cards
        </div>
        <p className="lc-fa lc-xs">
          {today.filter((c) => c.state !== 'new').length} due · {today.filter((c) => c.state === 'new').length} new (up to {NEW_PER_DAY} a day) · about {today.length ? estimateMinutes(today) : 0} min
        </p>
        <button type="button" className="lc-btn lc-btn-p lc-fc-go" disabled={!today.length} onClick={() => startReview({})}>
          Start review
        </button>
      </RailSection>
      {bySubject.length > 0 && (
        <RailSection title="By subject">
          <ul className="lc-rlist">
            {bySubject.map(({ s, stats, q }) => (
              <li key={s.id} className="lc-fc-rl">
                <button type="button" className="lc-link" disabled={!q} onClick={() => startReview({ subjectId: s.id })}>
                  <span className="lc-code">{s.code}</span> {s.name}
                </button>
                <span className="lc-n lc-fa">{q ? `${q} to do` : stats.retention == null ? '—' : `${stats.retention}%`}</span>
              </li>
            ))}
          </ul>
        </RailSection>
      )}
      <RailSection title="From your notes">
        <p className="lc-fa lc-xs">{ideas ? `${ideas} definitions, highlights, cues and table rows in your notes could become cards.` : 'Definitions, highlights, Cornell cues and table rows in your notes can become cards.'}</p>
        <button type="button" className="lc-link" onClick={() => openFromNotes()}>
          Make cards from notes →
        </button>
      </RailSection>
    </>
  )
}

// ---------- Review session ----------

export function ReviewSession({ l, deck, now, paused, act, onEnd, setForm }) {
  const [ids, setIds] = useState(() => queue(l, deck, now).map((c) => c.id))
  const [pos, setPos] = useState(0)
  const [reveal, setReveal] = useState(false)
  const [tally, setTally] = useState({ again: 0, hard: 0, good: 0, easy: 0 })
  const [done, setDone] = useState(false)
  const [zoom, setZoom] = useState(null)
  const counts = useRef({})
  const logged = useRef(false)
  const shownAt = useRef(0)
  const spent = useRef(0)
  useEffect(() => {
    shownAt.current = Date.now()
  }, [])

  const card = (l.cards ?? []).find((c) => c.id === ids[pos])
  const total = ids.length
  const reviewed = Object.values(tally).reduce((a, b) => a + b, 0)
  const minutes = Math.round(spent.current / 60000)

  // Ending logs the time spent as study sessions, once.
  const finish = () => {
    setDone(true)
    if (logged.current) return
    logged.current = true
    const m = Math.round(spent.current / 60000)
    const c = counts.current
    act((x) => logReviewTime(x, c, m, new Date()))
  }

  const grade = (g) => {
    if (!card || !reveal) return
    // Count at most 2 minutes for one card, so a break mid-session doesn't count as study time.
    spent.current += Math.min(120000, Date.now() - shownAt.current)
    act((x) => gradeCard(x, card.id, g, new Date()))
    setTally((t) => ({ ...t, [g]: t[g] + 1 }))
    counts.current = { ...counts.current, [card.subjectId]: (counts.current[card.subjectId] ?? 0) + 1 }
    const next = g === 'again' ? [...ids, card.id] : ids
    if (g === 'again') setIds(next)
    setReveal(false)
    shownAt.current = Date.now()
    setPos(pos + 1)
    if (pos + 1 >= next.length) finish()
  }

  // Leaving mid-session (another page) still logs the time.
  const finishRef = useRef(finish)
  finishRef.current = finish
  useEffect(() => () => spent.current > 0 && !logged.current && finishRef.current(), [])

  // Skip cards deleted or suspended mid-session.
  useEffect(() => {
    if (done || pos >= ids.length) return
    const c = (l.cards ?? []).find((x) => x.id === ids[pos])
    if (!c || c.suspended) {
      if (pos + 1 >= ids.length) finishRef.current()
      setPos((p) => p + 1)
    }
  }, [l.cards, ids, pos, done])

  useEffect(() => {
    if (paused || done || zoom) return undefined
    const onKey = (e) => {
      if (e.target.closest?.('input, textarea, select')) return
      if (!reveal && (e.key === ' ' || e.key === 'Enter')) {
        e.preventDefault()
        setReveal(true)
      } else if (reveal && ['1', '2', '3', '4'].includes(e.key)) {
        e.preventDefault()
        grade(GRADES[Number(e.key) - 1])
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  if (done || !card) {
    const right = tally.hard + tally.good + tally.easy
    return (
      <div className="lc-desk lc-fc-end" data-testid="learning-review-done">
        <div className="lc-ttl">
          <div>
            <h1>{reviewed ? 'Session complete' : 'Nothing to review'}</h1>
            <div className="lc-meta">{deckName(l, deck)}</div>
          </div>
        </div>
        {reviewed > 0 && (
          <div className="lc-strip">
            <div>
              <b>{reviewed}</b>
              <span>answers</span>
            </div>
            <div>
              <b>{Math.round((right / reviewed) * 100)}%</b>
              <span>recalled</span>
            </div>
            <div>
              <b>{tally.again}</b>
              <span>again</span>
            </div>
            <div>
              <b>{minutes}</b>
              <span>min logged as study time</span>
            </div>
          </div>
        )}
        <div className="lc-ttl-btns">
          <button type="button" className="lc-btn lc-btn-p" onClick={onEnd}>
            Back to flashcards
          </button>
        </div>
      </div>
    )
  }

  const sub = subjectOf(l, card.subjectId)
  const t = topicOf(l, card.topicId)
  const src = (l.sources ?? []).find((s) => s.id === card.sourceId)
  const cat = categoryOf(l, sub?.categoryId)
  return (
    <div className="lc-desk lc-fc-rev" data-testid="learning-review" style={{ '--c': cat?.color }}>
      <div className="lc-fc-bar">
        <span className="lc-fa lc-xs">
          {deckName(l, deck)} · card {Math.min(pos + 1, total)} of {total}
        </span>
        <span className="lc-fc-tally lc-xs">
          {GRADES.map((g) => (
            <span key={g} className={`lc-fc-t-${g}`}>
              {GRADE_LABELS[g]} {tally[g]}
            </span>
          ))}
        </span>
        <button type="button" className="lc-btn" onClick={finish}>
          End
        </button>
      </div>
      <div className="lc-fc-prog" aria-hidden="true">
        <i style={{ width: `${(pos / total) * 100}%` }} />
      </div>
      <article className="lc-fc-card" aria-live="polite">
        <div className="lc-fc-meta lc-xs">
          <span className="lc-sw" aria-hidden="true" /> <span className="lc-code">{t ? topicCode(l, t) : sub?.code}</span> {t?.name ?? sub?.name} · {CARD_TYPE_LABELS[card.type]}
          {card.state === 'new' && <span className="lc-fc-new">New</span>}
        </div>
        <CardFace card={card} reveal={reveal} l={l} onZoom={setZoom} />
        {reveal && (src || card.page) && (
          <div className="lc-fa lc-xs lc-fc-src">
            {src ? `${src.code} · ${src.title}` : ''}
            {card.page ? ` p. ${card.page}` : ''}
          </div>
        )}
      </article>
      {!reveal ? (
        <div className="lc-fc-acts">
          <button type="button" className="lc-btn lc-btn-p lc-fc-show" onClick={() => setReveal(true)}>
            Show answer <kbd>Space</kbd>
          </button>
        </div>
      ) : (
        <div className="lc-fc-grades" role="group" aria-label="How well did you remember?">
          {GRADES.map((g, i) => (
            <button key={g} type="button" className={`lc-fc-g lc-fc-g-${g}`} onClick={() => grade(g)}>
              <b>{GRADE_LABELS[g]}</b>
              <span className="lc-n">{intervalText(schedule(card, g).interval)}</span>
              <kbd>{i + 1}</kbd>
            </button>
          ))}
        </div>
      )}
      <div className="lc-fc-tools">
        <button type="button" className="lc-link" onClick={() => setForm({ type: 'card', cardId: card.id })}>
          Edit card
        </button>
        <button type="button" className="lc-link" onClick={() => act((x) => setSuspended(x, card.id, true))}>
          Suspend
        </button>
        {card.history.length > 0 && (
          <span className="lc-fa lc-xs">
            Seen {card.reps}× · last {shortDate(card.history.at(-1).date)} · {card.lapses} lapse{card.lapses === 1 ? '' : 's'}
          </span>
        )}
      </div>
      {zoom && (
        <ZoomView pic={zoom.pic} alt="Card picture, zoomed" onClose={() => setZoom(null)}>
          {zoom.layer}
        </ZoomView>
      )}
    </div>
  )
}

// ---------- Card form ----------

function SubjectTopicFields({ l, f, set }) {
  const topics = l.topics.filter((t) => t.subjectId === f.subjectId)
  return (
    <div className="field-row">
      <label className="field">
        <span className="field-label">Subject</span>
        <select value={f.subjectId} onChange={(e) => set({ subjectId: e.target.value, topicId: '' })} aria-label="Subject">
          {l.subjects.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        <span className="field-label">Topic (deck)</span>
        <select value={f.topicId ?? ''} onChange={(e) => set({ topicId: e.target.value })} aria-label="Topic (deck)">
          <option value="">— Whole subject —</option>
          {topics.map((t) => (
            <option key={t.id} value={t.id}>
              {topicCode(l, t)} {t.name}
            </option>
          ))}
        </select>
      </label>
    </div>
  )
}

export function CardForm({ l, cardId, subjectId, topicId, initial, onClose, act, setConfirm }) {
  const card = (l.cards ?? []).find((c) => c.id === cardId)
  const [f, setF] = useState(() =>
    card
      ? { type: card.type, subjectId: card.subjectId, topicId: card.topicId ?? '', front: card.front, back: card.type === 'diagram' ? '' : card.back, sourceId: card.sourceId ?? '', page: card.page, tags: card.tags, noteId: card.noteId ?? null }
      : { type: initial?.type ?? 'basic', subjectId: initial?.subjectId ?? subjectId ?? l.subjects[0]?.id ?? '', topicId: initial?.topicId ?? topicId ?? '', front: '', back: '', sourceId: initial?.sourceId ?? '', page: '', tags: '', noteId: initial?.noteId ?? null },
  )
  const [pic, setPic] = useState(() => (card?.imageId ? imageOf(l, card.imageId) : initial?.pic ?? null))
  const { boxes, setBoxes, history } = useBoxHistory(card?.type === 'diagram' ? card.boxes : [])
  const [hideAll, setHideAll] = useState(card?.type === 'diagram' ? card.hideAll !== false : true)
  const [picked, setPicked] = useState(null)
  const [full, setFull] = useState(false)
  const [more, setMore] = useState(0)
  const set = (p) => setF((x) => ({ ...x, ...p }))
  const pictured = f.type === 'picture' || f.type === 'diagram'
  const fields = { ...f, topicId: f.topicId || null, sourceId: f.sourceId || null, imageId: pictured && pic ? 'chosen' : null, boxes, hideAll }
  const problem = cardProblem(fields)
  const blanks = f.type === 'cloze' ? (f.front.match(/\{\{(.+?)\}\}/g) ?? []).length : 0
  const front = useRef(null)
  const save = (again) => {
    if (problem) return
    act((x) => {
      let y = x
      let imageId = null
      if (pictured) {
        const r = addImage(x, pic, new Date())
        y = r.learning
        imageId = r.id
      }
      const ready = { ...fields, imageId }
      return card ? saveCard(y, card.id, ready) : addCards(y, [ready], new Date()).learning
    })
    if (again) {
      setMore((n) => n + (f.type === 'cloze' ? blanks : f.type === 'diagram' ? boxes.length : 1))
      set({ front: '', back: '' })
      if (pictured) {
        setPic(null)
        setBoxes([])
        setPicked(null)
      } else front.current?.focus()
    } else onClose()
  }
  const wrap = () => {
    const el = front.current
    if (!el) return
    const { selectionStart: a, selectionEnd: b, value } = el
    if (a === b) return
    set({ type: 'cloze', front: `${value.slice(0, a)}{{${value.slice(a, b)}}}${value.slice(b)}` })
  }
  const choose = (p) => {
    setPic(p)
    setBoxes([])
    setPicked(null)
  }

  const typeSwitch = (
    <div className="lc-seg" role="radiogroup" aria-label="Card type">
      {CARD_TYPES.map((t) => (
        <button key={t} type="button" role="radio" aria-checked={f.type === t} className={f.type === t ? 'is-on' : ''} onClick={() => set({ type: t })}>
          {CARD_TYPE_LABELS[t]}
        </button>
      ))}
    </div>
  )

  const diagramTools = (
    <DiagramTools boxes={boxes} setBoxes={setBoxes} picked={picked} setPicked={setPicked} hideAll={hideAll} setHideAll={setHideAll} history={history} onReplace={<PicturePicker compact label="Replace picture" onPicked={choose} />} />
  )
  let picBlock = null
  if (pictured && !pic) picBlock = <PicturePicker onPicked={choose} />
  else if (f.type === 'diagram')
    picBlock = (
      <div className="lc-dg-wrap">
        {!full && diagramTools}
        <DiagramEditor pic={pic} boxes={boxes} setBoxes={setBoxes} picked={picked} setPicked={setPicked} />
        {!full && (
          <button type="button" className="lc-link lc-xs" onClick={() => setFull(true)}>
            ⤢ Open full page
          </button>
        )}
      </div>
    )
  else if (f.type === 'picture')
    picBlock = (
      <PicturePreview pic={pic}>
        <PicturePicker compact label="Replace picture" onPicked={choose} />
      </PicturePreview>
    )

  let textFields
  if (f.type === 'diagram')
    textFields = (
      <>
        <div className="field">
          <span className="field-label">Names ({boxes.length} box{boxes.length === 1 ? '' : 'es'} → {boxes.length} card{boxes.length === 1 ? '' : 's'})</span>
          <BoxNames boxes={boxes} setBoxes={setBoxes} picked={picked} setPicked={setPicked} />
        </div>
        <label className="field">
          <span className="field-label">Question (optional)</span>
          <input type="text" value={f.front} onChange={(e) => set({ front: e.target.value })} placeholder={DIAGRAM_PROMPT} aria-label="Question" />
        </label>
      </>
    )
  else if (f.type === 'picture')
    textFields = (
      <>
        <label className="field">
          <span className="field-label">Question (optional)</span>
          <input type="text" value={f.front} onChange={(e) => set({ front: e.target.value })} placeholder={PICTURE_PROMPT} aria-label="Question" />
        </label>
        <label className="field">
          <span className="field-label">Answer</span>
          <textarea rows={2} value={f.back} onChange={(e) => set({ back: e.target.value })} aria-label="Answer" />
        </label>
      </>
    )
  else
    textFields = (
      <>
        <label className="field">
          <span className="field-label">{f.type === 'cloze' ? 'Text with blanks' : 'Front'}</span>
          <textarea ref={front} rows={f.type === 'cloze' ? 4 : 3} value={f.front} onChange={(e) => set({ front: e.target.value })} autoFocus aria-label={f.type === 'cloze' ? 'Text with blanks' : 'Front'} />
          {f.type === 'cloze' && (
            <span className="lc-fa lc-xs">
              Put each blank in {'{{double braces}}'} — or select words and{' '}
              <button type="button" className="lc-link" onMouseDown={(e) => e.preventDefault()} onClick={wrap}>
                make them a blank
              </button>
              . {blanks > 0 && `${blanks} blank${blanks === 1 ? '' : 's'} → ${blanks} card${blanks === 1 ? '' : 's'}.`}
            </span>
          )}
        </label>
        <label className="field">
          <span className="field-label">{f.type === 'cloze' ? 'Extra (shown with the answer, optional)' : 'Back'}</span>
          <textarea rows={2} value={f.back} onChange={(e) => set({ back: e.target.value })} aria-label={f.type === 'cloze' ? 'Extra' : 'Back'} />
        </label>
      </>
    )

  const started = pictured ? !!pic : !!f.front.trim()
  const details = (
    <>
      <SubjectTopicFields l={l} f={f} set={set} />
      <div className="field-row">
        <label className="field">
          <span className="field-label">Source (optional)</span>
          <select value={f.sourceId} onChange={(e) => set({ sourceId: e.target.value })} aria-label="Source">
            <option value="">—</option>
            {(l.sources ?? []).map((s) => (
              <option key={s.id} value={s.id}>
                {s.code} · {s.title}
              </option>
            ))}
          </select>
        </label>
        <label className="field lc-fc-page">
          <span className="field-label">Page</span>
          <input type="text" value={f.page} onChange={(e) => set({ page: e.target.value })} aria-label="Card page" />
        </label>
      </div>
      <label className="field">
        <span className="field-label">Tags (optional)</span>
        <input type="text" value={f.tags} onChange={(e) => set({ tags: e.target.value })} placeholder="exam-1 bones" />
      </label>
      {card && card.history.length > 0 && (
        <p className="lc-fa lc-xs">
          {STATE_LABELS[card.state]} · seen {card.reps}× · {card.lapses} lapses · next {card.due ? shortDate(card.due) : '—'} · ease {Math.round(card.ease * 100)}%
        </p>
      )}
      {more > 0 && <p className="lc-fa lc-xs">{more} card{more === 1 ? '' : 's'} added.</p>}
      {problem && started && <p className="lc-fa lc-xs">{problem}</p>}
    </>
  )

  const actions = (
    <div className="modal-actions">
      {card && (
        <span className="lc-fc-left">
          <button
            type="button"
            className="lc-link lc-danger"
            onClick={() =>
              setConfirm({
                title: 'Delete this card?',
                message: card.group ? (card.type === 'diagram' ? 'This removes the card for every box on this diagram, with their review history.' : 'This removes the card for every blank in this text, with their review history.') : 'This removes the card and its review history.',
                run: () => {
                  act((x) => removeCard(x, card.id))
                  onClose()
                },
              })
            }
          >
            Delete
          </button>
          <button type="button" className="lc-link" onClick={() => act((x) => setSuspended(x, card.id, !card.suspended))}>
            {card.suspended ? 'Unsuspend' : 'Suspend'}
          </button>
          {card.reps > 0 && (
            <button type="button" className="lc-link" onClick={() => act((x) => resetCard(x, card.id))}>
              Reset progress
            </button>
          )}
        </span>
      )}
      <button type="button" className="button button-ghost" onClick={onClose}>
        {more ? 'Done' : 'Cancel'}
      </button>
      {!card && (
        <button type="button" className="button button-ghost" disabled={!!problem} onClick={() => save(true)}>
          Save & add another
        </button>
      )}
      <button type="submit" className="button button-primary" disabled={!!problem}>
        {card ? 'Save' : f.type === 'diagram' && boxes.length > 1 ? `Add ${boxes.length} cards` : 'Add card'}
      </button>
    </div>
  )

  const isFull = full && f.type === 'diagram' && pic
  return (
    <Modal title={isFull ? 'Label the diagram' : card ? 'Edit card' : 'New card'} onClose={onClose} width={isFull ? 1180 : 560}>
      <form
        className={`form${isFull ? ' lc-dg-full' : ''}`}
        data-testid="learning-card-form"
        onSubmit={(e) => {
          e.preventDefault()
          save(false)
        }}
      >
        {isFull ? (
          <>
            <div className="lc-dg-grid">
              <div className="lc-dg-main">
                {diagramTools}
                {picBlock}
                <button type="button" className="lc-link lc-xs" onClick={() => setFull(false)}>
                  ⤡ Back to the small window
                </button>
              </div>
              <div className="lc-dg-rail">
                {textFields}
                {details}
              </div>
            </div>
            {actions}
          </>
        ) : (
          <>
            {typeSwitch}
            {picBlock}
            {textFields}
            {details}
            {actions}
          </>
        )}
      </form>
    </Modal>
  )
}

// ---------- Cards from notes ----------

export function FromNotesPage({ l, subjectId: initialSubject, narrow, openCards, act, openNote }) {
  const withNotes = l.subjects.filter((s) => (l.notes ?? []).some((n) => n.subjectId === s.id))
  const [subjectId, setSubjectId] = useState(
    () => initialSubject ?? [...withNotes].sort((a, b) => suggestionsFromNotes(l, b.id).length - suggestionsFromNotes(l, a.id).length)[0]?.id ?? '',
  )
  const list = useMemo(() => suggestionsFromNotes(l, subjectId), [l, subjectId])
  const [picked, setPicked] = useState({})
  const [backs, setBacks] = useState({})
  const [added, setAdded] = useState(0)
  const on = (s) => picked[s.origin] ?? (s.type === 'cloze' || !!s.back)
  const backOf = (s) => backs[s.origin] ?? s.back
  const ready = list.filter((s) => on(s) && !cardProblem({ ...s, back: backOf(s) }))
  return (
    <div className="lc-desk" data-testid="learning-from-notes">
      {!narrow && (
        <div className="lc-crumb">
          <button type="button" className="lc-link" onClick={openCards}>
            Flashcards
          </button>
          <i>›</i>From notes
        </div>
      )}
      <div className="lc-ttl">
        <div>
          <h1>Make cards from notes</h1>
          <div className="lc-meta">Definitions become question-and-answer cards, highlights become fill-in-the-blank cards, and Cornell cues need an answer from you. Ones you've already made are left out.</div>
        </div>
        <div className="lc-ttl-btns">
          <select className="lc-inp" value={subjectId} onChange={(e) => setSubjectId(e.target.value)} aria-label="Subject">
            {withNotes.length === 0 && <option value="">No notes yet</option>}
            {withNotes.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="lc-btn lc-btn-p"
            disabled={!ready.length}
            onClick={() => {
              act((x) => addCards(x, ready.map((s) => ({ ...s, back: backOf(s) })), new Date()).learning)
              setAdded((n) => n + ready.length)
              setPicked({})
            }}
          >
            Add {ready.length} card{ready.length === 1 ? '' : 's'}
          </button>
        </div>
      </div>
      {added > 0 && <p className="lc-fc-ok" role="status">{added} added to your decks.</p>}
      <Panel title="Suggestions" right={`${list.length} found`} flush>
        {list.length === 0 ? (
          <p className="lc-empty">{withNotes.length ? 'Nothing new to turn into cards in this subject. Add definitions, ==highlights==, Cornell cues or tables to your notes.' : 'Write study notes first — their definitions, highlights, cues and tables become card suggestions here.'}</p>
        ) : (
          <div className="lc-tbl-wrap">
            <table className="lc-tbl lc-fc-sug">
              <thead>
                <tr>
                  <th aria-label="Add" />
                  <th>From</th>
                  <th>Front</th>
                  <th>Back</th>
                </tr>
              </thead>
              <tbody>
                {list.map((s) => (
                  <tr key={s.origin}>
                    <td>
                      <input type="checkbox" checked={on(s)} onChange={(e) => setPicked((p) => ({ ...p, [s.origin]: e.target.checked }))} aria-label={`Add card: ${cardPrompt({ ...s, blank: 0 })}`} />
                    </td>
                    <td className="lc-xs">
                      <b>{s.kind}</b>
                      <div>
                        <button type="button" className="lc-link lc-code" onClick={() => openNote(s.noteId)}>
                          {s.noteCode}
                        </button>
                      </div>
                    </td>
                    <td className="lc-fc-cell">{s.type === 'cloze' ? <CardFace card={{ ...s, blank: -1 }} reveal={false} /> : s.front}</td>
                    <td className="lc-fc-cell">
                      {s.type === 'cloze' ? (
                        <span className="lc-fa lc-xs">{(s.front.match(/\{\{/g) ?? []).length} blank(s)</span>
                      ) : s.back ? (
                        s.back
                      ) : (
                        <input
                          className="lc-inp"
                          value={backOf(s)}
                          placeholder="Write the answer"
                          aria-label={`Answer for ${s.front}`}
                          onChange={(e) => {
                            setBacks((b) => ({ ...b, [s.origin]: e.target.value }))
                            if (e.target.value.trim()) setPicked((p) => ({ ...p, [s.origin]: true }))
                          }}
                        />
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  )
}

// ---------- Import ----------

export function ImportForm({ l, onClose, act }) {
  const [text, setText] = useState('')
  const [sep, setSep] = useState('auto')
  const [f, setF] = useState({ subjectId: l.subjects[0]?.id ?? '', topicId: '' })
  const [name, setName] = useState('')
  const set = (p) => setF((x) => ({ ...x, ...p }))
  const rows = useMemo(() => parseDeckText(text, sep), [text, sep])
  const cards = rows.reduce((a, r) => a + (r.type === 'cloze' ? (r.front.match(/\{\{/g) ?? []).length : 1), 0)
  return (
    <Modal title="Import cards" onClose={onClose} width={600}>
      <form
        className="form"
        data-testid="learning-import-form"
        onSubmit={(e) => {
          e.preventDefault()
          if (!rows.length) return
          act((x) => addCards(x, rows.map((r) => ({ ...r, subjectId: f.subjectId, topicId: f.topicId || null })), new Date()).learning)
          onClose()
        }}
      >
        <p className="lc-fa lc-xs">
          In Anki: File › Export › “Notes in Plain Text”. In Quizlet: a set's ⋯ menu › Export, then copy the text. Pick the file or paste the text below. Pictures and sounds aren't brought in.
        </p>
        <label className="field">
          <span className="field-label">File</span>
          <input
            type="file"
            accept=".txt,.csv,.tsv,text/plain,text/csv"
            onChange={async (e) => {
              const file = e.target.files?.[0]
              if (!file) return
              setName(file.name)
              setText(await file.text())
            }}
          />
        </label>
        <label className="field">
          <span className="field-label">Or paste</span>
          <textarea rows={5} value={text} onChange={(e) => setText(e.target.value)} placeholder={'term\tdefinition\nterm - definition'} aria-label="Cards to import" />
        </label>
        <label className="field">
          <span className="field-label">Between front and back</span>
          <select value={sep} onChange={(e) => setSep(e.target.value)} aria-label="Between front and back">
            <option value="auto">Work it out</option>
            <option value="tab">Tab</option>
            <option value="comma">Comma</option>
            <option value="semicolon">Semicolon</option>
            <option value="dash">Space-dash-space ( - )</option>
          </select>
        </label>
        <SubjectTopicFields l={l} f={f} set={set} />
        {text.trim() && (
          <div className="lc-fc-prev" data-testid="learning-import-preview">
            <b>
              {cards} card{cards === 1 ? '' : 's'} found{name ? ` in ${name}` : ''}
            </b>
            <ul>
              {rows.slice(0, 3).map((r, i) => (
                <li key={i} className="lc-xs">
                  <span className="lc-mono lc-fa">{r.type === 'cloze' ? 'CLOZE' : 'BASIC'}</span> {cardPrompt({ ...r, blank: -1 })}
                  {r.back && <span className="lc-fa"> → {r.back}</span>}
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className="modal-actions">
          <button type="button" className="button button-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="button button-primary" disabled={!rows.length || !f.subjectId}>
            Import {cards || ''} card{cards === 1 ? '' : 's'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
