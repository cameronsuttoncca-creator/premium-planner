// Small pieces the Air Force page's parts share (Step 225).

import { CheckIcon } from '../Icons'
import { minutesText } from '../../lib/study'
import { kindName, lookOf, minutesOf, pagesText, statusOf, titleOf } from '../../lib/airforce/looks'

/** The round tick in front of an assignment. */
export function Tick({ e, onTick, small = false }) {
  return (
    <button
      type="button"
      className={`af-tick ${e.done ? 'is-done' : ''} ${small ? 'is-small' : ''}`}
      onClick={() => onTick(e)}
      aria-pressed={e.done}
      aria-label={e.done ? `Undo: ${titleOf(e)}` : `Mark done: ${titleOf(e)}`}
    >
      {e.done && <CheckIcon size={14} />}
    </button>
  )
}

/** One assignment as a row: tick, name, details, and a quick way to move it. */
export function EntryRow({ e, onOpen, onTick, onLater }) {
  const status = statusOf(e)
  const about = [e.type === 'workout' ? 'Workout' : kindName(e), minutesText(minutesOf(e)), !e.done && !e.part && e.item?.steps && e.minutes < e.item.minutes ? 'the rest of it' : '', e.type === 'study' && [e.item.chapter && `Ch ${e.item.chapter}`, pagesText(e.item.pages)].filter(Boolean).join(', ')].filter(Boolean).join(' · ')
  return (
    <li className={`af-row is-${e.type} ${e.done ? 'is-done' : ''}`} style={{ '--af': lookOf(e).color }} data-testid="af-row">
      <Tick e={e} onTick={onTick} />
      <button type="button" className="af-row-main" onClick={() => onOpen(e)}>
        <span className="af-row-title">{titleOf(e)}</span>
        <small>
          {about}
          {status && !e.done && <em className="af-tag">{status}</em>}
        </small>
      </button>
      {onLater && !e.done && (
        <button type="button" className="text-button af-later" onClick={() => onLater(e)} aria-label={`Not today: ${titleOf(e)}`}>
          Not today
        </button>
      )}
    </li>
  )
}

export function Bar({ value, total, label, color }) {
  const pct = total ? Math.min(100, Math.round((value / total) * 100)) : 0
  return (
    <span className="af-bar" role="img" aria-label={label ?? `${pct}%`} style={color ? { '--af': color } : undefined}>
      <i style={{ width: `${pct}%` }} />
    </span>
  )
}

/** A row of choices where one is picked. */
export function Choice({ label, options, value, onPick, className = '' }) {
  return (
    <div className={`view-switch ${className}`} role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.id} type="button" aria-pressed={value === o.id} onClick={() => onPick(o.id)}>
          {o.name}
        </button>
      ))}
    </div>
  )
}

export function NumberField({ label, value, onChange, hint, ...rest }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      <input type="number" inputMode="numeric" value={value} onChange={(e) => onChange(e.target.value)} {...rest} />
      {hint && <span className="af-hint">{hint}</span>}
    </label>
  )
}
export function DateBox({ label, value, onChange, hint, ...rest }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      <input type="date" value={value ?? ''} onChange={(e) => onChange(e.target.value || null)} {...rest} />
      {hint && <span className="af-hint">{hint}</span>}
    </label>
  )
}
export const FormButtons = ({ onClose, save = 'Save', children }) => (
  <div className="modal-actions">
    {children}
    <button type="button" className="button button-ghost" onClick={onClose}>
      Cancel
    </button>
    <button type="submit" className="button button-primary">
      {save}
    </button>
  </div>
)
