// The Learning center's front pages. Step 151 (Direction A, "five rooms"): a navy header strip with the
// five tabs (Today, Subjects, Library, Practice, Progress), the Today page and the Subjects page
// (subjects you're studying first; the ones not started fold underneath by category).
// The desk's charts now live on Progress (DeskCharts, passed into the analytics page).
import { useState } from 'react'
import { LEARNING_TABS } from '../lib/learningTabs'

const TEST_IDS = { desk: 'today', subjects: 'subjects', library: 'library', practice: 'practice', analytics: 'progress' }
import { Status, Panel } from './LearningParts'
import { AttentionList } from './LearningAnalytics'
import { shortDate, longDate } from './learningFormat'
import { greetingFor, todayKey } from '../lib/dates'
import { queue as cardQueue, estimateMinutes } from '../lib/flashcards'
import { ItemRow } from './LearningCourses'
import { focusCourse, courseSummary } from '../lib/courses'
import { attention } from '../lib/analytics'
import { positionText } from '../lib/learningLibrary'
import {
  STATUS_LABELS,
  subjectOf,
  topicOf,
  categoryOf,
  formatMinutes,
  timeTotals,
  weeklyMinutes,
  subjectSummary,
  categoryStatus,
  recentTopics,
  timeBySubject,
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
 * The navy strip on every Learning page. Computer: the five tabs plus Log session / Study.
 * Phone: the title and a row of tab pills (only on the tabs' front pages).
 */
export function LearningHeader({ active, narrow, timerOn, onTab, setForm }) {
  if (narrow) {
    return (
      <header className="view-header lc-ph-head lc-hd">
        <h1>Learning</h1>
        <div className="lc-hd-tabs" role="tablist" aria-label="Learning sections">
          {LEARNING_TABS.map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={active === id} className={active === id ? 'is-on' : ''} onClick={() => onTab(id)}>
              {label}
            </button>
          ))}
        </div>
      </header>
    )
  }
  return (
    <header className="lc-hd" data-testid="learning-tabs">
      <div className="lc-hd-top">
        <span className="lc-hd-name">Learning</span>
        <span className="lc-hd-btns">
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
        {LEARNING_TABS.map(([id, label]) => (
          <button key={id} type="button" aria-current={active === id ? 'page' : undefined} className={active === id ? 'is-on' : ''} onClick={() => onTab(id)} data-testid={`learning-index-${TEST_IDS[id]}`}>
            {label}
          </button>
        ))}
      </nav>
    </header>
  )
}

// ---------- Today ----------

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

/**
 * Today (Step 151): what to do now. The current week of your study plan with its checklist, cards due,
 * the book you're reading, up to three things that need a look, and where you left off.
 */
export function TodayPage({ l, now, narrow, go, openSubject, openTopic, openCourse, openSource, startReview, onAttention, onOpenItem, setForm, act }) {
  const today = todayKey(now)
  const totals = timeTotals(l.sessions, now)
  const last = [...l.sessions].sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt ?? '').localeCompare(a.createdAt ?? ''))[0]
  const lastSub = last ? subjectOf(l, last.subjectId) : null
  const lastTop = last?.topicId ? topicOf(l, last.topicId) : null
  const due = cardQueue(l, {}, now)
  const dueCount = due.filter((c) => c.state !== 'new').length
  const newCount = due.length - dueCount
  const course = focusCourse(l, now)
  const cs = course ? courseSummary(l, course, now) : null
  const reading = (l.sources ?? []).filter((s) => s.status === 'reading').slice(0, narrow ? 1 : 2)
  const items = attention(l, now)
  const recent = recentTopics(l, 4)
  const cur = cs?.current
  const nextItem = cur?.items.find((x) => !x.p.done)

  return (
    <div className="lc-ov lc-today" data-testid="learning-desk">
      <div className="lc-band">
        <div className="lc-band-hi">
          <h1>{greetingFor(now)}</h1>
          <div className="lc-band-meta">
            {longDate(today)}
            {last && !narrow && (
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
            <b>{formatMinutes(totals.week)}</b>
            <span>this week</span>
          </div>
          <div>
            <b>{totals.streak}</b>
            <span>day streak</span>
          </div>
          <div>
            <b>{due.length}</b>
            <span>cards to study</span>
          </div>
        </div>
      </div>

      {l.subjects.length > 0 && l.topics.length === 0 && l.sessions.length === 0 && (
        <p className="lc-ov-start">Getting started: open a subject on Subjects, add its topics, then log a session or press ▶ Study. This page fills in as you go.</p>
      )}

      <div className="lc-today-grid">
        {course && cs && cur ? (
          <Card
            title="This week in your plan"
            right={`${course.name} · ${cs.current ? `week ${cur.n} of ${course.modules.length}` : 'finished'}`}
            onMore={() => openCourse(course.id)}
            more="Whole plan"
            testId="learning-ov-course"
          >
            <b className="lc-today-wk">{cur.m.title}</b>
            <div className="lc-fa lc-xs">
              {cur.m.target ? `Target ${shortDate(cur.m.target)} · ` : ''}
              {cur.doneCount} of {cur.items.length} done · {cs.status === 'behind' ? `${cs.behind} days behind` : 'on schedule'}
            </div>
            <div className="lc-oc-bar">
              <i style={{ width: `${cur.items.length ? Math.round((cur.doneCount / cur.items.length) * 100) : 0}%` }} />
            </div>
            <div className="lc-today-items">
              {cur.items.map((x) => (
                <ItemRow key={x.it.id} course={course} row={cur} x={x} onOpenItem={onOpenItem} onLogScore={(it) => setForm({ type: 'score', courseId: course.id, itemId: it.id })} act={act} />
              ))}
            </div>
            {nextItem && nextItem.it.kind !== 'other' && nextItem.it.kind !== 'score' && !nextItem.p.missing && (
              <button type="button" className="lc-btn lc-btn-p lc-oc-act" onClick={() => onOpenItem(nextItem.it)}>
                Continue: {nextItem.p.name.length > 40 ? `${nextItem.p.name.slice(0, 38)}…` : nextItem.p.name}
              </button>
            )}
          </Card>
        ) : (
          <Card title="Study plan" testId="learning-ov-course">
            <p className="lc-fa">
              {course && cs?.finished ? `${course.name} is finished.` : 'No study plan yet. A plan splits a subject into weeks with readings, notes, cards and exams.'}
            </p>
            <button type="button" className="lc-btn lc-oc-act" onClick={() => setForm({ type: 'course' })} data-testid="learning-new-plan">
              ＋ Study plan
            </button>
          </Card>
        )}
        <div className="lc-today-side">
          <Card title="Flashcards" right={due.length ? `about ${estimateMinutes(due)} min` : 'all caught up'} onMore={() => go('practice')} more="Open practice" testId="learning-ov-cards">
            <div className="lc-today-due">
              <b className="lc-oc-big">{due.length}</b>
              <span className="lc-fa">
                {dueCount} due · {newCount} new
              </span>
            </div>
            {due.length > 0 && (
              <button type="button" className="lc-btn lc-btn-gd lc-oc-act" onClick={() => startReview({})}>
                Review now
              </button>
            )}
          </Card>
          <Card title="Reading" onMore={() => go('library')} more="Open library" testId="learning-ov-reading">
            {reading.length === 0 ? (
              <p className="lc-fa">Nothing open. Add a book in the Library.</p>
            ) : (
              reading.map((s) => (
                <div key={s.id} className="lc-today-book">
                  <button type="button" className="lc-ol" onClick={() => openSource(s.id)}>
                    <span>{s.title}</span>
                    <span className="lc-fa">{positionText(s)}</span>
                  </button>
                  <button type="button" className="lc-btn" onClick={() => setForm({ type: 'reading', sourceId: s.id })}>
                    Log pages
                  </button>
                </div>
              ))
            )}
          </Card>
        </div>
      </div>

      <div className="lc-today-grid">
        <Card title="Needs a look" right={items.length ? `${items.length}` : null} onMore={items.length > 3 ? () => go('analytics') : null} more={`See all ${items.length}`} testId="learning-ov-attention">
          <AttentionList items={items} onAction={onAttention} limit={3} />
        </Card>
        <Card title="Pick up where you left off" testId="learning-ov-recent">
          {recent.length === 0 ? (
            <p className="lc-fa">Topics you study appear here.</p>
          ) : (
            recent.map(({ topic, date }) => (
              <button key={topic.id} type="button" className="lc-ol" onClick={() => openTopic(topic.id)}>
                <span>
                  {topic.name}
                  <span className="lc-fa"> · {subjectOf(l, topic.subjectId)?.name}</span>
                </span>
                <span className="lc-fa">{shortDate(date)}</span>
              </button>
            ))
          )}
        </Card>
      </div>
    </div>
  )
}

// ---------- Subjects ----------

const isStarted = (l, s) => s.status !== 'ns' || l.topics.some((t) => t.subjectId === s.id) || l.sessions.some((x) => x.subjectId === s.id)

/** One subject you're studying: status, topics, plan week, cards due and score average. */
function StudyingCard({ l, s, now, openSubject }) {
  const r = subjectSummary(l, s.id, now)
  const cat = categoryOf(l, s.categoryId)
  const dueN = cardQueue(l, { subjectId: s.id }, now).length
  const plan = (l.courses ?? []).find((c) => c.subjectId === s.id)
  const ps = plan ? courseSummary(l, plan, now) : null
  const pct = r.topics ? Math.round((r.learned / r.topics) * 100) : 0
  return (
    <button type="button" className="lc-subj-card lc-studying" onClick={() => openSubject(s.id)} style={{ '--c': cat?.color }}>
      <span className="lc-st-1">
        <span className="lc-fa lc-xs">{cat?.name}</span>
        <b>{s.name}</b>
        <span>
          <Status s={s.status} /> <span className="lc-fa lc-xs">{r.last ? `last studied ${shortDate(r.last)}` : 'not studied yet'}</span>
        </span>
      </span>
      <span className="lc-st-f">
        <span className="lc-fa lc-xs">Topics</span>
        <b>
          {r.learned} of {r.topics}
        </b>
        <span className="lc-oc-bar">
          <i style={{ width: `${pct}%` }} />
        </span>
      </span>
      <span className="lc-st-f">
        <span className="lc-fa lc-xs">Study plan</span>
        <b>{ps?.current ? `Week ${ps.current.n} of ${plan.modules.length}` : plan ? 'Finished' : '—'}</b>
        <span className="lc-fa lc-xs">{ps?.current ? (ps.status === 'behind' ? `${ps.behind} days behind` : 'on schedule') : ''}</span>
      </span>
      <span className="lc-st-f">
        <span className="lc-fa lc-xs">Practice</span>
        <b>{dueN} cards due</b>
      </span>
    </button>
  )
}

export function SubjectsPage({ l, now, openSubject, setForm }) {
  const [q, setQ] = useState('')
  const [cat, setCat] = useState('all')
  const needle = q.trim().toLowerCase()
  const match = (s) => !needle || s.name.toLowerCase().includes(needle) || l.topics.some((t) => t.subjectId === s.id && t.name.toLowerCase().includes(needle))
  const studying = l.subjects.filter((s) => isStarted(l, s) && match(s))
  const rest = l.subjects.filter((s) => !isStarted(l, s))
  const cats = l.categories.filter((c) => cat === 'all' || c.id === cat)
  return (
    <div className="lc-subjs" data-testid="learning-subjects">
      <div className="lc-subjs-top">
        <div>
          <h1>Subjects</h1>
          <div className="lc-fa">
            {l.subjects.length} subjects · {studying.length} you are studying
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
      <input type="search" className="lc-in lc-subjs-find" placeholder="Find a subject or topic" aria-label="Find a subject or topic" value={q} onChange={(e) => setQ(e.target.value)} />

      <h2 className="lc-subjs-h">Studying now</h2>
      <div className="lc-studying-list" data-testid="learning-studying">
        {studying.map((s) => (
          <StudyingCard key={s.id} l={l} s={s} now={now} openSubject={openSubject} />
        ))}
        {!studying.length && <p className="lc-fa">{needle ? 'No subject you are studying matches.' : 'Nothing yet. Open a subject below and add its first topic, or log a session.'}</p>}
      </div>

      <div className="lc-subjs-filter">
        <h2 className="lc-subjs-h">Not started · {rest.length}</h2>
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
      <div className="lc-rest-grid">
        {cats.map((c) => {
          const subs = rest.filter((s) => s.categoryId === c.id && match(s))
          if (needle && !subs.length) return null
          return (
            <section key={c.id} className="lc-rest-cat" style={{ '--c': c.color }}>
              <div className="lc-subjs-cat-h">
                <h3>{c.name}</h3>
                <button type="button" className="lc-link lc-xs" onClick={() => setForm({ type: 'subject', categoryId: c.id })} aria-label={`Add a subject to ${c.name}`}>
                  ＋
                </button>
                <button type="button" className="lc-tr-edit" onClick={() => setForm({ type: 'category', category: c })} aria-label={`Edit category ${c.name}`}>
                  ⋯
                </button>
              </div>
              {subs.map((s) => (
                <button key={s.id} type="button" className="lc-rest-sub" onClick={() => openSubject(s.id)}>
                  {s.name}
                </button>
              ))}
              {!subs.length && <p className="lc-fa lc-xs">All started.</p>}
            </section>
          )
        })}
      </div>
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
export function DeskCharts({ l, now, openSubject, noWeeks }) {
  const weeks = weeklyMinutes(l.sessions, now, 12)
  const cats = categoryStatus(l)
  const time = timeBySubject(l, now, 30)
  const max = Math.max(1, ...time.map((r) => r.minutes))
  return (
    <div className="lc-an-charts lc-desk-charts">
      {!noWeeks && (
        <Panel title="Study time · 12 weeks" right={`${formatMinutes(weeks.reduce((a, w) => a + w.minutes, 0))} total`} testId="learning-weeks">
          <WeekChart weeks={weeks} />
        </Panel>
      )}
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
