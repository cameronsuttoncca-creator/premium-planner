// The Learning center's courses (Step 117): your own syllabus of ordered modules, each a checklist of
// readings, notes, a deck and an exam, shown as a printed-style syllabus (design CR1).
import { useState } from 'react'
import { Modal } from './Modal'
import { Panel, RailSection } from './LearningParts'
import { shortDate, longDate } from './learningFormat'
import { subjectOf, categoryOf, topicCode, formatMinutes } from '../lib/learning'
import { citation } from '../lib/learningLibrary'
import { ITEM_KINDS, ITEM_LABELS, DEFAULT_PASS, courseOf, courseSummary, courseProblem, saveCourse, removeCourse, toggleItem } from '../lib/courses'
import { scoreItemInfo } from '../lib/scores'
import { todayKey } from '../lib/dates'

const STATUS_TEXT = { on: 'On schedule', behind: 'Behind', finished: 'Finished', 'not-started': 'Not started', empty: 'No modules yet' }

function statusLine(s) {
  if (s.status === 'behind') return `${s.behind} day${s.behind === 1 ? '' : 's'} behind`
  return STATUS_TEXT[s.status]
}
const statusClass = (s) => (s.status === 'behind' ? 'lc-ex-bad' : s.status === 'on' || s.status === 'finished' ? 'lc-ex-ok' : 'lc-fa')

// ---------- All courses ----------

export function CoursesPage({ l, now, narrow, openDesk, openCourse, setForm }) {
  const courses = l.courses ?? []
  return (
    <div className="lc-desk" data-testid="learning-courses">
      {!narrow && (
        <div className="lc-crumb">
          <button type="button" className="lc-link" onClick={openDesk}>
            Learning
          </button>
          <i>›</i>Courses
        </div>
      )}
      <div className="lc-ttl">
        <div>
          <h1>Courses</h1>
          <div className="lc-meta">
            {courses.length ? `${courses.length} course${courses.length === 1 ? '' : 's'} · your own syllabus of modules, each a checklist from your library` : 'Build your own syllabus from your library: modules in order, each a checklist of readings, notes, a deck and an exam.'}
          </div>
        </div>
        <div className="lc-ttl-btns">
          <button type="button" className="lc-btn lc-btn-p" onClick={() => setForm({ type: 'course' })}>
            ＋ New course
          </button>
        </div>
      </div>
      {courses.length === 0 ? (
        <p className="lc-fa lc-cr-empty">No courses yet. A course follows one subject; add your textbooks, notes, flashcards and saved exams first, then pick them for each module.</p>
      ) : (
        <div className="lc-cr-cards">
          {courses.map((c) => {
            const s = courseSummary(l, c, now)
            const sub = subjectOf(l, c.subjectId)
            return (
              <button key={c.id} type="button" className="lc-cr-card" style={{ '--c': categoryOf(l, sub?.categoryId)?.color }} onClick={() => openCourse(c.id)} data-testid="learning-course-card">
                <span className="lc-cr-card-top">
                  <b>{c.name}</b>
                  <span className={statusClass(s)}>{statusLine(s)}</span>
                </span>
                <span className="lc-fa lc-xs">
                  {sub?.name} · {c.modules.length} module{c.modules.length === 1 ? '' : 's'}
                </span>
                <span className="lc-cr-bar" aria-hidden="true">
                  <i style={{ width: `${s.pct}%` }} />
                </span>
                <span className="lc-fa lc-xs">
                  {s.pct}% · {s.current ? `Module ${s.current.n}${s.current.m.target ? ` · due ${shortDate(s.current.m.target)}` : ''}` : s.finished ? 'all modules done' : 'add modules to start'}
                </span>
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

// ---------- One course: the syllabus ----------

export function ItemRow({ course, row, x, onOpenItem, onLogScore, act }) {
  const { it, p } = x
  const half = !p.done && p.part > 0
  const canTick = it.kind !== 'exam'
  return (
    <div className="lc-cr-it">
      <button
        type="button"
        className={`lc-cr-ck ${p.done ? 'is-on' : half ? 'is-half' : ''}`}
        disabled={!canTick || p.auto}
        onClick={() => act((y) => toggleItem(y, course.id, row.m.id, it.id))}
        aria-label={`${p.done ? 'Done' : 'Not done'}: ${p.name}`}
        aria-pressed={p.done}
        title={p.auto ? 'Ticked from your library' : canTick ? 'Tick by hand' : `Ticks itself at ${course.passMark}%`}
      />
      <span className="lc-cr-k">{ITEM_LABELS[it.kind]}</span>
      <button type="button" className="lc-cr-nm lc-link" onClick={() => onOpenItem(it)} disabled={it.kind === 'other' || it.kind === 'score' || p.missing}>
        {p.name}
      </button>
      <span className={`lc-cr-r ${(it.kind === 'exam' || p.scored) && p.best != null && !p.done ? 'lc-ex-bad' : ''}`}>{p.missing ? 'removed from library' : p.text}</span>
      {scoreItemInfo(it) && onLogScore && (
        <button type="button" className="lc-btn lc-btn-gd lc-cr-log" onClick={() => onLogScore(it)} data-testid="learning-log-score">
          Log score
        </button>
      )}
    </div>
  )
}

export function CourseView({ l, courseId, now, narrow, openDesk, openCourses, onOpenItem, setForm, setConfirm, act }) {
  const [showAll, setShowAll] = useState(false)
  const c = courseOf(l, courseId)
  if (!c) return null
  const s = courseSummary(l, c, now)
  const sub = subjectOf(l, c.subjectId)
  const cur = s.current
  // On a phone: finished modules fold into one line; the current one and the next three show.
  const curIdx = cur ? s.rows.indexOf(cur) : s.rows.length
  const shownRows = !narrow || showAll || !cur ? s.rows : s.rows.slice(curIdx, curIdx + 4)
  const hiddenCount = s.rows.length - shownRows.length
  return (
    <div className="lc-desk lc-cr" data-testid="learning-course">
      {narrow && (
        <button type="button" className="lc-link lc-cr-back" onClick={openCourses}>
          ‹ {sub?.name ?? 'Subject'}
        </button>
      )}
      {!narrow && (
        <div className="lc-crumb">
          <button type="button" className="lc-link" onClick={openDesk}>
            Subjects
          </button>
          <i>›</i>
          <button type="button" className="lc-link" onClick={openCourses}>
            {sub?.name}
          </button>
          <i>›</i>
          Study plan
        </div>
      )}
      <div className="lc-ttl">
        <div>
          <h1>{c.name}</h1>
          <div className="lc-meta">
            Your own syllabus from <b>{sub?.name}</b> · {c.modules.length} module{c.modules.length === 1 ? '' : 's'}
            {s.from && ` · started ${shortDate(s.from)}`}
            {s.end && ` · ends ${shortDate(s.end)}`}
          </div>
        </div>
        <div className="lc-ttl-btns">
          <button type="button" className="lc-btn" onClick={() => setForm({ type: 'course', courseId: c.id })}>
            Edit course
          </button>
          {cur && !narrow && <ContinueButton cur={cur} onOpenItem={onOpenItem} />}
        </div>
      </div>

      <div className="lc-strip" data-testid="learning-course-strip">
        <div>
          <b>{cur ? `${cur.n} of ${c.modules.length}` : s.finished ? 'All done' : '—'}</b>
          <span>current module</span>
        </div>
        <div>
          <b>{s.pct}%</b>
          <span>
            items done ({s.itemsDone} of {s.itemsTotal})
          </span>
        </div>
        <div>
          <b className={statusClass(s)}>{statusLine(s)}</b>
          <span>{cur?.m.target ? `module ${cur.n} due ${shortDate(cur.m.target)}` : 'no target date'}</span>
        </div>
        {!narrow && (
          <div>
            <b>{formatMinutes(s.minutes)}</b>
            <span>studied in {sub?.name}</span>
          </div>
        )}
        <div>
          <b>{s.avgExam == null ? '—' : `${s.avgExam}%`}</b>
          <span>average exam score</span>
        </div>
      </div>

      {narrow && cur && <ContinueButton cur={cur} onOpenItem={onOpenItem} block />}

      <Panel title="Syllabus" right={`${c.modules.length} modules · pass mark ${c.passMark}%`} flush testId="learning-syllabus">
        {s.rows.length === 0 && <p className="lc-fa lc-pn-b">No modules yet. Use Edit course to add them.</p>}
        {narrow && !showAll && s.modulesDone > 0 && cur && <p className="lc-cr-fold lc-fa lc-xs">✓ {s.modulesDone} module{s.modulesDone === 1 ? '' : 's'} done</p>}
        {shownRows.map((r) => {
          const isCur = cur && r.m.id === cur.m.id
          return (
            <div key={r.m.id} className={`lc-cr-mod ${r.done ? 'is-done' : ''} ${isCur ? 'is-cur' : ''}`} data-testid="learning-module">
              <div className="lc-cr-n">{r.done ? '✓' : r.n}</div>
              <div className="lc-cr-body">
                <h4>{r.m.title}</h4>
                {!isCur && (
                  <div className="lc-fa lc-xs">
                    {r.items.length ? r.items.map((x) => ((x.it.kind === 'exam' || x.p.scored) && x.p.best != null ? `${x.it.kind === 'exam' ? 'exam' : 'score'} ${x.p.best}%` : ITEM_LABELS[x.it.kind].toLowerCase())).join(' · ') : 'no items yet'}
                    {!r.done && r.doneCount > 0 && ` · ${r.doneCount} of ${r.items.length} done`}
                  </div>
                )}
                {isCur && (
                  <div className="lc-cr-its">
                    {r.items.length === 0 && <p className="lc-fa lc-xs">No items yet. Use Edit course to add them.</p>}
                    {r.items.map((x) => (
                      <ItemRow key={x.it.id} course={c} row={r} x={x} onOpenItem={onOpenItem} onLogScore={(it) => setForm({ type: 'score', courseId: c.id, moduleId: r.m.id, itemId: it.id })} act={act} />
                    ))}
                  </div>
                )}
              </div>
              <div className="lc-cr-due">
                {r.done ? <b className="lc-ex-ok">Done</b> : r.m.target ? <b>Target {shortDate(r.m.target)}</b> : <b className="lc-fa">No target</b>}
                <span className="lc-fa">
                  {r.done ? (r.m.target ? `target ${shortDate(r.m.target)}` : '') : isCur ? `${r.doneCount} of ${r.items.length}${r.m.target ? ` · ${dayWord(r.m.target, now)}` : ''}` : ''}
                </span>
              </div>
            </div>
          )
        })}
        {narrow && hiddenCount > 0 && (
          <button type="button" className="lc-link lc-cr-more" onClick={() => setShowAll(true)}>
            Show all {s.rows.length} modules
          </button>
        )}
      </Panel>
      {narrow && <CourseRail l={l} course={c} now={now} onOpenItem={onOpenItem} compact />}
      <div className="lc-cr-foot">
        <button
          type="button"
          className="lc-link lc-danger"
          onClick={() =>
            setConfirm({
              title: 'Delete this course?',
              message: `“${c.name}” and its modules will be removed. Your textbooks, notes, cards and exams stay in your library.`,
              run: () => {
                act((x) => removeCourse(x, c.id))
                openCourses()
              },
            })
          }
        >
          Delete course
        </button>
      </div>
    </div>
  )
}

function dayWord(target, now) {
  const today = todayKey(now)
  const ms = new Date(`${target}T12:00:00`) - new Date(`${today}T12:00:00`)
  const d = Math.round(ms / 86400000)
  if (d === 0) return 'due today'
  return d > 0 ? `${d} day${d === 1 ? '' : 's'} left` : `${-d} day${d === -1 ? '' : 's'} late`
}

/** The first item in the current module that isn't done. */
const nextItem = (cur) => cur?.items.find((x) => !x.p.done && x.it.kind !== 'other' && !x.p.missing) ?? null

function ContinueButton({ cur, onOpenItem, block }) {
  const nx = nextItem(cur)
  if (!nx) return null
  return (
    <button type="button" className={`lc-btn lc-cr-go ${block ? 'lc-cr-go-block' : ''}`} onClick={() => onOpenItem(nx.it)} data-testid="learning-course-continue">
      Continue: {cur.m.title} →
    </button>
  )
}

const VERB = { reading: 'Read', notes: 'Write up', deck: 'Review', exam: 'Take' }

export function CourseRail({ l, course: c, now, onOpenItem, compact }) {
  const s = courseSummary(l, c, now)
  const cur = s.current
  const nx = nextItem(cur)
  const est = s.estimate
  const sub = subjectOf(l, c.subjectId)
  return (
    <>
      <RailSection title="Up next" testId="learning-course-next">
        {!cur ? (
          <p className="lc-xs lc-fa">{s.finished ? 'Every module is done. Well done!' : 'Add modules and items with Edit course.'}</p>
        ) : nx ? (
          <>
            <p className="lc-sm">
              {VERB[nx.it.kind]} <b>{nx.p.name}</b>
              {nx.it.kind === 'exam' ? ` — it ticks at ${c.passMark}%.` : nx.it.kind === 'deck' ? ' until 90% is known.' : '.'}
            </p>
            {!compact && <ContinueButton cur={cur} onOpenItem={onOpenItem} block />}
          </>
        ) : (
          <p className="lc-sm">Tick the remaining items in module {cur.n} by hand when they’re done.</p>
        )}
      </RailSection>
      {cur && (
        <RailSection title="Schedule" testId="learning-course-schedule">
          {cur.m.target ? (
            <p className="lc-sm">
              Module {cur.n} is due <b>{shortDate(cur.m.target)}</b>.{' '}
              {est ? (
                <>
                  At your pace (about {est.perWeek} item{est.perWeek === 1 ? '' : 's'} a week) you’ll finish it around <b>{shortDate(est.moduleBy)}</b>
                  {est.early != null && (est.early >= 0 ? ', on time.' : `, ${-est.early} day${est.early === -1 ? '' : 's'} late.`)}
                </>
              ) : (
                'Tick a few items and an estimate appears here.'
              )}
            </p>
          ) : (
            <p className="lc-sm">{est ? <>At your pace you’ll finish this module around <b>{shortDate(est.moduleBy)}</b>.</> : 'Give modules target dates to see if you’re on schedule.'}</p>
          )}
          {est && s.rows.every((r) => r.items.length) && (
            <p className="lc-xs lc-fa">
              Whole course around {longDate(est.courseBy)}
              {s.end ? ` · planned ${longDate(s.end)}` : ''}
            </p>
          )}
        </RailSection>
      )}
      <RailSection title="About this course">
        <p className="lc-sm lc-fa">
          {c.goal ? `Goal: ${c.goal}. ` : ''}Pass mark {c.passMark}%. Built from {sub?.name}.
        </p>
      </RailSection>
    </>
  )
}

// ---------- Building a course ----------

const blankModule = () => ({ key: Math.random().toString(36).slice(2), title: '', target: '', items: [] })
const blankItem = (kind) => ({ key: Math.random().toString(36).slice(2), kind, sourceId: '', fromPage: '', toPage: '', noteId: '', topicId: '', examId: '', label: '' })

export function CourseForm({ l, courseId, subjectId, onClose, onSaved, act }) {
  const c = courseOf(l, courseId)
  const [f, setF] = useState(() =>
    c
      ? {
          ...c,
          startDate: c.startDate ?? '',
          modules: c.modules.map((m) => ({ ...m, key: m.id, target: m.target ?? '', items: m.items.map((it) => ({ ...blankItem(it.kind), ...it, key: it.id, fromPage: it.fromPage ?? '', toPage: it.toPage ?? '', sourceId: it.sourceId ?? '', noteId: it.noteId ?? '', topicId: it.topicId ?? '', examId: it.examId ?? '', scoreKind: it.scoreKind ?? 'chapter', total: it.total ?? '' })) })),
        }
      : { name: '', subjectId: subjectId ?? l.subjects[0]?.id ?? '', goal: '', startDate: todayKey(new Date()), passMark: DEFAULT_PASS, modules: [blankModule()] },
  )
  const [tried, setTried] = useState(false)
  const set = (p) => setF((x) => ({ ...x, ...p }))
  const setMod = (key, p) => setF((x) => ({ ...x, modules: x.modules.map((m) => (m.key === key ? { ...m, ...p } : m)) }))
  const setItem = (mk, ik, p) => setF((x) => ({ ...x, modules: x.modules.map((m) => (m.key !== mk ? m : { ...m, items: m.items.map((it) => (it.key === ik ? { ...it, ...p } : it)) })) }))
  const move = (key, d) =>
    setF((x) => {
      const i = x.modules.findIndex((m) => m.key === key)
      const j = i + d
      if (j < 0 || j >= x.modules.length) return x
      const mods = [...x.modules]
      ;[mods[i], mods[j]] = [mods[j], mods[i]]
      return { ...x, modules: mods }
    })
  const problem = courseProblem(f)
  const sources = (l.sources ?? []).filter((x) => !f.subjectId || x.subjectIds?.includes(f.subjectId))
  const allSources = sources.length ? sources : l.sources ?? []
  const notes = (l.notes ?? []).filter((n) => n.subjectId === f.subjectId)
  const topics = l.topics.filter((t) => t.subjectId === f.subjectId && !t.parentId).sort((a, b) => a.num - b.num)
  const exams = l.exams ?? []
  const allTopics = l.topics.filter((t) => t.subjectId === f.subjectId).sort((a, b) => topicCode(l, a).localeCompare(topicCode(l, b)))
  const save = () => {
    setTried(true)
    if (problem) return
    const clean = {
      ...f,
      id: c?.id,
      modules: f.modules.map((m) => ({
        id: c && c.modules.some((x) => x.id === m.key) ? m.key : undefined,
        title: m.title,
        target: m.target,
        items: m.items.map((it) => ({
          id: it.id,
          kind: it.kind,
          label: it.label,
          done: it.done === true,
          ...(it.kind === 'reading' ? { sourceId: it.sourceId || null, fromPage: it.fromPage === '' ? null : Number(it.fromPage), toPage: it.toPage === '' ? null : Number(it.toPage) } : {}),
          ...(it.kind === 'notes' ? { noteId: it.noteId || null } : {}),
          ...(it.kind === 'deck' ? { topicId: it.topicId || null } : {}),
          ...(it.kind === 'exam' ? { examId: it.examId || null } : {}),
          ...(it.kind === 'score' ? { topicId: it.topicId || null, scoreKind: it.scoreKind === 'full' ? 'full' : 'chapter', total: it.total === '' || it.total == null ? null : Number(it.total) } : {}),
        })),
      })),
    }
    let id = null
    act((x) => {
      const r = saveCourse(x, clean, new Date())
      id = r.id
      return r.learning
    })
    onClose()
    if (!c && id) onSaved?.(id)
  }
  return (
    <Modal title={c ? `Edit ${c.name}` : 'New course'} onClose={onClose} width={760}>
      <form
        className="form lc-cr-form"
        data-testid="learning-course-form"
        onSubmit={(e) => {
          e.preventDefault()
          save()
        }}
      >
        <div className="lc-cr-f2">
          <label className="field">
            <span className="field-label">Course name</span>
            <input type="text" value={f.name} onChange={(e) => set({ name: e.target.value })} autoFocus aria-label="Course name" />
          </label>
          <label className="field">
            <span className="field-label">Subject</span>
            <select value={f.subjectId} onChange={(e) => set({ subjectId: e.target.value })} aria-label="Subject">
              {l.subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="field">
          <span className="field-label">Goal (optional)</span>
          <input type="text" value={f.goal} onChange={(e) => set({ goal: e.target.value })} placeholder="e.g. be ready for the next course" aria-label="Goal" />
        </label>
        <div className="lc-cr-f2">
          <label className="field">
            <span className="field-label">Start date</span>
            <input type="date" value={f.startDate} onChange={(e) => set({ startDate: e.target.value })} aria-label="Start date" />
          </label>
          <label className="field">
            <span className="field-label">Pass mark (%)</span>
            <input type="number" min="1" max="100" value={f.passMark} onChange={(e) => set({ passMark: e.target.value })} aria-label="Pass mark" />
          </label>
        </div>

        <h3 className="lc-lab lc-cr-fh">Modules, in order</h3>
        {f.modules.map((m, i) => (
          <fieldset key={m.key} className="lc-cr-fmod" data-testid="learning-course-form-module">
            <legend className="lc-lab">Module {i + 1}</legend>
            <div className="lc-cr-f2 lc-cr-f2-wide">
              <label className="field">
                <span className="field-label">Title</span>
                <input type="text" value={m.title} onChange={(e) => setMod(m.key, { title: e.target.value })} aria-label={`Module ${i + 1} title`} />
              </label>
              <label className="field">
                <span className="field-label">Target date (optional)</span>
                <input type="date" value={m.target} onChange={(e) => setMod(m.key, { target: e.target.value })} aria-label={`Module ${i + 1} target date`} />
              </label>
            </div>
            {m.items.map((it) => (
              <div key={it.key} className="lc-cr-fit">
                <span className="lc-cr-k">{ITEM_LABELS[it.kind]}</span>
                {it.kind === 'reading' && (
                  <>
                    <select value={it.sourceId} onChange={(e) => setItem(m.key, it.key, { sourceId: e.target.value })} aria-label="Book or source">
                      <option value="">Pick a book or source…</option>
                      {allSources.map((x) => (
                        <option key={x.id} value={x.id}>
                          {citation(x).title}
                        </option>
                      ))}
                    </select>
                    <input type="number" min="0" placeholder="from p." value={it.fromPage} onChange={(e) => setItem(m.key, it.key, { fromPage: e.target.value })} aria-label="From page" className="lc-cr-pg" />
                    <input type="number" min="0" placeholder="to p." value={it.toPage} onChange={(e) => setItem(m.key, it.key, { toPage: e.target.value })} aria-label="To page" className="lc-cr-pg" />
                  </>
                )}
                {it.kind === 'notes' && (
                  <select value={it.noteId} onChange={(e) => setItem(m.key, it.key, { noteId: e.target.value })} aria-label="Note">
                    <option value="">Pick a note…</option>
                    {notes.map((n) => (
                      <option key={n.id} value={n.id}>
                        {n.title || 'Untitled note'}
                      </option>
                    ))}
                  </select>
                )}
                {it.kind === 'deck' && (
                  <select value={it.topicId} onChange={(e) => setItem(m.key, it.key, { topicId: e.target.value })} aria-label="Deck">
                    <option value="">Whole subject deck</option>
                    {topics.map((t) => (
                      <option key={t.id} value={t.id}>
                        {topicCode(l, t)} {t.name}
                      </option>
                    ))}
                  </select>
                )}
                {it.kind === 'exam' && (
                  <select value={it.examId} onChange={(e) => setItem(m.key, it.key, { examId: e.target.value })} aria-label="Saved exam">
                    <option value="">Pick a saved exam…</option>
                    {exams.map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.name}
                      </option>
                    ))}
                  </select>
                )}
                {it.kind === 'score' && (
                  <>
                    <input type="text" value={it.label} placeholder="e.g. Book's 40 practice questions" onChange={(e) => setItem(m.key, it.key, { label: e.target.value })} aria-label="Score item" />
                    <select value={it.scoreKind ?? 'chapter'} onChange={(e) => setItem(m.key, it.key, { scoreKind: e.target.value })} aria-label="Kind of score">
                      <option value="chapter">Chapter set</option>
                      <option value="full">Full test</option>
                    </select>
                    {it.scoreKind !== 'full' && (
                      <>
                        <select value={it.topicId ?? ''} onChange={(e) => setItem(m.key, it.key, { topicId: e.target.value })} aria-label="Topic of the score">
                          <option value="">Topic…</option>
                          {allTopics.map((t) => (
                            <option key={t.id} value={t.id}>
                              {topicCode(l, t)} {t.name}
                            </option>
                          ))}
                        </select>
                        <input type="number" min="1" placeholder="Qs" value={it.total ?? ''} onChange={(e) => setItem(m.key, it.key, { total: e.target.value })} aria-label="Number of questions" className="lc-cr-pg" />
                      </>
                    )}
                  </>
                )}
                {it.kind === 'other' && <input type="text" value={it.label} placeholder="e.g. Watch the lecture" onChange={(e) => setItem(m.key, it.key, { label: e.target.value })} aria-label="Item" />}
                <button type="button" className="lc-link lc-danger" onClick={() => setMod(m.key, { items: m.items.filter((x) => x.key !== it.key) })} aria-label={`Remove ${ITEM_LABELS[it.kind]} item`}>
                  ✕
                </button>
              </div>
            ))}
            <div className="lc-cr-fadd">
              {ITEM_KINDS.map((k) => (
                <button key={k} type="button" className="lc-btn" onClick={() => setMod(m.key, { items: [...m.items, blankItem(k)] })}>
                  ＋ {ITEM_LABELS[k]}
                </button>
              ))}
              <span className="lc-cr-fmv">
                <button type="button" className="lc-link" disabled={i === 0} onClick={() => move(m.key, -1)} aria-label={`Move module ${i + 1} up`}>
                  ↑
                </button>
                <button type="button" className="lc-link" disabled={i === f.modules.length - 1} onClick={() => move(m.key, 1)} aria-label={`Move module ${i + 1} down`}>
                  ↓
                </button>
                <button type="button" className="lc-link lc-danger" onClick={() => set({ modules: f.modules.filter((x) => x.key !== m.key) })}>
                  Remove module
                </button>
              </span>
            </div>
          </fieldset>
        ))}
        <button type="button" className="lc-btn" onClick={() => set({ modules: [...f.modules, blankModule()] })}>
          ＋ Module
        </button>
        <p className="lc-xs lc-fa">Readings tick when you log reading to their last page, notes when they have writing, decks at 90% known and exams at your pass mark. Anything else you tick by hand.</p>
        {tried && problem && (
          <p className="field-error" role="alert">
            {problem}
          </p>
        )}
        <div className="modal-actions">
          <button type="button" className="button button-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="button button-primary">
            {c ? 'Save course' : 'Add course'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
