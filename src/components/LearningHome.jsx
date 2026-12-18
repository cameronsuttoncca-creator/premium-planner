// The Learning center's front pages (Step 149, the "6 + 1 + 5" redesign):
// a navy header strip with the eight Learning tabs on every page, the Overview (a greeting band with
// headline numbers and a grid of cards) and the Subjects tab (every subject as a card with a ring).
// The desk's charts now live on Progress (DeskCharts, passed into the analytics page).
import { useState } from 'react'
import { LEARNING_TABS } from '../lib/learningTabs'

const TEST_IDS = { desk: 'overview', subjects: 'subjects', library: 'library', cards: 'cards', exams: 'exams', courses: 'courses', atlas: 'atlas', analytics: 'analytics' }
import { Status, Panel } from './LearningParts'
import { AttentionList } from './LearningAnalytics'
import { shortDate, longDate, stampDate } from './learningFormat'
import { greetingFor, todayKey } from '../lib/dates'
import { queue as cardQueue } from '../lib/flashcards'
import { focusCourse, courseSummary } from '../lib/courses'
import { scoreFigures } from '../lib/scores'
import { attention } from '../lib/analytics'
import { positionText } from '../lib/learningLibrary'
import {
  STATUS_LABELS,
  subjectOf,
  topicOf,
  categoryOf,
  formatMinutes,
  statusCounts,
  timeTotals,
  weeklyMinutes,
  subjectSummary,
  activeWorkspaces,
  categoryStatus,
  openObjectives,
  recentTopics,
  timeBySubject,
  toggleObjective,
} from '../lib/learning'

/** A thin bar split by status: mastered, reviewing, learning, paused. */
export function StatusBar({ counts, label }) {
  const total = counts.total || 0
  const w = (n) => `${total ? (n / total) * 100 : 0}%`
  return (
    <div className="lc-sb" role="img" aria-label={label ?? `${counts.ma} mastered, ${counts.re} reviewing, ${counts.le} learning of ${total}`}>
      <i className="lc-sb-ma" style={{ width: w(counts.ma) }} />
      <i className="lc-sb-re" style={{ width: w(counts.re) }} />
      <i className="lc-sb-le" style={{ width: w(counts.le) }} />
      <i className="lc-sb-pa" style={{ width: w(counts.pa) }} />
    </div>
  )
}

function Ring({ pct, size = 44 }) {
  const r = size / 2 - 4
  const c = 2 * Math.PI * r
  return (
    <svg className="lc-ring" width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
      <circle cx={size / 2} cy={size / 2} r={r} className="lc-ring-bg" />
      <circle cx={size / 2} cy={size / 2} r={r} className="lc-ring-fg" strokeDasharray={`${(pct / 100) * c} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
      <text x="50%" y="50%" dominantBaseline="central" textAnchor="middle">
        {pct}%
      </text>
    </svg>
  )
}

// ---------- Header strip ----------

/**
 * The navy strip on every Learning page. Computer: tabs plus Log session / Study / Course buttons.
 * Phone: the title and a scrolling row of tab pills (only on the tabs' front pages).
 */
export function LearningHeader({ active, narrow, hasCourses, timerOn, onTab, setForm }) {
  const tabs = LEARNING_TABS.filter(([id]) => id !== 'courses' || hasCourses || active === 'courses') // Batch 3: hidden until you make a course
  if (narrow) {
    return (
      <header className="view-header lc-ph-head lc-hd">
        <h1>Learning</h1>
        <div className="lc-hd-tabs" role="tablist" aria-label="Learning sections">
          {tabs.map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={active === id} className={active === id ? 'is-on' : ''} onClick={() => onTab(id)}>
              {label}
            </button>
          ))}
        </div>
        {!hasCourses && active === 'desk' && (
          <button type="button" className="text-button lc-new-course" onClick={() => setForm({ type: 'course' })} data-testid="learning-index-new-course">
            ＋ Make a course
          </button>
        )}
      </header>
    )
  }
  return (
    <header className="lc-hd" data-testid="learning-tabs">
      <div className="lc-hd-top">
        <span className="lc-hd-name">Learning</span>
        <span className="lc-hd-btns">
          {!hasCourses && (
            <button type="button" className="lc-hd-btn" onClick={() => setForm({ type: 'course' })} data-testid="learning-index-new-course">
              ＋ Course
            </button>
          )}
          <button type="button" className="lc-hd-btn" onClick={() => setForm({ type: 'session' })}>
            Log session
          </button>
          {!timerOn && (
            <button type="button" className="lc-hd-btn is-gold" onClick={() => setForm({ type: 'session', timer: true })}>
              ▶ Study
            </button>
          )}
        </span>
      </div>
      <nav className="lc-hd-tabs" aria-label="Learning sections">
        {tabs.map(([id, label]) => (
          <button key={id} type="button" aria-current={active === id ? 'page' : undefined} className={active === id ? 'is-on' : ''} onClick={() => onTab(id)} data-testid={`learning-index-${TEST_IDS[id]}`}>
            {label}
          </button>
        ))}
      </nav>
    </header>
  )
}

// ---------- Overview ----------

const LOG_TAGS = { session: 'Session', status: 'Status', created: 'New', objective: 'Objective' }

function Card({ title, right, onMore, more, children, testId, wide }) {
  return (
    <section className={`lc-oc ${wide ? 'is-wide' : ''}`} data-testid={testId}>
      <div className="lc-oc-h">
        <h3>{title}</h3>
        {right != null && <span className="lc-oc-r">{right}</span>}
      </div>
      <div className="lc-oc-b">{children}</div>
      {onMore && (
        <button type="button" className="lc-link lc-oc-more" onClick={onMore}>
          {more} ›
        </button>
      )}
    </section>
  )
}

export function OverviewPage({ l, now, go, openSubject, openTopic, openCourse, openSource, startReview, onAttention, act }) {
  const today = todayKey(now)
  const totals = timeTotals(l.sessions, now)
  const all = statusCounts(l.topics)
  const learnedPlus = all.le + all.re + all.ma
  const activeSubs = l.subjects.filter((s) => s.status === 'le' || s.status === 're').length
  const last = [...l.sessions].sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt ?? '').localeCompare(a.createdAt ?? ''))[0]
  const lastSub = last ? subjectOf(l, last.subjectId) : null
  const lastTop = last?.topicId ? topicOf(l, last.topicId) : null
  const active = activeWorkspaces(l, now)
  const due = cardQueue(l, {}, now)
  const dueCount = due.filter((c) => c.state !== 'new').length
  const newCount = due.length - dueCount
  const course = focusCourse(l, now)
  const cs = course ? courseSummary(l, course, now) : null
  const reading = (l.sources ?? []).filter((s) => s.status === 'reading').slice(0, 3)
  const sf = scoreFigures(l)
  const items = attention(l, now)
  const objs = openObjectives(l, 6)
  const recent = recentTopics(l, 5)
  const tlCount = (l.timelines ?? []).length
  const trCount = (l.trees ?? []).length

  return (
    <div className="lc-ov" data-testid="learning-desk">
      <div className="lc-band">
        <div className="lc-band-hi">
          <h1>{greetingFor(now)}</h1>
          <div className="lc-band-meta">
            {longDate(today)}
            {last && (
              <>
                {' · Last studied '}
                <button type="button" className="lc-band-link" onClick={() => (lastTop ? openTopic(lastTop.id) : openSubject(lastSub.id))}>
                  {lastTop ? lastTop.name : lastSub?.name}
                </button>
                {` (${shortDate(last.date)})`}
              </>
            )}
          </div>
        </div>
        <div className="lc-band-nums" data-testid="learning-strip">
          <div>
            <b>{l.subjects.length}</b>
            <span>subjects · {activeSubs} active</span>
          </div>
          <div>
            <b>
              {learnedPlus}
              <small> / {all.total}</small>
            </b>
            <span>topics learning or better</span>
          </div>
          <div>
            <b>{formatMinutes(totals.week)}</b>
            <span>this week · {formatMinutes(totals.lastWeek)} last</span>
          </div>
          <div>
            <b>{formatMinutes(totals.year)}</b>
            <span>this year</span>
          </div>
          <div>
            <b>{totals.streak}</b>
            <span>day streak</span>
          </div>
        </div>
      </div>

      {l.subjects.length > 0 && l.topics.length === 0 && l.sessions.length === 0 && (
        <p className="lc-ov-start">
          Getting started: open a subject, add its topics, then log a session or press ▶ Study. Your cards fill in as you go.
        </p>
      )}

      <div className="lc-ov-grid">
        {course && cs && (
          <Card title="Continue course" right={cs.status === 'behind' ? `${cs.behind} days behind` : `${cs.pct}%`} onMore={() => openCourse(course.id)} more="Open course" testId="learning-ov-course">
            <b className="lc-oc-big">{course.name}</b>
            <div className="lc-fa">
              {cs.current ? `Module ${cs.current.n} of ${course.modules.length} · ${cs.current.m.title}` : 'Finished'}
            </div>
            <div className="lc-oc-bar">
              <i style={{ width: `${cs.pct}%` }} />
            </div>
          </Card>
        )}
        <Card title="Flashcards" right={dueCount || newCount ? `${dueCount} due · ${newCount} new` : 'all caught up'} onMore={() => go('cards')} more="Open flashcards" testId="learning-ov-cards">
          <b className="lc-oc-big">{due.length}</b>
          <div className="lc-fa">cards to study today</div>
          {due.length > 0 && (
            <button type="button" className="lc-btn lc-btn-p lc-oc-act" onClick={() => startReview({})}>
              Review now
            </button>
          )}
        </Card>
        <Card title="Reading now" right={reading.length ? `${reading.length}` : null} onMore={() => go('library')} more="Open reading" testId="learning-ov-reading">
          {reading.length === 0 ? (
            <p className="lc-fa">Nothing open. Add a textbook or paper on the Reading tab.</p>
          ) : (
            reading.map((s) => (
              <button key={s.id} type="button" className="lc-ol" onClick={() => openSource(s.id)}>
                <span>{s.title}</span>
                <span className="lc-fa">{positionText(s)}</span>
              </button>
            ))
          )}
        </Card>
        <Card title="Scores vs goals" right={sf.withGoal ? `${sf.atGoal} of ${sf.withGoal} at goal` : null} onMore={() => go('exams', 'scores')} more="Open scores" testId="learning-ov-scores">
          {sf.first?.average != null ? (
            <>
              <b className="lc-oc-big">{sf.first.average}%</b>
              <div className="lc-fa">
                {sf.first.name}
                {sf.first.goalAverage != null ? ` · goal ${sf.first.goalAverage}%` : ''}
              </div>
            </>
          ) : (
            <p className="lc-fa">{sf.total ? `${sf.total} scores logged.` : 'Log a practice score or take an exam to see how you’re doing.'}</p>
          )}
        </Card>
        <Card title="Needs a look" right={items.length ? `${items.length}` : null} onMore={items.length > 3 ? () => go('analytics') : null} more={`See all ${items.length}`} testId="learning-ov-attention" wide>
          <AttentionList items={items} onAction={onAttention} limit={3} />
        </Card>
        <Card title="Timelines & trees" right={tlCount + trCount ? `${tlCount} timelines · ${trCount} trees` : null} onMore={() => go('atlas')} more="Open timelines" testId="learning-ov-atlas">
          {tlCount + trCount === 0 ? (
            <p className="lc-fa">Build a timeline of events or a family tree from any subject.</p>
          ) : (
            [...(l.timelines ?? []), ...(l.trees ?? [])].slice(0, 3).map((x) => (
              <div key={x.id} className="lc-ol is-static">
                <span>{x.name}</span>
                <span className="lc-fa">{subjectOf(l, x.subjectId)?.name ?? ''}</span>
              </div>
            ))
          )}
        </Card>
      </div>

      <div className="lc-ov-cols">
        <Card title="In progress" right={`${active.length} of ${l.subjects.length}`} testId="learning-active" wide>
          {active.length === 0 ? (
            <p className="lc-empty">Nothing in progress yet. Open a subject on the Subjects tab, add its topics, then log a session or press ▶ Study.</p>
          ) : (
            active.map((r) => (
              <button key={r.subject.id} type="button" className="lc-cl" onClick={() => openSubject(r.subject.id)} style={{ '--c': categoryOf(l, r.subject.categoryId)?.color }}>
                <span className="lc-cl-dot" aria-hidden="true" />
                <span className="lc-cl-main">
                  <b>{r.subject.name}</b>
                  <span className="lc-fa">{r.next ? `Next: ${r.next.name}` : `${r.topics} topics`}</span>
                </span>
                <Status s={r.subject.status} />
                <span className="lc-cl-bar">
                  <StatusBar counts={r.counts} />
                  <span className="lc-fa">
                    {r.learned}/{r.topics}
                  </span>
                </span>
                <span className="lc-fa lc-cl-time">
                  {formatMinutes(r.minutes30)} · 30 d{r.last ? ` · ${shortDate(r.last)}` : ''}
                </span>
              </button>
            ))
          )}
        </Card>
        <div className="lc-ov-side">
          <Card title="Open objectives" testId="learning-ov-objectives">
            {objs.length === 0 ? (
              <p className="lc-fa">Objectives you add to topics appear here until you tick them off.</p>
            ) : (
              objs.map(({ topic, objective }) => (
                <div key={objective.id} className="lc-obj">
                  <input type="checkbox" checked={false} onChange={() => act((x) => toggleObjective(x, topic.id, objective.id, new Date()))} aria-label={`Done: ${objective.text}`} />
                  <span>
                    {objective.text}
                    <button type="button" className="lc-link lc-xs lc-fa lc-block" onClick={() => openTopic(topic.id)}>
                      {topic.name}
                    </button>
                  </span>
                </div>
              ))
            )}
          </Card>
          <Card title="Recently studied" testId="learning-ov-recent">
            {recent.length === 0 ? (
              <p className="lc-fa">Topics you log time on appear here.</p>
            ) : (
              recent.map(({ topic, date }) => (
                <button key={topic.id} type="button" className="lc-ol" onClick={() => openTopic(topic.id)}>
                  <span>{topic.name}</span>
                  <span className="lc-fa">{shortDate(date)}</span>
                </button>
              ))
            )}
          </Card>
        </div>
      </div>

      <h2 className="lc-ov-h2">Your library</h2>
      <div className="lc-ov-cats">
        {categoryStatus(l).map(({ category: c, counts }) => {
          const subs = l.subjects.filter((s) => s.categoryId === c.id)
          const pct = counts.total ? Math.round(((counts.le + counts.re + counts.ma) / counts.total) * 100) : 0
          return (
            <section key={c.id} className="lc-cat-card" style={{ '--c': c.color }}>
              <div className="lc-cat-h">
                <b>{c.name}</b>
                <span className="lc-fa">
                  {subs.length} subjects · {pct}%
                </span>
              </div>
              <div className="lc-cat-subs">
                {subs.map((s) => (
                  <button key={s.id} type="button" className="lc-chip" onClick={() => openSubject(s.id)}>
                    {s.name}
                  </button>
                ))}
              </div>
            </section>
          )
        })}
        <button type="button" className="lc-cat-add" onClick={() => go('subjects')}>
          All subjects ›
        </button>
      </div>

      <Card title="Activity" right={l.log.length ? `latest ${Math.min(12, l.log.length)}` : null} testId="learning-log" wide>
        {l.log.length === 0 ? (
          <p className="lc-empty">New subjects, status changes, objectives and study sessions are recorded here.</p>
        ) : (
          l.log.slice(0, 12).map((e) => (
            <div key={e.id} className="lc-act">
              <span className="lc-fa lc-act-d">{shortDate(stampDate(e.at))}</span>
              <span className={`lc-tag lc-tag-${e.type}`}>{LOG_TAGS[e.type] ?? e.type}</span>
              <span>
                {e.topicId && topicOf(l, e.topicId) ? (
                  <button type="button" className="lc-link" onClick={() => openTopic(e.topicId)}>
                    {e.text}
                  </button>
                ) : e.subjectId && subjectOf(l, e.subjectId) ? (
                  <button type="button" className="lc-link" onClick={() => openSubject(e.subjectId)}>
                    {e.text}
                  </button>
                ) : (
                  e.text
                )}
              </span>
            </div>
          ))
        )}
      </Card>
    </div>
  )
}

// ---------- Subjects ----------

export function SubjectsPage({ l, now, openSubject, setForm }) {
  const [q, setQ] = useState('')
  const [cat, setCat] = useState('all')
  const needle = q.trim().toLowerCase()
  const match = (s) => !needle || s.name.toLowerCase().includes(needle) || l.topics.some((t) => t.subjectId === s.id && t.name.toLowerCase().includes(needle))
  const cats = l.categories.filter((c) => cat === 'all' || c.id === cat)
  const topics = l.topics.filter((t) => !t.parentId).length
  const subtopics = l.topics.length - topics
  return (
    <div className="lc-subjs" data-testid="learning-subjects">
      <div className="lc-subjs-top">
        <div>
          <h1>Subjects</h1>
          <div className="lc-fa">
            {l.subjects.length} subjects · {topics} topics · {subtopics} subtopics
          </div>
        </div>
        <div className="lc-subjs-btns">
          <button type="button" className="lc-btn" onClick={() => setForm({ type: 'category' })}>
            ＋ Category
          </button>
          <button type="button" className="lc-btn lc-btn-p" onClick={() => setForm({ type: 'subject' })}>
            ＋ Subject
          </button>
        </div>
      </div>
      <div className="lc-subjs-filter">
        <input type="search" className="lc-in" placeholder="Find a subject or topic" aria-label="Find a subject or topic" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="lc-chips" role="group" aria-label="Category">
          <button type="button" className={`lc-chip ${cat === 'all' ? 'is-on' : ''}`} aria-pressed={cat === 'all'} onClick={() => setCat('all')}>
            All
          </button>
          {l.categories.map((c) => (
            <button key={c.id} type="button" className={`lc-chip ${cat === c.id ? 'is-on' : ''}`} aria-pressed={cat === c.id} onClick={() => setCat(c.id)} style={{ '--c': c.color }}>
              <span className="lc-sw" aria-hidden="true" /> {c.name}
            </button>
          ))}
        </div>
      </div>
      {cats.map((c) => {
        const subs = l.subjects.filter((s) => s.categoryId === c.id && match(s))
        if (needle && !subs.length) return null
        return (
          <section key={c.id} className="lc-subjs-cat" style={{ '--c': c.color }}>
            <div className="lc-subjs-cat-h">
              <h2>
                <span className="lc-sw" aria-hidden="true" /> {c.name}
              </h2>
              <button type="button" className="lc-link" onClick={() => setForm({ type: 'subject', categoryId: c.id })}>
                ＋ Subject
              </button>
              <button type="button" className="lc-tr-edit" onClick={() => setForm({ type: 'category', category: c })} aria-label={`Edit category ${c.name}`}>
                ⋯
              </button>
            </div>
            <div className="lc-subjs-grid">
              {subs.map((s) => {
                const r = subjectSummary(l, s.id, now)
                const pct = r.topics ? Math.round((r.learned / r.topics) * 100) : 0
                const dueN = cardQueue(l, { subjectId: s.id }, now).length
                return (
                  <button key={s.id} type="button" className="lc-subj-card" onClick={() => openSubject(s.id)}>
                    <span className="lc-subj-1">
                      <b>{s.name}</b>
                      <Status s={s.status} />
                    </span>
                    <span className="lc-subj-2">
                      <Ring pct={pct} />
                      <span className="lc-subj-facts">
                        <span>
                          {r.learned} of {r.topics} topics
                        </span>
                        <span>{dueN ? `${dueN} cards due` : 'no cards due'}</span>
                        <span className="lc-fa">{r.last ? `Last ${shortDate(r.last)}` : 'Not studied yet'}</span>
                      </span>
                    </span>
                  </button>
                )
              })}
              {!subs.length && <p className="lc-fa">No subjects here yet.</p>}
            </div>
          </section>
        )
      })}
    </div>
  )
}

// ---------- Progress: the desk's charts ----------

export function WeekChart({ weeks }) {
  const max = Math.max(60, ...weeks.map((w) => w.minutes))
  const W = 360
  const H = 120
  const L0 = 34
  const bw = (W - L0) / weeks.length
  return (
    <svg className="lc-chart" viewBox={`0 0 ${W} ${H + 18}`} role="img" aria-label={`Study time for the last ${weeks.length} weeks`}>
      <line x1={L0} x2={W} y1={H} y2={H} className="lc-axis" />
      <line x1={L0} x2={W} y1={H / 2} y2={H / 2} className="lc-grid" />
      <text x="0" y={H / 2 + 3} className="lc-ax-t">
        {formatMinutes(max / 2)}
      </text>
      {weeks.map((w, i) => {
        const h = (w.minutes / max) * (H - 6)
        return (
          <g key={w.start}>
            <rect x={L0 + i * bw + 3} y={H - h} width={bw - 6} height={h} className={i === weeks.length - 1 ? 'lc-bar is-now' : 'lc-bar'}>
              <title>{`Week ${w.week}: ${formatMinutes(w.minutes)}`}</title>
            </rect>
            <text x={L0 + i * bw + bw / 2} y={H + 13} textAnchor="middle" className="lc-ax-t">
              {w.week}
            </text>
          </g>
        )
      })}
    </svg>
  )
}

/** Study time over 12 weeks, topic status by category and time by subject (30 days), shown on Progress. */
export function DeskCharts({ l, now, openSubject }) {
  const weeks = weeklyMinutes(l.sessions, now, 12)
  const cats = categoryStatus(l)
  const time = timeBySubject(l, now, 30)
  const max = Math.max(1, ...time.map((r) => r.minutes))
  return (
    <div className="lc-an-charts lc-desk-charts">
      <Panel title="Study time · 12 weeks" right={`${formatMinutes(weeks.reduce((a, w) => a + w.minutes, 0))} total`} testId="learning-weeks">
        <WeekChart weeks={weeks} />
      </Panel>
      <Panel title="Topic status by category" testId="learning-cat-status">
        {cats.map(({ category: c, counts }) => (
          <div key={c.id} className="lc-catrow" style={{ '--c': c.color }}>
            <span>
              <span className="lc-sw" aria-hidden="true" /> {c.name}
            </span>
            <StatusBar counts={counts} />
            <span className="lc-fa">
              {counts.ma} of {counts.total} mastered
            </span>
          </div>
        ))}
        <div className="lc-key">
          {['ma', 're', 'le', 'pa'].map((k) => (
            <span key={k}>
              <i className={`lc-sb-${k}`} /> {STATUS_LABELS[k]}
            </span>
          ))}
        </div>
      </Panel>
      <Panel title="Time by subject · 30 days" testId="learning-time30">
        {time.length === 0 ? (
          <p className="lc-fa lc-xs">No study logged in the last 30 days.</p>
        ) : (
          time.slice(0, 8).map(({ subject, minutes }) => (
            <button key={subject.id} type="button" className="lc-tbs" onClick={() => openSubject(subject.id)} style={{ '--c': categoryOf(l, subject.categoryId)?.color }}>
              <span className="lc-tbs-top">
                <span>{subject.name}</span>
                <span className="lc-n">{formatMinutes(minutes)}</span>
              </span>
              <span className="lc-tbs-bar">
                <i style={{ width: `${(minutes / max) * 100}%` }} />
              </span>
            </button>
          ))
        )}
      </Panel>
    </div>
  )
}
