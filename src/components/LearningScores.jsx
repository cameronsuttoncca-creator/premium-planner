// The Learning center's Scores tab (Step 147, design SC1): your goal for each topic, every score you
// logged (book, outside and the app's own exams) and what to review next; official results and the jobs
// you want on the side. Plus the Log a score, Official results and Goals windows.
import { useState } from 'react'
import { Modal } from './Modal'
import { Panel, RailSection } from './LearningParts'
import { shortDate } from './learningFormat'
import { todayKey } from '../lib/dates'
import { topicOf, topicCode, subjectOf } from '../lib/learning'
import { courseOf } from '../lib/courses'
import {
  goalTable,
  scoreFigures,
  scoreHistory,
  reviewNext,
  latestOfficial,
  jobChecks,
  scoreOf,
  scoreProblem,
  saveScore,
  removeScore,
  blankScoreForm,
  scoreItemInfo,
  lastGroups,
  lastParts,
  officialProblem,
  saveOfficial,
  removeOfficial,
  saveJob,
  removeJob,
  setGoal,
  saveGroups,
  KIND_TAGS,
  SCORE_KIND_LABELS,
  CLOSE,
} from '../lib/scores'

const pctOf = (right, total) => (Number(total) > 0 && right !== '' && right != null ? Math.round((Number(right) / Number(total)) * 100) : null)

function KindTag({ kind }) {
  return <span className={`lc-sc-k lc-sc-k-${kind}`}>{KIND_TAGS[kind]}</span>
}

function StatusText({ row }) {
  if (row.status == null) return <span className="lc-fa">{row.latest == null ? 'no scores yet' : 'no goal'}</span>
  if (row.status === 'met') return <b className="lc-ex-ok">Met</b>
  return <b className={row.status === 'close' ? 'lc-sc-close' : 'lc-ex-bad'}>{row.toGo} to go</b>
}

/** Latest score against the goal: a bar (navy for app exams, gold for book scores) with a tick at the goal. */
function GoalBar({ row }) {
  return (
    <div className="lc-sc-bar" role="img" aria-label={`${row.name}: latest ${row.latest ?? 'none'}%, goal ${row.goal ?? 'none'}%`}>
      {row.latest != null && <i className={row.lastKind === 'app' ? '' : 'is-book'} style={{ width: `${row.latest}%` }} />}
      {row.goal != null && <u style={{ left: `${row.goal}%` }} />}
    </div>
  )
}

/** A small line of every attempt: navy dots for app exams, gold rings for book or outside scores. */
function Trend({ row, w = 120, h = 24 }) {
  const pts = row.attempts.slice(-10)
  if (!pts.length) return <span className="lc-fa lc-xs">—</span>
  const lo = Math.min(50, ...pts.map((a) => a.pct), row.goal ?? 100)
  const y = (p) => 3 + ((100 - p) / (100 - lo || 1)) * (h - 6)
  const x = (i) => (pts.length === 1 ? w / 2 : 4 + (i * (w - 8)) / (pts.length - 1))
  return (
    <svg className="lc-sc-trend" width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={`${pts.length} scores`}>
      {row.goal != null && <line x1="0" x2={w} y1={y(row.goal)} y2={y(row.goal)} className="lc-sc-goal" />}
      {pts.length > 1 && <polyline points={pts.map((a, i) => `${x(i)},${y(a.pct)}`).join(' ')} className="lc-sc-line" />}
      {pts.map((a, i) => (
        <circle key={a.id} cx={x(i)} cy={y(a.pct)} r="3" className={a.kind === 'app' ? 'lc-sc-dot' : 'lc-sc-ring'}>
          <title>{`${a.name} · ${shortDate(a.date)}: ${a.pct}%`}</title>
        </circle>
      ))}
    </svg>
  )
}

function Legend() {
  return (
    <span className="lc-sc-leg">
      <span>
        <i className="lc-sc-dot" /> App exam
      </span>
      <span>
        <i className="lc-sc-ring" /> Book or outside
      </span>
      <span>
        <i className="lc-sc-gl" /> Your goal
      </span>
    </span>
  )
}

function History({ l, narrow, setForm, openResult, limit }) {
  const [all, setAll] = useState(false)
  const rows = scoreHistory(l)
  const shown = all || !limit ? rows : rows.slice(0, limit)
  if (!rows.length) return <p className="lc-empty lc-pn-b">Scores you log and exams you take in the app show here.</p>
  return (
    <>
      <div className="lc-tbl-wrap">
        <table className="lc-tbl lc-sc-hist" data-testid="learning-score-history">
          <thead>
            <tr>
              <th>Date</th>
              <th>Kind</th>
              <th>What</th>
              {!narrow && <th>Topic</th>}
              {!narrow && <th className="r">Score</th>}
              <th className="r">%</th>
              {!narrow && <th>Detail</th>}
            </tr>
          </thead>
          <tbody>
            {shown.map((h) => (
              <tr key={h.id} className="lc-click" onClick={() => (h.scoreId ? setForm({ type: 'score', scoreId: h.scoreId }) : openResult(h.resultId))}>
                <td className="lc-n lc-fa">{shortDate(h.date)}</td>
                <td>
                  <KindTag kind={h.kind} />
                </td>
                <td>
                  <button type="button" className="lc-link lc-t-title" onClick={(e) => (e.stopPropagation(), h.scoreId ? setForm({ type: 'score', scoreId: h.scoreId }) : openResult(h.resultId))}>
                    {h.name}
                  </button>
                </td>
                {!narrow && <td className="lc-fa">{h.topicLabel}</td>}
                {!narrow && (
                  <td className="r lc-n">
                    {h.right} / {h.total}
                  </td>
                )}
                <td className={`r lc-n ${h.pct >= 85 ? 'lc-ex-ok' : h.pct < 70 ? 'lc-ex-bad' : ''}`}>{h.pct}%</td>
                {!narrow && <td className="lc-fa lc-xs">{h.detail}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {limit && rows.length > limit && !all && (
        <button type="button" className="lc-link lc-sc-more" onClick={() => setAll(true)}>
          Show all {rows.length}
        </button>
      )}
    </>
  )
}

function ReviewList({ l, links, limit = 5 }) {
  const items = reviewNext(l, limit)
  if (!items.length) return <p className="lc-fa lc-xs">When a topic group or topic falls below your goal, what to review shows here.</p>
  return (
    <div data-testid="learning-review-next">
      {items.map((r) => (
        <div key={r.id} className={`lc-sc-rv ${r.level === 'high' ? 'is-high' : ''}`}>
          <b>{r.title}</b> <span className="lc-fa">· {r.why}</span>
          {r.links.length > 0 && (
            <div className="lc-sc-rvl">
              {r.links.map((k, i) => (
                <button key={i} type="button" className="lc-link" onClick={() => links.open(k)}>
                  {k.label}
                </button>
              ))}
            </div>
          )}
        </div>
      ))}
    </div>
  )
}

function OfficialSummary({ l, setForm }) {
  const off = latestOfficial(l)
  const jobs = jobChecks(l)
  return (
    <>
      <RailSection title="Official results" testId="learning-official">
        {!off ? (
          <p className="lc-fa lc-xs">After your official test, add the results to compare them with the jobs you want.</p>
        ) : (
          <>
            <div className="lc-fa lc-xs lc-sc-offd">
              {off.name} · {shortDate(off.date)}
            </div>
            <ul className="lc-rlist">
              {off.headline.value != null && (
                <li className="lc-fc-rl">
                  <span>{off.headline.label}</span>
                  <b className="lc-n">{off.headline.value}</b>
                </li>
              )}
              {off.lines.map((v) => (
                <li key={v.id} className="lc-fc-rl">
                  <span className="lc-code">{v.label}</span>
                  <b className="lc-n">{v.value}</b>
                </li>
              ))}
            </ul>
          </>
        )}
        <button type="button" className="lc-btn" onClick={() => setForm({ type: 'official', officialId: off?.id })}>
          {off ? 'Edit results & jobs' : '＋ Add official results'}
        </button>
      </RailSection>
      <RailSection title="Job targets" testId="learning-jobs">
        {!jobs.length ? (
          <p className="lc-fa lc-xs">Add the jobs you want with their minimum scores in the official results window.</p>
        ) : (
          <ul className="lc-rlist">
            {jobs.map((j) => (
              <li key={j.job.id} className="lc-fc-rl lc-sc-job">
                <span>
                  {j.job.name}
                  <br />
                  <span className="lc-fa lc-xs">{j.job.mins.map((m) => `${m.label} ${m.min}`).join(' · ')}</span>
                </span>
                {!j.known ? (
                  <span className="lc-fa lc-xs">{off ? 'missing a score' : 'no results yet'}</span>
                ) : j.meets ? (
                  <b className="lc-ex-ok lc-xs">Meets +{j.spare}</b>
                ) : (
                  <b className="lc-ex-bad lc-xs">
                    {j.checks
                      .filter((c) => c.short > 0)
                      .map((c) => `${c.label} −${c.short}`)
                      .join(' · ')}
                  </b>
                )}
              </li>
            ))}
          </ul>
        )}
        <p className="lc-fa lc-xs">Minimums you type in; the app compares them with your latest official results.</p>
      </RailSection>
    </>
  )
}

/** The Scores tab: figures, the goal table and the history (and on a phone, the side sections below). */
export function ScoresTab({ l, narrow, setForm, links }) {
  const table = goalTable(l)
  const f = scoreFigures(l)
  const [open, setOpen] = useState(null)
  const [rowOpen, setRowOpen] = useState(null) // Step 150: a topic's trend shows when you click its row
  const empty = !table.length && !f.total
  return (
    <div data-testid="learning-scores">
      <div className="lc-sc-acts">
        <button type="button" className="lc-btn" onClick={() => setForm({ type: 'goals' })}>
          Goals
        </button>
        {!narrow && (
          <button type="button" className="lc-btn" onClick={() => setForm({ type: 'official', officialId: latestOfficial(l)?.id })}>
            Official results
          </button>
        )}
        <button type="button" className="lc-btn lc-btn-p" onClick={() => setForm({ type: 'score' })}>
          ＋ Log a score
        </button>
      </div>
      {empty && (
        <Panel title="Scores">
          <p className="lc-empty">
            Log scores from books and outside tests here: a chapter's practice questions, a full practice test or any other quiz. They count alongside your app exams. Set a goal for each topic with <b>Goals</b>.
          </p>
        </Panel>
      )}
      {!empty && !narrow && (
        <div className="lc-strip" data-testid="learning-score-strip">
          <div>
            <b>{f.first?.average != null ? `${f.first.average}%` : '—'}</b>
            <span>
              {f.first?.name ?? 'Your topics'}, latest average{f.first?.goalAverage != null ? ` (goal ${f.first.goalAverage}%)` : ''}
            </span>
          </div>
          <div>
            <b>
              {f.atGoal} of {f.withGoal}
            </b>
            <span>Topics at goal</span>
          </div>
          <div>
            <b>{f.total}</b>
            <span>
              Scores · {f.kinds.book} book, {f.kinds.app} app, {f.kinds.outside} outside
            </span>
          </div>
          <div>
            <b>{f.official?.headline.value ?? '—'}</b>
            <span>{f.official ? `${f.official.headline.label} · ${shortDate(f.official.date)}` : 'Official results not added yet'}</span>
          </div>
        </div>
      )}
      {narrow && !empty && f.first && (
        <div className="lc-sc-phead">
          <div>
            <span className="lc-lab">{f.first.name}</span>
            <b>{f.first.average != null ? `${f.first.average}%` : '—'}</b>
            <span className="lc-fa lc-xs">
              {f.first.goalAverage != null ? `goal ${f.first.goalAverage}% · ` : ''}
              {f.atGoal} of {f.withGoal} at goal
            </span>
          </div>
        </div>
      )}
      {table.length > 0 && (
        <Panel title={narrow ? 'Each topic' : 'Goals by topic'} right={narrow ? null : <Legend />} flush testId="learning-goal-table">
          <div className="lc-tbl-wrap">
            <table className="lc-tbl lc-sc-tbl">
              {!narrow && (
                <thead>
                  <tr>
                    <th>Topic</th>
                    <th>Latest vs goal</th>
                    <th className="r">Latest</th>
                    <th className="r">Best</th>
                    <th className="r">Goal</th>
                    <th>Status</th>
                  </tr>
                </thead>
              )}
              <tbody>
                {table.map((g) => [
                  (table.length > 1 || g.group) && (
                    <tr key={`g-${g.group?.id ?? 'rest'}`}>
                      <td className="lc-sc-grp" colSpan={narrow ? 4 : 6}>
                        {g.group ? g.group.name : 'Other topics'}
                        {g.group?.note && !narrow ? <span> · {g.group.note}</span> : null}
                      </td>
                    </tr>
                  ),
                  ...g.rows.flatMap((r) => [
                    narrow ? (
                      <tr key={r.topic.id} data-testid="learning-goal-row" className="lc-click" aria-expanded={rowOpen === r.topic.id} onClick={() => setRowOpen(rowOpen === r.topic.id ? null : r.topic.id)}>
                        <td className="lc-sc-nm">{r.name}</td>
                        <td className="lc-sc-barc">
                          <GoalBar row={r} />
                        </td>
                        <td className="r lc-n">{r.latest != null ? `${r.latest}%` : '—'}</td>
                        <td className="r lc-xs">{r.status === 'met' ? <b className="lc-ex-ok">Met</b> : r.toGo ? <b className={r.status === 'close' ? 'lc-sc-close' : 'lc-ex-bad'}>{r.toGo}</b> : ''}</td>
                      </tr>
                    ) : (
                      <tr key={r.topic.id} data-testid="learning-goal-row" className="lc-click" aria-expanded={rowOpen === r.topic.id} onClick={() => setRowOpen(rowOpen === r.topic.id ? null : r.topic.id)}>
                        <td>
                          <span className="lc-code">{r.code}</span> {r.name} <span className="lc-fa lc-sc-car" aria-hidden="true">{rowOpen === r.topic.id ? '▾' : '›'}</span>
                        </td>
                        <td className="lc-sc-barc">
                          <GoalBar row={r} />
                        </td>
                        <td className="r lc-n">{r.latest != null ? `${r.latest}%` : '—'}</td>
                        <td className="r lc-n">{r.best != null ? `${r.best}%` : '—'}</td>
                        <td className="r lc-n">{r.goal != null ? `${r.goal}%` : '—'}</td>
                        <td>
                          <StatusText row={r} />
                        </td>
                      </tr>
                    ),
                    rowOpen === r.topic.id && (
                      <tr key={`${r.topic.id}-trend`} className="lc-sc-detail" data-testid="learning-goal-trend">
                        <td colSpan={narrow ? 4 : 6}>
                          <Trend row={r} w={narrow ? 300 : 420} h={56} />
                          <div className="lc-sc-atts">
                            {r.attempts.length === 0 ? (
                              <span className="lc-fa">No scores yet.</span>
                            ) : (
                              r.attempts
                                .slice(-5)
                                .reverse()
                                .map((a) => (
                                  <span key={a.id}>
                                    <b>{a.pct}%</b> {a.name} · {shortDate(a.date)}
                                  </span>
                                ))
                            )}
                          </div>
                        </td>
                      </tr>
                    ),
                  ]),
                ])}
              </tbody>
            </table>
          </div>
        </Panel>
      )}
      {!narrow && !empty && (
        <Panel title="Score history" right="newest first" flush>
          <History l={l} narrow={narrow} setForm={setForm} openResult={links.openResult} />
        </Panel>
      )}
      {narrow &&
        !empty &&
        [
          ['review', `Review next · ${reviewNext(l).length}`],
          ['official', 'Official results & jobs'],
          ['history', `History · ${scoreHistory(l).length} scores`],
        ].map(([id, label]) => (
          <div key={id} className="lc-sc-fold">
            <button type="button" className="lc-sc-foldh" aria-expanded={open === id} onClick={() => setOpen(open === id ? null : id)}>
              <b>{label}</b>
              <span className="lc-fa">{open === id ? '▾' : '›'}</span>
            </button>
            {open === id && id === 'review' && <ReviewList l={l} links={links} />}
            {open === id && id === 'official' && <OfficialSummary l={l} setForm={setForm} />}
            {open === id && id === 'history' && <History l={l} narrow setForm={setForm} openResult={links.openResult} limit={10} />}
          </div>
        ))}
    </div>
  )
}

/** The right side of the Scores tab on a computer: what to review next, official results and jobs. */
export function ScoresRail({ l, setForm, links }) {
  return (
    <>
      <RailSection title="Review next">
        <ReviewList l={l} links={links} />
      </RailSection>
      <OfficialSummary l={l} setForm={setForm} />
    </>
  )
}

// ---------- Log a score ----------

/** Course items you can log a score against: [{ key, label, ref, item, course }]. */
function scoreItems(l) {
  const out = []
  for (const c of l.courses ?? [])
    for (const m of c.modules)
      for (const it of m.items) {
        if (!scoreItemInfo(it)) continue
        out.push({ key: `${c.id}|${m.id}|${it.id}`, label: `${c.name} · ${m.title} · ${it.label || 'Score'}`, ref: { courseId: c.id, moduleId: m.id, itemId: it.id }, item: it, course: c })
      }
  return out
}

function topicChoices(l) {
  return [...l.topics].sort((a, b) => topicCode(l, a).localeCompare(topicCode(l, b)))
}

export function ScoreForm({ l, form, onClose, act, setConfirm, openOfficial }) {
  const existing = form.scoreId ? scoreOf(l, form.scoreId) : null
  const [f, setF] = useState(() => {
    if (existing)
      return {
        ...existing,
        right: existing.kind === 'full' ? '' : existing.right,
        total: existing.kind === 'full' ? '' : existing.total,
        groups: existing.groups.map((g) => ({ ...g })),
        parts: existing.parts.map((p) => ({ ...p })),
      }
    const c = form.courseId ? courseOf(l, form.courseId) : null
    const item = c?.modules.find((m) => m.id === form.moduleId)?.items.find((x) => x.id === form.itemId) ?? null
    return blankScoreForm(l, { kind: form.kind ?? 'chapter', item, course: c, moduleId: form.moduleId, now: new Date() })
  })
  const [tried, setTried] = useState(false)
  const set = (p) => setF((x) => ({ ...x, ...p }))
  const problem = scoreProblem(f)
  const topics = topicChoices(l)
  const items = scoreItems(l)
  const itemKey = f.itemRef ? `${f.itemRef.courseId}|${f.itemRef.moduleId}|${f.itemRef.itemId}` : ''
  const linked = items.find((x) => x.key === itemKey)
  const p = f.kind === 'full' ? pctOf(f.parts.reduce((a, x) => a + (Number(x.right) || 0), 0), f.parts.reduce((a, x) => a + (Number(x.total) || 0), 0)) : pctOf(f.right, f.total)
  const goal = f.topicId ? (l.scoreGoals ?? []).find((g) => g.topicId === f.topicId || g.topicId === topicOf(l, f.topicId)?.parentId)?.pct : null
  const pass = linked?.course.passMark ?? null
  const setGroup = (i, patch) => set({ groups: f.groups.map((g, k) => (k === i ? { ...g, ...patch } : g)) })
  const setPart = (i, patch) => set({ parts: f.parts.map((x, k) => (k === i ? { ...x, ...patch } : x)) })
  const pickKind = (kind) => {
    if (kind === 'official') {
      onClose()
      openOfficial()
      return
    }
    set({ kind, parts: kind === 'full' && !f.parts.length ? lastParts(l) : f.parts })
  }
  const save = () => {
    setTried(true)
    if (problem) return
    act((x) => saveScore(x, { ...f, id: existing?.id }, new Date()))
    onClose()
  }
  return (
    <Modal title={existing ? 'Edit score' : 'Log a score'} onClose={onClose} width={620}>
      <form
        className="form lc-sc-form"
        data-testid="learning-score-form"
        onSubmit={(e) => {
          e.preventDefault()
          save()
        }}
      >
        <div className="field">
          <span className="field-label">Kind</span>
          <div className="lc-seg" role="group" aria-label="Kind of score">
            {[...['chapter', 'full'].map((k) => [k, SCORE_KIND_LABELS[k]]), ...(existing ? [] : [['official', 'Official results']]), ['outside', SCORE_KIND_LABELS.outside]].map(([k, label]) => (
              <button key={k} type="button" className={f.kind === k ? 'is-on' : ''} aria-pressed={f.kind === k} onClick={() => pickKind(k)}>
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="field-row">
          <label className="field">
            <span className="field-label">What</span>
            <input value={f.name} onChange={(e) => set({ name: e.target.value })} placeholder={f.kind === 'full' ? 'e.g. Full practice test 1' : f.kind === 'outside' ? 'e.g. Website quiz' : 'e.g. Ch 8 practice questions'} />
          </label>
          {f.kind !== 'full' && (
            <label className="field">
              <span className="field-label">Topic</span>
              <select value={f.topicId ?? ''} onChange={(e) => set({ topicId: e.target.value || null, groups: f.groups.some((g) => g.name) ? f.groups : lastGroups(l, e.target.value) })} aria-label="Topic">
                <option value="">No topic</option>
                {topics.map((t) => (
                  <option key={t.id} value={t.id}>
                    {subjectOf(l, t.subjectId)?.code} › {topicCode(l, t)} {t.name}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
        {f.kind !== 'full' ? (
          <div className="lc-sc-nums">
            <label className="field">
              <span className="field-label">Right</span>
              <input type="number" inputMode="numeric" min="0" value={f.right} onChange={(e) => set({ right: e.target.value })} className="lc-sc-big" aria-label="Right answers" autoFocus={!existing} />
            </label>
            <span className="lc-sc-of">of</span>
            <label className="field">
              <span className="field-label">Questions</span>
              <input type="number" inputMode="numeric" min="1" value={f.total} onChange={(e) => set({ total: e.target.value })} className="lc-sc-big" aria-label="Number of questions" />
            </label>
            <label className="field">
              <span className="field-label">Date</span>
              <input type="date" value={f.date} onChange={(e) => set({ date: e.target.value })} />
            </label>
            <div className="lc-sc-pct">
              <b>{p != null ? `${p}%` : '—'}</b>
              <span className="lc-fa lc-xs">
                {goal ? `goal ${goal}%` : ''}
                {goal && pass ? ' · ' : ''}
                {pass ? `pass mark ${pass}%${p != null && p >= pass ? ' ✓' : ''}` : ''}
              </span>
            </div>
          </div>
        ) : (
          <>
            <label className="field lc-sc-date">
              <span className="field-label">Date</span>
              <input type="date" value={f.date} onChange={(e) => set({ date: e.target.value })} />
            </label>
            <div className="lc-tbl-wrap">
              <table className="lc-tbl lc-tbl-tight lc-sc-parts">
                <thead>
                  <tr>
                    <th>Subtest</th>
                    <th className="r">Right</th>
                    <th className="r">Of</th>
                    <th className="r">%</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {f.parts.map((x, i) => {
                    const pp = pctOf(x.right, x.total)
                    return (
                      <tr key={i}>
                        <td>
                          <select value={x.topicId ?? ''} onChange={(e) => setPart(i, { topicId: e.target.value || null })} aria-label={`Subtest ${i + 1} topic`}>
                            <option value="">{x.label || 'Pick a topic…'}</option>
                            {topics.map((t) => (
                              <option key={t.id} value={t.id}>
                                {topicCode(l, t)} {t.name}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="r">
                          <input type="number" inputMode="numeric" min="0" value={x.right} onChange={(e) => setPart(i, { right: e.target.value })} aria-label={`Subtest ${i + 1} right`} />
                        </td>
                        <td className="r">
                          <input type="number" inputMode="numeric" min="1" value={x.total} onChange={(e) => setPart(i, { total: e.target.value })} aria-label={`Subtest ${i + 1} questions`} />
                        </td>
                        <td className="r lc-n">{pp != null ? `${pp}%` : ''}</td>
                        <td>
                          <button type="button" className="lc-link lc-danger" onClick={() => set({ parts: f.parts.filter((_, k) => k !== i) })} aria-label={`Remove subtest ${i + 1}`}>
                            ✕
                          </button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
            <button type="button" className="lc-link" onClick={() => set({ parts: [...f.parts, { topicId: null, label: '', right: '', total: '' }] })}>
              ＋ Add a subtest
            </button>
            {p != null && <p className="lc-fa lc-xs">Overall {p}%</p>}
          </>
        )}
        {f.kind !== 'full' && (
          <div className="field">
            <span className="field-label">
              Missed by topic group <span className="lc-fa">(optional)</span>
            </span>
            {f.groups.length > 0 && (
              <table className="lc-tbl lc-tbl-tight lc-sc-groups">
                <thead>
                  <tr>
                    <th>Group</th>
                    <th className="r">Questions</th>
                    <th className="r">Missed</th>
                    <th className="r">Score</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {f.groups.map((g, i) => {
                    const gp = Number(g.total) > 0 ? pctOf(Number(g.total) - (Number(g.missed) || 0), g.total) : null
                    return (
                      <tr key={i}>
                        <td>
                          <input value={g.name} onChange={(e) => setGroup(i, { name: e.target.value })} placeholder="e.g. Area & volume" aria-label={`Group ${i + 1} name`} />
                        </td>
                        <td className="r">
                          <input type="number" min="1" value={g.total} onChange={(e) => setGroup(i, { total: e.target.value })} aria-label={`Group ${i + 1} questions`} />
                        </td>
                        <td className="r">
                          <input type="number" min="0" value={g.missed} onChange={(e) => setGroup(i, { missed: e.target.value })} aria-label={`Group ${i + 1} missed`} />
                        </td>
                        <td className={`r lc-n ${gp != null && gp < (goal ?? 70) ? 'lc-ex-bad' : ''}`}>{gp != null ? `${gp}%` : ''}</td>
                        <td>
                          <button type="button" className="lc-link lc-danger" onClick={() => set({ groups: f.groups.filter((_, k) => k !== i) })} aria-label={`Remove group ${i + 1}`}>
                            ✕
                          </button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            )}
            <button type="button" className="lc-link" onClick={() => set({ groups: [...f.groups, { name: '', total: '', missed: '' }] })}>
              ＋ Add a group
            </button>
            {f.groups.length === 0 && <span className="lc-fa lc-xs"> The book's answer key often sorts questions by kind; missed counts per kind show what to review.</span>}
          </div>
        )}
        {items.length > 0 && (
          <label className="field">
            <span className="field-label">Course item (optional)</span>
            <select
              value={itemKey}
              onChange={(e) => {
                const it = items.find((x) => x.key === e.target.value)
                set({ itemRef: it ? it.ref : null })
              }}
              aria-label="Course item"
            >
              <option value="">Not part of a course</option>
              {items.map((x) => (
                <option key={x.key} value={x.key}>
                  {x.label}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="field">
          <span className="field-label">Note (optional)</span>
          <input value={f.note} onChange={(e) => set({ note: e.target.value })} placeholder="e.g. Rushed the last 10" />
        </label>
        {linked && p != null && (
          <p className={`lc-sc-tick ${p >= linked.course.passMark ? '' : 'is-no'}`}>
            {p >= linked.course.passMark ? 'Saving ticks' : 'Saving won’t tick yet'} <b>{linked.label.split(' · ').slice(1).join(' · ')}</b> ({p}% {p >= linked.course.passMark ? '≥' : '<'} pass mark {linked.course.passMark}%).
          </p>
        )}
        {tried && problem && (
          <p className="field-error" role="alert">
            {problem}
          </p>
        )}
        <div className="modal-actions">
          {existing && (
            <button
              type="button"
              className="button button-ghost lc-danger"
              onClick={() =>
                setConfirm({
                  title: 'Delete this score?',
                  message: `“${existing.name}” (${shortDate(existing.date)}) will be removed from your scores.`,
                  run: () => {
                    act((x) => removeScore(x, existing.id))
                    onClose()
                  },
                })
              }
            >
              Delete
            </button>
          )}
          <button type="button" className="button button-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="button button-primary">
            Save score
          </button>
        </div>
      </form>
    </Modal>
  )
}

// ---------- Official results and jobs ----------

const blankValues = (labels) => labels.map((label) => ({ label, value: '' }))
const minsText = (job) => job.mins.map((m) => `${m.label} ${m.min}`).join(', ')
/** "GT 107, ST 101" → [{ label: 'GT', min: 107 }, …] */
function parseMins(text) {
  return String(text ?? '')
    .split(/[,;·]+/)
    .map((p) => p.trim().match(/^([A-Za-z][A-Za-z0-9 ]{0,30}?)\s*[:=]?\s*(\d+(?:\.\d+)?)$/))
    .filter(Boolean)
    .map((m) => ({ label: m[1].trim().toUpperCase(), min: Number(m[2]) }))
}

export function OfficialForm({ l, officialId, onClose, act, setConfirm }) {
  const existing = (l.official ?? []).find((o) => o.id === officialId) ?? null
  const prev = existing ?? latestOfficial(l)
  const [f, setF] = useState(() =>
    existing
      ? { ...existing, headline: { ...existing.headline, value: existing.headline.value ?? '' }, standard: [...existing.standard, { label: '', value: '' }], lines: [...existing.lines, { label: '', value: '' }] }
      : {
          name: 'Official results',
          date: todayKey(new Date()),
          headline: { label: prev?.headline.label ?? 'Percentile', value: '' },
          standard: prev ? [...blankValues(prev.standard.map((v) => v.label)), { label: '', value: '' }] : blankValues(['', '', '', '']),
          lines: prev ? [...blankValues(prev.lines.map((v) => v.label)), { label: '', value: '' }] : blankValues(['', '', '', '']),
          note: '',
        },
  )
  const [jobs, setJobs] = useState(() => [...(l.jobs ?? []).map((j) => ({ id: j.id, name: j.name, mins: minsText(j) })), { id: null, name: '', mins: '' }])
  const [tried, setTried] = useState(false)
  const set = (p) => setF((x) => ({ ...x, ...p }))
  const problem = officialProblem(f)
  const off = jobChecks({ ...l, official: [{ ...f, headline: { ...f.headline, value: f.headline.value === '' ? null : Number(f.headline.value) }, standard: f.standard.filter((v) => v.label && v.value !== '').map((v) => ({ ...v, value: Number(v.value) })), lines: f.lines.filter((v) => v.label && v.value !== '').map((v) => ({ ...v, value: Number(v.value) })) }], jobs: jobs.filter((j) => j.name.trim()).map((j, i) => ({ id: j.id ?? `new-${i}`, name: j.name, mins: parseMins(j.mins) })) })
  const values = (key, label) => (
    <div className="field">
      <span className="field-label">{label}</span>
      <div className="lc-sc-vals">
        {f[key].map((v, i) => (
          <div key={i} className="lc-sc-val">
            <input value={v.label} onChange={(e) => set({ [key]: f[key].map((x, k) => (k === i ? { ...x, label: e.target.value.toUpperCase().slice(0, 12) } : x)) })} placeholder="Name" aria-label={`${label} ${i + 1} name`} />
            <input type="number" inputMode="decimal" value={v.value} onChange={(e) => set({ [key]: f[key].map((x, k) => (k === i ? { ...x, value: e.target.value } : x)) })} placeholder="Score" aria-label={`${label} ${i + 1} score`} />
          </div>
        ))}
        <button type="button" className="lc-link" onClick={() => set({ [key]: [...f[key], { label: '', value: '' }] })}>
          ＋
        </button>
      </div>
    </div>
  )
  const noScores = f.headline.value === '' && f.standard.every((v) => v.value === '') && f.lines.every((v) => v.value === '')
  const save = () => {
    if (problem && !noScores) {
      setTried(true)
      return
    }
    act((x) => {
      let next = noScores ? x : saveOfficial(x, { ...f, id: existing?.id }, new Date())
      const keep = new Set(jobs.filter((j) => j.id && j.name.trim()).map((j) => j.id))
      for (const j of next.jobs ?? []) if (!keep.has(j.id)) next = removeJob(next, j.id)
      for (const j of jobs) if (j.name.trim()) next = saveJob(next, { id: j.id ?? undefined, name: j.name, mins: parseMins(j.mins) })
      return next
    })
    onClose()
  }
  return (
    <Modal title="Official results" onClose={onClose} width={620}>
      <form
        className="form lc-sc-form"
        data-testid="learning-official-form"
        onSubmit={(e) => {
          e.preventDefault()
          save()
        }}
      >
        <div className="field-row">
          <label className="field">
            <span className="field-label">Test date</span>
            <input type="date" value={f.date} onChange={(e) => set({ date: e.target.value })} />
          </label>
          <label className="field">
            <span className="field-label">Headline score name</span>
            <input value={f.headline.label} onChange={(e) => set({ headline: { ...f.headline, label: e.target.value } })} placeholder="e.g. Percentile" />
          </label>
          <label className="field">
            <span className="field-label">{f.headline.label || 'Headline score'}</span>
            <input type="number" inputMode="decimal" value={f.headline.value} onChange={(e) => set({ headline: { ...f.headline, value: e.target.value } })} aria-label="Headline score" />
          </label>
        </div>
        {values('standard', 'Standard scores')}
        {values('lines', 'Line scores')}
        <p className="lc-fa lc-xs">Name each score as it is on your score sheet. Jobs are compared using these names.</p>
        <div className="field">
          <span className="field-label">Jobs you want</span>
          <table className="lc-tbl lc-tbl-tight lc-sc-jobs">
            <thead>
              <tr>
                <th>Job</th>
                <th>Minimums</th>
                <th>Result</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {jobs.map((j, i) => {
                const c = off.find((x) => x.job.name === j.name && j.name.trim())
                return (
                  <tr key={i}>
                    <td>
                      <input value={j.name} onChange={(e) => setJobs(jobs.map((x, k) => (k === i ? { ...x, name: e.target.value } : x)).concat(i === jobs.length - 1 && e.target.value ? [{ id: null, name: '', mins: '' }] : []))} placeholder="e.g. Lab technician" aria-label={`Job ${i + 1} name`} />
                    </td>
                    <td>
                      <input value={j.mins} onChange={(e) => setJobs(jobs.map((x, k) => (k === i ? { ...x, mins: e.target.value } : x)))} placeholder="e.g. GT 107, ST 101" aria-label={`Job ${i + 1} minimums`} />
                    </td>
                    <td className="lc-xs">{!c ? '' : !c.known ? <span className="lc-fa">—</span> : c.meets ? <b className="lc-ex-ok">Meets (+{c.spare})</b> : <b className="lc-ex-bad">Short: {c.checks.filter((x) => x.short > 0).map((x) => `${x.label} ${x.short}`).join(', ')}</b>}</td>
                    <td>
                      {j.name && (
                        <button type="button" className="lc-link lc-danger" onClick={() => setJobs(jobs.filter((_, k) => k !== i))} aria-label={`Remove job ${i + 1}`}>
                          ✕
                        </button>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        {noScores && <p className="lc-fa lc-xs">No scores yet? Save just the jobs now and add your results after the test.</p>}
        {tried && problem && (
          <p className="field-error" role="alert">
            {problem}
          </p>
        )}
        <div className="modal-actions">
          {existing && (
            <button
              type="button"
              className="button button-ghost lc-danger"
              onClick={() =>
                setConfirm({
                  title: 'Delete these results?',
                  message: `Your official results from ${shortDate(existing.date)} will be removed. The jobs you want stay.`,
                  run: () => {
                    act((x) => removeOfficial(x, existing.id))
                    onClose()
                  },
                })
              }
            >
              Delete results
            </button>
          )}
          <button type="button" className="button button-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="button button-primary">
            Save
          </button>
        </div>
      </form>
    </Modal>
  )
}

// ---------- Goals ----------

export function GoalsForm({ l, onClose, act }) {
  const table = goalTable(l)
  const firstTopic = table[0]?.rows[0]?.topic
  const [subjectId, setSubjectId] = useState(firstTopic?.subjectId ?? l.topics[0]?.subjectId ?? '')
  const topics = l.topics.filter((t) => t.subjectId === subjectId).sort((a, b) => topicCode(l, a).localeCompare(topicCode(l, b)))
  const [goals, setGoals] = useState(() => Object.fromEntries((l.scoreGoals ?? []).map((g) => [g.topicId, String(g.pct)])))
  const [groups, setGroups] = useState(() => (l.scoreGroups ?? []).map((g) => ({ ...g, topicIds: [...g.topicIds] })))
  const subjects = l.subjects.filter((s) => l.topics.some((t) => t.subjectId === s.id))
  const save = () => {
    act((x) => {
      let next = x
      const ids = new Set([...Object.keys(goals), ...(x.scoreGoals ?? []).map((g) => g.topicId)])
      for (const id of ids) next = setGoal(next, id, goals[id] ?? '')
      return saveGroups(next, groups)
    })
    onClose()
  }
  return (
    <Modal title="Score goals" onClose={onClose} width={620}>
      <form
        className="form lc-sc-form"
        data-testid="learning-goals-form"
        onSubmit={(e) => {
          e.preventDefault()
          save()
        }}
      >
        <label className="field">
          <span className="field-label">Subject</span>
          <select value={subjectId} onChange={(e) => setSubjectId(e.target.value)}>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        {topics.length === 0 ? (
          <p className="lc-fa">This subject has no topics yet.</p>
        ) : (
          <table className="lc-tbl lc-tbl-tight lc-sc-goals">
            <thead>
              <tr>
                <th>Topic</th>
                <th className="r">Goal %</th>
                {groups.map((g, i) => (
                  <th key={i} className="r">
                    {g.name || `Group ${i + 1}`}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {topics.map((t) => (
                <tr key={t.id}>
                  <td className={t.parentId ? 'lc-sc-sub' : ''}>
                    <span className="lc-code">{topicCode(l, t)}</span> {t.name}
                  </td>
                  <td className="r">
                    <input type="number" min="1" max="100" value={goals[t.id] ?? ''} onChange={(e) => setGoals({ ...goals, [t.id]: e.target.value })} aria-label={`Goal for ${t.name}`} placeholder="—" />
                  </td>
                  {groups.map((g, i) => (
                    <td key={i} className="r">
                      <input
                        type="checkbox"
                        checked={g.topicIds.includes(t.id)}
                        onChange={(e) => setGroups(groups.map((x, k) => (k !== i ? x : { ...x, topicIds: e.target.checked ? [...x.topicIds, t.id] : x.topicIds.filter((id) => id !== t.id) })))}
                        aria-label={`${t.name} in ${g.name || `group ${i + 1}`}`}
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <div className="field">
          <span className="field-label">Groups</span>
          {groups.map((g, i) => (
            <div key={i} className="lc-sc-grow">
              <input value={g.name} onChange={(e) => setGroups(groups.map((x, k) => (k === i ? { ...x, name: e.target.value } : x)))} placeholder="e.g. Four core subtests" aria-label={`Group ${i + 1} name`} />
              <input value={g.note} onChange={(e) => setGroups(groups.map((x, k) => (k === i ? { ...x, note: e.target.value } : x)))} placeholder="Note (optional)" aria-label={`Group ${i + 1} note`} />
              <button type="button" className="lc-link lc-danger" onClick={() => setGroups(groups.filter((_, k) => k !== i))} aria-label={`Remove group ${i + 1}`}>
                ✕
              </button>
            </div>
          ))}
          <button type="button" className="lc-link" onClick={() => setGroups([...groups, { id: null, name: '', note: '', topicIds: [] }])}>
            ＋ Add a group
          </button>
          <span className="lc-fa lc-xs"> Groups put topics together in the table and give them an average, like the ones a test counts for its main score. A topic is "close" within {CLOSE} points of its goal.</span>
        </div>
        <div className="modal-actions">
          <button type="button" className="button button-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="button button-primary">
            Save goals
          </button>
        </div>
      </form>
    </Modal>
  )
}
