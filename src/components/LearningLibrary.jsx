// The Learning & Education Center, Stage 3 (Step 111): the reading library and study notes.
// Library register → source record (contents, notes, reading log, details) → study notes written in
// blocks or the Cornell layout. Only progress, page numbers and your own notes are stored, never a book's text.
import { useEffect, useRef, useState } from 'react'
import { AskClaude } from './LearningAI'
import { toolsFor } from '../lib/aiHelp'
import { createPortal } from 'react-dom'
import { Modal } from './Modal'
import { addImage, imageOf } from '../lib/cardImages'
import { makeId } from '../lib/tasks'
import { PicturePicker, ZoomView } from './LearningPictures'
import { todayKey } from '../lib/dates'
import { shortDate, longDate, stampDate } from './learningFormat'
import { Panel, RailSection } from './LearningParts'
import { subjectOf, topicOf, categoryOf, topicCode, syllabus, formatMinutes } from '../lib/learning'
import {
  SOURCE_TYPES,
  SOURCE_TYPE_LABELS,
  SOURCE_TYPE_PLURAL,
  FORMATS,
  FORMAT_LABELS,
  SOURCE_STATUSES,
  SOURCE_STATUS_LABELS,
  BLOCK_LABELS,
  sourceOf,
  sourcePct,
  currentChapter,
  positionText,
  citation,
  sourcesFor,
  notesFor,
  notesInOrder,
  definitions,
  outline,
  weeklyPages,
  readingTotals,
  finishAtPace,
  lastRead,
  setChapters,
  parseChapterList,
  toggleChapter,
  removeReading,
  saveNote,
  newBlock,
  richPieces,
} from '../lib/learningLibrary'

const stamp = (iso) => (iso ? shortDate(stampDate(iso)) : '—')
const pagesOf = (r) => (r.fromPage != null && r.toPage != null && r.toPage > r.fromPage ? r.toPage - r.fromPage : 0)

/** Text with ==highlights== and **bold**. */
export function Rich({ text }) {
  return richPieces(text).map((p, i) => (p.kind === 'mark' ? <mark key={i}>{p.text}</mark> : p.kind === 'bold' ? <b key={i}>{p.text}</b> : <span key={i}>{p.text}</span>))
}

function Progress({ s }) {
  const pct = sourcePct(s)
  return (
    <span className="lc-prog" title={pct == null ? 'Add the page count to track progress' : `${pct}%`}>
      <span className="lc-prog-bar" aria-hidden="true">
        <i style={{ width: `${pct ?? 0}%` }} />
      </span>
      <span className="lc-n">{pct == null ? '—' : `${pct}%`}</span>
    </span>
  )
}

function SrcStatus({ s }) {
  return <span className={`lc-st lc-src-${s}`}>{SOURCE_STATUS_LABELS[s]}</span>
}

function PagesChart({ weeks }) {
  const max = Math.max(20, ...weeks.map((w) => w.pages))
  const W = 360
  const H = 110
  const L0 = 30
  const bw = (W - L0) / weeks.length
  return (
    <svg className="lc-chart" viewBox={`0 0 ${W} ${H + 18}`} role="img" aria-label={`Pages read for the last ${weeks.length} weeks`}>
      <line x1={L0} x2={W} y1={H} y2={H} className="lc-axis" />
      <line x1={L0} x2={W} y1={H / 2} y2={H / 2} className="lc-grid" />
      <text x="0" y={H / 2 + 3} className="lc-ax-t">
        {Math.round(max / 2)}
      </text>
      {weeks.map((w, i) => {
        const h = (w.pages / max) * (H - 6)
        return (
          <g key={w.start}>
            <rect x={L0 + i * bw + 3} y={H - h} width={bw - 6} height={h} className={i === weeks.length - 1 ? 'lc-bar is-now' : 'lc-bar'}>
              <title>{`Week of ${shortDate(w.start)}: ${w.pages} pages`}</title>
            </rect>
            {i % 2 === 1 && (
              <text x={L0 + i * bw + bw / 2} y={H + 13} textAnchor="middle" className="lc-ax-t">
                {shortDate(w.start)}
              </text>
            )}
          </g>
        )
      })}
    </svg>
  )
}

// ---------- Library register ----------

export function LibraryPage({ l, now, narrow, openSource, openNote, openDesk, setForm, embedded }) {
  const [type, setType] = useState('all')
  const [q, setQ] = useState('')
  const sources = l.sources ?? []
  const totals = readingTotals(l, now)
  const reading = sources.filter((s) => s.status === 'reading')
  const words = q.trim().toLowerCase()
  const order = { reading: 0, queued: 1, finished: 2 }
  const shown = sources
    .filter((s) => type === 'all' || s.type === type)
    .filter((s) => !words || [s.title, s.authors, s.code, s.isbn].join(' ').toLowerCase().includes(words))
    .sort((a, b) => order[a.status] - order[b.status] || a.code.localeCompare(b.code, undefined, { numeric: true }))
  const bySubject = l.subjects
    .map((sub) => {
      const list = sources.filter((s) => s.subjectIds[0] === sub.id)
      const ids = new Set(list.map((s) => s.id))
      return { sub, count: sourcesFor(l, sub.id).length, pages: (l.readingLog ?? []).filter((r) => ids.has(r.sourceId)).reduce((a, r) => a + pagesOf(r), 0) }
    })
    .filter((x) => x.count)
    .sort((a, b) => b.pages - a.pages)
  return (
    <div className="lc-desk" data-testid="learning-reading">
      {!narrow && !embedded && (
        <div className="lc-crumb">
          <button type="button" className="lc-link" onClick={openDesk}>
            Learning
          </button>
          <i>›</i>Reading library
        </div>
      )}
      {!embedded && (
      <div className="lc-ttl">
        <div>
          <h1>Reading library</h1>
          <div className="lc-meta">Textbooks, papers, study guides and lecture PDFs — with chapters, page progress and the notes you take from them.</div>
        </div>
        <div className="lc-ttl-btns">
          {reading.length > 0 && (
            <button type="button" className="lc-btn" onClick={() => setForm({ type: 'reading', sourceId: reading[0].id })}>
              Log pages
            </button>
          )}
          <button type="button" className="lc-btn lc-btn-p" onClick={() => setForm({ type: 'source' })}>
            ＋ Source
          </button>
        </div>
      </div>
      )}

      {!embedded && (
      <div className="lc-strip">
        <div>
          <b>{sources.length}</b>
          <span>sources · {reading.length} reading</span>
        </div>
        <div>
          <b>{totals.week}</b>
          <span>pages this week</span>
        </div>
        <div>
          <b>{totals.year.toLocaleString()}</b>
          <span>pages this year</span>
        </div>
        <div>
          <b>{totals.perDay}</b>
          <span>pages a day · 30-day pace</span>
        </div>
        <div>
          <b>{(l.notes ?? []).length}</b>
          <span>study notes</span>
        </div>
      </div>
      )}

      <Panel
        title="Register"
        right={`${shown.length} of ${sources.length}`}
        flush
        testId="learning-register"
      >
        <div className="lc-reg-tools">
          <div className="lc-tabs lc-tabs-sm" role="tablist" aria-label="Source type">
            {['all', ...SOURCE_TYPES].map((t) => (
              <button key={t} type="button" role="tab" aria-selected={type === t} className={type === t ? 'is-on' : ''} onClick={() => setType(t)}>
                {t === 'all' ? 'All' : SOURCE_TYPE_PLURAL[t]}
                <small>{t === 'all' ? sources.length : sources.filter((s) => s.type === t).length}</small>
              </button>
            ))}
          </div>
          <input className="lc-inp" type="search" placeholder="Title, author, ISBN…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search the library" />
        </div>
        {sources.length === 0 ? (
          <p className="lc-empty">
            Nothing here yet. Add a textbook, paper or study guide with ＋ Source, type its chapter list once, then log the page you reach each time you read.
          </p>
        ) : shown.length === 0 ? (
          <p className="lc-empty">No sources match.</p>
        ) : narrow ? (
          <div className="lc-plist">
            {shown.map((s) => (
              <button key={s.id} type="button" className="lc-prow" onClick={() => openSource(s.id)}>
                <span className="lc-prow-1">
                  <span className="lc-code">{s.code}</span>
                  <b>{s.title}</b>
                </span>
                <span className="lc-prow-2">
                  <SrcStatus s={s.status} />
                  <span className="lc-fa">{positionText(s)}</span>
                  <Progress s={s} />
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
                  <th>Title</th>
                  <th>Format</th>
                  <th>Status</th>
                  <th>Progress</th>
                  <th>Position</th>
                  <th className="r">Last read</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((s) => {
                  const sub = subjectOf(l, s.subjectIds[0])
                  const cat = categoryOf(l, sub?.categoryId)
                  return (
                    <tr key={s.id} className="lc-click" onClick={() => openSource(s.id)}>
                      <td className="lc-code">
                        <span className="lc-sw" style={{ '--c': cat?.color ?? 'var(--text-faint)' }} aria-hidden="true" /> {s.code}
                      </td>
                      <td>
                        <button type="button" className="lc-link lc-t-title" onClick={(e) => (e.stopPropagation(), openSource(s.id))}>
                          {s.title}
                        </button>
                        <div className="lc-fa lc-xs">{[s.authors, s.edition, sub?.name].filter(Boolean).join(' · ')}</div>
                      </td>
                      <td className="lc-fa lc-mono">{FORMAT_LABELS[s.format].toUpperCase()}</td>
                      <td>
                        <SrcStatus s={s.status} />
                      </td>
                      <td>
                        <Progress s={s} />
                      </td>
                      <td className="lc-fa">{positionText(s)}</td>
                      <td className="r lc-n lc-fa">{shortDate(lastRead(l, s.id))}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {sources.length > 0 && !embedded && (
        <div className="lc-cols">
          <Panel title="Pages read · 12 weeks" right={`${totals.last30} in 30 days`}>
            <PagesChart weeks={weeklyPages(l, now, 12)} />
          </Panel>
          <Panel title="Reading by subject" flush>
            {bySubject.length === 0 ? (
              <p className="lc-empty">Link sources to subjects in Edit.</p>
            ) : (
              <table className="lc-tbl lc-tbl-tight">
                <thead>
                  <tr>
                    <th>Subject</th>
                    <th className="r">Sources</th>
                    <th className="r">Pages read</th>
                  </tr>
                </thead>
                <tbody>
                  {bySubject.map(({ sub, count, pages }) => (
                    <tr key={sub.id}>
                      <td>
                        <span className="lc-code">{sub.code}</span> {sub.name}
                      </td>
                      <td className="r lc-n">{count}</td>
                      <td className="r lc-n">{pages.toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Panel>
        </div>
      )}
      {narrow && <LibraryRail l={l} now={now} openSource={openSource} openNote={openNote} setForm={setForm} />}
    </div>
  )
}

export function LibraryRail({ l, now, openSource, openNote, setForm }) {
  const reading = (l.sources ?? []).filter((s) => s.status === 'reading')
  const notes = [...(l.notes ?? [])].sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? '')).slice(0, 6)
  return (
    <>
      <RailSection title="Reading now" testId="learning-reading-now">
        {reading.length === 0 ? (
          <p className="lc-fa lc-xs">Set a source to Reading, or log its first pages.</p>
        ) : (
          reading.map((s) => {
            const ch = currentChapter(s)
            const done = finishAtPace(l, s, now)
            return (
              <div key={s.id} className="lc-rn">
                <button type="button" className="lc-link lc-rn-t" onClick={() => openSource(s.id)}>
                  {s.title}
                </button>
                <div className="lc-fa lc-xs">
                  {ch ? `Ch ${ch.num} · ${ch.title}` : s.currentPage ? `p. ${s.currentPage}` : 'Not started'}
                  {done && ` · done ~${shortDate(done)}`}
                </div>
                <div className="lc-rn-b">
                  <Progress s={s} />
                  <button type="button" className="lc-btn" onClick={() => setForm({ type: 'reading', sourceId: s.id })}>
                    Log pages
                  </button>
                </div>
              </div>
            )
          })
        )}
      </RailSection>
      <RailSection title="Recent notes">
        {notes.length === 0 ? (
          <p className="lc-fa lc-xs">Notes you write from a source or topic show here.</p>
        ) : (
          <ul className="lc-rlist">
            {notes.map((n) => (
              <li key={n.id}>
                <button type="button" className="lc-link" onClick={() => openNote(n.id)}>
                  <span className="lc-code">{n.code}</span> {n.title}
                </button>
                <span className="lc-fa lc-xs"> · {stamp(n.updatedAt)}</span>
              </li>
            ))}
          </ul>
        )}
      </RailSection>
    </>
  )
}

// ---------- Source record ----------

const SOURCE_TABS = [
  ['contents', 'Contents'],
  ['notes', 'Notes'],
  ['log', 'Reading log'],
  ['details', 'Details'],
]

export function SourceRecord({ l, source: s, now, tab, setTab, openLibrary, openTopic, openNote, setForm, setConfirm, act, onRemove }) {
  const cite = citation(s)
  const pct = sourcePct(s)
  const log = (l.readingLog ?? []).filter((r) => r.sourceId === s.id).sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt ?? '').localeCompare(a.createdAt ?? ''))
  const minutes = log.reduce((a, r) => a + r.minutes, 0)
  const notes = notesFor(l, { sourceId: s.id })
  const done = s.chapters.filter((c) => c.done).length
  const pace = finishAtPace(l, s, now)
  const cur = currentChapter(s)
  const sub = subjectOf(l, s.subjectIds[0])
  const cat = categoryOf(l, sub?.categoryId)
  return (
    <div className="lc-ws" data-testid="learning-source" style={{ '--c': cat?.color }}>
      <div className="lc-crumb">
        <button type="button" className="lc-link" onClick={openLibrary}>
          Reading library
        </button>
        <i>›</i>
        {SOURCE_TYPE_PLURAL[s.type]}
        <i>›</i>
        {s.code}
      </div>
      <div className="lc-ttl">
        <div>
          <div className="lc-ttl-code">
            <span className="lc-sw" aria-hidden="true" /> <span className="lc-code">{s.code}</span>
            <span className="lc-fa lc-xs">
              {' '}
              · {SOURCE_TYPE_LABELS[s.type]} · {FORMAT_LABELS[s.format]}
            </span>
          </div>
          <h1>{s.title}</h1>
          <div className="lc-cite">
            {cite.before} <i>{cite.title}</i> {cite.after}
          </div>
        </div>
        <div className="lc-ttl-btns">
          <button type="button" className="lc-btn" onClick={() => setForm({ type: 'source', source: s })}>
            Edit
          </button>
          <button type="button" className="lc-btn" onClick={() => setForm({ type: 'newNote', subjectId: s.subjectIds[0], sourceId: s.id, topicId: cur?.topicId ?? null })} disabled={!s.subjectIds.length} title={s.subjectIds.length ? '' : 'Link this source to a subject first (Edit)'}>
            ＋ Note
          </button>
          <button type="button" className="lc-btn lc-btn-p" onClick={() => setForm({ type: 'reading', sourceId: s.id })}>
            Log pages
          </button>
        </div>
      </div>

      <div className="lc-strip">
        <div>
          <b>
            {pct == null ? '—' : pct}
            <small>%</small>
          </b>
          <span>{s.totalPages ? `p. ${s.currentPage ?? 0} of ${s.totalPages}` : 'add page count'}</span>
        </div>
        <div>
          <b>
            {done}
            <small> / {s.chapters.length}</small>
          </b>
          <span>chapters done</span>
        </div>
        <div>
          <b>{formatMinutes(minutes)}</b>
          <span>reading time logged</span>
        </div>
        <div>
          <b>{s.status === 'finished' ? shortDate(s.doneDate) : pace ? shortDate(pace) : '—'}</b>
          <span>{s.status === 'finished' ? 'finished' : 'finish at 30-day pace'}</span>
        </div>
      </div>

      <div className="lc-tabs" role="tablist" aria-label="Source sections">
        {SOURCE_TABS.map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} className={tab === id ? 'is-on' : ''} onClick={() => setTab(id)}>
            {label}
            {id === 'contents' && <small>{s.chapters.length}</small>}
            {id === 'notes' && <small>{notes.length}</small>}
            {id === 'log' && <small>{log.length}</small>}
          </button>
        ))}
      </div>

      {tab === 'contents' && (
        <Panel
          title="Contents"
          right={
            <button type="button" className="lc-link" onClick={() => setForm({ type: 'chapters', sourceId: s.id })}>
              {s.chapters.length ? 'Edit chapters' : '＋ Add chapters'}
            </button>
          }
          flush
          testId="learning-contents"
        >
          {s.chapters.length === 0 ? (
            <p className="lc-empty">Type or paste the chapter list once (number, title, page range). Logging pages then ticks chapters as you pass them.</p>
          ) : (
            <div className="lc-tbl-wrap">
              <table className="lc-tbl lc-tbl-tight">
                <thead>
                  <tr>
                    <th aria-label="Done" />
                    <th>Ch</th>
                    <th>Title</th>
                    <th className="r">Pages</th>
                    <th className="lc-hide-s">Topic</th>
                    <th className="r lc-hide-s">Notes</th>
                  </tr>
                </thead>
                <tbody>
                  {s.chapters.map((c) => {
                    const t = c.topicId ? topicOf(l, c.topicId) : null
                    const n = t ? notes.filter((x) => x.topicId === t.id).length : 0
                    return (
                      <tr key={c.id} className={`${c.done ? 'is-done' : ''} ${cur?.id === c.id && s.status !== 'finished' ? 'is-cur' : ''}`}>
                        <td>
                          <input type="checkbox" checked={c.done} onChange={() => act((x) => toggleChapter(x, s.id, c.id, new Date()))} aria-label={`Chapter ${c.num} done`} />
                        </td>
                        <td className="lc-n">{c.num}</td>
                        <td>
                          {c.title}
                          {cur?.id === c.id && s.status !== 'finished' && <span className="lc-tag lc-tag-now">Reading</span>}
                        </td>
                        <td className="r lc-n lc-fa">{c.startPage != null ? `${c.startPage}–${c.endPage ?? ''}` : '—'}</td>
                        <td className="lc-hide-s">
                          {t ? (
                            <button type="button" className="lc-link" onClick={() => openTopic(t.id)}>
                              <span className="lc-code">{topicCode(l, t)}</span> {t.name}
                            </button>
                          ) : (
                            <span className="lc-fa">—</span>
                          )}
                        </td>
                        <td className="r lc-n lc-hide-s">{n || '—'}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      )}

      {tab === 'notes' && (
        <Panel
          title="Notes from this source"
          right={
            s.subjectIds.length ? (
              <button type="button" className="lc-link" onClick={() => setForm({ type: 'newNote', subjectId: s.subjectIds[0], sourceId: s.id, topicId: cur?.topicId ?? null })}>
                ＋ Note
              </button>
            ) : null
          }
          flush
        >
          <NoteTable l={l} notes={notes} openNote={openNote} empty="No notes from this source yet." showSource={false} />
        </Panel>
      )}

      {tab === 'log' && (
        <Panel title="Reading log" right={log.length ? `${log.reduce((a, r) => a + pagesOf(r), 0)} pages · ${formatMinutes(minutes)}` : null} flush testId="learning-reading-log">
          {log.length === 0 ? (
            <p className="lc-empty">Each time you read, press Log pages and enter the page you reached.</p>
          ) : (
            <table className="lc-tbl lc-tbl-tight">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Pages</th>
                  <th className="r">Read</th>
                  <th className="r">Time</th>
                  <th className="lc-hide-s">Note</th>
                  <th aria-label="Delete" />
                </tr>
              </thead>
              <tbody>
                {log.map((r) => (
                  <tr key={r.id}>
                    <td className="lc-n lc-fa">{shortDate(r.date)}</td>
                    <td className="lc-n">{r.toPage > r.fromPage ? `${r.fromPage + 1}–${r.toPage}` : `p. ${r.toPage}`}</td>
                    <td className="r lc-n">{pagesOf(r)}</td>
                    <td className="r lc-n">{r.minutes ? formatMinutes(r.minutes) : '—'}</td>
                    <td className="lc-hide-s">{r.note || <span className="lc-fa">—</span>}</td>
                    <td className="r">
                      <button type="button" className="lc-x" aria-label={`Delete reading on ${shortDate(r.date)}`} onClick={() => setConfirm({ title: 'Delete this reading?', message: "Your page position stays where it is; study time logged with it stays in History.", run: () => act((x) => removeReading(x, r.id)) })}>
                        ✕
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Panel>
      )}

      {tab === 'details' && (
        <Panel title="Details">
          <dl className="lc-dl lc-dl-wide">
            <dt>Authors</dt>
            <dd>{s.authors || '—'}</dd>
            <dt>Edition</dt>
            <dd>{s.edition || '—'}</dd>
            <dt>Publisher</dt>
            <dd>{s.publisher || '—'}</dd>
            <dt>Year</dt>
            <dd>{s.year || '—'}</dd>
            <dt>ISBN</dt>
            <dd className="lc-mono">{s.isbn || '—'}</dd>
            <dt>Pages</dt>
            <dd>{s.totalPages ?? '—'}</dd>
            <dt>Where it is</dt>
            <dd>{s.location || '—'}</dd>
            <dt>Subjects</dt>
            <dd>{s.subjectIds.map((id) => subjectOf(l, id)?.name).join(', ') || '—'}</dd>
          </dl>
          {s.notes && <p className="lc-prose lc-pre">{s.notes}</p>}
        </Panel>
      )}
      <div className="lc-ws-ft">
        <button
          type="button"
          className="lc-link lc-danger"
          onClick={() =>
            setConfirm({
              title: `Delete ${s.title}?`,
              message: `Its chapters and ${log.length} reading entries are deleted. ${notes.length ? `Your ${notes.length} notes are kept (no longer linked to it).` : ''}`,
              run: onRemove,
            })
          }
        >
          Delete source
        </button>
      </div>
    </div>
  )
}

export function SourceRail({ l, source: s, now, openSubject }) {
  const cur = currentChapter(s)
  return (
    <>
      <RailSection title="Position">
        <dl className="lc-dl">
          <dt>Status</dt>
          <dd>
            <SrcStatus s={s.status} />
          </dd>
          <dt>Page</dt>
          <dd className="lc-n">{s.currentPage ?? '—'}</dd>
          <dt>Chapter</dt>
          <dd>{cur ? `${cur.num} · ${cur.title}` : '—'}</dd>
          <dt>Started</dt>
          <dd>{longDate(s.startDate)}</dd>
          <dt>Finished</dt>
          <dd>{longDate(s.doneDate)}</dd>
          <dt>At pace</dt>
          <dd>{longDate(finishAtPace(l, s, now))}</dd>
        </dl>
      </RailSection>
      <RailSection title="Subjects">
        {s.subjectIds.length === 0 ? (
          <p className="lc-fa lc-xs">Not linked to a subject. Link one in Edit so notes and study time file under it.</p>
        ) : (
          <ul className="lc-rlist">
            {s.subjectIds.map((id) => {
              const sub = subjectOf(l, id)
              return (
                <li key={id}>
                  <button type="button" className="lc-link" onClick={() => openSubject(id, 'readings')}>
                    <span className="lc-code">{sub.code}</span> {sub.name}
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </RailSection>
      <RailSection title="Reference">
        <dl className="lc-dl">
          <dt>Code</dt>
          <dd className="lc-code">{s.code}</dd>
          <dt>Format</dt>
          <dd>{FORMAT_LABELS[s.format]}</dd>
          <dt>ISBN</dt>
          <dd className="lc-mono">{s.isbn || '—'}</dd>
          <dt>Location</dt>
          <dd>{s.location || '—'}</dd>
        </dl>
      </RailSection>
    </>
  )
}

// ---------- Note tables (subject Notes tab, source Notes tab, topic) ----------

export function NoteTable({ l, notes, openNote, empty, showSource = true, showTopic = true }) {
  if (!notes.length) return <p className="lc-empty">{empty}</p>
  return (
    <div className="lc-tbl-wrap">
      <table className="lc-tbl lc-tbl-tight" data-testid="learning-note-table">
        <thead>
          <tr>
            <th className="lc-code" aria-label="Subject" />
            <th>Title</th>
            {showTopic && <th className="lc-hide-s">Topic</th>}
            {showSource && <th className="lc-hide-s">Source</th>}
            <th className="r lc-hide-s">Defs</th>
            <th className="r">Edited</th>
          </tr>
        </thead>
        <tbody>
          {notes.map((n) => {
            const t = n.topicId ? topicOf(l, n.topicId) : null
            const src = n.sourceId ? sourceOf(l, n.sourceId) : null
            return (
              <tr key={n.id} className="lc-click" onClick={() => openNote(n.id)}>
                <td className="lc-code">{n.code}</td>
                <td>
                  <button type="button" className="lc-link lc-t-title" onClick={(e) => (e.stopPropagation(), openNote(n.id))}>
                    {n.title}
                  </button>
                  {n.layout === 'cornell' && <span className="lc-tag">Cornell</span>}
                </td>
                {showTopic && <td className="lc-hide-s lc-fa">{t ? `${topicCode(l, t)} ${t.name}` : '—'}</td>}
                {showSource && (
                  <td className="lc-hide-s lc-fa">
                    {src ? src.code : '—'}
                    {n.pages && ` pp. ${n.pages}`}
                  </td>
                )}
                <td className="r lc-n lc-hide-s">{definitions(n).length || '—'}</td>
                <td className="r lc-n lc-fa">{stamp(n.updatedAt)}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

export function SubjectNotes({ l, s, openNote, setForm }) {
  const notes = notesInOrder(l, s.id, syllabus(l, s.id).map((t) => t.id))
  return (
    <Panel
      title="Study notes"
      right={
        <span className="lc-pn-btns">
          {notes.length > 0 && (
            <button type="button" className="lc-link" onClick={() => setForm({ type: 'export', subjectId: s.id })}>
              Export notes
            </button>
          )}
          <button type="button" className="lc-link" onClick={() => setForm({ type: 'newNote', subjectId: s.id })}>
            ＋ Note
          </button>
        </span>
      }
      flush
      testId="learning-subject-notes"
    >
      <NoteTable l={l} notes={notes} openNote={openNote} empty="No notes yet. Start one with ＋ Note, from a topic, or from a textbook's page." />
    </Panel>
  )
}

export function SubjectReadings({ l, s, openSource, setForm }) {
  const list = sourcesFor(l, s.id)
  return (
    <Panel
      title="Readings"
      right={
        <button type="button" className="lc-link" onClick={() => setForm({ type: 'source', subjectId: s.id })}>
          ＋ Source
        </button>
      }
      flush
      testId="learning-subject-readings"
    >
      {list.length === 0 ? (
        <p className="lc-empty">No textbooks or papers linked to {s.name} yet.</p>
      ) : (
        <table className="lc-tbl lc-tbl-tight">
          <thead>
            <tr>
              <th className="lc-code" aria-label="Subject" />
              <th>Title</th>
              <th>Status</th>
              <th>Progress</th>
              <th className="lc-hide-s">Position</th>
            </tr>
          </thead>
          <tbody>
            {list.map((x) => (
              <tr key={x.id} className="lc-click" onClick={() => openSource(x.id)}>
                <td className="lc-code">{x.code}</td>
                <td>
                  <button type="button" className="lc-link lc-t-title" onClick={(e) => (e.stopPropagation(), openSource(x.id))}>
                    {x.title}
                  </button>
                </td>
                <td>
                  <SrcStatus s={x.status} />
                </td>
                <td>
                  <Progress s={x} />
                </td>
                <td className="lc-hide-s lc-fa">{positionText(x)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Panel>
  )
}

// ---------- The note page ----------

/** A textarea that grows with its text. */
function Grow({ value, onChange, className = '', ...rest }) {
  const ref = useRef(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight + 2}px`
  }, [value])
  return <textarea ref={ref} rows={1} className={`lc-grow-ta ${className}`} value={value} onChange={(e) => onChange(e.target.value)} {...rest} />
}

function Figure({ b, l, onZoom, onMakeCard }) {
  const pic = l ? imageOf(l, b.imageId) : null
  if (!pic) return <p className="lc-fa lc-xs">Picture missing.</p>
  return (
    <figure className="lc-nb-fig">
      <img src={pic.data} alt={b.text || 'Note picture'} onClick={onZoom ? () => onZoom(pic) : undefined} className={onZoom ? 'is-zoomable' : ''} />
      {(b.text || onMakeCard) && (
        <figcaption>
          {b.text}
          {onMakeCard && (
            <button type="button" className="lc-link lc-xs" onClick={() => onMakeCard(pic)}>
              ▣ Make diagram card
            </button>
          )}
        </figcaption>
      )}
    </figure>
  )
}

const shown = (b) => b.type === 'image' || (b.text || b.term || (b.rows ?? []).flat().join('')).trim()

function BlockView({ b, l, onZoom, onMakeCard }) {
  if (b.type === 'image') return <Figure b={b} l={l} onZoom={onZoom} onMakeCard={onMakeCard} />
  if (b.type === 'h2') return <h2 className="lc-nb-h2">{b.text}</h2>
  if (b.type === 'h3') return <h3 className="lc-nb-h3">{b.text}</h3>
  if (b.type === 'def')
    return (
      <div className="lc-nb-def">
        <dfn>{b.term}</dfn>
        <div>
          <Rich text={b.text} />
          {b.page && <span className="lc-pg">p. {b.page}</span>}
        </div>
      </div>
    )
  if (b.type === 'key')
    return (
      <div className="lc-nb-key">
        <span className="lc-lab">Key point</span>
        <Rich text={b.text} />
      </div>
    )
  if (b.type === 'quote')
    return (
      <blockquote className="lc-nb-q">
        <Rich text={b.text} />
      </blockquote>
    )
  if (b.type === 'table')
    return (
      <table className="lc-nb-tbl">
        <tbody>
          {(b.rows ?? []).map((r, i) => (
            <tr key={i}>
              {r.map((c, j) => (i === 0 ? <th key={j}>{c}</th> : <td key={j}>{c}</td>))}
            </tr>
          ))}
        </tbody>
      </table>
    )
  return (
    <p className="lc-nb-p">
      <Rich text={b.text} />
    </p>
  )
}

function BlockEditor({ b, set, move, remove, first, last, l, onMakeCard }) {
  const label = BLOCK_LABELS[b.type]
  let body
  if (b.type === 'image')
    body = (
      <div className="lc-nb-fig-ed">
        <Figure b={{ ...b, text: '' }} l={l} onMakeCard={onMakeCard} />
        <input className="lc-nb-in" value={b.text} onChange={(e) => set({ text: e.target.value })} placeholder="Caption (optional)" aria-label="Picture caption" />
      </div>
    )
  else if (b.type === 'h2' || b.type === 'h3') body = <input className={`lc-nb-in lc-nb-${b.type}`} value={b.text} onChange={(e) => set({ text: e.target.value })} placeholder={label} aria-label={label} />
  else if (b.type === 'def')
    body = (
      <div className="lc-nb-def lc-nb-def-ed">
        <input className="lc-nb-in" value={b.term} onChange={(e) => set({ term: e.target.value })} placeholder="Term" aria-label="Term" />
        <div>
          <Grow value={b.text} onChange={(text) => set({ text })} placeholder="Definition" aria-label="Definition" />
          <input className="lc-nb-in lc-nb-page" value={b.page} onChange={(e) => set({ page: e.target.value })} placeholder="Page" aria-label="Definition page" />
        </div>
      </div>
    )
  else if (b.type === 'table')
    body = (
      <div className="lc-nb-tbl-ed">
        <table className="lc-nb-tbl">
          <tbody>
            {b.rows.map((r, i) => (
              <tr key={i}>
                {r.map((c, j) => (
                  <td key={j}>
                    <input
                      className="lc-nb-in"
                      value={c}
                      aria-label={`Row ${i + 1} column ${j + 1}`}
                      onChange={(e) => set({ rows: b.rows.map((rr, ii) => (ii === i ? rr.map((cc, jj) => (jj === j ? e.target.value : cc)) : rr)) })}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <div className="lc-row-btns">
          <button type="button" className="lc-link" onClick={() => set({ rows: [...b.rows, b.rows[0].map(() => '')] })}>
            ＋ Row
          </button>
          {b.rows[0].length < 8 && (
            <button type="button" className="lc-link" onClick={() => set({ rows: b.rows.map((r) => [...r, '']) })}>
              ＋ Column
            </button>
          )}
          {b.rows.length > 1 && (
            <button type="button" className="lc-link" onClick={() => set({ rows: b.rows.slice(0, -1) })}>
              − Row
            </button>
          )}
          {b.rows[0].length > 1 && (
            <button type="button" className="lc-link" onClick={() => set({ rows: b.rows.map((r) => r.slice(0, -1)) })}>
              − Column
            </button>
          )}
        </div>
      </div>
    )
  else body = <Grow className={b.type === 'key' ? 'lc-nb-key-ta' : b.type === 'quote' ? 'lc-nb-q-ta' : ''} value={b.text} onChange={(text) => set({ text })} placeholder={b.type === 'text' ? 'Write… (==highlight==, **bold**)' : label} aria-label={label} />
  return (
    <div className={`lc-nb lc-nb-ed lc-nb-t-${b.type}`}>
      <span className="lc-nb-kind">{label}</span>
      <div className="lc-nb-body">{body}</div>
      <span className="lc-nb-tools">
        <button type="button" disabled={first} onClick={() => move(-1)} aria-label={`Move ${label} up`}>
          ↑
        </button>
        <button type="button" disabled={last} onClick={() => move(1)} aria-label={`Move ${label} down`}>
          ↓
        </button>
        <button type="button" onClick={remove} aria-label={`Remove ${label}`}>
          ✕
        </button>
      </span>
    </div>
  )
}

const ADDABLE = ['text', 'h2', 'h3', 'def', 'key', 'table', 'quote']

export function NotePage({ l, note: n, narrow, openSubject, openTopic, openSource, setForm, setConfirm, act, onRemove }) {
  const [zoom, setZoom] = useState(null)
  const [draft, setDraft] = useState(() => ({ title: n.title, topicId: n.topicId ?? '', sourceId: n.sourceId ?? '', pages: n.pages, layout: n.layout, blocks: n.blocks, cues: n.cues, summary: n.summary }))
  const empty = !n.blocks.some((b) => (b.text || b.term || '').trim()) && !n.cues.length && !n.summary
  const [editing, setEditing] = useState(empty)
  const [dirty, setDirty] = useState(false)
  const sub = subjectOf(l, n.subjectId)
  const cat = categoryOf(l, sub?.categoryId)
  const t = n.topicId ? topicOf(l, n.topicId) : null
  const src = n.sourceId ? sourceOf(l, n.sourceId) : null

  // Save a moment after you stop typing.
  const actRef = useRef(act)
  useEffect(() => {
    actRef.current = act
  })
  useEffect(() => {
    if (!dirty) return undefined
    const id = setTimeout(() => {
      actRef.current((x) => saveNote(x, n.id, { ...draft, topicId: draft.topicId || null, sourceId: draft.sourceId || null }, new Date()))
      setDirty(false)
    }, 500)
    return () => clearTimeout(id)
  }, [draft, dirty, n.id])

  const change = (patch) => {
    setDraft((d) => ({ ...d, ...patch }))
    setDirty(true)
  }
  const setBlock = (id, patch) => change({ blocks: draft.blocks.map((b) => (b.id === id ? { ...b, ...patch } : b)) })
  const moveBlock = (i, by) => {
    const list = [...draft.blocks]
    const [b] = list.splice(i, 1)
    list.splice(i + by, 0, b)
    change({ blocks: list })
  }
  const addBlock = (type) => change({ blocks: [...draft.blocks, newBlock(type)] })
  // A picture is stored and the note saved in one go, so the picture always has its block.
  const addPicture = (p) => {
    const id = makeId()
    const blocks = [...draft.blocks, { ...newBlock('image'), imageId: id }]
    setDraft((d) => ({ ...d, blocks }))
    act((x) => saveNote(addImage(x, { ...p, id }, new Date()).learning, n.id, { ...draft, blocks, topicId: draft.topicId || null, sourceId: draft.sourceId || null }, new Date()))
  }
  const makeCard = (pic) => setForm({ type: 'card', initial: { type: 'diagram', pic, subjectId: n.subjectId, topicId: n.topicId ?? '', sourceId: n.sourceId ?? '', noteId: n.id } })

  const cornell = draft.layout === 'cornell'
  const blocksPane = editing ? (
    <div className="lc-nb-list">
      {draft.blocks.map((b, i) => (
        <BlockEditor key={b.id} b={b} l={l} onMakeCard={makeCard} set={(p) => setBlock(b.id, p)} move={(by) => moveBlock(i, by)} remove={() => change({ blocks: draft.blocks.filter((x) => x.id !== b.id) })} first={i === 0} last={i === draft.blocks.length - 1} />
      ))}
      <div className="lc-nb-add" role="group" aria-label="Add a block">
        <span className="lc-lab">Add</span>
        {ADDABLE.map((type) => (
          <button key={type} type="button" className="lc-btn" onClick={() => addBlock(type)}>
            {BLOCK_LABELS[type]}
          </button>
        ))}
        <PicturePicker compact label="Picture" onPicked={addPicture} />
      </div>
    </div>
  ) : (
    <div className="lc-nb-list lc-nb-read">
      {draft.blocks.filter(shown).map((b) => (
        <BlockView key={b.id} b={b} l={l} onZoom={setZoom} onMakeCard={makeCard} />
      ))}
    </div>
  )

  return (
    <div className="lc-ws lc-note" data-testid="learning-note" style={{ '--c': cat?.color }}>
      <div className="lc-crumb">
        <button type="button" className="lc-link" onClick={() => openSubject(n.subjectId, 'notes')}>
          {sub?.name}
        </button>
        <i>›</i>Notes<i>›</i>
        {n.code}
      </div>
      <div className="lc-ttl">
        <div className="lc-grow">
          <div className="lc-ttl-code">
            <span className="lc-sw" aria-hidden="true" /> <span className="lc-code">{n.code}</span>
            <span className="lc-fa lc-xs"> · {dirty ? 'Saving…' : `Saved ${stamp(n.updatedAt)}`}</span>
          </div>
          {editing ? <input className="lc-note-title" value={draft.title} onChange={(e) => change({ title: e.target.value })} aria-label="Note title" /> : <h1>{draft.title}</h1>}
          <div className="lc-meta">
            {t && (
              <>
                <button type="button" className="lc-link" onClick={() => openTopic(t.id)}>
                  {topicCode(l, t)} {t.name}
                </button>
                {src && ' · '}
              </>
            )}
            {src && (
              <button type="button" className="lc-link" onClick={() => openSource(src.id)}>
                {src.code} {src.title}
              </button>
            )}
            {n.pages && ` · pp. ${n.pages}`}
          </div>
        </div>
        <div className="lc-ttl-btns">
          <div className="lc-seg lc-seg-sm" role="radiogroup" aria-label="Note layout">
            {[
              ['blocks', 'Blocks'],
              ['cornell', 'Cornell'],
            ].map(([id, label]) => (
              <button key={id} type="button" role="radio" aria-checked={draft.layout === id} className={draft.layout === id ? 'is-on' : ''} onClick={() => change({ layout: id })}>
                {label}
              </button>
            ))}
          </div>
          <AskClaude tools={toolsFor({ kind: 'note' })} onPick={(tool) => setForm({ type: 'ai', src: { kind: 'note', id: n.id }, tool })} />
          <button type="button" className="lc-btn" onClick={() => setForm({ type: 'export', subjectId: n.subjectId, noteId: n.id })}>
            Export
          </button>
          <button type="button" className={`lc-btn ${editing ? 'lc-btn-p' : ''}`} onClick={() => setEditing(!editing)}>
            {editing ? 'Done' : 'Edit'}
          </button>
        </div>
      </div>

      {editing && (
        <div className="lc-note-links">
          <label>
            <span className="lc-lab">Topic</span>
            <select value={draft.topicId} onChange={(e) => change({ topicId: e.target.value })}>
              <option value="">— none —</option>
              {syllabus(l, n.subjectId).map((x) => (
                <option key={x.id} value={x.id}>
                  {topicCode(l, x)} {x.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span className="lc-lab">Source</span>
            <select value={draft.sourceId} onChange={(e) => change({ sourceId: e.target.value })}>
              <option value="">— none —</option>
              {(l.sources ?? []).map((x) => (
                <option key={x.id} value={x.id}>
                  {x.code} {x.title}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span className="lc-lab">Pages</span>
            <input value={draft.pages} onChange={(e) => change({ pages: e.target.value })} placeholder="213–240" />
          </label>
        </div>
      )}

      {editing && <p className="lc-fa lc-xs lc-hint">Wrap words in ==double equals== to highlight them, or **two stars** for bold. Notes save as you type.</p>}

      {cornell ? (
        <div className={`lc-cornell ${narrow ? 'is-narrow' : ''}`} data-testid="learning-cornell">
          <div className="lc-cornell-cues">
            <h3 className="lc-lab">Cues &amp; questions</h3>
            {editing ? (
              <>
                {draft.cues.map((c) => (
                  <div key={c.id} className="lc-cue-ed">
                    <Grow value={c.text} onChange={(text) => change({ cues: draft.cues.map((x) => (x.id === c.id ? { ...x, text } : x)) })} aria-label="Cue" placeholder="Question or keyword" />
                    <button type="button" className="lc-x" onClick={() => change({ cues: draft.cues.filter((x) => x.id !== c.id) })} aria-label="Remove cue">
                      ✕
                    </button>
                  </div>
                ))}
                <button type="button" className="lc-link" onClick={() => change({ cues: [...draft.cues, { id: `cue-${Date.now()}`, text: '' }] })}>
                  ＋ Cue
                </button>
              </>
            ) : draft.cues.length ? (
              <ol className="lc-cues">
                {draft.cues.map((c) => (
                  <li key={c.id}>{c.text}</li>
                ))}
              </ol>
            ) : (
              <p className="lc-fa lc-xs">Add questions or keywords that the notes answer.</p>
            )}
          </div>
          <div className="lc-cornell-notes">{blocksPane}</div>
          <div className="lc-cornell-sum">
            <h3 className="lc-lab">Summary</h3>
            {editing ? <Grow value={draft.summary} onChange={(summary) => change({ summary })} placeholder="Sum up the page in two or three sentences." aria-label="Summary" /> : <p className="lc-prose">{draft.summary || <span className="lc-fa">—</span>}</p>}
          </div>
        </div>
      ) : (
        <div className="lc-note-doc">{blocksPane}</div>
      )}

      <div className="lc-ws-ft">
        <button type="button" className="lc-link lc-danger" onClick={() => setConfirm({ title: `Delete ${draft.title}?`, message: "This note is deleted. It can't be undone.", run: onRemove })}>
          Delete note
        </button>
      </div>
      {zoom && <ZoomView pic={zoom} alt="Note picture, zoomed" onClose={() => setZoom(null)} />}
    </div>
  )
}

export function NoteRail({ l, note: n }) {
  const defs = definitions(n)
  const heads = outline(n)
  const sub = subjectOf(l, n.subjectId)
  const src = n.sourceId ? sourceOf(l, n.sourceId) : null
  return (
    <>
      <RailSection title="Details">
        <dl className="lc-dl">
          <dt>Code</dt>
          <dd className="lc-code">{n.code}</dd>
          <dt>Subject</dt>
          <dd>{sub?.name}</dd>
          <dt>Source</dt>
          <dd>{src ? `${src.code}${n.pages ? ` pp. ${n.pages}` : ''}` : '—'}</dd>
          <dt>Layout</dt>
          <dd>{n.layout === 'cornell' ? 'Cornell' : 'Blocks'}</dd>
          <dt>Created</dt>
          <dd>{longDate(stampDate(n.createdAt))}</dd>
          <dt>Edited</dt>
          <dd>{longDate(stampDate(n.updatedAt))}</dd>
        </dl>
      </RailSection>
      <RailSection title={`Definitions · ${defs.length}`} testId="learning-note-defs">
        {defs.length === 0 ? (
          <p className="lc-fa lc-xs">Definition blocks are listed here.</p>
        ) : (
          <dl className="lc-defs">
            {defs.map((d) => (
              <div key={d.id}>
                <dt>
                  {d.term}
                  {d.page && <span className="lc-pg">p. {d.page}</span>}
                </dt>
                <dd>{d.text}</dd>
              </div>
            ))}
          </dl>
        )}
      </RailSection>
      <RailSection title="Outline">
        {heads.length === 0 ? (
          <p className="lc-fa lc-xs">Headings are listed here.</p>
        ) : (
          <ul className="lc-outline">
            {heads.map((h) => (
              <li key={h.id} className={h.level === 2 ? 'is-sub' : ''}>
                {h.text}
              </li>
            ))}
          </ul>
        )}
      </RailSection>
    </>
  )
}

// ---------- Forms ----------

export function SourceForm({ l, source, subjectId, onClose, onSave }) {
  const [f, setF] = useState(() =>
    source
      ? { ...source, totalPages: source.totalPages ?? '' }
      : { type: 'textbook', title: '', authors: '', edition: '', publisher: '', year: '', isbn: '', format: 'print', location: '', subjectIds: subjectId ? [subjectId] : [], status: 'reading', totalPages: '', notes: '' },
  )
  const set = (p) => setF((x) => ({ ...x, ...p }))
  const [addSub, setAddSub] = useState('')
  return (
    <Modal title={source ? 'Edit source' : 'New source'} onClose={onClose} width={560}>
      <form
        className="form"
        data-testid="learning-source-form"
        onSubmit={(e) => {
          e.preventDefault()
          if (!f.title.trim()) return
          onSave({ ...f, id: source?.id })
          onClose()
        }}
      >
        <div className="field-row">
          <label className="field">
            <span className="field-label">Type</span>
            <select value={f.type} onChange={(e) => set({ type: e.target.value })}>
              {SOURCE_TYPES.map((t) => (
                <option key={t} value={t}>
                  {SOURCE_TYPE_LABELS[t]}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span className="field-label">Status</span>
            <select value={f.status} onChange={(e) => set({ status: e.target.value })}>
              {SOURCE_STATUSES.map((t) => (
                <option key={t} value={t}>
                  {SOURCE_STATUS_LABELS[t]}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="field">
          <span className="field-label">Title</span>
          <input value={f.title} onChange={(e) => set({ title: e.target.value })} autoFocus={!source} required />
        </label>
        <label className="field">
          <span className="field-label">Authors</span>
          <input value={f.authors} onChange={(e) => set({ authors: e.target.value })} placeholder="Surname, A. & Surname, B." />
        </label>
        <div className="field-row">
          <label className="field">
            <span className="field-label">Edition</span>
            <input value={f.edition} onChange={(e) => set({ edition: e.target.value })} placeholder="4th ed." />
          </label>
          <label className="field">
            <span className="field-label">Year</span>
            <input value={f.year} onChange={(e) => set({ year: e.target.value })} inputMode="numeric" />
          </label>
          <label className="field">
            <span className="field-label">Pages</span>
            <input type="number" min="1" value={f.totalPages} onChange={(e) => set({ totalPages: e.target.value })} inputMode="numeric" />
          </label>
        </div>
        <div className="field-row">
          <label className="field">
            <span className="field-label">Publisher</span>
            <input value={f.publisher} onChange={(e) => set({ publisher: e.target.value })} />
          </label>
          <label className="field">
            <span className="field-label">ISBN</span>
            <input value={f.isbn} onChange={(e) => set({ isbn: e.target.value })} />
          </label>
        </div>
        <div className="field-row">
          <label className="field">
            <span className="field-label">Format</span>
            <select value={f.format} onChange={(e) => set({ format: e.target.value })}>
              {FORMATS.map((t) => (
                <option key={t} value={t}>
                  {FORMAT_LABELS[t]}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span className="field-label">Where it is</span>
            <input value={f.location} onChange={(e) => set({ location: e.target.value })} placeholder="Shelf B · Drive › Textbooks" />
          </label>
        </div>
        <div className="field">
          <span className="field-label">Subjects</span>
          <div className="lc-chips">
            {f.subjectIds.map((id) => (
              <span key={id} className="lc-chip">
                {subjectOf(l, id)?.name}
                <button type="button" onClick={() => set({ subjectIds: f.subjectIds.filter((x) => x !== id) })} aria-label={`Remove ${subjectOf(l, id)?.name}`}>
                  ✕
                </button>
              </span>
            ))}
            <select
              value={addSub}
              aria-label="Add a subject"
              onChange={(e) => {
                if (e.target.value) set({ subjectIds: [...f.subjectIds, e.target.value] })
                setAddSub('')
              }}
            >
              <option value="">＋ Add subject…</option>
              {l.subjects
                .filter((s) => !f.subjectIds.includes(s.id))
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.code} · {s.name}
                  </option>
                ))}
            </select>
          </div>
        </div>
        <label className="field">
          <span className="field-label">Notes (optional)</span>
          <textarea rows={2} value={f.notes} onChange={(e) => set({ notes: e.target.value })} />
        </label>
        <div className="modal-actions">
          <button type="button" className="button button-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="button button-primary" disabled={!f.title.trim()}>
            {source ? 'Save' : 'Add source'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

export function ChaptersForm({ l, source: s, onClose, act }) {
  const subId = s.subjectIds[0]
  const [rows, setRows] = useState(() => s.chapters.map((c) => ({ ...c, startPage: c.startPage ?? '', endPage: c.endPage ?? '', topicId: c.topicId ?? '' })))
  const [paste, setPaste] = useState(s.chapters.length ? null : '')
  const set = (i, p) => setRows((r) => r.map((x, j) => (j === i ? { ...x, ...p } : x)))
  const topics = subId ? syllabus(l, subId) : []
  return (
    <Modal title={`Chapters · ${s.code}`} onClose={onClose} width={720}>
      <form
        className="form"
        data-testid="learning-chapters-form"
        onSubmit={(e) => {
          e.preventDefault()
          let list = rows
          if (paste?.trim()) list = [...rows, ...parseChapterList(paste).map((c) => ({ ...c, topicId: '' }))]
          act((x) => setChapters(x, s.id, list.map((c) => ({ ...c, topicId: c.topicId || null })), new Date()))
          onClose()
        }}
      >
        {paste != null && (
          <label className="field">
            <span className="field-label">Paste or type the chapter list, one per line</span>
            <textarea rows={6} value={paste} onChange={(e) => setPaste(e.target.value)} placeholder={'1 Introduction 1-24\n2 Chemistry of life 25-58\nCh. 3: The cell, pp. 59–102'} aria-label="Chapter list" />
            <span className="lc-fa lc-xs">Number, title and page range are all optional except the title. They're added below the chapters you already have.</span>
          </label>
        )}
        {rows.length > 0 && (
          <div className="lc-tbl-wrap">
            <table className="lc-tbl lc-tbl-tight lc-ch-ed">
              <thead>
                <tr>
                  <th>Ch</th>
                  <th>Title</th>
                  <th>From</th>
                  <th>To</th>
                  <th>Topic</th>
                  <th aria-label="Remove" />
                </tr>
              </thead>
              <tbody>
                {rows.map((c, i) => (
                  <tr key={c.id ?? i}>
                    <td>
                      <input className="lc-inp lc-inp-xs" value={c.num} onChange={(e) => set(i, { num: e.target.value })} aria-label="Chapter number" />
                    </td>
                    <td>
                      <input className="lc-inp" value={c.title} onChange={(e) => set(i, { title: e.target.value })} aria-label="Chapter title" />
                    </td>
                    <td>
                      <input className="lc-inp lc-inp-xs" type="number" min="0" value={c.startPage} onChange={(e) => set(i, { startPage: e.target.value })} aria-label="First page" />
                    </td>
                    <td>
                      <input className="lc-inp lc-inp-xs" type="number" min="0" value={c.endPage} onChange={(e) => set(i, { endPage: e.target.value })} aria-label="Last page" />
                    </td>
                    <td>
                      <select className="lc-inp" value={c.topicId} onChange={(e) => set(i, { topicId: e.target.value })} aria-label="Linked topic">
                        <option value="">—</option>
                        {topics.map((t) => (
                          <option key={t.id} value={t.id}>
                            {topicCode(l, t)} {t.name}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <button type="button" className="lc-x" onClick={() => setRows((r) => r.filter((_, j) => j !== i))} aria-label={`Remove chapter ${c.num}`}>
                        ✕
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="lc-row-btns">
          <button type="button" className="lc-link" onClick={() => setRows((r) => [...r, { num: String(r.length + 1), title: '', startPage: '', endPage: '', topicId: '', done: false }])}>
            ＋ Chapter
          </button>
          {paste == null && (
            <button type="button" className="lc-link" onClick={() => setPaste('')}>
              Paste a list
            </button>
          )}
        </div>
        <div className="modal-actions">
          <button type="button" className="button button-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="button button-primary">
            Save chapters
          </button>
        </div>
      </form>
    </Modal>
  )
}

export function ReadingForm({ l, sourceId, now, onClose, onLog }) {
  const choices = (l.sources ?? []).filter((s) => s.status !== 'finished' || s.id === sourceId)
  const [f, setF] = useState({ sourceId: sourceId ?? choices[0]?.id ?? '', toPage: '', minutes: '', date: todayKey(now), note: '' })
  const set = (p) => setF((x) => ({ ...x, ...p }))
  const s = sourceOf(l, f.sourceId)
  const to = Number(f.toPage)
  const from = s?.currentPage ?? 0
  const preview = s && f.toPage !== '' ? currentChapter({ ...s, currentPage: to }) : null
  const valid = s && f.toPage !== '' && to >= 0
  return (
    <Modal title="Log reading" onClose={onClose} width={460}>
      <form
        className="form"
        data-testid="learning-reading-form"
        onSubmit={(e) => {
          e.preventDefault()
          if (!valid) return
          onLog({ ...f, toPage: to, minutes: Number(f.minutes) || 0 })
          onClose()
        }}
      >
        <label className="field">
          <span className="field-label">Source</span>
          <select value={f.sourceId} onChange={(e) => set({ sourceId: e.target.value })}>
            {choices.map((x) => (
              <option key={x.id} value={x.id}>
                {x.code} · {x.title}
              </option>
            ))}
          </select>
        </label>
        <label className="field lc-page-field">
          <span className="field-label">Now on page</span>
          <input type="number" inputMode="numeric" min="0" value={f.toPage} onChange={(e) => set({ toPage: e.target.value })} placeholder={String(from || 1)} autoFocus aria-label="Now on page" />
          <span className="lc-fa lc-xs">
            {s && `Last at p. ${from}${s.totalPages ? ` of ${s.totalPages}` : ''}`}
            {f.toPage !== '' && to > from && ` · ${to - from} pages`}
            {preview && ` · Ch ${preview.num} ${preview.title}`}
          </span>
        </label>
        <div className="field-row">
          <label className="field">
            <span className="field-label">Minutes (optional)</span>
            <input type="number" inputMode="numeric" min="0" max="1440" value={f.minutes} onChange={(e) => set({ minutes: e.target.value })} placeholder="40" />
          </label>
          <label className="field">
            <span className="field-label">Date</span>
            <input type="date" value={f.date} onChange={(e) => set({ date: e.target.value })} />
          </label>
        </div>
        <label className="field">
          <span className="field-label">Note (optional)</span>
          <input value={f.note} onChange={(e) => set({ note: e.target.value })} />
        </label>
        {s && !s.subjectIds.length && Number(f.minutes) > 0 && <p className="lc-fa lc-xs">Link this source to a subject to also count the minutes as study time.</p>}
        <div className="modal-actions">
          <button type="button" className="button button-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="button button-primary" disabled={!valid}>
            Log reading
          </button>
        </div>
      </form>
    </Modal>
  )
}

export function NewNoteForm({ l, subjectId, topicId, sourceId, onClose, onAdd }) {
  const [f, setF] = useState({ subjectId: subjectId ?? l.subjects[0]?.id ?? '', topicId: topicId ?? '', sourceId: sourceId ?? '', pages: '', title: '', layout: 'blocks' })
  const set = (p) => setF((x) => ({ ...x, ...p }))
  return (
    <Modal title="New study note" onClose={onClose} width={480}>
      <form
        className="form"
        data-testid="learning-note-form"
        onSubmit={(e) => {
          e.preventDefault()
          if (!f.subjectId) return
          onAdd({ ...f, topicId: f.topicId || null, sourceId: f.sourceId || null })
          onClose()
        }}
      >
        <label className="field">
          <span className="field-label">Title</span>
          <input value={f.title} onChange={(e) => set({ title: e.target.value })} placeholder="Leave blank to use the topic's name" autoFocus />
        </label>
        <label className="field">
          <span className="field-label">Subject</span>
          <select value={f.subjectId} onChange={(e) => set({ subjectId: e.target.value, topicId: '' })}>
            {l.subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.code} · {s.name}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="field-label">Topic (optional)</span>
          <select value={f.topicId} onChange={(e) => set({ topicId: e.target.value })}>
            <option value="">— none —</option>
            {syllabus(l, f.subjectId).map((t) => (
              <option key={t.id} value={t.id}>
                {topicCode(l, t)} {t.name}
              </option>
            ))}
          </select>
        </label>
        <div className="field-row">
          <label className="field">
            <span className="field-label">Source (optional)</span>
            <select value={f.sourceId} onChange={(e) => set({ sourceId: e.target.value })}>
              <option value="">— none —</option>
              {(l.sources ?? []).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.code} · {s.title}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span className="field-label">Pages</span>
            <input value={f.pages} onChange={(e) => set({ pages: e.target.value })} placeholder="213–240" />
          </label>
        </div>
        <div className="field">
          <span className="field-label">Layout</span>
          <div className="lc-seg lc-seg-sm" role="radiogroup" aria-label="Layout">
            {[
              ['blocks', 'Blocks'],
              ['cornell', 'Cornell'],
            ].map(([id, label]) => (
              <button key={id} type="button" role="radio" aria-checked={f.layout === id} className={f.layout === id ? 'is-on' : ''} onClick={() => set({ layout: id })}>
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="modal-actions">
          <button type="button" className="button button-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="button button-primary" disabled={!f.subjectId}>
            Create note
          </button>
        </div>
      </form>
    </Modal>
  )
}

// ---------- Export (print / save as PDF) ----------

function PrintNote({ l, n }) {
  const t = n.topicId ? topicOf(l, n.topicId) : null
  const src = n.sourceId ? sourceOf(l, n.sourceId) : null
  const blocks = n.blocks.filter(shown)
  return (
    <article className="lc-pr-note">
      <div className="lc-pr-code">
        {n.code}
        {t && ` · ${topicCode(l, t)} ${t.name}`}
        {src && ` · ${src.code}${n.pages ? ` pp. ${n.pages}` : ''}`}
      </div>
      <h2>{n.title}</h2>
      {n.layout === 'cornell' ? (
        <div className="lc-pr-cornell">
          <ol className="lc-cues">
            {n.cues.map((c) => (
              <li key={c.id}>{c.text}</li>
            ))}
          </ol>
          <div>
            {blocks.map((b) => (
              <BlockView key={b.id} b={b} l={l} />
            ))}
          </div>
          {n.summary && (
            <div className="lc-pr-sum">
              <b>Summary.</b> {n.summary}
            </div>
          )}
        </div>
      ) : (
        blocks.map((b) => <BlockView key={b.id} b={b} l={l} />)
      )}
    </article>
  )
}

export function ExportView({ l, subjectId, noteId, onClose }) {
  const sub = subjectOf(l, subjectId)
  const notes = noteId ? notesFor(l, {}).filter((n) => n.id === noteId) : notesInOrder(l, subjectId, syllabus(l, subjectId).map((t) => t.id))
  const [which, setWhich] = useState(noteId ? 'one' : 'all')
  const shown = which === 'one' ? notes : notesInOrder(l, subjectId, syllabus(l, subjectId).map((t) => t.id))
  const doc = (
    <div className="lc-print-doc">
      <header>
        <div className="lc-pr-code">
          {sub?.code} · Study notes · {longDate(todayKey(new Date()))}
        </div>
        <h1>{which === 'one' && shown[0] ? shown[0].title : sub?.name}</h1>
        {categoryOf(l, sub?.categoryId)?.code === 'MED' && <p className="lc-pr-med">For study only — not medical advice.</p>}
      </header>
      {shown.map((n) => (
        <PrintNote key={n.id} l={l} n={n} />
      ))}
    </div>
  )
  useEffect(() => {
    document.body.classList.add('lc-printing')
    return () => document.body.classList.remove('lc-printing')
  }, [])
  return (
    <>
      <Modal title="Export notes" onClose={onClose} width={760}>
        <div className="lc-export" data-testid="learning-export">
          <div className="lc-export-bar">
            {noteId && (
              <div className="lc-seg lc-seg-sm" role="radiogroup" aria-label="What to export">
                {[
                  ['one', 'This note'],
                  ['all', `All ${sub?.name} notes`],
                ].map(([id, label]) => (
                  <button key={id} type="button" role="radio" aria-checked={which === id} className={which === id ? 'is-on' : ''} onClick={() => setWhich(id)}>
                    {label}
                  </button>
                ))}
              </div>
            )}
            <span className="lc-fa lc-xs">
              {shown.length} note{shown.length === 1 ? '' : 's'} · choose “Save as PDF” as the printer to keep a file
            </span>
            <button type="button" className="button button-primary" onClick={() => window.print()}>
              Print / Save as PDF
            </button>
          </div>
          <div className="lc-export-preview">{doc}</div>
        </div>
      </Modal>
      {createPortal(<div id="lc-print">{doc}</div>, document.body)}
    </>
  )
}
