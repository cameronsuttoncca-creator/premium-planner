// The Learning center's exams (Step 113): question bank, exam builder, taking an exam, marking and results.
import { useEffect, useMemo, useState } from 'react'
import { AskClaude } from './LearningAI'
import { Modal } from './Modal'
import { Panel, RailSection } from './LearningParts'
import { ScoresTab } from './LearningScores'
import { shortDate } from './learningFormat'
import { subjectOf, topicOf, categoryOf, topicCode } from '../lib/learning'
import {
  Q_TYPES, Q_TYPE_LABELS, Q_TYPE_TAGS, LEVELS, LEVEL_LABELS, PASS_MARK, questionOf, questionProblem, saveQuestion, removeQuestion,
  answerText, responseText, autoMark, questionStats, weakestTopics, resultScore, previousResult, resultByTopic, resultsInOrder,
  matchingQuestions, saveExam, removeExam, startExam, startAttempt, patchAttempt, patchItem, secondsLeft, needsMarking, finishAttempt,
  removeResult, cardsFromMisses, EMPTY_EXAM as EMPTY_CFG,
} from '../lib/exams'

const LETTERS = 'ABCDEFGH'
const clock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
const mins = (s) => `${Math.round(s / 60)} min`

function TypeTag({ type }) {
  return <span className="lc-ex-tag">{Q_TYPE_TAGS[type]}</span>
}

function qRef(l, q) {
  const t = topicOf(l, q.topicId)
  return t ? `${topicCode(l, t)} ${t.name}` : subjectOf(l, q.subjectId)?.name ?? ''
}

// ---------- Exams page ----------

export function ExamsPage({ l, now, narrow, tab, setTab, openDesk, setForm, openResult, startCfg, act, cfg, setCfg, scoreLinks }) {
  const qs = l.questions ?? []
  const results = resultsInOrder(l)
  const last = results[0]
  const avg = results.length ? Math.round(results.reduce((a, r) => a + resultScore(r), 0) / results.length) : null
  return (
    <div className="lc-desk" data-testid="learning-exams">
      {!narrow && (
        <div className="lc-crumb">
          <button type="button" className="lc-link" onClick={openDesk}>
            Learning
          </button>
          <i>›</i>Exams
        </div>
      )}
      <div className="lc-ttl">
        <div>
          <h1>Exams</h1>
          <div className="lc-meta">
            {qs.length} question{qs.length === 1 ? '' : 's'} in your bank · {results.length} taken
            {avg != null && ` · average ${avg}%`}
            {last && !narrow && ` · last: ${last.name}, ${resultScore(last)}% (${shortDate(last.date)})`}
          </div>
        </div>
        <div className="lc-ttl-btns">
          <button type="button" className="lc-btn" onClick={() => setForm({ type: 'question' })}>
            ＋ Question
          </button>
        </div>
      </div>

      {l.attempt && (
        <div className="lc-ex-resume" role="status">
          <span>
            <b>{l.attempt.name}</b> is in progress — {l.attempt.items.filter((i) => i.response != null && i.response !== '').length} of {l.attempt.items.length} answered.
          </span>
          <button type="button" className="lc-btn lc-btn-p" onClick={() => startCfg(null)}>
            Resume
          </button>
        </div>
      )}

      {narrow && tab !== 'scores' && <ExamsRail l={l} now={now} startCfg={startCfg} openResult={openResult} act={act} />}

      <div className="lc-tabs" role="tablist" aria-label="Exam sections">
        {[
          ['bank', 'Question bank', qs.length],
          ['saved', 'Saved exams', (l.exams ?? []).length],
          ['results', 'Results', results.length],
          ['scores', 'Scores', (l.scores ?? []).length],
        ].map(([id, label, n]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} className={tab === id ? 'is-on' : ''} onClick={() => setTab(id)}>
            {label}
            <small>{n}</small>
          </button>
        ))}
      </div>

      {tab === 'bank' && (
        <>
          {narrow ? (
            <>
              <ExamBuilder l={l} cfg={cfg} setCfg={setCfg} act={act} startCfg={startCfg} />
              <QuestionBank l={l} narrow={narrow} setForm={setForm} />
            </>
          ) : (
            <>
              <QuestionBank l={l} narrow={narrow} setForm={setForm} />
              <div className="lc-cols lc-c2">
                <ExamBuilder l={l} cfg={cfg} setCfg={setCfg} act={act} startCfg={startCfg} />
                <Panel title="Results over time" right={results.length ? `${results.length} taken` : null}>
                  <ResultsChart results={[...results].reverse().slice(-12)} />
                </Panel>
              </div>
            </>
          )}
        </>
      )}
      {tab === 'saved' && <SavedExams l={l} narrow={narrow} startCfg={startCfg} act={act} edit={(e) => (setCfg(e), setTab('bank'))} />}
      {tab === 'results' && <ResultsList l={l} narrow={narrow} openResult={openResult} />}
      {tab === 'scores' && <ScoresTab l={l} narrow={narrow} setForm={setForm} links={scoreLinks} />}
    </div>
  )
}

function QuestionBank({ l, narrow, setForm }) {
  const [q, setQ] = useState('')
  const [subjectId, setSubjectId] = useState('')
  const [type, setType] = useState('')
  const [all6, setAll6] = useState(false)
  const stats = useMemo(() => questionStats(l), [l])
  const words = q.trim().toLowerCase()
  const all = l.questions ?? []
  const shown = all
    .filter((x) => (!subjectId || x.subjectId === subjectId) && (!type || x.type === type))
    .filter((x) => !words || [x.prompt, x.code, x.explanation, ...x.choices].join(' ').toLowerCase().includes(words))
    .sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }))
  const subjects = l.subjects.filter((s) => all.some((x) => x.subjectId === s.id))
  return (
    <Panel title="Question bank" right={`${shown.length} of ${all.length}`} flush testId="learning-bank">
      <div className="lc-reg-tools">
        <select className="lc-inp" value={subjectId} onChange={(e) => setSubjectId(e.target.value)} aria-label="Filter by subject">
          <option value="">All subjects</option>
          {subjects.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
        <select className="lc-inp" value={type} onChange={(e) => setType(e.target.value)} aria-label="Filter by type">
          <option value="">All types</option>
          {Q_TYPES.map((t) => (
            <option key={t} value={t}>
              {Q_TYPE_LABELS[t]}
            </option>
          ))}
        </select>
        <input className="lc-inp" type="search" placeholder="Search questions…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search questions" />
      </div>
      {all.length === 0 ? (
        <p className="lc-empty">No questions yet. Write your own with ＋ Question — multiple choice, true / false, short answer or calculation — then build an exam from them below.</p>
      ) : shown.length === 0 ? (
        <p className="lc-empty">No questions match.</p>
      ) : narrow ? (
        <div className="lc-plist lc-ex-plist">
          {shown.slice(0, all6 || words || subjectId || type ? 100 : 6).map((x) => (
            <button key={x.id} type="button" className="lc-prow" onClick={() => setForm({ type: 'question', questionId: x.id })}>
              <span className="lc-prow-1">
                <b>{x.prompt}</b>
              </span>
              <span className="lc-prow-2">
                <TypeTag type={x.type} />
                <span className="lc-code">{x.code}</span>
                <span className="lc-fa">{stats.has(x.id) ? `${stats.get(x.id).pct}% right` : 'not asked'}</span>
              </span>
            </button>
          ))}
          {!all6 && !words && !subjectId && !type && shown.length > 6 && (
            <button type="button" className="lc-link lc-ex-more" onClick={() => setAll6(true)}>
              Show all {shown.length} questions
            </button>
          )}
        </div>
      ) : (
        <div className="lc-tbl-wrap">
          <table className="lc-tbl">
            <thead>
              <tr>
                <th className="lc-code" aria-label="Subject" />
                <th>Type</th>
                <th>Question</th>
                <th>Topic</th>
                <th>Level</th>
                <th className="r">Asked</th>
                <th className="r">Correct</th>
              </tr>
            </thead>
            <tbody>
              {shown.slice(0, 300).map((x) => {
                const s = stats.get(x.id)
                const cat = categoryOf(l, subjectOf(l, x.subjectId)?.categoryId)
                const t = topicOf(l, x.topicId)
                return (
                  <tr key={x.id} className="lc-click" onClick={() => setForm({ type: 'question', questionId: x.id })}>
                    <td className="lc-code">
                      <span className="lc-sw" style={{ '--c': cat?.color ?? 'var(--text-faint)' }} aria-hidden="true" /> {x.code}
                    </td>
                    <td>
                      <TypeTag type={x.type} />
                    </td>
                    <td className="lc-fc-cell">{x.prompt}</td>
                    <td className="lc-fa">{t ? t.name : subjectOf(l, x.subjectId)?.name}</td>
                    <td className="lc-fa">{LEVEL_LABELS[x.level]}</td>
                    <td className="r lc-n">{s?.asked ?? 0}</td>
                    <td className={`r lc-n ${s ? (s.pct >= 80 ? 'lc-ex-ok' : s.pct < PASS_MARK ? 'lc-ex-bad' : '') : 'lc-fa'}`}>{s ? `${s.pct}%` : '—'}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  )
}

function ExamBuilder({ l, cfg, setCfg, act, startCfg }) {
  const set = (p) => setCfg((c) => ({ ...c, ...p }))
  const toggle = (key, v) => set({ [key]: cfg[key].includes(v) ? cfg[key].filter((x) => x !== v) : [...cfg[key], v] })
  const subjects = l.subjects.filter((s) => (l.questions ?? []).some((q) => q.subjectId === s.id))
  const topics = l.topics.filter((t) => !t.parentId && cfg.subjectIds.includes(t.subjectId) && (l.questions ?? []).some((q) => q.topicId === t.id || topicOf(l, q.topicId)?.parentId === t.id))
  const match = matchingQuestions(l, cfg).length
  const n = Math.min(match, cfg.count)
  const [saved, setSaved] = useState('')
  return (
    <Panel title={cfg.id ? `Edit “${cfg.name}”` : 'Build an exam'} testId="learning-builder">
      {subjects.length === 0 ? (
        <p className="lc-empty">Add questions to your bank first.</p>
      ) : (
        <div className="lc-ex-b">
          <div className="lc-ex-row">
            <span className="lc-ex-k">Subjects</span>
            <div className="lc-ex-opts">
              {subjects.map((s) => (
                <label key={s.id} className="lc-ex-chk">
                  <input type="checkbox" checked={cfg.subjectIds.includes(s.id)} onChange={() => set({ subjectIds: cfg.subjectIds.includes(s.id) ? cfg.subjectIds.filter((x) => x !== s.id) : [...cfg.subjectIds, s.id], topicIds: [] })} />
                  {s.name}
                </label>
              ))}
              {!cfg.subjectIds.length && <span className="lc-fa lc-xs">None ticked = all subjects</span>}
            </div>
          </div>
          {topics.length > 0 && (
            <div className="lc-ex-row">
              <span className="lc-ex-k">Topics</span>
              <div className="lc-ex-opts">
                {topics.map((t) => (
                  <label key={t.id} className="lc-ex-chk">
                    <input type="checkbox" checked={cfg.topicIds.includes(t.id)} onChange={() => toggle('topicIds', t.id)} />
                    <span className="lc-code">{topicCode(l, t)}</span> {t.name}
                  </label>
                ))}
              </div>
            </div>
          )}
          <div className="lc-ex-row">
            <span className="lc-ex-k">Questions</span>
            <div className="lc-ex-opts">
              <input className="lc-inp lc-ex-num" type="number" min="1" max="200" value={cfg.count} onChange={(e) => set({ count: Math.max(1, Number(e.target.value) || 1) })} aria-label="Number of questions" />
              <span className="lc-fa lc-xs">from {match} that match</span>
              <label className="lc-ex-chk">
                <input type="checkbox" checked={cfg.weakestFirst} onChange={(e) => set({ weakestFirst: e.target.checked })} />
                Weakest first
              </label>
            </div>
          </div>
          <div className="lc-ex-row">
            <span className="lc-ex-k">Types</span>
            <div className="lc-ex-opts">
              {Q_TYPES.map((t) => (
                <label key={t} className="lc-ex-chk">
                  <input type="checkbox" checked={cfg.types.includes(t)} onChange={() => toggle('types', t)} />
                  {Q_TYPE_LABELS[t]}
                </label>
              ))}
            </div>
          </div>
          <div className="lc-ex-row">
            <span className="lc-ex-k">Mode</span>
            <div className="lc-seg" role="radiogroup" aria-label="Mode">
              {[
                ['exam', 'Exam — answers at the end'],
                ['practice', 'Practice — feedback after each'],
              ].map(([id, label]) => (
                <button key={id} type="button" role="radio" aria-checked={cfg.mode === id} className={cfg.mode === id ? 'is-on' : ''} onClick={() => set({ mode: id })}>
                  {label}
                </button>
              ))}
            </div>
          </div>
          <div className="lc-ex-row">
            <span className="lc-ex-k">Time limit</span>
            <div className="lc-ex-opts">
              <input className="lc-inp lc-ex-num" type="number" min="0" max="600" value={cfg.minutes} onChange={(e) => set({ minutes: Math.max(0, Number(e.target.value) || 0) })} aria-label="Time limit in minutes" />
              <span className="lc-fa lc-xs">minutes · 0 = none</span>
              <label className="lc-ex-chk">
                <input type="checkbox" checked={cfg.shuffle} onChange={(e) => set({ shuffle: e.target.checked })} />
                Shuffle questions and choices
              </label>
            </div>
          </div>
          <div className="lc-ex-row">
            <span className="lc-ex-k">Name</span>
            <input className="lc-inp" value={cfg.name} onChange={(e) => set({ name: e.target.value })} placeholder="Skeletal unit test" aria-label="Exam name" />
          </div>
          <div className="lc-ex-go">
            {saved && <span className="lc-fc-ok lc-xs">{saved}</span>}
            {cfg.id && (
              <button type="button" className="lc-link" onClick={() => setCfg(EMPTY_CFG)}>
                New exam
              </button>
            )}
            <button
              type="button"
              className="lc-btn"
              disabled={!cfg.name.trim() || !match}
              onClick={() => {
                let id = null
                act((x) => {
                  const r = saveExam(x, cfg)
                  id = r.id
                  return r.learning
                })
                setCfg((c) => ({ ...c, id: c.id ?? id }))
                setSaved('Saved')
              }}
            >
              {cfg.id ? 'Save changes' : 'Save exam'}
            </button>
            <button type="button" className="lc-btn lc-btn-p" disabled={!match || !!l.attempt} onClick={() => startCfg({ ...cfg, name: cfg.name.trim() || 'Exam' })}>
              ▶ Start · {n} Q{n === 1 ? '' : 's'}
              {cfg.minutes ? ` · ${cfg.minutes} min` : ''}
            </button>
          </div>
        </div>
      )}
    </Panel>
  )
}

function ResultsChart({ results }) {
  if (results.length < 2) return <p className="lc-empty">Take two or more exams to see a line.</p>
  const W = 360
  const H = 130
  const L0 = 26
  const x = (i) => L0 + 8 + (i * (W - L0 - 16)) / (results.length - 1)
  const y = (p) => 8 + ((100 - p) / 100) * (H - 16)
  const pts = results.map((r, i) => [x(i), y(resultScore(r)), resultScore(r), r])
  return (
    <svg className="lc-chart" viewBox={`0 0 ${W} ${H + 14}`} role="img" aria-label="Exam scores over time" data-testid="learning-results-chart">
      <line x1={L0} x2={W} y1={y(0)} y2={y(0)} className="lc-axis" />
      <line x1={L0} x2={W} y1={y(PASS_MARK)} y2={y(PASS_MARK)} className="lc-ex-pass" />
      <text x={W - 2} y={y(PASS_MARK) - 4} textAnchor="end" className="lc-ax-t">
        pass {PASS_MARK}%
      </text>
      <text x="0" y={y(100) + 3} className="lc-ax-t">
        100
      </text>
      <text x="0" y={y(50) + 3} className="lc-ax-t">
        50
      </text>
      <polyline points={pts.map(([a, b]) => `${a},${b}`).join(' ')} className="lc-ex-line" />
      {pts.map(([a, b, p, r]) => (
        <g key={r.id}>
          <circle cx={a} cy={b} r="3" className="lc-ex-dot">
            <title>{`${r.name} · ${shortDate(r.date)}: ${p}%`}</title>
          </circle>
          <text x={a} y={b - 7} textAnchor="middle" className="lc-ax-t">
            {p}
          </text>
        </g>
      ))}
    </svg>
  )
}

function SavedExams({ l, narrow, startCfg, act, edit }) {
  const exams = l.exams ?? []
  if (!exams.length) {
    return (
      <Panel title="Saved exams">
        <p className="lc-empty">Build an exam on the Question bank tab and press Save exam to keep it here for later.</p>
      </Panel>
    )
  }
  return (
    <Panel title="Saved exams" right={exams.length} flush testId="learning-saved-exams">
      <div className="lc-tbl-wrap">
        <table className="lc-tbl">
          <thead>
            <tr>
              <th>Name</th>
              {!narrow && <th>Subjects</th>}
              <th className="r">Qs</th>
              {!narrow && <th>Mode</th>}
              {!narrow && <th className="r">Time</th>}
              <th />
            </tr>
          </thead>
          <tbody>
            {exams.map((e) => (
              <tr key={e.id}>
                <td>
                  <b>{e.name}</b>
                </td>
                {!narrow && <td className="lc-fa">{e.subjectIds.map((id) => subjectOf(l, id)?.name).filter(Boolean).join(', ') || 'All'}</td>}
                <td className="r lc-n">{e.count}</td>
                {!narrow && <td className="lc-fa">{e.mode === 'practice' ? 'Practice' : 'Exam'}</td>}
                {!narrow && <td className="r lc-n lc-fa">{e.minutes ? `${e.minutes} min` : '—'}</td>}
                <td className="r lc-ex-acts">
                  <button type="button" className="lc-link" onClick={() => edit(e)}>
                    Edit
                  </button>
                  <button type="button" className="lc-link lc-danger" onClick={() => act((x) => removeExam(x, e.id))} aria-label={`Delete ${e.name}`}>
                    Delete
                  </button>
                  <button type="button" className="lc-btn lc-btn-q" disabled={!!l.attempt} onClick={() => startCfg(e)} aria-label={`Start ${e.name}`}>
                    Start
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  )
}

function ResultsList({ l, narrow, openResult }) {
  const results = resultsInOrder(l)
  if (!results.length) {
    return (
      <Panel title="Results">
        <p className="lc-empty">Your exam and practice results show here.</p>
      </Panel>
    )
  }
  return (
    <Panel title="Results" right={results.length} flush testId="learning-results">
      <div className="lc-tbl-wrap">
        <table className="lc-tbl">
          <thead>
            <tr>
              <th>Date</th>
              <th>Exam</th>
              {!narrow && <th>Mode</th>}
              <th className="r">Score</th>
              {!narrow && <th className="r">Correct</th>}
              {!narrow && <th className="r">Time</th>}
            </tr>
          </thead>
          <tbody>
            {results.map((r) => {
              const p = resultScore(r)
              return (
                <tr key={r.id} className="lc-click" onClick={() => openResult(r.id)}>
                  <td className="lc-n lc-fa">{shortDate(r.date)}</td>
                  <td>
                    <button type="button" className="lc-link lc-t-title" onClick={(e) => (e.stopPropagation(), openResult(r.id))}>
                      {r.name}
                    </button>
                  </td>
                  {!narrow && <td className="lc-fa">{r.mode === 'practice' ? 'Practice' : 'Exam'}</td>}
                  <td className={`r lc-n ${p >= PASS_MARK ? 'lc-ex-ok' : 'lc-ex-bad'}`}>{p}%</td>
                  {!narrow && (
                    <td className="r lc-n lc-fa">
                      {r.items.filter((i) => i.correct).length} / {r.items.length}
                    </td>
                  )}
                  {!narrow && <td className="r lc-n lc-fa">{mins(r.seconds)}</td>}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </Panel>
  )
}

export function ExamsRail({ l, startCfg, openResult, act }) {
  const weak = weakestTopics(l)
  const weakQs = (l.questions ?? []).filter((q) => weak.some((w) => w.topic.id === q.topicId || w.topic.id === topicOf(l, q.topicId)?.parentId)).slice(0, 15)
  const last = resultsInOrder(l)[0]
  return (
    <>
      <RailSection title="Weakest topics" testId="learning-weakest">
        {weak.length === 0 ? (
          <p className="lc-fa lc-xs">Topics you score under 80% on (after a couple of answers) show here.</p>
        ) : (
          <>
            <ul className="lc-rlist">
              {weak.map((w) => (
                <li key={w.topic.id} className="lc-fc-rl">
                  <span>
                    <span className="lc-code">{w.code}</span> {w.topic.name}
                  </span>
                  <span className="lc-n lc-ex-bad">{w.pct}%</span>
                </li>
              ))}
            </ul>
            <button
              type="button"
              className="lc-btn"
              disabled={!!l.attempt || !weakQs.length}
              onClick={() => {
                act((x) => startAttempt(x, { name: 'Weak topics practice', mode: 'practice', questions: weakQs }, new Date()))
                startCfg(null)
              }}
            >
              Practise these · {weakQs.length} Qs
            </button>
          </>
        )}
      </RailSection>
      <RailSection title="Saved exams">
        {(l.exams ?? []).length === 0 ? (
          <p className="lc-fa lc-xs">Exams you save show here, ready to start.</p>
        ) : (
          <ul className="lc-rlist">
            {(l.exams ?? []).map((e) => (
              <li key={e.id} className="lc-fc-rl">
                <button type="button" className="lc-link" disabled={!!l.attempt} onClick={() => startCfg(e)}>
                  {e.name}
                </button>
                <span className="lc-fa lc-xs">
                  {e.count} Qs{e.minutes ? ` · ${e.minutes} min` : ''}
                </span>
              </li>
            ))}
          </ul>
        )}
      </RailSection>
      {last && (
        <RailSection title="Last result">
          <button type="button" className="lc-ex-last" onClick={() => openResult(last.id)}>
            <b>
              {resultScore(last)}
              <small>%</small>
            </b>
            <span className="lc-fa lc-xs">
              {last.name} · {shortDate(last.date)} · {last.items.filter((i) => i.correct).length} of {last.items.length} · {mins(last.seconds)}
            </span>
          </button>
        </RailSection>
      )}
    </>
  )
}

// ---------- Taking an exam ----------

function AnswerInput({ q, item, locked, onAnswer }) {
  const order = item.order ?? q.choices.map((_, i) => i)
  if (q.type === 'mcq' || q.type === 'tf') {
    const opts = q.type === 'mcq' ? order.map((ci) => [ci, q.choices[ci]]) : [[true, 'True'], [false, 'False']]
    return (
      <div className="lc-ex-choices" role="radiogroup" aria-label="Answer">
        {opts.map(([v, label], i) => {
          const on = item.response === v
          const right = locked && (q.type === 'mcq' ? v === q.answer : v === q.answer)
          return (
            <button
              key={String(v)}
              type="button"
              role="radio"
              aria-checked={on}
              disabled={locked}
              className={`lc-ex-ch ${on ? 'is-on' : ''} ${right ? 'is-right' : ''} ${locked && on && !right ? 'is-wrong' : ''}`}
              onClick={() => onAnswer(v)}
            >
              <span className="lc-ex-l">{LETTERS[i]}</span>
              {label}
            </button>
          )
        })}
      </div>
    )
  }
  if (q.type === 'calc') {
    return (
      <label className="lc-ex-calc">
        <input className="lc-inp" type="number" inputMode="decimal" step="any" value={item.response ?? ''} disabled={locked} onChange={(e) => onAnswer(e.target.value === '' ? null : e.target.value)} aria-label="Your answer" />
        {q.unit && <span>{q.unit}</span>}
      </label>
    )
  }
  return <textarea className="lc-inp lc-ex-short" rows={4} value={item.response ?? ''} disabled={locked} onChange={(e) => onAnswer(e.target.value)} aria-label="Your answer" placeholder="Type your answer" />
}

function Feedback({ l, q, item, act, index }) {
  const auto = autoMark(q, item.response)
  const src = (l.sources ?? []).find((s) => s.id === q.sourceId)
  const ok = auto === null ? item.mark : auto
  return (
    <div className="lc-ex-fb" data-testid="learning-feedback">
      {auto === null ? (
        <>
          <div className="lc-ex-model">
            <b>Model answer:</b> {answerText(q)}
          </div>
          {item.mark === null ? (
            <div className="lc-ex-markbtns">
              <span className="lc-xs lc-fa">Did you get it?</span>
              <button type="button" className="lc-btn lc-ex-yes" onClick={() => act((x) => patchItem(x, index, { mark: true }))}>
                ✓ I got it right
              </button>
              <button type="button" className="lc-btn lc-ex-no" onClick={() => act((x) => patchItem(x, index, { mark: false }))}>
                ✗ I got it wrong
              </button>
            </div>
          ) : (
            <div className={item.mark ? 'lc-ex-ok' : 'lc-ex-bad'}>{item.mark ? 'Marked right' : 'Marked wrong'}</div>
          )}
        </>
      ) : (
        <div className={ok ? 'lc-ex-ok' : 'lc-ex-bad'}>
          <b>{ok ? '✓ Right' : '✗ Not quite'}</b>
          {!ok && ` — the answer is ${answerText(q)}`}
        </div>
      )}
      {q.explanation && <p className="lc-ex-exp">{q.explanation}</p>}
      {(src || q.page) && (
        <p className="lc-fa lc-xs">
          {src ? `${src.code} · ${src.title}` : ''}
          {q.page ? ` p. ${q.page}` : ''}
        </p>
      )}
    </div>
  )
}

export function AttemptView({ l, narrow, act, onFinished, onLeave }) {
  const a = l.attempt
  const [tick, setTick] = useState(() => Date.now())
  const [grid, setGrid] = useState(!narrow)
  const left = a ? secondsLeft(a, new Date(tick)) : null
  useEffect(() => {
    if (!a?.minutes || a.marking) return undefined
    const id = setInterval(() => setTick(Date.now()), 1000)
    return () => clearInterval(id)
  }, [a?.minutes, a?.marking])

  const finish = () => {
    let id = null
    act((x) => {
      const r = finishAttempt(x, new Date())
      id = r.resultId
      return r.learning
    })
    onFinished(id)
  }
  const toMarking = () => {
    if (needsMarking(l).length) act((x) => patchAttempt(x, { marking: true }))
    else finish()
  }
  // Time's up: go straight to marking (or finish).
  const timeUp = left === 0 && !a?.marking
  useEffect(() => {
    if (timeUp) toMarking()
  })

  if (!a) return null
  if (a.marking) return <MarkingView l={l} act={act} finish={finish} />

  const i = Math.min(a.pos, a.items.length - 1)
  const item = a.items[i]
  const q = questionOf(l, item.questionId)
  const go = (n) => act((x) => patchAttempt(x, { pos: Math.max(0, Math.min(a.items.length - 1, n)) }))
  const answered = a.items.filter((it) => it.response != null && it.response !== '').length
  const flagged = a.items.filter((it) => it.flagged).length
  const practice = a.mode === 'practice'
  const locked = practice && item.checked
  const cat = categoryOf(l, subjectOf(l, q?.subjectId)?.categoryId)
  return (
    <div className={`lc-desk lc-ex-att ${grid && !narrow ? 'lc-ex-att-g' : ''}`} data-testid="learning-attempt" style={{ '--c': cat?.color }}>
      <div className="lc-ex-head">
        <div>
          <div className="lc-ex-k">
            {practice ? 'PRACTICE' : 'EXAM'} · {a.name} · {a.items.length} questions
          </div>
          <h1>Question {i + 1}</h1>
        </div>
        {left != null && (
          <div className={`lc-ex-time ${left < 300 ? 'is-low' : ''}`} aria-label="Time left">
            <b>{clock(left)}</b>
            <span>left of {a.minutes}:00</span>
          </div>
        )}
      </div>
      <div className="lc-fc-prog" aria-hidden="true">
        <i style={{ width: `${(answered / a.items.length) * 100}%` }} />
      </div>
      <div className="lc-ex-body">
        <div className="lc-ex-q">
          {q ? (
            <>
              <div className="lc-fa lc-xs lc-ex-meta">
                <TypeTag type={q.type} /> {qRef(l, q)}
              </div>
              <div className="lc-ex-prompt">{q.prompt}</div>
              <AnswerInput q={q} item={item} locked={locked} onAnswer={(v) => act((x) => patchItem(x, i, { response: v }))} />
              {practice && item.checked && <Feedback l={l} q={q} item={item} act={act} index={i} />}
            </>
          ) : (
            <p className="lc-empty">This question was deleted.</p>
          )}
          <div className="lc-ex-nav">
            <button type="button" className="lc-btn" disabled={i === 0} onClick={() => go(i - 1)}>
              ‹ {narrow ? '' : 'Previous'}
            </button>
            <button type="button" className={`lc-btn ${item.flagged ? 'is-on' : ''}`} aria-pressed={item.flagged} onClick={() => act((x) => patchItem(x, i, { flagged: !item.flagged }))}>
              ⚑ {narrow ? 'Flag' : 'Flag for review'}
            </button>
            {narrow && (
              <button type="button" className="lc-btn" onClick={() => setGrid((g) => !g)} aria-expanded={grid}>
                1–{a.items.length} ▦
              </button>
            )}
            {practice && !item.checked ? (
              <button type="button" className="lc-btn lc-btn-p" disabled={item.response == null || item.response === ''} onClick={() => act((x) => patchItem(x, i, { checked: true }))}>
                Check
              </button>
            ) : i < a.items.length - 1 ? (
              <button type="button" className="lc-btn lc-btn-p" onClick={() => go(i + 1)}>
                Next ›
              </button>
            ) : (
              <button type="button" className="lc-btn lc-btn-p" onClick={toMarking}>
                Finish
              </button>
            )}
          </div>
          {!practice && (
            <p className="lc-fa lc-xs lc-ex-help">
              <TypeTag type="short" /> answers are typed, then you mark them right or wrong against the model answer when you finish. <TypeTag type="calc" /> answers are numbers checked within the tolerance you set.
            </p>
          )}
        </div>
        {grid && (
          <aside className="lc-ex-navi" data-testid="learning-navigator">
            <div className="lc-pn-h">
              <h3 className="lc-lab">Navigator</h3>
              <span className="lc-pn-r">
                {answered} answered · {flagged} flagged
              </span>
            </div>
            <div className="lc-ex-grid">
              {a.items.map((it, k) => (
                <button
                  key={k}
                  type="button"
                  className={`${it.response != null && it.response !== '' ? 'is-ans' : ''} ${it.flagged ? 'is-flag' : ''} ${k === i ? 'is-cur' : ''}`}
                  onClick={() => (go(k), narrow && setGrid(false))}
                  aria-label={`Question ${k + 1}${it.flagged ? ', flagged' : ''}${it.response != null && it.response !== '' ? ', answered' : ''}`}
                >
                  {k + 1}
                </button>
              ))}
            </div>
            <div className="lc-ex-navi-ft">
              <button type="button" className="lc-link" onClick={onLeave}>
                Leave for now
              </button>
              <button type="button" className="lc-btn" onClick={toMarking}>
                Finish {practice ? 'practice' : 'exam'}
              </button>
            </div>
          </aside>
        )}
      </div>
    </div>
  )
}

function MarkingView({ l, act, finish }) {
  const a = l.attempt
  const list = a.items.map((it, i) => ({ it, i, q: questionOf(l, it.questionId) })).filter(({ q, it }) => q && autoMark(q, it.response) === null)
  const left = list.filter(({ it }) => it.mark === null).length
  return (
    <div className="lc-desk" data-testid="learning-marking">
      <div className="lc-ttl">
        <div>
          <h1>Mark your short answers</h1>
          <div className="lc-meta">Compare each answer with your model answer and mark it. Everything else is marked for you.</div>
        </div>
        <div className="lc-ttl-btns">
          <button type="button" className="lc-btn lc-btn-p" disabled={left > 0} onClick={finish}>
            {left ? `${left} to mark` : 'See results'}
          </button>
        </div>
      </div>
      {list.map(({ it, i, q }) => (
        <section key={i} className="lc-pn lc-ex-mk">
          <div className="lc-pn-b">
            <div className="lc-fa lc-xs">
              Question {i + 1} · <span className="lc-code">{q.code}</span>
            </div>
            <div className="lc-ex-prompt lc-ex-sm">{q.prompt}</div>
            <div className="lc-ex-pair">
              <div>
                <span className="lc-lab">Your answer</span>
                <p>{it.response}</p>
              </div>
              <div>
                <span className="lc-lab">Model answer</span>
                <p>{answerText(q)}</p>
              </div>
            </div>
            <div className="lc-seg" role="radiogroup" aria-label={`Mark question ${i + 1}`}>
              {[
                [true, '✓ Right'],
                [false, '✗ Wrong'],
              ].map(([v, label]) => (
                <button key={label} type="button" role="radio" aria-checked={it.mark === v} className={it.mark === v ? 'is-on' : ''} onClick={() => act((x) => patchItem(x, i, { mark: v }))}>
                  {label}
                </button>
              ))}
            </div>
          </div>
        </section>
      ))}
    </div>
  )
}

// ---------- Results ----------

export function ResultView({ l, resultId, narrow, openExams, act, onStarted, setConfirm, setForm }) {
  const r = (l.results ?? []).find((x) => x.id === resultId)
  const [made, setMade] = useState(null)
  if (!r) return null
  const p = resultScore(r)
  const right = r.items.filter((i) => i.correct).length
  const prev = previousResult(l, r)
  const diff = prev ? p - resultScore(prev) : null
  const missed = r.items.map((it, k) => ({ it, k, q: questionOf(l, it.questionId) })).filter(({ it, q }) => !it.correct && q)
  const exam = (l.exams ?? []).find((e) => e.id === r.examId)
  const madeAlready = new Set((l.cards ?? []).map((c) => c.origin))
  const cardable = missed.filter(({ q }) => !madeAlready.has(`q:${q.id}`)).length
  const retake = () => {
    if (exam) act((x) => startExam(x, exam, new Date()))
    else act((x) => startAttempt(x, { name: r.name, mode: r.mode, questions: r.items.map((i) => questionOf(l, i.questionId)).filter(Boolean) }, new Date()))
    onStarted()
  }
  return (
    <div className="lc-desk lc-ex-res" data-testid="learning-result">
      {!narrow && (
        <div className="lc-crumb">
          <button type="button" className="lc-link" onClick={() => openExams('results')}>
            Exams
          </button>
          <i>›</i>Results<i>›</i>
          {r.name} · {shortDate(r.date)}
        </div>
      )}
      <div className="lc-ttl">
        <div>
          <h1>
            {r.name} — {p}%
          </h1>
          <div className="lc-meta">
            {right} of {r.items.length} correct · {mins(r.seconds)} · {r.mode === 'practice' ? 'practice' : 'exam'} mode · {p >= PASS_MARK ? `passed (${PASS_MARK}% to pass)` : `under the ${PASS_MARK}% pass mark`}
            {prev && ` · ${diff >= 0 ? 'up' : 'down'} from ${resultScore(prev)}% last time`}
          </div>
        </div>
        <div className="lc-ttl-btns">
          <button type="button" className="lc-btn" disabled={!!l.attempt} onClick={retake}>
            Retake
          </button>
          {missed.length > 0 && setForm && <AskClaude tools={['explain']} label="Explain what I missed" onPick={() => setForm({ type: 'ai', src: { kind: 'result', id: r.id }, tool: 'explain' })} />}
          {missed.length > 0 && (
            <button
              type="button"
              className="lc-btn"
              disabled={!!l.attempt}
              onClick={() => {
                act((x) => startAttempt(x, { name: `${r.name} — missed`, mode: 'practice', questions: missed.map(({ q }) => q) }, new Date()))
                onStarted()
              }}
            >
              Practise the {missed.length} missed
            </button>
          )}
          {cardable > 0 && (
            <button
              type="button"
              className="lc-btn lc-btn-p"
              onClick={() => {
                let n = 0
                act((x) => {
                  const res = cardsFromMisses(x, r.id, new Date())
                  n = res.count
                  return res.learning
                })
                setMade(n)
              }}
            >
              Make {cardable} flashcard{cardable === 1 ? '' : 's'} from misses
            </button>
          )}
        </div>
      </div>
      {made != null && (
        <p className="lc-fc-ok" role="status">
          {made} flashcard{made === 1 ? '' : 's'} added — they're in today's review queue.
        </p>
      )}
      <div className="lc-strip">
        <div>
          <b>{p}%</b>
          <span>score</span>
        </div>
        <div>
          <b>
            {right} / {r.items.length}
          </b>
          <span>correct</span>
        </div>
        <div>
          <b>{clock(Math.round(r.seconds / Math.max(1, r.items.length)))}</b>
          <span>avg per question</span>
        </div>
        <div>
          <b>{diff == null ? '—' : `${diff >= 0 ? '+' : ''}${diff}`}</b>
          <span>points vs last attempt</span>
        </div>
      </div>
      <div className={narrow ? 'lc-cols' : 'lc-cols lc-ex-rc'}>
        <Panel title="Missed questions" right={missed.length} flush testId="learning-missed">
          {missed.length === 0 ? (
            <p className="lc-empty">Nothing missed — well done.</p>
          ) : (
            missed.map(({ it, q }) => {
              const src = (l.sources ?? []).find((s) => s.id === q.sourceId)
              return (
                <div key={q.id} className="lc-ex-miss">
                  <div className="lc-fa lc-xs">
                    <span className="lc-code">{q.code}</span> <TypeTag type={q.type} /> {qRef(l, q)}
                  </div>
                  <div className="lc-ex-prompt lc-ex-sm">{q.prompt}</div>
                  <div className="lc-ex-yours">
                    <span aria-hidden="true">✗</span> Your answer: {responseText(q, it.response)}
                  </div>
                  <div className="lc-ex-right">
                    <span aria-hidden="true">✓</span> {q.type === 'short' ? 'Model answer' : 'Answer'}: {answerText(q)}
                  </div>
                  {(q.explanation || src || q.page) && (
                    <p className="lc-fa lc-xs">
                      {q.explanation}
                      {(src || q.page) && ` · ${src ? src.code : ''}${q.page ? ` p. ${q.page}` : ''}`}
                    </p>
                  )}
                </div>
              )
            })
          )}
        </Panel>
        <Panel title="By topic" flush testId="learning-by-topic">
          <table className="lc-tbl lc-tbl-tight">
            <thead>
              <tr>
                <th>Topic</th>
                <th className="r">Score</th>
              </tr>
            </thead>
            <tbody>
              {resultByTopic(l, r).map((t) => {
                const pct = Math.round((t.correct / t.total) * 100)
                return (
                  <tr key={t.key}>
                    <td>
                      <span className="lc-code">{t.code}</span> {t.name}
                    </td>
                    <td className={`r lc-n ${pct >= 80 ? 'lc-ex-ok' : 'lc-ex-bad'}`}>
                      {t.correct}/{t.total}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          <p className="lc-fa lc-xs lc-pn-b">Topics under 80% show under Weakest topics, with one tap to practise them.</p>
        </Panel>
      </div>
      <div className="lc-ws-ft">
        <button
          type="button"
          className="lc-link lc-danger"
          onClick={() =>
            setConfirm({
              title: 'Delete this result?',
              message: 'Its score leaves your results and question statistics. Study time already logged stays.',
              run: () => {
                act((x) => removeResult(x, r.id))
                openExams('results')
              },
            })
          }
        >
          Delete result
        </button>
      </div>
    </div>
  )
}

// ---------- Question form ----------

export function QuestionForm({ l, questionId, subjectId, onClose, act, setConfirm }) {
  const q = questionOf(l, questionId)
  const [f, setF] = useState(() =>
    q
      ? { ...q, choices: q.type === 'mcq' ? [...q.choices] : ['', '', '', ''], answer: q.type === 'calc' ? String(q.answer ?? '') : q.answer, tolerance: q.tolerance ?? '', topicId: q.topicId ?? '', sourceId: q.sourceId ?? '' }
      : { type: 'mcq', subjectId: subjectId ?? l.subjects[0]?.id ?? '', topicId: '', level: 'med', prompt: '', choices: ['', '', '', ''], answer: 0, tolerance: '', unit: '', explanation: '', sourceId: '', page: '' },
  )
  const [added, setAdded] = useState(0)
  const set = (p) => setF((x) => ({ ...x, ...p }))
  const setType = (type) => set({ type, answer: type === 'mcq' ? 0 : type === 'tf' ? true : '' })
  const problem = questionProblem(f)
  const topics = l.topics.filter((t) => t.subjectId === f.subjectId)
  const save = (again) => {
    if (problem) return
    act((x) => saveQuestion(x, { ...f, id: q?.id }, new Date()).learning)
    if (again) {
      setAdded((n) => n + 1)
      set({ prompt: '', choices: ['', '', '', ''], answer: f.type === 'mcq' ? 0 : f.type === 'tf' ? true : '', explanation: '', page: '' })
    } else onClose()
  }
  return (
    <Modal title={q ? `Edit ${q.code}` : 'New question'} onClose={onClose} width={600}>
      <form
        className="form"
        data-testid="learning-question-form"
        onSubmit={(e) => {
          e.preventDefault()
          save(false)
        }}
      >
        <div className="lc-seg" role="radiogroup" aria-label="Question type">
          {Q_TYPES.map((t) => (
            <button key={t} type="button" role="radio" aria-checked={f.type === t} className={f.type === t ? 'is-on' : ''} onClick={() => setType(t)}>
              {Q_TYPE_LABELS[t]}
            </button>
          ))}
        </div>
        <label className="field">
          <span className="field-label">Question</span>
          <textarea rows={2} value={f.prompt} onChange={(e) => set({ prompt: e.target.value })} autoFocus aria-label="Question" />
        </label>
        {f.type === 'mcq' && (
          <fieldset className="lc-ex-fs">
            <legend className="field-label">Choices — tick the right one</legend>
            {f.choices.map((c, i) => (
              <div key={i} className="lc-ex-chrow">
                <input type="radio" name="right-choice" checked={Number(f.answer) === i} onChange={() => set({ answer: i })} aria-label={`Choice ${LETTERS[i]} is right`} />
                <span className="lc-ex-l">{LETTERS[i]}</span>
                <input type="text" value={c} onChange={(e) => set({ choices: f.choices.map((x, k) => (k === i ? e.target.value : x)) })} aria-label={`Choice ${LETTERS[i]}`} />
                {f.choices.length > 2 && (
                  <button type="button" className="lc-link" onClick={() => set({ choices: f.choices.filter((_, k) => k !== i), answer: Number(f.answer) > i ? Number(f.answer) - 1 : Number(f.answer) === i ? 0 : f.answer })} aria-label={`Remove choice ${LETTERS[i]}`}>
                    ✕
                  </button>
                )}
              </div>
            ))}
            {f.choices.length < 8 && (
              <button type="button" className="lc-link" onClick={() => set({ choices: [...f.choices, ''] })}>
                ＋ Choice
              </button>
            )}
          </fieldset>
        )}
        {f.type === 'tf' && (
          <div className="lc-seg" role="radiogroup" aria-label="The statement is">
            {[
              [true, 'True'],
              [false, 'False'],
            ].map(([v, label]) => (
              <button key={label} type="button" role="radio" aria-checked={f.answer === v} className={f.answer === v ? 'is-on' : ''} onClick={() => set({ answer: v })}>
                {label}
              </button>
            ))}
          </div>
        )}
        {f.type === 'short' && (
          <label className="field">
            <span className="field-label">Model answer</span>
            <textarea rows={2} value={f.answer} onChange={(e) => set({ answer: e.target.value })} aria-label="Model answer" />
          </label>
        )}
        {f.type === 'calc' && (
          <div className="field-row lc-ex-3">
            <label className="field">
              <span className="field-label">Answer</span>
              <input type="number" step="any" value={f.answer} onChange={(e) => set({ answer: e.target.value })} aria-label="Answer" />
            </label>
            <label className="field">
              <span className="field-label">Unit</span>
              <input type="text" value={f.unit} onChange={(e) => set({ unit: e.target.value })} aria-label="Unit" placeholder="atm" />
            </label>
            <label className="field">
              <span className="field-label">± Tolerance</span>
              <input type="number" step="any" min="0" value={f.tolerance} onChange={(e) => set({ tolerance: e.target.value })} aria-label="Tolerance" placeholder="1%" />
            </label>
          </div>
        )}
        <label className="field">
          <span className="field-label">Explanation (optional)</span>
          <textarea rows={2} value={f.explanation} onChange={(e) => set({ explanation: e.target.value })} aria-label="Explanation" />
        </label>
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
            <span className="field-label">Topic</span>
            <select value={f.topicId} onChange={(e) => set({ topicId: e.target.value })} aria-label="Topic">
              <option value="">— Whole subject —</option>
              {topics.map((t) => (
                <option key={t.id} value={t.id}>
                  {topicCode(l, t)} {t.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="field-row lc-ex-3">
          <label className="field">
            <span className="field-label">Level</span>
            <select value={f.level} onChange={(e) => set({ level: e.target.value })} aria-label="Level">
              {LEVELS.map((v) => (
                <option key={v} value={v}>
                  {LEVEL_LABELS[v]}
                </option>
              ))}
            </select>
          </label>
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
          <label className="field">
            <span className="field-label">Page</span>
            <input type="text" value={f.page} onChange={(e) => set({ page: e.target.value })} aria-label="Question page" />
          </label>
        </div>
        {added > 0 && <p className="lc-fa lc-xs">{added} question{added === 1 ? '' : 's'} added.</p>}
        {problem && f.prompt.trim() && <p className="lc-fa lc-xs">{problem}</p>}
        <div className="modal-actions">
          {q && (
            <span className="lc-fc-left">
              <button
                type="button"
                className="lc-link lc-danger"
                onClick={() =>
                  setConfirm({
                    title: `Delete ${q.code}?`,
                    message: 'The question leaves your bank. Past results keep their scores.',
                    run: () => {
                      act((x) => removeQuestion(x, q.id))
                      onClose()
                    },
                  })
                }
              >
                Delete
              </button>
            </span>
          )}
          <button type="button" className="button button-ghost" onClick={onClose}>
            {added ? 'Done' : 'Cancel'}
          </button>
          {!q && (
            <button type="button" className="button button-ghost" disabled={!!problem} onClick={() => save(true)}>
              Save & add another
            </button>
          )}
          <button type="submit" className="button button-primary" disabled={!!problem}>
            {q ? 'Save' : 'Add question'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

