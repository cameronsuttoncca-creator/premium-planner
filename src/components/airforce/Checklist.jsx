// An assignment's checklist (Step 226): tick each step as you go. Ticks are saved, so you can stop partway.
// The steps for the day you opened are marked. Your notes open from their step; the Watch step searches
// Grammar Hero's channel for each topic, and keeps the video you like.

import { useState } from 'react'
import { videoLink } from '../../lib/airforce'
import { videosFor } from '../../lib/airforce/plan'
import { Files } from '../Study'
import { CheckIcon } from '../Icons'

function Videos({ item, video, onSave }) {
  const [text, setText] = useState(null)
  const [error, setError] = useState('')
  const submit = (ev) => {
    ev.preventDefault()
    const url = videoLink(text)
    if (!url && text.trim()) return setError('Paste the video’s whole address, starting with https://')
    onSave(url)
    setText(null)
    setError('')
  }
  return (
    <div className="af-videos">
      {video && (
        <a href={video} target="_blank" rel="noopener noreferrer">
          <b>Your saved video</b>
        </a>
      )}
      {videosFor(item).map((v) => (
        <a key={v.url} href={v.url} target="_blank" rel="noopener noreferrer">
          {v.name}
        </a>
      ))}
      {text === null ? (
        <button type="button" className="text-button" onClick={() => setText(video ?? '')}>
          {video ? 'Change or remove saved video' : 'Save a video you like'}
        </button>
      ) : (
        <form className="af-pick" onSubmit={submit} noValidate>
          <label className="field">
            <span className="field-label">Video address</span>
            <input type="text" inputMode="url" value={text} onChange={(e) => setText(e.target.value)} placeholder="https://" autoComplete="off" data-saves-now="" />
          </label>
          <button type="submit" className="button button-ghost">
            Save video
          </button>
          {error && <p className="field-error" role="alert">{error}</p>}
        </form>
      )}
    </div>
  )
}

export function Checklist({ item, record, keys, notes, onStep, onVideo }) {
  const done = Boolean(record?.done)
  const ticked = (s) => done || Boolean(record?.steps?.[s.key])
  const count = item.steps.filter(ticked).length
  const some = !done && keys.length < item.steps.length
  return (
    <section aria-label="Checklist" data-testid="af-checklist">
      <h3 className="st-sub">
        Checklist <span className="bl-muted">{count} of {item.steps.length} done</span>
      </h3>
      <ol className="af-checklist">
        {item.steps.map((s, i) => (
          <li key={s.key} className={ticked(s) ? 'is-done' : ''}>
            <button type="button" className={`af-tick is-small ${ticked(s) ? 'is-done' : ''}`} role="checkbox" aria-checked={ticked(s)} aria-label={`Step ${i + 1}: ${s.name}, ${s.text}`} disabled={done} onClick={() => onStep(item, s.key, !ticked(s))}>
              {ticked(s) && <CheckIcon size={14} />}
            </button>
            <div>
              <b>{s.name}</b>
              {some && keys.includes(s.key) && <small>This day</small>}
              <span>{s.text}</span>
              {s.key === 'notes' && (notes.length ? <Files files={notes} /> : <span className="bl-muted">Add them under Study, Chapter notes, and they open from here.</span>)}
              {s.key === 'watch' && <Videos item={item} video={record?.video} onSave={(url) => onVideo(item, url)} />}
            </div>
          </li>
        ))}
      </ol>
    </section>
  )
}
