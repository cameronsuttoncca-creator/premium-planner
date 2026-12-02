// Holds the subtasks being edited in the task form until you press Save.

import { useState } from 'react'
import { makeId } from '../lib/tasks'

export function useSubtaskDraft(initial) {
  const [subtasks, setSubtasks] = useState(() => initial.map((s) => ({ ...s })))
  const [draft, setDraft] = useState('')
  /** All steps including one typed but not yet added with Enter. */
  const finalList = () => (draft.trim() ? [...subtasks, { id: makeId(), title: draft.trim(), done: false }] : subtasks)
  return { subtasks, setSubtasks, draft, setDraft, finalList }
}
