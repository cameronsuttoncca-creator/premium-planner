// Pieces of the study section a project used to have (Step 217), now part of the Air Force page (Step 225):
// chapter notes kept in Google Drive, and study time and scores added by hand.

import { useEffect, useRef, useState } from 'react'
import { isValidDateKey } from '../lib/dates'
import { FILE_SCOPE, SignInNeeded } from '../lib/googleApi'
import { sizeText } from '../lib/driveBackup'
import { isPdf, NOTES_FOLDER, notesFolder, uploadPdf } from '../lib/studyDrive'
import {
  addFile, addLog, addScore, fileLink, fileTitle, hasFile, logOf, minutesText, recentMinutes, scoresOf, sortFiles, subjectName, SUBJECTS, without,
} from '../lib/study'
import { Modal } from './Modal'
import { wideScreen } from '../hooks/useNarrowScreen'

const shortDay = (key, today) => {
  if (key === today) return 'Today'
  const [y, m, d] = key.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

/** "Delete" that asks once more before it does it. */
export function DeleteTwice({ what, onDelete }) {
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

export function Files({ files, onEdit }) {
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
  const [target, setTarget] = useState(study.afqt ?? '')
  const [error, setError] = useState('')
  const submit = (e) => {
    e.preventDefault()
    const n = target === '' ? null : Number(target)
    if (n !== null && (!Number.isInteger(n) || n < 1 || n > 99)) return setError('Enter a whole number from 1 to 99.')
    onChange((s) => ({ ...s, afqt: n }))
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
/** Where to come back to after Google's own sign-in page. */
const AFTER = 'airforce:study'
const CONNECTED = 'Connected to Google Drive. Now tap Add PDFs and pick your files.'
const NO_PERMISSION = 'Google didn’t give permission to save files. Try again and tick the Drive box.'

/** The chapter notes: pick PDFs, they go to your Drive one at a time, and each opens from here on any device. */
export function NotesCard({ study, google, onChange, onEdit }) {
  const pick = useRef(null)
  const [state, setState] = useState({ busy: '', error: '', said: '' })
  const [all, setAll] = useState(false)
  const files = sortFiles(study.files)
  const shown = all ? files : files.slice(0, FEW)

  // Google's permission comes before picking files (Step 218): its page opens in place of the app, which
  // would lose the picked files, and phones often block the pop-up window that keeps the app open.
  const connected = Boolean(google?.getToken(FILE_SCOPE))
  const back = google?.returned?.after === AFTER ? google.returned : null
  const quiet = !state.busy && !state.error && !state.said
  const said = state.said || (quiet && back?.ok && connected && !files.length ? CONNECTED : '')
  const error = state.error || (quiet && back && !connected ? (back.ok ? NO_PERMISSION : back.error) : '')
  const start = async () => {
    if (connected) return pick.current.click()
    setState({ busy: 'Connecting to Google…', error: '', said: '' })
    try {
      const next = await google.signIn([FILE_SCOPE], AFTER)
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

const LogLines = ({ items, today, onDelete }) => (
  <ul className="st-lines">
    {items.map((x) => (
      <li key={x.id} data-testid="study-log-line">
        <span className="st-when">{shortDay(x.date, today)}</span>
        <span>{subjectName(x.subject)}</span>
        <b>{minutesText(x.minutes)}</b>
        {onDelete && <DeleteTwice what={`${minutesText(x.minutes)} of ${subjectName(x.subject)}`} onDelete={() => onDelete(x)} />}
      </li>
    ))}
  </ul>
)

/** Study time and practice AFQT scores added by hand, next to what the plan counts itself. */
export function LogCards({ study, today, onOpen }) {
  const [score, before] = scoresOf(study, 'afqt')
  const diff = score && before ? score.value - before.value : null
  const log = logOf(study)
  return (
    <>
      <section className="bl-card st-afqt" aria-label="Practice AFQT" data-testid="study-afqt">
        <div className="st-head">
          <h2 className="nw-card-title">Practice AFQT</h2>
          <button type="button" className="text-button" onClick={() => onOpen({ kind: 'afqt' })}>
            {study.afqt ? 'Scores and target' : 'Set a target'}
          </button>
        </div>
        <p className="st-big">
          <b>{score?.value ?? '—'}</b>
          <span className="bl-muted">{[study.afqt && `of ${study.afqt} target`, score ? shortDay(score.date, today) : 'no scores yet'].filter(Boolean).join(' · ')}</span>
        </p>
        {score && study.afqt && (
          <span className="st-bar is-big" aria-hidden="true">
            <i style={{ width: `${score.value}%` }} />
            <em style={{ left: `${study.afqt}%` }} />
          </span>
        )}
        {diff != null && <p className={`st-diff ${diff > 0 ? 'is-up' : ''}`}>{diff === 0 ? 'Same as the time before' : `${diff > 0 ? 'Up' : 'Down'} ${Math.abs(diff)} since ${shortDay(before.date, today)}`}</p>}
        <p className="bl-muted">For online tests that give an AFQT score. The book’s exams only give percent right.</p>
        <button type="button" className="button button-ghost" onClick={() => onOpen({ kind: 'score', what: 'afqt' })}>
          Add a score
        </button>
      </section>
      <section className="bl-card" aria-label="Extra study time" data-testid="study-log">
        <div className="st-head">
          <h2 className="nw-card-title">Extra study time</h2>
          {log.length > 0 && <span className="bl-muted">{minutesText(recentMinutes(study, today))} in 7 days</span>}
        </div>
        {log.length ? <LogLines items={log.slice(0, 4)} today={today} /> : <p className="bl-muted">Assignments count by themselves. Add anything you study on top.</p>}
        {log.length > 0 && (
          <button type="button" className="text-button" onClick={() => onOpen({ kind: 'history' })}>
            See all and change
          </button>
        )}
        <button type="button" className="button button-ghost" onClick={() => onOpen({ kind: 'log' })}>
          Log study time
        </button>
      </section>
    </>
  )
}

/** The windows those cards and the notes open: { kind: 'log' | 'score' | 'afqt' | 'file' | 'history' }. */
export function LogDialogs({ study, today, onChange, open, onOpen }) {
  const close = () => onOpen(null)
  const log = logOf(study)
  const file = open?.kind === 'file' && study.files.find((f) => f.id === open.id)
  return (
    <>
      {open?.kind === 'log' && <LogForm today={today} onClose={close} onSave={(x) => (onChange((s) => addLog(s, x)), close())} />}
      {open?.kind === 'score' && <ScoreForm what={open.what} today={today} onClose={close} onSave={(x) => (onChange((s) => addScore(s, x)), close())} />}
      {open?.kind === 'afqt' && <AfqtPanel study={study} today={today} onChange={onChange} onClose={close} />}
      {file && <FilePanel file={file} onChange={onChange} onClose={close} />}
      {open?.kind === 'history' && (
        <Modal title="Extra study time" onClose={close} width={480}>
          {log.length ? <LogLines items={log} today={today} onDelete={(x) => onChange((s) => without(s, 'log', x.id))} /> : <p className="bl-muted">Nothing logged yet.</p>}
        </Modal>
      )}
    </>
  )
}
