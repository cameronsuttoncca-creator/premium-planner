// Settings → JARVIS → Reads your papers (Step 291): the switch, adding files, and the papers on this device.

import { useRef, useState } from 'react'
import { KINDS } from '../../lib/jarvis/papers/kinds'
import { addPapers, learn, removePapers, renamePaper, switchPapers, usePapers } from '../../lib/jarvis/papers/shelf'
import { SettingsRow } from '../SettingsCard'
import { Switch } from './JarvisFree'

const OFF = 'Off. Add papers such as a lease, an insurance policy or a booking, and ask about them: “What does my lease say about pets?” Turning it on downloads about 27 MB once, so he can find things by what they mean. Your papers stay on this device.'
const ON = 'On. Ask “What does my lease say about pets?”, or just ask your question. He shows you the passage it’s from. Papers stay on this device: they aren’t synced, backed up or changed.'

const day = (iso) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
const pagesOf = (n) => (n ? `${n} page${n === 1 ? '' : 's'}, ` : '')
/** Pages he can't read: "Pages 3, 7 and 8 have no words he can read." */
const blanks = (list) => {
  if (!list.length) return ''
  if (list.length > 6) return `${list.length} of its pages have no words he can read, such as pictures or scans.`
  return `Page${list.length > 1 ? 's' : ''} ${list.join(', ').replace(/, (\d+)$/, ' and $1')} ${list.length > 1 ? 'have' : 'has'} no words he can read, such as a picture or a scan.`
}

export function PapersRow({ on }) {
  const { list, busy, helper, said, broken } = usePapers()
  const files = useRef(null)
  const [naming, setNaming] = useState(null)
  const [sure, setSure] = useState(null)
  const doing = busy ? `${busy.doing === 'reading' ? 'Reading' : 'Getting to know'} ${busy.name}${busy.part ? `: ${Math.round(busy.part * 100)}%` : '…'}` : on && helper === 'getting' ? 'Getting ready. The first time, it downloads about 27 MB.' : ''
  return (
    <SettingsRow
      title="Reads your papers"
      testId="jarvis-papers"
      note={on ? ON : `${OFF}${list.length ? ' The ones you added are still here until you remove them.' : ''}`}
      control={<Switch on={on} label="Reads your papers" onChange={switchPapers} />}
    >
      {broken && on && (
        <small className="is-warn" role="alert">
          This browser window doesn’t let the planner keep papers. A private window can do that.
        </small>
      )}
      {on && !broken && (
        <div className="jv-papers-add">
          <button type="button" className="button button-ghost button-small" disabled={Boolean(busy)} onClick={() => files.current.click()}>
            Add papers
          </button>
          <small>PDF, Word or text files. Photos and scans don’t work yet.</small>
          <input
            ref={files}
            type="file"
            accept={KINDS}
            multiple
            hidden
            data-testid="papers-input"
            onChange={(e) => {
              const chosen = [...e.target.files]
              e.target.value = ''
              if (chosen.length) addPapers(chosen)
            }}
          />
        </div>
      )}
      <small className="jv-papers-said" role="status" data-testid="papers-busy">
        {doing}
      </small>
      {on && helper === 'failed' && !busy && (
        <div className="jv-papers-add">
          <small className="is-warn" role="alert">
            The download didn’t work, so for now he only finds the words you say, not what they mean.
          </small>
          <button type="button" className="button button-ghost button-small" onClick={learn}>
            Try again
          </button>
        </div>
      )}
      {said.map((s, i) => (
        <small key={i} className={`jv-papers-said ${s.bad ? 'is-warn' : ''}`} role={s.bad ? 'alert' : 'status'}>
          {s.name}: {s.text}
        </small>
      ))}
      {list.length > 0 && (
        <div className="jv-set-memory jv-papers" role="list" aria-label="Your papers">
          {list.map((p) =>
            naming === p.id ? (
              <form
                key={p.id}
                role="listitem"
                onSubmit={(e) => {
                  e.preventDefault()
                  renamePaper(p.id, new FormData(e.target).get('name'))
                  setNaming(null)
                }}
              >
                <input name="name" defaultValue={p.name} maxLength={80} aria-label={`New name for ${p.name}`} autoFocus onKeyDown={(e) => e.key === 'Escape' && (e.stopPropagation(), setNaming(null))} />
                <button type="submit" className="button button-small">
                  Save
                </button>
              </form>
            ) : (
              <p key={p.id} role="listitem">
                <span>
                  {p.name}{' '}
                  <small>
                    {pagesOf(p.pages)}added {day(p.addedAt)}. {blanks(p.blank)}
                  </small>
                </span>
                <button type="button" className="button button-ghost button-small" aria-label={`Rename ${p.name}`} disabled={Boolean(busy)} onClick={() => setNaming(p.id)}>
                  Rename
                </button>
                <button type="button" className={`button button-small ${sure === p.id ? 'button-danger' : 'button-ghost'}`} aria-label={sure === p.id ? `Really remove ${p.name}` : `Remove ${p.name}`} onBlur={() => setSure(null)} onClick={() => (sure === p.id ? (setSure(null), removePapers([p.id])) : setSure(p.id))}>
                  {sure === p.id ? 'Remove it?' : 'Remove'}
                </button>
              </p>
            ),
          )}
        </div>
      )}
    </SettingsRow>
  )
}
