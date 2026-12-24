// A project's Study side (Step 217, mockup A "subject checklist"): the ASVAB's subjects, practice AFQT
// score, study log and chapter notes. What's open in a pop-up is held by the project's page.

import { useEffect, useRef, useState } from 'react'
import { isValidDateKey } from '../lib/dates'
import { FILE_SCOPE, SignInNeeded } from '../lib/googleApi'
import { sizeText } from '../lib/driveBackup'
import { isPdf, NOTES_FOLDER, notesFolder, uploadPdf } from '../lib/studyDrive'
import {
  addFile, addLog, addScore, fileLink, fileTitle, hasFile, logOf, minutesText, recentMinutes, scoresOf, sortFiles, STATUSES, subjectName, subjectRows, SUBJECTS, without,
} from '../lib/study'
import { Modal } from './Modal'
import { wideScreen } from '../hooks/useNarrowScreen'

const shortDay = (key, today) => {
  if (key === today) return 'Today'
  const [y, m, d] = key.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

/** A subject's status as a coloured menu. */
function StatusPick({ row, onPick }) {
  return (
    <select className={`st-status is-${row.status}`} value={row.status} onChange={(e) => onPick(row.id, e.target.value)} aria-label={`${row.name}: how well you know it`}>
      {STATUSES.map((s) => (
        <option key={s.id} value={s.id}>
          {s.name}
        </option>
      ))}
    </select>
  )
}

/** "Delete" that asks once more before it does it. */
function DeleteTwice({ what, onDelete }) {
  const [sure, setSure] = useState(false)
  return (
    <button type="button" className="text-button st-delete" onClick={() => (sure ? onDelete() : setSure(true))} onBlur={() => setSure(false)} aria-label={sure ? `Delete ${what} for sure` : `Delete ${what}`}>
      {sure ? 'Delete for sure' : 'Delete'}
    </button>
  )
}

function Scores({ study, what, today, onChange }) {
  const scores = scoresOf(study, what)
  if (!scores.length) return <p className="bl-muted">No practice scores yet.</p>
  return (
    <ul className="st-lines">
      {scores.map((s) => (
        <li key={s.id} data-testid="study-score">
          <span className="st-when">{shortDay(s.date, today)}</span>
          <b>{what === 'afqt' ? s.value : `${s.value}%`}</b>
          <DeleteTwice what={`the score ${s.value}`} onDelete={() => onChange((x) => without(x, 'scores', s.id))} />
        </li>
      ))}
    </ul>
  )
}

function Files({ files, onEdit }) {
  return (
    <ul className="st-files">
      {files.map((f) => (
        <li key={f.id} data-testid="study-file">
          <a href={fileLink(f)} target="_blank" rel="noopener noreferrer">
            {fileTitle(f.name)}
          </a>
          <button type="button" className="text-button" onClick={() => onEdit(f.id)} aria-label={`Change ${fileTitle(f.name)}`}>
            {f.subject ? subjectName(f.subject) : 'General'}
          </button>
        </li>
      ))}
    </ul>
  )
}

const SubjectOptions = ({ none }) => (
  <>
    {none && <option value="">{none}</option>}
    {SUBJECTS.map((s) => (
      <option key={s.id} value={s.id}>
        {s.name}
      </option>
    ))}
  </>
)

const DateField = ({ value, today, onChange }) => (
  <label className="field">
    <span className="field-label">Date</span>
    <input type="date" value={value} max={today} onChange={(e) => onChange(e.target.value)} />
  </label>
)

const Actions = ({ onClose, save = 'Save' }) => (
  <div className="modal-actions">
    <button type="button" className="button button-ghost" onClick={onClose}>
      Cancel
    </button>
    <button type="submit" className="button button-primary">
      {save}
    </button>
  </div>
)

function LogForm({ today, onSave, onClose }) {
  const [subject, setSubject] = useState('ar')
  const [minutes, setMinutes] = useState('')
  const [date, setDate] = useState(today)
  const [error, setError] = useState('')
  const submit = (e) => {
    e.preventDefault()
    const n = Number(minutes)
    if (!Number.isInteger(n) || n < 1 || n > 1440) return setError('Enter the minutes, from 1 to 1440.')
    if (!isValidDateKey(date) || date > today) return setError('Pick today or an earlier day.')
    onSave({ subject: subject || null, minutes: n, date })
  }
  return (
    <Modal title="Log study time" onClose={onClose} width={440}>
      <form className="task-form" onSubmit={submit} noValidate>
        <label className="field">
          <span className="field-label">Subject</span>
          <select value={subject} onChange={(e) => setSubject(e.target.value)}>
            <SubjectOptions />
            <option value="">General, or a full practice test</option>
          </select>
        </label>
        <label className="field">
          <span className="field-label">Minutes</span>
          <input type="number" inputMode="numeric" min="1" max="1440" value={minutes} onChange={(e) => setMinutes(e.target.value)} autoFocus={wideScreen()} />
        </label>
        <DateField value={date} today={today} onChange={setDate} />
        {error && <p className="field-error" role="alert">{error}</p>}
        <Actions onClose={onClose} />
      </form>
    </Modal>
  )
}

function ScoreForm({ what: first, today, onSave, onClose }) {
  const [what, setWhat] = useState(first)
  const [value, setValue] = useState('')
  const [date, setDate] = useState(today)
  const [error, setError] = useState('')
  const afqt = what === 'afqt'
  const submit = (e) => {
    e.preventDefault()
    const n = Number(value)
    const [min, max] = afqt ? [1, 99] : [0, 100]
    if (value === '' || !Number.isInteger(n) || n < min || n > max) return setError(`Enter a whole number from ${min} to ${max}.`)
    if (!isValidDateKey(date) || date > today) return setError('Pick today or an earlier day.')
    onSave({ what, value: n, date })
  }
  return (
    <Modal title="Add a practice score" onClose={onClose} width={440}>
      <form className="task-form" onSubmit={submit} noValidate>
        <label className="field">
          <span className="field-label">What was it for?</span>
          <select value={what} onChange={(e) => setWhat(e.target.value)}>
            <option value="afqt">Practice AFQT (full test)</option>
            <SubjectOptions />
          </select>
        </label>
        <label className="field">
          <span className="field-label">{afqt ? 'Score (1 to 99)' : 'Percent right'}</span>
          <input type="number" inputMode="numeric" value={value} onChange={(e) => setValue(e.target.value)} autoFocus={wideScreen()} />
        </label>
        <DateField value={date} today={today} onChange={setDate} />
        {error && <p className="field-error" role="alert">{error}</p>}
        <Actions onClose={onClose} />
      </form>
    </Modal>
  )
}

function AfqtPanel({ study, today, onChange, onClose }) {
  const [target, setTarget] = useState(study.target ?? '')
  const [error, setError] = useState('')
  const submit = (e) => {
    e.preventDefault()
    const n = target === '' ? null : Number(target)
    if (n !== null && (!Number.isInteger(n) || n < 1 || n > 99)) return setError('Enter a whole number from 1 to 99.')
    onChange((s) => ({ ...s, target: n }))
    onClose()
  }
  return (
    <Modal title="Practice AFQT" onClose={onClose} width={440}>
      <form className="task-form" onSubmit={submit} noValidate>
        <label className="field">
          <span className="field-label">Your target score (1 to 99)</span>
          <input type="number" inputMode="numeric" value={target} onChange={(e) => setTarget(e.target.value)} />
          {error && <span className="field-error" role="alert">{error}</span>}
        </label>
        <h3 className="st-sub">Your scores</h3>
        <Scores study={study} what="afqt" today={today} onChange={onChange} />
        <Actions onClose={onClose} save="Save target" />
      </form>
    </Modal>
  )
}

function SubjectPanel({ id, study, today, onChange, onOpen, onClose }) {
  const row = subjectRows(study).find((r) => r.id === id)
  const files = sortFiles(study.files.filter((f) => f.subject === id))
  const spent = study.log.filter((x) => x.subject === id).reduce((n, x) => n + x.minutes, 0)
  return (
    <Modal title={row.name} onClose={onClose} width={480}>
      <div className="st-panel" data-testid="study-subject-panel">
        <p className="st-panel-top">
          <StatusPick row={row} onPick={(k, v) => onChange((s) => ({ ...s, subjects: { ...s.subjects, [k]: v } }))} />
          <span className="bl-muted">{spent ? `${minutesText(spent)} studied` : 'No study time yet'}</span>
        </p>
        <h3 className="st-sub">Chapter notes</h3>
        {files.length ? <Files files={files} onEdit={(f) => onOpen({ kind: 'file', id: f })} /> : <p className="bl-muted">None for this subject yet. Add PDFs under Chapter notes, then pick their subject there.</p>}
        <h3 className="st-sub">Practice scores</h3>
        <Scores study={study} what={id} today={today} onChange={onChange} />
        <button type="button" className="button button-ghost" onClick={() => onOpen({ kind: 'score', what: id })}>
          Add a score
        </button>
      </div>
    </Modal>
  )
}

function FilePanel({ file, onChange, onClose }) {
  return (
    <Modal title={fileTitle(file.name)} onClose={onClose} width={440}>
      <div className="st-panel">
        <label className="field">
          <span className="field-label">Subject</span>
          <select value={file.subject ?? ''} onChange={(e) => onChange((s) => ({ ...s, files: s.files.map((f) => (f.id === file.id ? { ...f, subject: e.target.value || null } : f)) }))}>
            <SubjectOptions none="General" />
          </select>
        </label>
        <p className="bl-muted">
          {file.size ? `${sizeText(file.size)} · ` : ''}Kept in your Google Drive, in the {NOTES_FOLDER} folder. Taking it off this list leaves it in Drive.
        </p>
        <div className="modal-actions">
          <button
            type="button"
            className="button button-danger-ghost push-left"
            onClick={() => {
              onChange((s) => without(s, 'files', file.id))
              onClose()
            }}
          >
            Take off the list
          </button>
          <a className="button button-primary" href={fileLink(file)} target="_blank" rel="noopener noreferrer">
            Open
          </a>
        </div>
      </div>
    </Modal>
  )
}

const FEW = 8
const CONNECTED = 'Connected to Google Drive. Now tap Add PDFs and pick your files.'
const NO_PERMISSION = 'Google didn’t give permission to save files. Try again and tick the Drive box.'

/** The chapter notes: pick PDFs, they go to your Drive one at a time, and each opens from here on any device. */
function NotesCard({ projectId, study, google, onChange, onEdit }) {
  const pick = useRef(null)
  const [state, setState] = useState({ busy: '', error: '', said: '' })
  const [all, setAll] = useState(false)
  const files = sortFiles(study.files)
  const shown = all ? files : files.slice(0, FEW)

  // Google's permission comes before picking files (Step 218): its page opens in place of the app, which
  // would lose the picked files, and phones often block the pop-up window that keeps the app open.
  const connected = Boolean(google?.getToken(FILE_SCOPE))
  const back = google?.returned?.after === `study:${projectId}` ? google.returned : null
  const quiet = !state.busy && !state.error && !state.said
  const said = state.said || (quiet && back?.ok && connected && !files.length ? CONNECTED : '')
  const error = state.error || (quiet && back && !connected ? (back.ok ? NO_PERMISSION : back.error) : '')
  const start = async () => {
    if (connected) return pick.current.click()
    setState({ busy: 'Connecting to Google…', error: '', said: '' })
    try {
      const next = await google.signIn([FILE_SCOPE], `study:${projectId}`)
      setState(next.scopes.includes(FILE_SCOPE) ? { busy: '', error: '', said: CONNECTED } : { busy: '', error: NO_PERMISSION, said: '' })
    } catch (e) {
      setState({ busy: '', error: e.message, said: '' })
    }
  }
  // Pressing Back on Google's page can bring this page back exactly as it was left.
  useEffect(() => {
    const shown = (e) => e.persisted && setState({ busy: '', error: '', said: '' })
    window.addEventListener('pageshow', shown)
    return () => window.removeEventListener('pageshow', shown)
  }, [])

  const add = async (chosen) => {
    const pdfs = chosen.filter(isPdf)
    const todo = pdfs.filter((f) => !hasFile(study, f))
    const notes = [
      chosen.length > pdfs.length && `${chosen.length - pdfs.length} skipped: only PDFs can be added.`,
      pdfs.length > todo.length && `${pdfs.length - todo.length} already on the list.`,
    ].filter(Boolean)
    if (!todo.length) return setState({ busy: '', error: '', said: notes.join(' ') })
    let done = 0
    setState({ busy: 'Connecting to Google Drive…', error: '', said: '' })
    try {
      let token = google.getToken(FILE_SCOPE)
      if (!token) {
        const next = await google.signIn([FILE_SCOPE])
        if (!next.scopes.includes(FILE_SCOPE)) throw new Error(NO_PERMISSION)
        token = next.token
      }
      const folderId = await notesFolder(token, study.folderId)
      for (const file of todo) {
        setState({ busy: `Adding ${done + 1} of ${todo.length}…`, error: '', said: '' })
        const fileId = await uploadPdf(token, folderId, file)
        // Saved one by one, so what's already in Drive stays on the list if the internet drops.
        onChange((s) => addFile(s, { fileId, name: file.name, size: file.size, folderId }))
        done += 1
      }
      setState({ busy: '', error: '', said: [`${done} added.`, ...notes].join(' ') })
    } catch (e) {
      if (e instanceof SignInNeeded) google.expire()
      const why = e instanceof SignInNeeded ? 'Google needs you to sign in again.' : e instanceof TypeError ? 'Could not reach Google Drive.' : e.message || 'Could not add the notes.'
      setState({ busy: '', said: '', error: `${why} ${done ? `${done} of ${todo.length} were added. ` : ''}Pick the same files again to carry on; the ones already here are skipped.` })
    }
  }

  return (
    <section className="bl-card st-notes" aria-label="Chapter notes" data-testid="study-notes">
      <div className="st-head">
        <h2 className="nw-card-title">Chapter notes</h2>
        <button type="button" className="button button-ghost" onClick={start} disabled={Boolean(state.busy) || !google}>
          {state.busy || (connected || !google ? 'Add PDFs' : 'Connect Google Drive')}
        </button>
        <input
          ref={pick}
          type="file"
          accept="application/pdf,.pdf"
          multiple
          hidden
          data-testid="study-pick"
          onChange={(e) => {
            const chosen = [...e.target.files]
            e.target.value = ''
            if (chosen.length) add(chosen)
          }}
        />
      </div>
      {error && <p className="field-error" role="alert">{error}</p>}
      {said && <p className="bl-muted" role="status">{said}</p>}
      {files.length ? (
        <>
          <Files files={shown} onEdit={onEdit} />
          {files.length > FEW && (
            <button type="button" className="text-button" onClick={() => setAll(!all)} aria-expanded={all}>
              {all ? 'Show fewer' : `Show all ${files.length}`}
            </button>
          )}
        </>
      ) : (
        <p className="bl-muted">Your PDF notes, one per chapter. Pick them all at once: they&apos;re saved in your Google Drive and open on every device.</p>
      )}
    </section>
  )
}

/** `open` is the pop-up showing: null or { kind: 'log' | 'score' | 'afqt' | 'subject' | 'file' | 'history', … }. */
export function StudyView({ projectId, study, today, narrow, google, onChange, open, onOpen }) {
  const close = () => onOpen(null)
  const rows = subjectRows(study)
  const [score, before] = scoresOf(study, 'afqt')
  const diff = score && before ? score.value - before.value : null
  const log = logOf(study)
  const recent = recentMinutes(study, today)
  const file = open?.kind === 'file' && study.files.find((f) => f.id === open.id)
  const setStatus = (id, status) => onChange((s) => ({ ...s, subjects: { ...s.subjects, [id]: status } }))

  const group = (title, list) => (
    <>
      <h3 className="st-sub">{title}</h3>
      <ul className="st-subjects">
        {list.map((r) => (
          <li key={r.id} data-testid="study-subject">
            <button type="button" className="st-name" onClick={() => onOpen({ kind: 'subject', id: r.id })}>
              {r.name}
              {narrow && <small>{r.score == null ? 'No practice yet' : `Last practice ${r.score}%`}</small>}
            </button>
            {!narrow && (
              <>
                <span className="st-bar" aria-hidden="true">
                  {r.score != null && <i style={{ width: `${r.score}%` }} />}
                </span>
                <span className="st-score">{r.score == null ? '—' : `${r.score}%`}</span>
              </>
            )}
            <StatusPick row={r} onPick={setStatus} />
          </li>
        ))}
      </ul>
    </>
  )

  const subjects = (
    <section className="bl-card" aria-label="Subjects" data-testid="study-subjects">
      <div className="st-head">
        <h2 className="nw-card-title">Subjects</h2>
        <span className="bl-muted">
          {rows.filter((r) => r.status === 'solid').length} of {rows.length} solid
        </span>
      </div>
      {group('Count toward your AFQT score', rows.filter((r) => r.afqt))}
      {group('The rest of the ASVAB', rows.filter((r) => !r.afqt))}
    </section>
  )
  const afqt = (
    <section className="bl-card st-afqt" aria-label="Practice AFQT" data-testid="study-afqt">
      <div className="st-head">
        <h2 className="nw-card-title">Practice AFQT</h2>
        <button type="button" className="text-button" onClick={() => onOpen({ kind: 'afqt' })}>
          {study.target ? 'Scores and target' : 'Set a target'}
        </button>
      </div>
      <p className="st-big">
        <b>{score?.value ?? '—'}</b>
        <span className="bl-muted">{[study.target && `of ${study.target} target`, score ? shortDay(score.date, today) : 'no scores yet'].filter(Boolean).join(' · ')}</span>
      </p>
      {score && study.target && (
        <span className="st-bar is-big" aria-hidden="true">
          <i style={{ width: `${score.value}%` }} />
          <em style={{ left: `${study.target}%` }} />
        </span>
      )}
      {diff != null && <p className={`st-diff ${diff > 0 ? 'is-up' : ''}`}>{diff === 0 ? 'Same as the time before' : `${diff > 0 ? 'Up' : 'Down'} ${Math.abs(diff)} since ${shortDay(before.date, today)}`}</p>}
      <button type="button" className="button button-ghost" onClick={() => onOpen({ kind: 'score', what: 'afqt' })}>
        Add a score
      </button>
    </section>
  )
  const lines = (items, del) => (
    <ul className="st-lines">
      {items.map((x) => (
        <li key={x.id} data-testid="study-log-line">
          <span className="st-when">{shortDay(x.date, today)}</span>
          <span>{subjectName(x.subject)}</span>
          <b>{minutesText(x.minutes)}</b>
          {del && <DeleteTwice what={`${minutesText(x.minutes)} of ${subjectName(x.subject)}`} onDelete={() => onChange((s) => without(s, 'log', x.id))} />}
        </li>
      ))}
    </ul>
  )
  const logCard = (
    <section className="bl-card" aria-label="Study log" data-testid="study-log">
      <div className="st-head">
        <h2 className="nw-card-title">Study log</h2>
        {log.length > 0 && <span className="bl-muted">{minutesText(recent)} in 7 days</span>}
      </div>
      {log.length ? lines(log.slice(0, 4)) : <p className="bl-muted">Nothing logged yet.</p>}
      {log.length > 0 && (
        <button type="button" className="text-button" onClick={() => onOpen({ kind: 'history' })}>
          See all and change
        </button>
      )}
    </section>
  )
  const notes = <NotesCard projectId={projectId} study={study} google={google} onChange={onChange} onEdit={(id) => onOpen({ kind: 'file', id })} />

  return (
    <div className="st-view" data-testid="study-view">
      {narrow ? (
        <div className="st-phone">
          {afqt}
          <button type="button" className="button button-primary" onClick={() => onOpen({ kind: 'log' })}>
            Log study time
          </button>
          {subjects}
          {notes}
          {logCard}
        </div>
      ) : (
        <div className="nw-grid">
          <div className="nw-side">
            {subjects}
            {notes}
          </div>
          <aside className="nw-side" aria-label="Score and study log">
            {afqt}
            {logCard}
          </aside>
        </div>
      )}
      {open?.kind === 'log' && <LogForm today={today} onClose={close} onSave={(x) => (onChange((s) => addLog(s, x)), close())} />}
      {open?.kind === 'score' && <ScoreForm what={open.what} today={today} onClose={close} onSave={(x) => (onChange((s) => addScore(s, x)), close())} />}
      {open?.kind === 'afqt' && <AfqtPanel study={study} today={today} onChange={onChange} onClose={close} />}
      {open?.kind === 'subject' && <SubjectPanel id={open.id} study={study} today={today} onChange={onChange} onOpen={onOpen} onClose={close} />}
      {file && <FilePanel file={file} onChange={onChange} onClose={close} />}
      {open?.kind === 'history' && (
        <Modal title="Study log" onClose={close} width={480}>
          {log.length ? lines(log, true) : <p className="bl-muted">Nothing logged yet.</p>}
        </Modal>
      )}
    </div>
  )
}
