// The Job matcher (Step 263, D291): your four line scores against every job's minimums, the jobs in the order of what
// matters to you, two or three side by side, and a page to print for the recruiter. The rules are in lib/airforce/jobs.js.

import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { blockedBy, changeJobs, counts, doesOn, ENTRY, FACTORS, FIELDS, fullJobs, goalFor, goalText, howFirm, isOpen, jobOf, JOBS, LINE_ABOUT, LINE_NAMES, LINES, markJob, matchOf, needsText, nextStep, notInPart, OPEN_JOBS, parseJobMarks, PARTS, payMiddle, rankJobs, RULES, standing, standingText, TESTS, weightText } from '../../lib/airforce/jobs'
import { StarIcon } from '../Icons'
import { Spread } from '../JournalMoney'
import { Modal } from '../Modal'

const wordsOf = (list) => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`)
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1)
const payText = (job) => `$${job.pay[0]}K to $${job.pay[1]}K a year`
const rulesText = (job) => (job.rules ? capital(job.rules.map((r) => RULES[r]).join(', ')) : 'None found beyond the basics')
const MARKS = { 2: 'Top choice', 1: 'Interested' }
const PROBLEMS = [
  ['color', 'My color vision isn’t normal'],
  ['license', 'I don’t have a driver’s license'],
  ['heights', 'Heights are a problem for me'],
  ['tight', 'Tight spaces are a problem for me'],
]

/** Typing and dragging show at once here, and are saved a moment after the last change. */
function useChoices(saved, onChange) {
  const [draft, setDraft] = useState({})
  const waiting = useRef({ patch: null, timer: 0 })
  const save = useRef(onChange)
  useEffect(() => {
    save.current = onChange
  })
  const flush = useRef(() => {
    const { patch, timer } = waiting.current
    clearTimeout(timer)
    waiting.current = { patch: null, timer: 0 }
    if (patch) save.current((af) => changeJobs(af, () => patch))
  })
  useEffect(() => {
    const now = flush.current
    window.addEventListener('pagehide', now)
    return () => {
      window.removeEventListener('pagehide', now)
      now()
    }
  }, [])
  const change = (patch) => {
    setDraft((d) => ({ ...d, ...patch }))
    clearTimeout(waiting.current.timer)
    waiting.current = {
      patch: { ...waiting.current.patch, ...patch },
      timer: setTimeout(() => {
        flush.current()
        setDraft({})
      }, 200),
    }
  }
  return [useMemo(() => fullJobs({ ...saved, ...draft }), [saved, draft]), change]
}

// ---------- Scores ----------

/** Where the jobs' minimums sit on a line, 0 to 99: yours at the bottom of each bar. */
const TALL = 12
function Minimums({ line, marks }) {
  const bars = useMemo(() => {
    const at = {}
    for (const j of OPEN_JOBS) for (const v of new Set(j.routes.filter((r) => !r.cyber && r[line]).map((r) => r[line]))) (at[v] ??= [0, 0])[marks[j.code] ? 1 : 0]++
    return Object.entries(at)
  }, [line, marks])
  const high = (n) => (Math.min(n, TALL) / TALL) * 30
  return (
    <svg viewBox="0 0 99 32" preserveAspectRatio="none" aria-hidden="true">
      {bars.map(([v, [others, mine]]) => (
        <g key={v}>
          <rect className="jobs-bar-all" x={v - 0.5} width="1" y={32 - high(others + mine)} height={high(others)} />
          <rect className="jobs-bar-mine" x={v - 0.5} width="1" y={32 - high(mine)} height={high(mine)} />
        </g>
      ))}
    </svg>
  )
}

function scoreLine(mine, goal, tops, marked) {
  if (LINES.some((k) => mine.scores[k] != null)) {
    const stands = OPEN_JOBS.map((j) => [j, standing(j, mine.scores).is])
    const met = stands.filter(([, is]) => is === 'yes').map(([j]) => j)
    const near = stands.filter(([, is]) => is === 'near').length
    const which = tops.length ? `, including ${met.filter((j) => mine.marks[j.code] === 2).length} of your ${plural(tops.length, 'top choice')}` : ''
    return `These scores meet the minimums for ${met.length} of ${OPEN_JOBS.length} jobs${which}. ${plural(near, 'more job')} ${near === 1 ? 'is' : 'are'} one score away.`
  }
  if (!goal) return 'Mark the jobs you want to see which scores to aim for, or enter yours to see what they open.'
  const all = tops.length || marked.length
  return `${goalText(goal)} would meet the line scores for ${all === 1 ? 'the job' : `all ${all} of the jobs`} you marked${tops.length ? ' as a top choice' : ''}.`
}

function Scores({ mine, onChange, short }) {
  const marked = useMemo(() => OPEN_JOBS.filter((j) => mine.marks[j.code]), [mine.marks])
  const tops = marked.filter((j) => mine.marks[j.code] === 2)
  const goal = useMemo(() => goalFor(tops.length ? tops : marked), [marked]) // eslint-disable-line react-hooks/exhaustive-deps
  const later = useDeferredValue(mine.scores)
  const set = (line, value) => {
    const { [line]: _, ...others } = mine.scores
    onChange({ scores: value === '' ? others : { ...others, [line]: Math.max(0, Math.min(99, Math.round(Number(value)))) } })
  }
  const any = LINES.some((k) => mine.scores[k] != null)
  const hint = (line) => {
    if (later[line] == null) return goal?.[line] ? `Aim for ${goal[line]} here.` : ''
    const step = nextStep(line, later)
    return step ? `${step.more} more here would open ${plural(step.jobs.length, 'job')}.` : ''
  }
  return (
    <section className="bl-card jobs-scores" aria-label="Your line scores" data-testid="jobs-scores">
      <div className="st-head">
        <h2 className="nw-card-title">Your line scores</h2>
        <p className="jobs-key">
          <span className="is-mine">Jobs you marked</span>
          <span>Other jobs</span>
          {!short && 'Each bar stands at a minimum score.'}
        </p>
      </div>
      <p className="jobs-lead" aria-live="polite" data-testid="jobs-lead">
        {scoreLine(mine, goal, tops, marked)}
      </p>
      <div className="jobs-lines" data-whole>
        {LINES.map((k) => (
          <div key={k} className="jobs-line">
            <div className="jobs-for">
              <label htmlFor={`jobs-${k}`}>{LINE_NAMES[k]}</label>
              {!short && <small>{LINE_ABOUT[k]}</small>}
            </div>
            <div className="jobs-track">
              <Minimums line={k} marks={mine.marks} />
              <input type="range" min="0" max="99" value={mine.scores[k] ?? 0} className={mine.scores[k] == null ? 'is-blank' : ''} aria-label={`${LINE_NAMES[k]} score slider`} onChange={(e) => set(k, e.target.value)} />
            </div>
            <input id={`jobs-${k}`} type="number" inputMode="numeric" min="0" max="99" placeholder="–" value={mine.scores[k] ?? ''} onChange={(e) => set(k, e.target.value)} />
            {!short && <small className="jobs-hint">{hint(k)}</small>}
          </div>
        ))}
      </div>
      <div className="jobs-buttons">
        {goal && (
          <button type="button" className="button button-ghost button-small" onClick={() => onChange({ scores: { ...(mine.scores.cyber == null ? {} : { cyber: mine.scores.cyber }), ...goal }, real: false })}>
            Try those scores
          </button>
        )}
        {any && (
          <button type="button" className="button button-ghost button-small" onClick={() => onChange({ scores: {}, real: false })}>
            Clear scores
          </button>
        )}
        {any && (
          <label className="jobs-check">
            <input type="checkbox" checked={mine.real} onChange={(e) => onChange({ real: e.target.checked })} />
            {short ? 'Real scores' : 'These are my real scores'}
          </label>
        )}
      </div>
    </section>
  )
}

// ---------- What matters ----------

function Weights({ mine, guess, onChange }) {
  return (
    <section className="bl-card jobs-weights" aria-label="What matters to you" data-testid="jobs-weights">
      <h2 className="nw-card-title">What matters to you</h2>
      <p className="jobs-soft">
        {guess ? 'These start on a guess. Set them to what you care about.' : `The order of the jobs follows these.`}{' '}
        {!guess && (
          <button type="button" className="text-button" onClick={() => onChange({ weights: {} })}>
            Start over
          </button>
        )}
      </p>
      <div className="jobs-sliders" data-whole>
        {FACTORS.map((f) => (
          <div key={f.id}>
            <label htmlFor={`jobs-w-${f.id}`}>{f.name}</label>
            <span>{weightText(f, mine.weights[f.id])}</span>
            <input id={`jobs-w-${f.id}`} type="range" min={f.ends ? -4 : 0} max="4" step="1" value={mine.weights[f.id]} aria-valuetext={weightText(f, mine.weights[f.id])} onChange={(e) => onChange({ weights: { ...mine.weights, [f.id]: Number(e.target.value) } })} />
          </div>
        ))}
      </div>
    </section>
  )
}

// ---------- The list ----------

const SHOW = [
  ['all', 'Every job', () => true],
  ['met', 'Line scores met', (j, m) => standing(j, m.scores).is === 'yes'],
  ['close', 'Met, close, or another test', (j, m) => ['yes', 'near', 'test'].includes(standing(j, m.scores).is)],
  ['top', 'My top choices', (j, m) => m.marks[j.code] === 2],
  ['marked', 'All the jobs I marked', (j, m) => Boolean(m.marks[j.code])],
]

function Standing({ job, mine }) {
  const s = standing(job, mine.scores)
  const unscored = s.is === 'unknown' && isOpen(job)
  return <span className={`jobs-is is-${isOpen(job) ? s.is : 'closed'}`}>{unscored ? `Needs ${needsText(job)}` : standingText(job, s)}</span>
}

function JobRow({ n, job, match, mine, comparing, onOpen, onStar, onCompare }) {
  const mark = mine.marks[job.code]
  const problems = blockedBy(job, mine)
  return (
    <li data-testid="job-row" data-code={job.code}>
      <span className="jobs-n">{n}</span>
      <button type="button" className={`jobs-star ${mark ? `is-${mark}` : ''}`} aria-pressed={mark === 2} aria-label={`${job.title}: top choice`} onClick={() => onStar(job, mark === 2 ? 0 : 2)}>
        <StarIcon width={18} height={18} fill={mark === 2 ? 'currentColor' : 'none'} />
      </button>
      <div className="jobs-what">
        <button type="button" className="jobs-name" onClick={() => onOpen(job.code)}>
          {job.title}
        </button>
        <p>
          <span className="jobs-code">{job.code}</span> {mark === 1 && <span className="jobs-tag">Interested</span>} <Standing job={job} mine={mine} />
          {problems.length > 0 && <span className="jobs-is is-problem">Needs {wordsOf(problems)}</span>}
        </p>
      </div>
      <div className="jobs-match">
        <b>{Math.round(match)}</b> <small>match</small>
        <i aria-hidden="true">
          <i style={{ width: `${match}%` }} />
        </i>
      </div>
      <button type="button" className="jobs-compare" aria-pressed={comparing} aria-label={`Compare ${job.title}`} onClick={() => onCompare(job.code)}>
        Compare
      </button>
    </li>
  )
}

/** "Cybersecurity is first. With … it stayed first in 62 of 100 tests: a clear lead." */
function firmText(order, firm, marks) {
  const [best] = order
  const stays = firm.first[best.job.code] ?? 0
  const place = order.findIndex(({ job }) => marks[job.code] === 2)
  return [
    `${best.job.title} is first. In ${TESTS} tests with your sliders and the ratings nudged a little, it stayed first ${stays}% of the time: ${stays >= 70 ? 'a firm lead' : stays >= 35 ? 'ahead, with others close behind' : 'close to a tie with the next few'}.`,
    place > 0 ? `Your best-placed top choice is ${order[place].job.title}, number ${place + 1}.` : '',
  ].join(' ')
}

function JobList({ mine, onChange, onOpen, onStar, onPrint, inBook }) {
  const [find, setFind] = useState('')
  const [show, setShow] = useState('all')
  const [field, setField] = useState('')
  const [closed, setClosed] = useState(false)
  const [hide, setHide] = useState(false)
  const [filters, setFilters] = useState(false)
  const [shown, setShown] = useState(inBook ? 12 : 20)
  const [picked, setPicked] = useState([])
  const [comparing, setComparing] = useState(false)
  const m = useDeferredValue(mine)
  const words = useDeferredValue(find).trim().toLowerCase()
  const test = SHOW.find(([id]) => id === show)[2]
  const list = useMemo(
    () =>
      (closed ? JOBS : OPEN_JOBS).filter(
        (j) => !notInPart(j, m.part) && (!field || j.field === field) && test(j, m) && (!hide || !blockedBy(j, m).length) && (!words || `${j.code} ${j.title} ${j.inside ?? ''} ${j.does} ${j.civilian}`.toLowerCase().includes(words)),
      ),
    [closed, field, hide, m, test, words],
  )
  const order = useMemo(() => rankJobs(list, m), [list, m])
  const counted = counts(m.weights)
  // eslint-disable-next-line react-hooks/exhaustive-deps -- (stars and scores don't change how firm it is)
  const firm = useMemo(() => (counted ? howFirm(list, m) : null), [list, m.weights, m.part])
  const on = [field, closed, m.part, m.no.length, m.lift].filter(Boolean).length
  const pick = (code) => setPicked((p) => (p.includes(code) ? p.filter((c) => c !== code) : [...p, code].slice(-3)))
  return (
    <section className="bl-card jobs-list" aria-label="Jobs" data-testid="jobs-list">
      <div className="st-head">
        <h2 className="nw-card-title">{plural(order.length, 'job')}, best match first</h2>
        <button type="button" className="button button-ghost button-small" onClick={onPrint}>
          Recruiter page
        </button>
      </div>
      <div className="jobs-tools" data-whole>
        <input type="search" value={find} placeholder="Find a job" aria-label="Find a job" onChange={(e) => setFind(e.target.value)} />
        <select value={show} aria-label="Jobs to show" onChange={(e) => setShow(e.target.value)}>
          {SHOW.map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
        <button type="button" className="button button-ghost button-small" onClick={() => setFilters(true)}>
          Filters{on ? ` (${on})` : ''}
        </button>
      </div>
      <p className="jobs-soft" aria-live="polite" data-testid="jobs-firm">
        {!order.length ? 'No jobs fit. Change the search or the filters above.' : !counted ? 'Nothing is counted yet, so the order means nothing. Move a slider under “What matters to you”.' : order.length > 1 ? firmText(order, firm, m.marks) : ''}
      </p>
      {picked.length > 0 && (
        <div className="jobs-picked" data-whole>
          <span>{picked.map((c) => jobOf(c).title).join(', ')}</span>
          <button type="button" className="button button-primary button-small" disabled={picked.length < 2} onClick={() => setComparing(true)}>
            {picked.length < 2 ? 'Pick one more' : `Compare ${picked.length} jobs`}
          </button>
          <button type="button" className="text-button" onClick={() => setPicked([])}>
            Clear
          </button>
        </div>
      )}
      {order.length > 0 && (
        <ol className="jobs-rows">
          {order.slice(0, shown).map(({ job, match }, i) => (
            <JobRow key={job.code} n={i + 1} job={job} match={match} mine={m} comparing={picked.includes(job.code)} onOpen={onOpen} onStar={onStar} onCompare={pick} />
          ))}
        </ol>
      )}
      {order.length > shown && (
        <button type="button" className="button button-small jobs-more" onClick={() => setShown((n) => n + 25)}>
          Show more ({order.length - shown} left)
        </button>
      )}
      {filters && (
        <Modal title="Filters" onClose={() => setFilters(false)} width={480} sheet={false}>
          <div className="jobs-filters">
            <label className="field">
              <span className="field-label">Part of the Air Force</span>
              <select value={mine.part} onChange={(e) => onChange({ part: e.target.value })}>
                {PARTS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span className="field-label">Career field</span>
              <select value={field} onChange={(e) => setField(e.target.value)}>
                <option value="">All fields</option>
                {FIELDS.map((f) => (
                  <option key={f}>{f}</option>
                ))}
              </select>
            </label>
            <label className="jobs-check">
              <input type="checkbox" checked={closed} onChange={(e) => setClosed(e.target.checked)} />
              Include the {JOBS.length - OPEN_JOBS.length} jobs closed to new recruits
            </label>
            <h3>Things that could rule a job out</h3>
            {PROBLEMS.map(([id, text]) => (
              <label key={id} className="jobs-check">
                <input type="checkbox" checked={mine.no.includes(id)} onChange={(e) => onChange({ no: e.target.checked ? [...mine.no, id] : mine.no.filter((x) => x !== id) })} />
                {text}
              </label>
            ))}
            <label className="field">
              <span className="field-label">Most I can lift</span>
              <select value={mine.lift ?? ''} onChange={(e) => onChange({ lift: Number(e.target.value) || null })}>
                <option value="">Not sure</option>
                {[40, 50, 60, 70, 80, 90, 100, 110].map((n) => (
                  <option key={n} value={n}>
                    {n} pounds{n === 110 ? ' or more' : ''}
                  </option>
                ))}
              </select>
            </label>
            <label className="jobs-check">
              <input type="checkbox" checked={hide} onChange={(e) => setHide(e.target.checked)} />
              Hide the jobs these rule out
            </label>
            <div className="modal-actions">
              <button type="button" className="button button-primary" onClick={() => setFilters(false)}>
                Show {plural(order.length, 'job')}
              </button>
            </div>
          </div>
        </Modal>
      )}
      {comparing && picked.length > 1 && <Compare jobs={picked.map(jobOf)} mine={mine} onClose={() => setComparing(false)} />}
    </section>
  )
}

// ---------- One job ----------

function Details({ job, mine, onMark, onClose }) {
  const problems = blockedBy(job, mine)
  const facts = [
    ['Scores needed', needsText(job)],
    ['Your scores', standingText(job, standing(job, mine.scores))],
    ['How to get in', ENTRY[job.entry]],
    ['Strength test', job.lift ? `${job.lift.join(' or ')} pounds` : 'Not listed'],
    ['Other rules', rulesText(job)],
    ['Clearance', job.clearance ?? 'None listed'],
    ['Tech school', `About ${plural(job.weeks, 'week')}${job.school === 'Ask recruiter' ? '. Ask where' : `, ${job.school}`}`],
    ['Typical bases', job.bases],
    ['Civilian jobs', job.civilian],
    ['Civilian pay', `${payText(job)}, a rough estimate`],
    ['Certifications', job.certs],
    ['Specialties inside it', job.inside],
    ['Bonus lists, fiscal 2026', `Active duty: ${job.bonus[0]}. Guard: ${job.bonus[1]}. Reserve: ${job.bonus[2]}.`],
  ].filter(([, text]) => text)
  const counted = FACTORS.filter((f) => mine.weights[f.id])
  return (
    <Modal title={job.title} onClose={onClose} width={620} sheet={false}>
      <div className="jobs-details" data-testid="job-details">
        <p>
          {job.code}, {job.field.replace(/^\S+ – /, '')}. {job.does}
        </p>
        <div className="view-switch" role="group" aria-label="Your mark">
          {[
            [2, 'Top choice'],
            [1, 'Interested'],
            [0, 'No mark'],
          ].map(([mark, name]) => (
            <button key={mark} type="button" aria-pressed={(mine.marks[job.code] ?? 0) === mark} onClick={() => onMark(job, mark)}>
              {name}
            </button>
          ))}
        </div>
        {problems.length > 0 && <p className="af-note">This job needs {wordsOf(problems)}, which you said is a problem. Ask about a waiver, or skip it.</p>}
        {job.site && (
          <p className="af-note">
            The sources disagree. The official directory says {needsText(job)}. airforce.com says {job.site}. Ask which applies when you sign.
          </p>
        )}
        {job.note && <p>{job.note}</p>}
        <dl>
          {facts.map(([name, text]) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>{text}</dd>
            </div>
          ))}
        </dl>
        {counted.length > 0 && (
          <section aria-label="Why it ranks where it does">
            <h3>Why it ranks where it does</h3>
            <ul className="jobs-why">
              {counted.map((f) => {
                const v = Math.round(100 * doesOn(f, job, mine.weights, mine.part))
                return (
                  <li key={f.id}>
                    <span>{f.ends ? f.ends[mine.weights[f.id] < 0 ? 0 : 1] : f.name}</span>
                    <i aria-hidden="true">
                      <i style={{ width: `${v}%` }} />
                    </i>
                    <b>{v} of 100</b>
                  </li>
                )
              })}
            </ul>
          </section>
        )}
      </div>
    </Modal>
  )
}

// ---------- Side by side ----------

function Compare({ jobs, mine, onClose }) {
  const best = (value, high) => {
    const all = jobs.map(value)
    const top = high ? Math.max(...all) : Math.min(...all)
    return all.map((v) => v === top && new Set(all).size > 1)
  }
  const by = (id, value) => (mine.weights[id] ? best(value, mine.weights[id] > 0) : [])
  const matches = (j) => Math.round(matchOf(j, mine.weights, mine.part))
  const rows = [
    ['Match', matches, counts(mine.weights) ? best(matches, true) : []],
    ['Your scores', (j) => standingText(j, standing(j, mine.scores))],
    ['Scores needed', needsText],
    ['What you do', (j) => j.does],
    ['Civilian pay, rough', payText, by('pay', payMiddle)],
    ['Useful in civilian life', (j) => `${j.useful} of 5`, by('useful', (j) => j.useful)],
    ['Civilian jobs', (j) => j.civilian],
    ['Certifications', (j) => j.certs ?? 'None listed'],
    ['Time away', (j) => `${j.away} of 5`, by('away', (j) => j.away)],
    ['Physical work', (j) => `${j.physical} of 5`, by('physical', (j) => j.physical)],
    ['Tech school', (j) => `About ${plural(j.weeks, 'week')}`, by('weeks', (j) => j.weeks)],
    ['Strength test', (j) => (j.lift ? `${j.lift.join(' or ')} pounds` : 'Not listed')],
    ['Other rules', rulesText],
  ]
  return (
    <Modal title="Side by side" onClose={onClose} width={900} sheet={false}>
      <p className="jobs-soft">A check marks the better one, going by your sliders.</p>
      <table className="jobs-side" data-testid="jobs-side">
        <thead>
          <tr>
            <td />
            {jobs.map((j) => (
              <th key={j.code} scope="col">
                {j.title}
                <small>
                  {j.code}
                  {mine.marks[j.code] ? `, ${MARKS[mine.marks[j.code]].toLowerCase()}` : ''}
                </small>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(([name, text, won = []]) => (
            <tr key={name}>
              <th scope="row">{name}</th>
              {jobs.map((j, i) => (
                <td key={j.code} data-job={j.title} className={won[i] ? 'is-best' : ''}>
                  {won[i] ? '✓ ' : ''}
                  {text(j)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </Modal>
  )
}

// ---------- For the recruiter ----------

function RecruiterPage({ jobs, mine }) {
  const scored = LINES.filter((k) => mine.scores[k] != null)
  const unsure = jobs.filter((j) => j.site)
  const shut = jobs.filter((j) => !isOpen(j))
  return (
    <div className="jobs-paper">
      <h2>Air Force jobs I’m interested in</h2>
      <p>
        {scored.length ? `${mine.real ? 'My ASVAB line scores' : 'Practice or goal scores, not official'}: ${scored.map((k) => `${LINE_NAMES[k]} ${mine.scores[k]}`).join(', ')}` : 'ASVAB not taken yet'}
        {mine.part ? `. ${PARTS.find((p) => p.id === mine.part).name}` : ''}
      </p>
      <table>
        <thead>
          <tr>
            <th>Job</th>
            <th>Minimum scores</th>
            {scored.length > 0 && <th>My scores</th>}
            <th>Strength</th>
          </tr>
        </thead>
        <tbody>
          {jobs.map((j) => (
            <tr key={j.code}>
              <td>
                <b>{j.title}</b> {j.code}
              </td>
              <td>
                {needsText(j)}
                {j.site ? ` (airforce.com: ${j.site})` : ''}
              </td>
              {scored.length > 0 && <td>{standingText(j, standing(j, mine.scores))}</td>}
              <td>{j.lift ? `${j.lift.join(' or ')} lb` : 'Not listed'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <h3>Questions to ask</h3>
      <ul>
        <li>Are these still the minimum scores for the day I sign?</li>
        {unsure.length > 0 && <li>The directory and airforce.com give different scores for {wordsOf(unsure.map((j) => j.title))}. Which applies?</li>}
        {shut.length > 0 && <li>I read that {wordsOf(shut.map((j) => j.title))} {shut.length === 1 ? 'isn’t' : 'aren’t'} open to new recruits. Is that right?</li>}
        <li>Which of these have openings for my ship date, and can the job be written into my contract?</li>
        <li>Which have a signing bonus now? My list is from fiscal 2026.</li>
      </ul>
      <p className="jobs-from">Scores and strength from the Air Force Enlisted Classification Directory, April 30, 2026, attachment 4.</p>
    </div>
  )
}

function Recruiter({ mine, onClose }) {
  const [both, setBoth] = useState(false)
  const all = useMemo(() => rankJobs(JOBS.filter((j) => mine.marks[j.code]), mine).map((x) => x.job), [mine])
  const tops = all.filter((j) => mine.marks[j.code] === 2)
  const jobs = both || !tops.length ? all : tops
  const print = () => {
    const title = document.title
    document.title = 'Air Force jobs'
    document.body.classList.add('print-jobs')
    const done = () => {
      document.title = title
      document.body.classList.remove('print-jobs')
      window.removeEventListener('afterprint', done)
    }
    window.addEventListener('afterprint', done)
    window.print()
  }
  return (
    <Modal title="Recruiter page" onClose={onClose} width={780} sheet={false}>
      {all.length === 0 ? (
        <p>Nothing to print yet. Press the star next to the jobs you want, then come back.</p>
      ) : (
        <>
          <div className="jobs-buttons">
            <button type="button" className="button button-primary" onClick={print}>
              Print or save as PDF
            </button>
            {tops.length > 0 && tops.length < all.length && (
              <label className="jobs-check">
                <input type="checkbox" checked={both} onChange={(e) => setBoth(e.target.checked)} />
                Also the jobs I’m interested in ({all.length - tops.length})
              </label>
            )}
          </div>
          <RecruiterPage jobs={jobs} mine={mine} />
          {createPortal(
            <div className="jobs-print" aria-hidden="true">
              <RecruiterPage jobs={jobs} mine={mine} />
            </div>,
            document.body,
          )}
        </>
      )}
    </Modal>
  )
}

// ---------- The page ----------

function About({ onFile, error }) {
  const file = useRef(null)
  return (
    <section data-foot className="bl-card jobs-about" aria-label="How far to trust this" data-testid="jobs-about">
      <h2 className="nw-card-title">How far to trust this</h2>
      <ul>
        <li>
          Minimum scores are from the{' '}
          <a href="https://tmd.texas.gov/Data/Sites/1/media/tmd-jobs/ang-dsg-vacancy/fy26/quarter-3/air-force-enlisted-classification-directory-afecd-30-april-2025.pdf" target="_blank" rel="noopener noreferrer">
            official directory of April 30, 2026
          </a>
          . A newer one may be out, so confirm them with your recruiter.
        </li>
        <li>
          For {JOBS.filter((j) => j.site).length} jobs,{' '}
          <a href="https://www.airforce.com/asvab" target="_blank" rel="noopener noreferrer">
            airforce.com
          </a>{' '}
          gives other scores. Those jobs say so.
        </li>
        <li>Pay, time away, physical work, civilian use and school length are rough estimates for comparing.</li>
        <li>Bonus lists are from fiscal 2026, which ended in September.</li>
        <li>Meeting the minimums doesn’t promise a job. Openings, health and clearance count too.</li>
      </ul>
      <p>
        <button type="button" className="text-button" onClick={() => file.current.click()}>
          Bring in marked jobs from a file
        </button>
      </p>
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
      <input
        ref={file}
        type="file"
        accept="application/json,.json"
        hidden
        data-testid="jobs-file"
        onChange={async (e) => {
          const [f] = e.target.files
          e.target.value = ''
          if (f) onFile(await f.text())
        }}
      />
    </section>
  )
}

export function JobsTab({ saved, onChange, onToast, narrow, inBook = false }) {
  const [mine, set] = useChoices(saved, onChange)
  const [open, setOpen] = useState(null)
  const [printing, setPrinting] = useState(false)
  const [error, setError] = useState('')
  const guess = !Object.keys(saved?.weights ?? {}).length && !Object.keys(mine.weights).some((k) => mine.weights[k] !== fullJobs(null).weights[k])
  const mark = (job, m) => onChange((af) => markJob(af, job.code, m))
  const bring = (text) => {
    const read = parseJobMarks(text)
    setError(read.error ?? '')
    if (read.error) return
    const before = saved?.marks ?? {}
    onChange((af) => changeJobs(af, ({ marks }) => ({ marks: { ...marks, ...read.marks } })))
    onToast({ text: `${plural(Object.keys(read.marks).length, 'job')} marked.`, undo: () => onChange((af) => changeJobs(af, () => ({ marks: before }))) })
  }
  const scores = <Scores mine={mine} onChange={set} short={inBook} />
  const weights = <Weights mine={mine} guess={guess} onChange={set} />
  const list = <JobList mine={mine} onChange={set} onOpen={setOpen} onStar={mark} onPrint={() => setPrinting(true)} inBook={inBook} />
  const about = <About onFile={bring} error={error} />
  return (
    <>
      {inBook ? (
        <Spread
          className="jf-jobs"
          data-testid="af-jobs"
          left={
            <>
              {scores}
              {weights}
            </>
          }
          right={
            <>
              {list}
              {about}
            </>
          }
        />
      ) : (
        <div className="jobs" data-testid="af-jobs">
          {scores}
          <div className="jobs-main">
            {narrow ? (
              <details className="jobs-fold">
                <summary>What matters to you{guess ? ': set it' : ''}</summary>
                {weights}
              </details>
            ) : (
              weights
            )}
            {list}
          </div>
          {about}
        </div>
      )}
      {open && <Details job={jobOf(open)} mine={mine} onMark={mark} onClose={() => setOpen(null)} />}
      {printing && <Recruiter mine={mine} onClose={() => setPrinting(false)} />}
    </>
  )
}
