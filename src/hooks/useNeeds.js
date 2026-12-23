// Home's "Needs you" list (Step 193): what's showing, what's put off, and what its buttons do.

import { useState } from 'react'
import { normalizeLater, putOff, splitLater } from '../lib/homeNeeds'

/** What the box, the phone list and the pop-up share. `act` does an item's action. */
export function useNeeds({ needs, later, today, onNavigate, onEdit, onPayBill, tasks, onLater }) {
  const [open, setOpen] = useState(false)
  const { showing, hidden } = splitLater(needs, later, today)
  return {
    showing,
    hidden,
    open,
    setOpen,
    act: (n) => {
      setOpen(false)
      const task = n.taskId && tasks.find((t) => t.id === n.taskId)
      if (task) return onEdit(task)
      if (n.billId && onPayBill?.(n.billId)) return
      onNavigate(n.view)
    },
    putOff: (n) => onLater(putOff(later, n, today)),
    // Bring back only what's listed as hidden now.
    showHidden: () => onLater(normalizeLater(Object.fromEntries(Object.entries(later ?? {}).filter(([id]) => !hidden.some((n) => n.id === id)))) ?? undefined),
  }
}
