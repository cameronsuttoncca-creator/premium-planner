// A pop-up window that sits on top of the page.
// Closes with the Escape key or by clicking the dark background.

import { useEffect } from 'react'
import { CloseIcon } from './Icons'

// On a phone, pop-ups fill the screen (like a native app), except small questions (`sheet={false}`).
export function Modal({ title, onClose, children, width = 520, labelledBy = 'modal-title', sheet = true }) {
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className={`modal ${sheet ? 'is-sheet' : ''}`} role="dialog" aria-modal="true" aria-labelledby={labelledBy} style={{ maxWidth: width }}>
        <div className="modal-header">
          <h2 id={labelledBy}>{title}</h2>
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
