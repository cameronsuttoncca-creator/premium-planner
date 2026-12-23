// A pop-up window that sits on top of the page.
// Closes with the Escape key, the phone's Back button or by clicking the dark background.

import { useEffect, useRef } from 'react'
import { CloseIcon } from './Icons'
import { useBack } from '../hooks/useBack'

// On a phone, pop-ups are panels that slide up from the bottom. Forms (`sheet`, the default) keep
// Save / Cancel in a bar under the title; small questions (`sheet={false}`) don't.
// Swiping down on the title closes the panel.
// Step 123 (audit T5): the keyboard stays inside the pop-up. Focus moves into it when it opens
// (unless a field already took it), Tab and Shift+Tab wrap around inside it, and when it closes
// the focus goes back to whatever opened it.
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"]), [contenteditable="true"]'

// Meridian: `presentation="drawer"` shows the pop-up as a panel down the right-hand side of a computer's
// screen (a phone keeps the bottom panel). `eyebrow` is a small label above the title; `className` adds to the box.
export function Modal({ title, onClose, children, width = 520, labelledBy = 'modal-title', sheet = true, presentation = 'modal', eyebrow = null, className = '' }) {
  const drawer = presentation === 'drawer'
  useBack(true, onClose)
  const swipeFrom = useRef(null)
  const box = useRef(null)
  // Where the focus was when the pop-up opened, noted while it's first drawn (before any field
  // inside it takes the focus with autoFocus).
  const openerRef = useRef(undefined)
  if (openerRef.current === undefined) openerRef.current = typeof document === 'undefined' ? null : document.activeElement
  useEffect(() => {
    const opener = openerRef.current
    const dialog = box.current
    // Wait a frame so fields with autoFocus (or focus set by the page) go first.
    const raf = requestAnimationFrame(() => {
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
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div
      className={`modal-backdrop ${drawer ? 'gl-drawer-backdrop' : ''}`}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div ref={box} tabIndex={-1} className={`modal ${sheet ? 'is-sheet' : ''} ${drawer ? 'gl-drawer' : ''} ${className}`} role="dialog" aria-modal="true" aria-labelledby={labelledBy} style={{ maxWidth: width }}>
        <div
          className="modal-header"
          onTouchStart={(e) => (swipeFrom.current = e.touches[0].clientY)}
          onTouchEnd={(e) => {
            if (swipeFrom.current != null && e.changedTouches[0].clientY - swipeFrom.current > 60) onClose()
            swipeFrom.current = null
          }}
        >
          <h2 id={labelledBy}>
            {eyebrow && <span className="gl-modal-eyebrow">{eyebrow}</span>}
            {title}
          </h2>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close">
            <CloseIcon />
          </button>
        </div>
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
