// The "+ New" menu (Step 83): one place to add anything. On a computer it drops down under the
// sidebar's New button; on a phone the same list slides up from the bottom of the screen.
// Picking an item opens that page with its add form already open (a task opens where you are).

import { useEffect, useRef } from 'react'
import { CheckIcon, DollarIcon, HeartPulseIcon, NoteIcon, PlaneIcon, ReceiptIcon, RepeatIcon, StarDateIcon } from './Icons'

const NEW_ITEMS = [
  {
    kind: 'task',
    label: 'Task',
    hint: 'Something to do, with a day and time',
    Icon: CheckIcon,
  },
  { kind: 'note', label: 'Note', hint: 'Jot something down', Icon: NoteIcon },
  {
    kind: 'date',
    label: 'Important date',
    hint: 'A birthday, renewal or deadline',
    Icon: StarDateIcon,
  },
  {
    kind: 'habit',
    label: 'Habit',
    hint: 'Something to do every day, week or month',
    Icon: RepeatIcon,
  },
  // Step 102: a transaction opens the keypad panel.
  {
    kind: 'transaction',
    label: 'Transaction',
    hint: 'Money spent or received',
    Icon: DollarIcon,
  },
  {
    kind: 'bill',
    label: 'Bill',
    hint: 'A bill or subscription that repeats',
    Icon: ReceiptIcon,
  },
  {
    kind: 'trip',
    label: 'Trip',
    hint: 'A trip to plan, with a budget',
    Icon: PlaneIcon,
  },
  {
    kind: 'health',
    label: 'Health log',
    hint: 'Today’s sleep, energy and workout',
    Icon: HeartPulseIcon,
  },
]

export function NewMenu({ onPick, onClose }) {
  const ref = useRef(null)
  useEffect(() => {
    ref.current?.querySelector('button')?.focus()
    const onKey = (e) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])
  // Up and down arrows move between the choices.
  const move = (e) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    e.preventDefault()
    const items = [...ref.current.querySelectorAll('button')]
    const i = items.indexOf(document.activeElement)
    items[(i + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length]?.focus()
  }
  return (
    <>
      <div className="new-menu-backdrop" onClick={onClose} aria-hidden="true" />
      <div className="new-menu" role="menu" aria-label="Add new" ref={ref} onKeyDown={move} data-testid="new-menu">
        <span className="new-menu-grab" aria-hidden="true" />
        <p className="new-menu-title">Add new</p>
        {NEW_ITEMS.map((item) => {
          const { kind, label, hint, Icon } = item
          return (
            <button key={kind} type="button" role="menuitem" className="new-menu-item" onClick={() => onPick(kind)}>
              <span className="new-menu-icon" aria-hidden="true">
                <Icon size={17} />
              </span>
              <span className="new-menu-text">
                <b>{label}</b>
                <span>{hint}</span>
              </span>
            </button>
          )
        })}
      </div>
    </>
  )
}
