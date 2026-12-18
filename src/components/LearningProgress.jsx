// The Learning center's Progress page (Step 152, Direction A): how you're doing and what to fix next.
// A plain-English summary, your scores against your goals, what needs a look, study time, recent
// activity and official results & jobs. The detailed charts fold away at the bottom.
import { useState } from 'react'
import { Panel } from './LearningParts'
import { shortDate } from './learningFormat'
import { AttentionList, MoreCharts } from './LearningAnalytics'
import { GoalsPanel, History, ReviewList, OfficialSummary } from './LearningScores'
import { WeekChart, DeskCharts } from './LearningHome'
import { attention } from '../lib/analytics'
import { goalTable, latestOfficial, reviewNext } from '../lib/scores'
import { formatMinutes, weeklyMinutes, timeTotals } from '../lib/learning'
import { progressSummary, recentActivity } from '../lib/progress'

function Summary({ parts }) {
  if (!parts.length) return null
  return (
    <div className="lc-pn lc-prog-sum" data-testid="learning-progress-summary">
      <b>In short: </b>
      {parts.map((p, i) => (typeof p === 'string' ? <span key={i}>{p}</span> : <b key={i}>{p.b}</b>))}
    </div>
  )
}

function Activity({ l, narrow, setForm, openResult }) {
  const [all, setAll] = useState(false)
  const rows = recentActivity(l, 8)
  return (
    <Panel
      title="Recent activity"
      right={
        rows.length ? (
          <button type="button" className="lc-link" aria-expanded={all} onClick={() => setAll(!all)}>
            {all ? 'Less' : 'All scores ›'}
          </button>
        ) : null
      }
      flush
      testId="learning-activity"
    >
      {all ? (
        <History l={l} narrow={narrow} setForm={setForm} openResult={openResult} />
      ) : rows.length === 0 ? (
        <p className="lc-empty">Study sessions, exams and scores you log show here.</p>
      ) : (
        <ul className="lc-prog-act">
          {rows.map((r) => {
            const opens = r.scoreId ? () => setForm({ type: 'score', scoreId: r.scoreId }) : r.resultId ? () => openResult(r.resultId) : null
            return (
              <li key={r.id} data-testid="learning-activity-row">
                <span className="lc-fa lc-n">{shortDate(r.date)}</span>
                {opens ? (
                  <button type="button" className="lc-link lc-prog-act-t" onClick={opens}>
                    {r.text}
                  </button>
                ) : (
                  <span className="lc-prog-act-t">{r.text}</span>
                )}
                <span className={`lc-prog-tag is-${r.tag.toLowerCase()}`}>{r.tag}</span>
              </li>
            )
          })}
        </ul>
      )}
    </Panel>
  )
}

/** The Progress page (computer and phone). */
export function ProgressPage({ l, now, narrow, range, setRange, onAction, openSubject, openResult, setForm, links }) {
  const [allAtt, setAllAtt] = useState(false)
  const items = attention(l, now)
  const weeks = weeklyMinutes(l.sessions, now, 12)
  const totals = timeTotals(l.sessions, now)
  const hasGoals = goalTable(l).length > 0
  const reviews = reviewNext(l)

  const attPanel = (
    <Panel title="Needs a look" right={items.length ? String(items.length) : null} testId="learning-attention-panel">
      <AttentionList items={items} onAction={onAction} limit={allAtt ? undefined : 3} />
      {items.length > 3 && (
        <button type="button" className="lc-link lc-an-more" onClick={() => setAllAtt(!allAtt)}>
          {allAtt ? 'Show fewer' : `See all ${items.length}`}
        </button>
      )}
    </Panel>
  )
  const goalsPanel = hasGoals ? (
    <div id="learning-goals">
      <GoalsPanel l={l} narrow={narrow} title="Scores vs goals" right={narrow ? null : <span className="lc-fa lc-xs">click a topic for its trend</span>} />
    </div>
  ) : (
    <Panel title="Scores vs goals" testId="learning-goal-empty">
      <p className="lc-empty">
        Log scores from books and outside tests with <b>＋ Log a score</b>, and set a goal for each topic with <b>Goals</b>. Your app exams count too.
      </p>
    </Panel>
  )
  const timePanel = (
    <Panel title="Study time" right="last 12 weeks" testId="learning-weeks">
      <WeekChart weeks={weeks} />
      <p className="lc-fa lc-xs lc-prog-tl">
        This week {formatMinutes(totals.week)} · this year {formatMinutes(totals.year)} · {totals.streak}-day streak
      </p>
    </Panel>
  )
  const reviewPanel = reviews.length > 0 && (
    <Panel title="Review next" right={String(reviews.length)}>
      <ReviewList l={l} links={links} />
    </Panel>
  )
  const official = (
    <div className="lc-prog-off" data-testid="learning-progress-official">
      <OfficialSummary l={l} setForm={setForm} />
    </div>
  )
  const more = (
    <details className="lc-fold lc-prog-fold" data-testid="learning-more-charts">
      <summary>More charts · time by subject, memory, this month</summary>
      <MoreCharts l={l} now={now} range={range} setRange={setRange} openSubject={openSubject} narrow={narrow} extra={<DeskCharts l={l} now={now} openSubject={openSubject} noWeeks />} />
    </details>
  )

  return (
    <div className="lc-desk lc-progress" data-testid="learning-analytics">
      <div className="lc-ttl">
        <div>
          <h1>Progress</h1>
          <div className="lc-meta">How you're doing, what to fix next, and the time you've put in.</div>
        </div>
        <div className="lc-ttl-btns">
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
      </div>
      <Summary parts={progressSummary(l, now)} />
      {narrow ? (
        <>
          {attPanel}
          {goalsPanel}
          {timePanel}
          <Activity l={l} narrow setForm={setForm} openResult={openResult} />
          {reviewPanel}
          {official}
        </>
      ) : (
        <div className="lc-prog-grid">
          <div className="lc-prog-col">
            {goalsPanel}
            <Activity l={l} narrow={false} setForm={setForm} openResult={openResult} />
          </div>
          <div className="lc-prog-col">
            {attPanel}
            {timePanel}
            {reviewPanel}
            {official}
          </div>
        </div>
      )}
      {more}
    </div>
  )
}
