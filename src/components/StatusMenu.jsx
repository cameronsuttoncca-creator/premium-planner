// The small pop-up menu for changing a task's status straight from the list.

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { STATUSES, getStatus } from '../lib/constants'
import { CheckIcon, FlagIcon } from './Icons'

export function StatusMenu({ task, onSetStatus, showLabel }) {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  const status = getStatus(task.status)

  useEffect(() => {
    if (!open) return
    const onDown = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false)
    }
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey, true)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey, true)
    }
  }, [open])

  // Near the bottom of the window the menu opens upwards, so every choice is in view.
  const menu = useRef(null)
  useLayoutEffect(() => {
    if (!open || !menu.current || !ref.current) return
    const button = ref.current.getBoundingClientRect()
    const height = menu.current.offsetHeight + 14
    menu.current.classList.toggle('is-up', button.bottom + height > window.innerHeight && button.top > height)
  }, [open])

  const choose = (id) => {
    setOpen(false)
    if (id !== task.status) onSetStatus(task.id, id)
  }

  return (
    <div className="status-menu" ref={ref}>
      {showLabel ? (
        <button
          type="button"
          className="status-chip"
          style={{ '--status': status.color }}
          onClick={() => setOpen((o) => !o)}
          aria-haspopup="menu"
          aria-expanded={open}
          aria-label={`Status of "${task.title}": ${status.label}. Change status`}
        >
          {status.label}
        </button>
      ) : (
        <button
          type="button"
          className="icon-button"
          onClick={() => setOpen((o) => !o)}
          aria-haspopup="menu"
          aria-expanded={open}
          aria-label={`Change status of "${task.title}"`}
          title="Change status"
        >
          <FlagIcon size={16} />
        </button>
      )}
      {open && (
        <div ref={menu} className="menu" role="menu">
          {STATUSES.map((s) => (
            <button
              key={s.id}
              type="button"
              role="menuitemradio"
              aria-checked={s.id === task.status}
              className="menu-item"
              onClick={() => choose(s.id)}
            >
              <span className="dot" style={{ background: s.color }} />
              {s.label}
              {s.id === task.status && <CheckIcon size={14} className="menu-check" />}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
