// Subtasks: small checklist steps inside a task.
// - SubtaskEditor: used inside the Add/Edit task form.
// - SubtaskList: the tick-off list shown under a task in Today/Upcoming.

import { useRef } from 'react'
import { makeId } from '../lib/tasks'
import { CheckIcon, CloseIcon, PlusIcon } from './Icons'

export function SubtaskEditor({ subtasks, onChange, draft, onDraftChange }) {
  const newInput = useRef(null)

  const add = () => {
    const title = draft.trim()
    if (!title) return
    onChange([...subtasks, { id: makeId(), title, done: false }])
    onDraftChange('')
    newInput.current?.focus()
  }

  const update = (id, changes) => onChange(subtasks.map((s) => (s.id === id ? { ...s, ...changes } : s)))
  const remove = (id) => onChange(subtasks.filter((s) => s.id !== id))

  return (
    <div className="subtask-editor">
      {subtasks.length > 0 && (
        <ul className="subtask-edit-list">
          {subtasks.map((s, i) => (
            <li key={s.id} className={`subtask-edit-row ${s.done ? 'is-done' : ''}`}>
              <button
                type="button"
                className="mini-check"
                aria-pressed={s.done}
                aria-label={s.done ? `Mark step "${s.title}" as not done` : `Mark step "${s.title}" as done`}
                onClick={() => update(s.id, { done: !s.done })}
              >
                <CheckIcon size={11} />
              </button>
              <input
                type="text"
                className="subtask-input"
                value={s.title}
                onChange={(e) => update(s.id, { title: e.target.value })}
                aria-label={`Step ${i + 1}`}
                maxLength={200}
              />
              <button
                type="button"
                className="icon-button small"
                onClick={() => remove(s.id)}
                aria-label={`Remove step "${s.title}"`}
              >
                <CloseIcon size={14} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="subtask-add">
        <PlusIcon size={14} />
        <input
          ref={newInput}
          type="text"
          className="subtask-input"
          value={draft}
          onChange={(e) => onDraftChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault() // add the step instead of submitting the form
              add()
            }
          }}
          placeholder="Add a step (press Enter)"
          aria-label="New step"
          maxLength={200}
        />
        {draft.trim() && (
          <button type="button" className="text-button" onClick={add}>
            Add
          </button>
        )}
      </div>
    </div>
  )
}

export function SubtaskList({ task, onToggleSubtask }) {
  return (
    <ul className="subtask-list" aria-label={`Steps for "${task.title}"`}>
      {task.subtasks.map((s) => (
        <li key={s.id} className={`subtask-row ${s.done ? 'is-done' : ''}`}>
          <button
            type="button"
            className="mini-check"
            aria-pressed={s.done}
            aria-label={s.done ? `Mark step "${s.title}" as not done` : `Mark step "${s.title}" as done`}
            onClick={() => onToggleSubtask(task.id, s.id)}
          >
            <CheckIcon size={11} />
          </button>
          <span className="subtask-title">{s.title}</span>
        </li>
      ))}
    </ul>
  )
}
