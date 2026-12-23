// A pop-up window that sits on top of the page.
// Closes with the Escape key, the phone's Back button or by clicking the dark background.

import { useCallback, useEffect, useRef, useState } from 'react'
import { CloseIcon } from './Icons'
import { useBack } from '../hooks/useBack'

// On a phone, pop-ups are panels that slide up from the bottom. Forms (`sheet`, the default) keep
// Save / Cancel in a bar under the title; small questions (`sheet={false}`) don't.
// Swiping down on the title closes the panel.
// Step 123 (audit T5): the keyboard stays inside the pop-up. Focus moves into it when it opens
// (unless a field already took it), Tab and Shift+Tab wrap around inside it, and when it closes
// the focus goes back to whatever opened it.
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"]), [contenteditable="true"]'

/** Everything filled in on a pop-up's forms, as one text, to tell whether anything changed. */
function filledIn(dialog) {
  if (!dialog) return null
  return [...dialog.querySelectorAll('form input:not([type="search"], [data-saves-now]), form select, form textarea, form [data-typed], form [contenteditable="true"]')]
    .map((el) => (el.type === 'checkbox' || el.type === 'radio' ? el.checked : el.type === 'file' ? '' : (el.value ?? el.textContent)))
    .join('\u0001')
}

export function Modal({ title, onClose, children, width = 520, labelledBy = 'modal-title', sheet = true }) {
  const swipeFrom = useRef(null)
  const box = useRef(null)
  // Step 195: a form with something typed in it asks before Escape, Back, a swipe or a tap outside throws it away.
  const start = useRef(null)
  const touched = useRef(false)
  const [asking, setAsking] = useState(false)
  const leave = useCallback(() => {
    if (touched.current && start.current !== null && filledIn(box.current) !== start.current) setAsking(true)
    else onClose()
  }, [onClose])
  useBack(true, leave)
  // Where the focus was when the pop-up opened, noted while it's first drawn (before any field
  // inside it takes the focus with autoFocus).
  const openerRef = useRef(undefined)
  if (openerRef.current === undefined) openerRef.current = typeof document === 'undefined' ? null : document.activeElement
  useEffect(() => {
    const opener = openerRef.current
    const dialog = box.current
    // At once, for someone who types straight away; again in a frame, for fields that fill themselves in.
    start.current = filledIn(dialog)
    // Wait a frame so fields with autoFocus (or focus set by the page) go first.
    const raf = requestAnimationFrame(() => {
      if (!touched.current) start.current = filledIn(dialog)
      if (dialog && !dialog.contains(document.activeElement)) dialog.focus({ preventScroll: true })
    })
    const onTab = (e) => {
      if (e.key !== 'Tab' || !dialog) return
      // Only the top-most pop-up keeps the keyboard.
      const all = document.querySelectorAll('.modal[role="dialog"]')
      if (all[all.length - 1] !== dialog) return
      const items = [...dialog.querySelectorAll(FOCUSABLE)].filter((el) => el.offsetParent !== null || el === document.activeElement)
      if (!items.length) {
        e.preventDefault()
        dialog.focus()
        return
      }
      const first = items[0]
      const last = items[items.length - 1]
      const here = document.activeElement
      if (e.shiftKey && (here === first || here === dialog || !dialog.contains(here))) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && (here === last || !dialog.contains(here))) {
        e.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onTab)
    return () => {
      cancelAnimationFrame(raf)
      document.removeEventListener('keydown', onTab)
      if (opener instanceof HTMLElement && opener !== document.body && document.contains(opener) && !dialog?.contains(opener)) opener.focus({ preventScroll: true })
    }
  }, [])
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== 'Escape') return
      const all = document.querySelectorAll('.modal[role="dialog"]')
      if (all[all.length - 1] !== box.current) return // only the top-most pop-up
      if (asking) setAsking(false)
      else leave()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [asking, leave])

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) leave()
      }}
    >
      <div ref={box} onInput={() => (touched.current = true)} onClick={() => (touched.current = true)} tabIndex={-1} className={`modal ${sheet ? 'is-sheet' : ''}`} role="dialog" aria-modal="true" aria-labelledby={labelledBy} style={{ maxWidth: width }}>
        <div
          className="modal-header"
          onTouchStart={(e) => (swipeFrom.current = e.touches[0].clientY)}
          onTouchEnd={(e) => {
            if (swipeFrom.current != null && e.changedTouches[0].clientY - swipeFrom.current > 60) leave()
            swipeFrom.current = null
          }}
        >
          <h2 id={labelledBy}>{title}</h2>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close">
            <CloseIcon />
          </button>
        </div>
        {asking && (
          <div className="modal-ask" role="alertdialog" aria-label="Discard your changes?" data-testid="modal-ask">
            <span>Close without saving? What you changed here will be lost.</span>
            <span className="modal-ask-buttons">
              <button type="button" className="button button-ghost button-small" onClick={() => setAsking(false)} autoFocus>
                Keep editing
              </button>
              <button type="button" className="button button-danger button-small" onClick={onClose}>
                Discard
              </button>
            </span>
          </div>
        )}
        {children}
      </div>
    </div>
  )
}

export function ConfirmDialog({ title, message, confirmLabel = 'Delete', danger = true, onConfirm, onCancel }) {
  return (
    <Modal title={title} onClose={onCancel} width={420} labelledBy="confirm-title" sheet={false}>
      <p className="modal-message">{message}</p>
      <div className="modal-actions">
        <button type="button" className="button button-ghost" onClick={onCancel}>
          Cancel
        </button>
        <button
          type="button"
          className={`button ${danger ? 'button-danger' : 'button-primary'}`}
          onClick={onConfirm}
          autoFocus
        >
          {confirmLabel}
        </button>
      </div>
    </Modal>
  )
}
