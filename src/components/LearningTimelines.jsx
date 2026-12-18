// The Learning & Education Center, Phase 5 (Step 132): timelines and family trees.
// Timeline: a true-to-scale ruler with eras as coloured bands (computer), or a list grouped by era (switch, and always on
// a phone). Family tree: the whole tree drawn top-down (computer), or one person in focus with their parents, siblings,
// partners and children around them (switch, and always on a phone). Both can draft flashcards you tick to keep.
import { useEffect, useMemo, useRef, useState } from 'react'
import { Modal } from './Modal'
import { Panel, RailSection } from './LearningParts'
import { subjectOf, categoryOf, syllabus, topicCode, topicOf } from '../lib/learning'
import { noteOf } from '../lib/learningLibrary'
import { addCards } from '../lib/flashcards'
import {
  ERA_COLORS,
  MAX_PARENTS,
  rangeLabel,
  timelineOf,
  treeOf,
  timelinesFor,
  treesFor,
  personOf,
  eraOf,
  sortedEvents,
  timelineSpan,
  saveTimeline,
  removeTimeline,
  saveEvent,
  removeEvent,
  eventProblem,
  saveEra,
  removeEra,
  eraProblem,
  eventEra,
  rulerLayout,
  chronicle,
  saveTree,
  removeTree,
  savePerson,
  removePerson,
  personProblem,
  parentChoices,
  focusView,
  treeLayout,
  childrenOf,
  parentsOf,
  partnersOf,
  cardSuggestions,
  cleanYear,
} from '../lib/timelines'

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`

// ---------- Lists: on a subject, and all of them together ----------

function TimelineRows({ l, list, openTimeline, showSubject }) {
  return (
    <ul className="tl-list">
      {list.map((t) => {
        const span = timelineSpan(t)
        return (
          <li key={t.id}>
            <button type="button" className="tl-row" onClick={() => openTimeline(t.id)}>
              <span className="tl-row-ic" aria-hidden="true">
                ⟷
              </span>
              <span className="tl-row-main">
                <b>{t.name}</b>
                <small>
                  {showSubject && `${subjectOf(l, t.subjectId)?.name} · `}
                  {plural(t.events.length, 'event')} · {plural(t.eras.length, 'era')}
                  {span && ` · ${span.label}`}
                </small>
              </span>
              <span className="tl-row-go" aria-hidden="true">
                ›
              </span>
            </button>
          </li>
        )
      })}
    </ul>
  )
}

function TreeRows({ l, list, openTree, showSubject }) {
  return (
    <ul className="tl-list">
      {list.map((t) => {
        const gens = treeLayout(t).rows.length
        return (
          <li key={t.id}>
            <button type="button" className="tl-row" onClick={() => openTree(t.id)}>
              <span className="tl-row-ic" aria-hidden="true">
                ⚘
              </span>
              <span className="tl-row-main">
                <b>{t.name}</b>
                <small>
                  {showSubject && `${subjectOf(l, t.subjectId)?.name} · `}
                  {plural(t.people.length, 'person').replace('persons', 'people')} · {plural(gens, 'generation')}
                </small>
              </span>
              <span className="tl-row-go" aria-hidden="true">
                ›
              </span>
            </button>
          </li>
        )
      })}
    </ul>
  )
}

/** The subject's Timelines tab. */
export function SubjectTimelines({ l, s, openTimeline, setForm }) {
  const list = timelinesFor(l, s.id)
  return (
    <Panel
      title="Timelines"
      right={
        <button type="button" className="lc-link" onClick={() => setForm({ type: 'timeline', subjectId: s.id })}>
          ＋ New timeline
        </button>
      }
      flush
      testId="learning-subject-timelines"
    >
      {list.length ? <TimelineRows l={l} list={list} openTimeline={openTimeline} /> : <p className="lc-empty">No timelines yet. Make one for a period you're studying, then add its eras and events.</p>}
    </Panel>
  )
}

/** The subject's Trees tab. */
export function SubjectTrees({ l, s, openTree, setForm }) {
  const list = treesFor(l, s.id)
  return (
    <Panel
      title="Family trees"
      right={
        <button type="button" className="lc-link" onClick={() => setForm({ type: 'tree', subjectId: s.id })}>
          ＋ New family tree
        </button>
      }
      flush
      testId="learning-subject-trees"
    >
      {list.length ? <TreeRows l={l} list={list} openTree={openTree} /> : <p className="lc-empty">No family trees yet. Make one for a dynasty or a family of gods, then add its people.</p>}
    </Panel>
  )
}

/** Every timeline and tree in one place (the Learning menu's "Timelines & trees"). */
export function AtlasPage({ l, narrow, openDesk, openTimeline, openTree, setForm, embedded }) {
  const tls = timelinesFor(l)
  const trees = treesFor(l)
  return (
    <div className="lc-desk" data-testid="learning-atlas">
      {!narrow && !embedded && (
        <div className="lc-crumb">
          <button type="button" className="lc-link" onClick={openDesk}>
            Learning
          </button>
          <i>›</i>Timelines &amp; trees
        </div>
      )}
      {!embedded && (
      <div className="lc-ttl">
        <div>
          <h1>Timelines &amp; trees</h1>
          <div className="lc-meta">
            {plural(tls.length, 'timeline')} · {plural(trees.length, 'family tree')} across your subjects. Each one belongs to a subject; open a subject's Timelines or Trees tab to see just its own.
          </div>
        </div>
        <div className="lc-ttl-btns">
          <button type="button" className="lc-btn" onClick={() => setForm({ type: 'timeline' })}>
            ＋ Timeline
          </button>
          <button type="button" className="lc-btn" onClick={() => setForm({ type: 'tree' })}>
            ＋ Family tree
          </button>
        </div>
      </div>
      )}
      <Panel title="Timelines" right={tls.length || null} flush testId="learning-atlas-timelines">
        {tls.length ? <TimelineRows l={l} list={tls} openTimeline={openTimeline} showSubject /> : <p className="lc-empty">No timelines yet.</p>}
      </Panel>
      <Panel title="Family trees" right={trees.length || null} flush testId="learning-atlas-trees">
        {trees.length ? <TreeRows l={l} list={trees} openTree={openTree} showSubject /> : <p className="lc-empty">No family trees yet.</p>}
      </Panel>
    </div>
  )
}

// ---------- One timeline ----------

function PageHead({ l, item, kind, narrow, openDesk, openSubject, openAtlas, children }) {
  const sub = subjectOf(l, item.subjectId)
  const cat = categoryOf(l, sub?.categoryId)
  return (
    <>
      {narrow ? (
        <button type="button" className="lc-link lc-cr-back" onClick={() => openSubject(item.subjectId, kind === 'timeline' ? 'timelines' : 'trees')}>
          ‹ {sub?.name}
        </button>
      ) : (
        <div className="lc-crumb">
          <button type="button" className="lc-link" onClick={openDesk}>
            Learning
          </button>
          <i>›</i>
          <button type="button" className="lc-link" onClick={openAtlas}>
            Timelines &amp; trees
          </button>
          <i>›</i>
          {cat?.name}
          <i>›</i>
          <button type="button" className="lc-link" onClick={() => openSubject(item.subjectId, kind === 'timeline' ? 'timelines' : 'trees')}>
            {sub?.name}
          </button>
        </div>
      )}
      {children}
    </>
  )
}

export function TimelineView({ l, view, narrow, setView, openDesk, openSubject, openAtlas, openMakeCards, setForm, setConfirm, act }) {
  const tl = timelineOf(l, view.id)
  const [zoom, setZoom] = useState(1)
  if (!tl) return null
  const mode = narrow ? 'list' : view.mode ?? 'ruler'
  const span = timelineSpan(tl)
  const pick = (evId) => setView({ ...view, ev: evId })
  return (
    <div className="lc-desk tl-page" data-testid="learning-timeline">
      <PageHead l={l} item={tl} kind="timeline" narrow={narrow} openDesk={openDesk} openSubject={openSubject} openAtlas={openAtlas} />
      <div className="lc-ttl">
        <div>
          <div className="lc-ttl-code">
            <span className="lc-code">TIMELINE</span>
          </div>
          <h1>{tl.name}</h1>
          <div className="lc-meta">
            {span ? `${span.label} · ${span.years.toLocaleString('en-US')} years` : 'No dates yet'} · {plural(tl.events.length, 'event')} · {plural(tl.eras.length, 'era')}
          </div>
        </div>
        <div className="lc-ttl-btns">
          {!narrow && (
            <div className="lc-seg tl-mode" role="tablist" aria-label="Timeline view">
              {[
                ['ruler', 'Ruler'],
                ['list', 'List'],
              ].map(([id, label]) => (
                <button key={id} type="button" role="tab" aria-selected={mode === id} className={mode === id ? 'is-on' : ''} onClick={() => setView({ ...view, mode: id })}>
                  {label}
                </button>
              ))}
            </div>
          )}
          <button type="button" className="lc-btn" onClick={() => setForm({ type: 'era', timelineId: tl.id })}>
            ＋ Era
          </button>
          <button type="button" className="lc-btn lc-btn-p" onClick={() => setForm({ type: 'event', timelineId: tl.id })}>
            ＋ Event
          </button>
        </div>
      </div>
      {tl.events.length === 0 && tl.eras.length === 0 ? (
        <Panel title="Getting started">
          <p className="lc-prose">Add the big periods first as eras (they become coloured bands), then add events with their year. Use BCE for years before 1 CE; tick “about” for dates that are only approximate.</p>
        </Panel>
      ) : mode === 'ruler' ? (
        <Ruler tl={tl} zoom={zoom} setZoom={setZoom} selected={view.ev} pick={pick} />
      ) : (
        <Chronicle l={l} tl={tl} selected={view.ev} pick={pick} narrow={narrow} setForm={setForm} />
      )}
      {narrow && view.ev && eventOf(tl, view.ev) && (
        <div className="lc-ph-rail">
          <EventDetail l={l} tl={tl} ev={eventOf(tl, view.ev)} pick={pick} setForm={setForm} />
        </div>
      )}
      <div className="tl-foot">
        <button type="button" className="lc-btn" onClick={() => openMakeCards({ kind: 'timeline', id: tl.id })} disabled={!tl.events.length && !tl.eras.length}>
          Make cards
        </button>
        <button type="button" className="lc-link" onClick={() => setForm({ type: 'timeline', timelineId: tl.id })}>
          Rename
        </button>
        <button
          type="button"
          className="lc-link lc-danger"
          onClick={() =>
            setConfirm({
              title: `Delete ${tl.name}?`,
              message: `This removes the timeline with its ${plural(tl.events.length, 'event')} and ${plural(tl.eras.length, 'era')}. Flashcards you made from it are kept. It can't be undone.`,
              run: () => {
                act((x) => removeTimeline(x, tl.id))
                openSubject(tl.subjectId, 'timelines')
              },
            })
          }
        >
          Delete timeline
        </button>
      </div>
    </div>
  )
}

const eventOf = (tl, id) => tl.events.find((e) => e.id === id) ?? null

const LANE_H = 34

function Ruler({ tl, zoom, setZoom, selected, pick }) {
  const box = useRef(null)
  const [w, setW] = useState(700)
  useEffect(() => {
    const el = box.current
    if (!el) return undefined
    const measure = () => setW(Math.max(280, el.clientWidth - 16))
    measure()
    if (typeof ResizeObserver === 'undefined') return undefined
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const lay = useMemo(() => rulerLayout(tl, zoom, w), [tl, zoom, w])
  if (!lay) return null
  return (
    <section className="lc-pn tl-ruler-pn" data-testid="timeline-ruler">
      <div className="lc-pn-h">
        <h3 className="lc-lab">Ruler · to scale</h3>
        <span className="lc-pn-r tl-zoom">
          <button type="button" className="lc-btn" onClick={() => setZoom((z) => Math.max(1, z / 1.6))} disabled={zoom <= 1} aria-label="Zoom out">
            −
          </button>
          <button type="button" className="lc-btn" onClick={() => setZoom((z) => Math.min(40, z * 1.6))} aria-label="Zoom in">
            ＋
          </button>
          <button type="button" className="lc-btn" onClick={() => setZoom(1)} disabled={zoom === 1}>
            Fit
          </button>
        </span>
      </div>
      <div className="tl-scroll" ref={box}>
        <div className="tl-canvas" style={{ width: `${100 * zoom}%` }}>
          <div className="tl-eras" aria-label="Eras">
            {lay.eras.map((e) => (
              <div key={e.id} className="tl-era" style={{ left: `${e.left}%`, width: `${e.width}%`, '--era': e.color }} title={`${e.name} · ${rangeLabel({ year: e.start, endYear: e.end })}`}>
                <span>{e.name}</span>
              </div>
            ))}
          </div>
          <div className="tl-axis" aria-hidden="true">
            {lay.ticks.map((t) => (
              <span key={t.year} className={`tl-tick ${t.year === 0 ? 'is-zero' : ''}`} style={{ left: `${t.x}%` }}>
                <i />
                <b>{t.label}</b>
              </span>
            ))}
          </div>
          <div className="tl-events" style={{ height: lay.lanes * LANE_H + 8 }}>
            {lay.events
              .filter((e) => e.width > 0)
              .map((e) => (
                <span key={`span-${e.id}`} className="tl-ev-span" style={{ left: `${e.x}%`, width: `${e.width}%`, top: e.lane * LANE_H + 22, '--era': e.era?.color ?? 'var(--accent)' }} aria-hidden="true" />
              ))}
            {lay.events.map((e) => (
              <button
                key={e.id}
                type="button"
                className={`tl-ev ${selected === e.id ? 'is-on' : ''} ${e.flip ? 'is-flip' : ''}`}
                style={{ ...(e.flip ? { right: `${100 - e.x}%` } : { left: `${e.x}%` }), top: e.lane * LANE_H, '--era': e.era?.color ?? 'var(--accent)' }}
                onClick={() => pick(e.id)}
                aria-pressed={selected === e.id}
                aria-label={`${e.title}, ${rangeLabel(e)}`}
              >
                <span className="tl-ev-dot" aria-hidden="true" />
                <span className="tl-ev-t">{e.title}</span>
                <span className="tl-ev-y">{rangeLabel(e)}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </section>
  )
}

function Chronicle({ l, tl, selected, pick, narrow, setForm }) {
  const groups = chronicle(tl)
  const loose = tl.eras.filter((e) => !groups.some((g) => g.era?.id === e.id))
  return (
    <section className="lc-pn tl-chron" data-testid="timeline-list">
      <div className="lc-pn-h">
        <h3 className="lc-lab">Chronicle</h3>
        <span className="lc-pn-r">oldest first</span>
      </div>
      {groups.map((g) => (
        <div key={g.key} className="tl-chron-g" style={{ '--era': g.era?.color ?? 'var(--lc-rule)' }}>
          <div className="tl-chron-h">
            {g.era ? (
              <button type="button" className="lc-link" onClick={() => setForm({ type: 'era', timelineId: tl.id, eraId: g.era.id })}>
                {g.era.name}
              </button>
            ) : (
              <span>No era</span>
            )}
            {g.era && <small>{rangeLabel({ year: g.era.start, endYear: g.era.end })}</small>}
          </div>
          <ol className="tl-chron-l">
            {g.events.map((e) => (
              <li key={e.id}>
                <button type="button" className={`tl-chron-ev ${selected === e.id ? 'is-on' : ''}`} onClick={() => (narrow ? pick(selected === e.id ? null : e.id) : pick(e.id))} aria-pressed={selected === e.id}>
                  <span className="tl-chron-y">{rangeLabel(e)}</span>
                  <span className="tl-chron-t">
                    <b>{e.title}</b>
                    {e.summary && <small>{e.summary.length > 120 ? `${e.summary.slice(0, 118)}…` : e.summary}</small>}
                    {e.topicId && topicOf(l, e.topicId) && <small className="lc-code">{topicCode(l, topicOf(l, e.topicId))}</small>}
                  </span>
                </button>
              </li>
            ))}
          </ol>
        </div>
      ))}
      {loose.length > 0 && (
        <div className="tl-chron-loose">
          Eras with no events yet:{' '}
          {loose.map((e, i) => (
            <span key={e.id}>
              {i > 0 && ', '}
              <button type="button" className="lc-link" onClick={() => setForm({ type: 'era', timelineId: tl.id, eraId: e.id })}>
                {e.name}
              </button>
            </span>
          ))}
        </div>
      )}
    </section>
  )
}

function EventDetail({ l, tl, ev, pick, setForm, openTopic, openNote }) {
  const list = sortedEvents(tl)
  const i = list.findIndex((e) => e.id === ev.id)
  const era = eventEra(tl, ev)
  const top = ev.topicId ? topicOf(l, ev.topicId) : null
  const note = ev.noteId ? noteOf(l, ev.noteId) : null
  return (
    <div className="tl-detail" data-testid="timeline-event">
      <div className="tl-detail-y">{rangeLabel(ev)}</div>
      <h3>{ev.title}</h3>
      {era && (
        <div className="tl-chip" style={{ '--era': era.color }}>
          {era.name}
        </div>
      )}
      {ev.summary && <p className="lc-prose">{ev.summary}</p>}
      {(top || note) && (
        <div className="tl-links">
          {top && (
            <button type="button" className="lc-link" onClick={() => openTopic?.(top.id)}>
              <span className="lc-code">{topicCode(l, top)}</span> {top.name}
            </button>
          )}
          {note && (
            <button type="button" className="lc-link" onClick={() => openNote?.(note.id)}>
              <span className="lc-code">{note.code}</span> {note.title}
            </button>
          )}
        </div>
      )}
      <div className="lc-row-btns">
        <button type="button" className="lc-btn" onClick={() => setForm({ type: 'event', timelineId: tl.id, eventId: ev.id })}>
          Edit event
        </button>
      </div>
      <div className="tl-step">
        <button type="button" className="lc-link" disabled={i <= 0} onClick={() => pick(list[i - 1].id)}>
          ‹ Earlier
        </button>
        <span>
          {i + 1} of {list.length}
        </span>
        <button type="button" className="lc-link" disabled={i >= list.length - 1} onClick={() => pick(list[i + 1].id)}>
          Later ›
        </button>
      </div>
    </div>
  )
}

/** The computer's right-hand rail beside a timeline: the chosen event, then the eras. */
export function TimelineRail({ l, view, setView, setForm, openTopic, openNote }) {
  const tl = timelineOf(l, view.id)
  if (!tl) return null
  const ev = view.ev ? eventOf(tl, view.ev) : null
  return (
    <>
      <RailSection title="Selected event" testId="timeline-rail-event">
        {ev ? <EventDetail l={l} tl={tl} ev={ev} pick={(id) => setView({ ...view, ev: id })} setForm={setForm} openTopic={openTopic} openNote={openNote} /> : <p className="lc-fa">Click an event to see it here.</p>}
      </RailSection>
      <RailSection title="Eras">
        {tl.eras.length === 0 && <p className="lc-fa">No eras yet.</p>}
        <ul className="tl-era-list">
          {[...tl.eras]
            .sort((a, b) => a.start - b.start)
            .map((e) => (
              <li key={e.id}>
                <button type="button" className="tl-era-row" onClick={() => setForm({ type: 'era', timelineId: tl.id, eraId: e.id })} style={{ '--era': e.color }}>
                  <i aria-hidden="true" />
                  <b>{e.name}</b>
                  <small>{rangeLabel({ year: e.start, endYear: e.end })}</small>
                </button>
              </li>
            ))}
        </ul>
        <button type="button" className="lc-link lc-xs" onClick={() => setForm({ type: 'era', timelineId: tl.id })}>
          ＋ Add an era
        </button>
      </RailSection>
    </>
  )
}

// ---------- One family tree ----------

const BOX_W = 150
const BOX_H = 52
const GAP_X = 26
const GAP_Y = 64
const PAD = 16

export function TreeView({ l, view, narrow, setView, openDesk, openSubject, openAtlas, openMakeCards, setForm, setConfirm, act }) {
  const tree = treeOf(l, view.id)
  if (!tree) return null
  const mode = narrow ? 'focus' : view.mode ?? 'whole'
  const focusId = personOf(tree, view.person) ? view.person : tree.people[0]?.id
  const pick = (id) => setView({ ...view, person: id })
  return (
    <div className="lc-desk tl-page" data-testid="learning-tree">
      <PageHead l={l} item={tree} kind="tree" narrow={narrow} openDesk={openDesk} openSubject={openSubject} openAtlas={openAtlas} />
      <div className="lc-ttl">
        <div>
          <div className="lc-ttl-code">
            <span className="lc-code">FAMILY TREE</span>
          </div>
          <h1>{tree.name}</h1>
          <div className="lc-meta">
            {plural(tree.people.length, 'person').replace('persons', 'people')} · {plural(treeLayout(tree).rows.length, 'generation')}
          </div>
        </div>
        <div className="lc-ttl-btns">
          {!narrow && (
            <div className="lc-seg tl-mode" role="tablist" aria-label="Tree view">
              {[
                ['whole', 'Whole tree'],
                ['focus', 'Focus'],
              ].map(([id, label]) => (
                <button key={id} type="button" role="tab" aria-selected={mode === id} className={mode === id ? 'is-on' : ''} onClick={() => setView({ ...view, mode: id, person: focusId })} disabled={!tree.people.length}>
                  {label}
                </button>
              ))}
            </div>
          )}
          <button type="button" className="lc-btn lc-btn-p" onClick={() => setForm({ type: 'person', treeId: tree.id })}>
            ＋ Person
          </button>
        </div>
      </div>
      {tree.people.length === 0 ? (
        <Panel title="Getting started">
          <p className="lc-prose">Start with the oldest generation you know, then add their partners and children. Each person can have up to two parents and any number of partners; children are worked out from their parents.</p>
        </Panel>
      ) : mode === 'whole' ? (
        <WholeTree tree={tree} selected={view.person} pick={pick} onOpenFocus={(id) => setView({ ...view, mode: 'focus', person: id })} />
      ) : (
        <Focus tree={tree} id={focusId} pick={pick} setForm={setForm} narrow={narrow} />
      )}
      <div className="tl-foot">
        <button type="button" className="lc-btn" onClick={() => openMakeCards({ kind: 'tree', id: tree.id })} disabled={tree.people.length < 2}>
          Make cards
        </button>
        <button type="button" className="lc-link" onClick={() => setForm({ type: 'tree', treeId: tree.id })}>
          Rename
        </button>
        <button
          type="button"
          className="lc-link lc-danger"
          onClick={() =>
            setConfirm({
              title: `Delete ${tree.name}?`,
              message: `This removes the tree and its ${plural(tree.people.length, 'person').replace('persons', 'people')}. Flashcards you made from it are kept. It can't be undone.`,
              run: () => {
                act((x) => removeTree(x, tree.id))
                openSubject(tree.subjectId, 'trees')
              },
            })
          }
        >
          Delete tree
        </button>
      </div>
    </div>
  )
}

function WholeTree({ tree, selected, pick, onOpenFocus }) {
  const lay = useMemo(() => treeLayout(tree), [tree])
  const x = (col) => PAD + col * (BOX_W + GAP_X)
  const y = (row) => PAD + row * (BOX_H + GAP_Y)
  const width = PAD * 2 + lay.cols * (BOX_W + GAP_X) - GAP_X
  const height = PAD * 2 + lay.rows.length * (BOX_H + GAP_Y) - GAP_Y
  const cx = (id) => x(lay.pos[id].col) + BOX_W / 2
  return (
    <section className="lc-pn tl-tree-pn" data-testid="tree-whole">
      <div className="lc-pn-h">
        <h3 className="lc-lab">Whole tree</h3>
        <span className="lc-pn-r">Click a person to select · double-click to focus</span>
      </div>
      <div className="tl-scroll">
        <div className="tl-tree" style={{ width, height }}>
          <svg className="tl-tree-lines" width={width} height={height} aria-hidden="true">
            {lay.couples.map(([a, b]) => (
              <line key={`${a}-${b}`} className="tl-couple" x1={x(lay.pos[a].col) + BOX_W} y1={y(lay.pos[a].row) + BOX_H / 2} x2={x(lay.pos[b].col)} y2={y(lay.pos[b].row) + BOX_H / 2} />
            ))}
            {lay.families.map((f) => {
              const ps = f.parents.filter((p) => lay.pos[p])
              if (!ps.length) return null
              const top = Math.max(...ps.map((p) => y(lay.pos[p].row))) + BOX_H
              const from = ps.length === 2 && Math.abs(lay.pos[ps[0]].col - lay.pos[ps[1]].col) === 1 && lay.pos[ps[0]].row === lay.pos[ps[1]].row ? (cx(ps[0]) + cx(ps[1])) / 2 : cx(ps[0])
              const startY = ps.length === 2 && from !== cx(ps[0]) ? y(lay.pos[ps[0]].row) + BOX_H / 2 : top
              const kids = f.children.filter((c) => lay.pos[c])
              const kidTop = Math.min(...kids.map((c) => y(lay.pos[c].row)))
              const mid = kidTop - GAP_Y / 2
              const xs = kids.map(cx)
              const left = Math.min(from, ...xs)
              const right = Math.max(from, ...xs)
              return (
                <g key={f.parents.join('|')} className="tl-fam">
                  <line x1={from} y1={startY} x2={from} y2={mid} />
                  <line x1={left} y1={mid} x2={right} y2={mid} />
                  {kids.map((c) => (
                    <line key={c} x1={cx(c)} y1={mid} x2={cx(c)} y2={y(lay.pos[c].row)} />
                  ))}
                  {ps.length === 2 && from === cx(ps[0]) && ps.slice(1).map((p) => <line key={p} x1={cx(p)} y1={y(lay.pos[p].row) + BOX_H} x2={cx(p)} y2={mid} />)}
                </g>
              )
            })}
          </svg>
          {tree.people.map((p) => (
            <button
              key={p.id}
              type="button"
              className={`tl-person ${selected === p.id ? 'is-on' : ''}`}
              style={{ left: x(lay.pos[p.id].col), top: y(lay.pos[p.id].row), width: BOX_W, height: BOX_H }}
              onClick={() => pick(p.id)}
              onDoubleClick={() => onOpenFocus(p.id)}
              aria-pressed={selected === p.id}
            >
              <b>{p.name}</b>
              {p.desc && <small>{p.desc}</small>}
            </button>
          ))}
        </div>
      </div>
    </section>
  )
}

function PersonChip({ p, pick, role }) {
  return (
    <button type="button" className="tl-chipbtn" onClick={() => pick(p.id)} aria-label={`${role}: ${p.name}`}>
      <b>{p.name}</b>
      {p.desc && <small>{p.desc}</small>}
    </button>
  )
}

function Focus({ tree, id, pick, setForm, narrow }) {
  const f = focusView(tree, id)
  if (!f) return null
  const add = (extra) => setForm({ type: 'person', treeId: tree.id, ...extra })
  const group = (title, list, role, button) => (
    <div className={`tl-fx-g tl-fx-${role.toLowerCase()}`}>
      <div className="tl-fx-h">
        {title} <small>{list.length || ''}</small>
      </div>
      <div className="tl-fx-l">
        {list.map((p) => (
          <PersonChip key={p.id} p={p} pick={pick} role={role} />
        ))}
        {!list.length && <span className="lc-fa">None yet</span>}
      </div>
      {button}
    </div>
  )
  return (
    <section className="lc-pn tl-focus" data-testid="tree-focus">
      <div className="lc-pn-h">
        <h3 className="lc-lab">Focus</h3>
        <span className="lc-pn-r">Tap a name to move to them</span>
      </div>
      <div className={`tl-fx ${narrow ? 'is-narrow' : ''}`}>
        {group(
          'Parents',
          f.parents,
          'Parent',
          f.parents.length < MAX_PARENTS && (
            <button type="button" className="lc-link lc-xs" onClick={() => add({ children: [id] })}>
              ＋ Parent
            </button>
          ),
        )}
        {group('Siblings', f.siblings, 'Sibling', null)}
        <div className="tl-fx-me" data-testid="tree-focus-person">
          <h3>{f.person.name}</h3>
          {f.person.desc && <p>{f.person.desc}</p>}
          <button type="button" className="lc-btn" onClick={() => add({ personId: id })}>
            Edit
          </button>
        </div>
        {group(
          'Partners',
          f.partners,
          'Partner',
          <button type="button" className="lc-link lc-xs" onClick={() => add({ partners: [id] })}>
            ＋ Partner
          </button>,
        )}
        {group(
          'Children',
          f.children,
          'Child',
          <button type="button" className="lc-link lc-xs" onClick={() => add({ parents: [id, ...(f.partners.length === 1 ? [f.partners[0].id] : [])] })}>
            ＋ Child
          </button>,
        )}
      </div>
    </section>
  )
}

/** The computer's rail beside a tree: the selected person and quick ＋ buttons. */
export function TreeRail({ l, view, setView, setForm, openTopic, openNote }) {
  const tree = treeOf(l, view.id)
  if (!tree) return null
  const p = personOf(tree, view.person)
  if (!p) return <RailSection title="Selected person">{<p className="lc-fa">{tree.people.length ? 'Click a person to see them here.' : 'Add the first person with ＋ Person.'}</p>}</RailSection>
  const ps = parentsOf(tree, p.id)
  const pt = partnersOf(tree, p.id)
  const kids = childrenOf(tree, p.id)
  const top = p.topicId ? topicOf(l, p.topicId) : null
  const note = p.noteId ? noteOf(l, p.noteId) : null
  const add = (extra) => setForm({ type: 'person', treeId: tree.id, ...extra })
  const names = (list) =>
    list.length ? (
      list.map((x, i) => (
        <span key={x.id}>
          {i > 0 && ', '}
          <button type="button" className="lc-link" onClick={() => setView({ ...view, person: x.id })}>
            {x.name}
          </button>
        </span>
      ))
    ) : (
      <span className="lc-fa">—</span>
    )
  return (
    <RailSection title="Selected person" testId="tree-rail-person">
      <div className="tl-detail">
        <h3>{p.name}</h3>
        {p.desc && <p className="lc-prose">{p.desc}</p>}
        <dl className="tl-dl">
          <dt>Parents</dt>
          <dd>{names(ps)}</dd>
          <dt>Partners</dt>
          <dd>{names(pt)}</dd>
          <dt>Children</dt>
          <dd>{names(kids)}</dd>
        </dl>
        {(top || note) && (
          <div className="tl-links">
            {top && (
              <button type="button" className="lc-link" onClick={() => openTopic(top.id)}>
                <span className="lc-code">{topicCode(l, top)}</span> {top.name}
              </button>
            )}
            {note && (
              <button type="button" className="lc-link" onClick={() => openNote(note.id)}>
                <span className="lc-code">{note.code}</span> {note.title}
              </button>
            )}
          </div>
        )}
        <div className="lc-row-btns tl-add-btns">
          {ps.length < MAX_PARENTS && (
            <button type="button" className="lc-btn" onClick={() => add({ children: [p.id] })}>
              ＋ Parent
            </button>
          )}
          <button type="button" className="lc-btn" onClick={() => add({ partners: [p.id] })}>
            ＋ Partner
          </button>
          <button type="button" className="lc-btn" onClick={() => add({ parents: [p.id, ...(pt.length === 1 ? [pt[0].id] : [])] })}>
            ＋ Child
          </button>
        </div>
        <div className="lc-row-btns">
          <button type="button" className="lc-btn" onClick={() => add({ personId: p.id })}>
            Edit
          </button>
          <button type="button" className="lc-link" onClick={() => setView({ ...view, mode: 'focus' })}>
            Focus on {p.name}
          </button>
        </div>
      </div>
    </RailSection>
  )
}

// ---------- Make cards ----------

export function MakeCardsPage({ l, src, narrow, back, openCards, act }) {
  const item = src.kind === 'timeline' ? timelineOf(l, src.id) : treeOf(l, src.id)
  const list = useMemo(() => cardSuggestions(l, src), [l, src])
  const [picked, setPicked] = useState({})
  const [added, setAdded] = useState(0)
  if (!item) return null
  const on = (s) => picked[s.origin] ?? true
  const ready = list.filter(on)
  return (
    <div className="lc-desk" data-testid="timeline-make-cards">
      {narrow ? (
        <button type="button" className="lc-link lc-cr-back" onClick={back}>
          ‹ {item.name}
        </button>
      ) : (
        <div className="lc-crumb">
          <button type="button" className="lc-link" onClick={back}>
            {item.name}
          </button>
          <i>›</i>Make cards
        </div>
      )}
      <div className="lc-ttl">
        <div>
          <h1>Make cards</h1>
          <div className="lc-meta">
            Drafts from <b>{item.name}</b>. Untick any you don’t want; ticked ones go into {subjectOf(l, item.subjectId)?.name}’s deck (or the topic an event or person is linked to). Ones you’ve already made are left out.
          </div>
        </div>
        <div className="lc-ttl-btns">
          <button
            type="button"
            className="lc-btn lc-btn-p"
            disabled={!ready.length}
            onClick={() => {
              act((x) => addCards(x, ready, new Date()).learning)
              setAdded((n) => n + ready.length)
              setPicked({})
            }}
          >
            Add {plural(ready.length, 'card')}
          </button>
        </div>
      </div>
      {added > 0 && (
        <p className="lc-fc-ok" role="status">
          {plural(added, 'card')} added.{' '}
          <button type="button" className="lc-link" onClick={openCards}>
            Go to flashcards
          </button>
        </p>
      )}
      <Panel title="Drafts" right={`${list.length} found`} flush>
        {list.length === 0 ? (
          <p className="lc-empty">Nothing new to turn into cards. {src.kind === 'timeline' ? 'Add events with dates, or eras.' : 'Add parents, partners or children, or a short description.'}</p>
        ) : (
          <div className="lc-tbl-wrap">
            <table className="lc-tbl lc-fc-sug">
              <thead>
                <tr>
                  <th aria-label="Add" />
                  <th>Kind</th>
                  <th>Front</th>
                  <th>Back</th>
                </tr>
              </thead>
              <tbody>
                {list.map((s) => (
                  <tr key={s.origin}>
                    <td>
                      <input type="checkbox" checked={on(s)} onChange={(e) => setPicked((p) => ({ ...p, [s.origin]: e.target.checked }))} aria-label={`Add card: ${s.front}`} />
                    </td>
                    <td className="lc-xs">
                      <b>{s.kind}</b>
                    </td>
                    <td className="lc-fc-cell">{s.front}</td>
                    <td className="lc-fc-cell">{s.back}</td>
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

// ---------- Forms ----------

function SubjectSelect({ l, value, onChange }) {
  return (
    <label className="field">
      <span className="field-label">Subject</span>
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {l.subjects.map((s) => (
          <option key={s.id} value={s.id}>
            {s.code} · {s.name}
          </option>
        ))}
      </select>
    </label>
  )
}

function Actions({ onClose, label, onDelete }) {
  return (
    <div className="modal-actions">
      {onDelete && (
        <button type="button" className="button button-ghost lc-danger tl-del" onClick={onDelete}>
          Delete
        </button>
      )}
      <button type="button" className="button button-ghost" onClick={onClose}>
        Cancel
      </button>
      <button type="submit" className="button button-primary">
        {label}
      </button>
    </div>
  )
}

/** New timeline or tree, or rename one. kind: 'timeline' | 'tree'. */
export function CollectionForm({ l, kind, itemId, subjectId, onClose, act, onSaved }) {
  const item = itemId ? (kind === 'timeline' ? timelineOf(l, itemId) : treeOf(l, itemId)) : null
  const [name, setName] = useState(item?.name ?? '')
  const [sub, setSub] = useState(item?.subjectId ?? subjectId ?? l.subjects[0]?.id ?? '')
  const noun = kind === 'timeline' ? 'timeline' : 'family tree'
  return (
    <Modal title={item ? `Rename ${noun}` : `New ${noun}`} onClose={onClose} width={480}>
      <form
        className="form"
        data-testid={`learning-${kind}-form`}
        onSubmit={(e) => {
          e.preventDefault()
          if (!name.trim()) return
          let id = null
          act((x) => {
            const r = (kind === 'timeline' ? saveTimeline : saveTree)(x, { id: item?.id, name, subjectId: sub }, new Date())
            id = r.id
            return r.learning
          })
          onClose()
          if (!item && id) onSaved(id)
        }}
      >
        <label className="field">
          <span className="field-label">Name</span>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder={kind === 'timeline' ? 'e.g. Kingdoms of the Nile' : 'e.g. The Olympians'} autoFocus required />
        </label>
        {l.subjects.length > 0 && <SubjectSelect l={l} value={sub} onChange={setSub} />}
        <Actions onClose={onClose} label={item ? 'Save' : 'Create'} />
      </form>
    </Modal>
  )
}

/** A year box with a BCE / CE choice. Holds { text, bce }. */
function YearInput({ label, value, onChange, optional }) {
  return (
    <div className="field tl-year">
      <span className="field-label">{label}</span>
      <div className="tl-year-row">
        <input inputMode="numeric" value={value.text} onChange={(e) => onChange({ ...value, text: e.target.value })} placeholder={optional ? 'optional' : 'e.g. 490'} aria-label={label} />
        <select value={value.bce ? 'bce' : 'ce'} onChange={(e) => onChange({ ...value, bce: e.target.value === 'bce' })} aria-label={`${label} era`}>
          <option value="bce">BCE</option>
          <option value="ce">CE</option>
        </select>
      </div>
    </div>
  )
}

const toBox = (y, fallbackBce = true) => (y === null || y === undefined ? { text: '', bce: fallbackBce } : { text: String(Math.abs(y)), bce: y < 0 })
const fromBox = (b) => {
  const t = b.text.replace(/[,\s]/g, '')
  if (!t) return null
  const n = cleanYear(t)
  return n === null ? NaN : b.bce ? -Math.abs(n) : Math.abs(n)
}

function TopicNoteFields({ l, subjectId, topicId, noteId, set }) {
  const topics = syllabus(l, subjectId)
  const notes = (l.notes ?? []).filter((n) => n.subjectId === subjectId)
  return (
    <div className="field-row">
      <label className="field">
        <span className="field-label">Linked topic</span>
        <select value={topicId ?? ''} onChange={(e) => set({ topicId: e.target.value || null })}>
          <option value="">— none —</option>
          {topics.map((t) => (
            <option key={t.id} value={t.id}>
              {topicCode(l, t)} {t.name}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        <span className="field-label">Linked note</span>
        <select value={noteId ?? ''} onChange={(e) => set({ noteId: e.target.value || null })}>
          <option value="">— none —</option>
          {notes.map((n) => (
            <option key={n.id} value={n.id}>
              {n.code} {n.title}
            </option>
          ))}
        </select>
      </label>
    </div>
  )
}

export function EventForm({ l, timelineId, eventId, onClose, act, setConfirm, onSaved }) {
  const tl = timelineOf(l, timelineId)
  const ev = eventId ? eventOf(tl, eventId) : null
  const lastBce = sortedEvents(tl).at(-1)?.year < 0 || (!tl.events.length && (tl.eras[0]?.start ?? -1) < 0)
  const [f, setF] = useState(() => ({ title: ev?.title ?? '', approx: ev?.approx ?? false, eraId: ev?.eraId ?? '', topicId: ev?.topicId ?? null, noteId: ev?.noteId ?? null, summary: ev?.summary ?? '' }))
  const [start, setStart] = useState(() => toBox(ev?.year, lastBce))
  const [end, setEnd] = useState(() => toBox(ev?.endYear, ev ? ev.year < 0 : lastBce))
  const [err, setErr] = useState('')
  const set = (p) => setF((x) => ({ ...x, ...p }))
  const sub = subjectOf(l, tl.subjectId)
  return (
    <Modal title={ev ? `Edit ${ev.title}` : 'Add event'} onClose={onClose} width={580}>
      <form
        className="form"
        data-testid="learning-event-form"
        onSubmit={(e) => {
          e.preventDefault()
          const full = { ...f, id: ev?.id, year: fromBox(start), endYear: fromBox(end), eraId: f.eraId || null }
          const problem = eventProblem({ ...full, year: Number.isNaN(full.year) ? '' : full.year, endYear: Number.isNaN(full.endYear) ? 'x' : full.endYear })
          if (problem) return setErr(problem)
          let id = null
          act((x) => {
            const r = saveEvent(x, tl.id, full)
            id = r.id
            return r.learning
          })
          onClose()
          if (id) onSaved?.(id)
        }}
      >
        <label className="field">
          <span className="field-label">Event</span>
          <input value={f.title} onChange={(e) => set({ title: e.target.value })} placeholder="e.g. Battle of Marathon" autoFocus required />
        </label>
        <div className="field-row">
          <YearInput label="Year" value={start} onChange={setStart} />
          <YearInput label="End year" value={end} onChange={setEnd} optional />
        </div>
        <label className="check">
          <input type="checkbox" checked={f.approx} onChange={(e) => set({ approx: e.target.checked })} /> About this year (shown as “c.”)
        </label>
        <label className="field">
          <span className="field-label">Era</span>
          <select value={f.eraId} onChange={(e) => set({ eraId: e.target.value })}>
            <option value="">— whichever era covers the year —</option>
            {tl.eras.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name} ({rangeLabel({ year: x.start, endYear: x.end })})
              </option>
            ))}
          </select>
        </label>
        {sub && <TopicNoteFields l={l} subjectId={sub.id} topicId={f.topicId} noteId={f.noteId} set={set} />}
        <label className="field">
          <span className="field-label">Summary (optional)</span>
          <textarea rows={3} value={f.summary} onChange={(e) => set({ summary: e.target.value })} placeholder="What happened and why it matters" />
        </label>
        {err && (
          <p className="field-error" role="alert">
            {err}
          </p>
        )}
        <Actions
          onClose={onClose}
          label={ev ? 'Save' : 'Add event'}
          onDelete={
            ev &&
            (() =>
              setConfirm({
                title: `Delete ${ev.title}?`,
                message: 'This removes the event from the timeline. Flashcards made from it are kept.',
                run: () => {
                  act((x) => removeEvent(x, tl.id, ev.id))
                  onClose()
                },
              }))
          }
        />
      </form>
    </Modal>
  )
}

export function EraForm({ l, timelineId, eraId, onClose, act, setConfirm }) {
  const tl = timelineOf(l, timelineId)
  const era = eraId ? eraOf(tl, eraId) : null
  const guessBce = (tl.eras[0]?.start ?? tl.events[0]?.year ?? -1) < 0
  const [name, setName] = useState(era?.name ?? '')
  const [color, setColor] = useState(era?.color ?? ERA_COLORS[tl.eras.length % ERA_COLORS.length])
  const [start, setStart] = useState(() => toBox(era?.start, guessBce))
  const [end, setEnd] = useState(() => toBox(era?.end, guessBce))
  const [err, setErr] = useState('')
  return (
    <Modal title={era ? `Edit ${era.name}` : 'Add era'} onClose={onClose} width={520}>
      <form
        className="form"
        data-testid="learning-era-form"
        onSubmit={(e) => {
          e.preventDefault()
          const s = fromBox(start)
          const en = fromBox(end)
          const f = { id: era?.id, name, color, start: Number.isNaN(s) ? null : s, end: Number.isNaN(en) ? null : en }
          const problem = eraProblem(f)
          if (problem) return setErr(problem)
          act((x) => saveEra(x, tl.id, f).learning)
          onClose()
        }}
      >
        <label className="field">
          <span className="field-label">Era</span>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. New Kingdom" autoFocus required />
        </label>
        <div className="field-row">
          <YearInput label="From" value={start} onChange={setStart} />
          <YearInput label="To" value={end} onChange={setEnd} />
        </div>
        <div className="field">
          <span className="field-label">Colour</span>
          <div className="tl-colors" role="radiogroup" aria-label="Era colour">
            {ERA_COLORS.map((c) => (
              <button key={c} type="button" role="radio" aria-checked={color === c} className={`tl-color ${color === c ? 'is-on' : ''}`} style={{ '--era': c }} onClick={() => setColor(c)} aria-label={`Colour ${ERA_COLORS.indexOf(c) + 1}`} />
            ))}
          </div>
        </div>
        {err && (
          <p className="field-error" role="alert">
            {err}
          </p>
        )}
        <Actions
          onClose={onClose}
          label={era ? 'Save' : 'Add era'}
          onDelete={
            era &&
            (() =>
              setConfirm({
                title: `Delete ${era.name}?`,
                message: 'The era’s band is removed. Its events stay on the timeline.',
                run: () => {
                  act((x) => removeEra(x, tl.id, era.id))
                  onClose()
                },
              }))
          }
        />
      </form>
    </Modal>
  )
}

/** Add or edit a person. Prefills: parents (adding a child), partners (adding a partner), children (adding a parent). */
export function PersonForm({ l, treeId, personId, parents, partners, children, onClose, act, setConfirm, onSaved }) {
  const tree = treeOf(l, treeId)
  const p = personId ? personOf(tree, personId) : null
  const [f, setF] = useState(() => ({
    name: p?.name ?? '',
    desc: p?.desc ?? '',
    parents: [...(p?.parents ?? parents ?? []), '', ''].slice(0, MAX_PARENTS),
    partners: p?.partners ?? partners ?? [],
    children: children ?? [],
    topicId: p?.topicId ?? null,
    noteId: p?.noteId ?? null,
  }))
  const [err, setErr] = useState('')
  const set = (x) => setF((y) => ({ ...y, ...x }))
  const choices = parentChoices(tree, p?.id)
  const others = tree.people.filter((x) => x.id !== p?.id)
  const childNames = f.children.map((c) => personOf(tree, c)?.name).filter(Boolean)
  const title = p ? `Edit ${p.name}` : childNames.length ? `Add a parent of ${childNames.join(', ')}` : f.partners.length && !parents ? `Add a partner of ${personOf(tree, f.partners[0])?.name}` : 'Add person'
  return (
    <Modal title={title} onClose={onClose} width={560}>
      <form
        className="form"
        data-testid="learning-person-form"
        onSubmit={(e) => {
          e.preventDefault()
          const full = { ...f, id: p?.id, parents: f.parents.filter(Boolean) }
          const problem = personProblem(tree, full)
          if (problem) return setErr(problem)
          let id = null
          act((x) => {
            const r = savePerson(x, tree.id, full)
            id = r.id
            return r.learning
          })
          onClose()
          if (id) onSaved?.(id)
        }}
      >
        <label className="field">
          <span className="field-label">Name</span>
          <input value={f.name} onChange={(e) => set({ name: e.target.value })} placeholder="e.g. Kronos" autoFocus required />
        </label>
        <label className="field">
          <span className="field-label">Short description (optional)</span>
          <input value={f.desc} onChange={(e) => set({ desc: e.target.value })} placeholder="e.g. Titan of time, father of the Olympians" />
        </label>
        <div className="field-row">
          {[0, 1].map((i) => (
            <label key={i} className="field">
              <span className="field-label">Parent {i + 1}</span>
              <select value={f.parents[i]} onChange={(e) => set({ parents: f.parents.map((x, j) => (j === i ? e.target.value : x)) })}>
                <option value="">— none —</option>
                {choices
                  .filter((c) => c.id === f.parents[i] || !f.parents.includes(c.id))
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
              </select>
            </label>
          ))}
        </div>
        {others.length > 0 && (
          <fieldset className="field tl-partners">
            <legend className="field-label">Partners</legend>
            <div className="tl-partner-list">
              {others.map((o) => (
                <label key={o.id} className="check">
                  <input type="checkbox" checked={f.partners.includes(o.id)} onChange={(e) => set({ partners: e.target.checked ? [...f.partners, o.id] : f.partners.filter((x) => x !== o.id) })} /> {o.name}
                </label>
              ))}
            </div>
          </fieldset>
        )}
        <TopicNoteFields l={l} subjectId={tree.subjectId} topicId={f.topicId} noteId={f.noteId} set={set} />
        {err && (
          <p className="field-error" role="alert">
            {err}
          </p>
        )}
        <Actions
          onClose={onClose}
          label={p ? 'Save' : 'Add person'}
          onDelete={
            p &&
            (() =>
              setConfirm({
                title: `Delete ${p.name}?`,
                message: 'They are removed from the tree; anyone linked to them just loses that link.',
                run: () => {
                  act((x) => removePerson(x, tree.id, p.id))
                  onClose()
                },
              }))
          }
        />
      </form>
    </Modal>
  )
}

